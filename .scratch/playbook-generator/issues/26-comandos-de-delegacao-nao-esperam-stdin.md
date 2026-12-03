# 26: Comandos de delegação não ficam esperando a entrada padrão

**What to build:** Quando a entrada padrão não é um terminal, `codex exec` lê o stdin até o fim para juntar ao prompt. Se o orquestrador rodar o comando com o stdin ligado a um pipe ou socket que nunca fecha, o Codex fica parado sem nem iniciar a sessão. Isso aconteceu numa delegação real: o Codex ficou 10 minutos parado até ser interrompido, e a mesma tarefa terminou em segundos com `< /dev/null`. Os comandos gerados passam a fechar a entrada padrão, para que a delegação não dependa de como o orquestrador abre o shell.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Os comandos gerados para Codex, Claude Code e OpenCode terminam com `< /dev/null`, depois do argumento entre aspas com o marcador e `<task>`
- [ ] Os testes que conferem os comandos gerados passam a esperar o redirecionamento
- [ ] A seção **Agentes suportados** do README mostra os comandos atualizados
