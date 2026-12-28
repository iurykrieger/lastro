# Demonstrações do Resumo em carrossel

Na aba Resumo, a seção Demonstrações tem uma aba por demonstração, com o título inteiro dela. Com títulos longos ou
muitas demonstrações, a lista de abas passa da largura da página e esconde a maior parte delas. E a cada troca a página
rola para cima, porque as demonstrações têm alturas diferentes.

## Uma demonstração por vez, com miniaturas no lugar das abas

A seção Demonstrações da aba Resumo passa a ser um carrossel que mostra uma demonstração por vez. No lugar das abas,
acima do título, fica uma faixa de miniaturas, uma por demonstração: a imagem dela, a do depois de preferência, ou o
ícone do tipo com o título em até duas linhas quando não há imagem. A miniatura da demonstração aberta fica destacada e
sempre visível na faixa, clicar numa miniatura abre a demonstração dela, e cada uma diz o título ao passar o mouse e aos
leitores de tela. O título da demonstração aberta aparece inteiro abaixo da faixa.

No canto da seção ficam a posição, como 2 / 5, e os botões Anterior, desligado na primeira, e Próxima, desligado na
última. As setas esquerda e direita do teclado, com o foco no carrossel, e passar o dedo para o lado sobre a
demonstração também trocam de uma para outra, menos onde o gesto já move algo, como no modo Deslizar. Com uma
demonstração só, a posição, os botões e as miniaturas não aparecem.

Trocar de demonstração, de qualquer uma dessas formas, não move a página: a faixa fica no mesmo lugar da tela, mesmo
enquanto a próxima carrega ou quando ela é mais baixa. Para isso, a área da demonstração guarda a maior altura que já
teve naquela largura de tela.

Quando as miniaturas não cabem, só a faixa rola para o lado, nunca a página, nem no celular. A ordem não muda: a
demonstração global de uma feature vem primeiro, depois as das intents. O visualizador de antes e depois e os seus modos
continuam os mesmos, a seção continua sumindo quando não há nenhuma demonstração, e as abas por tipo da aba Mudanças não
mudam.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-demonstrate-each-intent` (approved): As demonstrações do Resumo aparecem uma por vez. Miniaturas acima do título substituem as abas, e dá para passar de uma para outra pelos botões, pelas setas do teclado ou com o dedo. Trocar não move a página, e só a faixa de miniaturas rola para o lado.

## Applied

- modify `F-demonstrate-each-intent`

Proofs:

- `P-carousel-thumbnails-test.F-demonstrate-each-intent`
- `P-carousel-icon-thumbnail-test.F-demonstrate-each-intent`
- `P-carousel-buttons-test.F-demonstrate-each-intent`
- `P-carousel-arrow-keys-test.F-demonstrate-each-intent`
- `P-carousel-swipe-test.F-demonstrate-each-intent`
- `P-carousel-one-only-test.F-demonstrate-each-intent`
- `P-carousel-only-the-strip-scrolls-test.F-demonstrate-each-intent`
- `P-carousel-still-page-test.F-demonstrate-each-intent`
