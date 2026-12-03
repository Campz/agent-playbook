# 25: Suporte total a Windows

**What to build:** O app passa a funcionar no Windows no mesmo nível de Linux e macOS (decisão em `docs/adr/0005-suporte-total-a-windows.md`). Diagnóstico feito pela leitura do código, sem teste num Windows real:

**O que já deve funcionar no Windows**
- O servidor local sobe e o navegador abre pela biblioteca `open`, que é multiplataforma.
- O modo projeto chama `git` por `execFile`, e o `git.exe` é encontrado normalmente.
- `~/.claude`, `~/.codex` e `~/.config/opencode` viram `%USERPROFILE%\.claude` e assim por diante, os lugares onde esses agentes procuram no Windows. Os dados do app ficam em `%USERPROFILE%\.config\agent-playbook`, o que funciona, embora fuja da convenção do Windows.

**O que quebra**
1. **Detecção.** `runCommand` (`src/server/environment.ts`) usa `execFile` sem shell. Agentes instalados pelo npm viram atalhos `.cmd` (`claude.cmd`, `codex.cmd`), que o `execFile` não encontra nem executa sem shell desde o Node 18.20.2 e 20.12.2 (CVE-2024-27980). Agentes instalados como `.exe` nativo (como o instalador do Claude Code) são encontrados. A falha pesa: o editor só oferece modelos de agentes detectados, e só esses recebem o bloco de ligação. Sem detecção, o app não serve para nada. `opencode models` passa pelo mesmo `runCommand`.
2. **Comandos de delegação.** `PLAYBOOK_DELEGATED=1 <comando> "<marcador>\n<task>" < /dev/null` (`src/server/delegation.ts`) é sintaxe POSIX. O Claude Code roda comandos pelo Git Bash no Windows, então funcionaria. O Codex e o OpenCode usam PowerShell, onde a atribuição `VAR=1` e o `< /dev/null` não funcionam.
3. **Navegador de pastas.** `src/server/folder-browser.ts` sobe com `dirname`. Não há como sair de uma unidade (`C:\`) para outra (`D:\`).

**Blocked by:** None (can start immediately)

**Status:** done

- [x] O sistema operacional entra pelas dependências injetadas do app (como `home`), para que os testes simulem Windows em Linux
- [x] No Windows, `runCommand` executa atalhos `.cmd` e `.bat` dos agentes, sem abrir brecha de injeção. Os argumentos usados hoje são fixos (`--version`, `models`), e qualquer argumento passado por shell precisa ser escapado
- [x] No Windows, cada papel com comando de delegação mostra duas formas, rotuladas como "POSIX shell (bash, zsh, Git Bash)" e "PowerShell". O texto do playbook diz para usar a do shell em que o orquestrador roda. Em Linux e macOS, só a forma POSIX aparece, como hoje
- [x] A forma PowerShell não define `PLAYBOOK_DELEGATED`, porque `$env:` vale para o resto da sessão (ADR 0005). Ela mantém a primeira linha `[agent-playbook: delegated task]` e não deixa o agente esperando a entrada padrão (o equivalente ao `< /dev/null`, por exemplo `$null | <comando>`). Confirme no relatório que a forma escolhida funciona no PowerShell 5.1 e no 7
- [x] O argumento com a tarefa na forma PowerShell usa as regras de aspas do PowerShell. A regra "keep that first line and replace `<task>`" do playbook continua valendo nas duas formas
- [x] O navegador de pastas lista as unidades disponíveis no Windows quando o usuário sobe acima da raiz de uma unidade
- [x] README: a seção "Agentes suportados" deixa de dizer que só Linux e macOS são suportados e explica as duas formas de comando no Windows
- [x] Testes cobrem, com o sistema simulado como Windows: detecção de um agente `.cmd`, a listagem do OpenCode, as duas formas de comando no Markdown gerado e a listagem de unidades. Os testes de Linux e macOS continuam iguais

**Validação pendente num Windows real:** os critérios foram cobertos com o sistema simulado como Windows em Linux. Falta conferir à mão, no PowerShell 5.1 e no 7, que `$null | <agente> ... '<marcador>`+quebra de linha+`<task>'` entrega a tarefa inteira (com a quebra de linha) e fecha a entrada padrão, tanto pelos atalhos `.ps1` quanto pelos `.cmd` do npm; e, no app, a detecção pelos `.cmd`, `opencode models` e a lista de unidades.
