# 25: Decidir se o app suporta Windows

**What to build:** Hoje o app só funciona de ponta a ponta em Linux e macOS. No Windows:

- a detecção usa `execFile` sem shell, que não encontra os atalhos `.cmd` que o npm instala (`claude.cmd`, `codex.cmd`), então nenhum agente seria detectado;
- os comandos de delegação gerados são de shell POSIX (`PLAYBOOK_DELEGATED=1 comando ...` e aspas simples), que não rodam no PowerShell nem no cmd;
- os caminhos das instruções globais seguem as convenções de Linux e macOS.

Falta decidir se o Windows entra no escopo. Se entrar, o playbook precisa de comandos para PowerShell (por exemplo `$env:PLAYBOOK_DELEGATED=1; codex exec ...`), ou de uma forma de passar a variável que funcione nos dois shells, e a detecção precisa resolver os `.cmd`. Se não entrar, o app avisa ao iniciar no Windows que o sistema não é suportado.

**Blocked by:** None (can start immediately)

**Status:** needs-triage

- [ ] Decisão registrada (suportar ou não), em ADR se for suportar
- [ ] Critérios de implementação definidos a partir da decisão
