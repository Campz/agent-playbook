# Playbook Generator

Ferramenta em que um desenvolvedor define como seu agente de IA deve delegar trabalho para diferentes agentes, modelos e níveis de esforço, conforme a situação.

## Language

### Playbook e presets

**Playbook**:
O conjunto de papéis, cada um com sua atribuição, que define como um desenvolvedor distribui trabalho entre agentes e modelos. É sempre pessoal de um desenvolvedor.
_Avoid_: Estratégia, config, perfil

**Preset**:
Um playbook com nome, criado e mantido pelo desenvolvedor na sua biblioteca pessoal (ex.: "Econômico", "Cliente X").
_Avoid_: Template, estratégia, perfil

**Preset ativo**:
O preset que vale para todos os projetos do desenvolvedor que não escolheram outro. Sempre existe exatamente um.
_Avoid_: Playbook global, preset padrão

**Playbook do projeto**:
O playbook efetivo de um projeto: o preset escolhido pelo projeto (ou o preset ativo, se nenhum foi escolhido) com os ajustes do projeto, que adicionam, substituem ou desativam papéis inteiros.
_Avoid_: Override, playbook local

**Papel**:
Uma situação de uso nomeada, com uma descrição de quando se aplica (ex.: Arquiteto, Operador principal, Testes unitários com cenários já descritos).
_Avoid_: Tarefa, tipo de tarefa, função, role

**Papel padrão**:
Um papel que o app oferece pronto, com descrição de quando usar, e que o desenvolvedor pode editar, renomear ou remover.
_Avoid_: Papel built-in, papel do sistema

**Atribuição**:
O vínculo de um papel com exatamente um agente, um modelo e um esforço. Variações (ex.: mesma tarefa com esforço maior) são papéis distintos.
_Avoid_: Mapeamento, binding

**Atribuição inválida**:
Uma atribuição cujo agente não está mais disponível, cujo modelo não é oferecido pelo agente ou cujo esforço o modelo não suporta.
_Avoid_: Atribuição quebrada

**Orquestrador**:
O agente com quem o desenvolvedor conversa, que lê o playbook e delega cada parte do trabalho ao papel correspondente. Não faz parte do playbook; o mesmo playbook serve a qualquer orquestrador.
_Avoid_: Agente principal, operador principal, coordenador

**Delegado**:
Um agente executando uma tarefa que recebeu de um orquestrador; executa a tarefa diretamente, sem ler o playbook nem delegar.
_Avoid_: Subagente, worker

### Agentes e modelos

**Agente**:
Uma ferramenta de IA de linha de comando instalada na máquina do desenvolvedor (ex.: Claude Code, Codex, OpenCode).
_Avoid_: CLI, ferramenta, provider

**Modelo**:
Um modelo de IA oferecido por um agente (ex.: Opus 5.5 no Claude Code, Sol no Codex).
_Avoid_: LLM, engine

**Esforço**:
O nível de raciocínio pedido a um modelo (ex.: baixo, médio, alto), quando o agente suporta.
_Avoid_: Reasoning, thinking level

**Catálogo**:
O conhecimento do app sobre quais modelos cada agente oferece e quais esforços cada modelo suporta. Não classifica custo nem capacidade.
_Avoid_: Registry, lista de modelos
