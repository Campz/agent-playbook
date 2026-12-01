# 09: Atribuições inválidas

**What to build:** Ao abrir um playbook (global ou efetivo do projeto), o app valida cada atribuição contra os agentes detectados e o catálogo e marca as atribuições inválidas na UI (agente não detectado ou modelo fora do catálogo). O markdown continua sendo gerado, com as atribuições inválidas marcadas para que o orquestrador faça esse trabalho ele mesmo.

**Blocked by:** 05 (Markdown gerado e prévia)

**Status:** ready-for-agent

- [ ] Atribuição com agente não detectado é marcada como inválida
- [ ] Atribuição com modelo fora do catálogo é marcada como inválida
- [ ] UI destaca as atribuições inválidas
- [ ] Markdown gerado mesmo com atribuições inválidas, marcando-as
- [ ] Testes cobrem os dois tipos de invalidez e o markdown resultante
