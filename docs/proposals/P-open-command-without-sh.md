# Abrir a revisão no navegador com LASTRO_OPEN sem depender do sh

Quando o agente não tem navegador próprio, o hook do plugin abre o endereço da revisão no navegador padrão do sistema.
A variável de ambiente LASTRO_OPEN troca esse navegador por um comando qualquer, que recebe o endereço como seu último
argumento. Hoje esse comando só roda onde existe um `sh` no PATH: no Windows, fora do Git Bash (no PowerShell, por
exemplo), o comando nunca roda, o hook considera que o navegador não abriu e a página da revisão não aparece.

Depois desta mudança, o comando de LASTRO_OPEN roda pelo shell do próprio sistema (cmd.exe no Windows, /bin/sh nos
outros), em qualquer PATH, do mesmo jeito que o plugin já roda o comando do CLI. O endereço vai como um único
argumento, entre aspas, de modo que caracteres como `#`, `?` e `&` chegam intactos ao comando e não cortam a linha de
comando. O comando continua podendo ter um executável entre aspas com espaços no caminho. Se o comando terminar com
código 0, o hook diz ao agente que abriu o endereço no navegador padrão do usuário; com qualquer outro código, ou se
o comando não puder rodar, o comportamento é o mesmo de hoje quando o navegador não abre.

Sem LASTRO_OPEN, nada muda: o hook continua usando `open` no macOS, `start` no Windows e `xdg-open` nos outros
sistemas.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-review-intents-like-a-pull-request` (approved): Quando LASTRO_OPEN está definido, o hook roda o comando pelo shell do próprio sistema (cmd.exe no Windows, /bin/sh nos outros), em qualquer PATH, inclusive sem um sh no PATH; código 0 conta como navegador aberto, qualquer outro código ou falha ao rodar conta como não aberto.
- **I-02** modify `F-review-intents-like-a-pull-request` (approved): O endereço vai como um único argumento entre aspas, no fim do comando, de modo que #, ? e & chegam intactos e não cortam a linha de comando; o comando pode começar com um executável entre aspas com espaços no caminho.

## Applied

- modify `F-review-intents-like-a-pull-request`

Proofs:

- `P-open-command-exit-code.F-review-intents-like-a-pull-request`
- `P-open-command-address-intact.F-review-intents-like-a-pull-request`
