# Receipt: P-025 Kinds de intent decidem as demonstrações obrigatórias

Status: **applied** · submitted by Iury · baseline `sha256:4b7294593a57858b662fb8c6841d25849b3b84a8b20ae040c8a1864b362bf741` · approval `sha256:27b71eceb4523e5bedda5cd935692d73aa5a98798308a654e6964516eb046dee`

Cada intent passa a ter kinds de uma lista fixa definida pelo Lastro, e os kinds dizem quais demonstrações são obrigatórias; o lastro demonstrate envia ao agente os guias do repositório para cada uma e recusa uma resposta incompleta, e o app de revisão mostra os kinds, as obrigatórias e as que faltam.

## Use cases

### ✏️ UC-001 Extract intents from prose (modify)

- Before: propose(prose, { submittedBy }) creates the next proposal file in .lastro/proposals/ with status open and sends the prose and the current use cases to an LLM through an AskJson transport with a fixed system prompt and JSON Schema (step "extract"). The answer lists intents, each the addition, removal or change of exactly one use case: id (P-n.I-nn), slug, name, a natural-language description of the change, change (add, modify or remove), the use case (an existing id, or a newly reserved id and slug for an add), a provability (formal, empirical, beyond-proof), a beyondProofReason ("none" or one of the five reasons) and a verbatim quote, and replaces: the existing proofs of that use case the new behavior contradicts, each with a reason (extraction receives every touched use case with its proofs in readable notation; for a remove the SDK lists every proof of the use case itself); one resulting use case per touched use case with its name and, for add and modify, the complete new description (after), all its intents combined, and the intents that produce it; decisions that reference intents by zero-based index; and notPromised items. The SDK fills each modify and remove with the use case's current description (before); the LLM never supplies it. The proposal (lastro: proposal/v1) records the baseline (sha256 over the canonical use cases without their proofs), the submitter, every intent proposed with no approvals, decisions D1, D2... with origin extraction, and the review policy. Intents have no kind. Without an LLM transport or a custom extractor, propose() throws. A re-extraction request also includes every reviewed intent of the previous extraction with its status, use case slug, description and quote, and the prompt tells the model to repeat an approved or amended intent word for word, on the same use case slug, unless the edited prose changed what it promises; the request and prompt are the same in every SDK, the .NET and Go prompts generated from TypeScript. Each intent also records the sentence of its feature's description before the change and the sentence after it (empty for a sentence it adds or removes), copied verbatim, and its hash covers them.
- After: propose(prose, { submittedBy }) creates the next proposal file in .lastro/proposals/ with status open and sends the prose and the current use cases to an LLM through an AskJson transport with a fixed system prompt and JSON Schema (step "extract"). The answer lists intents, each the addition, removal or change of exactly one use case: id (P-n.I-nn), slug, name, a natural-language description of the change, change (add, modify or remove), the use case (an existing id, or a newly reserved id and slug for an add), a provability (formal, empirical, beyond-proof), a beyondProofReason ("none" or one of the five reasons) and a verbatim quote, and replaces: the existing proofs of that use case the new behavior contradicts, each with a reason (extraction receives every touched use case with its proofs in readable notation; for a remove the SDK lists every proof of the use case itself); one resulting use case per touched use case with its name and, for add and modify, the complete new description (after), all its intents combined, and the intents that produce it; decisions that reference intents by zero-based index; and notPromised items. The SDK fills each modify and remove with the use case's current description (before); the LLM never supplies it. The proposal (lastro: proposal/v1) records the baseline (sha256 over the canonical use cases without their proofs), the submitter, every intent proposed with no approvals, decisions D1, D2... with origin extraction, and the review policy. Cada intent também traz um ou mais kinds da lista fixa do Lastro (ui, flow, data, logic, lifecycle, integration, api, command, tests), escolhidos pela extração conforme o que a intent muda, e o hash da intent cobre os kinds; as intents de propostas anteriores não têm kinds. Without an LLM transport or a custom extractor, propose() throws. A re-extraction request also includes every reviewed intent of the previous extraction with its status, use case slug, description and quote, and the prompt tells the model to repeat an approved or amended intent word for word, on the same use case slug, unless the edited prose changed what it promises; the request and prompt are the same in every SDK, the .NET and Go prompts generated from TypeScript. Each intent also records the sentence of its feature's description before the change and the sentence after it (empty for a sentence it adds or removes), copied verbatim, and its hash covers them.
- **P-025.I-01** `approved` A extração dá a cada intent um ou mais kinds da lista fixa do Lastro, conforme o que ela muda; o hash da intent cobre os kinds, a revisão os mostra, e as intents de propostas anteriores ficam sem kinds.
- Gains: P-025.PF-01, P-025.PF-02, P-025.PF-03, P-025.PF-04, P-025.PF-05

### ✏️ UC-104 Demonstrate what each intent changes (modify)

