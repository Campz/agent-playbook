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
