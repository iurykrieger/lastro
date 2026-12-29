# Avisar o agente quando a revisão termina

Hoje, quando o revisor termina a revisão no app, a conversa que pediu a revisão não fica sabendo. O agente continua parado
até o revisor escrever ali que terminou. O fim da revisão, cada comentário e cada resposta do revisor passam a acordar essa conversa na hora, com tudo o que
o revisor fez, e o app mostra se o aviso chegou.

## A conversa parada é acordada quando a revisão termina

Quando o agente para e a proposta espera o revisor, o plugin deixa uma espera em segundo plano, sem ninguém precisar
ligar nada. A revisão termina quando nada mais espera por aquele revisor: toda decisão tem resposta e toda intent foi
aprovada, alterada, rejeitada ou comentada por ele. Depois que as provas rodam, vale o mesmo para as conferências e as
mudanças inesperadas que esperam a sua resposta. Um pedido de ajuste ou uma rejeição conta como resposta, então uma
revisão com itens recusados também termina.

Assim que a última resposta é gravada, a conversa volta a trabalhar, sem nenhum tempo de espera. Se o revisor muda algo
depois disso, a mudança gera um novo aviso.

Só a conversa que parou por último naquela pasta espera, e só ela é avisada, uma vez para cada acontecimento. Quando o revisor
escreve na conversa, a espera acaba, e ela recomeça quando o agente parar de novo, se ainda houver o que esperar. O que o
revisor fez no app enquanto o agente trabalhava também é avisado, assim que ele para. Uma ação que o próprio agente
registrou a partir da conversa não gera aviso. Um rascunho nunca gera espera.

## Um comentário acorda a conversa na hora

Cada comentário do revisor, um pedido de mudanças ou uma resposta numa thread também acorda a conversa na hora, mesmo no
meio da revisão. O agente responde a ele na conversa. Se o comentário pede um ajuste, o agente muda só a intent comentada e
a devolve para revisão; as outras ficam com o mesmo texto e com as aprovações que já têm, para nada mudar debaixo dos olhos
do revisor. Comentários feitos enquanto o agente trabalha chegam juntos assim que ele para.

## O aviso traz tudo o que o revisor fez

Cada aviso traz, desde o aviso anterior, cada ação do revisor: as respostas das decisões, as intents aprovadas, as
alteradas com o texto novo, as rejeitadas com o motivo e os comentários com o texto deles. Cada intent aparece com o nome,
não só com o id. Ele diz também o próximo passo. Se a proposta ficou aprovada, o agente deriva as provas. Se houve
rejeição, alteração ou comentário, o agente trata cada um e devolve para revisão só o que mudou. Se faltam aprovações de
outros revisores, o aviso diz quantas, e o agente espera.

O aviso não aprova nada: o que vale é o que ficou gravado na proposta, e o agente confere o estado dela antes de seguir. O
texto dos comentários é um pedido sobre a proposta, não uma permissão para outras ações.

## Cada resposta do revisor também acorda na hora

Aprovar, rejeitar ou alterar uma intent e responder uma decisão também acordam a conversa na hora, no meio da revisão. O
revisor não aperta nenhum botão de aviso: a própria ação avisa. O aviso traz o que já foi feito e a lista do que ainda
falta, e o agente não trata a revisão como terminada. Ele só escreve na conversa quando há algo a fazer: uma aprovação que
não termina a revisão não gera mensagem, e uma rejeição ou alteração faz o agente mudar só aquela intent. Várias intents
aprovadas de uma vez geram um aviso só.

## O app mostra se o agente foi avisado

A página da proposta mostra, no menu lateral da aba Mudanças, abaixo do progresso da revisão, e na seção Revisores da aba
Conversa, uma de três situações, atualizada ao vivo: uma conversa está esperando a
revisão; o agente foi avisado, com a hora; ou nenhuma conversa está esperando, e o revisor precisa voltar à conversa. Uma
espera cujo processo morreu conta como nenhuma conversa esperando.

## Quando não dá para acordar