- Before: Each intent shows its behavior before and after in demonstrations, one tab per demonstration named by its kind: Screenshot (how a screen looks; at least this one for a layout change), Recording (a GIF or MP4 of the screen today and a rough motion mockup of the change), Flowchart (a business rule), Sequence (a new dependency or API integration), State machine (a lifecycle), Data (stored or exchanged data, as JSON and as a schema table), Examples (inputs with the value before and after, showing only the rows that change and, on request, the rows around them) and Terminal and API contract (what a command prints or an endpoint answers). A switch on the right of the tabs offers the views that fit the kind: side by side, slider, onion skin, after only, unified or changed rows only. A demonstration that can be explored opens in a canvas viewer: drag to pan, zoom with buttons or Ctrl and the wheel, double-click to fit, maximize to the whole window, Esc to close; the dotted background follows the zoom. A demonstration that could not be built carries a warning and shows each step tried with whether it worked, what is missing, and Set up this demonstration, Try again and Skip; setting up opens a panel of the repository's demonstration tools, each with its status and the demonstrations that use it, and a button that asks the agent to set them up. The side menu shows how many demonstrations need setup. Demonstrations and the repository's demonstration setup are files under .lastro/. Playwright tests cover each kind and its views, the viewer, a demonstration that could not be built and the setup panel.
- After: Each intent shows its behavior before and after in demonstrations, one tab per demonstration named by its kind: Screenshot (how a screen looks; at least this one for a layout change), Recording (a GIF or MP4 of the screen today and a rough motion mockup of the change), Flowchart (a business rule), Sequence (a new dependency or API integration), State machine (a lifecycle), Data (stored or exchanged data, as JSON and as a schema table), Examples (inputs with the value before and after, showing only the rows that change and, on request, the rows around them) and Terminal and API contract (what a command prints or an endpoint answers). A switch on the right of the tabs offers the views that fit the kind: side by side, slider, onion skin, after only, unified or changed rows only. A demonstration that can be explored opens in a canvas viewer: drag to pan, zoom with buttons or Ctrl and the wheel, double-click to fit, maximize to the whole window, Esc to close; the dotted background follows the zoom. A demonstration that could not be built carries a warning and shows each step tried with whether it worked, what is missing, and Set up this demonstration, Try again and Skip; setting up opens a panel of the repository's demonstration tools, each with its status and the demonstrations that use it, and a button that asks the agent to set them up. The side menu shows how many demonstrations need setup. Demonstrations and the repository's demonstration setup are files under .lastro/. Playwright tests cover each kind and its views, the viewer, a demonstration that could not be built and the setup panel. O Lastro define uma lista fixa de kinds de intent, igual em todos os SDKs, e o tipo de demonstração que cada um exige: ui exige Captura de tela, flow Gravação, data Dados, logic Exemplos, lifecycle Máquina de estados, integration Sequência, api Contrato de API, command Terminal e tests Terminal com a lista dos testes; um repositório não cria kinds nem muda o que cada um exige. As demonstrações obrigatórias de uma intent são a união do que os seus kinds exigem, e uma intent sem kinds não tem nenhuma. O lastro demonstrate envia ao agente, com cada intent, os seus kinds, as suas demonstrações obrigatórias e, para cada uma, o guia do repositório que diz como construí-la: o arquivo <tipo>.md da pasta de guias, docs/demonstrations/ por padrão, configurável em .lastro/config.json. Um guia que falta é listado como faltando, e lastro demonstrate --setup pede ao agente que escreva os guias que faltam antes de construir. O Lastro recusa uma resposta em que uma intent fica sem uma demonstração de cada tipo obrigatório, construída ou que não pôde ser construída com os passos que mostram por quê, e diz quais faltam; demonstrações de outros tipos continuam permitidas. Debaixo do nome da intent, os seus kinds aparecem como etiquetas. As abas de demonstração bastam, sem um quadro de obrigatórias: ao clicar na aba de uma demonstração obrigatória que não foi gerada, a pessoa vê um texto explicando que a demonstração não foi gerada e um botão que pede ao agente que a gere (com --setup). Uma demonstração obrigatória que não foi construída vira uma aba marcada com um X vermelho, que diz que ela falta e qual guia do repositório explica como construí-la. O próprio Lastro adota os seus kinds: docs/demonstrations/ é a pasta de guias deste repositório, um arquivo por tipo de demonstração, e o README dela traz a tabela dos kinds de intent com o que cada um exige. A documentação para desenvolvedores (apps/docs) explica os kinds, as demonstrações obrigatórias e a pasta de guias. Os SDKs TypeScript, Go e .NET têm a mesma lista de kinds, o mesmo prompt e o mesmo esquema, e os seus testes conferem os kinds na extração, as demonstrações obrigatórias, a recusa de uma resposta incompleta e os guias que faltam. Os testes Playwright do app de revisão também cobrem as etiquetas de kind, a aba de uma obrigatória que falta com o seu botão e a marca no menu lateral.
- **P-025.I-02** `approved` Os SDKs definem a mesma lista fixa de nove kinds de intent e o tipo de demonstração que cada um exige (ui Captura de tela, flow Gravação, data Dados, logic Exemplos, lifecycle Máquina de estados, integration Sequência, api Contrato de API, command e tests Terminal); um repositório não acrescenta kinds nem muda o que exigem.
- **P-025.I-03** `approved` As demonstrações obrigatórias de uma intent são a união dos tipos que os seus kinds exigem, sem repetição; uma intent sem kinds não tem nenhuma obrigatória.
- **P-025.I-04** `approved` O pedido do lastro demonstrate traz, com cada intent, os seus kinds, as suas demonstrações obrigatórias e, para cada obrigatória, o conteúdo do guia <tipo>.md da pasta de guias do repositório (docs/demonstrations/ por padrão, ou a pasta configurada em .lastro/config.json).
- **P-025.I-05** `approved` Um guia de uma demonstração obrigatória que não existe na pasta de guias aparece no pedido como faltando, e lastro demonstrate --setup pede ao agente que escreva os guias que faltam antes de construir.
- **P-025.I-06** `approved` O Lastro recusa a resposta do agente quando uma intent fica sem uma demonstração de algum tipo obrigatório (construída, ou que não pôde ser construída com ao menos um passo que falhou) e lista cada tipo que falta por intent; demonstrações de tipos não obrigatórios continuam aceitas.
- **P-025.I-08** `approved` A visão da intent mostra os seus kinds como etiquetas logo abaixo do nome, no idioma do app; uma intent sem kinds não mostra nenhuma.
- **P-025.I-09** `amended` Apenas as abas são suficientes, não há necessidade de criar um quadro de obrigatoriedade. Os demonstrations obrigatórios que não tiverem preenchidos podem ter um ícone ao lado do nome da aba pra determinar que não foram gerados. Ao clicar na aba, o usuário ve um texto explicando que a demonstration não foi gerada e um botão para requisitar ao agente a geração da demonstration (com --setup)
- **P-025.I-10** `approved` Cada demonstração obrigatória sem nenhuma demonstração do seu tipo aparece como uma aba com um X vermelho, cujo painel diz que ela falta e nomeia o guia do repositório que explica como construí-la.
- **P-025.I-12** `approved` Este repositório mantém docs/demonstrations/ como a sua pasta de guias, com um arquivo por tipo de demonstração, e o README dela traz a tabela dos kinds de intent com a demonstração que cada um exige.
- **P-025.I-13** `approved` A documentação para desenvolvedores em apps/docs explica os kinds de intent, as demonstrações obrigatórias e a pasta de guias, com exemplos que rodam pelo SDK real.
- **P-025.I-14** `approved` Os SDKs TypeScript, Go e .NET têm a mesma lista de kinds, o mesmo prompt e o mesmo esquema (os prompts de Go e .NET gerados do TypeScript), e os seus testes conferem os kinds na extração, as obrigatórias, a recusa de uma resposta incompleta e os guias que faltam.
- **P-025.I-15** `approved` Os testes Playwright do app de revisão, na workspace de fixture, cobrem as etiquetas de kind, a aba de uma obrigatória que falta com o seu texto e o botão que pede ao agente que a gere, e a marca no menu lateral.
- Gains: P-025.PF-06, P-025.PF-07, P-025.PF-08, P-025.PF-09, P-025.PF-10, P-025.PF-11, P-025.PF-12, P-025.PF-13, P-025.PF-14, P-025.PF-15, P-025.PF-16, P-025.PF-17, P-025.PF-18, P-025.PF-21, P-025.PF-22, P-025.PF-23, P-025.PF-24, P-025.PF-25, P-025.PF-26, P-025.PF-29, P-025.PF-30, P-025.PF-31, P-025.PF-32, P-025.PF-33

### ✏️ UC-103 Review the features a proposal changes (modify)

