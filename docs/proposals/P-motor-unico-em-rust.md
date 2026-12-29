# Um motor de prova único, em Rust, que escolhe a melhor tecnologia

Hoje dois motores conferem cada prova: um em cada SDK (TypeScript, Go e .NET) e o prover em Rust. Passa a existir um só, o motor Rust, que recebe a prova e a tabela do que o código real fez, escolhe entre as tecnologias disponíveis a que melhor decide aquela prova e diz qual usou. O resto do Lastro também passa a ser escrito uma vez só, em Rust: os SDKs continuam existindo, como cascas finas de cada linguagem, e as telas continuam em TypeScript.

## Um só motor

O motor Rust dá todos os vereditos: cláusulas, cenários, máquinas de estados, vacuidade, mutantes e contradições. Os SDKs rodam o código real, entregam as entradas e as saídas ao motor e mostram o que ele responde. Eles não têm mais um motor próprio, e a comparação entre dois motores deixa de existir, junto com o campo que dizia se eles concordavam. Os três dão o mesmo relatório para a mesma prova.

Sem o motor, prove e regress param com um erro. Eles não provam nada sem ele.

## Os SDKs são cascas finas

Os SDKs de TypeScript, .NET e Go continuam existindo. Com eles, uma aplicação chama a derivação, gera as provas em LSL e as executa de dentro do próprio código, sem ter código Rust.

O que hoje está escrito três vezes passa a existir uma vez só, em Rust: propostas, revisão, derivação, validação da LSL, hashes, recibos, configuração, notação das provas e instruções para a IA. Em cada SDK fica só o que é da linguagem: os tipos e as funções que a aplicação chama, a execução do código da aplicação e a chamada ao modelo de IA que a aplicação escolheu.

Os arquivos, os hashes e as aprovações que já existem continuam valendo.

## Um só CLI

O CLI também passa a ser um só programa, escrito em Rust. O npm, o NuGet e o módulo Go instalam esse mesmo programa, com os mesmos comandos, argumentos e saídas de hoje. Para provar código em TypeScript, .NET ou Go, ele inicia um pequeno executor do SDK daquela linguagem, que carrega o código, recebe uma entrada por linha e devolve uma saída por linha.

O próprio CLI serve a tela de revisão, que continua escrita em TypeScript. Go e .NET deixam de precisar do Node para abri-la.

## Ninguém precisa instalar o Rust

Os pacotes do npm, do NuGet e do Go trazem o motor já compilado para Windows, Linux e macOS. A aplicação não precisa do Rust nem compila nada. Numa plataforma sem motor pronto, o erro diz qual é a plataforma.

## Uma prova dentro de um teste

Um teste da aplicação, em qualquer framework de testes, pode chamar o SDK com o identificador de uma prova, ou de uma feature inteira, e a função que ele quer conferir. O motor confere a função contra a prova guardada em `docs/features/`. O teste passa quando a prova é provada ou evidenciada, e falha com o contraexemplo quando ela é violada. Uma prova que não pôde rodar nunca conta como aprovada. Isso não muda nenhum arquivo do Lastro.

## Os testes que já existem alimentam as provas

A aplicação pode entregar ao Lastro os casos que os seus testes unitários e de integração já usam, e a função que prepara o ambiente de um teste de integração pode ser o código sob prova.

- Quando o motor confere todas as entradas do domínio, os casos não mudam nada: eles já estão entre elas.
- Quando ele confere por amostras, os casos entram antes das amostras sorteadas.
- Quando rodar o código é caro demais, a aplicação pode pedir para conferir só os casos. A prova fica evidenciada, e nunca provada, e o relatório diz quantos casos foram usados.

Um caso que não cabe no modelo é recusado com um erro que diz qual é.

## Uma entrada que falhou nunca vira prova

Uma prova só é provada quando toda entrada do domínio tem uma saída válida do código. Se o código lança um erro ou devolve uma saída fora do domínio numa entrada, a prova é violada, com essa entrada como contraexemplo. Se o código diz que não pode rodar nesta máquina, a prova fica como não executada. Isso resolve a issue 125.

## O motor escolhe a tecnologia

