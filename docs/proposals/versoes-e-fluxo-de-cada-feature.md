# Versões, regras e fluxo de cada feature

Hoje a página de uma feature mostra um texto longo, a lista de provas e os nomes das propostas que a mudaram. Não dá para
entender de relance o que ela faz, quais são as suas regras, como ela se liga às outras, nem o que mudou de uma proposta
para a outra. A página passa a ter abas e um seletor de versão, e cada proposta aplicada passa a guardar uma versão de cada
feature que mudou.

## A página em quatro abas

A página de uma feature tem quatro abas. Resumo, que abre primeiro, diz em uma ou duas frases o que a feature faz e para que
serve, por onde se chega a ela e quantas regras, provas e features usadas ela tem; a descrição completa fica recolhida no
fim da aba. Regras lista as regras de negócio. Fluxo mostra as etapas e as ligações com outras features. Histórico lista as
versões. O endereço da página guarda a aba, a versão e a comparação, então recarregar, compartilhar e voltar as mantêm.

## Regras

Cada regra de negócio é uma frase curta, com as provas que a garantem. Abrir uma regra mostra as suas provas, apresentadas
como no resto do app, cada uma com o resultado, e o intent de onde a regra veio. Uma regra sem prova diz "Sem prova". As
provas que não estão ligadas a nenhuma regra aparecem juntas no fim da aba, para nenhuma ficar escondida.

## Fluxo

A aba Fluxo desenha a feature como um grafo: à esquerda as features que usam esta, no centro as etapas e as decisões dela, à
direita as features que ela usa, ligadas à etapa que as chama. Cada decisão tem um caminho por resposta. Escolher uma etapa
mostra ao lado as regras dela e as provas de cada uma, e uma etapa sem prova diz isso. Clicar em outra feature abre o fluxo
dela. Em telas estreitas as etapas aparecem em lista, na ordem, com as mesmas informações.

## Quem escreve o resumo, as regras e o fluxo

O agente que extrai os intents escreve também, para cada feature que a proposta adiciona ou modifica, o resumo, as regras e o
fluxo completos de como ela fica. Cada regra cita a etapa a que pertence e os intents da proposta de onde veio. O Lastro
recusa a resposta quando uma regra cita uma etapa ou um intent que não existe, quando uma etapa leva a outra que não existe ou
quando uma feature usada não existe. Uma prova derivada de um intent passa a garantir as regras que citam esse intent.

O revisor vê isso junto com o intent: a aba Features do cartão mostra, além do trecho da descrição, as regras e as etapas que o
intent adiciona, muda ou remove. O resumo, as regras e o fluxo fazem parte do que é aprovado: se mudarem depois, os intents
daquela feature voltam para revisão.

## Uma versão por proposta aplicada

Cada proposta aplicada que adiciona ou modifica uma feature gera a versão seguinte dela, numerada a partir de 1. A versão atual é a
própria feature. Quando uma proposta a muda, o apply guarda antes a versão anterior como estava: o nome, a descrição, o resumo, as
regras, o fluxo, as provas, por onde se chega à feature, de quais features ela depende, as demonstrações, a proposta que a gerou e a
data. Uma versão guardada não muda mais. Só quando a proposta que gerou a versão atual é emendada antes do merge, e o seu apply é
desfeito, a versão guardada por ela volta a ser a atual. As versões ficam em docs/, na pasta da feature, e só o CLI as escreve.

## Seletor de versão e comparação

No topo da página, um seletor escolhe a versão, com o número e o nome da proposta que a gerou, e todas as abas passam a mostrar
a feature como era nela. A página abre na versão atual. Ao lado, Comparar com escolhe outra versão, e todas as abas mostram o que
mudou entre as duas: no Resumo, as palavras do texto; em Regras, as regras novas, as alteradas e as que saíram, e as provas que
entraram e saíram de cada uma; no Fluxo, as etapas, os caminhos e as ligações com outras features que são novos, mudaram ou
saíram, no mesmo desenho; no Histórico, as versões que ficam entre as duas. Cada aba diz no nome quanto mudou.

O Histórico lista as versões da mais nova para a mais antiga, cada uma com a data, a proposta, os intents que mudaram a feature,
quantas regras entraram e saíram e as demonstrações daquela versão. Ver o que mudou compara a versão com a anterior.

Uma proposta aberta que muda a feature também aparece no seletor, como "em revisão", com o nome dela e sem número, para comparar
o comportamento proposto com o atual antes de aprovar. A seção de mudanças propostas da página deixa de existir, porque o seletor
faz o papel dela.

## As features que já existem

Um comando do CLI, lastro bootstrap --behavior, preenche o resumo, as regras e o fluxo das features que ainda não os têm, a partir
da descrição, das provas e do código. O agente responde, o Lastro confere com as mesmas regras de uma proposta, e nada é preenchido
por cima do que já existe. Nesse preenchimento uma regra cita direto as provas que a garantem. Se esse preenchimento passa por uma
revisão antes de valer ainda não está decidido. Uma feature que ainda não foi preenchida mostra a descrição, as provas e as ligações
que já tem, e diz que o fluxo ainda não foi escrito.

