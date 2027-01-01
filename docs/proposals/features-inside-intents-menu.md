# Features dentro das intents no menu

Hoje o menu lateral da aba Mudanças tem duas listas: as intents e, abaixo delas, as features que a proposta muda. Para
saber quais features uma intent muda, o revisor precisa abrir a intent, e a segunda lista não diz de onde cada feature
veio.

## As features dentro da intent

O menu passa a ter uma lista só, a das intents. Dentro de cada intent, recuadas e com menos destaque, ficam as features
que ela afeta, sempre visíveis, na ordem em que a intent as lista. A lista separada de features deixa de existir. Uma
feature que várias intents afetam aparece dentro de cada uma delas.

Clicar numa feature abre a página dela, a mesma de hoje: a descrição inteira antes e depois, as intents que a afetam, a
demonstração global e o botão que aprova só as intents dela. Com a página de uma feature aberta, ela fica marcada no
menu em todas as intents em que aparece, e assim o revisor vê de uma vez quais intents mudam aquela feature.

## Nomes que dá para ler

Hoje quase todo nome no menu é cortado na primeira linha. O nome de uma intent e o de uma feature passam a quebrar em
até duas linhas, e só o que passar disso termina em reticências, com o nome inteiro ao passar o mouse.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P49

## Intents

- **I1** modify `review-the-features-a-proposal-changes` (approved): O menu lateral da aba Mudanças tem uma lista só, a das intents; dentro de cada uma, recuadas e com menos destaque, ficam sempre visíveis as features que ela afeta, e a lista separada de features deixa de existir. Uma feature que várias intents afetam aparece em cada uma delas. Clicar numa feature abre a página dela, a mesma de hoje, e ela fica marcada em todas as intents em que aparece.
- **I2** modify `review-the-features-a-proposal-changes` (approved): No menu lateral, o nome de uma intent e o de uma feature quebram em até duas linhas em vez de serem cortados na primeira; só o que passar disso termina em reticências, com o nome inteiro ao passar o mouse.

## Applied

- modify `review-the-features-a-proposal-changes`

Proofs:

- `features-nested-tests`
- `feature-marked-tests`
- `names-wrap-tests`

Replaced:

- `decision-menu-tests`
