# 11: Escala de capacidade de 1 a 5 nos presets

**What to build:** Os presets gerados hoje não refletem escolhas sensatas: com capacidade em apenas três níveis (baixa, média, alta), o Opus 5.5 empata com o Sol e nunca é escolhido (o Agressivo usa `gpt-6.2-sol` em todos os papéis), e modelos gratuitos do OpenCode empatam com pagos e acabam como Operador principal no Balanceado. A capacidade do catálogo, das classificações do desenvolvedor e a capacidade exigida dos papéis padrão passam a usar uma escala de 1 a 5, o catálogo curado é reclassificado nessa escala, e as regras de esforço dos presets passam a considerar um esforço preferido opcional por papel padrão (ex.: Operador pesado prefere alto, Operador econômico prefere baixo). A tabela de papéis do desenvolvedor serve de referência para avaliar o Balanceado: Arquiteto e UI/UX → Opus 5.5 médio; Operador principal → Sol médio; Operador pesado → Sol alto; Operador econômico → Luna baixo; Auxiliar e Testes unitários com cenários descritos → OpenCode gratuito.

**Blocked by:** 06 (Presets e fluxo da primeira vez), 03 (Catálogo e modelos sem classificação)

**Status:** ready-for-agent

- [ ] Capacidade usa a escala 1 a 5 no catálogo, nas classificações do desenvolvedor, nos papéis padrão e na API/UI
- [ ] Classificações já salvas na escala antiga (baixa/média/alta) continuam carregando, convertidas para a nova escala
- [ ] Catálogo curado reclassificado; Opus 5.5 é escolhido pelo Agressivo onde for o mais forte
- [ ] Modelos gratuitos não são escolhidos para Operador principal no Balanceado
- [ ] Papel padrão pode ter esforço preferido, usado pelos presets quando o modelo suporta
- [ ] Os presets continuam determinísticos
- [ ] Testes cobrem a nova escala, a conversão de classificações antigas e um fixture que reproduz a tabela de referência
