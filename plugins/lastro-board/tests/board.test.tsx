import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { currentOf, isProposalFile, readBoard, stageLine, summary } from '../hooks/board'
import { toastFor } from '../hooks/register'
import { FAILED, NOTATION, REVIEW, RUNNING, SPECIFIED } from './fixtures'

type Files = Record<string, string | undefined>

const PANE = {
  plugin: 'lastro-board',
  component: 'Pane',
  requestId: 'lastro-board',
  props: { title: 'Lastro', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const BAND = {
  plugin: 'lastro-board',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 80, scroll: { offset: 0, bodyRows: 4 }, view: {} },
} as const

const NAMES: Record<string, string> = {
  '.lastro.yaml': 'config',
  '.lastro/proposals/P-001-shipping-fee.json': 'proposal',
  '.lastro/plugin/progress.jsonl': 'progress',
  '.lastro/plugin/notation.json': 'notation',
  '.lastro/proposals/P-001-shipping-fee.stages.jsonl': 'stages',
}

/** The engine beneath the mod: a workspace whose files the test swaps, and a mocked clock. */
function world(on: On, files: { current: Files }) {
  const toasts: string[] = []
  const clock = mock.clock(on)
  on('fs.read', (_, e) => {
    const name = Object.entries(NAMES).find(([suffix]) => e.path.replaceAll('\\', '/').endsWith(suffix))?.[1]
    const text = name === undefined ? undefined : files.current[name]
    if (text === undefined) throw new Error(`ENOENT ${e.path}`)
    return { value: text }
  })
  on('fs.list', (_, e) => {
    if (!e.path.replaceAll('\\', '/').endsWith('.lastro/proposals') || files.current.proposal === undefined) throw new Error(`ENOENT ${e.path}`)
    return { value: ['P-001-shipping-fee.json', 'P-001-shipping-fee.md', ...(files.current.stages === undefined ? [] : ['P-001-shipping-fee.stages.jsonl'])] }
  })
  on('command.register', () => ({ value: { command: 'lastro-board' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return { clock, toasts }
}

test('the board reads the real workspace at each stage', () => {
  const review = readBoard(REVIEW)!
  expect(review.phase).toBe('review-pending')
  expect(review.title).toBe('P-001 Shipping fee at checkout')
  expect(review.intents.map(i => `${i.id} ${i.features.join('+')} ${i.approvals}/${i.required} ${i.status}`)).toEqual([
    'I-01 F-001 1/2 pending',
    'I-02 F-001 1/2 pending',
    'I-03 F-001 1/2 pending',
    'I-04 F-001 1/2 pending',
  ])
  expect(summary(review)).toBe('Lastro P-001 · review: 0/4 intents approved · 1/1 decisions answered')

  const specified = readBoard(SPECIFIED)!
  expect(specified.phase).toBe('implementing')
  expect(specified.proofs.map(p => `${p.id} ${p.status}`)).toEqual(['PF-01 pending', 'PF-02 pending', 'PF-03 pending', 'PF-04 pending'])
  expect(specified.beyondProof).toEqual(['I-04 (termination-timing)'])

  const running = readBoard(RUNNING)!
  expect(running.phase).toBe('running')
  expect(running.runs).toBe(800)
  expect(running.proofs.map(p => `${p.id} ${p.status}`)).toEqual(['PF-01 violated', 'PF-02 running', 'PF-03 running', 'PF-04 running'])
  expect(summary(running)).toBe('Lastro P-001 · proving… 1/4 checked · 800 runs')

  const failed = readBoard(FAILED)!
  expect(failed.phase).toBe('failed')
  expect(failed.proofs.map(p => `${p.id} ${p.status}`)).toEqual(['PF-01 violated', 'PF-02 proved', 'PF-03 proved', 'PF-04 evidenced'])
  expect(failed.proofs[0]?.counterexample).toBe('{"member":false,"subtotal":100} → {"fee":15}')
  expect(summary(failed)).toBe('Lastro P-001 · 3/4 proofs passed · 1 failed')

  // P-017: the stage, read from the phase when the workspace has no stage log.
  expect([review, specified, running, failed].map(b => stageLine(b.stage!))).toEqual([
    '✓ Proposed › ● In review › ○ Implementing › ○ Testing › ○ Done',
    '✓ Proposed › ✓ In review › ● Implementing › ○ Testing › ○ Done',
    '✓ Proposed › ✓ In review › ✓ Implementing › ● Testing › ○ Done',
    '✓ Proposed › ✓ In review › ✓ Implementing › ● Testing › ○ Done',
  ])
})

test("the SDK's stage log wins over the phase: a step back to review", () => {
  const log = ['{"stage":"testing","closed":false,"at":"2026-12-06T10:00:00.000Z"}', '{"stage":"in-review","closed":false,"at":"2026-12-06T11:00:00.000Z","back":true}', ''].join('\n')
  expect(readBoard({ ...FAILED, stages: log })!.stage).toEqual({ stage: 'in-review', closed: false })
  expect(stageLine({ stage: 'done', outcome: 'applied', closed: false })).toBe('✓ Proposed › ✓ In review › ✓ Implementing › ✓ Testing › ● Done (applied)')
  expect(stageLine({ stage: 'testing', closed: true })).toBe('✓ Proposed › ✓ In review › ✓ Implementing › ● Testing › ○ Done · closed')
})

test('each proof carries its notation from the plugin, for the current proposal only', () => {
  const board = readBoard({ ...FAILED, notation: NOTATION })!
  expect(board.proofs[2]?.notation).toBe(
    'proof P-001.PF-03 on shipping_fee\nwhen\n  not input.member\n  and input.subtotal < 100\nensures\n  output.fee = 15',
  )
  expect(readBoard(FAILED)!.proofs[2]?.notation).toBe(undefined)
  const other = JSON.stringify({ ...JSON.parse(NOTATION), proposal: 'P-002' })
  expect(readBoard({ ...FAILED, notation: other })!.proofs[2]?.notation).toBe(undefined)
})

test('opening a proof shows its rule under its verdict and counterexample; the list keeps one line per proof', async ($, on) => {
  const files = { current: { ...FAILED, notation: NOTATION } as Files }
  world(on, files)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  let ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /^ +when$/ })).toBe(undefined)
  await ui.press({ key: 'proof-PF-01' })
  await ui.unmount()

  ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /counterexample/ }))?.text).toContain('{"member":false,"subtotal":100}')
  expect((await ui.find({ type: 'Text', text: /proof P-001\.PF-01 on/ }))?.text).toBe('    proof P-001.PF-01 on shipping_fee')
  expect((await ui.find({ type: 'Text', text: /input\.subtotal >= 100/ }))?.text).toBe('      input.subtotal >= 100')
  expect(await ui.find({ type: 'Text', text: /proof P-001\.PF-02 on/ })).toBe(undefined)
  await ui.press({ key: 'proof-PF-01' })
  await ui.unmount()

  ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /proof P-001\.PF-01 on/ })).toBe(undefined)
  await ui.unmount()
})

