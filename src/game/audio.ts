import type { SimEvent, Verdict } from './sim.ts'

/** Tiny synth: every sound is an oscillator or filtered noise burst, nothing is loaded. */
class Synth {
  muted = false
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private lastPlayed = new Map<string, number>()

  /** Must be called from a user gesture, otherwise browsers keep the context suspended. */
  unlock() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
      } catch {
        return // No audio device or no support: the game stays silent.
      }
      const limiter = this.ctx.createDynamicsCompressor()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 0.3
      this.master.connect(limiter).connect(this.ctx.destination)
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.5, this.ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.3, this.ctx.currentTime, 0.015)
  }

  private tone(type: OscillatorType, from: number, to: number, dur: number, gain: number, delay = 0) {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime + delay
    const osc = this.ctx.createOscillator(), env = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(to, t + dur)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(gain, t + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(env).connect(this.master)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  private hiss(from: number, to: number, dur: number, gain: number) {
    if (!this.ctx || !this.master || !this.noise) return
    const t = this.ctx.currentTime
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), env = this.ctx.createGain()
    src.buffer = this.noise
    filter.type = 'bandpass'
    filter.Q.value = 1.4
    filter.frequency.setValueAtTime(from, t)
    filter.frequency.exponentialRampToValueAtTime(to, t + dur)
    env.gain.setValueAtTime(gain, t)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(filter).connect(env).connect(this.master)
    src.start(t, Math.random() * 0.2, dur)
  }

  event(e: SimEvent) {
    if (this.muted || !this.ctx) return
    // At 0.1s the Assassin fires several events per frame; space out repeats of the same sound.
    const now = this.ctx.currentTime
    if (now - (this.lastPlayed.get(e.type) ?? -1) < 0.05) return
    this.lastPlayed.set(e.type, now)
    switch (e.type) {
      case 'dash': return this.hiss(700, 3600, 0.16, 0.5)
      case 'dashHit': return this.tone('sawtooth', 420, 90, 0.12, 0.32)
      case 'slash': return this.hiss(2600, 1200, 0.07, 0.3)
      case 'shot':
        return e.from === 'marksman' ? this.tone('square', 980, 420, 0.07, 0.09) : this.tone('sine', 420, 640, 0.14, 0.2)
      case 'shotHit': return this.tone('triangle', 240, 110, 0.1, 0.4)
      case 'dodge': return this.tone('sine', 1300, 1900, 0.08, 0.1)
      case 'slam':
        this.tone('sine', 130, 38, 0.32, 0.8)
        return this.hiss(500, 120, 0.2, 0.4)
      case 'heal': return this.tone('sine', 620, 930, 0.2, 0.12)
      case 'death':
        this.tone('sawtooth', 330, 45, 0.5, 0.3)
        return this.hiss(1800, 200, 0.4, 0.35)
    }
  }

  deploy() {
    this.tone('triangle', 392, 392, 0.1, 0.3)
    this.tone('triangle', 587, 587, 0.18, 0.3, 0.09)
  }

  verdict(v: Verdict) {
    const chord = { broken: [311, 293, 220], balanced: [392, 494, 587, 784], nerfed: [392, 330, 262] }[v]
    chord.forEach((f, i) => this.tone(v === 'balanced' ? 'triangle' : 'sawtooth', f, f, 0.42, v === 'balanced' ? 0.3 : 0.14, i * 0.11))
  }
}

export const synth = new Synth()
