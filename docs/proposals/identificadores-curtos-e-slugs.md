# Identificadores curtos e slugs sem prefixo

Hoje o identificador de uma proposta, feature ou prova é o próprio slug com uma letra na frente, como
`P-review-from-the-chat`. Ele é longo para citar, o prefixo atrapalha a busca, e a mesma letra `P` serve para propostas
e provas. Cada proposta, feature e prova passa a ter duas formas de ser chamada: um slug limpo, que é o seu nome de
verdade, e um identificador curto, com letra e número, para citar e ordenar.

## O slug é o nome, sem prefixo

O slug não leva mais `P-` nem `F-`: a proposta é `review-from-the-chat`, a feature é `extract-intents` e a prova é
`counts-ignore-own-choice`. Ele é único no seu tipo no repositório inteiro, também para as provas, que hoje só são únicas
dentro da sua feature. Continua em kebab-case e não muda depois de criado. As pastas e os arquivos do Lastro levam só o
slug, e tudo o que um arquivo aponta (histórico, intents, provas, mapa de features) aponta pelo slug, nunca pelo número.

## O identificador é uma letra e um número

O identificador é um acrônimo de até três letras seguido do número, sem traço e sem zeros à esquerda: `P12` é uma
proposta, `F81` é uma feature e `PRF412` é uma prova. A numeração de cada tipo é uma só no repositório, e um número nunca
é usado de novo. Dentro de uma proposta, os intents são `I1`, `I2` e as decisões `D1`, `D2`; fora dela, um intent é citado
como `P12.I1`.

## Quem recebe número, e quando

Uma proposta recebe o seu número quando é criada, já no rascunho. Uma feature e uma prova novas recebem o seu quando a
proposta é aplicada, porque só então passam a existir; durante a revisão elas aparecem pelo slug, marcadas como novas.
Uma prova derivada direto de uma feature, sem proposta, recebe o seu número ao ser gravada na pasta da feature.

## Números repetidos não travam nada

Números já colidiram neste repositório quando propostas paralelas pegavam o mesmo, e renumerar obrigava a aprovar tudo de
novo. Isso não volta a acontecer, porque o número é só uma etiqueta: ele fica fora do que a aprovação assina e fora da linha
de base das features, então trocar um número não muda nenhuma aprovação, prova nem referência.

O próximo número é o seguinte ao maior já usado na branch principal ou reservado por qualquer worktree daquele computador,
e a reserva é uma de cada vez, então propostas paralelas no mesmo computador nunca pegam o mesmo. Dois computadores que
não se veem ainda podem pegar o mesmo número. Nesse caso, quem entrou primeiro na branch principal fica com ele, e o próximo
comando do Lastro que grava dá ao outro o próximo número livre e diz qual número mudou para qual. O slug não muda, e um
slug repetido continua sendo recusado na criação.

## O número e o slug servem em qualquer lugar

Todo comando que recebe uma proposta, feature ou prova aceita o identificador ou o slug, sem diferenciar maiúsculas no
identificador. O endereço da página no app usa o slug, e o endereço com o número leva à mesma página. As formas antigas,
`P-<slug>` e `F-<slug>`, continuam abrindo a página ou o comando certo, para os links já enviados não quebrarem.

## A branch e a worktree levam o slug da proposta

Um comando abre o trabalho de uma proposta: cria a branch com o nome exato do slug, a partir da branch principal, e uma
worktree numa pasta com o mesmo nome. Se elas já existem, ele só diz onde estão, e nunca sobrescreve uma branch que não é
daquela proposta. O plugin instrui o agente a usar esse comando para começar uma proposta a partir da branch principal.

Quando a sessão do agente já nasceu numa branch própria, com nome dado pela ferramenta, o Lastro não renomeia nada, porque
isso desliga a ferramenta da sua branch e dos seus pull requests. A proposta guarda o nome da branch em que está, e o app o
mostra quando ele é diferente do slug.

## O slug em destaque no app

Nas listas, no topo da página e na paleta de comandos, cada proposta, feature e prova mostra o slug em destaque, em fonte
mono e com um botão de copiar, ao lado do nome, e o identificador curto como uma etiqueta discreta. O slug nunca aparece com
prefixo. Dentro de frases, o app usa o nome.

## Listar, buscar e ordenar

