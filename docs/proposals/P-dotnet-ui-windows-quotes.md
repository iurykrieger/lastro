# Abrir a revisão pelo CLI .NET no Windows sem quebrar as aspas

O comando `lastro ui` do CLI .NET não serve a revisão sozinho: ele chama o CLI TypeScript, pelo comando de
LASTRO_NODE_CLI (por exemplo `node "C:\caminho com espaço\cli.js"`) ou, sem ele, por `npx --yes lastro`, e repassa os
argumentos, entre eles `--dir` com o caminho do workspace. Cada argumento que tem espaço, barra invertida ou outro
caractere especial vai entre aspas. No Windows a linha inteira passa pelo cmd.exe, e hoje as aspas chegam ao node
escapadas como `\"`: o node recebe as barras e um caminho cortado no primeiro espaço, não acha o script, e o
`lastro ui` termina dizendo que o comando não imprimiu JSON. Como o caminho de `--dir` no Windows sempre leva barras
invertidas, isso acontece sempre que o comando é usado no Windows.

Depois desta mudança, no Windows o CLI .NET entrega a linha ao cmd.exe exatamente como foi montada, de modo que o cmd
remove só o par de aspas que envolve a linha inteira e o comando recebe cada argumento inteiro, com espaços e barras
invertidas, como recebe quando a mesma linha é digitada num prompt. O comando de LASTRO_NODE_CLI continua podendo ter
um executável ou um script entre aspas com espaços no caminho. Fora do Windows nada muda: a linha continua passando
pelo /bin/sh. O que o `lastro ui` responde (endereço, pid, porta, se reaproveitou um servidor já aberto, erro) também
não muda.

O `lastro-go ui` do CLI Go tem o mesmo defeito no Windows: ele também passa a linha ao cmd.exe com as aspas escapadas
como `\"`. Depois desta mudança, no Windows o CLI Go também entrega a linha ao cmd.exe exatamente como foi montada, com
o mesmo resultado: o comando de LASTRO_NODE_CLI e cada argumento chegam inteiros ao CLI TypeScript.

Há ainda um segundo defeito, nos dois CLIs, que aparece quando o primeiro deixa de esconder: no Windows o servidor que
o CLI TypeScript abre herda a saída que o CLI .NET ou Go está lendo, e por isso o `lastro ui` só termina quando o
servidor para (30 minutos sem requisição). Depois desta mudança, o `lastro ui` do CLI .NET e o do CLI Go terminam assim
que o CLI TypeScript responde, com o servidor ainda no ar, de modo que um segundo `lastro ui` reaproveita o mesmo
servidor.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-serve-review-ui` (approved): No Windows, o lastro ui do CLI .NET entrega a linha montada ao cmd.exe exatamente como ela é, e o cmd remove só o par de aspas que envolve a linha inteira; o comando de LASTRO_NODE_CLI (inclusive com executável ou script entre aspas e espaços no caminho) e cada argumento, como --dir com barras invertidas e espaços, chegam inteiros, como numa linha digitada num prompt.
- **I-02** modify `F-serve-review-ui` (approved): Fora do Windows a linha continua passando pelo /bin/sh, e o que o lastro ui responde (endereço, pid, porta, se reaproveitou um servidor já aberto, erro) continua o mesmo.
- **I-03** modify `F-serve-review-ui` (approved): No Windows, o lastro-go ui do CLI Go também entrega a linha montada ao cmd.exe exatamente como ela é, e o comando de LASTRO_NODE_CLI e cada argumento chegam inteiros ao CLI TypeScript, como no CLI .NET.
- **I-04** modify `F-serve-review-ui` (approved): No Windows, o lastro ui dos CLIs .NET e Go termina assim que o CLI TypeScript responde, sem esperar o servidor que ele abriu parar, e um segundo lastro ui reaproveita o mesmo servidor.

## Applied

- modify `F-serve-review-ui`

Proofs:

- `P-dotnet-ui-args-arrive-whole.F-serve-review-ui`
- `P-dotnet-ui-same-answer.F-serve-review-ui`
- `P-go-ui-args-arrive-whole.F-serve-review-ui`
- `P-ui-returns-and-reuses-server.F-serve-review-ui`
