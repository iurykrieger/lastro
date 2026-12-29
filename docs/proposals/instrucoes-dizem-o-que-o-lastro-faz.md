# As instruções dos agentes dizem o que o Lastro faz hoje

Várias instruções que os agentes leem (as skills do plugin, o `CLAUDE.md`, os guias de demonstração, a ajuda da CLI e dois prompts dos SDKs) ainda descrevem o Lastro de antes da mudança para `docs/` e `.lastro.yaml`. Algumas mandam fazer o que as regras do projeto proíbem, e nenhuma manda construir as demonstrações de que a revisão depende.

## As demonstrações são construídas antes da revisão

Depois de extrair as intents, o agente constrói as demonstrações de cada uma com `lastro demonstrate <P>`, antes de pedir a revisão ao usuário. O antes vem do comportamento atual e o depois é o previsto; quando a implementação termina, o depois previsto é trocado pelo resultado real. A skill `propose` traz esse passo entre a extração e a revisão, e o plugin o pede ao agente quando uma proposta com intents a revisar ainda não tem demonstrações.

## `.lastro/` nunca é commitada

Nenhuma instrução manda commitar arquivos de `.lastro/`, que fica fora do git. A skill `bootstrap` manda commitar `docs/`; a skill `propose`, quando faltam outros revisores, só avisa o usuário de quem falta; e o guia de demonstrações diz que os arquivos delas nunca são commitados.

## As instruções citam os lugares e os nomes atuais

As skills, o `CLAUDE.md`, os guias e a ajuda da CLI nos três SDKs citam só o que existe: a chave `plugin` do `.lastro.yaml` (que diz se o repositório usa o plugin), `docs/features/`, `docs/models/` e os ids `F-<slug>`. A ajuda de `whoami` lista as fontes que ele usa: env, github, git ou none. Os guias de demonstração trazem só as rotas e os cuidados que valem hoje, e dizem como obter o antes de um arquivo que não está no git.

## O revisor é quem `lastro whoami` mostra

Ao registrar uma resposta dada na conversa, a skill `propose` manda usar o nome que `lastro whoami` mostra, em vez de perguntar o nome ao usuário.

## A skill `verify` explica as provas que não rodaram

A legenda do quadro na skill `verify` distingue `○` (pendente) de `⏸` (não pôde rodar nesta máquina, um problema de ambiente e não uma falha do código).

## Os prompts de prova só falam do que o modelo recebe

O prompt que deriva provas das features estabelecidas fala só dos tipos que a resposta aceita (clause e scenario), sem citar provas de propriedade nem cenários dirigidos. O prompt que liga provas às suas palavras descreve a notação das condições sem remeter a outros prompts. Os SDKs TypeScript, Go e .NET continuam com prompts idênticos.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P57

## Intents

- **I1** modify `review-intents-like-a-pull-request`, modify `demonstrate-each-intent` (approved): Depois de extrair as intents, o agente constrói as demonstrações de cada uma com lastro demonstrate antes de pedir a revisão ao usuário: o antes é o comportamento atual e o depois é o previsto, trocado pelo resultado real quando a implementação termina. A skill propose traz esse passo entre a extração e a revisão, e o plugin o pede ao agente quando há intents a revisar sem demonstrações.
- **I2** modify `store-use-cases-and-proposals`, modify `review-intents-like-a-pull-request`, modify `demonstrate-each-intent` (approved): Nenhuma instrução manda commitar arquivos de .lastro/: a skill bootstrap manda commitar docs/, a skill propose só avisa o usuário de quais revisores faltam, e o guia de demonstrações diz que os arquivos delas nunca são commitados.
- **I3** modify `review-intents-like-a-pull-request`, modify `run-pipeline-from-cli`, modify `identify-the-reviewer`, modify `demonstrate-each-intent`, modify `store-use-cases-and-proposals` (approved): As skills, o CLAUDE.md, os guias de demonstração e a ajuda da CLI nos três SDKs citam só o que existe hoje: a chave plugin do .lastro.yaml, docs/features/, docs/models/ e ids como F-<slug>. A ajuda de whoami lista env, github, git ou none, e os guias trazem só as rotas e os cuidados que valem hoje e dizem como obter o antes de um arquivo fora do git.
- **I4** modify `identify-the-reviewer` (approved): Ao registrar uma resposta dada na conversa, a skill propose manda usar o nome que lastro whoami mostra, em vez de perguntar o nome ao usuário.
- **I5** modify `show-proof-progress-board` (approved): A legenda do quadro na skill verify distingue ○ (pendente) de ⏸ (não pôde rodar nesta máquina, um problema de ambiente e não uma falha do código).
- **I6** modify `derive-proofs-from-use-cases`, modify `read-proofs-as-rules` (approved): O prompt que deriva provas das features estabelecidas fala só dos tipos que a resposta aceita, clause e scenario, sem citar provas de propriedade nem cenários dirigidos. O prompt que liga provas às suas palavras descreve a notação das condições sem remeter a outros prompts. Os três SDKs continuam com prompts idênticos.

## Applied

- modify `review-intents-like-a-pull-request`
- modify `demonstrate-each-intent`
- modify `store-use-cases-and-proposals`
- modify `run-pipeline-from-cli`
- modify `identify-the-reviewer`
- modify `show-proof-progress-board`
- modify `derive-proofs-from-use-cases`
- modify `read-proofs-as-rules`

Proofs:

- `demonstrate-asked-iff-missing`
- `demonstrate-names-the-missing`
- `page-still-opens-at-once`
- `skill-demonstrates-before-review`
- `plugin-asks-planned-after`
- `planned-after-becomes-real`
- `no-instruction-commits-lastro`
- `propose-only-tells-who-is-missing`
- `guide-never-commits-demonstrations`
- `propose-skill-current-places`
- `help-cites-current-places`
- `whoami-help-lists-sources`
- `guides-cite-only-today`
- `instructions-cite-docs`
- `reviewer-is-whoami`
- `verify-legend-pending-and-not-run`
- `feature-prompt-only-accepted-kinds`
- `quote-prompt-says-its-notation`
