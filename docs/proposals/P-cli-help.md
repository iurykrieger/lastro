# Ajuda do CLI: `--help` mostra o uso em vez de rodar o comando

Hoje `lastro <comando> --help` executa o comando de verdade: `apply --help` tenta aplicar a proposta aberta,
`status --help` imprime o status, e `-h` vira um argumento comum (`apply -h` procura a proposta "-h"). Quem só queria
ler o uso acaba mudando o workspace. Isso vale para os três CLIs: o do TypeScript, o do Go e o do .NET.

Depois da mudança:

- `lastro --help` e `lastro -h`, sem comando, imprimem o uso completo do CLI e saem com código 0.
- `lastro <comando> --help` e `lastro <comando> -h` imprimem só o uso daquele comando (todas as suas variantes,
  como as três formas de `derive`), seguido das opções gerais (`<P>`, `--dir`, `--llm`), e saem com código 0.
  A flag vale em qualquer posição da linha de comando e não consome o argumento seguinte: `apply --help P-1`
  mostra o uso de `apply` e não aplica nada.
- Com `--help`, nenhum comando roda e nada é criado nem alterado: nem o workspace, nem `docs/`, nem a pasta
  indicada por `--dir`, mesmo que ela não exista ou esteja no formato antigo.
- Um comando desconhecido com `--help` continua sendo erro de uso (código 2, "unknown command").
- A saída é texto puro, como a do `show`; com `--json` ela vem como um objeto JSON com status `help`, o texto do uso
  e o comando pedido.
- O uso impresso ganha uma linha que documenta `--help, -h`.
- Os três CLIs tratam `--help` e `-h` do mesmo jeito: nos mesmos comandos, com a flag nas mesmas posições, com os mesmos
  códigos de saída e o mesmo formato de saída. O texto não precisa ser idêntico, mas um comando que os três têm aparece
  no uso de cada um com as mesmas variantes e os mesmos argumentos.
- A documentação do CLI descreve a flag e cita `--help` entre as saídas com código 0.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-run-pipeline-from-cli` (approved): lastro --help e lastro -h, sem comando, imprimem o uso completo do CLI e saem com código 0.
- **I-02** modify `F-run-pipeline-from-cli` (approved): lastro <comando> --help ou -h imprime só as linhas de uso daquele comando, com todas as suas variantes, seguidas das opções gerais (<P>, --dir, --llm), e sai com 0.
- **I-03** modify `F-run-pipeline-from-cli` (approved): --help ou -h em qualquer posição da linha de comando ativa a ajuda e não consome o argumento seguinte: apply --help P-1 mostra o uso de apply e não aplica nada.
- **I-04** modify `F-run-pipeline-from-cli` (approved): Com --help nenhum comando roda e nenhum arquivo é criado ou alterado: nem o workspace, nem docs/, nem a pasta de --dir, mesmo inexistente ou no formato antigo.
- **I-05** modify `F-run-pipeline-from-cli` (approved): Um comando desconhecido com --help continua sendo erro de uso: código 2 e a mensagem unknown command.
- **I-06** modify `F-run-pipeline-from-cli` (approved): A ajuda sai como texto puro, como a do show; com --json sai um objeto JSON com status help, o texto do uso e o comando pedido.
- **I-07** modify `F-run-pipeline-from-cli` (approved): O texto de uso ganha a linha --help, -h, e a documentação do CLI descreve a flag e cita --help entre as saídas com código 0.
- **I-08** modify `F-run-pipeline-from-cli` (approved): Os CLIs em TypeScript, Go e .NET tratam --help e -h do mesmo jeito: nos mesmos comandos, com a flag nas mesmas posições, com os mesmos códigos de saída e o mesmo formato de saída. O texto não precisa ser idêntico, mas um comando que os três têm aparece no uso de cada um com as mesmas variantes e os mesmos argumentos.

## Applied

- modify `F-run-pipeline-from-cli`

Proofs:

- `P-help-sem-comando-uso-completo.F-run-pipeline-from-cli`
- `P-help-de-um-comando-so-ele.F-run-pipeline-from-cli`
- `P-apply-help-p1-nao-aplica.F-run-pipeline-from-cli`
- `P-help-nao-altera-arquivos.F-run-pipeline-from-cli`
- `P-comando-desconhecido-continua-erro.F-run-pipeline-from-cli`
- `P-help-texto-puro-ou-json.F-run-pipeline-from-cli`
- `P-uso-e-docs-documentam-help.F-run-pipeline-from-cli`
- `P-mesmo-comportamento-nos-tres-clis.F-run-pipeline-from-cli`
