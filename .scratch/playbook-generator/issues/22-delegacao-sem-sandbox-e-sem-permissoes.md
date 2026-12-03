# 22: Comandos de delegação rodam sem sandbox e sem pedir permissão

**What to build:** Os comandos de delegação gerados não funcionam sozinhos na primeira vez. `codex exec` roda por padrão com sandbox `read-only`, que impede o Codex delegado de editar arquivos. No Ubuntu 24.04 o sandbox nem chega a subir: o AppArmor (`kernel.apparmor_restrict_unprivileged_userns = 1`) bloqueia o bwrap que vem junto com o Codex, e o caminho desse bwrap muda a cada versão, então um perfil do AppArmor não resolve de forma estável. `claude -p` bloqueia edições e comandos de shell sem um modo de permissão. Como o orquestrador precisa delegar sem depender do desenvolvedor, cada comando gerado passa a dispensar sandbox e confirmações.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Codex: `codex exec --dangerously-bypass-approvals-and-sandbox -m <modelo> -c model_reasoning_effort=<esforço> "<marcador>\n<task>"`
- [x] Claude Code: `claude -p --dangerously-skip-permissions --model <modelo> --effort <esforço> "<marcador>\n<task>"`
- [x] OpenCode: `opencode run --auto -m <modelo> "<marcador>\n<task>"`
- [x] Os testes que conferem os comandos gerados passam a esperar as novas opções
- [x] A spec (história 66) menciona que os comandos rodam sem sandbox e sem confirmações
