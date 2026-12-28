import type { FloorPlanProject } from '../types';

export type ProjectSummary = Pick<FloorPlanProject, 'id' | 'name' | 'type' | 'stage' | 'scale' | 'updatedAt' | 'remoteRevision'>;

export function summarizeProject({ id, name, type, stage, scale, updatedAt, remoteRevision }: FloorPlanProject): ProjectSummary {
  return { id, name, type, stage, scale, updatedAt, remoteRevision };
}

export function replaceProject<T extends { id: string }>(rows: T[], item: T) {
  return rows.some(row => row.id === item.id)
    ? rows.map(row => row.id === item.id ? item : row)
    : [item, ...rows];
}

type Ports = {
  readCloud(): Promise<ProjectSummary[]>;
  readProject(id: string): Promise<FloorPlanProject | null>;
  saveCloud(project: FloorPlanProject, mode: 'create' | 'update'): Promise<string | undefined>;
  readSnapshot(id: string): FloorPlanProject | null;
  deleteCloud(id: string): Promise<void>;
  readLegacy(): FloorPlanProject[];
  readDrafts(): FloorPlanProject[];
  writeDrafts(rows: FloorPlanProject[]): void;
  pruneSnapshot(ids: Set<string>): void;
  patchSnapshot(id: string, project: FloorPlanProject | null): void;
  retireLegacy(): void;
  changed(rows: ProjectSummary[], drafts: FloorPlanProject[]): void;
  synced(): void;
  error(error: unknown): void;
};

/** A single account session. Cloud reads never schedule cloud writes. */
export function createProjectSync(p: Ports) {
  let active = true;
  let indexCheckedAt = 0;
  const firstOpenChecked = new Set<string>();
  let rows: ProjectSummary[] = [];
  const pendingReads = new Map<string, Promise<FloorPlanProject | null>>();
  let tail = Promise.resolve();
  const known = new Set<string>();
  const saving = new Map<string, FloorPlanProject>();
  const localEdits = new Map<string, FloorPlanProject | null>();

  const show = () => { if (active) p.changed(rows, p.readDrafts().filter(row => !saving.has(row.id))); };
  const attemptStorage = (fn: () => void) => {
    try { fn(); } catch (error) { if (active) p.error(error); }
  };
  const queue = (fn: () => Promise<void>) => {
    const task = tail.then(async () => { if (active) await fn(); });
    tail = task.catch(error => { if (active) p.error(error); });
    return tail;
  };

  return {
    stop() { active = false; },
    start() {
      return queue(async () => {
        const cloud = await p.readCloud();
        if (!active) return;
        indexCheckedAt = Date.now();
        for (const row of cloud) known.add(row.id);
        // Old cache mixed drafts and downloads. Only preserve differing content
        // for explicit local recovery, never under the old cloud ID.
        attemptStorage(() => {
          const drafts = p.readDrafts();
          // The summary has no scene data; even a matching cloud ID could
          // have unsent edits in the old cache. Keep that copy separately.
          const candidates = p.readLegacy();
          if (candidates.length) {
            const distinct = new Map(candidates.map(row => [row.id, row]));
            for (const draft of drafts) distinct.set(draft.id, draft);
            p.writeDrafts([...distinct.values()]);
          }
          p.retireLegacy();
        });
        rows = cloud;
        for (const [id, edited] of localEdits) {
          rows = edited ? replaceProject(rows, summarizeProject(edited)) : rows.filter(row => row.id !== id);
        }
        attemptStorage(() => p.pruneSnapshot(new Set(cloud.map(row => row.id))));
        show();
      }).finally(show);
    },
    open(id: string) {
      if (!active) return Promise.resolve(null);
      if (localEdits.has(id)) return Promise.resolve(localEdits.get(id) ?? null);
      const existing = pendingReads.get(id);
      if (existing) return existing;
      const firstOpen = !firstOpenChecked.has(id);
      firstOpenChecked.add(id);
      const summary = rows.find(row => row.id === id);
      if (firstOpen && Date.now() - indexCheckedAt < 20_000 && summary?.remoteRevision) {
        const cached = p.readSnapshot(id);
        if (cached?.id === id && cached.remoteRevision === summary.remoteRevision) return Promise.resolve(cached);
      }
      const request = p.readProject(id).then(document => {
        if (!active) return null;
        if (localEdits.has(id)) return localEdits.get(id) ?? null;
        if (!document) {
          rows = rows.filter(row => row.id !== id);
          known.add(id);
          attemptStorage(() => p.patchSnapshot(id, null));
          show();
          throw new Error('Esta planta não está mais disponível na nuvem.');
        }
        attemptStorage(() => p.patchSnapshot(id, document));
        return document;
      }).finally(() => pendingReads.delete(id));
      pendingReads.set(id, request);
      return request;
    },
    save(project: FloorPlanProject) {
      if (!active) return Promise.resolve(false);
      localEdits.set(project.id, project);
      saving.set(project.id, project);
      rows = replaceProject(rows, summarizeProject(project));
      attemptStorage(() => p.writeDrafts(replaceProject(p.readDrafts(), project)));
      show();
      let saved = false;
      return queue(async () => {
        if (localEdits.get(project.id) !== project) return;
        const remoteRevision = await p.saveCloud(project, known.has(project.id) ? 'update' : 'create');
        known.add(project.id);
        saved = true;
        if (!active) return;
        attemptStorage(() => {
          const current = p.readDrafts();
          const fingerprint = projectContent(project);
          p.writeDrafts(current.filter(row => row.id !== project.id || projectContent(row) !== fingerprint));
        });
        attemptStorage(() => p.patchSnapshot(project.id, { ...project, remoteRevision }));
        p.synced();
      }).then(() => {
        if (saving.get(project.id) === project) saving.delete(project.id);
        show();
        return saved;
      });
    },
    remove(id: string) {
      if (!active) return Promise.resolve();
      localEdits.set(id, null);
      const previous = rows.find(row => row.id === id);
      rows = rows.filter(row => row.id !== id);
      attemptStorage(() => p.writeDrafts(p.readDrafts().filter(row => row.id !== id)));
      show();
      return queue(async () => {
        try {
          await p.deleteCloud(id);
        } catch (error) {
          if (active && previous && localEdits.get(id) === null) {
            rows = replaceProject(rows, previous);
            show();
          }
          throw error;
        }
        // Keep known IDs known: a stale editor must not recreate this ID.
        known.add(id);
        if (active) {
          attemptStorage(() => p.patchSnapshot(id, null));
          p.synced();
        }
      });
    },
    discardDraft(id: string) {
      if (!active) return;
      attemptStorage(() => p.writeDrafts(p.readDrafts().filter(row => row.id !== id)));
      show();
    },
  };
}

function projectContent(row: FloorPlanProject) {
  return JSON.stringify([
    row.name, row.type, row.stage, row.scale, row.walls, row.rooms ?? [], row.openings,
    row.electrical, row.hydraulic, row.furniture ?? [], row.levels ?? [],
    row.activeLevelId ?? null, Boolean(row.isNightMode), row.deadlines ?? [],
  ]);
}
