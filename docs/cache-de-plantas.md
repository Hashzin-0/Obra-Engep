# Cache privado de plantas

- A conexão geral não consulta plantas. A sessão de plantas busca uma vez a lista de metadados (sem a coluna `data`). A cena é buscada por ID quando aberta; duas aberturas simultâneas do mesmo ID compartilham a requisição. Uma cópia local da cena pode atender a primeira abertura se a revisão exata coincidir com a lista recém-confirmada pela nuvem.
- O banco determina a lista de plantas existentes. Uma leitura nunca grava na nuvem. O cache local guarda cada cena separadamente e é isolado por conta; salvar uma planta atualiza só a cópia daquele ID.
- Edições ainda não confirmadas e cópias do cache legado não entram na lista de plantas da nuvem. O cache legado misturava rascunhos com cópias baixadas, por isso a migração conserva as cópias para recuperação manual. **Recuperar como cópia** cria um novo ID; não ressuscita a planta original e não substitui a cópia de outro aparelho.
- Salvamentos de plantas existentes usam UPDATE com o ID da conta e da planta, sem recriação se a planta foi apagada. Plantas novas usam INSERT. Uma exclusão e os salvamentos no mesmo navegador entram na mesma fila. Ao trocar de conta, a sessão antiga para de publicar mudanças.
- A exportação explícita de backup inclui as plantas da nuvem e as cópias locais. A importação para uma conta conserva as plantas importadas em Rascunhos deste aparelho, sem envio automático.
- O teste `src/utils/projectSync.test.ts` usa bancos e sessões isolados. Ele não modifica projetos reais.
