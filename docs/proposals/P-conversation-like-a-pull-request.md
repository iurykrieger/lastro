# Conversa como a de um pull request

A aba Conversa, a primeira de uma proposta, é a mais difícil de ler do app de revisão. A prosa inteira fica numa caixa
da largura da tela, com rolagem própria, e o texto ocupa só uma coluna estreita dentro dela. A transcrição da IA alterna
caixas de larguras diferentes, umas à direita e outras à esquerda, e para entender o que a IA respondeu é preciso abrir
o JSON inteiro do pedido ou da resposta. Decisões, conversas, transcrição e "Não prometido" são seções soltas, uma abaixo
da outra, sem ordem no tempo. O cartão de revisão, com os estágios, fica no topo da página ao lado do título, e a barra
da direita só mostra a implementação. Esta mudança dá à aba Conversa o esquema de um pull request no GitHub: uma linha do
tempo à esquerda e, à direita, uma barra com o estado da proposta.

## O topo da página

O topo da proposta mostra só o caminho, o nome, o status, a descrição e a linha que diz quem quer mudar quantas features
com quantas intents, seguidos das abas. O cartão de revisão sai do topo. A lista vertical dos estágios continua a mesma,
com os pontos ligados por linhas, e passa para a barra da direita.

## A linha do tempo

A coluna da esquerda da aba Conversa vira uma linha do tempo única. Todos os itens têm a mesma largura, um abaixo do
outro, ligados por uma linha vertical, e cada um diz quem fez o quê e, quando o Lastro guarda a data, quando.

- O primeiro item é a abertura da proposta: quem a abriu, quando, e a prosa formatada dentro do cartão, sem rolagem
  própria. Uma prosa longa aparece até o fim da primeira seção, com um botão "Ler mais" logo abaixo do ponto onde ela
  para, que a expande para ler na íntegra. "Não prometido" fica no fim desse cartão.
- Cada passo de IA vira um evento curto, em palavras simples, na ordem em que aconteceu: "A IA extraiu 17 intents", com
  o nome de cada intent levando a ela; "A IA construiu 38 demonstrações"; "A IA derivou 24 provas". Uma nova extração diz
  o que mudou: quantas intents são novas, quantas mudaram e quantas ficaram iguais. O pedido e a resposta em JSON não
  aparecem na linha do tempo: o link "Ver pedido e resposta" de cada evento abre os dois num painel lateral.
- Cada estágio em que a proposta entrou aparece como um marco com a sua data: Em revisão, Implementando, Testando,
  Concluída. O componente de estágios de hoje é reaproveitado, só ajustado ao novo layout.
- As ações de revisão aparecem no estágio Em revisão, uma por pessoa: "Iury aprovou 12 intents e corrigiu 1", com o nome
  de cada intent levando a ela. As decisões aparecem no mesmo estágio, cada uma como um cartão de decisão: o nome da
  decisão em cima (por exemplo "Decisão D1"), a pergunta escrita de forma clara, as opções como botões de rádio, com a
  etiqueta "Recomendada" ao lado da opção recomendada, e um botão "Responder" que grava a opção selecionada. Uma decisão
  respondida mostra no mesmo cartão a opção escolhida e quem a escolheu.
- Os comentários, na prosa, numa intent ou numa feature, aparecem como cartões de comentário na mesma largura, com o
  avatar, o nome e, para os de uma intent ou feature, o link para ela.
- Cada execução das provas aparece como um evento com a sua data e o resultado (quantas provas passaram de quantas), e
  leva à aba Execuções.
- No fim da linha do tempo fica uma caixa para comentar a proposta.

## A barra da direita

A barra da direita da aba Conversa reúne o estado da proposta, em seções separadas por divisórias, como a barra de um
pull request:

- Revisores: cada pessoa que revisou, com o avatar e quantas intents aprovou, quantas aprovações cada intent precisa, e o
  que ainda bloqueia a aprovação.
- Estágio: a lista vertical dos estágios que hoje fica no cartão de revisão do topo, com as verificações de Em revisão.
- Kinds: os kinds das intents da proposta como etiquetas, cada uma com quantas intents a têm.
- Features: as features que a proposta muda, cada uma com o tipo da mudança (adiciona, muda ou remove) e levando a ela na
  aba Mudanças.
