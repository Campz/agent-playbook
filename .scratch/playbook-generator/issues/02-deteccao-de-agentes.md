# 02: Detecção de agentes

**What to build:** O app detecta quais agentes (Claude Code, Codex, OpenCode) estão instalados executando cada CLI para confirmar que funciona, e mostra uma tela de detecção com cada agente e sua versão. Um shim no PATH que falha ao executar não conta como instalado. O desenvolvedor pode refazer a detecção sob demanda.

**Blocked by:** 01 (Esqueleto do app: abrir no modo projeto ou global)

**Status:** done

- [x] Um adaptador por agente, com interface comum, implementa a detecção
- [x] Agente cuja execução falha (ex.: shim quebrado) é reportado como não instalado
- [x] A API retorna agentes detectados com versão; a UI os exibe
- [x] Ação de refazer detecção na UI e na API
- [x] Testes cobrem: todos instalados, só um instalado, shim quebrado
