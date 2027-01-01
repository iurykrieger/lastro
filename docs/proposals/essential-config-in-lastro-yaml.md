# Configuração essencial em `.lastro.yaml`

Hoje a configuração do Lastro fica em `.lastro/config.json`, e ela cresce a cada mudança: cada prova nova que precisa de
código para rodar acrescenta ali a declaração do seu subject (o módulo e a função que a prova executa). Neste repositório
são 223 subjects e só duas configurações de verdade, a política de revisão e a língua. Como toda proposta escreve no fim
do mesmo arquivo, quase todo pull request conflita com os outros nele. As opções do plugin ficam ainda num segundo
arquivo, `.lastro/plugin.json`.

A configuração passa a ser um arquivo só, `.lastro.yaml`, na raiz do projeto, com apenas o que uma pessoa decide. O que
o framework gera sai dela.

## O arquivo `.lastro.yaml`

Cada projeto com o Lastro instalado tem um `.lastro.yaml` na raiz, ao lado da pasta `.lastro/`, versionado no git. Todas
as chaves são opcionais, e um arquivo vazio vale os padrões:

- `language`: a língua em que propostas, intents, features e provas são escritas, uma tag BCP 47 como `pt-BR` ou `en-US`
  (padrão `en-US`).
- `review.approvals`: quantas pessoas precisam aprovar cada intent (padrão 1; um número menor que 1 vale 1).
- `review.submitterCanApprove`: se a aprovação de quem pediu a mudança conta (padrão `true`).
- `proofs.enforcement`: o que as provas precisam dizer para a mudança ser aceita: `required`, `warn` ou `none` (padrão
  `required`).
- `docs`: a pasta da documentação versionada (padrão `docs`).
- `demonstrations.guides`: a pasta dos guias de demonstração (padrão `demonstrations` dentro da pasta de documentação).
- `drivers`: como a aplicação é aberta para as provas que a dirigem pela tela ou pela API.
- `smt`: o comando e o tempo limite do solver SMT.
- `plugin`: as opções do plugin para Claude Code e Codex, as mesmas de hoje, com os mesmos padrões (`enabled`, `cli`,
  `dir`, `build`, `prove`, `allow`, `maxIterations`, `ui`, `browser`). O plugin só age num projeto cujo `.lastro.yaml` tem
  a chave `plugin`, sem `enabled: false`; um projeto que usa só o CLI não a escreve.

Uma chave desconhecida gera um aviso com o nome dela e é ignorada. Um valor inválido numa chave conhecida, ou um arquivo
que não é YAML válido, faz o comando parar com código 2 e uma mensagem que diz qual é a chave e quais valores ela aceita;
nunca é trocado em silêncio pelo padrão.

Nenhum comando acrescenta ao `.lastro.yaml` dados derivados de uma proposta: propor, revisar, derivar, provar e aplicar
deixam o arquivo como estava, byte a byte. Só o escrevem `lastro init`, `lastro config` e o seletor de língua do app de
revisão, e cada um muda só a chave pedida, mantendo os comentários e o resto do arquivo.

## Nível de enforcement das provas

`proofs.enforcement` decide se uma mudança pode ser aceita conforme o resultado das provas:

- `required`: como hoje. `lastro apply` só aceita a proposta se todas as provas, novas e de regressão, passaram. `lastro
  prove` e `lastro regress` saem com código 1 quando alguma falha, o que quebra o CI e impede o merge. O hook Stop do
  plugin devolve as falhas ao agente.
- `warn`: as provas precisam ter rodado, mas podem falhar. `lastro apply` aceita a proposta e lista as provas que não
  passaram. `lastro prove` e `lastro regress` mostram as falhas e saem com código 0. O hook Stop mostra as falhas e não
  bloqueia o agente.
- `none`: as provas não são exigidas. `lastro apply` aceita a proposta mesmo sem provas derivadas ou sem nenhuma execução
  delas. O gate do plugin libera as edições de código assim que a proposta está aprovada, até ela ser aplicada. O hook Stop
  não roda provas. `lastro prove` e `lastro regress` continuam disponíveis e saem com código 0 mesmo com falhas.