test("the board's labels follow the project's language; an unshipped one stays in English (P-013)", async ($, on) => {
  const inLanguage = (files: Files, language: string) => ({ ...files, config: `${files.config!.replace(/^language:.*\n/m, '')}language: ${language}\n` })
  const review = readBoard(inLanguage(REVIEW, 'pt-BR'))!
  expect(review.language).toBe('pt-BR')
  expect(summary(review)).toBe('Lastro P-001 · revisão: 0/4 intents aprovados · 1/1 decisões respondidas')
  expect(summary(readBoard(inLanguage(FAILED, 'pt-BR'))!)).toBe('Lastro P-001 · 3/4 provas passaram · 1 falharam')
  expect(toastFor(readBoard(inLanguage(RUNNING, 'pt-BR')), readBoard(inLanguage(FAILED, 'pt-BR')))).toBe('Lastro: 1 de 4 provas falharam')
  expect(summary(readBoard(inLanguage(REVIEW, 'es-ES'))!)).toBe('Lastro P-001 · review: 0/4 intents approved · 1/1 decisions answered')

  const files = { current: inLanguage(REVIEW, 'pt-BR') as Files }
  world(on, files)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /^Revisão/ }))?.text).toBe('Revisão · 0/4 intents aprovados')
  await ui.unmount()
})

