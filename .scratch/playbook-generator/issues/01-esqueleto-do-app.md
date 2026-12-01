# 01: Esqueleto do app: abrir no modo projeto ou global

**What to build:** Rodar `npx playbook-generator` sobe um servidor local, abre o navegador e mostra uma tela indicando o modo: **projeto** (com o caminho da raiz do repositório git em que foi executado) ou **global** (quando executado fora de um repositório). Estabelece o padrão de testes da spec: o servidor é construído por uma factory que recebe o diretório home, o diretório atual e um executor de comandos; os testes usam um home temporário, um repo git temporário e um executor falso, e verificam comportamento só pela API HTTP e pelos arquivos em disco. A UI usa strings externalizadas em pt-BR.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] O binário inicia o servidor em localhost e abre o navegador
- [ ] Dentro de um repo git (inclusive em subpasta), a API e a UI reportam modo projeto com a raiz do repo
- [ ] Fora de um repo git, reportam modo global
- [ ] A UI React é servida pelo mesmo servidor, empacotada no mesmo pacote npm
- [ ] Existe teste da API usando home temporário, repo temporário e executor de comandos falso
- [ ] Strings da UI externalizadas, em pt-BR