O nível nunca muda um veredito: uma prova que falhou continua aparecendo como falha, com `"ok": false` na saída, em
qualquer nível. Ele também não dispensa a revisão: em todos os níveis, o apply exige a proposta aprovada, sem decisão
aberta, sem mudança pedida por um revisor e com os sign-offs dados.

Quando uma proposta é aplicada com provas suas que não passaram, essas provas entram na pasta da sua feature como
pendentes: não contam como provadas nem rodam como regressão até passarem em `lastro prove --features`. Uma prova de
regressão que falhou continua no lugar, como regressão, e segue aparecendo como falha nas próximas execuções. O texto versionado da
proposta e o receipt registram o nível em vigor e quais provas não passaram.

O agente não muda o próprio nível de exigência: uma edição do `.lastro.yaml` pelo agente pede confirmação ao usuário no
Claude Code e é negada no Codex, como já acontece com `.lastro/plugin.json`.

## Subjects em `docs/subjects/`

Cada subject passa a ter o seu próprio arquivo, `docs/subjects/S-<nome>.json`, com o nome, o módulo e a função exportada,
como os modelos já têm em `docs/models/`. `lastro init --subject` e `lastro apply` escrevem ali, e só o CLI escreve nessa
pasta. Duas propostas que acrescentam subjects diferentes mudam arquivos diferentes e não conflitam.

## Sem migração

Não há comando de migração nem leitura do formato antigo: o Lastro ainda está em desenvolvimento. Os comandos leem só
o `.lastro.yaml` e `docs/subjects/`; `.lastro/config.json` e `.lastro/plugin.json` deixam de ser lidos. O git
versiona só o `.lastro.yaml` e `docs/`; a pasta `.lastro/` inteira fica fora do git.

`lastro init` num projeto novo cria o `.lastro.yaml` com a língua, a política de revisão e o nível de enforcement
escritos, e põe `.lastro/` no `.gitignore`.

Este repositório é migrado na mesma mudança: o `.lastro.yaml` fica com a língua `pt-BR`, uma aprovação, o submitter
podendo aprovar, enforcement `required` e as opções atuais do plugin, e os 223 subjects vão para `docs/subjects/`.

## Igual nos três SDKs

Os SDKs e CLIs em TypeScript, Go e .NET, o plugin, o board e o app de revisão leem o mesmo `.lastro.yaml` e os mesmos
`docs/subjects/`, com os mesmos padrões, avisos e erros. Mover a configuração e os subjects para os arquivos novos não
muda os hashes de provas, aprovações e baseline, então nada aprovado volta para revisão.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P48

## Intents

