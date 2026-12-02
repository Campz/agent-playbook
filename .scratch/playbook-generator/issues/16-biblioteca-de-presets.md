# 16: Biblioteca de presets

**What to build:** O desenvolvedor mantém uma biblioteca pessoal de presets (playbooks com nome) na pasta global do app: cria, renomeia, duplica, edita e apaga presets, e marca um como preset ativo, que vale para os projetos que não escolheram outro. Sempre existe exatamente um preset ativo, e ele não pode ser apagado. O markdown global passa a ser gerado a partir do preset ativo, no mesmo caminho de hoje, de modo que o bloco instalado nos orquestradores continua válido. Um playbook global salvo antes desta mudança é migrado automaticamente para o preset "Meu playbook", marcado como ativo.

**Blocked by:** 15 (Remover presets automáticos e classificações)

**Status:** ready-for-agent

- [ ] Criar preset (a partir dos papéis padrão ou duplicando outro), renomear, editar e apagar
- [ ] Nomes de preset obrigatórios e únicos, com mensagens claras
- [ ] Exatamente um preset ativo; trocar o ativo regenera o markdown global
- [ ] O preset ativo não pode ser apagado
- [ ] O primeiro salvamento numa instalação nova cria um preset e o marca como ativo
- [ ] Playbook global existente migra para "Meu playbook" ativo, sem perda de papéis
- [ ] O caminho do markdown global não muda; o bloco dos orquestradores continua válido
- [ ] UI: lista de presets, marcação do ativo, ações de criar/duplicar/renomear/apagar e edição do preset selecionado
- [ ] Testes cobrem as operações, a regra do ativo, a migração e a regeneração do markdown
