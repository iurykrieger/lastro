# Versionar só o que vira regressão, em docs/

Hoje o `.lastro/` versiona quase tudo o que o Lastro gera. No PR da P-024 e da P-025 isso dá uns 40 MB: 1.796
snapshots de antes e depois em `.lastro/docs/`, 99 saídas de demonstração em `.lastro/demonstrations/` (vídeos,
capturas, JSON), e as propostas com o JSON da revisão, receipts, runs e stages. A regressão de verdade, as features e
as suas provas, não chega a 2 MB. E a mesma informação aparece duas vezes: uma feature aplicada fica em
`.lastro/features/` e de novo, com before e after, em `.lastro/docs/<proposta>/<feature>/`.

O que serve à próxima mudança é o estado aplicado: as features e as provas delas. O after de uma mudança vira o before
da seguinte, e as provas versionadas são a regressão contra a qual as provas novas são comparadas. Esse estado é a
documentação definitiva da aplicação, e por isso vai para a pasta `docs/` da raiz, ao lado do resto da documentação.
O `.lastro/` passa a guardar só o trabalho local de cada máquina, fora do git.

Esta proposta vem depois da P-007 (use cases viram features) e da P-018 (uma pasta por feature, com as provas dentro).

## O que fica em docs/

A árvore versionada é esta, e só ela:

```
.lastro/
  config.json
docs/
  features/
    index.json
    <feature-slug>/
      F-<feature-slug>.json
      demonstrations/
      proofs/
        P-<proof-slug>.F-<feature-slug>.json
  proposals/
    P-<proposal-slug>.md
  demonstrations/
    D-<kind>.md
  models/
    M-<model-slug>.json
```

- `docs/features/index.json`: o mapa de features, com cada feature, por onde se chega a ela e do que depende.
- `docs/features/<feature-slug>/`: uma pasta por feature, com o nome igual ao slug. Dentro dela, `F-<feature-slug>.json`
  traz a descrição completa do que a feature faz hoje; `demonstrations/` guarda as demonstrações do estado atual da
  feature, que viram o antes da próxima mudança; e `proofs/` guarda as suas provas, uma por arquivo, com o nome
  `P-<proof-slug>.F-<feature-slug>.json`. As features com as suas provas são a regressão e, juntas, o catálogo de
  features da aplicação.
- `docs/proposals/P-<proposal-slug>.md`: o texto de cada proposta, com a prosa e os seus intents, para embasar as
  próximas e explicar o que mudou e por quê. A proposta não copia as features: quando é aplicada, ela passa a apontar
  para as features que mudou e as provas que gerou, que ficam só na pasta da feature.
- `docs/demonstrations/D-<kind>.md`: um guia por tipo de demonstração, que diz como este repositório demonstra esse tipo.
- `docs/models/M-<model-slug>.json`: os modelos sobre os quais as provas são escritas, um por arquivo.

Uma feature aplicada existe em um só lugar, a sua pasta em `docs/features/`.

## Identificadores pelo slug

Features, provas, propostas, modelos e guias de demonstração passam a ser identificados pelo prefixo do seu tipo e pelo
seu slug, e não mais por um número: `F-<feature-slug>`, `P-<proposal-slug>`, `M-<model-slug>`, `D-<kind>`, e uma prova
por `P-<proof-slug>.F-<feature-slug>`, que diz também a feature que ela protege. Os números de hoje (`F-046`, `P-018`,
`P-018.PF-01`) deixam de existir, e toda referência entre arquivos (as dependências do mapa, a feature de uma prova, as
features e as provas para as quais uma proposta aponta) usa os novos identificadores. Um slug é único entre as coisas
do mesmo tipo, e o slug de uma prova é único dentro da sua feature. Os intents continuam numerados dentro da proposta
(`I-01`, `I-02`...).

Por isso, quando o plugin salva um plano como a prosa de uma proposta nova, ao sair do modo de plano, ele a grava em
`docs/proposals/P-<slug>.md`, com o slug tirado do primeiro título do plano, e não mais com o próximo número; se esse
slug já é de outra proposta, ganha um número no fim (`-2`, `-3`...), e uma proposta anterior nunca é sobrescrita.

## O que fica só no disco

A configuração, `.lastro/config.json` (política de revisão, subjects e a pasta de documentação, `docs/` por padrão),
continua versionada: é o único arquivo versionado do `.lastro/`. O resto do `.lastro/` guarda o trabalho em andamento
de cada máquina, e o `lastro init` o põe no `.gitignore`:

- o registro de cada proposta em aberto (intents com o estado da revisão, decisões, threads e provas pendentes) e os
  seus stages, runs e receipts;
