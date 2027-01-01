# App desktop do Lastro

A revisão vive em uma aba do navegador, que se perde entre as outras, e depende de um servidor que alguém precisa ter
iniciado. O Lastro passa a ter um app nativo para Windows, que fica sempre aberto e mostra a mesma interface da web.

Esta proposta depende de outra, "Todas as propostas abertas em um só lugar"
(`propostas-abertas-em-um-so-lugar`), que faz da página inicial do servidor persistente uma lista única das propostas abertas, com o resumo do que espera pelo revisor em cada uma. O app só abre
essa interface e lê esse resumo: nada da lista é refeito aqui, e a implementação do app começa depois que ela entrar.

## A mesma interface

O app abre em janela própria a página inicial do servidor persistente do repositório. Ele não tem telas de revisão
próprias: tudo o que aparece na web aparece igual nele, porque é a mesma página do mesmo servidor. Um link para fora do
servidor abre no navegador padrão, e a janela do app continua onde estava.

## O servidor

Ao abrir, o app pergunta à porta 5170 se o servidor persistente deste repositório já está no ar. Se estiver, usa esse
servidor. Se ninguém responder, inicia o seu, com a janela
já aberta dizendo que o servidor está iniciando. Se a porta estiver ocupada por outro programa, ou pelo servidor de outro
repositório, a janela diz qual é o problema e oferece tentar de novo. O servidor que o app iniciou volta sozinho se cair
e para quando a pessoa sai do app; um servidor que já estava no ar nunca é parado por ele. O programa do Lastro e o app
de revisão vêm no instalador: quem usa o app não precisa de Node nem de Rust.

## Um repositório por vez

Na primeira vez, o app pede a pasta do repositório e a guarda. Uma pasta que não é um repositório git, ou que não tem
nenhuma worktree com `.lastro.yaml`, é recusada com o motivo. O app mostra um repositório por vez, e a pasta pode ser
trocada pelo menu da bandeja.

## Sempre aberto, na bandeja

Fechar a janela não encerra o app: ele continua na bandeja do Windows. Clicar no ícone da bandeja abre a janela na página
em que ela estava. O menu da bandeja tem Abrir, Trocar repositório, Iniciar com o Windows e Sair, e só Sair encerra o
app. Abrir o app com ele já aberto traz para a frente a janela que existe.

## Iniciar com o Windows

O app inicia com o Windows, e a pessoa liga e desliga isso no menu da bandeja. Quando é o Windows que o inicia, ele
começa na bandeja, sem abrir a janela.

## Avisos

Quando uma proposta de qualquer worktree passa a ter intents ou decisões esperando pelo revisor, o Windows mostra um
aviso com o nome da proposta e a quantidade, também com a janela fechada. Clicar no aviso abre a janela naquela proposta.
A mesma pendência não gera um segundo aviso, e não há aviso enquanto a pessoa está com aquela proposta na tela. O ícone
da bandeja mostra que há algo esperando até que nada mais espere.

## Instalação e atualização

Cada release do Lastro no GitHub traz o instalador do app para Windows, que instala só para o usuário, sem pedir
administrador. O app procura uma versão nova ao abrir e uma vez por dia, avisa quando ela existe e só a instala quando a
pessoa aceita. Uma atualização cuja assinatura não confere é recusada, e o app continua na versão que tinha.

O instalador sai sem um certificado pago de assinatura de código, então o Windows pode mostrar o aviso do SmartScreen na
primeira instalação. macOS e Linux ficam para depois.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P63

## Intents

- **I1** add `open-review-in-desktop-app` (proposed): O Lastro passa a ter um app nativo para Windows, que abre em janela própria a página inicial do servidor persistente. Ele não tem telas de revisão próprias: mostra a mesma página da web, e um link para fora do servidor abre no navegador padrão.
- **I2** add `run-server-for-desktop-app` (proposed): O app usa o servidor persistente deste repositório que já estiver na porta 5170 e, se ninguém responder, inicia o seu, que volta se cair e para quando a pessoa sai. Com a porta ocupada por outro, a janela diz o problema e oferece tentar de novo. Um servidor que já estava no ar nunca é parado pelo app.
- **I3** add `choose-desktop-app-repository` (proposed): Na primeira vez, o app pede a pasta do repositório e a guarda; depois, ela é trocada pelo menu da bandeja. Uma pasta sem repositório git, ou sem nenhuma worktree com .lastro.yaml, é recusada com o motivo.
- **I4** add `keep-desktop-app-in-tray` (proposed): Fechar a janela não encerra o app: ele fica na bandeja do Windows, e só Sair o encerra. Clicar no ícone, ou abrir o app de novo, traz a janela que existe na página em que ela estava.
- **I5** add `start-desktop-app-with-windows` (proposed): O app inicia com o Windows sem abrir a janela, e a pessoa liga e desliga isso no menu da bandeja.
- **I6** add `notify-waiting-reviews-on-desktop` (proposed): Quando uma proposta passa a ter intents ou decisões esperando pelo revisor, o Windows mostra um aviso com o nome dela e a quantidade, mesmo com a janela fechada, e clicar nele abre a proposta. A mesma pendência avisa uma vez só, e o ícone da bandeja fica marcado até que nada mais espere.
- **I7** add `install-and-update-desktop-app`, modify `release-plugin-on-merge` (proposed): Cada release traz o instalador do app, que instala só para o usuário, sem administrador. O app procura uma versão nova ao abrir e uma vez por dia, só a instala quando a pessoa aceita e recusa uma atualização cuja assinatura não confere.
