# Compor cada demonstração conforme o seu tipo

Hoje o app de revisão só compõe de verdade as capturas de tela e as gravações: elas aparecem antes e depois, com
slider e onion skin. Os outros tipos chegam como arquivos de texto e são mostrados como texto. Fluxograma, Sequência e
Máquina de estados aparecem como o código Mermaid cru. Dados, Contrato da API e Terminal aparecem como dois blocos de
texto lado a lado ou como um diff de linhas. Exemplos só mostram a tabela na visualização "Linhas que mudam"; em "Lado a
lado" aparece "Nada deste lado". Quem revisa precisa ler código para entender um fluxo ou uma mudança de dados, que é
justamente o que a demonstração deveria evitar. Esta mudança compõe cada tipo de demonstração com a forma que lhe
convém, sem mudar os arquivos que o `lastro demonstrate` guarda nem os guias que dizem como construí-los.

## Diagramas

Fluxograma, Sequência e Máquina de estados são desenhados a partir do seu arquivo Mermaid, com a biblioteca Mermaid
empacotada no app de revisão. Ela só é carregada quando uma aba de diagrama abre, nada é buscado da rede, e o desenho
segue o tema claro ou escuro do app.

- Lado a lado mostra os dois desenhos, o antes e o depois.
- Unificado mostra um único desenho, o do depois, com os nós e as ligações que entraram marcados em verde e os que
  saíram mostrados em vermelho tracejado. O que entrou e saiu vem da comparação dos nós e ligações dos dois arquivos,
  pelos seus nomes.
- Depois mostra só o desenho do depois.
- Código mostra o texto Mermaid com o diff de linhas, que é a visualização unificada de hoje.

Um diagrama pode ser explorado no visualizador, como as capturas de tela. Um arquivo que o Mermaid não consegue
desenhar mostra o erro e o texto do arquivo, nunca uma área em branco. Uma demonstração de um lado só (antes de uma
feature adicionada, por exemplo) mostra o desenho que existe e diz que o outro lado não existe.

## Dados

Uma demonstração de Dados em JSON aparece como uma árvore, com objetos e listas que se abrem e fecham. A visualização
Diferenças, a primeira, compara os dois lados pelo caminho de cada valor: um campo que entrou aparece em verde, um que
saiu em vermelho, um valor que mudou mostra o valor antigo riscado e o novo ao lado, e os trechos que não mudaram ficam
fechados com o número de campos que escondem. Um arquivo CSV aparece como uma tabela, com as linhas e células que
mudaram marcadas. As visualizações Lado a lado (as duas árvores) e Texto (o diff de linhas de hoje) continuam
disponíveis.

## Contrato da API

Uma demonstração de Contrato da API mostra a requisição como um cabeçalho: o método, o caminho e o status da
resposta, marcando o que mudou entre o antes e o depois. O corpo, quando é JSON, aparece com a mesma comparação por
caminho dos Dados. A visualização Texto mostra o arquivo como hoje.

## Terminal

Uma demonstração de Terminal aparece como um terminal: fundo escuro, fonte monoespaçada, a linha de comando (a que
começa com `$`) destacada da saída. Na visualização Unificado as linhas de saída que entraram e saíram ficam marcadas
dentro do terminal; Lado a lado mostra os dois terminais.

## Exemplos

Uma demonstração de Exemplos abre direto na tabela, com as colunas Entrada, Antes e Depois. A visualização "Linhas que
mudam" continua a primeira e mostra só as linhas que mudam, com a opção de mostrar as linhas em volta. "Lado a lado",
que hoje não mostra nada, dá lugar a "Todas as linhas": a tabela inteira, com as linhas que mudam marcadas.

## Onde fica

Cada forma de compor é um componente do kit `@lastro/ui`, ao lado do comparador de hoje, e o app de revisão só escolhe
qual usar conforme o tipo da demonstração. O guia `D-data.md` deixa de dizer que o visualizador compara os arquivos
linha por linha e passa a dizer que compara pelo caminho de cada valor, e a documentação para desenvolvedores
(apps/docs) descreve as visualizações de cada tipo.

