# Suporte total a Windows

O app passa a suportar Windows no mesmo nível de Linux e macOS: detectar os agentes, listar modelos, instalar o bloco de ligação e gerar comandos de delegação que o orquestrador consiga rodar. No Windows, os orquestradores não usam o mesmo shell: o Claude Code roda comandos pelo Git Bash, e o Codex e o OpenCode usam PowerShell. Por isso o playbook gerado no Windows traz cada comando nas duas formas, POSIX e PowerShell, e o orquestrador usa a do shell em que roda.

A forma PowerShell não define `PLAYBOOK_DELEGATED`. `$env:PLAYBOOK_DELEGATED=1` valeria para o resto da sessão do shell, e o próprio orquestrador passaria a se ver como delegado. A primeira linha da tarefa, `[agent-playbook: delegated task]`, já basta para o bloco de ligação reconhecer o delegado. Rejeitamos gerar um comando só para `cmd.exe`, porque nenhum dos orquestradores suportados usa esse shell.
