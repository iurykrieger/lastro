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

## O layout

O botão da proposta é a única ação principal da tela. Fica no topo do menu lateral, com a largura dele, abaixo do
progresso da revisão ("3 de 22", com uma barra), e "Concluir sua revisão" vem logo depois, com menos destaque. O botão
da feature é secundário e fica na mesma linha das outras ações da feature. O menu cabe na sua coluna: nomes longos
terminam em reticências, e nenhum botão é cortado.

A confirmação agrupa as intents por feature, com a contagem de cada uma, e só a lista rola: o título, os avisos e os
botões ficam sempre à vista. Os avisos (o que fica de fora, as provas substituídas, o que ainda falta) só aparecem
quando há algo a dizer.

## O que fica de fora

O botão aprova apenas as intents que o revisor poderia aprovar uma a uma e que ainda esperam por ele. Ficam de fora,
para serem vistas uma a uma, as rejeitadas, as corrigidas por outro revisor, as que têm uma thread aberta e as de uma
feature cujo texto está desatualizado, porque reescrever o texto apagaria a aprovação. A confirmação diz quantas
ficaram de fora e por quê.

O botão não responde decisões nem resolve threads.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P43

## Intents

- **I1** modify `review-the-features-a-proposal-changes` (approved): Na aba Mudanças, o menu lateral tem um botão que aprova todas as intents da proposta que esperam o revisor, e a página de cada feature tem um que aprova só as dela, cada um com quantas intents aprova e ausente quando não há nenhuma; uma confirmação lista as intents, as provas que elas substituem, as que ficaram de fora e o que ainda falta para a proposta ser aprovada, e só então a aprovação do revisor é gravada em todas de uma vez, ou em nenhuma; o botão da proposta é a única ação principal da tela, no topo do menu e abaixo de uma barra com o progresso da revisão, o da feature é secundário e fica na linha das outras ações dela, nada no menu é cortado, e a confirmação agrupa as intents por feature, rola só a lista e mostra um aviso só quando há algo a dizer.
- **I2** modify `review-the-features-a-proposal-changes` (approved): Esse botão deixa de fora, para serem vistas uma a uma, as intents rejeitadas, as corrigidas por outro revisor, as que têm uma thread aberta e as de uma feature com o texto desatualizado, e não responde decisões nem resolve threads.

## Applied

- modify `review-the-features-a-proposal-changes`

Proofs:

- `approves-what-waits`
- `never-approves-again`
- `left-out-has-a-reason`
- `records-all`
- `records-none`
- `buttons-tests`
- `no-button-tests`
- `confirm-tests`
- `one-primary-tests`
- `confirm-layout-tests`
- `leaves-out-rejected`
- `leaves-out-amended`
- `leaves-out-threads`
- `leaves-out-stale`
- `leaves-decisions-and-threads`
- `left-out-tests`
