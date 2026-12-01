# 06: Presets e fluxo da primeira vez

**What to build:** Sem playbook existente, o app conduz o fluxo da primeira vez: detecção, depois os três presets (Econômico, Balanceado, Agressivo) lado a lado com indicador relativo de custo e capacidade (sem estimativa em moeda), depois o editor carregado com o preset escolhido. Os presets são gerados deterministicamente a partir dos modelos classificados disponíveis: Econômico escolhe o mais barato que atende a capacidade exigida por cada papel, Balanceado o melhor custo-benefício, Agressivo o mais forte. Modelos sem classificação são ignorados; papéis que nenhum modelo atende ficam sem atribuição.

**Blocked by:** 04 (Editor do playbook global)

**Status:** ready-for-agent

- [ ] Os três presets gerados a partir dos modelos disponíveis e classificados
- [ ] Mesma entrada produz sempre os mesmos presets
- [ ] Máquina com um único agente gera presets completos com os modelos dele
- [ ] Modelos sem classificação ignorados pelos presets
- [ ] Papel sem modelo que atenda fica sem atribuição
- [ ] UI compara os presets lado a lado com indicador relativo de custo/capacidade
- [ ] Escolher um preset abre o editor com ele carregado
- [ ] Testes cobrem as três regras, determinismo, agente único e papel sem atribuição
