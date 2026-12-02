# 20: Abrir projeto por navegador de pastas

**What to build:** Hoje um projeto só entra na lista de projetos recentes quando o app é executado dentro dele pelo terminal; na interface só aparecem o modo sem projeto e os projetos já abertos assim. O navegador não entrega o caminho de pastas locais, então a seleção passa a ser feita pelo servidor local: um botão "Abrir projeto…" no cabeçalho abre uma janela com um navegador de pastas que começa na pasta pessoal. O desenvolvedor entra nas pastas com clique, volta pelos níveis do caminho (breadcrumb) e vê destacadas as pastas que são repositório git, com a ação "Abrir". No topo da janela há atalhos: pasta pessoal, as pastas que contêm os projetos recentes e os próprios projetos recentes. Abrir um projeto tem exatamente o mesmo efeito que trocar para um projeto recente (raiz do git, exclusão no `.git/info/exclude`, playbook efetivo) e o adiciona à lista de recentes. Escolher uma subpasta de um repositório abre a raiz desse repositório.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Botão "Abrir projeto…" no cabeçalho abre a janela do navegador de pastas
- [ ] A listagem mostra apenas nomes de subpastas (nunca conteúdo de arquivos), ordenadas, com pastas ocultas escondidas por padrão e uma opção para mostrá-las
- [ ] Pastas que são repositório git aparecem destacadas e podem ser abertas; uma subpasta de repositório abre a raiz dele
- [ ] Breadcrumb para voltar níveis e atalhos para a pasta pessoal, pastas-mãe dos projetos recentes e projetos recentes
- [ ] Abrir reaproveita o mesmo caminho de código da troca de projeto recente e adiciona o projeto aos recentes
- [ ] Pastas sem permissão de leitura ou inexistentes geram mensagem clara, sem quebrar a janela
- [ ] Testes da API cobrem a listagem (somente pastas, ocultas, marcação de repositório git, pasta sem permissão, caminho inexistente) e a abertura de uma subpasta de repositório