## Testes

Testes Playwright do app de revisão, no workspace de fixture, cobrem cada tipo: um fluxograma, uma sequência e uma
máquina de estados viram um desenho com os seus nós; o Unificado de um diagrama marca o nó que entrou e o que saiu; um
arquivo Mermaid inválido mostra o erro e o texto; os Dados marcam um campo que entrou, um que saiu e um que mudou, e um
CSV vira tabela; o Contrato da API mostra o método, o caminho e o status; o Terminal destaca a linha de comando e as
linhas que mudaram; os Exemplos abrem na tabela e "Todas as linhas" mostra a tabela inteira. Nenhum teste guarda
capturas de tela.

## A intent na revisão

Hoje, ao selecionar uma intent na aba Mudanças, quase tudo aparece duas vezes. O card de cima traz o nome, os kinds, a
frase da feature antes e depois e, abaixo dela, as palavras da prosa de onde a intent veio, que repetem a mesma frase.
Abaixo das demonstrações vem um quadro de comportamento que diz que a figura aparece depois que as provas forem
derivadas e repete a descrição inteira da feature antes e depois, que a visão da feature já mostra. Por fim, um segundo
card repete a intent, com a sua descrição e a mesma citação, e só ele tem os botões de aprovar.

A intent selecionada passa a ser um único card. No topo, o nome da intent, as etiquetas dos seus kinds e o id num
pequeno selo no canto. Depois, a frase da feature que a intent muda, com um seletor Antes, Depois e Diferenças, que abre
em Diferenças. Depois, as demonstrações da intent, em abas, dentro do mesmo card e na largura inteira dele. No rodapé do
card, as aprovações e as ações Comentar, Corrigir, Pedir mudanças, Aprovar e Rejeitar, e a Próxima intent. Abaixo do
card não há mais nada.

O card não mostra as palavras da prosa de onde a intent veio, nem a descrição da intent, nem o quadro de comportamento,
nem a descrição inteira da feature. A citação continua guardada na proposta e marcada na aba Provas, e a descrição
continua sendo o texto que Corrigir edita.

As seções do card (cabeçalho, frase, demonstrações e rodapé) são separadas por divisórias, com o mesmo espaço interno
em todas, e os títulos de seção seguem a escala de tipos do kit.

Testes Playwright cobrem o card único, o seletor da frase, a falta da citação, da descrição e do quadro de
comportamento, e as ações no rodapé do card.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P30

## Intents