Neste repositório, as versões anteriores são recuperadas uma vez do histórico do git: o nome, a descrição, as provas e as
ligações de cada uma. Resumo, regras e fluxo não existiam, então essas versões mostram o que foi guardado e dizem o que não foi.
Uma versão que o git não guardou separada, porque várias propostas foram aplicadas juntas, aparece no Histórico como não gravada e
não pode ser comparada.

As versões são as mesmas nos três SDKs e nos três CLIs, e o app de revisão só as lê.

## O que não muda

A lista de features continua como está. As demonstrações e a execução das provas não mudam. Nenhum veredito depende do resumo, das regras ou do
fluxo: eles explicam a feature, e só as provas dizem se ela está garantida.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P65

## Intents

- **I1** add `ver-cada-feature-por-versao` (proposed): A página de uma feature deixa de ser um texto longo seguido de listas e passa a ter quatro abas: Resumo, Regras, Fluxo e Histórico. O Resumo abre primeiro e diz em uma ou duas frases o que a feature faz, por onde se chega a ela e quantas regras, provas e features usadas ela tem; a descrição completa fica recolhida no fim. O endereço guarda a aba, a versão e a comparação.
- **I2** add `ver-cada-feature-por-versao` (proposed): A aba Regras lista cada regra de negócio em uma frase curta, no lugar da lista solta de provas. Abrir uma regra mostra as provas que a garantem, com o resultado de cada uma, e o intent de onde ela veio. Uma regra sem prova diz isso, e as provas sem regra aparecem juntas no fim.
- **I3** add `ver-cada-feature-por-versao` (proposed): A aba Fluxo desenha quem usa a feature, as etapas e decisões dela e as features que ela usa, ligadas à etapa que as chama. Escolher uma etapa mostra ao lado as regras e as provas dela, e uma etapa sem prova diz isso. Clicar em outra feature abre o fluxo dela. Em telas estreitas as etapas viram uma lista.
- **I4** add `descrever-regras-e-fluxo`, modify `extract-intents`, modify `store-use-cases-and-proposals` (proposed): Quem extrai os intents passa a escrever também, para cada feature adicionada ou modificada, o resumo, as regras e o fluxo de como ela fica. O Lastro recusa a resposta que cita uma etapa, um intent ou uma feature que não existe. Uma prova derivada de um intent passa a garantir as regras que citam esse intent. Nenhum veredito depende desses textos.
- **I5** modify `review-the-features-a-proposal-changes`, modify `carry-review-on-re-extraction` (proposed): A aba Features do cartão de um intent mostra, além do trecho da descrição, as regras e as etapas que ele adiciona, muda ou remove. Elas fazem parte do que é aprovado: se o resumo, as regras ou o fluxo de uma feature mudarem depois, os intents daquela feature voltam para revisão.
- **I6** add `guardar-versoes-de-cada-feature`, modify `apply-proposal`, modify `store-use-cases-and-proposals`, modify `amend-proposal-until-merged` (proposed): Hoje aplicar uma proposta substitui a feature e o estado anterior só existe no git. Passa a gerar a versão seguinte, numerada a partir de 1: antes de mudar a feature, o apply guarda a anterior como estava, com regras, fluxo, provas, ligações e demonstrações. Uma versão guardada não muda mais; só volta a ser a atual quando a proposta que a substituiu é emendada antes do merge.
- **I7** add `ver-cada-feature-por-versao` (proposed): Um seletor no topo da página escolhe a versão, e todas as abas mostram a feature como era nela. Comparar com escolhe outra versão, e cada aba mostra o que mudou entre as duas: o texto, as regras e provas, as etapas, caminhos e ligações do fluxo, e as versões entre elas. O Histórico lista as versões, com a proposta, os intents e as demonstrações de cada uma.
- **I8** add `ver-cada-feature-por-versao` (proposed): Uma proposta aberta que muda a feature aparece no seletor como "em revisão", com o nome dela e sem número, para comparar o comportamento proposto com o atual antes de aprovar. A seção Mudanças propostas da página deixa de existir.
- **I9** add `descrever-regras-e-fluxo`, add `ver-cada-feature-por-versao`, modify `run-pipeline-from-cli` (proposed): lastro bootstrap --behavior escreve o resumo, as regras e o fluxo das features que ainda não os têm, a partir da descrição, das provas e do código, sem mexer no que já existe. Até ser preenchida, uma feature mostra a descrição, as provas e as ligações que já tem e diz que o fluxo ainda não foi escrito.
- **I10** add `guardar-versoes-de-cada-feature` (proposed): Uma vez, as versões anteriores das features deste repositório são recuperadas do git: nome, descrição, provas e ligações. Elas dizem que resumo, regras e fluxo não foram guardados. Quando várias propostas foram aplicadas juntas e o git não separou uma versão, ela aparece no Histórico como não gravada e não pode ser comparada.
