# Decisões em uma aba própria e o que falta para a implementação

Hoje as decisões de uma proposta aparecem no meio da linha do tempo da Conversa, como mais um evento, e o revisor não
percebe que elas dependem dele. A aba Mudanças também não diz, antes de ser aberta, que há intents esperando a revisão,
nem o que ainda falta para a proposta passar à implementação.

## A aba Decisões

A página da proposta ganha a aba Decisões, logo depois da Conversa, com endereço próprio. Ela só aparece quando a proposta
tem decisões. Enquanto alguma espera resposta, a aba mostra um selo amarelo com quantas são ("2 para você"); com todas
respondidas, mostra só o total.

No topo, a aba diz quantas decisões dependem do revisor, que a IA não escolhe por ele e que a proposta só é aprovada
depois das respostas, com quantas já foram respondidas. Abaixo vem um cartão por decisão, com a pergunta, as opções com a
recomendada marcada, o botão Responder e os intents que ela muda, pelo nome, cada um abrindo o seu. Uma decisão respondida
mostra no mesmo cartão a opção escolhida, quem a escolheu e o botão de mudar a resposta. Esta aba é o único lugar do app
em que se responde a uma decisão.

Em telas a partir de 1280 px de largura, a aba Decisões mostra à direita a mesma coluna de resumo da Conversa, com os
revisores, a etapa, os kinds, as features e a implementação. Abaixo disso, os cartões usam a largura toda.

## As decisões na Conversa

Na linha do tempo da Conversa, cada decisão vira um resumo curto: a pergunta e, depois de respondida, a opção escolhida e
quem a escolheu, ou o aviso de que espera a resposta. Clicar nele abre aquela decisão na aba Decisões. Na barra da
direita, as decisões a responder também levam à aba.

## As pendências em Mudanças

A aba Mudanças mostra o mesmo selo amarelo com quantos intents esperam a revisão de quem está lendo ("4 para você"); sem
nenhum, mostra a contagem de features, como hoje.

No topo da aba, uma faixa mostra o que a proposta precisa para passar à implementação: os intents resolvidos, as decisões
respondidas, as threads fechadas e os textos das features atualizados. O que está pronto aparece em verde e o que falta em
amarelo, com um link para onde se resolve: o primeiro intent que espera, a primeira decisão aberta, a Conversa ou a
feature desatualizada. Com tudo verde, a faixa diz que a proposta está pronta para a implementação. Depois que a
implementação começa, a faixa não aparece mais.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-answer-decisions-in-their-own-tab`, modify `F-review-a-proposal-like-a-pull-request` (approved): A página da proposta ganha a aba Decisões, logo depois da Conversa, só quando há decisões. Ela mostra um selo amarelo com quantas esperam resposta, diz no topo que elas dependem do revisor e traz um cartão por decisão, onde se responde e se muda a resposta.
- **I-02** modify `F-review-a-proposal-like-a-pull-request`, modify `F-follow-proposal-stages` (approved): Na Conversa, cada decisão vira um resumo curto, com a pergunta e a resposta ou o aviso de que espera uma, que abre a decisão na aba Decisões. As decisões a responder, na barra da direita, também levam à aba. Não se responde mais a uma decisão na Conversa.
- **I-03** modify `F-review-the-features-a-proposal-changes` (approved): A aba Mudanças mostra um selo amarelo com quantos intents esperam a revisão de quem está lendo, como "4 para você"; sem nenhum, mostra a contagem de features, como hoje.
- **I-04** modify `F-review-the-features-a-proposal-changes` (approved): No topo da aba Mudanças, uma faixa mostra o que a proposta precisa para passar à implementação: em verde o que está pronto, em amarelo o que falta, com um link para onde se resolve. Com tudo verde, ela diz que a proposta está pronta para a implementação, e depois que a implementação começa ela não aparece mais.
- **I-05** add `F-answer-decisions-in-their-own-tab` (approved): A partir de 1280 px de largura, a aba Decisões mostra à direita a mesma coluna de resumo da Conversa: revisores, etapa, kinds, features e implementação. Abaixo disso, os cartões usam a largura toda.

## Applied

- add `F-answer-decisions-in-their-own-tab`
- modify `F-review-a-proposal-like-a-pull-request`
- modify `F-follow-proposal-stages`
- modify `F-review-the-features-a-proposal-changes`

Proofs:

- `P-decisions-address-opens-tab.F-answer-decisions-in-their-own-tab`
- `P-decisions-badge.F-answer-decisions-in-their-own-tab`
- `P-decisions-tab-tests.F-answer-decisions-in-their-own-tab`
- `P-decisions-after-conversation.F-review-a-proposal-like-a-pull-request`
- `P-review-and-decision-line-tests.F-review-a-proposal-like-a-pull-request`
- `P-stage-decisions-link-test.F-follow-proposal-stages`
- `P-changes-badge.F-review-the-features-a-proposal-changes`
- `P-changes-badge-test.F-review-the-features-a-proposal-changes`
- `P-pending-strip-shown.F-review-the-features-a-proposal-changes`
- `P-pending-strip-links.F-review-the-features-a-proposal-changes`
- `P-pending-strip-test.F-review-the-features-a-proposal-changes`
- `P-decisions-column-test.F-answer-decisions-in-their-own-tab`

Replaced:

- `P-review-and-decision-tests.F-review-a-proposal-like-a-pull-request`
