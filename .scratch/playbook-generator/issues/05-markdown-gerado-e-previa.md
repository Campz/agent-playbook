# 05: Markdown gerado e prévia

**What to build:** A cada salvamento, o app gera o markdown de instruções em inglês que o orquestrador lê: cada papel com seu "quando usar" (no idioma em que o desenvolvedor escreveu) e o comando exato de delegação da sua atribuição, montado pelo adaptador do agente (Claude Code com modelo e esforço em modo não interativo, Codex exec com modelo e esforço de raciocínio, OpenCode run com modelo/variante). Inclui as regras fixas: uma delegação por vez no mesmo diretório; se a delegação falhar, fazer o trabalho e avisar qual papel falhou; papéis sem atribuição ficam com o orquestrador; quando a atribuição aponta para o próprio agente do orquestrador, usar subagentes nativos. O editor mostra uma prévia ao vivo do markdown.

**Blocked by:** 04 (Editor do playbook global)

**Status:** done

- [x] Markdown global regenerado a cada salvamento, ao lado do YAML global
- [x] Comando de delegação correto para cada um dos três adaptadores, com modelo e esforço
- [x] Regras fixas presentes no markdown
- [x] Papel sem atribuição marcado para o orquestrador fazer
- [x] Caso de subagente nativo descrito para o agente do próprio orquestrador
- [x] Prévia ao vivo na UI reflete edições ainda não salvas
- [x] Testes verificam o conteúdo do markdown por adaptador e as regras fixas