- Before: The Changes tab has a side menu listing the features the proposal changes; selecting a feature opens its intents under it, each with a status dot: red when changes are requested or it is rejected, else green when approved, else amber when it waits for the current reviewer, else gray. Above the list the menu shows how many intents the current reviewer has acted on out of all, and a "Finish your review" button that opens the Conversation tab. Selecting a feature shows its name and its whole description before and after as a line diff, one sentence per line, and under it one global demonstration of the whole feature composed from its intents (a walkthrough for screens, a combined flow for rules, the whole state machine for lifecycles); the global demonstration is built once every intent of the feature has its demonstrations and built again when one changes, and until then the feature says it waits for them. Each changed line belongs to the intent that changed it, and selecting it opens that intent. Selecting an intent shows only that intent: the feature's sentence before and after, the prose words it came from, its demonstrations, and the actions Comment, Amend, Request changes (a thread on the intent that blocks approval until resolved), Approve and Next intent, which opens the following intent in the proposal's order, crossing to the next feature; Reject stays available. Playwright tests cover the side menu, dots and count, the feature view, a line that opens its intent and Next intent.
- After: The Changes tab has a side menu listing the features the proposal changes; selecting a feature opens its intents under it, each with a status dot: red when changes are requested or it is rejected, else green when approved, else amber when it waits for the current reviewer, else gray. Above the list the menu shows how many intents the current reviewer has acted on out of all, and a "Finish your review" button that opens the Conversation tab. Selecting a feature shows its name and its whole description before and after as a line diff, one sentence per line, and under it one global demonstration of the whole feature composed from its intents (a walkthrough for screens, a combined flow for rules, the whole state machine for lifecycles); the global demonstration is built once every intent of the feature has its demonstrations and built again when one changes, and until then the feature says it waits for them. Each changed line belongs to the intent that changed it, and selecting it opens that intent. Selecting an intent shows only that intent: the feature's sentence before and after, the prose words it came from, its demonstrations, and the actions Comment, Amend, Request changes (a thread on the intent that blocks approval until resolved), Approve and Next intent, which opens the following intent in the proposal's order, crossing to the next feature; Reject stays available. Com kinds, a demonstração global de uma feature espera até que toda intent dela tenha construídas todas as suas demonstrações obrigatórias. No menu lateral, uma intent sem todas as suas demonstrações obrigatórias tem uma marca vermelha. Playwright tests cover the side menu, dots and count, the feature view, a line that opens its intent and Next intent.
- **P-025.I-07** `approved` A demonstração global de uma feature só é pedida quando toda intent viva da feature tem construída cada uma das suas demonstrações obrigatórias (e ao menos uma construída, como hoje, para intents sem kinds).
- **P-025.I-11** `approved` No menu lateral da aba Mudanças, uma intent que não tem construídas todas as suas demonstrações obrigatórias leva uma marca vermelha ao lado do nome.
- Gains: P-025.PF-19, P-025.PF-20, P-025.PF-27, P-025.PF-28

## Proofs

- **P-025.PF-01** ✅ proved — An extracted intent with one or more known kinds is accepted, keeps exactly those kinds, and its proposal's approval hash changes with them. (P-025.I-01, ik_extract_kinds/ik_extract_kinds)

  ```
  proof P-025.PF-01 on ik_extract_kinds
  when
    -- "um ou mais kinds da lista fixa do Lastro"
    input.kinds is one of {"one", "several"}
  ensures
    -- "A extração dá a cada intent"
    output.accepted
    -- "dá a cada intent um ou mais kinds"
    and output.recorded
    -- "o hash da intent cobre os kinds"
    and output.hashed
  ```

- **P-025.PF-02** ✅ proved — Extraction refuses an intent whose kinds name one outside Lastro's fixed list. (P-025.I-01, ik_extract_kinds/ik_extract_kinds)

  ```
  proof P-025.PF-02 on ik_extract_kinds
  when
    -- "da lista fixa do Lastro"
    input.kinds = "unknown"
  ensures
    -- "A extração dá a cada intent um ou mais kinds da lista fixa do Lastro"
    not output.accepted
  ```

- **P-025.PF-03** ✅ proved — Extraction refuses an intent that comes with an empty list of kinds. (P-025.I-01, ik_extract_kinds/ik_extract_kinds)

  ```
  proof P-025.PF-03 on ik_extract_kinds
  when
    -- "um ou mais kinds"
    input.kinds = "empty"
  ensures
    -- "A extração dá a cada intent um ou mais kinds"
    not output.accepted
  ```

- **P-025.PF-04** ✅ proved — An intent written without kinds (earlier proposals, older answers) is accepted and has no kinds. (P-025.I-01, ik_extract_kinds/ik_extract_kinds)

  ```
  proof P-025.PF-04 on ik_extract_kinds
  when
    -- "as intents de propostas anteriores"
    input.kinds = "absent"
  ensures
    -- "as intents de propostas anteriores"
    output.accepted
    -- "ficam sem kinds"
    and output.none
  ```

- **P-025.PF-05** ✅ proved — The Playwright test that changes an intent's kinds through the Amend form, and sees them on the intent, exists. (P-025.I-01, ik_ui_tests/ik_ui_tests)

  ```
  proof P-025.PF-05 on ik_ui_tests
  when
    -- "a revisão os mostra"
    input.test = "amend-kinds"
  ensures
    -- "a revisão os mostra"
    output.present = true
  ```

- **P-025.PF-06** ✅ proved — Each of the nine intent kinds requires exactly the demonstration of the fixed table: ui a screenshot, flow a recording, data data, logic examples, lifecycle a statechart, integration a sequence, api an API contract, command and tests a terminal. (P-025.I-02, ik_kind_requires/ik_kind_requires)

  ```
  proof P-025.PF-06 on ik_kind_requires
  ensures
    -- "(ui Captura de tela, flow Gravação, data Dados, logic Exemplos, lifecycle Máquina de estados, integration Sequência, api Contrato de API, command e tests Terminal)"
    output.requires = (if input.kind = "ui" then "screenshot" else if input.kind = "flow" then "recording" else if input.kind = "data" then "data" else if input.kind = "logic" then "examples" else if input.kind = "lifecycle" then "statechart" else if input.kind = "integration" then "sequence" else if input.kind = "api" then "api" else if input.kind = "command" then "terminal" else "terminal")
  ```

- **P-025.PF-07** ✅ proved — An answer that gives an intent a kind outside the fixed list is refused, so a repository cannot add one. (P-025.I-02, ik_extract_kinds/ik_extract_kinds)

  ```
  proof P-025.PF-07 on ik_extract_kinds
  when
    -- "um repositório não acrescenta kinds"
    input.kinds = "unknown"
  ensures
    -- "a mesma lista fixa de nove kinds de intent"
    not output.accepted
  ```

- **P-025.PF-08** ✅ proved — An intent requires a demonstration type exactly when one of its kinds requires it. (P-025.I-03, ik_required/ik_required)

  ```
  proof P-025.PF-08 on ik_required
  ensures
    -- "a união dos tipos que os seus kinds exigem"
    (output.screenshot exactly when input.ui)
    -- "a união dos tipos que os seus kinds exigem"
    and (output.recording exactly when input.flow)
    -- "a união dos tipos que os seus kinds exigem"
    and (output.flowchart exactly when false)
    -- "a união dos tipos que os seus kinds exigem"
    and (output.sequence exactly when input.integration)
    -- "a união dos tipos que os seus kinds exigem"
    and (output.statechart exactly when input.lifecycle)
    -- "a união dos tipos que os seus kinds exigem"
    and (output.data exactly when input.data)
    -- "a união dos tipos que os seus kinds exigem"
    and (output.examples exactly when input.logic)
    -- "a união dos tipos que os seus kinds exigem"
    and (output.terminal exactly when input.command or input.tests)
    -- "a união dos tipos que os seus kinds exigem"
    and (output.api exactly when input.api)
  ```

- **P-025.PF-09** ✅ proved — The list of required demonstrations names each type once: its length is the number of required types. (P-025.I-03, ik_required/ik_required)

  ```
  proof P-025.PF-09 on ik_required
  ensures
    -- "sem repetição"
    output.count = (if output.screenshot then 1 else 0) + (if output.recording then 1 else 0) + (if output.flowchart then 1 else 0) + (if output.sequence then 1 else 0) + (if output.statechart then 1 else 0) + (if output.data then 1 else 0) + (if output.examples then 1 else 0) + (if output.terminal then 1 else 0) + (if output.api then 1 else 0)
  ```

