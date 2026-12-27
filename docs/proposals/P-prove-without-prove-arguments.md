# Provar no Stop sem argumentos de prove quando o workspace já diz o que provar

Quando o agente para com uma proposta derivada, o hook Stop do plugin roda o build configurado e depois
`lastro prove <proposta> --stream` com os argumentos do campo `prove` de `.lastro/plugin.json` (por exemplo o módulo e
o export do código sob prova). Hoje, sem esse campo, o hook nem chama o CLI: registra o erro "No prove command" e
nenhuma prova roda. Só que o campo é opcional para o próprio CLI: quando `.lastro/config.json` declara os subjects
(cada um com seu módulo e export), `lastro prove` sozinho já sabe o que provar. É o caso deste repositório, cujo
`plugin.json` não tem `prove`, e por isso as provas nunca rodam no Stop.

Depois desta mudança, sem o campo `prove` (ou com ele vazio), o hook Stop roda `lastro prove <proposta> --stream` sem
argumentos extras, e o CLI acha o código sob prova pelos subjects de `config.json`, como faz quando a pessoa digita o
mesmo comando. Com o campo, nada muda: os argumentos dele vão logo depois da proposta, como hoje. Quando nem o campo nem
os subjects dizem o que provar, o erro que volta ao agente é o do próprio CLI, que diz o que falta, e não mais
"No prove command". O resto do Stop continua igual: o evento de build vem primeiro, falhas bloqueiam e voltam ao agente
contadas contra maxIterations, e provas que passam encerram o turno. O comando `prove` do script do plugin, que as
pessoas rodam à mão, segue a mesma regra.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-prove-when-the-agent-stops` (approved): Sem o campo prove em .lastro/plugin.json, ou com ele vazio, o hook Stop (e o comando prove do script do plugin) roda lastro prove <proposta> --stream sem argumentos extras, e o CLI acha o código sob prova pelos subjects de config.json; com o campo, os argumentos dele vão logo depois da proposta, como hoje.
- **I-02** modify `F-prove-when-the-agent-stops` (approved): Quando nem o campo prove nem os subjects de config.json dizem o que provar, o erro que volta ao agente é o do próprio CLI, que diz o que falta, e não mais "No prove command"; o resto do Stop (evento de build primeiro, falhas que bloqueiam contadas contra maxIterations, provas que passam encerram o turno) não muda.

## Applied

- modify `F-prove-when-the-agent-stops`

Proofs:

- `P-stop-proves-without-prove-field.F-prove-when-the-agent-stops`
- `P-cli-error-when-nothing-to-prove.F-prove-when-the-agent-stops`
