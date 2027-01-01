# A aba Mudanças em um feed

Hoje a aba Mudanças mostra um intent por vez: para ver o próximo é preciso clicar, a aprovação fica no fim do cartão, e a
frase das features, as demonstrações e as conversas disputam o mesmo espaço. O revisor não vê de relance o que muda, nem em
quais features.

## Todos os intents em um feed

A aba Mudanças mostra todos os intents da proposta, um abaixo do outro, na ordem da proposta. Cada intent é um cartão, com
um espaço largo entre um e outro, e o revisor passa de um para o próximo só rolando a página. O botão Próxima intent
deixa de existir.

O menu lateral acompanha a rolagem: destaca o intent que está na tela e, com a aba Features dele aberta, também a feature
que está sendo lida, e rola sozinho para manter o destaque à vista. Clicar em um intent no menu leva até ele, e clicar em
uma feature dentro de um intent abre a aba Features daquele intent, na feature clicada. O endereço da página acompanha o
intent na tela sem encher o histórico do navegador, e abrir o endereço de um intent leva direto a ele. Em telas estreitas o
menu vira uma barra de números, um por intent, com a cor da situação, presa no topo.

A página de uma feature, com o texto inteiro dela, a demonstração global e as ações de reescrever, continua existindo e abre
pelo nome da feature na aba Features, com um link para voltar ao feed.

## A aprovação sempre à vista

O cabeçalho de cada cartão fica preso no topo enquanto o revisor rola aquele intent, e dá lugar ao do seguinte. Ele mostra a
posição (Intent 2 de 6), a situação, o nome e as ações Pedir mudança e Aprovar; Corrigir e Rejeitar ficam em um
menu ao lado. O cartão não tem mais ações no rodapé. O aviso de que aprovar substitui provas, e o de que o intent voltou
para revisão, aparecem logo abaixo do cabeçalho, antes das abas. Depois de aprovar, a página fica onde está.

## Três abas em cada intent

Cada cartão tem três abas, no cabeçalho preso: Demonstrações, que abre primeiro, Features, com quantas o intent muda, e
Comentários, com quantas conversas há. Trocar a aba de um intent não muda a dos outros.

A aba Features reúne todas as features que o intent muda, cada uma com o nome, se é nova, alterada ou removida, e só o
trecho que muda, com um seletor Diferenças, Só o antes e Só o depois que vale para todas. As palavras que mudaram ficam
marcadas dentro da frase.

No fim da aba Demonstrações, Texto completo do intent abre, para quem quiser, a descrição inteira do intent e os seus kinds, que
saem do cabeçalho. Fechado, ele ocupa uma linha.

## As ferramentas das demonstrações

Cada demonstração tem em cima dela uma barra com as visualizações do seu tipo e, nos diagramas e nas capturas de tela, o
zoom: diminuir, aumentar, a porcentagem e ajustar. Arrastar move a imagem, e no Lado a lado o antes e o depois se movem
juntos. Toda demonstração tem o botão Tela cheia, que a abre na janela inteira com as mesmas visualizações e o mesmo zoom, e
fecha pelo botão ou pela tecla Esc. O botão Explorar deixa de existir.

As capturas de tela, as gravações, os diagramas e os terminais ganham a visualização Só o antes, e os terminais também Só o
depois. Diagramas de sequência abrem em Unificado, porque lado a lado ficam ilegíveis. O Resumo usa a mesma barra.

## O que acontece antes e depois, em uma frase

Cada demonstração diz em uma frase curta o que acontece antes e em outra o que acontece depois, acima de cada lado, para o
comportamento ficar claro antes de olhar a imagem. O agente escreve as duas frases ao montar a demonstração, e o Lastro recusa
uma demonstração nova sem elas. Quando um lado não existe, só o outro tem frase. Demonstrações antigas, sem as frases,
continuam abrindo como hoje.

## Comentários: perguntar ou pedir mudança

A aba Comentários de um intent é a conversa com o agente sobre aquele intent, e diz isso no topo. O revisor escreve e escolhe
entre Perguntar, que tira uma dúvida e não muda nada, e Pedir mudança, que faz o agente alterar só aquele intent e devolvê-lo
para revisão. Pedir mudança no cabeçalho leva a este mesmo campo. Cada conversa mostra o tipo, se o agente foi avisado, se ele
respondeu ou se está resolvida, e permite responder e resolver. O menu lateral marca o intent em que o agente respondeu e a
conversa ainda está aberta.

O tipo fica gravado na conversa. Um comentário sem tipo, como os antigos, conta como pedido de mudança. Uma pergunta aberta não
deixa o intent vermelho, mas, como toda conversa aberta, precisa ser resolvida antes da aprovação da proposta.

O aviso que acorda o agente diz se cada comentário é uma pergunta ou um pedido de mudança: numa pergunta, o agente só
responde, sem mudar o texto de nenhum intent. O agente responde dentro da própria conversa do app, com o nome dele, e essa
resposta não conta como revisão, não aprova nada e não resolve a conversa. Quando ele muda o texto do intent, a resposta
mostra o trecho antes e depois.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P61

