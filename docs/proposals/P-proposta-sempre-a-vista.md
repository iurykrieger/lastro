# A proposta sempre à vista

A barra com os revisores, o estágio, os kinds, as features e os pull requests de uma proposta só existe na aba Conversa.
Quem lê o Resumo ou outra aba precisa trocar de aba para saber em que estágio a proposta está, quem já revisou, quais
kinds e features ela muda e quais pull requests a implementam.

## A mesma barra da direita nas abas gerais

As abas gerais da proposta (Resumo, Conversa e, quando existir, Decisões) mostram a mesma barra à direita a partir de
1280 px de largura de janela: Revisores, Estágio, Kinds, Features e Implementação, com o mesmo conteúdo, na mesma ordem,
com a mesma largura e no mesmo lugar, fixa ao rolar. Trocar entre Resumo e Conversa não move a barra. As abas de detalhe
(Mudanças, Provas, Execuções e Revisões) não mostram a barra a partir de 1280 px, e o conteúdo delas continua com a
largura toda. Os nomes dos estágios, o andamento de cada um e o que cada um contém aparecem no idioma do projeto, na
barra, na faixa e na lista de propostas.

## Uma faixa horizontal no topo em telas mais estreitas

Abaixo de 1280 px a barra dá lugar a uma faixa horizontal de uma linha, em todas as abas da proposta, também em Mudanças,
Provas, Execuções e Revisões. Ela fica abaixo das abas e, ao rolar a página, presa logo abaixo do cabeçalho, sempre à
vista. A faixa mostra, nesta ordem, o estágio atual com a sua posição, como Em revisão 2/5, os avatares de quem aprovou
com a situação da revisão, os kinds, quantas features a proposta muda e quantos pull requests a implementam. O que não
cabe vira contagem, e no celular cada contagem fica só com o ícone e o número, com o nome dito aos leitores de tela. O
estágio vem sempre primeiro, e a faixa nunca faz a página rolar para o lado.

## A faixa abre o painel completo para baixo

Clicar na faixa abre, para baixo dela e por cima da página, um painel com as mesmas seções da barra lado a lado:
Revisores, Estágio, Kinds, Features e Implementação. Conforme a tela estreita, as seções se distribuem em menos colunas,
até uma só no celular, e o painel rola por dentro quando é mais alto que o espaço até o fim da tela. Abrir e fechar não
move a página. Fecham o painel a própria faixa, o botão Fechar, a tecla Esc e um clique fora dele, e escolher algo dentro
dele que leva a outro lugar também o fecha. A faixa abre e fecha pelo teclado, e fechar pela faixa, pelo botão Fechar ou
pela tecla Esc devolve o foco a ela.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-review-a-proposal-like-a-pull-request`, modify `F-lay-out-the-review-app-across-the-screen`, modify `F-follow-proposal-stages` (approved): A partir de 1280 px, as abas gerais da proposta (Resumo, Conversa e, quando existir, Decisões) mostram a mesma barra à direita, com Revisores, Estágio, Kinds, Features e Implementação, no mesmo lugar e fixa ao rolar. As abas de detalhe (Mudanças, Provas, Execuções e Revisões) não a mostram. Os nomes e o andamento dos estágios aparecem no idioma do projeto.
- **I-02** modify `F-review-a-proposal-like-a-pull-request`, modify `F-lay-out-the-review-app-across-the-screen`, modify `F-follow-proposal-stages` (approved): Abaixo de 1280 px, no lugar da barra, todas as abas da proposta mostram uma faixa de uma linha que continua à vista ao rolar, com o estágio atual e a sua posição, os revisores com a situação da revisão, os kinds, as features e os pull requests. O que não cabe vira contagem, com o estágio sempre primeiro, e a faixa nunca faz a página rolar para o lado.
- **I-03** modify `F-review-a-proposal-like-a-pull-request` (approved): Clicar na faixa abre, para baixo dela e por cima da página, as mesmas seções da barra lado a lado, em menos colunas conforme a tela estreita, até uma só no celular. Abrir e fechar não move a página. A própria faixa, o botão Fechar, a tecla Esc e um clique fora fecham o painel, e tudo funciona também pelo teclado.

## Applied

- modify `F-review-a-proposal-like-a-pull-request`
- modify `F-lay-out-the-review-app-across-the-screen`
- modify `F-follow-proposal-stages`

Proofs:

- `P-column-tests.F-review-a-proposal-like-a-pull-request`
- `P-column-place-tests.F-lay-out-the-review-app-across-the-screen`
- `P-stages-in-project-language-tests.F-follow-proposal-stages`
- `P-strip-tests.F-review-a-proposal-like-a-pull-request`
- `P-strip-fits-tests.F-lay-out-the-review-app-across-the-screen`
- `P-strip-stage-tests.F-follow-proposal-stages`
- `P-panel-opens-tests.F-review-a-proposal-like-a-pull-request`
- `P-panel-closes-tests.F-review-a-proposal-like-a-pull-request`
