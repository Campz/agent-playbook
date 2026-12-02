# 13: "Usar e editar" preset e opção Personalizado

**What to build:** Na tela de presets, o desenvolvedor não percebe que pode editar um preset e não tem como começar um playbook personalizado. O botão "Usar este preset" já abre o editor preenchido, mas o texto sugere adotar o preset sem mudanças; e, no fluxo da primeira vez, só há os três cartões, sem caminho para o editor sem escolher um preset. O botão passa a ser "Usar e editar"; o editor indica de qual preset o rascunho partiu ("Baseado no preset Balanceado") até ser salvo; e a tela de presets ganha um quarto cartão, "Personalizado", que abre o editor com os papéis padrão sem atribuição. O preset continua sendo apenas ponto de partida: nada é salvo até o desenvolvedor salvar o playbook, e não existem presets salvos pelo desenvolvedor.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] O botão de cada preset diz "Usar e editar" e abre o editor com o preset, sem salvar
- [ ] O editor mostra "Baseado no preset <nome>" enquanto o rascunho vier de um preset e ainda não tiver sido salvo
- [ ] A tela de presets tem o cartão "Personalizado", que abre o editor com os papéis padrão sem atribuição, sem salvar
- [ ] "Personalizado" funciona no fluxo da primeira vez e também quando já existe playbook (substituindo o rascunho do editor no escopo atual)
- [ ] Funciona nos escopos global e projeto, respeitando as regras existentes (primeiro salvamento cria o global; no projeto, herdado/substituído/desativado/adicionado)
- [ ] Testes da API cobrem o que for exposto pelo servidor para o cartão Personalizado (papéis padrão sem atribuição); o fluxo da UI é verificado no navegador
