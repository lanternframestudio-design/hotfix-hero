import { useEffect, useRef } from 'react'
import { synth } from '../game/audio.ts'
import { ArenaRenderer } from '../game/render.ts'
import { COOLDOWN, createSim, step, STEP } from '../game/sim.ts'
import type { FightResult, SimEvent } from '../game/sim.ts'

/** Real seconds of slow motion after the last kill before the verdict appears. */
const AFTERMATH = 1.1

interface Props {
  /** The replay to play. A new `id` restarts the fight. */
  run: { id: number; cooldown: number }
  onEvents: (events: SimEvent[]) => void
  onFinish: (result: FightResult) => void
}

/** Fixed-step simulation driven by requestAnimationFrame. Returns a cleanup function. */
function play(
  canvas: HTMLCanvasElement,
  cooldown: number,
  opts: { attract?: boolean; onEvents?: (e: SimEvent[]) => void; onFinish?: (r: FightResult) => void },
) {
  const renderer = new ArenaRenderer(canvas, !!opts.attract)
  let sim = createSim(cooldown)
  let last = performance.now(), acc = 0, after = 0, finished = false, frame = 0

  const observer = new ResizeObserver(([entry]) => {
    renderer.resize(entry.contentRect.width, entry.contentRect.height)
    renderer.draw(sim, 1, 0)
  })
  observer.observe(canvas)

  const tick = (now: number) => {
    // Clamp long gaps (hidden tab, hiccup) so the fight pauses instead of skipping ahead.
    const real = Math.max(0, Math.min(0.1, (now - last) / 1000))
    last = now
    const dt = sim.result ? real * 0.3 : real
    acc += dt
    while (acc >= STEP) {
      step(sim)
      acc -= STEP
    }
    if (sim.events.length) {
      const events = sim.events
      sim.events = []
      renderer.consume(events)
      if (!opts.attract) events.forEach((e) => synth.event(e))
      opts.onEvents?.(events)
    }
    renderer.draw(sim, acc / STEP, dt)

    if (sim.result && !finished) {
      after += real
      if (after >= AFTERMATH) {
        if (opts.attract) {
          sim = createSim(cooldown)
          after = 0
        } else {
          finished = true
          opts.onFinish?.(sim.result)
        }
      }
    }
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)

  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
  }
}

export function Arena({ run, onEvents, onFinish }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const callbacks = useRef({ onEvents, onFinish })
  useEffect(() => {
    callbacks.current = { onEvents, onFinish }
  })

  useEffect(
    () =>
      play(canvas.current!, run.cooldown, {
        onEvents: (e) => callbacks.current.onEvents(e),
        onFinish: (r) => callbacks.current.onFinish(r),
      }),
    [run.id, run.cooldown],
  )

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={`Replay: one Assassin against three Cloud9 Defenders with dashCooldown at ${run.cooldown.toFixed(1)} seconds`}
      className="absolute inset-0 size-full"
    />
  )
}

/** The broken fight on a silent loop, used behind the title. */
export function AttractArena() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => play(canvas.current!, COOLDOWN.broken, { attract: true }), [])
  return <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
}