A lista de propostas mostra e ordena por identificador, slug, nome, status e estágio. A lista de features mostra e ordena por
identificador, slug, nome e status das provas. O identificador ordena pelo número, então `P9` vem antes de `P12`. Escolher a mesma
coluna de novo inverte a ordem. A lista de propostas começa pelas de número maior, as mais novas; a de features, pelo slug.
A busca acha pelo identificador e pelo slug, além do que já acha hoje, e um identificador digitado inteiro traz aquele item
primeiro. A ordem escolhida fica no endereço da página, como a busca e os filtros. Os filtros de hoje continuam.

## O que já existe é convertido uma vez

As propostas, features e provas deste repositório são convertidas uma vez, sem reescrever o histórico do git: os arquivos
perdem o prefixo e cada item recebe um número pela ordem em que entrou no repositório, com o slug decidindo os empates. Os
textos escritos por pessoas não mudam. Uma proposta aberta numa worktree é convertida no primeiro comando do Lastro que a
grava ali, e uma aprovação que valia antes continua valendo, sem nova revisão. Os três SDKs leem e gravam o mesmo formato.

## Fora desta proposta

Os modelos, os guias de demonstração e os subjects continuam com os nomes de arquivo de hoje, porque ninguém os cita na
revisão.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P58

## Intents

- **I1** modify `store-use-cases-and-proposals`, modify `apply-proposal`, modify `capture-plan-as-proposal`, modify `carry-proposal-between-machines`, modify `derive-proofs-from-use-cases`, modify `keep-proofs-in-use-cases`, modify `render-receipt`, modify `amend-proposal-until-merged`, modify `gate-agent-edits-on-review` (approved): Proposta, feature e prova são chamadas pelo slug limpo (`review-from-the-chat`, `extract-intents`), sem `P-` nem `F-`, também nos nomes de pastas e arquivos. O slug é único no seu tipo no repositório inteiro, inclusive o de uma prova, e tudo o que um arquivo aponta aponta por ele, nunca pelo número.
- **I2** add `number-proposals-features-and-proofs`, modify `store-use-cases-and-proposals` (approved): Cada proposta, feature e prova tem um identificador curto: um acrônimo de até três letras e um número, sem traço nem zeros à esquerda (`P12`, `F81`, `PRF412`). A numeração é uma só por tipo e um número nunca é usado de novo. Intents e decisões são numerados dentro da proposta (`I1`, `D1`), e um intent é citado fora dela como `P12.I1`.
- **I3** add `number-proposals-features-and-proofs`, modify `apply-proposal`, modify `draft-a-proposal`, modify `capture-plan-as-proposal`, modify `derive-proofs-from-use-cases` (approved): Uma proposta recebe o número na criação, já no rascunho. Uma feature e uma prova novas recebem o seu só no apply, e na revisão aparecem pelo slug, marcadas como novas, para que um intent rejeitado não gaste número. Uma prova derivada direto de uma feature recebe o número ao ser gravada.
- **I4** add `number-proposals-features-and-proofs`, modify `carry-proposal-between-machines` (approved): O número fica fora do que a aprovação assina e da linha de base, então trocá-lo não muda aprovação, prova nem referência. As worktrees de um computador reservam os números uma de cada vez e nunca pegam o mesmo. Se dois computadores pegarem o mesmo, quem entrou primeiro na branch principal fica com ele e o outro recebe o próximo número livre no comando seguinte que grava, que diz o que mudou.
- **I5** modify `run-pipeline-from-cli`, modify `review-a-proposal-like-a-pull-request` (approved): Todo comando que recebe uma proposta, feature ou prova aceita o identificador, em maiúsculas ou minúsculas, ou o slug. O endereço no app usa o slug, e o endereço com o número leva à mesma página. As formas antigas, `P-<slug>` e `F-<slug>`, continuam funcionando, para os links já enviados não quebrarem.
- **I6** add `open-work-for-a-proposal` (approved): Um comando abre o trabalho de uma proposta: cria, a partir da branch principal, a branch com o nome exato do slug e uma worktree numa pasta com o mesmo nome. Se já existem, diz onde estão, e nunca sobrescreve uma branch que não é daquela proposta. Numa sessão que já nasceu em outra branch, o Lastro não renomeia nada: guarda o nome dela e o app o mostra.
- **I7** modify `review-a-proposal-like-a-pull-request`, modify `find-proposals-and-features` (approved): Nas listas, no topo da página e na paleta de comandos, cada proposta, feature e prova mostra o slug em destaque, em fonte mono e com botão de copiar, ao lado do nome, e o identificador curto como uma etiqueta discreta. O slug nunca aparece com prefixo, e dentro de frases o app usa o nome.
- **I8** modify `find-proposals-and-features` (approved): A lista de propostas mostra e ordena por identificador, slug, nome, status e estágio, e a de features por identificador, slug, nome e status das provas. O identificador ordena pelo número. Propostas começam pelas mais novas e features pelo slug. A busca acha também pelo slug e traz primeiro o item cujo identificador foi digitado inteiro. A ordem fica no endereço da página.
- **I9** modify `store-use-cases-and-proposals`, modify `share-workspace-across-sdks` (approved): As propostas, features e provas deste repositório são convertidas uma vez, sem reescrever o histórico do git: os arquivos perdem o prefixo e cada item recebe um número pela ordem em que entrou no repositório. Os textos escritos por pessoas não mudam. Uma proposta aberta numa worktree é convertida no primeiro comando que a grava, e a aprovação que valia continua valendo, igual nos três SDKs.

