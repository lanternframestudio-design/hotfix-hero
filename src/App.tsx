import { useRef, useState } from 'react'
import { Arena } from './components/Arena.tsx'
import { ConfigEditor } from './components/ConfigEditor.tsx'
import { RunPanel } from './components/RunPanel.tsx'
import { TitleScreen } from './components/TitleScreen.tsx'
import { synth } from './game/audio.ts'
import { COOLDOWN } from './game/sim.ts'
import type { FightResult, SimEvent } from './game/sim.ts'

type Phase = 'title' | 'running' | 'result' | 'tuning'

export default function App() {
  const [phase, setPhase] = useState<Phase>('title')
  const [run, setRun] = useState({ id: 0, cooldown: COOLDOWN.broken as number })
  const [draft, setDraft] = useState<number>(COOLDOWN.broken)
  const [events, setEvents] = useState<SimEvent[]>([])
  const [before, setBefore] = useState<FightResult | null>(null)
  const [after, setAfter] = useState<FightResult | null>(null)
  const [muted, setMuted] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  const slider = useRef<HTMLInputElement>(null)

  const start = (cooldown: number) => {
    synth.unlock()
    synth.deploy()
    setEvents([])
    setRun((r) => ({ id: r.id + 1, cooldown }))
    setPhase('running')
    top.current?.scrollIntoView({ block: 'start' })
  }

  const newPlayer = () => {
    setBefore(null)
    setAfter(null)
    setDraft(COOLDOWN.broken)
    setPhase('title')
  }

  const finish = (result: FightResult) => {
    // The first replay is always the shipped patch, so it becomes the "Before" column.
    if (before) setAfter(result)
    else setBefore(result)
    synth.verdict(result.verdict)
    setPhase('result')
  }

  const retry = () => {
    setPhase('tuning')
    slider.current?.focus({ preventScroll: true })
    editor.current?.scrollIntoView({ block: 'nearest' })
  }

  const toggleMute = () => {
    synth.setMuted(!muted)
    setMuted(!muted)
  }

  const mute = (
    <button
      type="button"
      aria-label="Mute sound"
      aria-pressed={muted}
      onClick={toggleMute}
      className="grid size-11 shrink-0 place-items-center rounded-lg bg-raised transition-colors hover:bg-line"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className={`size-5 ${muted ? 'text-dim' : 'text-ink'}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        <path d={muted ? 'm16 9.5 5 5m0-5-5 5' : 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.3a8 8 0 0 1 0 11.4'} />
      </svg>
    </button>
  )

  if (phase === 'title') {
    return (
      <>
        <TitleScreen onStart={() => start(COOLDOWN.broken)} />
        <div className="fixed top-4 right-4">{mute}</div>
      </>
    )
  }

  return (
    <div ref={top} className="flex min-h-dvh flex-col gap-2 p-2 lg:h-dvh lg:min-h-[640px]">
      <header className="flex shrink-0 items-center gap-2 pl-2">
        <h1 className="mr-auto leading-tight sm:flex sm:items-baseline sm:gap-3">
          <span className="block text-lg font-black tracking-tight italic">HOTFIX HERO</span>
          <span className="block text-xs text-dim sm:text-sm">Cloud9 x JetBrains Booth Edition</span>
        </h1>
        <button
          type="button"
          onClick={newPlayer}
          className="min-h-11 shrink-0 rounded-lg px-3 text-sm text-dim transition-colors hover:bg-raised hover:text-ink"
        >
          New player
        </button>
        {mute}
      </header>

      <main className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(420px,36%)]">
        <div className="flex min-h-0 min-w-0 flex-col gap-2">
          <section aria-label="Tactical arena" className="relative aspect-video overflow-hidden rounded-xl bg-ground lg:aspect-auto lg:min-h-0 lg:flex-1">
            <Arena run={run} onEvents={(e) => setEvents((prev) => [...prev, ...e])} onFinish={finish} />
          </section>
          <RunPanel events={events} before={before} after={after} showResult={phase === 'result'} onRetry={retry} />
        </div>
        <div ref={editor} className="grid min-h-0 min-w-0">
          <ConfigEditor
            value={draft}
            deployed={run.cooldown}
            running={phase === 'running'}
            sliderRef={slider}
            onChange={setDraft}
            onDeploy={() => start(draft)}
          />
        </div>
      </main>
    </div>
  )
}
