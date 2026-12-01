# 02: Detecção de agentes

**What to build:** O app detecta quais agentes (Claude Code, Codex, OpenCode) estão instalados executando cada CLI para confirmar que funciona, e mostra uma tela de detecção com cada agente e sua versão. Um shim no PATH que falha ao executar não conta como instalado. O desenvolvedor pode refazer a detecção sob demanda.

**Blocked by:** 01 (Esqueleto do app: abrir no modo projeto ou global)

**Status:** ready-for-agent

- [ ] Um adaptador por agente, com interface comum, implementa a detecção
- [ ] Agente cuja execução falha (ex.: shim quebrado) é reportado como não instalado
- [ ] A API retorna agentes detectados com versão; a UI os exibe
- [ ] Ação de refazer detecção na UI e na API
- [ ] Testes cobrem: todos instalados, só um instalado, shim quebrado
