# Kinds de intent decidem as demonstrações obrigatórias

Hoje o agente que constrói as demonstrações escolhe sozinho de que tipo elas são, e o Lastro só confere a forma da
resposta. A regra "toda mudança de layout tem uma captura de tela" é só uma frase no prompt: nada a confere, e na P-024
ninguém conseguiu demonstrá-la. Cada intent passa a ter kinds, e os kinds dizem quais demonstrações são obrigatórias.
Os kinds são fixos e o Lastro os define; como cada demonstração é construída é particular de cada repositório, que
documenta isso nos seus próprios arquivos. O próprio Lastro adota o framework como qualquer repositório.

## Os kinds

O Lastro define uma lista fixa de kinds de intent, igual em todos os SDKs, e cada kind exige um tipo de demonstração:

- UI (`ui`), para uma intent que muda como uma tela aparece: exige uma Captura de tela.
- Fluxo (`flow`), para uma intent que muda como a pessoa passa de um passo ou de uma tela para outra: exige uma Gravação.
- Estrutura de dados (`data`), para uma intent que muda a forma de um arquivo, esquema ou payload: exige Dados.
- Lógica (`logic`), para uma intent que muda uma regra ou a saída para certas entradas: exige Exemplos.
- Ciclo de vida (`lifecycle`), para uma intent que muda os estados pelos quais algo passa: exige uma Máquina de estados.
- Integração (`integration`), para uma intent que adiciona uma dependência ou muda uma troca com outra parte ou
  sistema: exige uma Sequência.
- API (`api`), para uma intent que muda um request ou uma resposta: exige um Contrato de API.
- Comando (`command`), para uma intent que muda o que um comando imprime: exige um Terminal.
- Testes (`tests`), para uma intent que adiciona ou muda testes: exige um Terminal com a lista dos testes.

Um repositório não cria kinds nem muda o que cada um exige.

## Extração

Cada intent extraída traz um ou mais kinds da lista, escolhidos pela extração conforme o que a intent muda, e o hash da
intent cobre os kinds. A revisão mostra os kinds com a intent, e quem revisa corrige um kind errado como corrige o resto
da intent. As intents de propostas anteriores não têm kinds: nada é obrigatório para elas.

## Demonstrações obrigatórias

As demonstrações obrigatórias de uma intent são a união do que os seus kinds exigem. O `lastro demonstrate` envia ao
agente, com cada intent, os seus kinds e as demonstrações obrigatórias, e para cada demonstração obrigatória o guia do
repositório que diz como construí-la: o arquivo `<kind>.md` da pasta de guias, `docs/demonstrations/` por padrão,
configurável em `.lastro/config.json`. Um guia que falta é listado como faltando, e `lastro demonstrate --setup` pede ao
agente que escreva os guias que faltam antes de construir. O Lastro recusa uma resposta em que uma intent fica sem uma
demonstração de cada tipo obrigatório, construída ou que não pôde ser construída com os passos que mostram por quê, e
diz quais faltam. Demonstrações de outros tipos continuam permitidas. A demonstração global de uma feature espera até
que toda intent dela tenha construídas todas as suas demonstrações obrigatórias.

## O app de revisão

Debaixo do nome da intent, os seus kinds aparecem como etiquetas. As abas de demonstração bastam, sem um quadro de
obrigatórias: ao clicar na aba de uma demonstração obrigatória que não foi gerada, a pessoa vê um texto explicando que a
demonstração não foi gerada e um botão que pede ao agente que a gere (com `--setup`). Uma demonstração obrigatória que
não foi construída vira uma aba marcada com um X vermelho, que diz que ela falta e qual guia do repositório explica
como construí-la. No menu lateral, uma intent sem todas as suas demonstrações obrigatórias tem uma marca vermelha.

## O próprio Lastro

O Lastro adota os seus próprios kinds: `docs/demonstrations/` é a pasta de guias deste repositório, um arquivo por tipo
de demonstração, e o README dela ganha a tabela dos kinds de intent com o que cada um exige. A documentação para
desenvolvedores (`apps/docs`) explica os kinds, as demonstrações obrigatórias e a pasta de guias.

## Testes