- Implementação: a pilha de pull requests (como as PR stacks do GitHub), cada pull request com o seu link, em uma linha
  de pull requests na ordem da pilha, ligados entre si como os pontos dos estágios.

A barra fica fixa ao rolar a linha do tempo.

## Largura

A linha do tempo e a barra da direita ficam juntas e centradas na janela, até uma largura máxima, como num pull request
do GitHub, e o texto de cada cartão usa a largura inteira do cartão. As outras abas continuam ocupando a largura da
janela.

## Idioma

A P-024 pôs na barra do topo um seletor de idioma próprio (English, Português), guardado só no navegador de cada
revisor. Desde a P-013, o app já tem o idioma do projeto, escolhido no topo e valendo para todos os revisores, e a P-022
traduz sob pedido o que foi escrito em outra língua. Com os dois seletores, o app teria dois idiomas que não combinam.
O seletor da P-024 sai: a barra do topo mostra o avatar, o nome e o login do GitHub do revisor e o seletor do idioma do
projeto, as palavras do próprio app seguem o idioma do projeto, e o texto de intents, features, decisões e provas
continua como foi escrito, a menos que o revisor peça a tradução. Os testes passam a trocar o idioma pelo projeto, e os
testes dos kinds continuam conferindo as etiquetas em inglês e em português do mesmo jeito.

## Testes

