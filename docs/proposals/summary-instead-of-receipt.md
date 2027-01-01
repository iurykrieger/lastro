# Resumo no lugar do recibo

Quem abre um PR ou uma proposta sem ter acompanhado a revisão não consegue entender a mudança em menos de um minuto. O
recibo de hoje passa de centenas de linhas, a maior parte hashes e detalhes técnicos, e não diz qual problema a proposta
resolve.

## Um resumo curto no lugar do recibo

O recibo da proposta passa a ser um resumo curto, com o nome da proposta, o status das provas, o problema e o que
mudou: o nome de cada intent que não foi rejeitada e, dentro dela, os nomes das provas estabelecidas. Hashes, regras
formais, textos completos das features, decisões, snapshots e o que não é prometido saem do texto e continuam na
proposta e nas outras abas do app. O resumo é o arquivo `P-<slug>.summary.md`, escrito por prove e apply no lugar de
`P-<slug>.receipt.md`, e é o texto que vai para o PR, sem as demonstrações. Os títulos saem no idioma do projeto, em
português ou em inglês, e o texto é idêntico nos três SDKs. Os recibos já escritos não são convertidos, e o recibo da
execução avulsa, sem proposta, não muda. A feature "Render a receipt" passa a se chamar "Resumir a mudança e como foi
provada".

Antes da primeira execução das provas, o resumo traz o título "O que muda" e só os nomes das intents.

## Sinais que não escondem nada

Cada prova leva um sinal: provada em todos os casos, passou só com exemplos ou amostras, falhou (com o exemplo que a
quebrou) ou ainda não rodou. Uma intent que não dá para provar diz o motivo e quem deu o aceite. Acima de três provas
numa intent, a lista mostra as três primeiras e quantas faltam, mas uma prova que não está provada aparece sempre. As
provas de outras mudanças só aparecem quando uma delas quebra, não roda nesta máquina ou foi dispensada, e uma
dispensada diz por quem e por quê.

O status é Provado só quando todas as intents estão provadas em todos os casos e nenhuma prova de outra mudança ficou
pendente. É Falhou quando alguma prova falhou, Não provado quando nenhuma rodou, e Provado em parte no resto.

## A frase do problema

Ao extrair as intents, o Lastro escreve também o problema que a proposta resolve, em uma ou duas frases que dizem o que
estava errado ou faltando, sem falar da solução. Numa proposta antiga, sem essa frase, a seção do problema não aparece.

O revisor pode corrigir a frase do problema, no app ou pela linha de comando, sem desfazer nenhuma aprovação. Uma nova
extração mantém a frase corrigida, a menos que o Lastro passe a entender o problema de outro jeito.

## A aba Resumo

No app de revisão, Resumo é a primeira aba da proposta e a que abre quando o endereço não diz outra. Ela mostra o
problema, com o status das provas no canto da seção, e as intents em destaque, sem textos explicativos. O nome da intent
abre a intent na aba Mudanças, e cada prova é um link para os detalhes dela na aba Provas. Sem a frase do problema, o
status fica no canto de "O que mudou". Os endereços que já existiam continuam abrindo no mesmo lugar, o antigo endereço
do recibo abre o Resumo, e o estágio Concluída leva a ele.

## As demonstrações reunidas

A aba Resumo reúne no fim as demonstrações de todas as intents, uma aba por demonstração com o título dela, no mesmo
visualizador de antes e depois da aba Mudanças. A demonstração global de uma feature vem primeiro. A seção aparece assim
que há demonstrações, mesmo antes das provas, e some quando não há nenhuma.

## Os modos de ver no idioma do projeto

Os nomes dos modos de ver uma demonstração, como lado a lado e só o depois, saem no idioma do projeto.

## O aviso de prova substituída que ainda passa

O aviso de que uma prova substituída ainda passa, sinal de que o comportamento pode não ter mudado, sai do recibo e
passa a aparecer na aba Provas.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P53

## Intents

