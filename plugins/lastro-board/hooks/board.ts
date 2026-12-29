// Reads the Lastro workspace files into the board the pane draws. Pure: the files come in as text, so the
// tests feed it what the CLI and the plugin's Stop hook write. The phases match plugins/lastro/scripts/lib.mjs.
import type { Board, IntentRow, Phase, ProofRow, Stage } from '../types'

export type Files = {
  /** .lastro.yaml at the repository root: the project's configuration. */
  config?: string
  /** The current proposal's file (see currentOf). */
  proposal?: string
  /** .lastro/plugin/progress.jsonl: the last proof run's `prove --stream` events. */
  progress?: string
  /** .lastro/plugin/notation.json: each proof of the proposal in the readable notation, written by the plugin. */
  notation?: string
  /** The current proposal's stage log, <slug>.stages.jsonl, which the SDK appends to when its stage changes. */
  stages?: string
}

const STAGES: [Stage['stage'], string][] = [
  ['proposed', 'Proposed'],
  ['in-review', 'In review'],
  ['implementing', 'Implementing'],
  ['testing', 'Testing'],
  ['done', 'Done'],
]

/** The stage as one line of text, the current stage marked, like the SDK's stageLine. */
export function stageLine(s: Stage): string {
  const k = STAGES.findIndex(([id]) => id === s.stage)
  const line = STAGES.map(([, label], i) => `${i < k ? '✓' : i === k ? '●' : '○'} ${label}${i === k && s.outcome ? ` (${s.outcome})` : ''}`).join(' › ')
  return s.closed ? `${line} · closed` : line
}

/** The stage the SDK logged last, when the log has one for this proposal's current state. */
function loggedStage(text: string | undefined): Stage | undefined {
  const lines = (text ?? '').split('\n').map((l) => parse(l)).filter(Boolean)
  const last = lines[lines.length - 1]
  return last && STAGES.some(([id]) => id === last.stage) ? { stage: last.stage, ...(last.outcome ? { outcome: last.outcome } : {}), closed: !!last.closed } : undefined
}

/** Without a log (written before P-017), the stage the board's phase implies. */
function stageOfPhase(phase: Phase, p: Json): Stage {
  const reviewed = (p.intents ?? []).some((i: Json) => i.status !== 'proposed' || (i.approvals ?? []).length || i.previous) || (p.decisions ?? []).some((d: Json) => d.chosen !== undefined && d.chosen !== null) || (p.threads ?? []).length > 0
  const stage: Stage['stage'] =
    phase === 'review-pending' ? (reviewed ? 'in-review' : 'proposed') : phase === 'needs-proofs' || phase === 'implementing' ? 'implementing' : phase === 'passed' ? 'done' : 'testing'
  return { stage, ...(stage === 'done' ? { outcome: 'proved' as const } : {}), closed: false }
}

type Json = any // eslint-disable-line @typescript-eslint/no-explicit-any