Testes Playwright no workspace de fixture cobrem o topo sem o cartão de revisão, a ordem e a largura igual dos itens da
linha do tempo, a prosa recolhida e o botão que a mostra inteira, os eventos de IA sem JSON e o painel com o pedido e a
resposta, os marcos dos estágios, as ações de revisão agrupadas por pessoa, uma decisão aberta respondida na linha do
tempo, os comentários, as execuções, a caixa de comentário e cada seção da barra da direita. Eles também trocam o idioma das palavras do app pelo idioma do projeto, não por um
seletor de cada revisor.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-review-a-proposal-like-a-pull-request` (amended): O topo da proposta fica só com caminho, nome, status, descrição, resumo e abas; o cartão de revisão sai de lá. O componente de estágios ligados continua sendo mantido vertical com ligações de linhas entre os pontos.
- **I-02** modify `F-review-a-proposal-like-a-pull-request` (approved): A coluna da esquerda da Conversa vira uma linha do tempo, com todos os itens na mesma largura, ligados por uma linha vertical, cada um com quem e quando.
- **I-03** modify `F-review-a-proposal-like-a-pull-request` (amended): O primeiro item é a abertura da proposta, com a prosa formatada no cartão, sem rolagem própria, recolhida até o fim da primeira seção com Mostrar a proposta inteira, e Não prometido no fim. Precisa haver um botao de "Ler mais" ou "See more" logo abaixo do fim da proposta, para expandi-la e le-la na íntegra.
- **I-04** modify `F-review-a-proposal-like-a-pull-request` (approved): Cada passo de IA vira um evento curto em palavras simples, uma nova extração diz o que mudou, e o JSON do pedido e da resposta só abre num painel lateral.
- **I-05** modify `F-review-a-proposal-like-a-pull-request` (amended): Cada estágio em que a proposta entrou aparece como um marco datado na linha do tempo. O componente antigo estava ok e pode ser reaproveitado, apenas sendo ajustado ao novo layout.
- **I-06** modify `F-review-a-proposal-like-a-pull-request` (approved): No estágio Em revisão, as ações de revisão aparecem agrupadas por pessoa, e cada decisão é um cartão com o nome da decisão em cima, a pergunta clara, as opções em botões de rádio com a etiqueta Recomendada e um botão Responder que grava a opção selecionada; respondida, o cartão mostra a opção escolhida e quem a escolheu.
- **I-07** modify `F-review-a-proposal-like-a-pull-request` (approved): Os comentários aparecem como cartões na mesma largura, com avatar, nome e link para a intent ou feature comentada.
- **I-08** modify `F-review-a-proposal-like-a-pull-request` (approved): Cada execução das provas é um evento datado com quantas passaram, levando à aba Execuções, e a linha do tempo termina numa caixa de comentário.
- **I-09** modify `F-review-a-proposal-like-a-pull-request` (amended): A barra da direita da Conversa fica fixa e reúne, separados por divisórias, Revisores, Estágio, Kinds, Features e Implementação. A visão de implementação precisa estar preparada para exibir uma stack de pull requests (PR stacks do github) com seus respectivos links e a ordem da stack em uma linha de PRs, assim como os nodes das etapas que são ligados entre si.
- **I-10** modify `F-follow-proposal-stages` (approved): A lista vertical dos estágios sai do cartão de revisão do topo e vai para a seção Estágio da barra da direita da Conversa.
- **I-11** modify `F-lay-out-the-review-app-across-the-screen` (approved): Na Conversa, a linha do tempo e a barra ficam juntas e centradas até uma largura máxima, e o texto usa a largura inteira do cartão; o resto do app continua na largura da janela.
- **I-12** modify `F-review-a-proposal-like-a-pull-request` (approved): Testes Playwright cobrem o topo, a linha do tempo e os seus itens, o painel do pedido e da resposta e cada seção da barra da direita.
- **I-13** modify `F-review-a-proposal-like-a-pull-request` (approved): A barra do topo perde o seletor de idioma de cada revisor; as palavras do app seguem o idioma do projeto, escolhido no topo para todos, e o que as pessoas e a IA escreveram fica como foi escrito, a menos que o revisor peça a tradução.
- **I-14** modify `F-review-a-proposal-like-a-pull-request` (approved): Os testes Playwright passam a trocar o idioma das palavras do app pelo idioma do projeto, não por um seletor de cada revisor.

## Applied

- modify `F-review-a-proposal-like-a-pull-request`
- modify `F-follow-proposal-stages`
- modify `F-lay-out-the-review-app-across-the-screen`

Proofs:

- `P-top-without-review-card-tests.F-review-a-proposal-like-a-pull-request`
- `P-timeline-tests.F-review-a-proposal-like-a-pull-request`
- `P-opening-read-more-tests.F-review-a-proposal-like-a-pull-request`
- `P-ai-events-tests.F-review-a-proposal-like-a-pull-request`
- `P-new-intents-counted.F-review-a-proposal-like-a-pull-request`
- `P-changed-intents-counted.F-review-a-proposal-like-a-pull-request`
- `P-unchanged-intents-counted.F-review-a-proposal-like-a-pull-request`
- `P-stage-milestone-tests.F-review-a-proposal-like-a-pull-request`
- `P-amended-by-who-amended.F-review-a-proposal-like-a-pull-request`
- `P-approved-by-every-approver.F-review-a-proposal-like-a-pull-request`
- `P-rejected-by-who-rejected.F-review-a-proposal-like-a-pull-request`
- `P-open-thread-requests-changes.F-review-a-proposal-like-a-pull-request`
- `P-listed-only-when-acted.F-review-a-proposal-like-a-pull-request`
- `P-review-and-decision-tests.F-review-a-proposal-like-a-pull-request`
- `P-comment-card-tests.F-review-a-proposal-like-a-pull-request`
- `P-runs-and-comment-box-tests.F-review-a-proposal-like-a-pull-request`
- `P-sidebar-tests.F-review-a-proposal-like-a-pull-request`
- `P-stages-in-sidebar-tests.F-follow-proposal-stages`
- `P-centered-conversation-tests.F-lay-out-the-review-app-across-the-screen`
- `P-conversation-suite.F-review-a-proposal-like-a-pull-request`
- `P-top-bar-language-tests.F-review-a-proposal-like-a-pull-request`
- `P-content-as-written-tests.F-review-a-proposal-like-a-pull-request`
- `P-page-tests-in-project-language.F-review-a-proposal-like-a-pull-request`
- `P-tests-use-project-language.F-review-a-proposal-like-a-pull-request`

Replaced:

- `P-header-tests.F-review-a-proposal-like-a-pull-request`
- `P-language-keeps-content-tests.F-review-a-proposal-like-a-pull-request`
- `P-pull-request-page-tests.F-review-a-proposal-like-a-pull-request`