- **I1** modify `demonstrate-each-intent` (approved): O seletor de visualizações passa a oferecer, para cada tipo de demonstração, as visualizações que fazem sentido nele, com a primeira aberta por padrão: diagramas ganham código, Dados e Contrato da API ganham diferenças e texto, Exemplos trocam lado a lado por todas as linhas.
- **I2** modify `demonstrate-each-intent` (approved): Fluxograma, Sequência e Máquina de estados deixam de aparecer como texto Mermaid e passam a ser desenhados com a biblioteca Mermaid empacotada no app, carregada só quando uma aba de diagrama abre, sem rede e no tema do app.
- **I3** modify `demonstrate-each-intent` (approved): O unificado de um diagrama mostra o desenho do depois, com nós e ligações que entraram em verde e os que saíram em vermelho tracejado, pela comparação dos nomes nos dois arquivos; o diff de linhas do texto fica na visualização código.
- **I4** modify `demonstrate-each-intent` (approved): Um arquivo Mermaid que não pode ser desenhado mostra o erro e o texto, nunca uma área em branco; um diagrama com um lado só mostra o desenho que existe e diz que o outro lado não existe.
- **I5** modify `demonstrate-each-intent` (approved): Dados em JSON aparecem como uma árvore que abre e fecha, e a visualização diferenças compara os lados pelo caminho de cada valor: campo que entrou em verde, que saiu em vermelho, valor que mudou com o antigo riscado ao lado do novo, trechos iguais fechados com a contagem.
- **I6** modify `demonstrate-each-intent` (approved): Um arquivo CSV de Dados aparece como uma tabela, com as linhas e células que mudaram marcadas.
- **I7** modify `demonstrate-each-intent` (approved): Um Contrato da API mostra método, caminho e status como cabeçalho, marcando o que mudou, e compara o corpo em JSON por caminho como os Dados.
- **I8** modify `demonstrate-each-intent` (approved): Um Terminal aparece com fundo escuro e fonte monoespaçada, com a linha de comando destacada da saída, e no unificado as linhas de saída que entraram e saíram ficam marcadas dentro do terminal.
- **I9** modify `demonstrate-each-intent` (approved): Exemplos abrem direto na tabela de Entrada, Antes e Depois; linhas que mudam continua a primeira, e lado a lado, que não mostrava nada, dá lugar a todas as linhas, com a tabela inteira e as linhas que mudam marcadas.
- **I10** modify `demonstrate-each-intent` (approved): Cada forma de compor uma demonstração vira um componente do kit @lastro/ui, ao lado do comparador, e o app de revisão só escolhe qual usar pelo tipo.
- **I11** modify `demonstrate-each-intent` (approved): O guia D-data.md passa a dizer que o visualizador compara pelo caminho de cada valor, e a documentação para desenvolvedores descreve as visualizações de cada tipo.
- **I12** modify `demonstrate-each-intent` (approved): Testes Playwright no workspace de fixture cobrem o desenho de cada diagrama, o unificado, o Mermaid inválido, as diferenças de Dados e o CSV, o cabeçalho da API, o Terminal e os Exemplos em todas as linhas, sem guardar capturas de tela.
- **I13** modify `review-the-features-a-proposal-changes` (approved): Ao selecionar uma intent aparece um só card, com nome, kinds e id no topo, a frase da feature, as demonstrações em abas dentro dele e, no rodapé, as aprovações e as ações; abaixo do card não há mais nada.
- **I14** modify `review-the-features-a-proposal-changes` (approved): A frase da feature no card ganha um seletor Antes, Depois e Diferenças, que abre em Diferenças.
- **I15** modify `review-the-features-a-proposal-changes` (approved): O card deixa de mostrar a citação da prosa, a descrição da intent, o quadro de comportamento e a descrição inteira da feature; a citação continua na proposta e a descrição continua sendo o que Corrigir edita.
- **I16** modify `review-the-features-a-proposal-changes` (approved): As seções do card são separadas por divisórias com o mesmo espaço interno, e os títulos seguem a escala de tipos do kit.
- **I17** modify `review-the-features-a-proposal-changes` (approved): Testes Playwright cobrem o card único, o seletor da frase, a falta da citação, da descrição e do quadro de comportamento, e as ações no rodapé.

## Applied

- modify `demonstrate-each-intent`
- modify `review-the-features-a-proposal-changes`

Proofs:

- `screenshot-views`
- `recording-views`
- `diagram-views`
- `data-api-views`
- `terminal-views`
- `examples-views`
- `mermaid-in-kit`
- `mermaid-lazy`
- `mermaid-offline`
- `mermaid-theme`
- `kit-compositions`
- `review-picks-by-kind`
- `data-guide-path`
- `docs-views`
- `one-card`
- `card-footer-actions`
- `nothing-below`
- `no-repeated-text`
- `quote-kept`
- `card-dividers`
- `unified-marks-added`
- `unified-marks-removed`
- `unified-keeps-the-rest`
- `invalid-after-shows-error`
- `invalid-before-shows-error`
- `only-after-side`
- `only-before-side`
- `never-blank`
- `json-added`
- `json-removed`
- `json-changed`
- `json-same`
- `json-collapsed-count`
- `csv-unchanged-row`
- `csv-changed-cell`
- `csv-added-removed-row`
- `api-header-marks`
- `api-body-by-path`
- `terminal-command-line`
- `terminal-unified-marks`
- `examples-changed-rows`
- `examples-all-rows`
- `sentence-opens-on-diff`
- `sentence-diff-both`
- `sentence-before-only`
- `sentence-after-only`
- `composition-tests`
- `no-screenshots-kept`
- `card-tests`

Replaced:

- `intent-alone-tests`
