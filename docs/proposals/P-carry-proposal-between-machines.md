# Levar uma proposta revisada para outra máquina

Desde que o registro de uma proposta aberta passou a ficar só na máquina que o criou, fora do git, não há como revisar uma
proposta numa máquina e provar ou aplicar em outra (um Linux, um CI, um agente na nuvem). Hoje os arquivos vão à mão,
conferidos por sha256, e refazer as aprovações no destino não é opção, porque só o revisor pode aprovar.

## Exportar

`lastro export <P>` grava um único arquivo, o pacote da proposta (`P-<slug>.lastro-bundle.json`, no diretório atual ou
onde `--out` mandar). O pacote leva tudo o que é local da proposta: o registro (intents, revisão, aprovação, provas,
última execução), o histórico de execuções, o histórico de estágios, o último recibo e os snapshots de antes e depois.
Não leva as trocas com LLM, a configuração nem nada da pasta versionada `docs/`. A última execução vai junto como está:
o destino prova de novo de qualquer forma, e o histórico mostra o commit de cada execução.

O pacote é um JSON canônico: cada arquivo com seu caminho dentro do workspace, seu sha256 e seus bytes em base64, a
linha de base da proposta e um sha256 do conjunto. O mesmo conteúdo gera sempre o mesmo pacote, byte a byte. A
exportação recusa uma proposta cujo snapshot registrado falta no disco ou não bate com o sha256 registrado, nomeando o
arquivo.

## Importar

`lastro import <pacote>` confere tudo antes de escrever qualquer arquivo e, se algo falha, recusa com todos os
problemas e não escreve nada:

- o sha256 do pacote e o de cada arquivo;
- nenhum caminho sai do workspace (sem `..`, sem caminho absoluto, sem `\`);
- uma proposta marcada como aprovada continua com a aprovação válida (o hash da revisão bate);
- as features locais têm a mesma linha de base da proposta;
- não existe na máquina uma proposta com o mesmo id e conteúdo diferente, a menos que venha `--force`, que a substitui.

Importar duas vezes o mesmo pacote não muda nada. Depois de importar, a prosa versionada da proposta é regerada do
registro, e a proposta segue no mesmo estágio em que foi exportada: no destino, `prove` e `apply` funcionam como na
máquina de origem.

O pacote prova a integridade, não quem aprovou: a aprovação não é assinada, o mesmo nível de confiança da cópia manual.

## Nos três SDKs

Os CLIs de TypeScript, .NET e Go exportam o mesmo pacote para a mesma proposta e importam o pacote uns dos outros. A
documentação do CLI ganha uma seção sobre levar uma proposta entre máquinas.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-carry-proposal-between-machines` (approved): `lastro export <P>` grava um único arquivo `P-<slug>.lastro-bundle.json` (no diretório atual ou em `--out`) com o registro da proposta, o histórico de execuções, o histórico de estágios, o último recibo e os snapshots de antes e depois.
- **I-02** add `F-carry-proposal-between-machines` (approved): O pacote não inclui as trocas com LLM (`llm/`), o `config.json` nem nenhum arquivo da pasta versionada `docs/`.
- **I-03** add `F-carry-proposal-between-machines` (approved): A última execução e o histórico de execuções viajam no pacote como estão, sem serem apagados nem refeitos.
- **I-04** add `F-carry-proposal-between-machines` (approved): O pacote é JSON canônico: cada arquivo com caminho, sha256 e bytes em base64, a linha de base e um sha256 do conjunto; o mesmo conteúdo gera o mesmo pacote byte a byte.
- **I-05** add `F-carry-proposal-between-machines` (approved): A exportação recusa (código 1) uma proposta cujo snapshot registrado falta no disco ou cujo sha256 não bate com o registrado, nomeando o arquivo.
- **I-06** add `F-carry-proposal-between-machines` (approved): `lastro import <pacote>` faz todas as conferências antes de escrever; se alguma falha, sai com código 1 listando todos os problemas e não escreve nenhum arquivo.
- **I-07** add `F-carry-proposal-between-machines` (approved): A importação recusa um pacote cujo sha256 do conjunto ou de qualquer arquivo não bate com o conteúdo.
- **I-08** add `F-carry-proposal-between-machines` (approved): A importação recusa um pacote com caminho que contenha `..`, seja absoluto ou use `\`.
- **I-09** add `F-carry-proposal-between-machines` (approved): A importação recusa uma proposta marcada como aprovada cujo hash de aprovação não bate com o hash da revisão.
- **I-10** add `F-carry-proposal-between-machines` (approved): A importação recusa quando a linha de base das features locais difere da linha de base da proposta.
- **I-11** add `F-carry-proposal-between-machines` (approved): Se já existe na máquina uma proposta com o mesmo id e conteúdo diferente, a importação recusa; com `--force`, substitui.
- **I-12** add `F-carry-proposal-between-machines` (approved): Importar duas vezes o mesmo pacote deixa os arquivos exatamente iguais.
- **I-13** add `F-carry-proposal-between-machines` (approved): Depois de importar, a prosa versionada é regerada do registro e a proposta fica no mesmo estágio em que foi exportada, de modo que `prove` e `apply` funcionam no destino como na origem.
- **I-14** add `F-carry-proposal-between-machines` (approved): Os CLIs de TypeScript, .NET e Go exportam o mesmo pacote (mesmo sha256) para a mesma proposta e importam o pacote uns dos outros.
- **I-15** add `F-carry-proposal-between-machines` (approved): A documentação do CLI ganha uma seção sobre levar uma proposta entre máquinas.
- **I-16** modify `F-run-pipeline-from-cli` (approved): Os três CLIs passam a aceitar `export [<proposal>] [--out <file>]` e `import <bundle> [--force]`, cada um imprimindo um objeto JSON, com os códigos de saída de sempre.

## Applied

- add `F-carry-proposal-between-machines`
- modify `F-run-pipeline-from-cli`

Proofs:

- `P-export-carries-everything.F-carry-proposal-between-machines`
- `P-export-leaves-out.F-carry-proposal-between-machines`
- `P-last-run-kept.F-carry-proposal-between-machines`
- `P-export-deterministic.F-carry-proposal-between-machines`
- `P-export-refuses-bad-snapshot.F-carry-proposal-between-machines`
- `P-import-refuses-exactly-on-problems.F-carry-proposal-between-machines`
- `P-import-all-or-nothing.F-carry-proposal-between-machines`
- `P-import-checks-hashes.F-carry-proposal-between-machines`
- `P-import-rejects-unsafe-paths.F-carry-proposal-between-machines`
- `P-import-keeps-approval-valid.F-carry-proposal-between-machines`
- `P-import-checks-baseline.F-carry-proposal-between-machines`
- `P-import-force-to-replace.F-carry-proposal-between-machines`
- `P-import-idempotent.F-carry-proposal-between-machines`
- `P-import-keeps-stage.F-carry-proposal-between-machines`
- `P-same-bundle-in-sdks.F-carry-proposal-between-machines`
- `P-cli-docs-section.F-carry-proposal-between-machines`
- `P-clis-know-export-import.F-run-pipeline-from-cli`
