# Provar mais rápido: cada entrada uma vez, em paralelo e só o que mudou

Provar as 729 provas do Lastro soma cerca de 9 minutos, e quase todo esse tempo é o código sob prova rodando. Os motores gastam cerca de 3 segundos. Três mudanças cortam essa espera sem mudar o que cada veredito quer dizer.

## Cada entrada roda uma vez

Numa execução de prove ou regress, o código sob prova roda uma única vez para cada entrada distinta de um par de modelo e sujeito. A mesma tabela de entradas e saídas serve a todas as cláusulas, a todos os cenários e à conferência do prover Rust. Para um código que responde sempre igual à mesma entrada, os vereditos, os contraexemplos e as notas são os mesmos de antes. A segunda execução, que às vezes revelava um código que muda de resposta, deixa de existir.

## As provas rodam em paralelo

Pares diferentes de modelo e sujeito rodam ao mesmo tempo, em processos separados. Por padrão são metade dos núcleos da máquina, no mínimo um. A opção `--jobs <n>` de prove e regress, ou a chave `proofs.jobs` do `.lastro.yaml`, muda esse número, e a opção da linha de comando vence a chave. Com 1, tudo roda em fila, como hoje. Um número menor que 1 ou que não é inteiro é recusado com um erro que diz qual valor foi recebido.

Um sujeito que não pode dividir a máquina com outros declara `exclusive: true` no arquivo dele em docs/subjects e roda sozinho, sem nenhum outro ao mesmo tempo.

A ordem e o conteúdo do relatório não dependem do número de processos: a mesma execução com 1 ou com 8 dá o mesmo resultado, na mesma ordem.

## Só o que mudou roda de novo

Um sujeito pode declarar em `sources` os arquivos de que depende, como padrões de caminho relativos à raiz do repositório. Quando esses arquivos, o arquivo do sujeito, o modelo, as provas e a versão do motor são os mesmos da última execução em que todas as provas do par passaram, prove e regress reaproveitam o resultado em vez de rodar o código. Um sujeito sem `sources` roda sempre. Uma prova que falhou ou que não rodou nunca é reaproveitada.

O resultado reaproveitado aparece no relatório marcado como reaproveitado, com a data da execução original. A opção `--fresh` roda tudo de novo. O que se guarda para reaproveitar fica em `.lastro/`, fora do git.

O apply só aceita uma execução em que nada foi reaproveitado: se a última reaproveitou alguma prova, ele pede `prove --fresh` antes.

As CLIs de TypeScript, Go e .NET aceitam as mesmas opções e chaves e dão os mesmos resultados.

## Fora desta proposta

O tempo da IA para derivar as provas e o tempo para construir demonstrações não mudam aqui.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** add `F-run-each-input-once` (approved): Numa execução de prove ou regress, o código sob prova roda uma vez por entrada distinta de cada par de modelo e sujeito, e a mesma tabela serve às cláusulas, aos cenários e ao prover Rust. Hoje ele roda em média duas vezes por entrada. Em troca, some a segunda execução, que às vezes revelava um código que muda de resposta.
- **I-02** add `F-run-proofs-in-parallel`, modify `F-configure-project`, modify `F-run-pipeline-from-cli` (approved): Pares diferentes de modelo e sujeito rodam ao mesmo tempo, em processos separados: metade dos núcleos por padrão, ou o número de --jobs ou de proofs.jobs. Um sujeito com exclusive: true roda sozinho. O relatório sai igual e na mesma ordem com qualquer número.
- **I-03** add `F-reuse-unchanged-proofs`, modify `F-apply-proposal`, modify `F-run-pipeline-from-cli` (approved): Um sujeito que declara em sources os arquivos de que depende tem o resultado reaproveitado enquanto esses arquivos, o sujeito, o modelo, as provas e a versão do motor forem os mesmos da última execução que passou. Sem sources, roda sempre. O reaproveitado aparece marcado, com a data, e --fresh roda tudo. O risco é um sujeito esquecer um arquivo em sources: por isso o apply exige uma execução sem nada reaproveitado.

## Applied

- add `F-run-each-input-once`
- add `F-run-proofs-in-parallel`
- modify `F-configure-project`
- modify `F-run-pipeline-from-cli`
- add `F-reuse-unchanged-proofs`
- modify `F-apply-proposal`

Proofs:

- `P-code-runs-once-per-input.F-run-each-input-once`
- `P-same-report-with-one-table.F-run-each-input-once`
- `P-flag-beats-key-beats-default.F-run-proofs-in-parallel`
- `P-default-is-half-the-cores.F-run-proofs-in-parallel`
- `P-bad-number-is-refused.F-run-proofs-in-parallel`
- `P-report-ignores-the-number-of-processes.F-run-proofs-in-parallel`
- `P-exclusive-runs-alone.F-run-proofs-in-parallel`
- `P-pairs-run-at-the-same-time.F-run-proofs-in-parallel`
- `P-one-job-runs-in-line.F-run-proofs-in-parallel`
- `P-same-jobs-in-every-cli.F-run-proofs-in-parallel`
- `P-proofs-jobs-is-read-or-refused.F-configure-project`
- `P-same-jobs-key-in-every-cli.F-configure-project`
- `P-prove-and-regress-take-jobs.F-run-pipeline-from-cli`
- `P-fresh-runs-everything.F-run-pipeline-from-cli`
- `P-reuses-only-what-did-not-change.F-reuse-unchanged-proofs`
- `P-reused-is-marked-with-the-date.F-reuse-unchanged-proofs`
- `P-reuse-keeps-the-verdicts.F-reuse-unchanged-proofs`
- `P-same-reuse-in-every-cli.F-reuse-unchanged-proofs`
- `P-apply-needs-a-run-without-reuse.F-apply-proposal`
- `P-same-refusal-in-every-cli.F-apply-proposal`
