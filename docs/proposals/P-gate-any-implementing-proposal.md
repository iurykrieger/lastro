# O gate libera edições enquanto qualquer proposta aberta estiver em implementação

Com duas propostas abertas, o gate do plugin decide olhando só uma delas: a última da lista de propostas abertas, que é
ordenada pelo nome do arquivo e não pela data em que a proposta foi criada. Quando uma proposta já aprovada e derivada
(em implementação) divide o workspace com outra ainda em review cujo nome vem depois no alfabeto, o gate nega toda edição
de código, inclusive as que pertencem à proposta aprovada. Foi o que aconteceu com P-compose-demonstrations-by-kind e
P-conversation-like-a-pull-request: o único jeito de seguir foi tirar os arquivos da segunda proposta de
`.lastro/proposals/` até a primeira ser implementada.

## A correção

Entre as propostas abertas (nem aplicadas nem fechadas), o plugin passa a trabalhar sobre a última, na ordem da lista,
que está em implementação: aprovada, com provas derivadas das suas intents atuais e cuja última execução das provas não
passou (ou ficou velha por uma edição de código depois dela). Se nenhuma está em implementação, ele trabalha sobre a
última proposta aberta, como hoje.

Assim o gate libera edições de código enquanto existir alguma proposta aberta em implementação, e continua negando
quando nenhuma está. O hook de Stop prova essa mesma proposta, e o quadro de progresso, a linha de resumo e a review
mostram o nome dela, para que fique claro a qual proposta as edições contam. Quando essa proposta passa, ela deixa de
estar em implementação, e o plugin volta a olhar a próxima: se a outra ainda está em review, a próxima edição é negada
de novo.

O quadro do Claude Code (o mod lastro-board) escolhe a proposta que mostra pela mesma regra.

## Testes

Os testes do plugin cobrem a escolha entre propostas abertas (uma em implementação antes ou depois de uma em review, uma
que falhou, uma que passou, uma execução velha e nenhuma proposta) e, de ponta a ponta, um workspace com uma proposta
aprovada e derivada e uma segunda, de nome posterior, em review: a edição de código é liberada, o quadro nomeia a
proposta aprovada e o Stop prova essa proposta. Os testes do mod lastro-board conferem que o quadro mostra a proposta em
implementação e não a outra.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-gate-agent-edits-on-review` (approved): Entre as propostas abertas (nem aplicadas nem fechadas), na ordem da lista, o plugin trabalha sobre a última que está em implementação: aprovada, com provas derivadas das suas intents atuais e cuja última execução das provas não passou ou ficou velha por uma edição de código depois dela. Se nenhuma está em implementação, trabalha sobre a última proposta aberta, como hoje.
- **I-02** modify `F-gate-agent-edits-on-review` (approved): O gate libera edições de código exatamente quando existe alguma proposta aberta em implementação, e as nega quando nenhuma está, qualquer que seja a posição dela na lista.
- **I-03** modify `F-gate-agent-edits-on-review` (approved): O hook de Stop prova a proposta em implementação escolhida pelo plugin; quando ela passa, deixa de estar em implementação e o plugin volta a olhar a próxima, de modo que, se a outra ainda está em review, a próxima edição de código é negada de novo.
- **I-04** modify `F-show-proof-progress-board` (approved): O quadro de progresso, a linha de resumo e a review mostram a proposta escolhida pela regra da última em implementação, para que fique claro a qual proposta as edições contam.
- **I-05** modify `F-show-live-board-in-claude-code` (approved): O mod lastro-board do Claude Code mostra a última proposta aberta em implementação e, sem nenhuma, a última proposta aberta, a mesma que o plugin escolhe.
- **I-06** modify `F-gate-agent-edits-on-review` (approved): Os testes do plugin cobrem a escolha entre propostas abertas (uma em implementação antes ou depois de uma em review, uma que falhou, uma que passou, uma execução velha e nenhuma proposta) e, de ponta a ponta, um workspace com uma proposta aprovada e derivada e uma segunda, de nome posterior, em review: a edição é liberada, o quadro nomeia a proposta aprovada e o Stop a prova. Os testes do mod lastro-board conferem que o quadro mostra a proposta em implementação.

## Applied

- modify `F-gate-agent-edits-on-review`
- modify `F-show-proof-progress-board`
- modify `F-show-live-board-in-claude-code`

Proofs:

- `P-last-implementing-is-current.F-gate-agent-edits-on-review`
- `P-edits-iff-any-implementing.F-gate-agent-edits-on-review`
- `P-implementing-before-review-allows.F-gate-agent-edits-on-review`
- `P-passed-hands-back-to-review.F-gate-agent-edits-on-review`
- `P-board-names-chosen-tested.F-show-proof-progress-board`
- `P-board-mod-choice-tested.F-show-live-board-in-claude-code`
- `P-choice-tests-present.F-gate-agent-edits-on-review`
