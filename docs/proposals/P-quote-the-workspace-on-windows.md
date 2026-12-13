# O plugin passa a pasta do workspace com aspas que o Windows entende

No Windows, o gate do plugin bloqueia toda edição de código, mesmo com uma proposta aprovada e derivada. O plugin roda o
CLI do Lastro por um shell e passa a pasta do workspace como `--dir '<pasta>'`, entre aspas simples, sempre que o caminho
tem um caractere fora de letras, números e `./:@-`. Todo caminho do Windows tem `\`, então sempre vai entre aspas simples.
O shell do Windows (cmd.exe) não trata aspas simples como aspas: o CLI recebe a pasta com as aspas no nome, não encontra
nada, responde que não há features nem propostas, e o gate entende que não existe proposta e nega a edição. O mesmo vale
para todo comando que o plugin roda por esse caminho (status, snapshot, prove, o quadro de progresso).

## A correção

No Windows, o plugin passa a pasta entre aspas duplas, que o cmd.exe entende: `--dir "<pasta>"`. Um caminho do Windows não
pode conter aspas duplas, então nada precisa ser escapado dentro delas. Em Linux e macOS nada muda: um caminho simples vai
sem aspas e os outros entre aspas simples, como hoje.

## Testes

Os testes do plugin cobrem as duas regras, a do Windows e a dos outros sistemas, com um caminho do Windows com espaços e
barras invertidas e um caminho Unix com espaços e uma aspa simples, e conferem que o gate de um workspace num caminho com
espaço encontra a proposta aprovada.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-gate-agent-edits-on-review` (approved): No Windows, o plugin passa a pasta do workspace ao CLI entre aspas duplas; em Linux e macOS a regra de hoje continua (sem aspas quando simples, aspas simples nos outros casos).
- **I-02** modify `F-gate-agent-edits-on-review` (approved): Os testes do plugin cobrem a regra do Windows e a dos outros sistemas, e conferem que o gate de um workspace num caminho com espaço encontra a proposta aprovada.

## Applied

- modify `F-gate-agent-edits-on-review`

Proofs:

- `P-double-quotes-on-windows.F-gate-agent-edits-on-review`
- `P-posix-rule-unchanged.F-gate-agent-edits-on-review`
- `P-quoting-tests-present.F-gate-agent-edits-on-review`
