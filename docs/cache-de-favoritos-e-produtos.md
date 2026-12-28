# Sincronização de favoritos e produtos particulares

O Obra Engep mantém duas coleções separadas por conta, no navegador. O Supabase continua sendo a fonte de verdade. Em uma aba já aquecida, a abertura, o retorno ao foco ou a reconexão utilizam o cursor da última leitura confirmada. A resposta inclui só as chaves modificadas com seus valores atuais ou uma remoção explícita. Uma alteração local confirma a gravação e usa a linha retornada para atualizar o item, sem reaprender a lista. O cursor não avança só com a confirmação da gravação porque pode haver alterações de outro aparelho ainda não recebidas.

O servidor guarda **chaves**, não cópias dos conteúdos. Cada gravação na tabela original e seu registro de alterações fazem parte da mesma transação. A ordem dos commits é protegida por uma trava por conta e coleção; um timestamp ou uma sequência avulsa não dá essa garantia. O relógio, as chaves e as linhas canônicas são lidos em um único snapshot do banco. Depois de 256 revisões perdidas, só a coleção afetada volta a receber uma cópia inicial.

A notificação privada do Supabase não contém dados, só coleção e revisão. Se não chegar, foco/reconexão continuam suficientes para recuperar o que mudou. Nenhum dos dois fluxos usa mais polling de 20 segundos. Produtos só são buscados quando a biblioteca ou a busca global precisa deles. No navegador, o cache com cursor é local à aba e vinculado à conta autenticada; troca de conta e logout descartam a cópia incompatível. Nada entra na CDN, no service worker ou no cache público. Os favoritos antigos guardados em uma chave compartilhada pelo navegador não são promovidos automaticamente para uma nova conta: ficam recuperáveis com importação explícita.

A migração deve ser validada em ambiente isolado antes da produção. Sem ela, o frontend compatível faz leituras da coleção no carregamento, foco e reconexão, sem *polling* e sem baixar a coleção inteira após cada clique. Clientes antigos das verticais continuam fazendo suas gravações normais em `favorites`/`products`; a migração captura essas gravações se os apps usam a mesma base. A leitura incremental pelo frontend de cada vertical é uma integração separada.

## Verificação local

- `node --import tsx --test src/utils/sharedCollection.test.ts` cobre corrida de escrita/leitura, reconexão, página oculta, cursor expirado e troca de conta.
- O teste SQL usa uma base descartável com as tabelas originais e um transporte Realtime simulado. Para executá-lo, instale PGlite em um diretório temporário (não é dependência do app):

  ```sh
  npm install --prefix /tmp/obra-sql-test @electric-sql/pglite
  OBRA_PGLITE_MODULE=/tmp/obra-sql-test/node_modules/@electric-sql/pglite/dist/index.js \
    node scripts/verification/shared-collection-deltas.mjs
  ```

  O teste confere isolamento RLS mesmo junto de uma policy Realtime permissiva, deleção, rollback e expiração do histórico. Ele não usa o Supabase de produção.