- **P-025.PF-10** ✅ proved — An intent without kinds requires no demonstration. (P-025.I-03, ik_required/ik_required)

  ```
  proof P-025.PF-10 on ik_required
  when
    -- "uma intent sem kinds"
    not (input.ui or input.flow or input.data or input.logic or input.lifecycle or input.integration or input.api or input.command or input.tests)
  ensures
    -- "não tem nenhuma obrigatória"
    output.count = 0
  ```

- **P-025.PF-11** ✅ proved — The demonstrate request gives every intent its kinds and its required demonstrations. (P-025.I-04, ik_request/ik_request)

  ```
  proof P-025.PF-11 on ik_request
  ensures
    -- "com cada intent, os seus kinds"
    output.kinds
    -- "as suas demonstrações obrigatórias"
    and output.required
  ```

- **P-025.PF-12** ✅ proved — The request carries one guide for each required demonstration type of its intents. (P-025.I-04, ik_request/ik_request)

  ```
  proof P-025.PF-12 on ik_request
  ensures
    -- "para cada obrigatória, o conteúdo do guia <tipo>.md"
    output.guides = (if input.ui then 1 else 0) + (if input.logic then 1 else 0)
  ```

- **P-025.PF-13** ✅ proved — Each guide is <type>.md of the guides folder, docs/demonstrations/ by default or the one .lastro/config.json names, with that file's content. (P-025.I-04, ik_request/ik_request)

  ```
  proof P-025.PF-13 on ik_request
  when
    -- "para cada obrigatória"
    input.ui or input.logic
  ensures
    -- "da pasta de guias do repositório (docs/demonstrations/ por padrão, ou a pasta configurada em .lastro/config.json)"
    output.fromFolder
  ```

- **P-025.PF-14** ✅ proved — A required type whose guide file does not exist is in the request as missing, and only then. (P-025.I-05, ik_missing_guide/ik_missing_guide)

  ```
  proof P-025.PF-14 on ik_missing_guide
  ensures
    -- "que não existe na pasta de guias aparece no pedido como faltando"
    output.missing exactly when not input.present
  ```

- **P-025.PF-15** ✅ proved — With --setup and a missing guide, the request asks the agent to write the missing guides before building. (P-025.I-05, ik_missing_guide/ik_missing_guide)

  ```
  proof P-025.PF-15 on ik_missing_guide
  when
    -- "lastro demonstrate --setup"
    input.task = "setup"
    -- "Um guia de uma demonstração obrigatória que não existe"
    and not input.present
  ensures
    -- "pede ao agente que escreva os guias que faltam antes de construir"
    output.asksToWrite
  ```

- **P-025.PF-16** ✅ proved — When an intent requires a screenshot and the answer has none (or only a skipped one), Lastro refuses it and names the missing type for that intent. (P-025.I-06, ik_refuse/ik_refuse)

  ```
  proof P-025.PF-16 on ik_refuse
  when
    -- "algum tipo obrigatório"
    input.required = "screenshot"
    -- "fica sem uma demonstração"
    and input.answer is one of {"skipped", "absent"}
  ensures
    -- "O Lastro recusa a resposta do agente"
    not output.accepted
    -- "lista cada tipo que falta por intent"
    and output.namesMissing
  ```

- **P-025.PF-17** ✅ proved — A required screenshot that was built, or that failed with at least one failing step, satisfies the requirement. (P-025.I-06, ik_refuse/ik_refuse)

  ```
  proof P-025.PF-17 on ik_refuse
  when
    -- "algum tipo obrigatório"
    input.required = "screenshot"
    -- "construída, ou que não pôde ser construída com ao menos um passo que falhou"
    and input.answer is one of {"built", "failed-with-step"}
  ensures
    -- "construída, ou que não pôde ser construída"
    output.accepted
  ```

- **P-025.PF-18** ✅ proved — An intent with nothing required may answer with demonstrations of any type, as before. (P-025.I-06, ik_refuse/ik_refuse)

  ```
  proof P-025.PF-18 on ik_refuse
  when
    -- "demonstrações de tipos não obrigatórios"
    input.required = "none"
    -- "demonstrações de tipos não obrigatórios"
    and input.answer != "failed-without-step"
  ensures
    -- "continuam aceitas"
    output.accepted
  ```

- **P-025.PF-19** ✅ proved — A feature's global demonstration is not asked for while one of its intents lacks a built demonstration its kinds require, or has none built. (P-025.I-07, ik_global/ik_global)

  ```
  proof P-025.PF-19 on ik_global
  when
    -- "toda intent viva da feature tem construída cada uma das suas demonstrações obrigatórias"
    not ((input.shot1 or input.other1) and (not input.ui1 or input.shot1) and (input.n < 2 or ((input.shot2 or input.other2) and (not input.ui2 or input.shot2))))
  ensures
    -- "A demonstração global de uma feature só é pedida quando"
    output.target = false
  ```

- **P-025.PF-20** ✅ proved — Once every intent of the feature has its required demonstrations built (and at least one built), the missing global demonstration is asked for. (P-025.I-07, ik_global/ik_global)

  ```
  proof P-025.PF-20 on ik_global
  when
    -- "toda intent viva da feature tem construída cada uma das suas demonstrações obrigatórias"
    (input.shot1 or input.other1) and (not input.ui1 or input.shot1) and (input.n < 2 or ((input.shot2 or input.other2) and (not input.ui2 or input.shot2)))
    -- "e ao menos uma construída, como hoje, para intents sem kinds"
    and not input.hasGlobal
  ensures
    -- "A demonstração global de uma feature só é pedida"
    output.target
  ```

- **P-025.PF-21** ✅ proved — The Playwright test that finds an intent's kinds as chips under its name, in English and Portuguese, exists. (P-025.I-08, ik_ui_tests/ik_ui_tests)

  ```
  proof P-025.PF-21 on ik_ui_tests
  when
    -- "mostra os seus kinds como etiquetas logo abaixo do nome, no idioma do app"
    input.test = "kind-chips"
  ensures
    -- "A visão da intent mostra os seus kinds"
    output.present = true
  ```

- **P-025.PF-22** ✅ proved — The Playwright test that finds no kind chips on an intent without kinds exists. (P-025.I-08, ik_ui_tests/ik_ui_tests)

  ```
  proof P-025.PF-22 on ik_ui_tests
  when
    -- "uma intent sem kinds"
    input.test = "no-chips-without-kinds"
  ensures
    -- "não mostra nenhuma"
    output.present = true
  ```

- **P-025.PF-23** ✅ proved — The app adds a tab marked as not generated for each required type with no demonstration of that type at all, and no other. (P-025.I-09, ik_review_marks/ik_review_marks)

  ```
  proof P-025.PF-23 on ik_review_marks
  ensures
    -- "Os demonstrations obrigatórios que não tiverem preenchidos podem ter um ícone ao lado do nome da aba"
    output.tabs = (if input.ui and input.shot = "none" then 1 else 0) + (if input.logic and input.examples = "none" then 1 else 0)
  ```

- **P-025.PF-24** ✅ proved — No required-demonstrations panel is drawn above the demonstration tabs; the tabs alone show what is missing. (P-025.I-09, ik_ui_tests/ik_ui_tests)

  ```
  proof P-025.PF-24 on ik_ui_tests
  when
    -- "não há necessidade de criar um quadro de obrigatoriedade"
    input.test = "no-required-panel"
  ensures
    -- "Apenas as abas são suficientes"
    output.present = true
  ```

