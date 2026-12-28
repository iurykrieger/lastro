# Avisar o agente quando a revisão termina

Hoje, quando o revisor termina a revisão no app, a conversa que pediu a revisão não fica sabendo. O agente continua parado
até o revisor escrever ali que terminou. O fim da revisão e cada comentário passam a acordar essa conversa na hora, com tudo o que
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

## O revisor pode avisar antes de terminar

A página da proposta ganha o botão "Avisar o agente agora", para quando o revisor quer uma resposta no meio da revisão. Ele
fica no menu lateral da aba Mudanças, abaixo do progresso da revisão, e na barra da direita da aba Conversa, na seção
Revisores. Ele manda na hora o mesmo aviso, com o que já foi feito e a lista do que ainda falta, e o agente responde ao que recebeu sem
tratar a revisão como terminada. O botão serve para as outras ações: uma aprovação, uma rejeição, uma alteração ou uma
resposta de decisão no meio da revisão não acorda a conversa sozinha. O botão só fica disponível quando há uma conversa esperando e alguma ação que ela
ainda não viu.

## O app mostra se o agente foi avisado

A página da proposta mostra, ao lado do botão, uma de três situações, atualizada ao vivo: uma conversa está esperando a
revisão; o agente foi avisado, com a hora; ou nenhuma conversa está esperando, e o revisor precisa voltar à conversa. Uma
espera cujo processo morreu conta como nenhuma conversa esperando.

## Quando não dá para acordar

Uma conversa fechada não é acordada. O aviso fica guardado e é entregue na próxima vez que uma conversa naquela pasta for
aberta ou receber uma mensagem. O mesmo vale quando a espera passa de sete dias, e no Codex, que não tem como acordar uma
conversa parada. A espera funciona com qualquer servidor do app, inclusive o persistente, e vale também para uma ação
gravada pela linha de comando em outro terminal. Ela roda só naquele computador e não abre nenhuma porta.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-wake-the-agent-when-the-review-ends` (proposed): Quando nada mais espera pelo revisor (tudo respondido, aprovado, alterado, rejeitado ou comentado), a conversa parada volta a trabalhar sozinha, na hora. Uma revisão com itens recusados também termina. Só a conversa que parou por último naquela pasta é avisada, uma vez para cada acontecimento.
- **I-02** add `F-wake-the-agent-when-the-review-ends` (proposed): O aviso traz cada ação desde o aviso anterior, com o nome de cada intent, e o próximo passo: derivar as provas, tratar o que foi recusado ou comentado e devolver só o que mudou, ou esperar os outros revisores. Ele não aprova nada: vale o que está gravado na proposta.
- **I-03** add `F-wake-the-agent-when-the-review-ends`, modify `F-review-the-features-a-proposal-changes`, modify `F-review-a-proposal-like-a-pull-request` (proposed): O botão "Avisar o agente agora" manda o que já foi feito e o que falta, no meio da revisão. Ele serve para aprovações, rejeições, alterações e respostas de decisão, que não acordam a conversa sozinhas antes do fim; comentários já acordam.
- **I-04** add `F-wake-the-agent-when-the-review-ends`, modify `F-review-the-features-a-proposal-changes`, modify `F-review-a-proposal-like-a-pull-request` (proposed): Ao lado do botão, o app mostra ao vivo se uma conversa está esperando, se o agente foi avisado e a que horas, ou se nenhuma conversa está esperando, para o revisor saber quando precisa voltar à conversa.
- **I-05** add `F-wake-the-agent-when-the-review-ends` (proposed): Com a conversa fechada, depois de sete dias de espera ou no Codex, o aviso fica guardado e chega uma vez, na próxima conversa aberta ou mensagem naquela pasta. A espera vale para qualquer servidor do app e para a linha de comando, roda só no computador e não abre porta.
- **I-06** add `F-wake-the-agent-when-the-review-ends` (proposed): Um comentário, um pedido de mudanças ou uma resposta numa thread acorda a conversa na hora, mesmo no meio da revisão. O agente responde na conversa e, se for um ajuste, muda só a intent comentada e a devolve; as outras ficam com o texto e as aprovações que já têm.
