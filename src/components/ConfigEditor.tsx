import { useState } from 'react'
import type { CSSProperties, ReactNode, Ref } from 'react'
import { clampCooldown, COOLDOWN, TUNING } from '../game/sim.ts'

const PRESETS = [
  { value: 0.1, label: '0.1s Broken' },
  { value: 1.5, label: '1.5s' },
  { value: 3.5, label: '3.5s' },
]

const Kw = ({ children }: { children: ReactNode }) => <span className="text-kw">{children}</span>
const Num = ({ children }: { children: ReactNode }) => <span className="text-num">{children}</span>
const Prop = ({ children }: { children: ReactNode }) => <span className="text-prop">{children}</span>
const Note = ({ children }: { children: ReactNode }) => <span className="text-note">{children}</span>

/** The number inside the code line. Keeps free-form text while typing, commits on blur or Enter. */
function InlineNumber({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    const parsed = parseFloat((text ?? '').replace(',', '.'))
    if (Number.isFinite(parsed)) onChange(clampCooldown(parsed))
    setText(null)
  }
  return (
    <input
      aria-label="dashCooldown in seconds"
      inputMode="decimal"
      autoComplete="off"
      value={text ?? value.toFixed(1)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setText(e.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          setText(null)
          onChange(clampCooldown(value + (e.key === 'ArrowUp' ? COOLDOWN.step : -COOLDOWN.step)))
        }
      }}
      // 16px on touch: anything smaller makes iOS zoom the page on focus.
      className="w-[4.5ch] rounded-sm bg-jb/35 py-0.5 text-center font-bold text-ink underline decoration-jb-ice decoration-2 underline-offset-4 pointer-coarse:text-base"
    />
  )
}

interface Props {
  value: number
  /** The value the last replay ran with. */
  deployed: number
  running: boolean
  sliderRef: Ref<HTMLInputElement>
  onChange: (v: number) => void
  onDeploy: () => void
}

export function ConfigEditor({ value, deployed, running, sliderRef, onChange, onDeploy }: Props) {
  const fill = ((value - COOLDOWN.min) / (COOLDOWN.max - COOLDOWN.min)) * 100
  const c = TUNING.assassin

  const lines: ReactNode[] = [
    <Note>// Patch 14.25: Assassin tuning</Note>,
    <><Kw>import type</Kw> {'{ Champion }'} <Kw>from</Kw> <span className="text-[#7fbf87]">'./champion'</span>;</>,
    null,
    'EDIT',
    null,
    <><Kw>export const</Kw> <Prop>assassin</Prop>: Champion = {'{'}</>,
    <>{'  '}<Prop>maxHealth</Prop>: <Num>{c.hp}</Num>,</>,
    <>{'  '}<Prop>moveSpeed</Prop>: <Num>{c.speed}</Num>,</>,
    <>{'  '}<Prop>dashDamage</Prop>: <Num>{c.dashDamage}</Num>,</>,
    <>{'  '}<Prop>dashDistance</Prop>: <Num>{c.dashDistance}</Num>,</>,
    <>{'  '}<Prop>dashCooldown</Prop>,</>,
    '};',
  ]

  return (
    <section aria-label="Code editor" className="flex min-h-0 flex-col overflow-hidden rounded-xl bg-panel">
      <div className="flex h-11 shrink-0 items-stretch border-b border-line">
        <h2 className="flex items-center gap-2 border-b-2 border-jb px-4 font-mono text-[13px]">
          <span aria-hidden="true" className="text-[11px] font-bold text-c9">TS</span>
          assassin_config.ts
        </h2>
        {value !== deployed && (
          <p className="ml-auto flex items-center px-4 text-[13px] text-jb-ice">Not deployed yet</p>
        )}
      </div>

      <ol className="min-h-0 flex-1 overflow-auto py-3 font-mono text-[12px] leading-6 sm:text-[13px] xl:text-[14px] xl:leading-7">
        {lines.map((line, i) => {
          const edit = line === 'EDIT'
          return (
            <li key={i} className={`flex ${edit ? 'bg-jb/15 py-1' : ''}`}>
              <span
                aria-hidden="true"
                className={`mr-3 w-10 shrink-0 border-r-3 pr-2 text-right select-none sm:mr-4 sm:w-12 sm:pr-3 ${
                  edit ? 'border-jb text-ink' : 'border-transparent text-[#66728b]'
                }`}
              >
                {i + 1}
              </span>
              {edit ? (
                <span className="pr-3">
                  <Kw>export const</Kw> <Prop>dashCooldown</Prop> = <InlineNumber value={value} onChange={onChange} />;{' '}
                  <span className="inline-block whitespace-nowrap text-note">// seconds (0.1 - 5.0)</span>
                </span>
              ) : (
                <span className="pr-3 whitespace-pre">{line}</span>
              )}
            </li>
          )
        })}
      </ol>

      <div className="shrink-0 border-t border-line p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-4">
          <label htmlFor="cooldown" className="text-sm text-dim">Dash cooldown</label>
          <span aria-hidden="true" className="font-mono text-3xl font-bold tabular-nums">{value.toFixed(1)}s</span>
        </div>
        <input
          ref={sliderRef}
          id="cooldown"
          type="range"
          className="cooldown-slider"
          style={{ '--fill': `${fill}%` } as CSSProperties}
          min={COOLDOWN.min}
          max={COOLDOWN.max}
          step={COOLDOWN.step}
          value={value}
          aria-valuetext={`${value.toFixed(1)} seconds`}
          onChange={(e) => onChange(clampCooldown(e.currentTarget.valueAsNumber))}
        />
        <div aria-hidden="true" className="-mt-1 flex justify-between font-mono text-xs text-dim">
          <span>0.1s</span>
          <span>5.0s</span>
        </div>

        <div role="group" aria-label="Presets" className="mt-4 grid grid-cols-3 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={value === p.value}
              onClick={() => onChange(p.value)}
              className="min-h-12 rounded-lg bg-raised px-2 font-mono text-sm transition-colors hover:bg-line aria-pressed:bg-jb/30 aria-pressed:text-jb-ice"
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={running}
          onClick={onDeploy}
          className="mt-3 min-h-16 w-full rounded-lg bg-c9 px-4 text-base font-bold text-ground transition-colors hover:bg-c9-ice disabled:bg-raised disabled:text-dim sm:text-lg"
        >
          {running ? 'REPLAY RUNNING' : 'DEPLOY HOTFIX & REPLAY'}
        </button>
      </div>
    </section>
  )
}
