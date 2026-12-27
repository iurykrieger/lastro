// lastro-board: a Claude Code mod that shows where a Lastro change stands, beside the chat.
//
// It reads the workspace the `lastro` CLI and the Lastro plugin keep in .lastro/ once a second: the current proposal
// (the latest in .lastro/proposals/ that is not applied or closed) with its intents, approvals, decisions and proofs,
// and the live events of the proof run under way (.lastro/plugin/progress.jsonl, written by the plugin's Stop hook
// with `lastro prove --stream`). It decides nothing.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Board, ProofRow } from '../types'
import { currentOf, isPassing, isProposalFile, parse, readBoard, stageLine, summary, tr, yamlPlugin } from './board'
import type { Files } from './board'

const PANE = 'lastro-board'
// Change the tag when Board's fields change: it declines what an earlier version stored.
const board = atom({ plugin: 'lastro-board', key: 'board' } as const, null, { shape: 'board-4' })
// The proof whose notation the pane shows under its row, by its short id ("PF-01").
const openProof = atom({ plugin: 'lastro-board', key: 'openProof' } as const, null as string | null)
const isHidden = atom({ plugin: 'lastro-board', key: 'isHidden' } as const, false)

const MARK: Record<ProofRow['status'], string> = {
  pending: '○',
  running: '…',
  proved: '✓',
  evidenced: '≈',
  violated: '✗',
  weak: '!',
  vacuous: '!',
  'not-run': '?',
}

const COLOR: Partial<Record<ProofRow['status'], 'success' | 'error' | 'warning' | 'subtle'>> = {
  proved: 'success',
  evidenced: 'warning',
  violated: 'error',
  weak: 'warning',
  vacuous: 'warning',
  pending: 'subtle',
  running: 'subtle',
}

/** A workspace file's text, or undefined when it is missing. */
async function readFile($: EngineInterface, dir: string, name: string): Promise<string | undefined> {
  try {
    return await $.fs.read(`${dir}/${name}`)
  } catch {
    return undefined
  }
}

/** The current proposal's file and its stage log: the one currentOf picks among .lastro/proposals/P-*.json. */
async function currentProposal($: EngineInterface, dir: string): Promise<{ proposal?: string; stages?: string }> {
  let names: string[]
  try {
    const entries = (await $.fs.list(`${dir}/proposals`)) as unknown as (string | { name: string })[]
    names = entries.map(e => (typeof e === 'string' ? e : e.name))
  } catch {
    return {}
  }
  const files = names.filter(isProposalFile).sort()
  const texts = await Promise.all(files.map(f => readFile($, dir, `proposals/${f}`)))
  const chosen = currentOf(texts.map(parse))
  const i = chosen ? texts.findIndex(text => parse(text)?.id === chosen.id) : -1
  if (i < 0) return {}
  const stages = files[i].replace(/\.json$/, '.stages.jsonl')
  return { proposal: texts[i], stages: names.includes(stages) ? await readFile($, dir, `proposals/${stages}`) : undefined }
}

/** What changed enough to say out loud. */
export function toastFor(before: Board | null, after: Board | null): string | undefined {
  if (!after || !before) return undefined
  if (before.phase === 'review-pending' && after.phase !== 'review-pending' && after.intents.length)
    return tr(after, 'Lastro: all {n} intents approved', { n: after.intents.length })
  if (before.phase === 'running' && (after.phase === 'passed' || after.phase === 'failed')) {
    if (after.error) return tr(after, 'Lastro: the proof run failed')
    const passed = after.proofs.filter(isPassing).length
    return after.phase === 'passed'
      ? tr(after, 'Lastro: all {n} proofs passed', { n: after.proofs.length })
      : tr(after, 'Lastro: {failed} of {n} proofs failed', { failed: after.proofs.length - passed, n: after.proofs.length })
  }
  return undefined
}