- **I1** add `configure-project` (approved): A configuração de um projeto é um arquivo só, `.lastro.yaml`, na raiz, ao lado da pasta `.lastro/` e versionado no git, com apenas o que uma pessoa decide: `language`, `review.approvals`, `review.submitterCanApprove`, `proofs.enforcement`, `docs`, `demonstrations.guides`, `drivers`, `smt` e `plugin` (as opções do plugin). Todas as chaves são opcionais, e um arquivo vazio vale os padrões: `en-US`, uma aprovação, submitter podendo aprovar, enforcement `required`, documentação em `docs` e guias em `demonstrations` dentro dela. Um número de aprovações menor que 1 vale 1.
- **I2** add `configure-project` (approved): Uma chave desconhecida gera um aviso com o nome dela e é ignorada. Um valor inválido numa chave conhecida, ou um arquivo que não é YAML válido, faz o comando parar com código 2 e uma mensagem que diz qual é a chave e quais valores ela aceita; nunca é trocado em silêncio pelo padrão.
- **I3** add `configure-project` (approved): Propor, revisar, derivar, provar e aplicar uma proposta deixam o `.lastro.yaml` como estava, byte a byte.
- **I4** add `configure-project` (approved): Só escrevem o arquivo `lastro init`, `lastro config` e o seletor de língua do app de revisão, e cada um muda só a chave pedida, mantendo os comentários e o resto do arquivo.
- **I5** add `set-proof-enforcement` (approved): `proofs.enforcement` no `.lastro.yaml` decide se uma mudança pode ser aceita conforme o resultado das provas: `required`, todas precisam passar; `warn`, precisam ter rodado, mas podem falhar; `none`, não são exigidas. Sem a chave, o nível é `required`.
- **I6** add `set-proof-enforcement` (approved): Quando alguma prova falha, `lastro prove` e `lastro regress` saem com código 1 em `required`, o que quebra o CI e impede o merge, e com código 0 em `warn` e `none`.
- **I7** add `set-proof-enforcement` (approved): O nível nunca muda um veredito: uma prova que falhou continua aparecendo como falha, com `"ok": false` na saída, em qualquer nível.
- **I8** modify `apply-proposal` (approved): recusa, em qualquer nível de enforcement, a menos que a proposta esteja aprovada, sem mudança desde a aprovação, sem decisão aberta, sem mudança pedida por um revisor e com os sign-offs dados. Quanto às provas, novas e de regressão: em `required`, todas precisam ter passado na última execução; em `warn`, precisam ter rodado, mesmo com falhas; em `none`, o apply aceita até sem provas derivadas ou sem execução.
- **I9** modify `apply-proposal` (approved): escreve cada prova que passou na pasta `proofs/` da sua feature como teste de regressão e cada prova da proposta que não passou como pendente, que não conta como provada nem roda como regressão até passar em `lastro prove --features` (uma regressão que falhou continua no lugar, como regressão),
- **I10** modify `apply-proposal` (approved): Quando aplica com provas que não passaram, a saída lista essas provas, e o `docs/proposals/P-<proposal-slug>.md` e o receipt registram o nível em vigor e quais provas não passaram.
- **I11** modify `prove-when-the-agent-stops` (approved): Esse bloqueio vale no nível de enforcement `required`: em `warn` o hook prova, mostra as falhas e não bloqueia o agente, e em `none` não roda provas.
- **I12** modify `gate-agent-edits-on-review` (approved): uma edição do `.lastro.yaml` pelo agente pede confirmação ao usuário no Claude Code e é negada no Codex, e os arquivos de `docs/subjects/` são negados nos dois, porque só o CLI os escreve.
- **I13** modify `gate-agent-edits-on-review` (approved): No nível de enforcement `none`, o gate libera as edições de código assim que a proposta está aprovada, com ou sem provas derivadas, até ela ser aplicada; em `required` e `warn` a regra acima não muda.
- **I14** modify `gate-agent-edits-on-review` (approved): só age num projeto cujo `.lastro.yaml` tem a chave `plugin`, sem `enabled: false`, e lê dela as suas opções, com os mesmos nomes e padrões de antes.
- **I15** modify `store-use-cases-and-proposals` (approved): O Lastro versiona só o `.lastro.yaml` e a pasta `docs/` da raiz (ou a que o `.lastro.yaml` nomeia); a pasta `.lastro/` inteira fica fora do git.
- **I16** modify `store-use-cases-and-proposals` (approved): `docs/models/M-<model-slug>.json` um modelo por arquivo e `docs/subjects/S-<nome>.json` um subject por arquivo, com o nome, o módulo e a função exportada; só o CLI escreve nessas duas pastas, e acrescentar um subject não muda nenhum outro arquivo de subject.
- **I17** modify `store-use-cases-and-proposals` (approved): Este repositório tem o seu `.lastro.yaml` (língua `pt-BR`, uma aprovação, submitter podendo aprovar, enforcement `required` e as opções do plugin), cada subject em `docs/subjects/` e nenhum arquivo versionado em `.lastro/`.
- **I18** add `configure-project` (approved): Não há comando de migração nem leitura do formato antigo: os comandos leem só o `.lastro.yaml` e `docs/subjects/`, e `.lastro/config.json` e `.lastro/plugin.json` deixam de ser lidos.
- **I19** modify `run-pipeline-from-cli` (approved): init cria `docs/` e, num projeto novo, o `.lastro.yaml` com a língua, a política de revisão e o nível de enforcement escritos, põe `.lastro/` no `.gitignore` uma vez só, mantendo as linhas que já estavam lá, e com --approvals escreve `review.approvals` no `.lastro.yaml`.
- **I20** modify `choose-project-language` (approved): Cada projeto escolhe a sua língua como uma tag BCP 47 na chave `language` do `.lastro.yaml` (padrão en-US). `lastro init --language`, `lastro config language` e o seletor do app de revisão escrevem essa chave.
- **I21** modify `enforce-approval-policy` (approved): A política de revisão é lida do bloco `review` do `.lastro.yaml`, com as mesmas chaves e os mesmos padrões de hoje: `approvals` (padrão 1, nunca menos que 1) e `submitterCanApprove` (padrão true).
- **I22** modify `demonstrate-each-intent` (approved): A pasta dos guias de demonstração é docs/demonstrations/ por padrão, configurável na chave `demonstrations.guides` do `.lastro.yaml`.
- **I23** modify `derive-proofs-from-use-cases` (approved): O passo de derivação lê os modelos de `docs/models/` e os subjects de `docs/subjects/`.
- **I24** modify `share-workspace-across-sdks` (approved): Os CLIs em TypeScript, Go e .NET leem o mesmo `.lastro.yaml` e os mesmos `docs/subjects/`, com os mesmos padrões, avisos e erros.
- **I25** modify `share-workspace-across-sdks` (approved): Mover a configuração e os subjects para os arquivos novos não muda os hashes de provas, aprovações e baseline, então nada aprovado volta para revisão.

