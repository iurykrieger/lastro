# Revisar uma proposta pelo chat

Hoje a revisão de uma proposta só acontece no app de revisão, aberto no computador onde o agente trabalha. Quem está no
celular, ou só com a conversa aberta, não vê as demonstrações e não consegue responder. Cada proposta passa a ter também
um documento, que se lê em qualquer aparelho e acompanha o que o app mostra, e a resposta dada na conversa passa a valer.

## O documento da proposta

Um comando novo, `lastro share <P>`, gera o documento da proposta, um para cada proposta, para qualquer agente, script ou
CI publicar onde quiser. Ele é um resumo de alto nível: a situação da proposta, as decisões abertas com as suas opções e
todas as intents, em qualquer estado. Cada intent traz o que ela muda, com o antes e o depois, as features que afeta, as
provas que ela substitui, as demonstrações e, depois de derivadas, as suas provas com o resultado da última rodada. As
demonstrações vêm recolhidas: cada uma é uma linha com o seu nome, que o leitor abre e fecha.

O comando entrega o documento em Markdown, com a lista das imagens que ele usa. Cada demonstração é uma imagem na largura
de um celular, desenhada pelo próprio app de revisão e sem botões. Há três exceções. Uma captura de tela vai como o
arquivo original, antes e depois. Uma gravação vai como o arquivo de vídeo, com um quadro do antes e um do depois. Um
conteúdo longo demais é cortado, e a imagem diz que foi cortada. Os arquivos ficam na pasta local do Lastro, fora do git.
O desenho usa um navegador já instalado na máquina (Chrome, Edge ou Chromium), e o Lastro não instala nenhum. Sem
navegador, o comando ainda entrega o documento, os links e os arquivos originais, e diz por que faltam as imagens.

## O link da revisão no título de cada intent

No documento, o título de cada intent é o link que abre aquela intent no app de revisão, e o topo traz o link da página da
proposta. O link usa o servidor persistente quando ele está rodando e, senão, o que `lastro ui` inicia. Cada máquina
pode configurar, fora dos arquivos versionados, o endereço pelo qual o app é alcançado de fora, como o de uma rede
privada, e os links passam a usá-lo. Sem essa configuração, o link é o do próprio computador, e o documento avisa uma vez,
no topo, que os links só abrem nele. O Lastro não cria essa rede nem abre o servidor para fora: ele continua atendendo só
em 127.0.0.1.

## Um documento por proposta, sempre atualizado

Quando uma proposta espera revisão e as demonstrações estão construídas, o plugin pede ao agente que publique o documento
com a ferramenta de documentos do seu app, como os documentos do Claude, e que mande o link dele na conversa, além de
abrir o app de revisão como hoje. O agente registra o endereço do documento no Lastro, e a proposta fica com esse único
documento do começo ao fim. Sempre que algo nele muda, como o texto ou o estado de uma intent, uma demonstração, uma
decisão, as provas derivadas ou o resultado delas, o plugin pede ao agente que atualize o mesmo documento, no mesmo
endereço, em vez de criar outro. Se nada mudou, não pede nada. Se o agente não tem ferramenta de documentos, ele publica
a revisão em texto na conversa, com os links e com as imagens que conseguir enviar.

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