- **P-025.PF-25** ✅ proved — The Playwright test that opens a missing tab and finds its explanation and the lastro demonstrate --setup command that asks the agent exists. (P-025.I-09, ik_ui_tests/ik_ui_tests)

  ```
  proof P-025.PF-25 on ik_ui_tests
  when
    -- "Ao clicar na aba"
    input.test = "missing-tab-command"
  ensures
    -- "um botão para requisitar ao agente a geração da demonstration (com --setup)"
    output.present = true
  ```

- **P-025.PF-26** ✅ proved — The Playwright test that finds a tab with a red X for a required type with no demonstration, whose panel says it is missing and names the guide, exists. (P-025.I-10, ik_ui_tests/ik_ui_tests)

  ```
  proof P-025.PF-26 on ik_ui_tests
  when
    -- "Cada demonstração obrigatória sem nenhuma demonstração do seu tipo"
    input.test = "missing-required-tab"
  ensures
    -- "aparece como uma aba com um X vermelho, cujo painel diz que ela falta e nomeia o guia do repositório"
    output.present = true
  ```

- **P-025.PF-27** ✅ proved — An intent gets the red mark in the side menu exactly when one of its required types has no built demonstration. (P-025.I-11, ik_review_marks/ik_review_marks)

  ```
  proof P-025.PF-27 on ik_review_marks
  ensures
    -- "uma intent que não tem construídas todas as suas demonstrações obrigatórias leva uma marca vermelha"
    output.mark exactly when (input.ui and input.shot != "built") or (input.logic and input.examples != "built")
  ```

- **P-025.PF-28** ✅ proved — The Playwright test that finds the red mark beside an intent missing a required demonstration in the Changes menu exists. (P-025.I-11, ik_ui_tests/ik_ui_tests)

  ```
  proof P-025.PF-28 on ik_ui_tests
  when
    -- "No menu lateral da aba Mudanças"
    input.test = "menu-mark"
  ensures
    -- "leva uma marca vermelha ao lado do nome"
    output.present = true
  ```

- **P-025.PF-29** ✅ proved — docs/demonstrations/ has one guide per demonstration type, and its README has the intent-kinds table with what each requires. (P-025.I-12, ik_facts/ik_facts)

  ```
  proof P-025.PF-29 on ik_facts
  when
    -- "Este repositório mantém docs/demonstrations/ como a sua pasta de guias"
    input.fact is one of {"readme-kinds-table", "guide-per-demonstration-kind"}
  ensures
    -- "com um arquivo por tipo de demonstração, e o README dela traz a tabela dos kinds de intent"
    output.holds = true
  ```

- **P-025.PF-30** ✅ proved — apps/docs explains intent kinds, required demonstrations and the guides folder, and its examples run through the real SDK. (P-025.I-13, ik_facts/ik_facts)

  ```
  proof P-025.PF-30 on ik_facts
  when
    -- "A documentação para desenvolvedores em apps/docs explica os kinds de intent, as demonstrações obrigatórias e a pasta de guias"
    input.fact is one of {"docs-kinds", "docs-example-runs"}
  ensures
    -- "com exemplos que rodam pelo SDK real"
    output.holds = true
  ```

- **P-025.PF-31** ✅ proved — The TypeScript, Go and .NET SDKs define the same kinds and table, and the Go and .NET prompts are generated from TypeScript's. (P-025.I-14, ik_facts/ik_facts)

  ```
  proof P-025.PF-31 on ik_facts
  when
    -- "Os SDKs TypeScript, Go e .NET têm a mesma lista de kinds, o mesmo prompt e o mesmo esquema"
    input.fact is one of {"ts-kinds", "dotnet-kinds", "go-kinds", "dotnet-prompts-generated", "go-prompts-generated"}
  ensures
    -- "(os prompts de Go e .NET gerados do TypeScript)"
    output.holds = true
  ```

- **P-025.PF-32** ✅ proved — Each SDK has a test of kinds in extraction, required demonstrations, the refusal of an incomplete answer and missing guides. (P-025.I-14, ik_facts/ik_facts)

  ```
  proof P-025.PF-32 on ik_facts
  when
    -- "os seus testes conferem os kinds na extração, as obrigatórias, a recusa de uma resposta incompleta e os guias que faltam"
    input.fact is one of {"ts-tests", "dotnet-tests", "go-tests"}
  ensures
    -- "os seus testes conferem os kinds na extração"
    output.holds = true
  ```

- **P-025.PF-33** ✅ proved — The fixture-workspace Playwright tests for kind chips, the missing tab with its text and command, and the side-menu mark exist. (P-025.I-15, ik_ui_tests/ik_ui_tests)

  ```
  proof P-025.PF-33 on ik_ui_tests
  when
    -- "cobrem as etiquetas de kind, a aba de uma obrigatória que falta com o seu texto e o botão que pede ao agente que a gere, e a marca no menu lateral"
    input.test is one of {"kind-chips", "missing-required-tab", "missing-tab-command", "menu-mark"}
  ensures
    -- "Os testes Playwright do app de revisão"
    output.present = true
  ```


## Regression

330 use-case proof(s) ran; 0 failed. Engines agree: yes.

- Unproved use cases (no proofs yet): UC-033, UC-038

## Formal coverage

15 intent(s) proved formally, 0 evidenced, 0 beyond proof.

## Feature map

No other feature depends on the ones this proposal changes.

- UC-001 Extract intents from prose: no surface
- UC-103 Review the features a proposal changes: route `#/proposals/<id>/features`; depends on UC-005, UC-047, UC-102, UC-104
- UC-104 Demonstrate what each intent changes: screen `#/proposals/<id>/features/<feature>/<intent>`; depends on UC-046

## Snapshots

