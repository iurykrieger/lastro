# As provas do próprio Lastro rodam no Windows

No Windows, 23 provas de regressão do Lastro quebram antes de conferir qualquer coisa. Alguns sujeitos das provas montam o
caminho da raiz do repositório ou do CLI a partir do endereço `file:` do próprio módulo, pegando só a parte do caminho do
endereço. No Windows essa parte é `/C:/Users/...`; o Node lê a barra inicial como a raiz do drive atual e chega em
`C:\C:\Users\...`, que não existe. Além disso, essa parte do endereço mantém os escapes de URL (um espaço vira `%20`), então
um repositório numa pasta com espaço ou acento quebra também no Linux e no macOS.

O resultado: 22 provas terminam como não executadas (o sujeito lança "Cannot find module 'C:\C:\...'" ou "scandir
'C:\C:\...'"), entre elas as de aplicar uma proposta escrevendo em docs/, de iniciar um workspace, do arquivo de prova
nomeado pelo slug e as de guardar features e propostas. Uma 23ª prova, a da notação das provas na revisão do plugin no chat,
termina como violada com um contraexemplo falso: o comando que o plugin roda para mostrar a notação falha em silêncio, e a
revisão sai sem notação nenhuma. A CI só roda em Linux, por isso nunca viu.

## A correção

Todo sujeito transforma o endereço `file:` do módulo em caminho com a conversão do próprio Node para caminhos de arquivo,
como os outros sujeitos já fazem. O caminho sai certo no Windows, sem o drive repetido, e com espaços e acentos decodificados
em qualquer sistema. Quando o sujeito monta um comando de shell com o caminho do CLI, o caminho vai entre aspas, para que uma
pasta com espaço não quebre o comando.

Nenhuma prova muda de texto nem de veredito esperado: elas voltam a rodar e a passar no Windows como passam no Linux.

## Testes

Um teste do SDK confere que nenhum sujeito do repositório (os do SDK TypeScript, os do plugin e os do app de revisão) monta
caminhos pegando a parte do caminho de um endereço `file:`, para que o erro não volte num sujeito novo. Esse teste roda em
qualquer sistema, então a CI em Linux o pega. No Windows, a regressão completa deixa de ter falhas com `C:\C:\`, e as 23
provas passam.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-keep-proofs-in-use-cases` (approved): Todo sujeito das provas do Lastro converte o endereço file: do módulo em caminho com a conversão do Node: no Windows o caminho sai sem o drive repetido (nada de C:\C:\), e em qualquer sistema espaços e acentos saem decodificados. O comando de shell montado com o caminho do CLI leva o caminho entre aspas. As 23 provas afetadas voltam a rodar e passar no Windows, sem mudar texto nem veredito esperado.
- **I-02** modify `F-keep-proofs-in-use-cases` (approved): Um teste do SDK, que roda em qualquer sistema (inclusive na CI em Linux), confere que nenhum sujeito do SDK TypeScript, do plugin ou do app de revisão monta caminhos pegando só a parte do caminho de um endereço file:.

## Applied

- modify `F-keep-proofs-in-use-cases`

Proofs:

- `P-subjects-use-file-url-to-path.F-keep-proofs-in-use-cases`
- `P-guard-test-present.F-keep-proofs-in-use-cases`
