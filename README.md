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

As faixas são relativas. O custo vai de grátis a baixo, médio e alto. A capacidade é um inteiro de 1 a 5, sendo 5 o nível mais forte.

A detecção mostra os modelos curados de cada agente instalado, mesmo se estiverem ausentes da listagem local. O Codex acrescenta modelos visíveis do cache `~/.codex/models_cache.json` e usa os esforços do cache quando disponíveis. O OpenCode acrescenta os modelos retornados por `opencode models` e usa variantes, com a lista de esforços vazia. O Claude Code usa o catálogo. O botão **Detectar novamente** atualiza as listagens.

Modelos descobertos fora do catálogo ficam sem classificação até o desenvolvedor informar o custo e a capacidade. A classificação vale para todos os projetos e é salva em `~/.config/playbook-generator/model-classifications/`.

- `GET /api/models` lista os modelos por agente instalado. O campo `classification` indica a origem das faixas (`curated`, `developer` ou `unclassified`).
- `PUT /api/classifications` recebe `agentId`, `modelId`, `costTier` e `capabilityTier` em JSON. Custo aceita `free`, `low`, `medium` e `high`. Capacidade aceita os inteiros de `1` a `5`.

Ao ler classificações salvas na escala antiga, o app converte `low` (baixa) em `2`, `medium` (média) em `3` e `high` (alta) em `4`. Os arquivos existentes são mantidos e cada novo salvamento usa a escala numérica.

## Presets

Cada papel padrão exige uma capacidade mínima. O Econômico escolhe o modelo elegível de menor custo. O Balanceado escolhe a menor capacidade suficiente e depois o menor custo. Para Operador principal, o Balanceado exige também um modelo pago, inclusive quando há um modelo grátis com capacidade suficiente. O Agressivo escolhe a maior capacidade e depois o menor custo. Empates restantes são resolvidos pelos IDs do agente e do modelo, em ordem crescente.

O Econômico usa o menor esforço suportado. O Balanceado usa o esforço preferido do papel quando o modelo oferece esse nível. Operador pesado prefere `high` e Operador econômico prefere `low`. Nos demais casos, o Balanceado usa `medium` ou o nível suportado mais próximo e desempata pelo menor. O Agressivo sobe para o próximo nível suportado pelo modelo escolhido, tomando como base o esforço que o Balanceado usaria nesse mesmo modelo. Quando não há nível superior, mantém o esforço.

A ordem é `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, `ultra`. Quando o modelo oferece apenas níveis fora dessa ordem, o app usa o primeiro em ordem de ID, salvo se o esforço preferido aplicável estiver disponível. A atribuição do OpenCode não inclui esforço.
