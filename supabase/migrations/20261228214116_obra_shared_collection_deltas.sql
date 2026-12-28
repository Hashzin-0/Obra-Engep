-- Favorites and personal products: update the account's collection by changed key.
-- The clock is updated in the writer's transaction. A sequence or timestamp
-- allocated before commit can skip a late commit and is not a safe cursor.
begin;

create table private.obra_shared_clock (
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('favorites', 'products')),
  revision bigint not null,
  primary key (user_id, scope)
);

create table private.obra_shared_dirty_key (
  user_id uuid not null,
  scope text not null,
  kind text not null,
  item_id text not null,
  revision bigint not null,
  primary key (user_id, scope, kind, item_id),
  foreign key (user_id, scope) references private.obra_shared_clock(user_id, scope) on delete cascade
);
create index obra_shared_dirty_revision_idx on private.obra_shared_dirty_key (user_id, scope, revision);

alter table private.obra_shared_clock enable row level security;
alter table private.obra_shared_dirty_key enable row level security;
revoke all on private.obra_shared_clock, private.obra_shared_dirty_key from public, anon, authenticated;
grant select on private.obra_shared_clock, private.obra_shared_dirty_key to authenticated;
create policy obra_shared_clock_own on private.obra_shared_clock
  for select to authenticated using (user_id = (select auth.uid()));
create policy obra_shared_dirty_key_own on private.obra_shared_dirty_key
  for select to authenticated using (user_id = (select auth.uid()));

-- Broadcast is a wake-up only. The authenticated Data API is authoritative.
-- Guard our namespace even on installations with a broad permissive policy.
create policy obra_shared_private_wake_read on realtime.messages
  for select to authenticated using (
    extension = 'broadcast'
    and (select auth.uid()) is not null
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
    and (select realtime.topic()) = 'obra-shared:v1:' || (select auth.uid())::text
  );
create policy obra_shared_private_wake_read_guard on realtime.messages
  as restrictive for select to public using (
    (coalesce((select realtime.topic()), '') not like 'obra-shared:v1:%'
      and coalesce(topic, '') not like 'obra-shared:v1:%')
    or (
      (select auth.uid()) is not null
      and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
      and (select realtime.topic()) = 'obra-shared:v1:' || (select auth.uid())::text
      and topic = (select realtime.topic())
    )
  );
create policy obra_shared_private_wake_write_guard on realtime.messages
  as restrictive for insert to public with check (
    coalesce((select realtime.topic()), '') not like 'obra-shared:v1:%'
    and coalesce(topic, '') not like 'obra-shared:v1:%'
  );

-- Trigger only: app roles cannot forge revision entries. The source of a key
-- is a base-table write already checked by that table's RLS, not an RPC argument.
create function private.obra_shared_record_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_scope text := tg_table_name;
  v_rows jsonb;
  v_user uuid;
  v_revision bigint;
begin
  if tg_table_schema <> 'public' or v_scope not in ('favorites', 'products') then
    raise exception 'Invalid delta source.';
  end if;

  if tg_op = 'INSERT' then
    select jsonb_agg(to_jsonb(n)) into v_rows from new_rows n;
  elsif tg_op = 'DELETE' then
    select jsonb_agg(to_jsonb(o)) into v_rows from old_rows o;
  else
    -- A mutation of a key itself is a removal of the old key plus an upsert of
    -- the new one. Ignore an updated_at-only product write.
    with changed as (
      select to_jsonb(o) old_row, to_jsonb(n) new_row
      from old_rows o full join new_rows n using (id)
      where (to_jsonb(o) - 'updated_at') is distinct from (to_jsonb(n) - 'updated_at')
    )
    select jsonb_agg(val) into v_rows
    from changed cross join lateral (values (old_row), (new_row)) as values_(val)
    where val is not null;
  end if;

  for v_user in
    select distinct (val ->> 'user_id')::uuid
    from jsonb_array_elements(v_rows) val
    order by 1
  loop
    -- During auth.users cascading deletion a clock row must not be recreated.
    if not exists (select 1 from auth.users where id = v_user) then
      continue;
    end if;

    insert into private.obra_shared_clock as c (user_id, scope, revision)
    values (v_user, v_scope, 1)
    on conflict (user_id, scope) do update set revision = c.revision + 1
    returning revision into v_revision;

    insert into private.obra_shared_dirty_key as d (user_id, scope, kind, item_id, revision)
    select distinct v_user, v_scope, coalesce(val ->> 'item_type', 'produto'),
      coalesce(val ->> 'item_id', val ->> 'id'), v_revision
    from jsonb_array_elements(v_rows) val
    where (val ->> 'user_id')::uuid = v_user
    on conflict (user_id, scope, kind, item_id) do update set revision = excluded.revision;

    delete from private.obra_shared_dirty_key
    where user_id = v_user and scope = v_scope and revision <= v_revision - 256;

    -- Broadcast never carries user data. A Realtime outage or a missing daily
    -- partition must not roll back a favorite/product write or its cursor.
    begin
      perform realtime.send(jsonb_build_object('scope', v_scope, 'revision', v_revision::text),
        'changed', 'obra-shared:v1:' || v_user::text, true);
    exception when others then
      raise warning 'Obra shared cache: live signal unavailable (SQLSTATE %)', sqlstate;
    end;
  end loop;
  return null;
