# Aceitar o idioma nas features do próprio repositório

Quando uma proposta escrita num idioma diferente de en-US é aplicada, o arquivo de cada feature que ela muda guarda esse
idioma, e o app de revisão usa esse campo para oferecer a tradução. O teste que confere a documentação do próprio Lastro
não conhece esse campo: ele aceita só identificador, slug, nome, descrição e histórico, e falha assim que uma proposta
em pt-BR é aplicada neste repositório.

Depois desta mudança, o teste do repositório aceita também o idioma no arquivo de uma feature, como campo opcional.
Qualquer outro campo além desses continua fazendo o teste falhar. O que o Lastro grava não muda.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-store-use-cases-and-proposals` (approved): O teste que confere a documentação do próprio repositório aceita o idioma como campo opcional no arquivo de uma feature; qualquer campo além de identificador, slug, nome, descrição, histórico e idioma continua fazendo o teste falhar.

## Applied

- modify `F-store-use-cases-and-proposals`

Proofs:

- `P-feature-language-is-optional.F-store-use-cases-and-proposals`
- `P-other-feature-fields-refused.F-store-use-cases-and-proposals`
