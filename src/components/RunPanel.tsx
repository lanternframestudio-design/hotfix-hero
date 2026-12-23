import { useEffect, useRef } from 'react'
import { UNIT_NAMES } from '../game/render.ts'
import type { FightResult, SimEvent, Verdict } from '../game/sim.ts'

const VERDICTS: Record<Verdict, { title: string; detail: string; color: string; bar: string }> = {
  broken: { title: 'META STILL BROKEN', detail: '(Assassin 1v3 Wipe)', color: 'text-blade', bar: 'bg-blade' },
  balanced: { title: 'PERFECTLY BALANCED', detail: '(Close Teamfight!)', color: 'text-c9', bar: 'bg-c9' },
  nerfed: { title: 'OVER-NERFED', detail: '(Assassin Stranded)', color: 'text-jb-ice', bar: 'bg-jb' },
}

function describe(r: FightResult) {
  const secs = `${r.duration.toFixed(1)}s`
  if (r.timedOut) return `Nobody could finish it: still fighting after ${secs}.`
  if (r.defendersSurvived === 0)
    return `The Assassin killed all three Defenders in ${secs} with ${Math.max(1, Math.round(r.assassinHpPct * 100))}% HP left.`
  if (r.defendersSurvived === 3) return `The Defenders killed the Assassin in ${secs} without losing anyone.`
  return `The Defenders won in ${secs}, with ${r.defendersSurvived} of 3 still standing.`
}

function logLine(e: SimEvent): { text: string; tone: string } | null {
  switch (e.type) {
    case 'dashHit': return { text: `Assassin dashes through ${UNIT_NAMES[e.target]}  -${e.damage}`, tone: 'text-blade-ice' }
    case 'dodge': return { text: 'Assassin dodges a shot mid-dash', tone: 'text-jb-ice' }
    case 'shotHit': return { text: `${UNIT_NAMES[e.from]} hits Assassin  -${e.damage}`, tone: 'text-c9-ice' }
    case 'slam': return e.damage ? { text: `Tank slams Assassin  -${e.damage}`, tone: 'text-c9-ice' } : { text: 'Tank slam misses', tone: 'text-dim' }
    case 'death': return { text: `${UNIT_NAMES[e.who]} eliminated`, tone: 'font-bold text-ink' }
    default: return null
  }
}

function Log({ events }: { events: SimEvent[] }) {
  const box = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }, [events])
  return (
    <ol ref={box} tabIndex={0} aria-label="Combat log" className="h-36 overflow-y-auto px-4 py-3 font-mono text-[13px] leading-6 lg:h-full">
      {events.map((e, i) => {
        const line = logLine(e)
        return line && (
          <li key={i} className="flex gap-4">
            <span className="text-dim tabular-nums">{e.t.toFixed(2).padStart(5, '0')}</span>
            <span className={line.tone}>{line.text}</span>
          </li>
        )
      })}
    </ol>
  )
}

function Result({ before, after, latest, onRetry }: { before: FightResult; after: FightResult | null; latest: FightResult; onRetry: () => void }) {
  const v = VERDICTS[latest.verdict]
  const rows: [string, (r: FightResult) => string][] = [
    ['Fight Duration', (r) => `${r.duration.toFixed(1)}s`],
    ['Defenders Survived', (r) => `${r.defendersSurvived} / 3`],
    ['Assassin Dashes Used', (r) => String(r.dashes)],
  ]
  return (
    <div className="relative grid h-full items-center gap-x-8 gap-y-5 p-4 pl-6 sm:p-5 sm:pl-8 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className={`absolute inset-y-0 left-0 w-1.5 ${v.bar}`} />
      <div className="animate-verdict">
        <div role="status">
          <h2 className={v.color}>
            <span className="block text-[clamp(1.6rem,2.7vw,2.6rem)] leading-none font-black tracking-tight italic">{v.title}</span>{' '}
            <span className="mt-1.5 block text-lg font-semibold">{v.detail}</span>
          </h2>
          <p className="mt-2 text-[15px] text-pretty text-ink">{describe(latest)}</p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 min-h-12 w-full rounded-lg border-2 border-c9 px-6 font-bold text-c9-ice transition-colors hover:bg-c9/20 sm:w-auto"
        >
          TRY ANOTHER PATCH
        </button>
      </div>
      <table className="w-full text-[15px]">
        <thead>
          <tr className="border-b border-line text-right text-sm text-dim">
            <td />
            <th scope="col" className="py-1.5 pl-3 font-normal">
              Before <span className="block font-mono text-ink">{before.cooldown.toFixed(1)}s</span>
            </th>
            <th scope="col" className="py-1.5 pl-3 font-normal">
              After <span className="block font-mono text-ink">{after ? `${after.cooldown.toFixed(1)}s` : 'no patch'}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, get]) => (
            <tr key={name} className="border-b border-line/60 last:border-0">
              <th scope="row" className="py-1.5 text-left font-normal text-dim">{name}</th>
              <td className="py-1.5 pl-3 text-right font-mono whitespace-nowrap tabular-nums">{get(before)}</td>
              <td className={`py-1.5 pl-3 text-right font-mono whitespace-nowrap font-bold tabular-nums ${after ? v.color : 'text-dim'}`}>
                {after ? get(after) : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface Props {
  events: SimEvent[]
  before: FightResult | null
  after: FightResult | null
  showResult: boolean
  onRetry: () => void
}

/** Bottom tool window: a live combat log that turns into the verdict when the replay ends. */
export function RunPanel({ events, before, after, showResult, onRetry }: Props) {
  return (
    <section aria-label="Replay output" className="shrink-0 overflow-hidden rounded-xl bg-panel lg:h-60">
      {showResult && before
        ? <Result before={before} after={after} latest={after ?? before} onRetry={onRetry} />
        : <Log events={events} />}
    </section>
  )
}