export const parse = (text: string | undefined): Json => {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** A proposal that still needs work: not applied, not closed. */
export const isOpen = (p: Json) => !!p && p.status !== 'applied' && p.status !== 'closed'

/** A proposal file in .lastro/proposals/, <slug>.json, not the ones beside it (<slug>.demonstrations.json). */
export const isProposalFile = (name: string) => /^[a-z0-9-]+\.json$/i.test(name)

/**
 * The proposal the board shows, as the plugin picks it (gate-any-implementing-proposal): among the open ones in file
 * order, the last being implemented (approved, with proofs, its last run not passed), else the last open one. The mod
 * cannot see a run made stale by a later edit, so a passed run counts as passed here.
 */
export function currentOf(proposals: Json[]): Json | undefined {
  const open = proposals.filter(isOpen)
  return open.findLast((p) => !!p.hash && (p.proofs ?? []).length > 0 && p.lastRun?.ok !== true) ?? open.at(-1)
}

const PASSING = new Set(['proved', 'evidenced'])

const json = (v: unknown) => JSON.stringify(v)

// The board's labels in the project's language (P-013): English is the key, `{name}` holes come from vars. What people
// and the AI wrote (titles, intents, decisions, proofs) stays as it is.
const PT_BR: Record<string, string> = {
  'Lastro · no proposal yet': 'Lastro · nenhuma proposta ainda',
  'review: {approved}/{intents} intents approved · {answered}/{decisions} decisions answered':
    'revisão: {approved}/{intents} intents aprovados · {answered}/{decisions} decisões respondidas',
  '{approved}/{intents} intents approved · proofs not derived yet': '{approved}/{intents} intents aprovados · provas ainda não derivadas',
  '{n} proofs pending': '{n} provas pendentes',
  'proving… {checked}/{n} checked': 'provando… {checked}/{n} verificadas',
  ' · {n} runs': ' · {n} execuções',
  '{passed}/{n} proofs passed': '{passed}/{n} provas passaram',
  ' · {n} failed': ' · {n} falharam',
  ' · {n} regressions': ' · {n} regressões',
  'the proof run failed': 'a execução das provas falhou',
  'Lastro: all {n} intents approved': 'Lastro: todos os {n} intents aprovados',
  'Lastro: the proof run failed': 'Lastro: a execução das provas falhou',
  'Lastro: all {n} proofs passed': 'Lastro: todas as {n} provas passaram',
  'Lastro: {failed} of {n} proofs failed': 'Lastro: {failed} de {n} provas falharam',
  'No Lastro workspace in this folder.': 'Nenhum workspace Lastro nesta pasta.',
  'Review · {approved}/{n} intents approved': 'Revisão · {approved}/{n} intents aprovados',
  ' (replaces {ids})': ' (substitui {ids})',
  'Proofs · {passed}/{n} passed': 'Provas · {passed}/{n} passaram',
  Rule: 'Regra',
  'Hide rule': 'Ocultar regra',
  '    counterexample {x}': '    contraexemplo {x}',
  '– {x} beyond proof: needs a human sign-off': '– {x} além da prova: precisa do aceite de uma pessoa',
  "✗ {x} regression: a feature's proof this change broke": '✗ {x} regressão: uma prova de feature que esta mudança quebrou',
  Open: 'Abrir',
  Hide: 'Ocultar',
}

/** The project's language when Lastro ships it and it is not en-US (BCP 47 tags compare without case). */
export function boardLanguage(config: string): Board['language'] {
  const tag = (yamlTop(config, 'language') ?? '').toLowerCase()
  return tag === 'pt-br' ? 'pt-BR' : undefined
}

/** A label of the board in its language. */
export function tr(b: { language?: Board['language'] } | null | undefined, en: string, vars: Record<string, string | number> = {}): string {
  const text = (b?.language === 'pt-BR' ? PT_BR[en] : undefined) ?? en
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

/** A top-level scalar of .lastro.yaml (`key: value # comment`), quotes removed. */
export function yamlTop(text: string, key: string): string | undefined {
  const m = new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(text)
  const v = m?.[1]!.replace(/\s+#.*$/, '').trim()
  return v ? v.replace(/^(["'])(.*)\1$/, '$2') : undefined
}

/** A key of the plugin section of .lastro.yaml, such as `dir`. */
export function yamlPlugin(text: string, key: string): string | undefined {
  const section = /^plugin:[ \t]*(?:#.*)?\n((?:[ \t]+.*(?:\n|$)|[ \t]*\n)*)/m.exec(text)?.[1]
  return section ? yamlTop(section.replace(/^[ \t]+/gm, ''), key) : undefined
}

export function readBoard(files: Files): Board | null {
  const config = files.config
  if (config === undefined) return null
  const p = parse(files.proposal)
  const language = boardLanguage(config)
  const empty: Board = { title: '', phase: 'no-proposal', intents: [], decisions: [], proofs: [], beyondProof: [], regressions: [], runs: 0, ...(language ? { language } : {}) }
  if (!isOpen(p)) return empty

  const short = (id: string) => (id.startsWith(`${p.slug}.`) ? id.slice(p.slug.length + 1) : id)
  const required = Math.max(1, Number(p.policy?.approvals ?? 1))
  const counts = (i: Json) =>
    i.status === 'approved' || i.status === 'amended'
      ? (i.approvals ?? []).filter((a: string) => p.policy?.submitterCanApprove !== false || a !== p.submittedBy).length
      : 0
  const intents: IntentRow[] = (p.intents ?? []).map((i: Json) => {
    const approvals = counts(i)
    const status = i.status === 'rejected' ? 'rejected' : approvals >= required ? 'approved' : 'pending'
    return { id: short(i.id), features: [i, ...(i.also ?? [])].map((a: Json) => a.feature), statement: i.description, status, approvals, required, replaces: [i, ...(i.also ?? [])].flatMap((a: Json) => a.replaces ?? []).map((r: Json) => r.proof) }
  })
  const decisions = (p.decisions ?? []).map((d: Json) => ({ id: d.id, question: d.question, answered: d.chosen !== undefined && d.chosen !== null }))
  const board: Board = {
    ...empty,
    title: `${p.slug} ${p.name}`,
    intents,
    decisions,
    beyondProof: (p.intents ?? []).filter((i: Json) => i.provability === 'beyond-proof' && i.status !== 'rejected').map((i: Json) => `${short(i.id)} (${i.beyondProofReason})`),
  }
  const withStage = (b: Board): Board => ({ ...b, stage: loggedStage(files.stages) ?? stageOfPhase(b.phase, p) })
  if (!p.hash) return withStage({ ...board, phase: 'review-pending' })
  if (!(p.proofs ?? []).length) return withStage({ ...board, phase: 'needs-proofs' })

  const notes = parse(files.notation)
  const notationOf = (id: string) => {
    const text = notes?.proposal === p.slug ? notes.proofs?.[id] : undefined
    return typeof text === 'string' ? { notation: text } : {}
  }
  const rows = new Map<string, ProofRow>(
    (p.proofs as Json[]).map((x) => [x.slug, { id: x.slug, intents: [short(x.intent)], description: x.description ?? '', status: 'pending', ...notationOf(x.slug) }]),
  )
  // The last finished run of this proposal.
  const last = p.lastRun
  if (last) {
    for (const o of last.outcomes ?? []) if (o.role === 'proposal') setVerdict(rows, o)
    board.regressions = (last.regressions ?? []).slice()
  }

  // A run under way (or just finished) overrides it, proof by proof, as its events arrive.
  const events: Json[] = (files.progress ?? '')
    .split('\n')
    .map((l) => parse(l))
    .filter(Boolean)
  const start = events.findIndex((e) => e.event === 'build')
  const run = start >= 0 ? events.slice(start) : []
  const started = run.find((e) => e.event === 'start')
  const result = run.find((e) => e.event === 'result')
  const same = !started || (started.proposal === p.slug && json(started.proofs) === json(p.proofs.map((x: Json) => x.slug)))
  let phase: Phase = last ? (last.ok ? 'passed' : 'failed') : 'implementing'
  if (run.length && same) {
    if (!result) {
      phase = 'running'
      for (const row of rows.values()) row.status = 'running'
      board.runs = Math.max(0, ...run.filter((e) => e.event === 'progress').map((e) => Number(e.runs)))
    }
    const regressions: string[] = []
    for (const e of run.filter((x) => x.event === 'proof')) {
      if (e.role === 'proposal') setVerdict(rows, e)
      else if (e.role === 'regression' && !e.passed) regressions.push(e.proof)
    }
    if (run.some((x) => x.event === 'proof')) board.regressions = regressions
    if (result?.error) {
      board.error = String(result.error)
      phase = 'failed'
    } else if (result) phase = result.ok ? 'passed' : 'failed'
  }
  return withStage({ ...board, phase, proofs: [...rows.values()] })
}

function setVerdict(rows: Map<string, ProofRow>, r: Json) {
  const row = rows.get(r.proof)
  if (!row) return
  row.status = r.verdict
  row.counterexample = r.counterexample ? `${json(r.counterexample.input)} → ${r.counterexample.error !== undefined ? `threw ${json(r.counterexample.error)}` : json(r.counterexample.output)}` : undefined
}

export const isPassing = (row: ProofRow) => PASSING.has(row.status)

/** One line: for the band above the prompt and the status line. */
export function summary(b: Board): string {
  const approved = b.intents.filter((i) => i.status === 'approved').length
  const answered = b.decisions.filter((d) => d.answered).length
  const passed = b.proofs.filter(isPassing).length
  const failed = b.proofs.filter((p) => ['violated', 'weak', 'vacuous', 'not-run'].includes(p.status)).length
  const head = b.title ? `Lastro ${b.title.split(' ')[0]}` : 'Lastro'
  const reg = b.regressions.length ? tr(b, ' · {n} regressions', { n: b.regressions.length }) : ''
  const n = b.proofs.length
  const counts = { approved, answered, intents: b.intents.length, decisions: b.decisions.length }
  switch (b.phase) {
    case 'none':
    case 'no-proposal':
      return tr(b, 'Lastro · no proposal yet')
    case 'review-pending':
      return `${head} · ${tr(b, 'review: {approved}/{intents} intents approved · {answered}/{decisions} decisions answered', counts)}`
    case 'needs-proofs':
      return `${head} · ${tr(b, '{approved}/{intents} intents approved · proofs not derived yet', counts)}`
    case 'implementing':
      return `${head} · ${tr(b, '{n} proofs pending', { n })}`
    case 'running':
      return `${head} · ${tr(b, 'proving… {checked}/{n} checked', { checked: passed + failed, n })}${b.runs ? tr(b, ' · {n} runs', { n: b.runs }) : ''}`
    case 'passed':
      return `${head} · ${tr(b, '{passed}/{n} proofs passed', { passed, n })}`
    case 'failed':
      return b.error
        ? `${head} · ${tr(b, 'the proof run failed')}`
        : `${head} · ${tr(b, '{passed}/{n} proofs passed', { passed, n })}${tr(b, ' · {n} failed', { n: failed })}${reg}`
  }
}
