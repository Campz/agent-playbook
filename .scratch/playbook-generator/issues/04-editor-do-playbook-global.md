# 04: Editor do playbook global

**What to build:** O desenvolvedor edita seu playbook global visualmente: uma lista de cartões de papel, começando pelos papéis padrão (Arquiteto, Operador principal, Operador pesado, Operador econômico, Auxiliar, Design System, UI/UX, Telas a partir de design pronto, Testes unitários com cenários descritos) com "quando usar" já escrito. Cada cartão tem nome, "quando usar" e atribuição (agente, modelo, esforço), com seletores que só oferecem combinações válidas. É possível renomear, remover e criar papéis, e salvar explicitamente; o playbook global é persistido como YAML validado por schema.

**Blocked by:** 03 (Catálogo e modelos sem classificação)

**Status:** done

- [x] Papéis padrão com "quando usar" disponíveis em um playbook novo
- [x] Seletor de agente lista só agentes detectados; modelo filtra pelo agente; esforço filtra pelo modelo
- [x] Renomear, remover, criar papel e editar "quando usar" funcionam
- [x] Cada papel tem id estável; atribuição tem exatamente um agente, um modelo e um esforço (ou nenhuma)
- [x] Salvar grava o YAML do playbook global nos dados globais
- [x] Edições inválidas (nome vazio, nome duplicado) são rejeitadas com mensagem clara
- [x] Arquivo YAML que falha no schema é reportado sem derrubar o app
- [x] Testes cobrem salvar/recarregar, validação e erro de schema
