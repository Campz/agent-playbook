# 24: Respeitar as pastas de configuração personalizadas dos agentes

**What to build:** O app monta os caminhos dos agentes sempre a partir da pasta pessoal: `~/.codex/` (cache de modelos e `AGENTS.md`), `~/.claude/CLAUDE.md` e `~/.config/opencode/AGENTS.md`. Quem mudou essas pastas pelas variáveis de ambiente dos próprios agentes fica sem a listagem ao vivo do Codex e recebe o bloco de ligação num arquivo que o agente não lê. O app passa a usar as mesmas variáveis que os agentes.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Codex: `CODEX_HOME`, quando definida, substitui `~/.codex` para o `models_cache.json` e o `AGENTS.md`
- [ ] Claude Code: `CLAUDE_CONFIG_DIR`, quando definida, substitui `~/.claude` para o `CLAUDE.md`
- [ ] OpenCode: `XDG_CONFIG_HOME`, quando definida, substitui `~/.config` para `opencode/AGENTS.md`
- [ ] As variáveis entram pelas dependências injetadas do app (como `home`), não lidas direto de `process.env` nos adapters, para que os testes as controlem
- [ ] A gravação das instruções (`writeInstructions` em `src/server/orchestrator-binding.ts`) continua funcionando quando o caminho fica fora da pasta pessoal; hoje o laço que cria as pastas sobe até encontrar `home` e não prevê isso
- [ ] A aba Orquestrador mostra o caminho efetivo de cada arquivo
- [ ] Testes cobrem cada variável definida e ausente
