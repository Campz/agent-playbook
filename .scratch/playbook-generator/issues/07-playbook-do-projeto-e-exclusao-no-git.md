# 07: Playbook do projeto e exclusão no git

**What to build:** No modo projeto, o editor mostra o playbook efetivo: o playbook global com as operações do playbook do projeto aplicadas por papel inteiro (adicionar, substituir, desativar). Cada papel indica se é herdado, substituído ou desativado, e pode ser revertido para herdado. Se não existe playbook global, o primeiro salvamento cria o global; o playbook do projeto só passa a existir quando o projeto diverge do global. O app grava o YAML do projeto e o markdown efetivo em `.playbook/` e garante que `.playbook/` esteja no `.git/info/exclude` (uma única linha, reaplicada toda vez que o app abre o projeto), sem tocar no `.gitignore` (ADR-0003).

**Blocked by:** 05 (Markdown gerado e prévia)

**Status:** done

- [x] Operações adicionar, substituir e desativar por papel inteiro; sem merge campo a campo
- [x] UI mostra herdado/substituído/desativado e permite reverter
- [x] Primeiro salvamento sem global existente cria o global, não o do projeto
- [x] Playbook do projeto só é criado quando há divergência
- [x] Markdown efetivo do projeto gerado em `.playbook/`
- [x] Mudanças no global se refletem no efetivo dos projetos que herdam
- [x] `.playbook/` adicionado ao `.git/info/exclude` uma única vez ao abrir o projeto; `.gitignore` intocado
- [x] Testes cobrem as operações, a reversão, a regra do primeiro salvamento e a idempotência do exclude