test('toasts: every intent approved, and the end of a proof run', () => {
  expect(toastFor(readBoard(REVIEW), readBoard(SPECIFIED))).toBe('Lastro: all 4 intents approved')
  expect(toastFor(readBoard(RUNNING), readBoard(FAILED))).toBe('Lastro: 1 of 4 proofs failed')
  expect(toastFor(readBoard(SPECIFIED), readBoard(SPECIFIED))).toBe(undefined)
})

test('the pane shows approvals, then each proof as the run reports it, on every surface', async ($, on) => {
  const files = { current: REVIEW as Files }
  const { clock, toasts } = world(on, files)
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^Review/ }))?.text).toBe('Review · 0/4 intents approved')
    expect((await ui.find({ type: 'Text', text: /I-01/ }))?.text).toContain('(1/2)')
    expect((await ui.find({ type: 'Text', text: /^Stage:/ }))?.text).toBe('Stage: ✓ Proposed › ● In review › ○ Implementing › ○ Testing › ○ Done')
    await ui.unmount()
  }

  // The second reviewer approves and the proofs are derived: the pane lists them, pending.
  files.current = SPECIFIED
  await clock.advance(1000)
  expect(toasts).toEqual(['Lastro: all 4 intents approved'])

  // The Stop hook starts proving: PF-01 has failed, the others are still running.
  files.current = RUNNING
  await clock.advance(1000)
  let ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /PF-01/ }))?.text).toContain('✗ PF-01')
  expect((await ui.find({ type: 'Text', text: /PF-02/ }))?.text).toContain('… PF-02')
  expect((await ui.find({ type: 'Text', text: /counterexample/ }))?.text).toContain('{"member":false,"subtotal":100}')
  await ui.unmount()

  // The run ends.
  files.current = FAILED
  await clock.advance(1000)
  ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /PF-02/ }))?.text).toContain('✓ PF-02')
  expect((await ui.find({ type: 'Text', text: /^Proofs/ }))?.text).toBe('Proofs · 3/4 passed')
  await ui.unmount()

  // The SDK logged the stage: the pane shows the logged one.
  files.current = { ...FAILED, stages: '{"stage":"testing","closed":false,"at":"2026-12-06T10:00:00.000Z"}\n' }
  await clock.advance(1000)
  ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Stage:/ }))?.text).toBe('Stage: ✓ Proposed › ✓ In review › ✓ Implementing › ● Testing › ○ Done')
  await ui.unmount()
  expect(toasts).toEqual(['Lastro: all 4 intents approved', 'Lastro: 1 of 4 proofs failed'])

  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await band.find({ type: 'Text', text: /Lastro/ }))?.text).toContain('3/4 proofs passed · 1 failed')
  await band.press({ key: 'hide' })
  await band.unmount()
})

test('without a Lastro workspace the mod stays out of the way', async ($, on) => {
  const files = { current: {} as Files }
  world(on, files)
  await $.session.start({ cwd: '/elsewhere', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('No Lastro workspace in this folder.')
  await ui.unmount()
})

// P-gate-any-implementing-proposal: the same proposal the plugin works on.
test('the board shows the proposal being implemented, not a later one in review', () => {
  const implementing = JSON.parse(SPECIFIED.proposal!)
  const review = { ...JSON.parse(REVIEW.proposal!), id: 'P-zzz-second' }
  expect(currentOf([implementing, review])).toBe(implementing)
  expect(currentOf([review, implementing])).toBe(implementing)
  const passed = { ...implementing, lastRun: { ok: true, outcomes: [] } }
  expect(currentOf([passed, review])).toBe(review)
  expect(currentOf([{ ...implementing, status: 'applied' }, review])).toBe(review)
  expect(currentOf([])).toBe(undefined)
  // Today's proposal files are named by slug; the numbered ones of earlier workspaces still count.
  expect(['P-gate-any-implementing-proposal.json', 'P-001-shipping-fee.json', 'P-001-shipping-fee.stages.jsonl', 'P-001-shipping-fee.md'].filter(isProposalFile)).toEqual([
    'P-gate-any-implementing-proposal.json',
    'P-001-shipping-fee.json',
  ])
})
