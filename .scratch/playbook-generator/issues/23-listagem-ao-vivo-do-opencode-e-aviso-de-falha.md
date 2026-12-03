# 23: Listagem ao vivo do OpenCode não estoura o tempo e falhas aparecem na interface

**What to build:** `opencode models` roda com o mesmo limite de 5 s usado para `--version`. Na primeira chamada numa máquina, o OpenCode atualiza o cache de modelos e levou 7,5 s (as seguintes levam 0,1 s). Com isso, na primeira execução do app a listagem ao vivo falha e o app mostra só os modelos curados, sem avisar. A listagem de modelos passa a ter um limite próprio, mais folgado. Quando uma listagem ao vivo falha (tempo esgotado, saída inválida ou cache do Codex ausente), a interface avisa que só os modelos curados estão sendo mostrados e sugere **Detectar novamente**.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A listagem de modelos usa um limite de tempo próprio (30 s), separado do limite de `--version`
- [ ] `GET /api/models` informa, por agente, se a listagem ao vivo falhou, sem quebrar o formato atual (`id`, `efforts`)
- [ ] O Codex sem `models_cache.json` conta como listagem ao vivo indisponível
- [ ] O Claude Code, que não tem listagem ao vivo, não mostra aviso
- [ ] A interface mostra o aviso no agente afetado, com sugestão de **Detectar novamente**
- [ ] Testes cobrem tempo esgotado, saída inválida, cache ausente e o caminho feliz