- after examples `docs/P-025/UC-001/I-01/after/examples-extraction_rules.json` sha256:f6ba77427af9eec0ad080cefdaa269fff34f43c5cee2bba714ebe9a235307a58
- after examples `docs/P-025/UC-001/I-01/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-001/I-01/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-001/I-01/after/examples-pr_intent_sentence.json` sha256:fded5c1db4573c5c38917e653c7caafb6be3e7e55821d7d3bc499c17240851a7
- after examples `docs/P-025/UC-001/I-01/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-001/I-01/after/examples-reextraction_request.json` sha256:828d2db177441b4c93f680fd7df7a7ebaccde179fa3203c72941aec00a7acf51
- after contract `docs/P-025/UC-001/I-01/after/model-extraction_rules.json` sha256:1c951ef34d72dd1b3d0d35ba95521a6d021c5970b182ac068d1ca4887bbceee1
- after contract `docs/P-025/UC-001/I-01/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-001/I-01/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-001/I-01/after/model-pr_intent_sentence.json` sha256:c3a3d8f0dd34cae93ea0539f1d6237604a20b119813c131396d0b65dc95c84d5
- after contract `docs/P-025/UC-001/I-01/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-001/I-01/after/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- before examples `docs/P-025/UC-001/I-01/before/examples-extraction_rules.json` sha256:6d137aba6c40a25a4d50bb5565f0062dea9ec5983eb96fbdd74b7426bb93cd26
- before examples `docs/P-025/UC-001/I-01/before/examples-pr_intent_sentence.json` sha256:b0542b5b4f6256626220048e6845ff2c46890a745e866b8c435e9000c7207e30
- before examples `docs/P-025/UC-001/I-01/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-001/I-01/before/examples-reextraction_request.json` sha256:f5ac9534fbbf27a1b842c170c5c88f5f408d5132c9010eaf4da1b967c2e0708b
- before contract `docs/P-025/UC-001/I-01/before/model-extraction_rules.json` sha256:1c951ef34d72dd1b3d0d35ba95521a6d021c5970b182ac068d1ca4887bbceee1
- before contract `docs/P-025/UC-001/I-01/before/model-pr_intent_sentence.json` sha256:c3a3d8f0dd34cae93ea0539f1d6237604a20b119813c131396d0b65dc95c84d5
- before contract `docs/P-025/UC-001/I-01/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-001/I-01/before/model-reextraction_request.json` sha256:3078f87ca9e5ecac02e1487eb277abeaf6ec6fe736865c10e238fd63339e1507
- after examples `docs/P-025/UC-103/I-07/after/examples-ik_global.json` sha256:5d72f77e67d33928bc6db98d54d979fccd6289f101ca6bdf324b740b16218753
- after examples `docs/P-025/UC-103/I-07/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-103/I-07/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-103/I-07/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-025/UC-103/I-07/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-025/UC-103/I-07/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-025/UC-103/I-07/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-025/UC-103/I-07/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-025/UC-103/I-07/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-025/UC-103/I-07/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-103/I-07/after/model-ik_global.json` sha256:7b76142ca5683f971d54764261365043eba75bbff1887ab927a019cfaba23ed0
- after contract `docs/P-025/UC-103/I-07/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-103/I-07/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-103/I-07/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-025/UC-103/I-07/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-025/UC-103/I-07/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-025/UC-103/I-07/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-025/UC-103/I-07/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-025/UC-103/I-07/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-025/UC-103/I-07/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-103/I-07/before/examples-pr_global_stale.json` sha256:67023629214fc8548b2b1064a3883f2ab12f8f12f058d0a80308434273f3c998
- before examples `docs/P-025/UC-103/I-07/before/examples-pr_global_target.json` sha256:ff380b5401b627a7f90b6798934bcf70fb774b8a252b8a50ba6d971a7d069d5f
- before examples `docs/P-025/UC-103/I-07/before/examples-pr_intent_tone.json` sha256:afff60391aca519826f8f7ea468a913bd11d87a6d17baf828bcc9bad5ed208c3
- before examples `docs/P-025/UC-103/I-07/before/examples-pr_line_owner.json` sha256:7cb17d8b42084b20f25b7e9e877f523144a6d503ab7ddffc617245e830e75ee7
- before examples `docs/P-025/UC-103/I-07/before/examples-pr_request_changes.json` sha256:d8fcd0f4fa382cc693eec14ffd2f4b76754ba0b1fd281276d4d26a3022af59b9
- before examples `docs/P-025/UC-103/I-07/before/examples-pr_reviewed.json` sha256:67e7d6fc0297263413f4622081bde264f0b237ad93b2a11c76bb8a245b33bfbe
- before examples `docs/P-025/UC-103/I-07/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-103/I-07/before/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- before contract `docs/P-025/UC-103/I-07/before/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- before contract `docs/P-025/UC-103/I-07/before/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- before contract `docs/P-025/UC-103/I-07/before/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- before contract `docs/P-025/UC-103/I-07/before/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- before contract `docs/P-025/UC-103/I-07/before/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- before contract `docs/P-025/UC-103/I-07/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-103/I-11/after/examples-ik_global.json` sha256:5d72f77e67d33928bc6db98d54d979fccd6289f101ca6bdf324b740b16218753
- after examples `docs/P-025/UC-103/I-11/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-103/I-11/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-103/I-11/after/examples-pr_global_stale.json` sha256:7343f471a2e47acc8709e991e91aa69aa0385f1becc536432e7a63f21e1787e9
- after examples `docs/P-025/UC-103/I-11/after/examples-pr_global_target.json` sha256:374cdb9c9c98560eae5072e37e409705f9fd0bfae1a20a9a138fece0f35424e9
- after examples `docs/P-025/UC-103/I-11/after/examples-pr_intent_tone.json` sha256:d1c6f869be878e6921666331a6caf2f6f257660f68cfd18d34da58f4ba720ac8
- after examples `docs/P-025/UC-103/I-11/after/examples-pr_line_owner.json` sha256:46578b031ad2bfcab01d2b39d0769ee7eb8ba07aa59a6ff49c0457ffcc72d191
- after examples `docs/P-025/UC-103/I-11/after/examples-pr_request_changes.json` sha256:83870681e1b403d3bb581c0ccd74b89854147a12b405d1bba2b6e9eba2e0b54d
- after examples `docs/P-025/UC-103/I-11/after/examples-pr_reviewed.json` sha256:7e739e357ccad23d3b081eef137db72123bb7dd2634e2717eca0d6f170610636
- after examples `docs/P-025/UC-103/I-11/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-103/I-11/after/model-ik_global.json` sha256:7b76142ca5683f971d54764261365043eba75bbff1887ab927a019cfaba23ed0
- after contract `docs/P-025/UC-103/I-11/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-103/I-11/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-103/I-11/after/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- after contract `docs/P-025/UC-103/I-11/after/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- after contract `docs/P-025/UC-103/I-11/after/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- after contract `docs/P-025/UC-103/I-11/after/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- after contract `docs/P-025/UC-103/I-11/after/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- after contract `docs/P-025/UC-103/I-11/after/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- after contract `docs/P-025/UC-103/I-11/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-103/I-11/before/examples-pr_global_stale.json` sha256:67023629214fc8548b2b1064a3883f2ab12f8f12f058d0a80308434273f3c998
- before examples `docs/P-025/UC-103/I-11/before/examples-pr_global_target.json` sha256:ff380b5401b627a7f90b6798934bcf70fb774b8a252b8a50ba6d971a7d069d5f
- before examples `docs/P-025/UC-103/I-11/before/examples-pr_intent_tone.json` sha256:afff60391aca519826f8f7ea468a913bd11d87a6d17baf828bcc9bad5ed208c3
- before examples `docs/P-025/UC-103/I-11/before/examples-pr_line_owner.json` sha256:7cb17d8b42084b20f25b7e9e877f523144a6d503ab7ddffc617245e830e75ee7
- before examples `docs/P-025/UC-103/I-11/before/examples-pr_request_changes.json` sha256:d8fcd0f4fa382cc693eec14ffd2f4b76754ba0b1fd281276d4d26a3022af59b9
- before examples `docs/P-025/UC-103/I-11/before/examples-pr_reviewed.json` sha256:67e7d6fc0297263413f4622081bde264f0b237ad93b2a11c76bb8a245b33bfbe
- before examples `docs/P-025/UC-103/I-11/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-103/I-11/before/model-pr_global_stale.json` sha256:c158c5e6715932d1c45e489bb12d963e640cfabc70cdabe7ec3179d5544d6f61
- before contract `docs/P-025/UC-103/I-11/before/model-pr_global_target.json` sha256:65a3ae3fcf3c18d2f170f7d5cf949ae37cff8ca841f22b0156434322b3f1de93
- before contract `docs/P-025/UC-103/I-11/before/model-pr_intent_tone.json` sha256:f56d1b6f64cec08e9707fa01ef020fcff5a1f966d081b1c7a872bae0a889fb5f
- before contract `docs/P-025/UC-103/I-11/before/model-pr_line_owner.json` sha256:d40121f722477b80e038c9006c2c1513a63aaeb226c50231a56ffc265049f052
- before contract `docs/P-025/UC-103/I-11/before/model-pr_request_changes.json` sha256:f03adaf921483ca8ef08ad93f9e9eedde4ae2848ff73a502db1e3f8239c7ee7f
- before contract `docs/P-025/UC-103/I-11/before/model-pr_reviewed.json` sha256:754a3d3235f2be10dfa6ff4e51e52d664d32e464bbd374faa0f72bcc11fc5774
- before contract `docs/P-025/UC-103/I-11/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-02/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-02/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-02/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-02/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-02/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-02/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-02/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-02/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-02/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-02/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-02/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-02/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-02/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-02/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-02/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-02/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-02/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-02/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-02/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-02/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-02/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-02/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-02/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-02/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-02/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-02/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-03/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-03/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-03/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-03/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-03/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-03/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-03/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-03/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-03/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-03/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-03/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-03/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-03/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-03/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-03/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-03/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-03/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-03/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-03/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-03/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-03/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-03/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-03/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-03/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-03/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-03/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-04/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-04/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-04/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-04/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-04/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-04/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-04/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-04/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-04/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-04/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-04/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-04/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-04/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-04/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-04/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-04/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-04/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-04/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-04/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-04/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-04/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-04/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-04/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-04/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-04/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-04/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-05/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-05/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-05/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-05/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-05/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-05/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-05/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-05/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-05/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-05/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-05/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-05/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-05/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-05/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-05/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-05/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-05/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-05/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-05/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-05/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-05/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-05/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-05/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-05/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-05/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-05/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-06/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-06/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-06/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-06/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-06/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-06/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-06/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-06/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-06/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-06/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-06/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-06/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-06/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-06/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-06/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-06/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-06/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-06/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-06/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-06/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-06/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-06/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-06/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-06/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-06/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-06/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-08/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-08/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-08/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-08/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-08/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-08/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-08/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-08/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-08/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-08/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-08/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-08/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-08/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-08/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-08/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-08/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-08/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-08/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-08/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-08/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-08/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-08/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-08/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-08/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-08/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-08/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-09/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-09/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-09/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-09/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-09/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-09/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-09/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-09/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-09/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-09/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-09/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-09/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-09/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-09/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-09/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-09/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-09/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-09/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-09/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-09/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-09/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-09/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-09/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-09/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-09/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-09/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-10/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-10/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-10/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-10/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-10/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-10/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-10/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-10/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-10/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-10/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-10/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-10/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-10/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-10/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-10/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-10/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-10/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-10/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-10/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-10/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-10/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-10/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-10/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-10/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-10/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-10/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-12/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-12/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-12/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-12/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-12/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-12/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-12/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-12/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-12/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-12/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-12/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-12/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-12/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-12/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-12/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-12/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-12/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-12/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-12/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-12/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-12/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-12/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-12/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-12/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-12/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-12/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-13/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-13/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-13/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-13/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-13/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-13/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-13/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-13/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-13/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-13/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-13/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-13/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-13/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-13/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-13/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-13/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-13/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-13/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-13/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-13/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-13/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-13/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-13/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-13/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-13/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-13/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-14/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-14/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-14/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-14/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-14/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-14/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-14/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-14/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-14/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-14/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-14/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-14/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-14/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-14/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-14/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-14/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-14/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-14/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-14/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-14/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-14/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-14/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-14/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-14/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-14/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-14/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_extract_kinds.json` sha256:162d673bb311040b73c33b07212071831f9b0cfca4c187ecdcbee544f8de9a72
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_facts.json` sha256:81589c89542077af385ded2c375c3e65eb73a01788a1ea965d868cc819b4d7bd
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_kind_requires.json` sha256:e1c5ec102168111caf0abf73c1339015782d58afdd22e71b876504907acf0c35
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_missing_guide.json` sha256:9537d3daa9f992c42274515163a2cbdb64a3c8c39b28024849125efb3d1f3b1d
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_refuse.json` sha256:5ac8ac46cf67a7bf7ca6eddea122b84538dceda9fe117d5516a9713d2c13ecdc
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_request.json` sha256:6dbd77eba4efab516711b8436a65fbb1a16bb4d38ccc5f29015c7c0a9c86ab4c
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_required.json` sha256:016c894a284b7fe409fbdd4ee07c9c20f9e8d59ed54feef6531882da825f7c01
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_review_marks.json` sha256:bee311ed033c6b9088800bdea2c61906b9dfd2d9326225abafcb9a3444a5472d
- after examples `docs/P-025/UC-104/I-15/after/examples-ik_ui_tests.json` sha256:06557fe813be3f1b8e987061afd838ebacbb2620bfbf751884b5273dccb7f4da
- after examples `docs/P-025/UC-104/I-15/after/examples-pr_demo_file.json` sha256:6492dcb7d12c6de049015c9044240220675c69f85eaf926239d7d8e0f255282e
- after examples `docs/P-025/UC-104/I-15/after/examples-pr_demo_store.json` sha256:684a2ec60550f053395ee1a9db6e80f0a14f2df6a5654f42c59f3b80901c29dd
- after examples `docs/P-025/UC-104/I-15/after/examples-pr_sdk_facts.json` sha256:a86df309126caaeeff884db3cd7d3d340bd3f130d63b7793cbea372b34e427ec
- after examples `docs/P-025/UC-104/I-15/after/examples-pr_ui_tests.json` sha256:9e88570a5375dab9c712092e20550cd9735f3193469ee5b3c6a214a9bd0a6238
- after contract `docs/P-025/UC-104/I-15/after/model-ik_extract_kinds.json` sha256:72252ae690d472e366697c4096cfb8734fcd76b8ff7e3a472125cad6177cc34d
- after contract `docs/P-025/UC-104/I-15/after/model-ik_facts.json` sha256:e0406ceab3b360b3339832885a3bfceeffd68fbad24a8bcaa08fa8b4f08f2c58
- after contract `docs/P-025/UC-104/I-15/after/model-ik_kind_requires.json` sha256:d303dd2ceb430a8f2a5459438258b0a0a671998dd0f0b6afdb9d84342599d722
- after contract `docs/P-025/UC-104/I-15/after/model-ik_missing_guide.json` sha256:a47f5afcceb31f4abcc3e823696ed6ce9bf8c3be1bd325990e68041893d7ec9d
- after contract `docs/P-025/UC-104/I-15/after/model-ik_refuse.json` sha256:1f38558b7420bb55a2ef47791fd17623447d5cb03e37519bd4b6a65bcd0db628
- after contract `docs/P-025/UC-104/I-15/after/model-ik_request.json` sha256:431d0ede6fa6cc7c2fe36415803a3ec3aa6c96e36052ed68fea29b1aa8a24098
- after contract `docs/P-025/UC-104/I-15/after/model-ik_required.json` sha256:59692f4b2ed7a4234f110242741a8080d1f0795a9077611aff3b8d678485d5b6
- after contract `docs/P-025/UC-104/I-15/after/model-ik_review_marks.json` sha256:337a64345ce6885d768830842dbec73d81e9e6f5d1a1d41bb3e93b1126c4be8b
- after contract `docs/P-025/UC-104/I-15/after/model-ik_ui_tests.json` sha256:7753e59d1212f90f747e857dfe7b137742ae8e8f03e58f92bc953622138c0788
- after contract `docs/P-025/UC-104/I-15/after/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- after contract `docs/P-025/UC-104/I-15/after/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- after contract `docs/P-025/UC-104/I-15/after/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- after contract `docs/P-025/UC-104/I-15/after/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- before examples `docs/P-025/UC-104/I-15/before/examples-pr_demo_file.json` sha256:70b23775225e6a1a175164eb8cd46394f029b739aa70696671d8bbb127079de6
- before examples `docs/P-025/UC-104/I-15/before/examples-pr_demo_store.json` sha256:f68c1b1177c2cc7018117c04f8d8dc9eeb207d206a9133beb122d700409ff785
- before examples `docs/P-025/UC-104/I-15/before/examples-pr_sdk_facts.json` sha256:a2230b01b36bf628bf25300e2fe71e3cd0b757b6f45c1c946ce68ef14d27606f
- before examples `docs/P-025/UC-104/I-15/before/examples-pr_ui_tests.json` sha256:3bb97c702a102f89f0ce3fcc3827f4512d55241071ccd00d5c22606fe129b670
- before contract `docs/P-025/UC-104/I-15/before/model-pr_demo_file.json` sha256:5b59ed41c5ee5dad090d07fc6c2fadafaf1103454225cd44da3833ebac85dc79
- before contract `docs/P-025/UC-104/I-15/before/model-pr_demo_store.json` sha256:4b4e43328e09180df18dac7b32131208ac602803399f94ae2b945eb287544834
- before contract `docs/P-025/UC-104/I-15/before/model-pr_sdk_facts.json` sha256:f8265691289ab4728f2b0340ce043c65b95150965c9c685e35361e55c03ff3d7
- before contract `docs/P-025/UC-104/I-15/before/model-pr_ui_tests.json` sha256:baa8f6982585d4e8468e996d7b2988d0d58d619aa776f865014f949c4bd09cd6
- P-025.I-01 UC-001 examples examples-extraction_rules.json: 0 row(s) changed
- P-025.I-01 UC-001 examples examples-pr_intent_sentence.json: 0 row(s) changed
- P-025.I-01 UC-001 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-01 UC-001 examples examples-reextraction_request.json: 0 row(s) changed
- P-025.I-01 UC-001 contract model-extraction_rules.json: 0 field change(s)
- P-025.I-01 UC-001 contract model-pr_intent_sentence.json: 0 field change(s)
- P-025.I-01 UC-001 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-01 UC-001 contract model-reextraction_request.json: 0 field change(s)
- P-025.I-07 UC-103 examples examples-pr_global_stale.json: 0 row(s) changed
- P-025.I-07 UC-103 examples examples-pr_global_target.json: 0 row(s) changed
- P-025.I-07 UC-103 examples examples-pr_intent_tone.json: 0 row(s) changed
- P-025.I-07 UC-103 examples examples-pr_line_owner.json: 0 row(s) changed
- P-025.I-07 UC-103 examples examples-pr_request_changes.json: 0 row(s) changed
- P-025.I-07 UC-103 examples examples-pr_reviewed.json: 0 row(s) changed
- P-025.I-07 UC-103 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-07 UC-103 contract model-pr_global_stale.json: 0 field change(s)
- P-025.I-07 UC-103 contract model-pr_global_target.json: 0 field change(s)
- P-025.I-07 UC-103 contract model-pr_intent_tone.json: 0 field change(s)
- P-025.I-07 UC-103 contract model-pr_line_owner.json: 0 field change(s)
- P-025.I-07 UC-103 contract model-pr_request_changes.json: 0 field change(s)
- P-025.I-07 UC-103 contract model-pr_reviewed.json: 0 field change(s)
- P-025.I-07 UC-103 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-11 UC-103 examples examples-pr_global_stale.json: 0 row(s) changed
- P-025.I-11 UC-103 examples examples-pr_global_target.json: 0 row(s) changed
- P-025.I-11 UC-103 examples examples-pr_intent_tone.json: 0 row(s) changed
- P-025.I-11 UC-103 examples examples-pr_line_owner.json: 0 row(s) changed
- P-025.I-11 UC-103 examples examples-pr_request_changes.json: 0 row(s) changed
- P-025.I-11 UC-103 examples examples-pr_reviewed.json: 0 row(s) changed
- P-025.I-11 UC-103 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-11 UC-103 contract model-pr_global_stale.json: 0 field change(s)
- P-025.I-11 UC-103 contract model-pr_global_target.json: 0 field change(s)
- P-025.I-11 UC-103 contract model-pr_intent_tone.json: 0 field change(s)
- P-025.I-11 UC-103 contract model-pr_line_owner.json: 0 field change(s)
- P-025.I-11 UC-103 contract model-pr_request_changes.json: 0 field change(s)
- P-025.I-11 UC-103 contract model-pr_reviewed.json: 0 field change(s)
- P-025.I-11 UC-103 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-02 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-02 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-02 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-02 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-02 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-02 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-02 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-02 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-03 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-03 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-03 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-03 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-03 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-03 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-03 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-03 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-04 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-04 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-04 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-04 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-04 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-04 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-04 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-04 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-05 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-05 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-05 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-05 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-05 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-05 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-05 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-05 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-06 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-06 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-06 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-06 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-06 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-06 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-06 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-06 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-08 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-08 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-08 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-08 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-08 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-08 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-08 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-08 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-09 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-09 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-09 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-09 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-09 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-09 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-09 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-09 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-10 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-10 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-10 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-10 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-10 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-10 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-10 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-10 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-12 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-12 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-12 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-12 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-12 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-12 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-12 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-12 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-13 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-13 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-13 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-13 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-13 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-13 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-13 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-13 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-14 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-14 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-14 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-14 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-14 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-14 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-14 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-14 UC-104 contract model-pr_ui_tests.json: 0 field change(s)
- P-025.I-15 UC-104 examples examples-pr_demo_file.json: 0 row(s) changed
- P-025.I-15 UC-104 examples examples-pr_demo_store.json: 0 row(s) changed
- P-025.I-15 UC-104 examples examples-pr_sdk_facts.json: 0 row(s) changed
- P-025.I-15 UC-104 examples examples-pr_ui_tests.json: 0 row(s) changed
- P-025.I-15 UC-104 contract model-pr_demo_file.json: 0 field change(s)
- P-025.I-15 UC-104 contract model-pr_demo_store.json: 0 field change(s)
- P-025.I-15 UC-104 contract model-pr_sdk_facts.json: 0 field change(s)
- P-025.I-15 UC-104 contract model-pr_ui_tests.json: 0 field change(s)

## Decisions

- **D1** Como quem revisa corrige um kind errado numa intent? → Amend também edita os kinds (Iury)

## Not promised

- Kinds próprios de um repositório, ou kinds diferentes por plataforma (web, iOS, Android).
- Descobrir os kinds pelo diff do código.
- Aprovar, provar ou aplicar uma proposta não esperam as demonstrações obrigatórias.
- Dar kinds às intents de propostas que já existem.
- Conferir o conteúdo de uma demonstração: o Lastro confere só que o tipo obrigatório existe.