- os snapshots de antes e depois;
- as saídas das demonstrações;
- os arquivos de handoff do LLM, como hoje.

A revisão continua no app de revisão local, que lê esses arquivos do disco. Revisar, implementar e aplicar uma
proposta acontecem na mesma máquina; o PR leva o texto da proposta e a diferença das features e das provas em `docs/`.

## Antes e depois sem versionar

Demonstrar o antes e o depois continua possível sempre que se quiser: o antes é construído a partir do código da
branch base, o depois a partir do código da mudança, e o resultado fica no disco. As provas novas de uma proposta são
comparadas com as provas versionadas das features, que dizem como a aplicação funciona hoje.

## Migração

Um repositório que já versiona o `.lastro/` move as features, as provas, os modelos e o texto das propostas para
`docs/`, renomeando cada um para o identificador pelo slug, e tira o resto do git sem apagá-lo do disco. O histórico do git não é reescrito. As propostas já aplicadas
mantêm a prosa e os intents e passam a apontar para as features e as provas que geraram.

## Fora do escopo

- Reescrever o histórico do git para recuperar o espaço que já foi versionado.
- Mudar como as provas são derivadas ou provadas.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-store-use-cases-and-proposals` (approved): A árvore versionada pelo Lastro passa a ser só `.lastro/config.json` e a pasta `docs/` da raiz, com `features/` (o mapa `index.json` e uma pasta por feature), `proposals/`, `demonstrations/` e `models/`; nenhum outro arquivo do Lastro é versionado.
- **I-02** modify `F-store-use-cases-and-proposals` (approved): Cada feature fica em `docs/features/<feature-slug>/`, com o nome da pasta igual ao slug, e a sua descrição completa em `F-<feature-slug>.json` dentro dela.
- **I-03** modify `F-store-use-cases-and-proposals` (approved): A pasta de cada feature tem `demonstrations/`, com as demonstrações do estado atual da feature, que viram o antes da próxima mudança.
- **I-04** modify `F-store-use-cases-and-proposals` (approved): `docs/features/index.json` guarda o mapa de features: cada feature, por onde se chega a ela (surfaces) e de quais features depende.
- **I-05** modify `F-store-use-cases-and-proposals` (approved): Cada proposta é versionada como `docs/proposals/P-<proposal-slug>.md`, com a prosa e os seus intents; ela não copia as features e, quando é aplicada, passa a apontar pelos identificadores para as features que mudou e as provas que gerou, que ficam só na pasta da feature.
- **I-06** modify `F-store-use-cases-and-proposals` (approved): Os modelos sobre os quais as provas são escritas ficam um por arquivo em `docs/models/M-<model-slug>.json`, e não mais dentro do `.lastro/config.json`.
- **I-07** modify `F-store-use-cases-and-proposals` (approved): `docs/demonstrations/D-<kind>.md` guarda um guia por tipo de demonstração, que diz como este repositório demonstra esse tipo.
- **I-08** modify `F-store-use-cases-and-proposals` (approved): Features, provas, propostas, modelos e guias passam a ser identificados pelo prefixo do tipo e pelo slug: `F-<feature-slug>`, `P-<proposal-slug>`, `M-<model-slug>`, `D-<kind>` e, para uma prova, `P-<proof-slug>.F-<feature-slug>`. Os números (`F-046`, `P-018`, `P-018.PF-01`) deixam de existir, toda referência entre arquivos usa os novos identificadores, um slug é único entre as coisas do mesmo tipo e o de uma prova é único dentro da sua feature; os intents continuam numerados dentro da proposta (`I-01`).
- **I-09** modify `F-store-use-cases-and-proposals` (approved): Fora o `config.json`, o `.lastro/` guarda só o trabalho em andamento de cada máquina, fora do git: o registro de cada proposta em aberto (intents com o estado da revisão, decisões, threads e provas pendentes) com os seus stages, runs e receipts, os snapshots de antes e depois, as saídas das demonstrações e os arquivos de handoff do LLM.
- **I-10** modify `F-store-use-cases-and-proposals` (approved): O workspace deste repositório é migrado uma vez: as features, as provas, os modelos e o texto das propostas vão para `docs/` com os identificadores pelo slug, o resto sai do git sem ser apagado do disco, o histórico do git não é reescrito, e as propostas já aplicadas mantêm a prosa e os intents e passam a apontar para as features e as provas que geraram.
- **I-11** modify `F-keep-proofs-in-use-cases` (approved): Cada prova de uma feature fica em `docs/features/<feature-slug>/proofs/P-<proof-slug>.F-<feature-slug>.json`, e só as provas que passaram rodam como regressão.
- **I-12** modify `F-apply-proposal` (approved): `lastro apply` escreve as features e as provas em `docs/features/`, atualiza `docs/features/index.json` e grava em `docs/proposals/P-<proposal-slug>.md` os identificadores das features que mudou e das provas que gerou; o registro da proposta continua só no disco.
- **I-13** modify `F-derive-proofs-from-use-cases` (approved): `lastro derive --features` recebe slugs de features e escreve cada prova derivada como `P-<proof-slug>.F-<feature-slug>.json` na pasta `proofs/` da feature, em vez de numerá-la (`F-003.PF-01`).
- **I-14** modify `F-share-workspace-across-sdks` (approved): Os CLIs em TypeScript, .NET e Go leem e escrevem a mesma árvore `docs/` e o mesmo `.lastro/`, com os mesmos arquivos e hashes.
- **I-15** modify `F-run-pipeline-from-cli` (approved): `lastro init` cria `docs/` e põe no `.gitignore` tudo o que fica no `.lastro/`, menos o `config.json`.
- **I-16** modify `F-capture-plan-as-proposal` (approved): Ao sair do modo de plano, o plugin salva o plano como a prosa de uma proposta nova em `docs/proposals/P-<slug>.md`, com o slug tirado do primeiro título do plano, e não mais com o próximo número; se esse slug já é de outra proposta, ganha um número no fim (`-2`, `-3`...), uma proposta anterior nunca é sobrescrita, e o agente é orientado a rodar `lastro propose` antes de editar o código.

## Applied

- modify `F-store-use-cases-and-proposals`
- modify `F-keep-proofs-in-use-cases`
- modify `F-apply-proposal`
- modify `F-derive-proofs-from-use-cases`
- modify `F-share-workspace-across-sdks`
- modify `F-run-pipeline-from-cli`
- modify `F-capture-plan-as-proposal`

Proofs:

- `P-init-versions-only-config-and-docs.F-store-use-cases-and-proposals`
- `P-repo-tracks-only-config-in-lastro.F-store-use-cases-and-proposals`
- `P-feature-in-docs-folder.F-store-use-cases-and-proposals`
- `P-after-becomes-demonstrations.F-store-use-cases-and-proposals`
- `P-apply-lists-feature-in-map.F-store-use-cases-and-proposals`
- `P-repo-map-matches-folders.F-store-use-cases-and-proposals`
- `P-proposal-md-points-by-id.F-store-use-cases-and-proposals`
- `P-repo-proposals-are-markdown.F-store-use-cases-and-proposals`
- `P-models-one-file-each.F-store-use-cases-and-proposals`
- `P-repo-models-in-docs.F-store-use-cases-and-proposals`
- `P-guide-read-by-kind.F-store-use-cases-and-proposals`
- `P-apply-names-by-slug.F-store-use-cases-and-proposals`
- `P-repo-ids-have-no-numbers.F-store-use-cases-and-proposals`
- `P-record-stays-in-lastro.F-store-use-cases-and-proposals`
- `P-machine-work-ignored.F-store-use-cases-and-proposals`
- `P-repo-migrated-to-docs.F-store-use-cases-and-proposals`
- `P-proof-file-named-by-slug.F-keep-proofs-in-use-cases`
- `P-only-passed-proofs-regress.F-keep-proofs-in-use-cases`
- `P-apply-writes-docs.F-apply-proposal`
- `P-derive-names-proof-by-slug.F-derive-proofs-from-use-cases`
- `P-sdks-share-docs-tree.F-share-workspace-across-sdks`
- `P-init-creates-docs.F-run-pipeline-from-cli`
- `P-init-gitignore-once.F-run-pipeline-from-cli`
- `P-plan-saved-by-slug.F-capture-plan-as-proposal`
- `P-new-feature-has-no-number.F-store-use-cases-and-proposals`
- `P-derived-proof-has-no-number.F-derive-proofs-from-use-cases`
- `P-plan-saved-without-number.F-capture-plan-as-proposal`

Replaced:

- `P-exit-plan-mode-saves.F-capture-plan-as-proposal`
- `P-feature-json-in-its-folder.F-store-use-cases-and-proposals`
- `P-i-18-next-id-above-every-id.F-store-use-cases-and-proposals`
- `P-i-23-next-id-is-the-next-free.F-store-use-cases-and-proposals`
- `P-i-24-proofs-numbered-in-use-case.F-derive-proofs-from-use-cases`
- `P-next-id-above-every-id.F-store-use-cases-and-proposals`
- `P-next-id-is-the-next-free.F-store-use-cases-and-proposals`
- `P-proofs-numbered-in-use-case.F-derive-proofs-from-use-cases`
- `P-repository-workspace-moved.F-store-use-cases-and-proposals`
