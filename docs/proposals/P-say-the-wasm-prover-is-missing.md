# O Lastro diz que o prover Rust não foi compilado, em vez de um ENOENT por prova

Numa cópia nova do repositório, sem o prover Rust compilado para WASM, o `prove` e o `regress` falham de um jeito que não
explica nada. Seis provas de regressão (as que comparam o motor TypeScript com o prover Rust) terminam como "não
executadas", cada uma com a nota "10 invalid runs" e um `ENOENT` com o caminho do arquivo WASM, repetido prova a prova. Ao
mesmo tempo, a checagem cruzada entre os dois motores é pulada em silêncio: o resultado traz `enginesAgree: null` sem dizer
por quê. Nada diz que falta rodar `npm run wasm`.

## O comportamento depois da mudança

Quando o prover Rust não está compilado, `prove` (de uma proposta ou com `--features`) e `regress` devolvem, no objeto
JSON final, um campo `warnings` com uma frase em inglês: o prover Rust não foi compilado, a checagem cruzada entre os motores
foi pulada e as provas que dependem dele não podem rodar; o comando que resolve é `npm run wasm`, que precisa do cargo e do
alvo `wasm32-unknown-unknown`. Com o prover compilado, o campo não aparece e a saída fica igual à de hoje. O aviso não entra
nos eventos do `--stream`, só no objeto final.

Os sujeitos de prova do próprio Lastro que carregam o prover Rust passam a falhar com essa mesma frase em vez do `ENOENT`,
então a nota de cada uma dessas provas diz o que falta e como resolver. Os vereditos não mudam: uma prova que não pôde rodar
continua "não executada".

As CLIs de Go e de .NET também pulam a checagem cruzada em silêncio quando não encontram o binário nativo `lastro-prove`.
Fica para decidir se elas passam a dar o mesmo aviso nesta mudança, para manter as três CLIs iguais, ou numa mudança
separada.

## Testes

Os testes do SDK TypeScript conferem que o `prove` sem o prover traz o aviso e que, com o prover, o campo não aparece, e que
o carregador do prover usado pelos sujeitos falha com a frase do aviso quando o arquivo não existe. A documentação da saída
do `prove` passa a descrever o campo `warnings`.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-cross-check-with-rust-prover` (approved): Sem o prover Rust compilado, prove (de uma proposta ou com --features) e regress devolvem no objeto JSON final um campo warnings com uma frase em inglês dizendo que o prover não foi compilado, que a checagem cruzada foi pulada, que as provas que dependem dele não podem rodar e que o comando que resolve é npm run wasm (que precisa do cargo e do alvo wasm32-unknown-unknown).
- **I-02** modify `F-cross-check-with-rust-prover` (approved): Com o prover Rust compilado, o campo warnings não aparece e a saída do prove e do regress fica igual à de hoje.
- **I-03** modify `F-cross-check-with-rust-prover` (approved): O aviso não entra nos eventos do prove --stream; aparece só no objeto JSON final.
- **I-04** modify `F-cross-check-with-rust-prover` (approved): Os sujeitos de prova do próprio Lastro que carregam o prover Rust falham com a mesma frase do aviso em vez do ENOENT, de modo que a nota de cada prova afetada diz o que falta e como resolver; os vereditos não mudam e a prova continua não executada.
- **I-05** modify `F-cross-check-with-rust-prover` (approved): As CLIs de Go e .NET, quando não encontram o binário nativo lastro-prove, também devolvem o campo warnings com a frase equivalente, em vez de pular a checagem cruzada em silêncio.

## Applied

- modify `F-cross-check-with-rust-prover`

Proofs:

- `P-warns-without-prover.F-cross-check-with-rust-prover`
- `P-no-warning-with-prover.F-cross-check-with-rust-prover`
- `P-warning-out-of-stream.F-cross-check-with-rust-prover`
- `P-loader-names-missing-wasm.F-cross-check-with-rust-prover`
- `P-loader-loads-present-wasm.F-cross-check-with-rust-prover`
- `P-ports-warn-without-prover.F-cross-check-with-rust-prover`
- `P-ports-quiet-with-prover.F-cross-check-with-rust-prover`
