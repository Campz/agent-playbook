# 18: Regenerar o markdown dos projetos recentes quando um preset muda

**What to build:** Hoje, ao editar um preset, trocar o preset ativo ou apagar um preset, o app só regenera o `.playbook/playbook.md` do projeto aberto. Outros projetos que dependem daquele preset ficam com o markdown antigo, e o orquestrador segue a versão desatualizada neles até o projeto ser aberto de novo no app. Passa a ser: a cada mudança que altere o playbook efetivo de um projeto (preset editado ou renomeado, ativo trocado, preset escolhido apagado), o app regenera o `.playbook/playbook.md` de todos os projetos da lista de projetos recentes que dependem daquele preset, diretamente ou por usarem o preset ativo. Só são tocados projetos que já têm `.playbook/`; projetos sem `.playbook/` continuam usando o markdown global, que já é regenerado. Projetos indisponíveis são ignorados sem erro.

**Blocked by:** 17 (Preset por projeto)

**Status:** ready-for-agent

- [ ] Editar ou renomear um preset regenera o markdown de todos os projetos recentes com `.playbook/` que o escolheram
- [ ] Trocar o preset ativo regenera o markdown dos projetos recentes com `.playbook/` que usam o ativo
- [ ] Apagar um preset regenera o markdown dos projetos recentes que o escolheram, já com o fallback para o ativo
- [ ] Projetos recentes sem `.playbook/` não ganham arquivos novos
- [ ] Projetos recentes indisponíveis (caminho apagado ou que não é mais repositório git) são ignorados sem erro
- [ ] A regeneração usa o mesmo código da regeneração do projeto aberto, incluindo validação de atribuições
- [ ] Testes cobrem os três gatilhos com dois ou mais projetos recentes, o projeto sem `.playbook/` e o projeto indisponível
