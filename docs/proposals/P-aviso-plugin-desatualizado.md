# Avisar quando o plugin instalado é mais antigo que o do repositório

Issue #100. O plugin do Lastro (Claude Code e Codex) roda a versão que está instalada na máquina, mesmo quando o
repositório traz uma versão mais nova com outro formato de dados. Uma cópia antiga lê os arquivos novos sem perceber,
e o gate passa a negar toda edição sem nenhuma pista da causa. Hoje o plugin não conhece a própria versão.

Depois desta mudança:

- O plugin conhece a versão instalada, lida do próprio manifesto que vem junto com ele.
- Quando o repositório publica o plugin num marketplace na raiz (a entrada `lastro` do marketplace do Claude Code ou do
  Codex), o plugin conhece a versão que o repositório traz, lida do manifesto para onde essa entrada aponta. A entrada
  pode apontar com um caminho em texto ou com um objeto que tem o caminho.
- As versões são comparadas pelos números de major, minor e patch; um sufixo de pré-release é ignorado.
- No início de cada sessão, quando a versão instalada é menor que a do repositório, o plugin diz isso em uma linha: as
  duas versões, o comando de atualização e que é preciso abrir uma sessão nova, porque os hooks só recarregam ali. No
  Claude Code o comando é `claude plugin marketplace update lastro && claude plugin update lastro@lastro`; no Codex a
  linha pede para atualizar o plugin lastro no Codex. A linha vai no contexto do agente, antes das regras e do quadro,
  e também aparece direto para o usuário como mensagem do sistema.
- Toda vez que o gate nega uma edição, a mesma linha vem no fim do motivo, enquanto a versão instalada for mais antiga.
- Quando a versão instalada é igual ou mais nova, ou quando falta alguma das duas versões (repositório sem
  marketplace, manifesto ausente ou ilegível), nada muda: nenhum aviso, nenhum erro, e o hook não falha nem nega por
  causa disso.

Fora do escopo: repositórios de usuários que não publicam o marketplace (um piso de versão gravado pela CLI fica para
uma proposta futura) e o plugin `lastro-board`.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-gate-agent-edits-on-review` (approved): O plugin lê a versão instalada do próprio manifesto e a do repositório pela entrada lastro do marketplace na raiz (caminho em texto ou objeto com caminho), e compara as duas por major, minor e patch, ignorando sufixo de pré-release.
- **I-02** modify `F-gate-agent-edits-on-review` (approved): Quando a versão instalada é menor, o SessionStart põe antes das regras e do quadro uma linha com as duas versões, o comando de atualização do harness (Claude Code: claude plugin marketplace update lastro && claude plugin update lastro@lastro; Codex: atualizar o plugin lastro no Codex) e que é preciso abrir uma sessão nova; a mesma linha aparece para o usuário como mensagem do sistema.
- **I-03** modify `F-gate-agent-edits-on-review` (approved): Enquanto a versão instalada for mais antiga, toda edição negada pelo gate traz a mesma linha de aviso no fim do motivo.
- **I-04** modify `F-gate-agent-edits-on-review` (approved): Com a versão instalada igual ou mais nova, ou sem uma das duas versões (repositório sem marketplace, manifesto ausente ou ilegível), o plugin se comporta como hoje: sem aviso, sem erro, e o hook não falha nem nega por causa disso.

## Applied

- modify `F-gate-agent-edits-on-review`

Proofs:

- `P-compara-major-minor-patch.F-gate-agent-edits-on-review`
- `P-sem-versao-sem-aviso.F-gate-agent-edits-on-review`
- `P-aviso-no-inicio-da-sessao.F-gate-agent-edits-on-review`
- `P-aviso-no-motivo-do-gate.F-gate-agent-edits-on-review`
- `P-em-dia-como-hoje.F-gate-agent-edits-on-review`