- **Enumeração em Rust**, quando o domínio tem até 100.000 entradas: confere todas.
- **Z3**, quando o domínio é maior que isso ou infinito e o modelo define em LSL as próprias saídas, ou as transições de uma máquina de estados.
- **cvc5**, quando o Z3 não decide, ou quando a prova usa textos.
- **Lean 4**, quando nenhum dos dois decide, ou quando a prova precisa de indução. A IA que deriva a prova escreve a demonstração em Lean, e o núcleo do Lean a confere. Uma demonstração incompleta ou que acrescenta axiomas é recusada.

Quando o Z3 e o cvc5 respondem coisas opostas para a mesma prova, ela não passa, e o relatório mostra as duas respostas.

Quando nenhuma tecnologia decide, vale a amostragem com semente fixa, como hoje, e a prova fica evidenciada.

O relatório e o recibo dizem, para cada prova, qual tecnologia decidiu e por que as anteriores não serviram.

## O que essas tecnologias provam

Z3, cvc5 e Lean provam o modelo escrito em LSL, e não o código. Depois disso, o motor confere o código real contra o modelo. Quando essa conferência cobre todos os casos, como todos os pares de estado e evento de uma máquina de estados, a prova é provada. Quando ela só cabe em amostras, a prova continua evidenciada, e nunca provada, com uma nota de que o modelo foi provado e por qual tecnologia.

## Instalar as tecnologias

Z3, cvc5 e Lean são obrigatórios, e `lastro init` os instala ao iniciar o Lastro num repositório. Ele baixa de cada projeto oficial a versão exata que a versão do Lastro fixa e confere o arquivo antes de usá-lo.

A instalação fica fora do repositório, uma vez por máquina e por versão, e todos os repositórios e worktrees usam a mesma cópia. Num clone novo ou no CI, rodar `lastro init` de novo instala o que falta, sem mudar os arquivos do repositório. Se um download falha, o comando termina com erro e diz qual foi.

Se uma das três falta, prove e regress param com um erro que pede para rodar `lastro init`, e nada é provado. Nenhuma delas pode ser desligada nem trocada por outra versão, e a chave `smt` sai do `.lastro.yaml`. Assim, a mesma prova é decidida do mesmo jeito em toda máquina. No navegador, que não roda programas, só a enumeração está disponível.

## A LSL continua e cresce

As provas continuam escritas em LSL, e o motor traduz a LSL para SMT-LIB e para Lean. Quem escreve, revisa ou guarda uma prova lida com uma linguagem só, a LSL, em todo o Lastro: no CLI, nos SDKs, nos arquivos e na tela de revisão. Só o motor traduz.

A LSL ganha o que falta para usar bem essas tecnologias:

- **Números**: divisão inteira e resto, e números decimais exatos, sem arredondamento. Dividir por zero é um erro, e não um valor.
- **Textos**: tamanho, juntar, pegar um trecho, começa com, termina com e contém.
- **Listas**: entradas e saídas podem ser listas de um tipo só, com tamanho máximo opcional, e a LSL lê o tamanho, um item e se um valor está na lista.
- **Para todo e existe**: uma condição pode valer para todo item, ou para algum item, de uma lista ou de um intervalo de inteiros.
- **Definições recursivas**: uma definição pode chamar a si mesma quando um argumento inteiro ou uma lista diminui a cada chamada, o que permite provas por indução.

Uma lista com tamanho máximo e itens finitos é um domínio finito, e pode ser enumerada. Uma lista sem tamanho máximo, um texto livre e um decimal não são, e vão para as outras tecnologias.

O motor Rust sabe avaliar toda construção da LSL sobre valores concretos. Quando uma tecnologia não sabe expressar uma construção, o motor passa para a próxima e diz no relatório qual construção foi. Uma construção nova só entra na LSL quando o motor sabe avaliá-la e traduzi-la para pelo menos uma tecnologia.

As provas que já existem não mudam: a mesma expressão tem o mesmo hash e o mesmo veredito. A notação legível mostra as construções novas nos três SDKs.

## Perguntas em aberto

Quando a condição de uma cláusula já exclui a entrada em que o código falhou, essa falha também viola a cláusula?

