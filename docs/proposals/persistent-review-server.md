# Servidor de revisão persistente para todas as worktrees

Hoje cada `lastro ui` sobe um servidor por workspace, numa porta livre a partir de 5175, que para depois de 30 minutos
sem requisição. Como cada worktree git do repositório tem o seu próprio `.lastro/`, cada thread de agente sobe o seu
servidor numa porta diferente, e o link enviado ao revisor deixa de abrir pouco tempo depois. O revisor precisa de um
endereço que esteja sempre de pé e que mostre toda proposta nova, de qualquer worktree.

## Um servidor por repositório, numa porta fixa

`lastro ui --hub` inicia o servidor persistente do repositório, em primeiro plano: escuta só em 127.0.0.1, na porta
fixa 5170 (ou `--port N`), e nunca para por inatividade. Se a porta já estiver ocupada, ele falha com uma mensagem que
diz isso, em vez de procurar outra porta, porque o endereço precisa ser sempre o mesmo.

Ele atende todas as worktrees git do repositório (o checkout principal incluído) que têm um workspace `.lastro/`. A lista
de worktrees é lida de novo a cada requisição, então uma worktree criada depois que o servidor subiu aparece sem
reiniciá-lo, e uma worktree removida some.

## Um endereço por worktree

Cada worktree tem o seu endereço, pelo nome da sua pasta: `http://127.0.0.1:5170/w/<pasta>/`, e a página de uma proposta
é `http://127.0.0.1:5170/w/<pasta>/#/proposals/<P>`. Nesse endereço o app de revisão e a sua API funcionam exatamente
como no servidor de um único workspace (revisar, responder decisões, threads, arquivos de evidência, atualização ao vivo
quando um arquivo muda), sobre o `.lastro/` daquela worktree. Um nome de pasta que não é uma worktree do repositório
responde 404.

A página inicial `http://127.0.0.1:5170/` lista as worktrees com as suas propostas abertas (nem aplicadas nem fechadas),
cada uma com o link para a sua página, as mais recentes primeiro.

## `lastro ui` reaproveita o servidor persistente

`lastro ui [<P>]`, rodado em qualquer worktree do repositório, primeiro pergunta ao servidor da porta 5170 se ele é o
servidor persistente deste repositório. Se for, imprime o endereço da proposta nesse servidor (com `"hub": true`) e não
inicia servidor próprio. Se não houver servidor persistente, o comportamento de hoje continua igual: um servidor por
workspace, na primeira porta livre a partir de 5175, que para após 30 minutos sem requisição.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P26

## Intents

- **I1** add `serve-review-hub` (approved): lastro ui --hub inicia em primeiro plano o servidor persistente do repositório, só em 127.0.0.1, na porta fixa 5170 (ou --port N), sem nunca parar por inatividade. Com a porta ocupada ele falha dizendo isso, sem procurar outra porta.
- **I2** add `serve-review-hub` (approved): O servidor persistente atende todas as worktrees git do repositório, o checkout principal incluído, que têm um workspace .lastro/. A lista é lida de novo a cada requisição: uma worktree criada depois aparece sem reiniciar, e uma removida some.
- **I3** add `serve-review-hub` (approved): Cada worktree é servida em /w/<pasta>/, e a página de uma proposta em /w/<pasta>/#/proposals/<P>. Ali o app e a API funcionam como no servidor de um workspace (revisar, decisões, threads, arquivos de evidência, atualização ao vivo) sobre o .lastro/ daquela worktree. Um nome de pasta que não é worktree do repositório responde 404.
- **I4** add `serve-review-hub` (approved): A página inicial do servidor persistente lista as worktrees com as suas propostas abertas (nem aplicadas nem fechadas), cada uma com o link para a sua página, as mais recentes primeiro.
- **I5** modify `serve-review-ui` (approved): lastro ui [<P>], em qualquer worktree, pergunta primeiro ao servidor da porta 5170 se ele é o servidor persistente deste repositório. Se for, imprime o endereço da proposta nele, com "hub": true, e não inicia servidor próprio. Senão, segue o comportamento de hoje: um servidor por workspace a partir de 5175, que para após 30 minutos sem requisição.

## Applied

- add `serve-review-hub`
- modify `serve-review-ui`

Proofs:

- `fixed-port-on-loopback-never-idle`
- `taken-port-fails`
- `serves-every-worktree-with-lastro`
- `unknown-folder-is-404`
- `worktree-routes-match-single-server`
- `worktree-page-review-test`
- `home-lists-open-proposals-newest-first`
- `home-ui-test`
- `ui-uses-the-hub-when-up`