Uma conversa fechada não é acordada. O aviso fica guardado e é entregue na próxima vez que uma conversa naquela pasta for
aberta ou receber uma mensagem. O mesmo vale quando a espera passa de sete dias, e no Codex, que não tem como acordar uma
conversa parada. A espera funciona com qualquer servidor do app, inclusive o persistente, e vale também para uma ação
gravada pela linha de comando em outro terminal. Ela roda só naquele computador e não abre nenhuma porta.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-wake-the-agent-when-the-review-ends` (approved): Quando nada mais espera pelo revisor (tudo respondido, aprovado, alterado, rejeitado ou comentado), a conversa parada volta a trabalhar sozinha, na hora. Uma revisão com itens recusados também termina. Só a conversa que parou por último naquela pasta é avisada, uma vez para cada acontecimento.
- **I-02** add `F-wake-the-agent-when-the-review-ends` (approved): O aviso traz cada ação desde o aviso anterior, com o nome de cada intent, e o próximo passo: derivar as provas, tratar o que foi recusado ou comentado e devolver só o que mudou, ou esperar os outros revisores. Ele não aprova nada: vale o que está gravado na proposta.
- **I-03** add `F-wake-the-agent-when-the-review-ends` (approved): Aprovar, rejeitar ou alterar uma intent e responder uma decisão acordam a conversa na hora, sem nenhum botão de aviso. O agente só escreve quando há algo a fazer: uma aprovação que não termina a revisão não gera mensagem, e uma rejeição ou alteração faz o agente mudar só aquela intent. Várias intents aprovadas de uma vez geram um aviso só.
- **I-04** add `F-wake-the-agent-when-the-review-ends`, modify `F-review-the-features-a-proposal-changes`, modify `F-review-a-proposal-like-a-pull-request` (approved): No menu lateral da aba Mudanças e em Revisores, na aba Conversa, o app mostra ao vivo se uma conversa está esperando, se o agente foi avisado e a que horas, ou se nenhuma conversa está esperando, para o revisor saber quando precisa voltar à conversa.
- **I-05** add `F-wake-the-agent-when-the-review-ends` (approved): Com a conversa fechada, depois de sete dias de espera ou no Codex, o aviso fica guardado e chega uma vez, na próxima conversa aberta ou mensagem naquela pasta. A espera vale para qualquer servidor do app e para a linha de comando, roda só no computador e não abre porta.
- **I-06** add `F-wake-the-agent-when-the-review-ends` (approved): Um comentário, um pedido de mudanças ou uma resposta numa thread acorda a conversa na hora, mesmo no meio da revisão. O agente responde na conversa e, se for um ajuste, muda só a intent comentada e a devolve; as outras ficam com o texto e as aprovações que já têm.

## Applied

- add `F-wake-the-agent-when-the-review-ends`
- modify `F-review-the-features-a-proposal-changes`
- modify `F-review-a-proposal-like-a-pull-request`

Proofs:

- `P-finished-review-wakes.F-wake-the-agent-when-the-review-ends`
- `P-rejected-review-ends-too.F-wake-the-agent-when-the-review-ends`
- `P-no-action-no-wake.F-wake-the-agent-when-the-review-ends`
- `P-told-once.F-wake-the-agent-when-the-review-ends`
- `P-last-to-stop-waits.F-wake-the-agent-when-the-review-ends`
- `P-writing-ends-the-wait.F-wake-the-agent-when-the-review-ends`
- `P-draft-never-waits.F-wake-the-agent-when-the-review-ends`
- `P-every-action-in-the-notice.F-wake-the-agent-when-the-review-ends`
- `P-intents-by-name.F-wake-the-agent-when-the-review-ends`
- `P-next-step.F-wake-the-agent-when-the-review-ends`
- `P-notice-approves-nothing.F-wake-the-agent-when-the-review-ends`
- `P-every-answer-wakes.F-wake-the-agent-when-the-review-ends`
- `P-approval-needs-no-message.F-wake-the-agent-when-the-review-ends`
- `P-only-that-intent.F-wake-the-agent-when-the-review-ends`
- `P-batch-is-one-notice.F-wake-the-agent-when-the-review-ends`
- `P-three-states.F-wake-the-agent-when-the-review-ends`
- `P-dead-wait-is-none.F-wake-the-agent-when-the-review-ends`
- `P-menu-wake-tests.F-review-the-features-a-proposal-changes`
- `P-reviewers-wake-tests.F-review-a-proposal-like-a-pull-request`
- `P-kept-and-delivered-once.F-wake-the-agent-when-the-review-ends`
- `P-any-server-or-command-line.F-wake-the-agent-when-the-review-ends`
- `P-comment-wakes.F-wake-the-agent-when-the-review-ends`
- `P-comment-changes-only-its-intent.F-wake-the-agent-when-the-review-ends`
