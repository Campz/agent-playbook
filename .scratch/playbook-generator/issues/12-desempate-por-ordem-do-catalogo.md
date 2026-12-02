# 12: Desempate dos presets pela ordem do catálogo e ajuste de Telas a partir de design pronto

**What to build:** Na máquina do desenvolvedor, os presets escolhem o Fable 5.2 em vez do Opus 5.5 porque os dois empatam em capacidade (5) e custo (alto) e o desempate atual usa a ordem do id, que é arbitrária. O desempate final passa a seguir a ordem em que os modelos aparecem no catálogo curado (agentes na ordem do catálogo, modelos na ordem de cada agente), tornando a preferência explícita nos dados: o Opus 5.5 vem antes do Fable 5.2 e passa a ser escolhido nos empates. Modelos fora do catálogo curado (classificados pelo desenvolvedor) desempatam depois dos curados, por id. Além disso, o papel padrão Telas a partir de design pronto passa a exigir a mesma capacidade do Sol (4), para que o Balanceado não o atribua ao Luna.

**Blocked by:** 11 (Escala de capacidade de 1 a 5 nos presets)

**Status:** ready-for-agent

- [ ] Empates de capacidade e custo são resolvidos pela ordem do catálogo curado, não pelo id
- [ ] Modelos classificados pelo desenvolvedor desempatam depois dos curados, por id, de forma determinística
- [ ] Com os modelos da máquina do desenvolvedor, Arquiteto e UI/UX recebem Opus 5.5 no Balanceado e o Agressivo usa Opus 5.5 onde antes usava Fable 5.2
- [ ] Telas a partir de design pronto exige capacidade 4 e recebe o Sol no Balanceado
- [ ] Testes cobrem o desempate pela ordem do catálogo, o desempate de modelos classificados e o novo resultado de Telas a partir de design pronto
