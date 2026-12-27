# Aprovar a proposta ou a feature inteira de uma vez

Quem revisa uma proposta e já concorda com ela precisa hoje abrir e aprovar intent por intent, e repetir isso a cada
rodada em que alguma intent volta para revisão. A aprovação continua registrada em cada intent, com as mesmas regras;
o que muda é que um clique registra todas.

## O botão

Na aba Mudanças, o menu lateral tem um botão que aprova todas as intents da proposta que esperam o revisor, e a
página de cada feature tem um que aprova só as intents dela. Cada botão diz quantas intents aprova. Numa proposta que
voltou para revisão, são só as que voltaram, porque as outras continuam aprovadas. Sem nenhuma intent para aprovar, o
botão não aparece.

Antes de gravar, o app pede uma confirmação só, que lista as intents que serão aprovadas, as provas existentes que
elas substituem e o que ainda faltará para a proposta ser aprovada, como decisões sem resposta. Ao confirmar, a
aprovação do revisor é gravada em todas elas de uma vez, ou em nenhuma se alguma for recusada.

## O que fica de fora

O botão aprova apenas as intents que o revisor poderia aprovar uma a uma e que ainda esperam por ele. Ficam de fora,
para serem vistas uma a uma, as rejeitadas, as corrigidas por outro revisor, as que têm uma thread aberta e as de uma
feature cujo texto está desatualizado, porque reescrever o texto apagaria a aprovação. A confirmação diz quantas
ficaram de fora e por quê.

O botão não responde decisões nem resolve threads.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-review-the-features-a-proposal-changes` (proposed): Na aba Mudanças, o menu lateral tem um botão que aprova todas as intents da proposta que esperam o revisor, e a página de cada feature tem um que aprova só as dela, cada um com quantas intents aprova e ausente quando não há nenhuma; uma confirmação lista as intents, as provas que elas substituem, as que ficaram de fora e o que ainda falta para a proposta ser aprovada, e só então a aprovação do revisor é gravada em todas de uma vez, ou em nenhuma.
- **I-02** modify `F-review-the-features-a-proposal-changes` (proposed): Esse botão deixa de fora, para serem vistas uma a uma, as intents rejeitadas, as corrigidas por outro revisor, as que têm uma thread aberta e as de uma feature com o texto desatualizado, e não responde decisões nem resolve threads.