- **I1** modify `render-receipt`, modify `record-not-promised`, modify `apply-proposal`, modify `carry-proposal-between-machines`, modify `run-pipeline-from-cli`, modify `store-use-cases-and-proposals`, modify `gate-agent-edits-on-review` (approved): O recibo da proposta vira um resumo curto, com o status, o problema e o nome de cada intent com as suas provas. É o mesmo texto que vai para o PR, em P-<slug>.summary.md, com os títulos no idioma do projeto. Hashes, regras formais, textos das features e decisões ficam na proposta e nas outras abas.
- **I2** modify `render-receipt` (approved): Cada prova leva um sinal: provada, passou só com exemplos, não dá para provar, falhou (com o exemplo que a quebrou) ou não rodou. Só três aparecem por intent, mas uma que não está provada aparece sempre. Provado só vale quando tudo foi provado e nenhuma prova de outra mudança ficou pendente.
- **I3** modify `extract-intents` (approved): Na extração, junto com as intents, o Lastro escreve em uma ou duas frases o que estava errado ou faltando, sem falar da solução. Propostas antigas continuam sem essa frase.
- **I4** modify `review-intents`, modify `carry-review-on-re-extraction` (approved): O revisor corrige a frase do problema no app ou pela linha de comando, e nenhuma aprovação é desfeita. Uma nova extração mantém a correção, a menos que o Lastro passe a entender o problema de outro jeito.
- **I5** modify `review-a-proposal-like-a-pull-request`, modify `follow-proposal-stages` (approved): A proposta abre na aba Resumo, com o problema, o status no canto e as intents em destaque, sem textos explicativos. O nome da intent abre a intent, e cada prova leva aos detalhes dela. Os links antigos continuam funcionando, e o do recibo abre o Resumo.
- **I6** modify `demonstrate-each-intent` (approved): A aba Resumo reúne as demonstrações de todas as intents, uma aba para cada uma, no mesmo visualizador de antes e depois. A global de uma feature vem primeiro, e a seção some quando não há nenhuma.
- **I7** modify `demonstrate-each-intent` (approved): Os modos de ver uma demonstração, hoje em inglês, saem no idioma do projeto: Lado a lado, Deslizar, Sobreposição, Só o depois.
- **I8** modify `see-proofs-next-to-their-words` (approved): Quando uma prova que a proposta substitui ainda passa, sinal de que o comportamento pode não ter mudado, o aviso aparece na aba Provas, e não mais no recibo.

## Applied

- modify `render-receipt`
- modify `record-not-promised`
- modify `apply-proposal`
- modify `carry-proposal-between-machines`
- modify `run-pipeline-from-cli`
- modify `store-use-cases-and-proposals`
- modify `gate-agent-edits-on-review`
- modify `extract-intents`
- modify `review-intents`
- modify `carry-review-on-re-extraction`
- modify `review-a-proposal-like-a-pull-request`
- modify `follow-proposal-stages`
- modify `demonstrate-each-intent`
- modify `see-proofs-next-to-their-words`

Proofs:

- `summary-sections`
- `rejected-left-out`
- `headings-in-project-language`
- `detail-left-out`
- `summary-same-in-three-sdks`
- `not-promised-off-the-summary`
- `apply-keeps-level-on-record`
- `export-carries-the-summary`
- `prove-and-apply-write-the-summary`
- `summary-is-local`
- `summary-not-edited-by-agent`
- `mark-follows-verdict`
- `three-proofs-and-every-bad-one`
- `status-never-overstates`
- `other-changes-only-when-they-need-attention`
- `problem-recorded`
- `problem-same-in-three-sdks`
- `correction-keeps-the-review`
- `correct-in-the-app-tests`
- `correction-carried`
- `every-address-opens-its-tab`
- `summary-tab-tests`
- `stage-leads-to-its-tab`
- `done-opens-summary-tests`
- `gallery-tests`
- `view-names-tests`
- `replaced-still-passes-tests`

Replaced:

- `apply-records-level`
- `export-carries-everything`
- `i-08-use-case-diff`
- `not-promised`
- `receipt-prints-notation`
- `receipt-revision-and-prs`
- `regressions-and-superseded`
- `replaced-next-to-replacements`
- `select-ui-test`
- `summary-and-tabs-tests`
- `use-case-diff`
