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

## Intents

- **I-01** modify `F-review-intents-like-a-pull-request`, modify `F-demonstrate-each-intent` (approved): Depois de extrair as intents, o agente constrói as demonstrações de cada uma com lastro demonstrate antes de pedir a revisão ao usuário: o antes é o comportamento atual e o depois é o previsto, trocado pelo resultado real quando a implementação termina. A skill propose traz esse passo entre a extração e a revisão, e o plugin o pede ao agente quando há intents a revisar sem demonstrações.
- **I-02** modify `F-store-use-cases-and-proposals`, modify `F-review-intents-like-a-pull-request`, modify `F-demonstrate-each-intent` (approved): Nenhuma instrução manda commitar arquivos de .lastro/: a skill bootstrap manda commitar docs/, a skill propose só avisa o usuário de quais revisores faltam, e o guia de demonstrações diz que os arquivos delas nunca são commitados.
- **I-03** modify `F-review-intents-like-a-pull-request`, modify `F-run-pipeline-from-cli`, modify `F-identify-the-reviewer`, modify `F-demonstrate-each-intent`, modify `F-store-use-cases-and-proposals` (approved): As skills, o CLAUDE.md, os guias de demonstração e a ajuda da CLI nos três SDKs citam só o que existe hoje: a chave plugin do .lastro.yaml, docs/features/, docs/models/ e ids como F-<slug>. A ajuda de whoami lista env, github, git ou none, e os guias trazem só as rotas e os cuidados que valem hoje e dizem como obter o antes de um arquivo fora do git.
- **I-04** modify `F-identify-the-reviewer` (approved): Ao registrar uma resposta dada na conversa, a skill propose manda usar o nome que lastro whoami mostra, em vez de perguntar o nome ao usuário.
- **I-05** modify `F-show-proof-progress-board` (approved): A legenda do quadro na skill verify distingue ○ (pendente) de ⏸ (não pôde rodar nesta máquina, um problema de ambiente e não uma falha do código).
- **I-06** modify `F-derive-proofs-from-use-cases`, modify `F-read-proofs-as-rules` (approved): O prompt que deriva provas das features estabelecidas fala só dos tipos que a resposta aceita, clause e scenario, sem citar provas de propriedade nem cenários dirigidos. O prompt que liga provas às suas palavras descreve a notação das condições sem remeter a outros prompts. Os três SDKs continuam com prompts idênticos.

## Applied

- modify `F-review-intents-like-a-pull-request`
- modify `F-demonstrate-each-intent`
- modify `F-store-use-cases-and-proposals`
- modify `F-run-pipeline-from-cli`
- modify `F-identify-the-reviewer`
- modify `F-show-proof-progress-board`
- modify `F-derive-proofs-from-use-cases`
- modify `F-read-proofs-as-rules`

Proofs:

- `P-demonstrate-asked-iff-missing.F-review-intents-like-a-pull-request`
- `P-demonstrate-names-the-missing.F-review-intents-like-a-pull-request`
- `P-page-still-opens-at-once.F-review-intents-like-a-pull-request`
- `P-skill-demonstrates-before-review.F-review-intents-like-a-pull-request`
- `P-plugin-asks-planned-after.F-demonstrate-each-intent`
- `P-planned-after-becomes-real.F-demonstrate-each-intent`
- `P-no-instruction-commits-lastro.F-store-use-cases-and-proposals`
- `P-propose-only-tells-who-is-missing.F-review-intents-like-a-pull-request`
- `P-guide-never-commits-demonstrations.F-demonstrate-each-intent`
- `P-propose-skill-current-places.F-review-intents-like-a-pull-request`
- `P-help-cites-current-places.F-run-pipeline-from-cli`
- `P-whoami-help-lists-sources.F-identify-the-reviewer`
- `P-guides-cite-only-today.F-demonstrate-each-intent`
- `P-instructions-cite-docs.F-store-use-cases-and-proposals`
- `P-reviewer-is-whoami.F-identify-the-reviewer`
- `P-verify-legend-pending-and-not-run.F-show-proof-progress-board`
- `P-feature-prompt-only-accepted-kinds.F-derive-proofs-from-use-cases`
- `P-quote-prompt-says-its-notation.F-read-proofs-as-rules`
