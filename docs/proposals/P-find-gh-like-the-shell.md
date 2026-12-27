# Encontrar o GitHub CLI no Windows como o terminal encontra

Hoje, no Windows, o Lastro procura o `gh` só como `gh.exe` ou `gh.com` nas pastas do PATH e ignora as outras
extensões executáveis que o Windows aceita (a variável PATHEXT, como `.cmd` e `.bat`). Um `gh` instalado como atalho
`.cmd`, ou um `gh.cmd` que vem antes de outro `gh.exe` no PATH, não é o que o Lastro lê, ao contrário do terminal do
usuário. Por isso as máquinas de teste que colocam um `gh` falso no início do PATH não são isoladas no Windows: o
revisor encontrado é a conta do GitHub CLI real da máquina, e as provas e os testes de identidade do revisor falham
numa máquina logada no `gh` (issue #92).

## Comportamento depois da mudança

No Windows, o `gh` que o Lastro executa para descobrir o revisor é o primeiro encontrado percorrendo as pastas do
PATH em ordem e, em cada pasta, as extensões do PATHEXT em ordem, como o terminal faz. Sem PATHEXT definido, as
extensões são `.COM`, `.EXE`, `.BAT` e `.CMD`. Pastas vazias ou entre aspas no PATH são aceitas, e só arquivos contam
(uma pasta chamada `gh.exe` é ignorada). Um `gh` `.cmd` ou `.bat` é executado pelo interpretador de comandos do
Windows com os mesmos argumentos fixos de hoje; nenhum dado do usuário entra nessa linha de comando. Sem nenhum `gh`
no PATH, não há conta do GitHub CLI e o revisor vem do user.name do git, como hoje.

Fora do Windows nada muda. Os CLIs TypeScript, Go e .NET encontram o `gh` da mesma forma, e o Lastro continua sem
pedir, mostrar ou gravar token.

## Testes

Num Windows logado no GitHub CLI, uma máquina de teste com um `gh` falso no início do PATH tem como revisor a conta do
`gh` falso (ou nenhuma, quando o falso está deslogado), nunca a conta real: isso vale para as provas de
identificar o revisor e para os testes de interface do app de revisão, no desktop e no celular.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-identify-the-reviewer` (approved): No Windows, o gh executado para descobrir o revisor é o primeiro encontrado percorrendo as pastas do PATH em ordem e, em cada uma, as extensões do PATHEXT em ordem (sem PATHEXT: .COM, .EXE, .BAT, .CMD). Pastas vazias ou entre aspas são aceitas e só arquivos contam. Sem nenhum gh, não há conta do GitHub CLI e o revisor vem do user.name do git. Fora do Windows nada muda.
- **I-02** modify `F-identify-the-reviewer` (approved): Um gh .cmd ou .bat é executado pelo interpretador de comandos do Windows com os mesmos argumentos fixos de hoje (`auth status --hostname github.com`, com ou sem `--json hosts`); nenhum dado do usuário entra nessa linha de comando, e nenhum token é pedido.
- **I-03** modify `F-identify-the-reviewer` (approved): Num Windows logado no GitHub CLI, uma máquina de teste com um gh falso no início do PATH tem como revisor a conta do gh falso, ou nenhuma quando ele está deslogado, nunca a conta real: nas provas de identificar o revisor e nos testes de interface do app de revisão, no desktop e no celular.

## Applied

- modify `F-identify-the-reviewer`

Proofs:

- `P-first-gh-on-path-pathext.F-identify-the-reviewer`
- `P-cmd-gh-fixed-arguments.F-identify-the-reviewer`
- `P-fake-gh-signed-out-no-real-account.F-identify-the-reviewer`
- `P-fake-git-machine-recorded.F-identify-the-reviewer`
