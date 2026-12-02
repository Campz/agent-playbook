# 08: Ligação com o orquestrador

**What to build:** O app instala, em cada orquestrador detectado, um bloco estável delimitado por marcadores no seu arquivo de instruções global, mandando seguir `.playbook/playbook.md` do projeto atual se existir e, senão, o markdown do playbook global (ADR-0002). A UI mostra o status por orquestrador (instalado, ausente, desatualizado), exibe o diff e só escreve após confirmação explícita. O bloco pode ser removido. O app nunca grava arquivos de instrução por projeto (`CLAUDE.local.md`, `AGENTS.override.md`). O local do arquivo global de cada agente, em especial o do OpenCode, deve ser verificado contra as versões instaladas.

**Blocked by:** 05 (Markdown gerado e prévia)

**Status:** done

- [x] Status por orquestrador: instalado, ausente ou desatualizado
- [x] Pré-visualização do diff antes de qualquer escrita fora do repo
- [x] Nenhuma escrita fora do repo sem a chamada de confirmação
- [x] Bloco entre marcadores; conteúdo fora dos marcadores preservado
- [x] Instalar duas vezes não altera o arquivo; desatualizado é atualizado entre os marcadores
- [x] Remoção apaga só o bloco
- [x] Nenhum arquivo de instrução por projeto é escrito
- [x] Testes cobrem instalação, idempotência, atualização, remoção e ausência de escrita sem confirmação
