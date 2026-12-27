# Aplicar uma proposta quando só falham regressões de ambiente

Hoje o `apply` recusa qualquer proposta cujo último run não passou por inteiro. O run não separa uma prova que a
mudança quebrou de uma prova que não pôde rodar nesta máquina (falta um toolchain, um arquivo gerado ou um subject).
Uma proposta correta fica presa porque a máquina de quem a escreveu não consegue rodar algumas regressões, e o `apply`
não diz quais falhas são de ambiente. "Proved" continua estrito: nada que não rodou vira proved.

## Um subject ou driver pode dizer "não consigo rodar aqui"

O SDK exporta um erro de setup (`SetupError`, reconhecido pelo nome `LastroSetupError`, para que subjects que não
importam o SDK possam lançá-lo). Quando um subject lança esse erro em qualquer entrada, todas as cláusulas e cenários
daquele modelo com aquele subject terminam como `not-run`, com a nota `setup: <mensagem>`. Quando o driver de cenários
dirigidos ou de propriedades lança esse erro, a prova termina como `not-run` com a mesma nota.

Qualquer outro erro continua como hoje: um cenário cujo subject lança um erro comum é `violated`, e uma exceção comum do
driver também é `violated`, porque pode ser a mudança derrubando a aplicação.

## O run separa o que não rodou

O resultado de um run lista à parte, em `notRun`, as provas de qualquer papel cujo veredito é `not-run`. A lista de
regressões continua listando toda regressão que não passou, e o `ok` do run continua exigindo que tudo passe.

O feedback para quem implementa, o recibo e a saída do `prove` mostram as provas que não rodaram nesta máquina numa
seção própria, com a nota de cada uma, separadas das que foram violadas. Quando o `apply` recusa, a mensagem separa as
provas violadas das que não rodaram aqui e mostra o motivo de cada uma.

## Uma dispensa registrada para regressões que não rodaram

