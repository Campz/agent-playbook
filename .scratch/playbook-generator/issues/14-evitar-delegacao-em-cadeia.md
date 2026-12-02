# 14: Evitar delegação em cadeia

**What to build:** Quando o orquestrador delega uma tarefa a outro agente (ex.: `codex exec ...`), o agente delegado também lê o seu arquivo de instruções global. Se o bloco do playbook estiver instalado nele, ele se comporta como orquestrador e pode delegar de novo, causando ciclos ou trabalho feito pelo agente errado. Hoje, a única proteção é instalar o bloco apenas no agente usado como orquestrador. Toda delegação passa a ser marcada como tal, e o bloco instalado passa a instruir o agente a não delegar quando estiver atuando como delegado. Assim fica seguro instalar o bloco em todos os agentes.

A marcação é dupla, porque um agente nem sempre consulta o ambiente:
- **variável de ambiente** nos comandos de delegação gerados (ex.: `PLAYBOOK_DELEGATED=1 codex exec ...`);
- **marcador no texto da tarefa**: o markdown instrui o orquestrador a iniciar toda tarefa delegada, inclusive para subagentes nativos, com uma linha fixa identificando-a como delegada pelo playbook.

O bloco instalado nos orquestradores passa a dizer: se a variável estiver definida ou a tarefa começar com o marcador, você é um delegado: execute a tarefa diretamente, não leia o playbook e não delegue.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Os comandos de delegação gerados para Claude Code, Codex e OpenCode definem a variável de ambiente de delegação
- [ ] O markdown gerado instrui o orquestrador a iniciar toda tarefa delegada (CLI ou subagente nativo) com o marcador fixo
- [ ] O bloco instalado nos orquestradores contém a regra do delegado (variável ou marcador → executar sem ler o playbook e sem delegar)
- [ ] Blocos instalados antes desta mudança aparecem como desatualizados na aba Orquestradores e podem ser atualizados
- [ ] Testes cobrem os comandos com a variável, o marcador no markdown, a regra no bloco e o status desatualizado de um bloco antigo