end;
$$;

revoke all on function private.obra_shared_record_change() from public, anon, authenticated;
create trigger obra_favorites_delta_insert after insert on public.favorites
  referencing new table as new_rows for each statement execute function private.obra_shared_record_change();
create trigger obra_favorites_delta_update after update on public.favorites
  referencing old table as old_rows new table as new_rows for each statement execute function private.obra_shared_record_change();
create trigger obra_favorites_delta_delete after delete on public.favorites
  referencing old table as old_rows for each statement execute function private.obra_shared_record_change();
create trigger obra_products_delta_insert after insert on public.products
  referencing new table as new_rows for each statement execute function private.obra_shared_record_change();
create trigger obra_products_delta_update after update on public.products
  referencing old table as old_rows new table as new_rows for each statement execute function private.obra_shared_record_change();
create trigger obra_products_delta_delete after delete on public.products
  referencing old table as old_rows for each statement execute function private.obra_shared_record_change();

-- STABLE supplies one MVCC snapshot for the revision, keys and canonical rows.
-- The cursor is meaningful only for the same account, scope and filter.
-- Empty deltas touch only the clock; a snapshot is needed on first visit or
-- after 256 missed revisions, and never scans the other collection.
create function public.obra_shared_delta_v1(
  p_scope text,
  p_after text default null,
  p_item_type text default null,
  p_module_id text default null,
  p_item_ids text[] default null
)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_after bigint;
  v_revision bigint;
  v_snapshot boolean;
  v_rows jsonb := '[]'::jsonb;
begin
  if v_user is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception 'Entre para sincronizar.' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('favorites', 'products')
    or (p_scope = 'products' and (p_item_type is not null or p_module_id is not null or p_item_ids is not null))
    or coalesce(cardinality(p_item_ids), 0) > 512
    or (p_after is not null and p_after !~ '^(0|[1-9][0-9]{0,18})$') then
    raise exception 'Cursor ou filtro inválido.' using errcode = '22023';
  end if;
  v_after := p_after::bigint;
  select coalesce((select revision from private.obra_shared_clock
    where user_id = v_user and scope = p_scope), 0) into v_revision;
  v_snapshot := v_after is null or v_after > v_revision or v_after < v_revision - 256;

  if p_scope = 'favorites' and v_snapshot then
    select coalesce(jsonb_agg(jsonb_build_object('kind', f.item_type, 'id', f.item_id,
      'row', to_jsonb(f) - 'user_id' - 'id') order by f.created_at desc, f.item_type, f.item_id), '[]'::jsonb)
    into v_rows from public.favorites f
    where f.user_id = v_user
      and (p_item_type is null or f.item_type = p_item_type)
      and (p_module_id is null or f.module_id = p_module_id)
      and (p_item_ids is null or f.item_id = any(p_item_ids));
  elsif p_scope = 'favorites' and v_revision > v_after then
    select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'id', d.item_id,
      'row', to_jsonb(f) - 'user_id' - 'id') order by d.revision, d.kind, d.item_id), '[]'::jsonb)
    into v_rows from private.obra_shared_dirty_key d
    left join public.favorites f on f.user_id = v_user and f.item_type = d.kind and f.item_id = d.item_id
      and (p_module_id is null or f.module_id = p_module_id)
    where d.user_id = v_user and d.scope = p_scope and d.revision > v_after
      and (p_item_type is null or d.kind = p_item_type)
      and (p_item_ids is null or d.item_id = any(p_item_ids));
  elsif p_scope = 'products' and v_snapshot then
    select coalesce(jsonb_agg(jsonb_build_object('kind', 'produto', 'id', p.id::text,
      'row', to_jsonb(p) - 'user_id' - 'updated_at') order by p.created_at desc, p.id), '[]'::jsonb)
    into v_rows from public.products p where p.user_id = v_user;
  elsif p_scope = 'products' and v_revision > v_after then
    select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'id', d.item_id,
      'row', to_jsonb(p) - 'user_id' - 'updated_at') order by d.revision, d.item_id), '[]'::jsonb)
    into v_rows from private.obra_shared_dirty_key d
    left join public.products p on p.user_id = v_user and p.id = d.item_id::uuid
    where d.user_id = v_user and d.scope = p_scope and d.revision > v_after;
  end if;

  return jsonb_build_object('owner', v_user::text, 'scope', p_scope, 'cursor', v_revision::text,
    'snapshot', v_snapshot, 'changes', v_rows);
end;
$$;

revoke all on function public.obra_shared_delta_v1(text, text, text, text, text[]) from public, anon;
grant execute on function public.obra_shared_delta_v1(text, text, text, text, text[]) to authenticated;

commit;
