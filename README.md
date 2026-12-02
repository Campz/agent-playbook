# Playbook Generator

O Playbook Generator inicia um app local que abre no navegador. Execute-o de dentro de um repositório Git para abrir no modo projeto ou de outro diretório para abrir no modo global.

## Desenvolvimento

Requer Node.js 24 ou posterior, npm e Git.

- `npm ci` instala as dependências.
- `npm run dev` inicia o Vite com a API local e abre o navegador.
- `npm run build` verifica os tipos, compila o servidor e gera a interface em `dist/`.
- `npm start` inicia o app compilado.
- `npm test` executa os testes da API.

Para instalar o CLI a partir do código-fonte, rode `npm pack` e instale o pacote gerado com `npm install --global ./playbook-generator-0.1.0.tgz`. Depois, execute `playbook-generator` no diretório que deseja usar.

## Catálogo de modelos

O catálogo apenas lista os modelos de cada agente instalado e os esforços que cada um suporta. O app não classifica modelos nem sugere atribuições: quem escolhe o modelo de cada papel é o desenvolvedor.

A detecção mostra os modelos curados de cada agente instalado, mesmo se estiverem ausentes da listagem local. O Codex acrescenta modelos visíveis do cache `~/.codex/models_cache.json` e usa os esforços do cache quando disponíveis. O OpenCode acrescenta os modelos retornados por `opencode models` e usa variantes, com a lista de esforços vazia. O Claude Code usa o catálogo. O botão **Detectar novamente** atualiza as listagens. Todos os modelos listados, curados ou descobertos ao vivo, podem ser escolhidos no editor.

- `GET /api/models` lista os modelos por agente instalado, cada um com `id` e `efforts`.

Na primeira vez, depois da detecção, **Continuar** abre o editor com os papéis padrão sem atribuição. Nada é salvo até o desenvolvedor salvar o playbook.

## Preset do projeto

No modo projeto, o editor do playbook do projeto tem o seletor **Preset do projeto**. Sem escolha (**Usar o preset ativo**), o projeto usa o preset ativo e acompanha as trocas do ativo. A escolha fica em `.playbook/preset.json` (`{ "id": "<id do preset>" }`); os ajustes do projeto continuam em `.playbook/playbook.yaml` e o resultado em `.playbook/playbook.md`.

Trocar o preset do projeto recalcula o playbook efetivo e regenera `.playbook/playbook.md`. Os ajustes já salvos são mantidos como estão no arquivo, e cada um é aplicado sobre a nova base:

- um ajuste cujo papel existe na nova base continua valendo (substituído ou desativado);
- uma substituição cujo papel não existe na nova base aparece como papel adicionado;
- uma desativação cujo papel não existe na nova base é ignorada.

O editor lista esses ajustes sem papel correspondente. Voltar ao preset anterior restaura as marcações originais. Salvar o playbook do projeto regrava os ajustes sobre a base atual (a substituição vira uma adição e a desativação ignorada é descartada).

Editar ou salvar um preset, ou trocar o preset ativo, regenera o Markdown do projeto aberto quando ele usa esse preset, diretamente ou pelo ativo. Se o preset escolhido for apagado, o projeto volta a usar o preset ativo e o editor mostra um aviso até que outro preset seja escolhido ou a escolha seja limpa.

- `GET /api/playbook/project/preset` retorna `{ presetId, base, warning }`; `presetId` é `null` sem escolha.
- `PUT /api/playbook/project/preset` com `{ "id": "<id>" }` escolhe o preset; `DELETE` limpa a escolha. Ambos retornam o playbook do projeto.
- `GET /api/playbook/project` inclui `base` (`id`, `name`, `usesActive`), `chosenPresetId`, `warning` e `detachedOperations` quando houver.
