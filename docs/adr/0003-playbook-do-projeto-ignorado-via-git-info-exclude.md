# Playbook do projeto ignorado via `.git/info/exclude`

O playbook do projeto vive em `.playbook/` no repositório e é ignorado pelo `.git/info/exclude`, não pelo `.gitignore`. O playbook é pessoal de cada desenvolvedor, e o `.gitignore` é compartilhado: usá-lo exigiria um commit que afeta o time inteiro. Como o `.git/info/exclude` não acompanha clones, o app reaplica a exclusão sempre que abre o projeto.
