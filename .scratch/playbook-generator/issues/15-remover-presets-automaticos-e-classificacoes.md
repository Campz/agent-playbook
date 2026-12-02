# 15: Remover presets automáticos e classificações

**What to build:** O app deixa de sugerir e classificar modelos (ADR-0004). Saem os presets automáticos (Econômico, Balanceado, Agressivo) e sua tela, as faixas de custo e capacidade do catálogo, as classificações feitas pelo desenvolvedor (com o formulário e o armazenamento), e a capacidade exigida e o esforço preferido dos papéis padrão. O catálogo passa a apenas listar os modelos de cada agente detectado (curados e descobertos ao vivo) com os esforços suportados, e todos ficam disponíveis no editor. No fluxo da primeira vez, depois da detecção o desenvolvedor vai direto ao editor com os papéis padrão sem atribuição.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Gerador de presets, rota de presets e tela de presets removidos
- [ ] Faixas de custo e capacidade removidas do catálogo, da API e da UI
- [ ] Classificações removidas (rota, arquivo, formulário); um arquivo de classificações antigo na home é ignorado sem erro
- [ ] Papéis padrão sem capacidade exigida nem esforço preferido
- [ ] Modelos descobertos ao vivo aparecem como disponíveis, sem destaque de 'sem classificação', e podem ser escolhidos no editor
- [ ] Primeira vez: detecção → editor com papéis padrão sem atribuição; o cartão Personalizado deixa de existir porque o editor já parte dele
- [ ] Validação de atribuições continua funcionando (agente, modelo e esforço)
- [ ] Testes de presets e classificações removidos ou reescritos; os demais continuam passando