- **I-01** add `F-share-the-review-in-the-chat`, modify `F-run-pipeline-from-cli` (approved): Um comando novo, lastro share <P>, gera um documento por proposta, para qualquer agente, script ou CI publicar: a situação, as decisões abertas e todas as intents, cada uma com o antes e o depois, as provas que substitui, as demonstrações em imagens que o leitor abre e fecha e, depois de derivadas, as suas provas com o resultado. Sem navegador instalado, o documento sai sem as imagens desenhadas e diz por quê.
- **I-02** add `F-share-the-review-in-the-chat` (approved): No documento, o título de cada intent é o link que a abre no app de revisão. Uma máquina pode configurar o endereço pelo qual o app é alcançado de fora, e então o link abre também no celular; sem isso, o link é o do computador, e o topo do documento avisa que só abre nele. O servidor continua atendendo só em 127.0.0.1.
- **I-03** modify `F-review-intents-like-a-pull-request` (approved): Com as demonstrações construídas, o plugin pede ao agente que publique o documento com a ferramenta de documentos do seu app e mande o link na conversa, além de abrir o app como hoje. A proposta fica com esse único documento: quando uma intent, uma demonstração, uma decisão, uma prova ou um resultado muda, o agente atualiza o mesmo, no mesmo endereço. Sem ferramenta de documentos, a revisão sai em texto na conversa.
- **I-04** add `F-share-the-review-in-the-chat`, modify `F-review-intents-like-a-pull-request` (approved): Sempre que o agente cita uma intent na conversa, a mensagem traz o nome dela, o que ela muda, com o antes e o depois, e o link; um id sozinho nunca basta. lastro share <P> --intents entrega esse resumo pronto, para intents em qualquer estado, com o antes e o depois de uma mudança inesperada que espera aceite.
- **I-05** modify `F-review-intents-like-a-pull-request`, modify `F-review-intents` (approved): O revisor pode aprovar, pedir mudanças, rejeitar ou responder uma decisão na conversa. Só vale quando ele cita a intent ou a decisão, ou diz que aprova tudo, e a frase exata fica guardada com a ação e aparece no app. O plugin confere se a frase está numa mensagem recebida depois que a versão atual foi publicada: se está, grava sem outro pedido de permissão; se não está, pede a permissão, em qualquer shell. Isso impede o agente de inventar a frase, mas não prova quem a escreveu.

## Applied

- add `F-share-the-review-in-the-chat`
- modify `F-run-pipeline-from-cli`
- modify `F-review-intents-like-a-pull-request`
- modify `F-review-intents`

Proofs:

- `P-um-documento-com-a-situacao.F-share-the-review-in-the-chat`
- `P-toda-intent-com-antes-e-depois.F-share-the-review-in-the-chat`
- `P-decisoes-abertas-e-provas-substituidas.F-share-the-review-in-the-chat`
- `P-provas-com-o-resultado.F-share-the-review-in-the-chat`
- `P-cada-demonstracao-vira-imagem.F-share-the-review-in-the-chat`
- `P-demonstracoes-abrem-e-fecham.F-share-the-review-in-the-chat`
- `P-originais-vao-como-arquivos.F-share-the-review-in-the-chat`
- `P-sem-navegador-diz-por-que.F-share-the-review-in-the-chat`
- `P-conteudo-longo-cortado-com-aviso.F-share-the-review-in-the-chat`
- `P-clis-conhecem-share.F-run-pipeline-from-cli`
- `P-link-abre-a-intent.F-share-the-review-in-the-chat`
- `P-endereco-de-fora-ou-aviso.F-share-the-review-in-the-chat`
- `P-servidor-so-em-127-0-0-1.F-share-the-review-in-the-chat`
- `P-pede-o-documento-novo-ou-mudado.F-review-intents-like-a-pull-request`
- `P-o-mesmo-documento-sempre.F-review-intents-like-a-pull-request`
- `P-link-na-conversa-e-texto-de-reserva.F-review-intents-like-a-pull-request`
- `P-app-aberto-e-agente-espera.F-review-intents-like-a-pull-request`
- `P-resumo-em-qualquer-estado.F-share-the-review-in-the-chat`
- `P-resumo-mostra-mudanca-inesperada.F-share-the-review-in-the-chat`
- `P-id-sozinho-nunca-basta.F-review-intents-like-a-pull-request`
- `P-frase-conferida-grava-sem-pedido.F-review-intents-like-a-pull-request`
- `P-sem-conferir-pede-permissao.F-review-intents-like-a-pull-request`
- `P-resposta-so-vale-citando.F-review-intents`
- `P-frase-guardada-e-no-app.F-review-intents`

Replaced:

- `P-agent-waits-instead-of-asking.F-review-intents-like-a-pull-request`
- `P-claude-code-asks.F-review-intents-like-a-pull-request`
