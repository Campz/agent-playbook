# 19: Redesenho da interface

**What to build:** A interface atual é longa e difícil de usar: a tela de agentes lista todos os modelos de cada agente expandidos; a seção Orquestradores fica fixa no fim de todas as telas e acaba escondida, embora seja uma etapa importante; e o editor de playbook é um cartão único com uma rolagem enorme. A interface passa por um redesenho minimalista e elegante, organizado em abas:

- **Agentes**: mostra de forma compacta apenas os agentes detectados (nome, versão, status), com os modelos e esforços de cada agente disponíveis sob demanda (ex.: expandir ou abrir detalhes), recolhidos por padrão.
- **Playbook**: presets e o playbook do projeto. O editor deixa de ser um cartão com rolagem gigante: os papéis aparecem como uma lista compacta, cada linha com o nome do papel e um resumo da atribuição (agente · modelo · esforço), e a edição de um papel acontece num painel de detalhe do papel selecionado. A prévia do markdown fica disponível sob demanda, sem ocupar a tela o tempo todo.
- **Orquestrador**: aba própria, não mais fixa embaixo das outras telas. Um seletor escolhe o agente orquestrador entre os detectados, mostra o status da instalação do bloco nele, a prévia da diferença e a confirmação para instalar ou atualizar. Ao trocar de orquestrador, a aba oferece remover o bloco do orquestrador anterior (também com prévia e confirmação); instalar em mais de um agente continua possível, mas não é o caminho principal.

O comportamento (APIs, regras de presets, playbook do projeto, validação, ligação com orquestradores, projetos recentes) não muda.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Navegação por abas: Agentes, Playbook e Orquestrador, com o seletor de projetos recentes no cabeçalho
- [ ] Aba Agentes compacta; modelos e esforços de cada agente só aparecem sob demanda
- [ ] Editor de playbook com lista compacta de papéis e painel de detalhe do papel selecionado; sem rolagem gigante
- [ ] Prévia do markdown sob demanda
- [ ] Biblioteca de presets e seletor de preset do projeto integrados à aba Playbook sem poluir o editor
- [ ] Aba Orquestrador com seletor de agente, status, prévia da diferença e confirmação; ao trocar, oferece remover do anterior
- [ ] Orquestradores não aparecem mais fixos embaixo das outras telas
- [ ] Visual minimalista e consistente (tipografia, espaçamento, cores e estados), funcionando em telas largas e estreitas
- [ ] Fluxo da primeira vez continua: detecção → editor; nenhuma API muda de comportamento; todos os testes continuam passando
