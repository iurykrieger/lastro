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