## Applied

- modify `store-use-cases-and-proposals`
- modify `apply-proposal`
- modify `capture-plan-as-proposal`
- modify `carry-proposal-between-machines`
- modify `derive-proofs-from-use-cases`
- modify `keep-proofs-in-use-cases`
- modify `render-receipt`
- modify `amend-proposal-until-merged`
- modify `gate-agent-edits-on-review`
- add `number-proposals-features-and-proofs`
- modify `draft-a-proposal`
- modify `run-pipeline-from-cli`
- modify `review-a-proposal-like-a-pull-request`
- add `open-work-for-a-proposal`
- modify `find-proposals-and-features`
- modify `share-workspace-across-sdks`

Proofs:

- `feature-and-proof-files-by-slug`
- `proposal-file-by-slug`
- `local-record-by-slug`
- `slug-unique-in-repository`
- `repo-names-without-prefix`
- `apply-writes-slug-names`
- `plan-file-by-slug`
- `plan-slug-never-repeats`
- `bundle-file-by-slug`
- `derived-proof-file-by-slug`
- `regression-proof-file-by-slug`
- `summary-file-by-slug`
- `amended-proposal-keeps-slug-file`
- `gate-names-slug-file`
- `id-is-letters-and-number`
- `id-names-its-kind`
- `next-number-never-reused`
- `intents-numbered-in-proposal`
- `id-kept-in-the-file`
- `repo-items-are-numbered`
- `number-given-when-it-exists`
- `new-items-shown-by-slug`
- `rejected-intent-spends-no-number`
- `apply-numbers-new-items`
- `draft-gets-its-number`
- `plan-draft-gets-its-number`
- `derived-proof-gets-its-number`
- `renumbering-changes-nothing`
- `worktrees-never-share-a-number`
- `later-item-takes-next-number`
- `new-number-is-the-next-free`
- `imported-number-taken-moves-on`
- `commands-take-id-or-slug`
- `every-address-form-opens-the-page`
- `worktree-named-by-slug`
- `existing-worktree-is-shown`
- `foreign-branch-is-never-touched`
- `session-branch-is-kept`
- `slug-highlight-tests`
- `slug-on-rows-tests`
- `sort-columns-of-each-list`
- `id-sorts-by-number`
- `default-order-of-each-list`
- `search-finds-id-and-slug`
- `full-id-comes-first`
- `sort-tests`
- `conversion-follows-entry-order`
- `open-proposal-converted-on-write`
- `conversion-keeps-approval`

Replaced:

- `apply-names-by-slug`
- `apply-writes-docs`
- `derive-names-proof-by-slug`
- `derived-proof-has-no-number`
- `feature-in-docs-folder`
- `id-pill-tests`
- `new-feature-has-no-number`
- `plan-saved-by-slug`
- `plan-saved-without-number`
- `proof-file-named-by-slug`
- `proposal-md-points-by-id`
- `record-stays-in-lastro`
- `repo-ids-have-no-numbers`
- `repo-proposals-are-markdown`
