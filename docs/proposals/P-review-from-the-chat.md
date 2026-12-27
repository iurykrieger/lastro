# Revisar uma proposta pelo chat

Hoje a revisão de uma proposta só acontece no app de revisão, aberto no computador onde o agente trabalha. Quem está no
celular, ou só com a conversa aberta, não vê as demonstrações e não consegue responder. A proposta passa a chegar também
na conversa, com imagens e com o link da revisão, e a resposta dada ali passa a valer.

## Cartões da proposta

Um comando novo, `lastro share <P>`, gera um cartão por intent que ainda espera revisão, para qualquer agente, script ou
CI publicar onde quiser. O cartão traz o nome da intent, a frase que muda em cada feature, as provas que ela substitui e
as demonstrações. Ele é uma imagem na largura de um celular, desenhada pelo próprio app de revisão, então todos os tipos
de demonstração aparecem como no app, cada demonstração na sua imagem e sem botões. Há três exceções. Uma captura de tela
vai como o arquivo original, antes e depois, porque ficaria ilegível dentro do cartão. Uma gravação vai como o arquivo de
vídeo, com um quadro do antes e um do depois. Um conteúdo longo demais é cortado, e a imagem diz que foi cortada.

O comando imprime em JSON, para cada intent, o texto, os arquivos e o link, e também as decisões abertas com as suas
opções. As imagens ficam na pasta local do Lastro, fora do git. O desenho usa um navegador já instalado na máquina
(Chrome, Edge ou Chromium), e o Lastro não instala nenhum. Sem navegador, o comando ainda entrega o texto, os links e os
arquivos originais, e diz por que faltam as imagens.

## O link da revisão em cada cartão

Todo cartão vem com o link que abre aquela intent no app de revisão, e a proposta com o link da página dela, no celular e
no computador. O link usa o servidor persistente quando ele está rodando e, senão, o que `lastro ui` inicia. Cada máquina
pode configurar, fora dos arquivos versionados, o endereço pelo qual o app é alcançado de fora, como o de uma rede
privada, e os links passam a usá-lo.
Sem essa configuração, o link é o do próprio computador e vem com o aviso de que só abre nele. O Lastro não cria essa
rede nem abre o servidor para fora: ele continua atendendo só em 127.0.0.1.

## Os cartões na conversa

Quando uma proposta espera revisão e as demonstrações estão construídas, o plugin pede ao agente que publique os cartões
na conversa, uma intent de cada vez, com a imagem, um texto curto e o link, além de abrir o app de revisão como hoje. Se
o agente não tem como enviar imagens, ele publica a revisão em texto que já existe, com os links. Cada intent é publicada
uma vez, e de novo só quando o texto ou as demonstrações dela mudam.

## Toda intent citada vem com o seu resumo

Sempre que o agente cita uma intent na conversa, e não só ao pedir a revisão, a mensagem traz o resumo dela: o nome, o
que ela muda, com o antes e o depois, e o link. Um id sozinho, como I-15, nunca basta, também ao pedir que o revisor
aceite uma mudança inesperada das provas ou ao contar o que foi feito. O `lastro share <P> --intents I-15,I-16` entrega
esse resumo pronto para as intents pedidas, em qualquer estado, já aprovadas ou aplicadas, e, quando uma delas tem uma
mudança inesperada esperando aceite, o resumo traz também o antes e o depois dessa mudança. Uma mensagem que cita a mesma
intent várias vezes a resume uma vez só.

## A resposta no chat vale

O revisor pode responder na conversa em vez de no app: aprovar, pedir mudanças, rejeitar ou responder uma decisão. A
resposta só vale quando cita a intent ou a decisão, ou quando diz que aprova tudo. Um elogio ou um "ok" solto não aprova
nada, e na dúvida o agente pergunta. O agente registra a resposta com a frase exata do revisor, e o Lastro guarda essa
frase junto da ação e mostra no app que ela veio do chat.

O plugin confere se a frase está numa mensagem recebida naquela conversa depois que a versão atual da intent foi
publicada. Se está, a ação é gravada sem outro pedido de permissão. Se não está, ou se não dá para conferir, o plugin
pede a permissão do revisor, como hoje. A conferência impede o agente de inventar a frase, mas não prova quem a escreveu,
porque mensagens de outros agentes podem chegar pelo mesmo caminho, e a documentação diz isso. O agente continua sem
poder revisar em seu próprio nome. A regra vale para os comandos de revisão rodados por qualquer shell do agente,
inclusive o PowerShell, que hoje escapa do pedido de permissão.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-share-the-review-in-the-chat`, modify `F-run-pipeline-from-cli` (proposed): Um comando novo, lastro share <P>, gera um cartão por intent que espera revisão, com o texto e todas as demonstrações em imagens na largura de um celular, para qualquer agente, script ou CI publicar. Capturas de tela e gravações vão como os arquivos originais, conteúdo longo é cortado com aviso, e sem navegador instalado o comando entrega o texto, os links e os arquivos e diz por que faltam as imagens.
- **I-02** add `F-share-the-review-in-the-chat` (proposed): Todo cartão traz o link que abre aquela intent no app de revisão. Uma máquina pode configurar o endereço pelo qual o app é alcançado de fora, e então o link abre também no celular; sem isso, o link é o do computador e avisa que só abre nele. O servidor continua atendendo só em 127.0.0.1.
- **I-03** modify `F-review-intents-like-a-pull-request` (proposed): Com as demonstrações construídas, o plugin pede ao agente que publique os cartões na conversa, uma intent de cada vez, com imagem, texto curto e link, além de abrir o app como hoje. Sem como enviar imagens, ele publica a revisão em texto com os links. Uma intent só é publicada de novo quando o texto ou as demonstrações dela mudam.
- **I-04** add `F-share-the-review-in-the-chat`, modify `F-review-intents-like-a-pull-request` (proposed): Sempre que o agente cita uma intent na conversa, a mensagem traz o nome dela, o que ela muda, com o antes e o depois, e o link; um id sozinho nunca basta. lastro share <P> --intents entrega esse resumo pronto, para intents em qualquer estado, com o antes e o depois de uma mudança inesperada que espera aceite.
- **I-05** modify `F-review-intents-like-a-pull-request`, modify `F-review-intents` (proposed): O revisor pode aprovar, pedir mudanças, rejeitar ou responder uma decisão na conversa. Só vale quando ele cita a intent ou a decisão, ou diz que aprova tudo, e a frase exata fica guardada com a ação e aparece no app. O plugin confere se a frase está numa mensagem recebida depois que a versão atual foi publicada: se está, grava sem outro pedido de permissão; se não está, pede a permissão, em qualquer shell. Isso impede o agente de inventar a frase, mas não prova quem a escreveu.
