# Todas as propostas abertas em um só lugar

Hoje a página inicial do servidor persistente é uma lista de worktrees com links, e o app de revisão aberto em uma
worktree não enxerga as outras. Quem acompanha várias mudanças ao mesmo tempo precisa saber em qual worktree cada
proposta está. O app passa a mostrar todas as propostas abertas do repositório em uma só lista, a mesma que o app
desktop vai abrir, e a worktree só aparece nas propostas que ainda não estão na main. As propostas feitas também estão
na lista, atrás de um filtro. Não há seletor nem menu de worktrees.

## A lista de propostas

A página inicial do servidor persistente é o próprio app, na lista das propostas abertas de todas as worktrees do
repositório. Cada linha diz o nome, o número quando existe e, ao lado deles, a worktree em um pill, quando ela aparece;
embaixo, quantos intents estão resolvidos, quando a proposta mudou e quantos itens esperam pelo revisor; à direita, o
estado. A ordem é: primeiro as que esperam pelo
revisor, depois as mudadas mais recentemente. A busca procura por nome, número e worktree exibida, e um filtro mostra só
as que esperam pelo revisor.

Entram todas as worktrees que guardam propostas, também as que não têm `.lastro.yaml`. Uma worktree sem proposta aberta
não aparece.

## Propostas feitas

Uma proposta já aplicada na main é uma proposta feita. Ela está na lista com o estado "Feita", nunca como aberta, mesmo
que uma worktree antiga ainda guarde o registro dela como aberto. Um filtro de estado tem três opções, cada uma com a sua
contagem: em aberto, feitas e todas. A lista abre em "Em aberto", que deixa de fora as feitas e as encerradas sem aplicar;
as encerradas só aparecem em "Todas". Uma proposta provada que ainda não foi aplicada continua em aberto. O nome de uma
proposta feita abre a página dela; quando nenhuma worktree guarda o registro, a página mostra o documento da main.

## Quando a worktree aparece

A worktree só aparece quando a proposta existe apenas fora da main, na linha da lista e na página da proposta. Uma
proposta está na main quando o documento dela está lá; nesse caso nenhuma worktree é mostrada, mesmo que várias guardem
uma cópia. Ela é um pill ao lado do nome, com o ícone de branch e o nome da pasta. A main é a do repositório remoto, como estava na última atualização local, ou a local quando não há remoto.

Cada proposta aparece uma vez só. Com cópias em mais de uma worktree, o estado e as contagens são os da versão mais
recente, e é ela que o nome da proposta abre. Se a proposta existe apenas fora da main e em mais de uma worktree, a linha
mostra um pill só, com a worktree da versão mais recente e quantas outras a têm, como "+2". Um clique no pill abre um
menu com todas elas, a mais recente marcada e primeiro, cada uma com a data em que a proposta mudou ali, e escolher uma
abre a proposta naquela worktree. Duas worktrees em
pastas de mesmo nome aparecem com o caminho que as diferencia.

## Features

A página Features mostra primeiro as features que mudam em mais de uma proposta aberta, com as propostas de cada uma,
depois as que mudam em uma só e, por fim, as demais como estão na main.

## Atualização e endereços

A lista se atualiza sem recarregar quando uma proposta muda em qualquer worktree, ou quando uma worktree é criada ou
removida. Ela abre a partir de um resumo de cada worktree, sem esperar a leitura completa de todas. Uma worktree que não
pode ser lida aparece com o erro e não impede as propostas das outras de aparecerem.

Os endereços de hoje, `/w/<pasta>/` e `/w/<pasta>/#/proposals/<P>`, continuam abrindo a mesma proposta. Fora do servidor
persistente, com um workspace só, o app continua como é hoje.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P62

## Intents

- **I1** add `ver-todas-as-propostas-abertas`, modify `serve-review-hub` (approved): A página inicial do servidor persistente deixa de ser uma lista de worktrees com links e passa a ser o próprio app, na lista das propostas abertas de todas as worktrees. Não há seletor nem menu de worktrees. Cada linha diz o nome, o número e, ao lado deles, a worktree em um pill, quando ela aparece; depois, os intents resolvidos, quando mudou, o que espera pelo revisor e o estado.
- **I2** add `ver-todas-as-propostas-abertas`, modify `serve-review-hub` (approved): Hoje o servidor só lê as worktrees que têm .lastro.yaml. Passa a ler também as que só guardam propostas em .lastro/, para que nenhuma proposta aberta fique de fora. Uma worktree sem proposta aberta não aparece.
- **I3** add `ver-todas-as-propostas-abertas` (approved): Uma proposta aplicada na main aparece como "Feita", mesmo que uma worktree antiga ainda a guarde como aberta. Um filtro escolhe entre em aberto, feitas e todas, e a lista abre em "Em aberto". Uma proposta encerrada sem aplicar só aparece em "Todas"; uma provada e ainda não aplicada continua em aberto.
- **I4** add `ver-todas-as-propostas-abertas` (approved): Uma proposta copiada em várias worktrees ocupa uma única linha. O estado e as contagens são os da versão mais recente, e o nome da proposta abre essa versão.
- **I5** add `ver-todas-as-propostas-abertas` (approved): A linha e a página da proposta mostram a worktree em um pill ao lado do nome, apenas quando o documento da proposta ainda não está na main. Com mais de uma worktree, o pill mostra a da versão mais recente e "+2", por exemplo. Um clique abre um menu com todas elas e a data da mudança em cada uma, e escolher uma abre a proposta naquela worktree.
- **I6** add `ver-todas-as-propostas-abertas` (approved): A lista começa pelas propostas que esperam pelo revisor e segue pelas mudadas mais recentemente. A busca procura por nome, número e worktree exibida, e um filtro mostra só as que esperam pelo revisor.
- **I7** add `ver-todas-as-propostas-abertas` (approved): No servidor persistente, a página Features reúne as mudanças de todas as propostas abertas: primeiro as features que mudam em mais de uma, depois em uma só e, por fim, as demais.
- **I8** add `ver-todas-as-propostas-abertas` (approved): A lista abre com um resumo de cada worktree, sem ler todas por completo, e se atualiza sem recarregar quando uma proposta muda ou uma worktree é criada ou removida.
- **I9** add `ver-todas-as-propostas-abertas` (approved): Quando uma worktree não pode ser lida, ela aparece com o erro, e as propostas das outras continuam na lista.
