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