Um revisor pode dispensar uma regressão que terminou `not-run` no último run, com um motivo (por exemplo, "roda no
CI"). A dispensa grava a prova, quem dispensou, o motivo e quando. Ela segue a mesma regra da aprovação: o autor da
proposta só pode dispensar se a política deixa o autor aprovar. O comando é `lastro waive <prova> --reason "<motivo>"`.

Só se dispensa uma regressão com veredito `not-run` no último run. Uma prova violada, uma prova da própria proposta ou
uma prova que não está no último run não podem ser dispensadas. Um novo `prove` descarta as dispensas de provas que
deixaram de ser `not-run`.

O `apply` aceita a proposta quando toda falha do último run é uma regressão `not-run` dispensada (e o resto das
condições de hoje vale). O recibo lista cada prova dispensada como "não rodou aqui", com quem dispensou e o motivo; ela
nunca aparece como proved nem como evidenced.

## Onde isso aparece

Os SDKs TypeScript, .NET e Go fazem o mesmo, com os mesmos vereditos, hashes e recibos. O app de revisão, a revisão em
Markdown do plugin e o board mostram as provas que não rodaram e as dispensas separadas das violadas, e o app de revisão
deixa um revisor dispensar uma regressão `not-run` com um motivo. A documentação descreve o erro de setup, a lista
`notRun` e o comando `waive`.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-report-proofs-not-run-here` (approved): O SDK exporta um erro de setup (SetupError, reconhecido pelo nome LastroSetupError). Quando um subject o lança em qualquer entrada, todas as cláusulas e cenários daquele modelo com aquele subject terminam not-run, com a nota 'setup: <mensagem>'.
- **I-02** add `F-report-proofs-not-run-here` (approved): Quando o driver de cenários dirigidos ou de propriedades lança o erro de setup, a prova termina not-run com a nota 'setup: <mensagem>'.
- **I-03** add `F-report-proofs-not-run-here` (approved): Uma exceção comum do driver continua violated, porque pode ser a mudança derrubando a aplicação; só o erro de setup vira not-run.
- **I-04** add `F-report-proofs-not-run-here` (approved): O resultado de um run tem a lista notRun com as provas de qualquer papel cujo veredito é not-run. A lista de regressões continua com toda regressão que não passou e o ok continua exigindo que tudo passe. A saída do prove mostra as duas coisas separadas.
- **I-05** modify `F-run-scenarios` (approved): Um cenário cujo subject lança o erro de setup termina not-run, não failed; um cenário cujo subject lança um erro comum continua falhando (violated).
- **I-06** modify `F-feedback-for-implementer` (approved): O feedback para quem implementa mostra numa seção própria as provas que não rodaram nesta máquina, com a nota de cada uma, separadas das violadas.
- **I-07** modify `F-render-receipt` (approved): O recibo tem uma seção com as provas que não rodaram nesta máquina e a nota de cada uma, e lista cada prova dispensada como 'não rodou aqui', com quem dispensou e o motivo.
- **I-08** modify `F-apply-proposal` (approved): Quando o apply recusa, a mensagem separa as provas violadas das que não rodaram aqui e mostra o motivo (a nota) de cada uma.
- **I-09** modify `F-apply-proposal` (approved): O apply passa quando a proposta está aprovada, sem mudança desde a aprovação, e toda falha do último run é uma regressão not-run dispensada; uma prova violada, uma prova da proposta que não passou ou uma regressão not-run sem dispensa ainda o recusam.
- **I-10** add `F-waive-regressions-not-run-here` (approved): lastro waive <prova> --reason "<motivo>" grava na proposta a prova, quem dispensou, o motivo e quando.
- **I-11** add `F-waive-regressions-not-run-here` (approved): Quem dispensa é um revisor; o autor da proposta só pode dispensar quando a política deixa o autor aprovar, e um nome de agente é recusado.
- **I-12** add `F-waive-regressions-not-run-here` (approved): Só se dispensa uma regressão cujo veredito no último run é not-run; uma prova violada, uma prova da própria proposta ou uma prova fora do último run são recusadas.
- **I-13** add `F-waive-regressions-not-run-here` (approved): Um novo prove descarta as dispensas das provas que deixaram de ser not-run.
- **I-14** add `F-waive-regressions-not-run-here` (approved): Uma prova dispensada nunca aparece como proved nem como evidenced, em nenhum relatório.
- **I-15** add `F-waive-regressions-not-run-here` (approved): O app de revisão mostra as regressões not-run do último run e deixa um revisor dispensar cada uma com um motivo, registrando a dispensa como desse revisor.
- **I-16** modify `F-show-proof-progress-board` (approved): O board do plugin e a revisão em Markdown mostram as provas que não rodaram (⏸ com a nota) e as dispensadas (com quem dispensou), separadas das violadas.

## Applied

- add `F-report-proofs-not-run-here`
- modify `F-run-scenarios`
- modify `F-feedback-for-implementer`
- modify `F-render-receipt`
- modify `F-apply-proposal`
- add `F-waive-regressions-not-run-here`
- modify `F-show-proof-progress-board`

Proofs:

- `P-erro-de-setup-em-clausula-ou-cenario.F-report-proofs-not-run-here`
- `P-erro-de-setup-no-driver.F-report-proofs-not-run-here`
- `P-erro-comum-do-driver-continua-violated.F-report-proofs-not-run-here`
- `P-cenario-com-erro-de-setup.F-run-scenarios`
- `P-run-lista-not-run.F-report-proofs-not-run-here`
- `P-feedback-separa-not-run.F-feedback-for-implementer`
- `P-recibo-mostra-not-run-e-dispensas.F-render-receipt`
- `P-dispensada-nunca-proved-no-recibo.F-waive-regressions-not-run-here`
- `P-board-mostra-not-run.F-show-proof-progress-board`
- `P-dispensada-nunca-passa-no-board.F-waive-regressions-not-run-here`
- `P-apply-com-not-run-dispensado.F-apply-proposal`
- `P-provas-entram-com-not-run-dispensado.F-apply-proposal`
- `P-recusa-separa-as-causas.F-apply-proposal`
- `P-dispensa-registrada.F-waive-regressions-not-run-here`
- `P-dispensa-segue-a-politica.F-waive-regressions-not-run-here`
- `P-so-regressao-not-run.F-waive-regressions-not-run-here`
- `P-prove-descarta-dispensas-velhas.F-waive-regressions-not-run-here`
- `P-dispensar-no-app-de-revisao.F-waive-regressions-not-run-here`

Replaced:

- `P-apply-refuses-unless-proved.F-apply-proposal`
- `P-i-21-apply-refuses-unless-proved.F-apply-proposal`
- `P-proofs-join-on-apply.F-apply-proposal`
- `P-scenario-outcome.F-run-scenarios`