export const register: Register = on => {
  let dir = '.lastro'

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'lastro-board', description: 'Show the Lastro board: approvals and proofs, live' })
    let started = false
    // .lastro.yaml at the root names the workspace folder under plugin.dir (.lastro by default).
    const yaml = await readFile($, '.', '.lastro.yaml')
    if (yaml !== undefined) {
      dir = yamlPlugin(yaml, 'dir') ?? dir
      started = true
    }

    const poll = async () => {
      const files: Files = {
        config: await readFile($, '.', '.lastro.yaml'),
        ...(await currentProposal($, dir)),
        progress: await readFile($, dir, 'plugin/progress.jsonl'),
        notation: await readFile($, dir, 'plugin/notation.json'),
      }
      const fresh = readBoard(files)
      const before = await read($, board)
      if (JSON.stringify(before) === JSON.stringify(fresh)) return
      await update($, board, () => fresh)
      const toast = toastFor(before, fresh)
      if (toast) $.ui.toast(toast)
      $.ui.status(fresh ? summary(fresh) : undefined)
    }

    if (started) {
      await poll()
      $.clock.every(1000, () => void poll())
      void $.ui.open({ id: PANE, title: 'Lastro' })
    }
    return next(e)
  })

  on('command.run', { command: 'lastro-board' }, async $ => {
    await update($, isHidden, () => false)
    await $.ui.open({ id: PANE, title: 'Lastro' })
    return { text: 'Lastro board opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const b = await read($, board)
    if (!b) return <Text dimColor>{tr(b, 'No Lastro workspace in this folder.')}</Text>

    const approved = b.intents.filter(i => i.status === 'approved').length
    const opened = await read($, openProof)
    const toggle = (id: string) => update($, openProof, current => (current === id ? null : id))
    return (
      <Box flexDirection="column">
        <Text bold>{summary(b)}</Text>
        {b.title !== '' && <Text dimColor>{b.title}</Text>}
        {b.stage !== undefined && b.title !== '' && <Text>Stage: {stageLine(b.stage)}</Text>}

        <Text> </Text>
        <Text bold>{tr(b, 'Review · {approved}/{n} intents approved', { approved, n: b.intents.length })}</Text>
        {b.decisions.map(d => (
          <Text color={d.answered ? 'success' : 'warning'}>
            {d.answered ? '✓' : '?'} {d.id} {d.question}
          </Text>
        ))}
        {b.intents.map(i => (
          <Text color={i.status === 'approved' ? 'success' : i.status === 'rejected' ? 'error' : undefined}>
            {i.status === 'approved' ? '✓' : i.status === 'rejected' ? '✗' : '○'} {i.id} {i.features.join(', ')}
            {i.required > 1 ? ` (${i.approvals}/${i.required})` : ''} {i.statement}
            {i.replaces.length > 0 ? tr(b, ' (replaces {ids})', { ids: i.replaces.join(', ') }) : ''}
          </Text>
        ))}

        {b.proofs.length > 0 && (
          <Box flexDirection="column">
            <Text> </Text>
            <Text bold>
              {tr(b, 'Proofs · {passed}/{n} passed', { passed: b.proofs.filter(isPassing).length, n: b.proofs.length })}
              {b.phase === 'running' && b.runs > 0 ? tr(b, ' · {n} runs', { n: b.runs }) : ''}
            </Text>
            {b.proofs.map(p => (
              <Box flexDirection="column">
                <Box>
                  <Text color={COLOR[p.status]}>
                    {MARK[p.status]} {p.id} {p.description} [{p.intents.join(', ')}]{' '}
                  </Text>
                  {p.notation !== undefined && (
                    <Button key={`proof-${p.id}`} label={tr(b, opened === p.id ? 'Hide rule' : 'Rule')} onPress={() => toggle(p.id)} />
                  )}
                </Box>
                {p.counterexample !== undefined && <Text dimColor>{tr(b, '    counterexample {x}', { x: p.counterexample })}</Text>}
                {opened === p.id &&
                  p.notation !== undefined &&
                  p.notation.split('\n').map(line => <Text dimColor>    {line}</Text>)}
              </Box>
            ))}
            {b.beyondProof.map(x => (
              <Text dimColor>{tr(b, '– {x} beyond proof: needs a human sign-off', { x })}</Text>
            ))}
            {b.regressions.map(x => (
              <Text color="error">{tr(b, "✗ {x} regression: a feature's proof this change broke", { x })}</Text>
            ))}
          </Box>
        )}
        {b.error !== undefined && <Text color="error">{b.error}</Text>}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const b = await read($, board)
    if (e.props.hasSurvey || !b || b.phase === 'none' || (await read($, isHidden))) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const color = b.phase === 'passed' ? 'success' : b.phase === 'failed' ? 'error' : b.phase === 'review-pending' ? 'warning' : undefined
    return (
      <Box>
        <Text color={color}>{summary(b)} </Text>
        <Button key="open" label={tr(b, 'Open')} onPress={() => void $.ui.open({ id: PANE, title: 'Lastro' })} />
        <Button key="hide" label={tr(b, 'Hide')} onPress={() => update($, isHidden, () => true)} />
      </Box>
    )
  })
}