Os SDKs TypeScript, Go e .NET têm a mesma lista de kinds, o mesmo prompt e o mesmo esquema, e os seus testes conferem
os kinds na extração, as demonstrações obrigatórias, a recusa de uma resposta incompleta e os guias que faltam. Os
testes Playwright do app de revisão cobrem as etiquetas de kind, a aba de uma obrigatória que falta com o seu botão e a
marca no menu lateral.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-extract-intents` (approved): A extração dá a cada intent um ou mais kinds da lista fixa do Lastro, conforme o que ela muda; o hash da intent cobre os kinds, a revisão os mostra, e as intents de propostas anteriores ficam sem kinds.
- **I-02** modify `F-demonstrate-each-intent` (approved): Os SDKs definem a mesma lista fixa de nove kinds de intent e o tipo de demonstração que cada um exige (ui Captura de tela, flow Gravação, data Dados, logic Exemplos, lifecycle Máquina de estados, integration Sequência, api Contrato de API, command e tests Terminal); um repositório não acrescenta kinds nem muda o que exigem.
- **I-03** modify `F-demonstrate-each-intent` (approved): As demonstrações obrigatórias de uma intent são a união dos tipos que os seus kinds exigem, sem repetição; uma intent sem kinds não tem nenhuma obrigatória.
- **I-04** modify `F-demonstrate-each-intent` (approved): O pedido do lastro demonstrate traz, com cada intent, os seus kinds, as suas demonstrações obrigatórias e, para cada obrigatória, o conteúdo do guia <tipo>.md da pasta de guias do repositório (docs/demonstrations/ por padrão, ou a pasta configurada em .lastro/config.json).
- **I-05** modify `F-demonstrate-each-intent` (approved): Um guia de uma demonstração obrigatória que não existe na pasta de guias aparece no pedido como faltando, e lastro demonstrate --setup pede ao agente que escreva os guias que faltam antes de construir.
- **I-06** modify `F-demonstrate-each-intent` (approved): O Lastro recusa a resposta do agente quando uma intent fica sem uma demonstração de algum tipo obrigatório (construída, ou que não pôde ser construída com ao menos um passo que falhou) e lista cada tipo que falta por intent; demonstrações de tipos não obrigatórios continuam aceitas.
- **I-07** modify `F-review-the-features-a-proposal-changes` (approved): A demonstração global de uma feature só é pedida quando toda intent viva da feature tem construída cada uma das suas demonstrações obrigatórias (e ao menos uma construída, como hoje, para intents sem kinds).
- **I-08** modify `F-demonstrate-each-intent` (approved): A visão da intent mostra os seus kinds como etiquetas logo abaixo do nome, no idioma do app; uma intent sem kinds não mostra nenhuma.
- **I-09** modify `F-demonstrate-each-intent` (amended): Apenas as abas são suficientes, não há necessidade de criar um quadro de obrigatoriedade. Os demonstrations obrigatórios que não tiverem preenchidos podem ter um ícone ao lado do nome da aba pra determinar que não foram gerados. Ao clicar na aba, o usuário ve um texto explicando que a demonstration não foi gerada e um botão para requisitar ao agente a geração da demonstration (com --setup)
- **I-10** modify `F-demonstrate-each-intent` (approved): Cada demonstração obrigatória sem nenhuma demonstração do seu tipo aparece como uma aba com um X vermelho, cujo painel diz que ela falta e nomeia o guia do repositório que explica como construí-la.
- **I-11** modify `F-review-the-features-a-proposal-changes` (approved): No menu lateral da aba Mudanças, uma intent que não tem construídas todas as suas demonstrações obrigatórias leva uma marca vermelha ao lado do nome.
- **I-12** modify `F-demonstrate-each-intent` (approved): Este repositório mantém docs/demonstrations/ como a sua pasta de guias, com um arquivo por tipo de demonstração, e o README dela traz a tabela dos kinds de intent com a demonstração que cada um exige.
- **I-13** modify `F-demonstrate-each-intent` (approved): A documentação para desenvolvedores em apps/docs explica os kinds de intent, as demonstrações obrigatórias e a pasta de guias, com exemplos que rodam pelo SDK real.
- **I-14** modify `F-demonstrate-each-intent` (approved): Os SDKs TypeScript, Go e .NET têm a mesma lista de kinds, o mesmo prompt e o mesmo esquema (os prompts de Go e .NET gerados do TypeScript), e os seus testes conferem os kinds na extração, as obrigatórias, a recusa de uma resposta incompleta e os guias que faltam.
- **I-15** modify `F-demonstrate-each-intent` (approved): Os testes Playwright do app de revisão, na workspace de fixture, cobrem as etiquetas de kind, a aba de uma obrigatória que falta com o seu texto e o botão que pede ao agente que a gere, e a marca no menu lateral.

## Applied

- modify `F-extract-intents`
- modify `F-demonstrate-each-intent`
- modify `F-review-the-features-a-proposal-changes`

Proofs:

- `P-extract-records-kinds.F-extract-intents`
- `P-extract-refuses-unknown-kind.F-extract-intents`
- `P-extract-refuses-no-kind.F-extract-intents`
- `P-earlier-intents-without-kinds.F-extract-intents`
- `P-amend-edits-kinds-test.F-extract-intents`
- `P-kind-requires.F-demonstrate-each-intent`
- `P-no-repository-kinds.F-demonstrate-each-intent`
- `P-required-is-the-union.F-demonstrate-each-intent`
- `P-required-without-repeats.F-demonstrate-each-intent`
- `P-no-kinds-nothing-required.F-demonstrate-each-intent`
- `P-request-lists-kinds-and-required.F-demonstrate-each-intent`
- `P-one-guide-per-required.F-demonstrate-each-intent`
- `P-guides-from-the-folder.F-demonstrate-each-intent`
- `P-missing-guide-listed.F-demonstrate-each-intent`
- `P-setup-writes-missing-guides.F-demonstrate-each-intent`
- `P-refuse-missing-required.F-demonstrate-each-intent`
- `P-accept-built-or-failed-required.F-demonstrate-each-intent`
- `P-other-kinds-still-accepted.F-demonstrate-each-intent`
- `P-global-waits-for-required.F-review-the-features-a-proposal-changes`
- `P-global-asked-when-ready.F-review-the-features-a-proposal-changes`
- `P-kind-chips-test.F-demonstrate-each-intent`
- `P-no-chips-without-kinds-test.F-demonstrate-each-intent`
- `P-missing-tab-per-required-type.F-demonstrate-each-intent`
- `P-no-required-panel.F-demonstrate-each-intent`
- `P-missing-tab-command-test.F-demonstrate-each-intent`
- `P-missing-required-tab-test.F-demonstrate-each-intent`
- `P-menu-mark.F-review-the-features-a-proposal-changes`
- `P-menu-mark-test.F-review-the-features-a-proposal-changes`
- `P-lastro-guides-folder.F-demonstrate-each-intent`
- `P-developer-docs-kinds.F-demonstrate-each-intent`
- `P-same-kinds-every-sdk.F-demonstrate-each-intent`
- `P-kinds-tests-every-sdk.F-demonstrate-each-intent`
- `P-review-app-kinds-tests.F-demonstrate-each-intent`
