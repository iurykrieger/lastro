# Provas de paridade dizem por que não rodaram

Hoje, numa máquina sem Go, as provas que comparam as CLIs Go e .NET com a TypeScript falham como se as saídas fossem diferentes. Quando o build nem começa, a mensagem diz só "go build failed: undefined", e a causa real (a ferramenta não está no PATH) fica escondida. No Windows elas falham mesmo com o .NET instalado, porque os caminhos do repositório e a leitura da saída do Node saem errados.

O mecanismo para uma prova dizer "não consigo rodar aqui" (o erro de setup, o veredito not-run e a lista notRun) vem da proposta P-aplicar-com-regressoes-de-ambiente. Esta proposta só o usa.

Depois da mudança:

1. Quando o build ou os testes de uma CLI Go ou .NET não conseguem nem começar, a mensagem diz qual comando tentou rodar e por que não começou (por exemplo, "go is not on PATH"). Quando o build começa e falha, a mensagem traz a saída de erro do compilador. Nenhum erro de build é engolido.

2. Quando a toolchain Go ou .NET não está nesta máquina, as provas de paridade lançam o erro de setup com esse motivo, em vez de dizer que as saídas diferem. Uma toolchain presente cujo build falha, ou cujas saídas diferem, continua falhando.

3. No Windows, as provas de paridade e os testes de workspace compartilhado do .NET acham o repositório, o Node e os executáveis no PATH (com as extensões do Windows) e leem a saída do Node em UTF-8. Com o .NET instalado, as provas de paridade .NET passam no Windows como passam no Linux.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-use-sdk-in-typescript-dotnet-go` (approved): Quando o build ou os testes de uma CLI Go ou .NET não começam, a mensagem diz qual comando tentou rodar e por quê (por exemplo, "go is not on PATH"); quando começa e falha, traz a saída de erro do compilador; nenhum erro de build é engolido.
- **I-02** modify `F-use-sdk-in-typescript-dotnet-go` (approved): Sem a toolchain Go ou .NET na máquina, as provas de paridade lançam o erro de setup (da P-aplicar-com-regressoes-de-ambiente) com esse motivo, em vez de dizer que as saídas diferem; uma toolchain presente cujo build falha ou cujas saídas diferem continua falhando.
- **I-03** modify `F-use-sdk-in-typescript-dotnet-go` (approved): No Windows, as provas de paridade e os testes de workspace compartilhado do .NET acham o repositório, o Node e os executáveis no PATH (com as extensões do Windows) e leem a saída do Node em UTF-8; com o .NET instalado, passam como no Linux.

## Applied

- modify `F-use-sdk-in-typescript-dotnet-go`

Proofs:

- `P-build-error-names-command-and-cause.F-use-sdk-in-typescript-dotnet-go`
- `P-failed-build-shows-compiler-error.F-use-sdk-in-typescript-dotnet-go`
- `P-missing-toolchain-is-setup-error.F-use-sdk-in-typescript-dotnet-go`
- `P-failing-build-is-not-setup-error.F-use-sdk-in-typescript-dotnet-go`
- `P-dotnet-notation-same-on-windows.F-use-sdk-in-typescript-dotnet-go`
- `P-dotnet-workspace-same-on-windows.F-use-sdk-in-typescript-dotnet-go`
