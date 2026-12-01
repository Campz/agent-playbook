# O app cria playbooks; não orquestra

O Playbook Generator apenas cria, edita e salva playbooks e gera as instruções que o orquestrador do desenvolvedor (Claude Code, Codex, etc.) lê. Quem executa a delegação é sempre esse orquestrador, invocando os outros agentes. Rejeitamos fazer do app um orquestrador próprio porque isso o transformaria em um concorrente de Claude Code/Orca, muito maior em escopo, em vez de uma camada fina sobre as ferramentas que o desenvolvedor já usa.
