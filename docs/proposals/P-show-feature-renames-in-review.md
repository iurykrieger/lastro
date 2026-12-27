# Renomear uma feature só com o revisor vendo

Hoje, quando uma proposta altera (modify) uma feature, o nome que a resposta da extração dá para a feature substitui o nome
atual no apply, mesmo que nenhum intent peça para renomear e a prosa nunca fale disso. A revisão mostra só o nome novo,
então ninguém percebe a troca. Foi assim que a proposta P-quote-the-workspace-on-windows renomeou "Gate an agent's code
edits on reviewed intents" para "Gate agent edits on review" sem que ninguém aprovasse isso de propósito.

## A correção

Ao extrair os intents, a feature alterada mantém o nome atual, a não ser que a prosa peça para renomeá-la. O pedido de
extração passa a dizer isso ao LLM: numa alteração, copie o nome atual da feature, a não ser que a prosa peça um nome novo.

Quando, mesmo assim, uma alteração traz um nome diferente do atual, a mudança de feature da proposta guarda o nome anterior
(renamedFrom) ao lado do novo. O mesmo vale quando a descrição de uma feature é recombinada ou reescrita com um nome novo;
reescrever só a descrição, sem nome, não mexe no nome. Uma adição ou uma remoção nunca tem nome anterior. Espaços no começo
ou no fim do nome não contam como renomear; qualquer outra diferença, inclusive de maiúsculas, conta.

A review UI e o resumo da CLI mostram o renome: o nome anterior riscado, o novo ao lado e a marca "renomeada". Assim o
revisor aprova o renome sabendo que ele está ali. Uma proposta antiga, sem nome anterior, continua com o mesmo hash.

Os SDKs de TypeScript, Go e .NET fazem o mesmo, com o mesmo JSON e o mesmo hash.

## Restaurar o nome perdido

Esta proposta também devolve à feature gate-agent-edits-on-review o nome "Gate an agent's code edits on reviewed intents",
sem mudar o que ela faz. Na revisão, essa troca aparece como um renome.

## Testes

Os testes dos três SDKs cobrem: uma alteração com nome diferente guarda o nome anterior; com o mesmo nome (ou só com
espaços a mais) não guarda; reescrever a descrição com um nome novo guarda o anterior, e sem nome não muda nada. Um teste
Playwright da review UI confere que o renome aparece na mudança de feature.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-extract-intents` (approved): O pedido de extração diz ao LLM que, numa alteração (modify), copie o nome atual da feature, a não ser que a prosa peça um nome novo.
- **I-02** modify `F-extract-intents` (approved): Quando uma alteração traz um nome diferente do atual, a mudança de feature da proposta guarda o nome anterior em renamedFrom ao lado do novo. Espaços no começo ou no fim não contam como renome; qualquer outra diferença, inclusive de maiúsculas, conta. Uma adição ou uma remoção nunca tem renamedFrom.
- **I-03** modify `F-extract-intents` (approved): Os SDKs de TypeScript, Go e .NET registram renamedFrom do mesmo jeito, com o mesmo JSON e o mesmo hash; uma proposta sem nome anterior omite o campo e mantém o hash que tinha.
- **I-04** modify `F-review-intents` (approved): Recombinar ou reescrever o after de uma feature com um nome novo guarda o nome anterior em renamedFrom; reescrever só a descrição, sem nome, não mexe no nome nem no renamedFrom.
- **I-05** modify `F-review-intents-like-a-pull-request` (approved): A review UI e o resumo da CLI mostram o renome de uma feature alterada: o nome anterior riscado, o novo ao lado e a marca "renomeada", para o revisor aprovar sabendo da troca. Um teste Playwright da review UI confere isso.
- **I-06** modify `F-gate-agent-edits-on-review` (approved): A feature gate-agent-edits-on-review volta a se chamar "Gate an agent's code edits on reviewed intents", sem mudar o que ela faz.

## Applied

- modify `F-extract-intents`
- modify `F-review-intents`
- modify `F-review-intents-like-a-pull-request`
- modify `F-gate-agent-edits-on-review`

Proofs:

- `P-prompt-keeps-name.F-extract-intents`
- `P-go-prompt-generated.F-extract-intents`
- `P-dotnet-prompt-generated.F-extract-intents`
- `P-modify-rename-recorded.F-extract-intents`
- `P-spaces-are-not-rename.F-extract-intents`
- `P-add-remove-never-renamed.F-extract-intents`
- `P-case-counts.F-extract-intents`
- `P-go-tracks-rename.F-extract-intents`
- `P-dotnet-tracks-rename.F-extract-intents`
- `P-old-hash-unchanged.F-extract-intents`
- `P-rewrite-new-name-recorded.F-review-intents`
- `P-rewrite-without-name-keeps.F-review-intents`
- `P-cli-shows-rename.F-review-intents-like-a-pull-request`
- `P-ui-shows-rename.F-review-intents-like-a-pull-request`
- `P-ui-e2e-test.F-review-intents-like-a-pull-request`
- `P-gate-name-restored.F-gate-agent-edits-on-review`
