# Compilar o .NET uma vez só por execução das provas

Neste repositório, algumas provas comparam os SDKs e por isso usam o SDK de .NET. As provas rodam em
paralelo, em processos separados, e hoje vários desses processos compilam o .NET por conta própria, ao mesmo
tempo. Uma compilação sobrescreve ou trava os arquivos que a outra está usando, e uma prova qualquer falha
sem que o código tenha defeito. Isso já derrubou o CI e execuções locais, e a prova passa quando roda de novo.

## Uma compilação por execução

Numa execução de prove ou regress deste repositório, o SDK de .NET, a sua CLI e os seus testes são compilados
uma vez só, pelo primeiro processo que precisar deles. Os outros processos esperam essa compilação terminar e
usam o resultado, sem compilar de novo. Cada nova execução compila de novo, então uma mudança no código do .NET
nunca é provada com uma versão antiga.

Se o processo que estava compilando for interrompido, outro assume a compilação em vez de esperar para sempre.
Se a compilação falhar, a prova falha com o erro da compilação. Numa máquina sem o .NET, as provas que
precisam dele continuam aparecendo como não executadas ali.

## Fora desta proposta

Nada muda nos SDKs, nas CLIs nem em como os projetos de quem usa o Lastro rodam as suas provas. As provas de Go
continuam como estão, porque o compilador do Go já aceita execuções simultâneas.

<!-- lastro: generated below from the proposal; edit the prose above -->

Id: P66

## Intents

- **I1** modify `run-proofs-in-parallel` (approved): Numa execução de prove ou regress deste repositório, o primeiro processo que precisar do .NET compila o SDK, a CLI e os testes, e os outros esperam e usam o resultado. Hoje vários compilam ao mesmo tempo e um atrapalha o outro. Cada nova execução compila de novo, e se o processo que compila for interrompido, outro assume. Nada muda nos SDKs nem nas CLIs.

## Applied

- modify `run-proofs-in-parallel`

Proofs:

- `dotnet-builds-once-per-run`
- `dotnet-build-serves-every-process`
- `dotnet-build-again-in-a-new-run`
- `dotnet-build-survives-an-interruption`
- `dotnet-build-error-reaches-every-process`
- `no-subject-builds-dotnet-alone`
