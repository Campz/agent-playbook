# 03: Catálogo e modelos sem classificação

**What to build:** A tela de detecção passa a mostrar os modelos de cada agente com faixa de custo, faixa de capacidade e esforços suportados, vindos do catálogo curado embutido mesclado com a listagem ao vivo de cada agente (OpenCode lista modelos; Codex mantém um cache local de modelos). Modelos descobertos ao vivo e ausentes do catálogo aparecem destacados como modelos sem classificação; o desenvolvedor informa as faixas de custo e capacidade, e a classificação persiste nos dados globais, valendo para todos os projetos.

**Blocked by:** 02 (Detecção de agentes)

**Status:** done

- [x] Catálogo curado embutido com modelos, faixas e esforços por agente
- [x] Listagem ao vivo mesclada ao catálogo para os agentes que suportam
- [x] Modelos desconhecidos aparecem como sem classificação, destacados na UI
- [x] Desenvolvedor classifica um modelo pela UI/API; a classificação persiste entre sessões e projetos
- [x] Classificações do desenvolvedor não alteram o catálogo curado
- [x] Testes cobrem a mesclagem, o modelo desconhecido e a persistência da classificação