## Applied

- add `configure-project`
- add `set-proof-enforcement`
- modify `apply-proposal`
- modify `prove-when-the-agent-stops`
- modify `gate-agent-edits-on-review`
- modify `store-use-cases-and-proposals`
- modify `run-pipeline-from-cli`
- modify `choose-project-language`
- modify `enforce-approval-policy`
- modify `demonstrate-each-intent`
- modify `derive-proofs-from-use-cases`
- modify `share-workspace-across-sdks`

Proofs:

- `config-defaults`
- `approvals-at-least-one`
- `keys-read-from-yaml`
- `config-warns-and-stops`
- `pipeline-leaves-config`
- `writes-keep-the-rest`
- `level-defaults-to-required`
- `level-decides-acceptance`
- `exit-code-by-level`
- `level-keeps-verdicts`
- `apply-follows-level`
- `unpassed-proofs-join-pending`
- `apply-records-level`
- `stop-hook-follows-level`
- `agent-config-edits`
- `gate-follows-level`
- `plugin-acts-by-key`
- `versions-yaml-and-docs`
- `models-in-their-files`
- `one-file-per-subject`
- `repo-has-lastro-yaml`
- `repo-subjects-in-docs`
- `repo-tracks-nothing-in-lastro`
- `gitignore-lastro-once`
- `init-writes-yaml`
- `language-defaults-en-us`
- `cli-writes-language`
- `selector-writes-yaml`
- `policy-from-review-block`
- `guides-folder-from-yaml`
- `derive-reads-subject-files`
- `old-files-ignored`
- `sdks-read-same-config`
- `moving-config-keeps-hashes`

Replaced:

- `apply-com-not-run-dispensado`
- `default-en-us`
- `failures-block`
- `gate-allows-edits-while-implementing`
- `guides-from-the-folder`
- `i-13-gate-allows-edits-while-implementing`
- `init-gitignore-once`
- `init-sets-language`
- `init-versions-only-config-and-docs`
- `init-writes-approvals`
- `models-one-file-each`
- `provas-entram-com-not-run-dispensado`
- `repo-migrated-to-docs`
- `repo-models-in-docs`
- `repo-tracks-only-config-in-lastro`
- `selector-writes-for-everyone`