## Intents

- **I1** modify `review-the-features-a-proposal-changes` (approved): A aba Mudanças mostra todos os intents um abaixo do outro, cada um em um cartão com um espaço largo até o próximo, e o revisor passa de um para outro rolando a página. O menu lateral destaca o intent e a feature que estão na tela, e clicar em um deles leva até lá. A página de cada feature continua existindo, aberta pelo nome dela.
- **I2** modify `review-the-features-a-proposal-changes` (approved): O cabeçalho de cada intent, com a posição, a situação, o nome, Pedir mudança e Aprovar, fica preso no topo enquanto se rola aquele intent. Corrigir e Rejeitar ficam em um menu ao lado, e o rodapé com as ações deixa de existir. Os avisos de provas substituídas e de intent que voltou ficam logo abaixo dele, e aprovar não move a página.
- **I3** modify `review-the-features-a-proposal-changes`, modify `demonstrate-each-intent` (approved): Cada intent tem três abas: Demonstrações, que abre primeiro, Features e Comentários. A aba Features reúne todas as features que o intent muda, cada uma só com o trecho que muda e as palavras alteradas marcadas, com um seletor Diferenças, Só o antes e Só o depois que vale para todas. A descrição inteira do intent e os kinds dele ficam em Texto completo do intent, que abre fechado.
- **I4** modify `demonstrate-each-intent` (approved): Cada demonstração ganha em cima uma barra com as visualizações do tipo dela, incluindo Só o antes, o zoom para diagramas e capturas de tela, e Tela cheia. No Lado a lado, arrastar move o antes e o depois juntos, e diagramas de sequência abrem em Unificado. O Resumo usa a mesma barra, e o botão Explorar deixa de existir.
- **I5** modify `demonstrate-each-intent` (approved): Cada demonstração diz em uma frase curta o que acontece antes e em outra o que acontece depois, acima de cada lado. O agente as escreve ao montar a demonstração, e o Lastro recusa uma nova sem elas. As antigas continuam abrindo sem frases.
- **I6** modify `review-the-features-a-proposal-changes`, modify `comment-on-intents`, modify `review-a-proposal-like-a-pull-request` (approved): Na aba Comentários o revisor conversa com o agente sobre aquele intent e escolhe entre Perguntar, que não muda nada, e Pedir mudança, que faz o agente alterar só aquele intent e devolvê-lo. O tipo fica gravado, e uma pergunta aberta não deixa o intent vermelho, mas também precisa ser resolvida antes da aprovação da proposta.
- **I7** modify `wake-the-agent-when-the-review-ends`, modify `comment-on-intents` (approved): O aviso que acorda o agente diz se o comentário é uma pergunta ou um pedido de mudança. O agente responde na própria conversa do app, com o nome dele, e mostra o trecho antes e depois quando muda o texto. A resposta não aprova nada e não resolve a conversa.

## Applied

- modify `review-the-features-a-proposal-changes`
- modify `demonstrate-each-intent`
- modify `comment-on-intents`
- modify `review-a-proposal-like-a-pull-request`
- modify `wake-the-agent-when-the-review-ends`

Proofs:

- `feed-scroll-tests`
- `menu-follows-tests`
- `feature-page-tests`
- `sticky-header-tests`
- `more-menu-tests`
- `approve-stays-tests`
- `three-tabs-tests`
- `features-tab-tests`
- `full-text-tests`
- `kinds-in-full-text-test`
- `screenshot-views-with-before`
- `recording-views-with-before`
- `diagram-views-with-before`
- `sequence-views-unified-first`
- `terminal-views-with-sides`
- `zoom-for-pictures`
- `toolbar-tests`
- `summary-toolbar-tests`
- `captions-required-by-side`
- `captions-required-for-examples`
- `no-captions-when-failed`
- `captions-tests`
- `red-dot-for-changes-only`
- `question-keeps-the-dot`
- `comments-tab-tests`
- `thread-keeps-its-type`
- `untyped-is-a-change`
- `question-also-blocks-approval`
- `only-changes-request-changes`
- `question-notice-only-answers`
- `change-notice-changes-one-intent`
- `agent-reply-never-wakes`
- `agent-replies-by-name`
- `agent-only-replies`
- `plugin-lets-the-agent-reply`
- `reply-shows-the-change`
- `agent-reply-tests`

Replaced:

- `card-dividers`
- `card-footer-actions`
- `card-tests`
- `changes-tab-tests`
- `decision-card-tests`
- `demonstrations-tests`
- `diagram-views`
- `feature-marked-tests`
- `kind-chips-test`
- `next-intent-tests`
- `no-repeated-text`
- `nothing-below`
- `one-card`
- `open-thread-requests-changes`
- `recording-views`
- `red-dot`
- `request-changes-tests`
- `screenshot-views`
- `terminal-views`
- `viewer-tests`
