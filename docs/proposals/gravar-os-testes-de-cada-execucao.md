# Gravar os testes de cada execução

Uma prova roda o código sob prova com muitas entradas, e cada entrada é um teste. Hoje o Lastro confere todos esses testes e joga fora quase tudo: a execução só guarda o veredito de cada prova e o menor contraexemplo. Quem revisa não consegue ver o que foi injetado, o que o código respondeu nem o que a regra esperava.

## Cada execução grava os seus testes

Todo `lastro prove` de uma proposta grava cada teste que rodou, das provas da proposta e das provas que as features já tinham. De cada teste ficam gravados:

- a entrada injetada, com os valores exatos que o código recebeu;
- a saída que o código devolveu, ou o erro que ele lançou, com a mensagem;
- o que o código imprimiu enquanto respondia àquela entrada, até 20 mil caracteres, com um aviso quando o texto foi cortado;
- quanto tempo ele levou, em milissegundos.

Os valores são gravados como o código os recebeu e devolveu, sem tradução e sem texto escrito por IA.

Numa prova de máquina de estados, cada passo que o código respondeu é um teste: a entrada é o estado de partida e o evento.

Quando o código sob prova roda um comando, como nas provas da CLI deste repositório, ele imprime o comando, o código de saída e o texto do comando, e assim eles ficam no teste.

Uma execução que falha também grava os testes que chegaram a rodar. Quando o resultado de uma prova é reaproveitado, os testes dela são os da execução original, com a data dela. Gravar não muda nenhum veredito, contraexemplo nem nota.

A gravação fica em `.lastro/`, fora do git. Por quantas execuções ela fica guardada é uma decisão em aberto: todas até a proposta ser aplicada, e depois só a última; só as 5 últimas; ou todas para sempre. Neste repositório, uma execução completa tem perto de 130 mil testes, algo como 25 MB.

## Cada teste mostra o esperado e o obtido

Para cada teste de uma prova, o Lastro diz se o `when` da regra valeu para aquela entrada e, para cada linha do `ensures`, o texto da linha em LSL, o valor esperado, o valor obtido e se os dois bateram.

O motor calcula o esperado a partir da regra e da entrada injetada, nunca a IA. Em `output.exit != 0`, o esperado é `≠ 0`. Em `output.verdict = "weak" exactly when input.clause = "weak"`, o esperado é `"weak"` quando a entrada é `"weak"`, e `≠ "weak"` nas outras. Numa linha que não compara uma saída com um valor, o esperado é `true` e o obtido é o resultado da linha.

O teste passa quando todas as linhas batem, e uma prova violada tem pelo menos um teste que não passa.

## Um comando mostra os testes

`lastro tests <prova>` imprime os testes gravados de uma prova: a entrada, a saída, o que foi impresso, o tempo e cada linha com o esperado e o obtido. `--run <n>` escolhe a execução, e sem ele vale a última. `--failed` mostra só os testes que não passaram. Assim o agente que implementa corrige o código olhando as mesmas saídas que o revisor vê.

Uma execução anterior a esta mudança não tem testes gravados, e o comando diz isso em vez de mostrar uma lista vazia. O comando é o mesmo nas CLIs de TypeScript, .NET e Go.

## Fora desta proposta

As telas de Provas e Execuções que mostram esses testes vêm em outra proposta, quando o desenho for aprovado. O `lastro regress`, que roda sem proposta, não grava testes. Um cenário que dirige um navegador ou um aparelho continua guardando só o resultado. O pacote de `lastro export` continua levando o que leva hoje.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P64

## Intents

- **I1** add `record-every-test`, modify `reuse-unchanged-proofs` (approved): Todo `lastro prove` de uma proposta guarda cada teste que rodou: a entrada exata, a saída ou o erro do código, o que ele imprimiu e o tempo. Nas provas da CLI deste repositório, isso inclui o comando, o código de saída e o texto que ele mostrou. Vale para os testes que passam e para os que falham. Uma prova reaproveitada traz os testes da execução original. Hoje só ficam o veredito e o menor contraexemplo. Nenhum veredito muda.
- **I2** add `compare-expected-and-obtained` (approved): Para cada teste, o motor calcula, a partir da regra e da entrada injetada, o valor esperado de cada linha do `ensures` e o põe ao lado do valor obtido, com o resultado. Hoje o Lastro só diz que a prova falhou, sem dizer qual linha nem que valor ela esperava. A IA não escreve nada disso.
- **I3** add `read-the-tests-of-a-run`, modify `run-pipeline-from-cli` (approved): `lastro tests <prova>` imprime os testes gravados, com o esperado e o obtido de cada linha. `--run <n>` escolhe a execução e `--failed` deixa só os que não passaram. Assim o agente corrige o código olhando as mesmas saídas que o revisor vê. Hoje não existe comando para isso.

## Applied

- add `record-every-test`
- modify `reuse-unchanged-proofs`
- add `compare-expected-and-obtained`
- add `read-the-tests-of-a-run`
- modify `run-pipeline-from-cli`

Proofs:

- `every-test-is-recorded`
- `recording-changes-no-verdict`
- `printed-text-of-each-input`
- `command-tests-show-the-command`
- `tests-kept-until-applied`
- `reused-proofs-bring-their-tests`
- `expected-and-obtained-of-each-line`
- `violated-proof-has-a-failing-test`
- `tests-command-picks-run-and-failures`
- `tests-command-prints-each-test`
- `usage-and-docs-list-tests`