Hoje a conferência por dois motores independentes pega erros do próprio motor. Com um motor só, essa proteção acaba na enumeração. O que fica no lugar dela?

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-prove-with-one-rust-engine`, remove `F-cross-check-with-rust-prover`, modify `F-catch-vacuous-and-weak-clauses`, modify `F-return-contradictions-as-decisions`, modify `F-use-sdk-in-typescript-dotnet-go`, modify `F-render-receipt`, modify `F-explore-in-sandbox` (approved): O motor Rust dá todos os vereditos, e os SDKs só rodam o código real e mostram a resposta. Saem os motores de TypeScript, Go e .NET, a comparação entre os dois motores e o campo que dizia se eles concordavam. Sem o motor, prove e regress param com erro, em vez de seguir com um aviso.
- **I-02** modify `F-prove-exhaustively`, modify `F-find-counterexamples` (approved): Se o código lança um erro ou devolve uma saída fora do domínio, a prova é violada, com essa entrada como contraexemplo. Hoje a entrada é descartada e a prova pode sair provada sem ela (issue 125). Quando o código diz que não pode rodar nesta máquina, a prova fica como não executada. Algumas provas que passam hoje podem deixar de passar.
- **I-03** add `F-choose-proof-technology`, modify `F-render-receipt` (approved): Até 100.000 entradas, o motor enumera em Rust. Acima disso ou sem limite, tenta o Z3; se ele não decide ou há textos, o cvc5; se nenhum decide ou é preciso indução, o Lean 4; e, no fim, amostras. Se Z3 e cvc5 se contradizem, a prova não passa. O relatório e o recibo dizem quem decidiu e por que os anteriores não serviram. Hoje nenhum dos 285 modelos deste repositório passa de 100.000 entradas, então aqui o ganho vem quando houver modelos maiores.
- **I-04** add `F-choose-proof-technology`, modify `F-evidence-by-sampling` (approved): Z3, cvc5 e Lean provam o modelo em LSL, não o código. O motor ainda compara o código com o modelo: se a comparação cobre todos os casos, a prova é provada; se só cabe em amostras, continua evidenciada, com a nota de que o modelo foi provado e por quem.
- **I-05** add `F-choose-proof-technology`, modify `F-derive-proof-plan` (approved): Quando a prova vai para o Lean 4, a IA que deriva as provas escreve a demonstração, e o núcleo do Lean a confere. Uma demonstração incompleta ou que acrescenta axiomas é recusada, então um erro da IA não vira prova.
- **I-06** add `F-choose-proof-technology`, modify `F-run-pipeline-from-cli`, modify `F-configure-project` (approved): lastro init baixa e instala o Z3, o cvc5 e o Lean 4, nas versões exatas que o Lastro fixa, uma vez por máquina, fora do repositório. Se um falta, prove e regress param e pedem para rodar lastro init; nenhum pode ser desligado, e a chave smt sai do .lastro.yaml. Assim, a mesma prova é decidida do mesmo jeito em toda máquina. Em troca, a primeira instalação baixa cerca de 770 MB, quase tudo do Lean, e o CI também precisa instalar ou guardar em cache. No navegador só há enumeração.
- **I-07** modify `F-write-specs-in-lsl` (approved): As provas continuam escritas em LSL, e o motor as traduz para SMT-LIB (Z3 e cvc5) e para Lean. As provas que já existem mantêm o hash e o veredito. O Rattle fica de fora: ele só verifica programas escritos em Rattle.
- **I-08** modify `F-write-specs-in-lsl`, modify `F-declare-proof-model`, modify `F-read-proofs-as-rules`, add `F-choose-proof-technology` (approved): A LSL ganha divisão inteira, resto e decimais exatos; operações com textos; listas; condições para todo item ou para algum item; e definições recursivas. O motor avalia todas sobre valores concretos e, quando uma tecnologia não sabe expressar uma delas, passa para a próxima e diz qual foi. Uma construção nova só entra quando o motor sabe avaliá-la e traduzi-la para pelo menos uma tecnologia.
- **I-09** modify `F-use-sdk-in-typescript-dotnet-go` (approved): Os SDKs de TypeScript, .NET e Go continuam, para a aplicação derivar, gerar e rodar provas de dentro do próprio código. O que hoje está escrito três vezes (propostas, revisão, derivação, hashes, recibos, configuração, notação, instruções para a IA) passa a existir uma vez, em Rust. Em cada SDK ficam os tipos e funções da linguagem, a execução do código da aplicação e a chamada à IA escolhida. Os hashes e as aprovações de hoje continuam valendo. É a maior mudança da proposta: hoje há cerca de 42,7 mil linhas nos SDKs e 1,3 mil em Rust, sem contar os testes.
- **I-10** modify `F-run-pipeline-from-cli`, modify `F-prove-code-in-any-language`, modify `F-serve-review-ui` (approved): O npm, o NuGet e o módulo Go passam a instalar o mesmo programa, com os comandos, argumentos e saídas de hoje. Para provar código em TypeScript, .NET ou Go, ele inicia um pequeno executor do SDK daquela linguagem. O CLI também serve a tela de revisão, que continua em TypeScript, então Go e .NET não precisam mais do Node para abri-la. Quatro provas que descrevem o caminho pelo Node são substituídas.
- **I-11** add `F-prove-with-one-rust-engine` (approved): Os pacotes do npm, do NuGet e do Go trazem o motor já compilado para Windows, Linux e macOS. Quem usa o Lastro instala só o SDK, sem Rust e sem compilar nada. Em troca, os pacotes ficam maiores e cada versão precisa ser compilada para as três plataformas antes de sair. Numa plataforma sem motor pronto, o erro diz qual é.
- **I-12** add `F-check-a-proof-in-an-app-test` (approved): Um teste, em qualquer framework, chama o SDK com o identificador de uma prova (ou de uma feature inteira) e a função a conferir. Ele passa quando a prova é provada ou evidenciada, e falha com o contraexemplo quando ela é violada. Uma prova que não pôde rodar nunca conta como aprovada. Nenhum arquivo do Lastro muda.
- **I-13** add `F-feed-proofs-with-test-cases`, modify `F-evidence-by-sampling` (approved): A aplicação entrega ao Lastro os casos que os seus testes unitários e de integração já usam, e a função que prepara o ambiente de um teste de integração pode ser o código sob prova. Na conferência por amostras, os casos entram antes das sorteadas. Se rodar o código é caro demais, dá para conferir só os casos: a prova fica evidenciada, nunca provada, e o relatório diz quantos casos foram usados.

## Applied

- add `F-prove-with-one-rust-engine`
- remove `F-cross-check-with-rust-prover`
- modify `F-catch-vacuous-and-weak-clauses`
- modify `F-return-contradictions-as-decisions`
- modify `F-use-sdk-in-typescript-dotnet-go`
- modify `F-render-receipt`
- modify `F-explore-in-sandbox`
- modify `F-prove-exhaustively`
- modify `F-find-counterexamples`
- add `F-choose-proof-technology`
- modify `F-evidence-by-sampling`
- modify `F-derive-proof-plan`
- modify `F-run-pipeline-from-cli`
- modify `F-configure-project`
- modify `F-write-specs-in-lsl`
- modify `F-declare-proof-model`
- modify `F-read-proofs-as-rules`
- modify `F-prove-code-in-any-language`
- modify `F-serve-review-ui`
- add `F-check-a-proof-in-an-app-test`
- add `F-feed-proofs-with-test-cases`

Proofs:

- `P-every-verdict-from-rust.F-prove-with-one-rust-engine`
- `P-proved-only-with-every-input.F-prove-with-one-rust-engine`
- `P-stops-without-the-engine.F-prove-with-one-rust-engine`
- `P-no-second-engine-to-compare.F-cross-check-with-rust-prover`
- `P-weak-has-no-evidence.F-catch-vacuous-and-weak-clauses`
- `P-same-conflicts-in-every-sdk.F-return-contradictions-as-decisions`
- `P-same-report-in-every-sdk.F-use-sdk-in-typescript-dotnet-go`
- `P-receipt-shows-what-was-checked.F-render-receipt`
- `P-sandbox-shows-one-engine.F-explore-in-sandbox`
- `P-bad-run-is-never-proved.F-prove-exhaustively`
- `P-setup-error-is-not-run.F-prove-exhaustively`
- `P-bad-run-is-the-counterexample.F-find-counterexamples`
- `P-small-spaces-are-enumerated.F-choose-proof-technology`
- `P-z3-decides-first.F-choose-proof-technology`
- `P-cvc5-takes-texts-and-what-z3-leaves.F-choose-proof-technology`
- `P-lean-takes-induction-and-the-rest.F-choose-proof-technology`
- `P-samples-come-last.F-choose-proof-technology`
- `P-disagreement-never-passes.F-choose-proof-technology`
- `P-report-says-why.F-choose-proof-technology`
- `P-receipt-names-the-technology.F-render-receipt`
- `P-proved-needs-the-code-to-follow.F-choose-proof-technology`
- `P-model-proved-code-sampled.F-evidence-by-sampling`
- `P-lean-accepts-only-complete-proofs.F-choose-proof-technology`
- `P-lean-proof-is-kept.F-derive-proof-plan`
- `P-nothing-proved-without-the-tools.F-choose-proof-technology`
- `P-init-installs-what-is-missing.F-run-pipeline-from-cli`
- `P-failed-download-fails-init.F-run-pipeline-from-cli`
- `P-init-again-keeps-versioned-files.F-run-pipeline-from-cli`
- `P-smt-key-is-gone.F-configure-project`
- `P-lsl-becomes-smt-and-lean.F-write-specs-in-lsl`
- `P-old-proofs-stay-the-same.F-write-specs-in-lsl`
- `P-new-constructs-run-and-translate.F-write-specs-in-lsl`
- `P-division-is-exact.F-write-specs-in-lsl`
- `P-bounded-lists-are-finite.F-declare-proof-model`
- `P-new-constructs-read-the-same.F-read-proofs-as-rules`
- `P-unsupported-construct-is-named.F-choose-proof-technology`
- `P-one-copy-in-rust.F-use-sdk-in-typescript-dotnet-go`
- `P-old-workspaces-stay-valid.F-use-sdk-in-typescript-dotnet-go`
- `P-same-program-in-every-package.F-run-pipeline-from-cli`
- `P-runner-per-language.F-prove-code-in-any-language`
- `P-review-opens-without-node.F-serve-review-ui`
- `P-engine-comes-ready.F-prove-with-one-rust-engine`
- `P-passes-only-when-proved-or-evidenced.F-check-a-proof-in-an-app-test`
- `P-failure-shows-why.F-check-a-proof-in-an-app-test`
- `P-cases-alone-never-prove.F-feed-proofs-with-test-cases`
- `P-case-outside-the-model-is-refused.F-feed-proofs-with-test-cases`
- `P-every-input-ignores-the-cases.F-feed-proofs-with-test-cases`
- `P-cases-before-samples.F-evidence-by-sampling`

Replaced:

- `P-correct-code-proved-by-both.F-cross-check-with-rust-prover`
- `P-coverage-complete-rule.F-cross-check-with-rust-prover`
- `P-dotnet-ui-args-arrive-whole.F-serve-review-ui`
- `P-dotnet-ui-same-answer.F-serve-review-ui`
- `P-go-ui-args-arrive-whole.F-serve-review-ui`
- `P-i-12-correct-code-proved-by-both.F-explore-in-sandbox`
- `P-invalid-runs-noted.F-prove-exhaustively`
- `P-loader-loads-present-wasm.F-cross-check-with-rust-prover`
- `P-loader-names-missing-wasm.F-cross-check-with-rust-prover`
- `P-no-warning-with-prover.F-cross-check-with-rust-prover`
- `P-ok-needs-both-engines.F-cross-check-with-rust-prover`
- `P-other-clis-through-node.F-serve-review-ui`
- `P-ports-quiet-with-prover.F-cross-check-with-rust-prover`
- `P-ports-warn-without-prover.F-cross-check-with-rust-prover`
- `P-proved-needs-complete-coverage.F-cross-check-with-rust-prover`
- `P-table-digest.F-cross-check-with-rust-prover`
- `P-warning-out-of-stream.F-cross-check-with-rust-prover`
- `P-warns-without-prover.F-cross-check-with-rust-prover`
- `P-weak.F-catch-vacuous-and-weak-clauses`
