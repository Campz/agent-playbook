# 21: Proteger o servidor local contra requisições de outros sites

**What to build:** O servidor local escuta apenas em `127.0.0.1`, numa porta aleatória, mas não confere de onde vêm as requisições. Uma página maliciosa aberta no navegador do desenvolvedor poderia, via DNS rebinding, ler a API (por exemplo, listar nomes de pastas) ou, via requisição entre sites, acionar ações que gravam arquivos, como instalar o bloco nos arquivos de instrução dos orquestradores. O servidor passa a aceitar apenas requisições endereçadas a ele mesmo e a recusar ações que alteram estado quando vierem de outra origem. O uso normal pela interface do app não muda.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Toda requisição cujo cabeçalho `Host` não seja `127.0.0.1:<porta>` ou `localhost:<porta>` do próprio servidor é recusada (403), inclusive leituras e arquivos da interface
- [ ] Requisições que alteram estado (POST, PUT, PATCH, DELETE) são recusadas quando o cabeçalho `Origin` existe e não é a origem do próprio servidor, ou quando `Sec-Fetch-Site` indica outro site
- [ ] Requisições que alteram estado e têm corpo só são aceitas com `Content-Type: application/json`, para impedir envios por formulário de outros sites
- [ ] O servidor não envia cabeçalhos CORS que liberem outras origens
- [ ] A interface do app continua funcionando normalmente
- [ ] Testes cobrem Host inválido (DNS rebinding), Origin de outro site, `Sec-Fetch-Site: cross-site`, corpo sem JSON e o caminho feliz da própria origem
