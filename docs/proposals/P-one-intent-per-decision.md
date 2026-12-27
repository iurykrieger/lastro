# Uma intent por decisão

Hoje a extração escreve uma intent para cada feature que uma mudança toca. Uma decisão só, como "a configuração fica
em `.lastro.yaml`", vira uma intent em cada uma das features que ela afeta, e o revisor aprova a mesma coisa de vários
ângulos. Uma intent passa a ser uma decisão da mudança, dita uma vez, com a lista das features que ela afeta.

## O que é uma intent

Uma intent é uma decisão da mudança, escrita no nível de quem a pediu, e pode afetar uma ou mais features. Para cada
feature afetada ela diz se a adiciona, altera ou remove, qual frase da descrição muda, antes e depois, e quais provas
existentes substitui. Duas partes da mudança que só fazem sentido juntas são uma intent; duas que alguém poderia
aceitar uma sem a outra são duas. A extração pede ao LLM para juntar numa intent só tudo o que decorre da mesma
decisão, e o Lastro recusa uma resposta em que duas intents mudam a mesma frase da mesma feature, ou em que uma intent
lista a mesma feature duas vezes. O formato, o prompt e os hashes são iguais nos SDKs TypeScript, Go e .NET. As
propostas escritas antes continuam valendo como estão: cada intent delas afeta a sua única feature, com o mesmo hash.

## Revisar

Aprovar uma intent aprova a decisão em todas as features que ela afeta. Rejeitar tira a decisão de todas elas. Para
recusar só uma parte, o revisor corrige a intent: além do texto, pode tirar uma feature da lista. Depois de uma
correção ou rejeição, só o texto das features que a intent afeta fica desatualizado.

Numa nova extração, uma intent mantém a sua revisão quando a decisão tem o mesmo texto e afeta as mesmas features da
mesma forma. Se a lista de features mudou, ela volta para revisão e diz quais features entraram e quais saíram.

## Provar

Menos intents não significa menos provas. A derivação escreve provas para cada feature que a intent afeta, guardadas
na pasta dessa feature, e recusa uma resposta que deixa sem prova uma feature afetada por uma intent que não está além
da prova.

## Demonstrar

As demonstrações são da decisão: cada intent tem um conjunto só, qualquer que seja o número de features que ela afeta.
A demonstração global de uma feature espera pelas intents que a afetam.

## Ver no app e no chat

Na aba Mudanças, o menu lateral lista primeiro as intents, uma vez cada, e depois as features, uma vez cada. O card de
uma intent mostra a decisão no topo e, abaixo, cada feature afetada com a frase que muda nela, que abre a página da
feature. O card mantém a seção de demonstrações da intent, em abas, como hoje. A página de cada feature afetada continua
mostrando o texto inteiro, antes e depois, as intents que a afetam e a sua própria seção de demonstrações, com a
demonstração global da feature.

A revisão no chat, usada quando o app não abre, também lista cada intent uma vez, com as features que ela afeta.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-extract-intents` (approved): Uma intent é uma decisão da mudança, dita uma vez, com a lista das features que ela afeta: para cada uma, se a adiciona, altera ou remove, a frase da descrição antes e depois e as provas que substitui; o Lastro recusa duas intents que mudam a mesma frase da mesma feature e uma intent que lista a mesma feature duas vezes, com o mesmo formato, prompt e hashes nos três SDKs, e as intents de propostas anteriores valem como estão, cada uma com a sua única feature.
- **I-02** modify `F-review-intents` (approved): Aprovar uma intent aprova a decisão em todas as features que ela afeta, e rejeitar a tira de todas: ela não substitui nada e nunca chega à derivação nem à implementação; corrigir pode também tirar uma feature da lista, e depois de uma correção ou rejeição só o texto das features que a intent afeta fica desatualizado.
- **I-03** modify `F-carry-review-on-re-extraction` (approved): Uma intent que afeta várias features mantém a sua revisão quando o texto é o mesmo e ela afeta as mesmas features da mesma forma; quando a lista de features mudou, ela volta para revisão e diz quais features entraram e quais saíram.
- **I-04** modify `F-derive-proof-plan` (approved): Cada feature que uma intent afeta recebe as suas próprias provas, guardadas na pasta dela, e uma resposta que deixa sem prova uma feature afetada por uma intent que não está além da prova é recusada.
- **I-05** modify `F-demonstrate-each-intent` (approved): Uma intent tem um conjunto só de demonstrações, da decisão, qualquer que seja o número de features que ela afeta, e a demonstração global de uma feature espera pelas intents que a afetam.
- **I-06** modify `F-review-the-features-a-proposal-changes` (approved): O menu lateral lista primeiro as intents, uma vez cada, e depois as features, uma vez cada; o card de uma intent mostra a decisão no topo e, abaixo, cada feature afetada com a frase que muda nela, que abre a página da feature; o card mantém a seção de demonstrações da intent, em abas, e a página de cada feature afetada mantém a sua, com a demonstração global da feature.
- **I-07** modify `F-review-intents-like-a-pull-request` (approved): A revisão no chat lista cada intent uma vez, com as features que ela afeta e a frase que muda em cada uma.

## Applied

- modify `F-extract-intents`
- modify `F-review-intents`
- modify `F-carry-review-on-re-extraction`
- modify `F-derive-proof-plan`
- modify `F-demonstrate-each-intent`
- modify `F-review-the-features-a-proposal-changes`
- modify `F-review-intents-like-a-pull-request`

Proofs:

- `P-one-intent-lists-its-features.F-extract-intents`
- `P-no-feature-twice.F-extract-intents`
- `P-no-sentence-twice.F-extract-intents`
- `P-other-sentences-accepted.F-extract-intents`
- `P-earlier-intents-stand.F-extract-intents`
- `P-same-in-the-three-sdks.F-extract-intents`
- `P-approve-everywhere.F-review-intents`
- `P-reject-everywhere.F-review-intents`
- `P-drop-a-feature.F-review-intents`
- `P-only-affected-stale.F-review-intents`
- `P-keeps-its-review.F-carry-review-on-re-extraction`
- `P-back-to-review.F-carry-review-on-re-extraction`
- `P-says-what-entered.F-carry-review-on-re-extraction`
- `P-says-what-left.F-carry-review-on-re-extraction`
- `P-every-feature-proved.F-derive-proof-plan`
- `P-proofs-in-their-folders.F-derive-proof-plan`
- `P-one-set.F-demonstrate-each-intent`
- `P-globals-follow.F-demonstrate-each-intent`
- `P-decision-menu-tests.F-review-the-features-a-proposal-changes`
- `P-decision-card-tests.F-review-the-features-a-proposal-changes`
- `P-demonstrations-tests.F-review-the-features-a-proposal-changes`
- `P-chat-lists-once.F-review-intents-like-a-pull-request`
