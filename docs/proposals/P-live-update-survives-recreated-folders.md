# Atualização ao vivo resiste a pastas apagadas e recriadas

O app de review atualiza a página de cada revisor sem recarregar quando algo muda no workspace: outro revisor
aprova um intent, um agente roda o CLI e acrescenta uma execução de provas, ou um `git pull` traz arquivos novos.
O servidor observa as pastas do workspace e envia um evento `change` pelo stream de eventos a cada mudança.

Hoje isso quebra quando uma pasta observada é apagada e recriada com o mesmo nome, por exemplo a pasta de uma
feature reescrita do zero. No Windows, o observador da pasta antiga continua disparando eventos sem parar, e como
o aviso só sai depois de 120 ms sem nenhum evento, as páginas param de receber atualizações. No Linux, o observador
da pasta antiga fica mudo e a pasta nova nunca passa a ser observada, então mudanças nela não aparecem ao vivo.

Depois da mudança:

- Quando uma pasta observada é apagada, ou trocada por outra com o mesmo nome, o servidor deixa de observar a
  antiga e passa a observar a nova assim que ela existir. Mudanças dentro da pasta recriada voltam a aparecer ao
  vivo, no Windows, no Linux e no macOS.
- As páginas recebem o evento `change` no máximo 120 ms depois da primeira mudança, mesmo quando as mudanças não
  param (um agente escrevendo execuções a cada poucos milissegundos). Uma rajada de mudanças nesse intervalo gera
  um único evento, não um por mudança.

<!-- lastro: generated below from the proposal; edit the prose above -->

## Intents

- **I-01** modify `F-serve-review-ui` (approved): Quando uma pasta observada é apagada, ou trocada por outra com o mesmo nome, o servidor deixa de observar a antiga e passa a observar a nova assim que ela existir, para que mudanças nela voltem a chegar ao vivo no Windows, no Linux e no macOS.
- **I-02** modify `F-serve-review-ui` (approved): As páginas recebem o evento change no máximo 120 ms depois da primeira mudança, mesmo quando as mudanças não param; as mudanças de uma mesma janela de 120 ms geram um único evento.

## Applied

- modify `F-serve-review-ui`

Proofs:

- `P-change-after-folder-recreated.F-serve-review-ui`
- `P-first-change-within-120ms.F-serve-review-ui`
- `P-steady-writes-keep-sending.F-serve-review-ui`
- `P-one-event-per-window.F-serve-review-ui`
