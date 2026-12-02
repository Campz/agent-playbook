# 17: Preset por projeto

**What to build:** No modo projeto, o desenvolvedor escolhe qual preset o projeto usa; sem escolha, o projeto usa o preset ativo. Os ajustes do projeto (adicionar, substituir, desativar papéis) continuam aplicados por cima do preset escolhido, e o `.playbook/playbook.md` reflete o resultado. Editar um preset reflete em todos os projetos que o usam. Se o preset escolhido por um projeto for apagado, o projeto volta a usar o preset ativo e a UI mostra um aviso.

**Blocked by:** 16 (Biblioteca de presets)

**Status:** ready-for-agent

- [ ] A escolha de preset do projeto é salva em `.playbook/` e é opcional
- [ ] Sem escolha, o projeto usa o preset ativo e acompanha trocas do ativo
- [ ] Ajustes do projeto aplicados sobre o preset escolhido, com as marcações herdado/substituído/desativado/adicionado
- [ ] Trocar o preset do projeto recalcula o playbook efetivo e regenera `.playbook/playbook.md`
- [ ] Editar um preset regenera o markdown dos projetos abertos que o usam
- [ ] Preset escolhido apagado: o projeto volta ao ativo e a UI avisa
- [ ] UI: seletor de preset no editor do projeto
- [ ] Testes cobrem escolha, fallback para o ativo, ajustes sobre o preset escolhido e preset apagado
