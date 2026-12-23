import { ARENA, COOLDOWN, TUNING } from './sim.ts'
import type { Sim, SimEvent, Unit, UnitKind } from './sim.ts'

const RED = '#ff4356'
const MAGENTA = '#ff318c'
const PURPLE = '#8b6cff'
const CYAN = '#00aeef'
const ICE = '#a6e4ff'
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

export const UNIT_NAMES: Record<UnitKind, string> = {
  assassin: 'Assassin', tank: 'Tank', marksman: 'Marksman', support: 'Support',
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string }
interface Ghost { x: number; y: number; angle: number; life: number }
interface Streak { x0: number; y0: number; x1: number; y1: number; life: number }
interface Ring { x: number; y: number; r: number; life: number; max: number; color: string }
interface Label { x: number; y: number; text: string; color: string; life: number }

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** Draws a Sim. Owns only cosmetic state, so it can never influence the fight. */
export class ArenaRenderer {
  private ctx: CanvasRenderingContext2D
  private canvas: HTMLCanvasElement
  private cover: boolean
  private calm: boolean
  private w = 0
  private h = 0
  private dpr = 1
  private particles: Particle[] = []
  private ghosts: Ghost[] = []
  private streaks: Streak[] = []
  private rings: Ring[] = []
  private labels: Label[] = []
  private flash = new Map<UnitKind, number>()
  private hpLag = new Map<UnitKind, number>()
  private shake = 0
  private lastDash: { x: number; y: number } | null = null

  /** `cover` crops the arena to fill the canvas; otherwise the whole arena is always visible. */
  constructor(canvas: HTMLCanvasElement, cover: boolean) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.cover = cover
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.w = w
    this.h = h
    this.canvas.width = Math.round(w * this.dpr)
    this.canvas.height = Math.round(h * this.dpr)
  }

  private burst(x: number, y: number, color: string, n: number, speed: number, dir?: number) {
    for (let i = 0; i < n; i++) {
      const a = dir === undefined ? Math.random() * Math.PI * 2 : dir + (Math.random() - 0.5) * 1.1
      const s = speed * (0.35 + Math.random() * 0.65), life = 0.25 + Math.random() * 0.35
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: 1.5 + Math.random() * 2.5, color })
    }
  }

  consume(events: SimEvent[]) {
    for (const e of events) {
      switch (e.type) {
        case 'dash':
          this.lastDash = { x: e.x, y: e.y }
          this.burst(e.x, e.y, MAGENTA, 8, 170, e.angle + Math.PI)
          break
        case 'dashHit':
        case 'slash':
          this.flash.set(e.target, 0.12)
          this.burst(e.x, e.y, e.type === 'dashHit' ? RED : ICE, e.type === 'dashHit' ? 16 : 6, 260)
          this.label(e.x, e.y - 30, `-${e.damage}`, '#ff8d98')
          if (e.type === 'dashHit') this.shake = Math.max(this.shake, 3)
          break
        case 'shot':
          this.burst(e.x, e.y, ICE, 3, 140, e.angle)
          break
        case 'shotHit':
          this.flash.set('assassin', 0.12)
          this.burst(e.x, e.y, CYAN, 10, 220)
          this.label(e.x, e.y - 26, `-${e.damage}`, ICE)
          break
        case 'dodge':
          this.label(e.x, e.y - 34, 'dodge', '#c8b8ff')
          break
        case 'slam':
          this.rings.push({ x: e.x, y: e.y, r: TUNING.tank.slamRadius, life: 0.4, max: 0.4, color: CYAN })
          if (e.damage > 0) {
            this.flash.set('assassin', 0.15)
            this.label(e.x, e.y - 44, `slam -${e.damage}`, ICE)
            this.shake = Math.max(this.shake, 6)
          }
          break
        case 'heal':
          this.rings.push({ x: e.x, y: e.y, r: 34, life: 0.5, max: 0.5, color: ICE })
          this.label(e.x, e.y - 30, `+${e.amount}`, '#8ef0c4')
          break
        case 'death': {
          const color = e.who === 'assassin' ? RED : CYAN
          this.burst(e.x, e.y, color, 36, 340)
          this.rings.push({ x: e.x, y: e.y, r: 90, life: 0.6, max: 0.6, color })
          this.shake = Math.max(this.shake, 8)
          break
        }
      }
    }
  }

  private label(x: number, y: number, text: string, color: string) {
    this.labels.push({ x: x + (Math.random() - 0.5) * 22, y, text, color, life: 0.8 })
  }

  private age(sim: Sim, dt: number, ax: number, ay: number) {
    const drag = Math.exp(-3.5 * dt)
    for (const p of this.particles) {
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= drag
      p.vy *= drag
      p.life -= dt
    }
    for (const list of [this.ghosts, this.streaks, this.rings, this.labels]) for (const o of list) o.life -= dt
    for (const l of this.labels) l.y -= 34 * dt
    this.particles = this.particles.filter((o) => o.life > 0)
    this.ghosts = this.ghosts.filter((o) => o.life > 0)
    this.streaks = this.streaks.filter((o) => o.life > 0)
    this.rings = this.rings.filter((o) => o.life > 0)
    this.labels = this.labels.filter((o) => o.life > 0)
    for (const [k, v] of this.flash) this.flash.set(k, v - dt)
    this.shake *= Math.exp(-11 * dt)

    if (this.lastDash) {
      this.streaks.push({ x0: this.lastDash.x, y0: this.lastDash.y, x1: ax, y1: ay, life: 0.45 })
      this.ghosts.push({ x: ax, y: ay, angle: sim.assassin.face, life: 0.3 })
      this.lastDash = sim.dash.left > 0 ? { x: ax, y: ay } : null
    }
  }

  draw(sim: Sim, alpha: number, dt: number) {
    const { ctx, w, h } = this
    const a = sim.assassin
    const ax = lerp(a.px, a.x, alpha), ay = lerp(a.py, a.y, alpha)
    this.age(sim, dt, ax, ay)

    // Behind the title on a phone, cropping to cover would hide most of the fight, so it sits up top instead.
    const portrait = this.cover && h > w
    const fit = portrait
      ? (w / ARENA.w) * 1.25
      : this.cover ? Math.max(w / ARENA.w, h / ARENA.h) : Math.min(w / ARENA.w, h / ARENA.h)
    const ox = (w - ARENA.w * fit) / (portrait ? 1.3 : 2), oy = (h - ARENA.h * fit) * (portrait ? 0.2 : 0.5)
    // Text keeps a readable physical size on small screens.
    const text = Math.max(12, 10.5 / fit)

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.fillStyle = '#0a0e16'
    ctx.fillRect(0, 0, w, h)
    const jolt = this.calm ? 0 : this.shake
    ctx.translate(ox + (Math.random() - 0.5) * jolt * fit, oy + (Math.random() - 0.5) * jolt * fit)
    ctx.scale(fit, fit)

    this.floor(-ox / fit, -oy / fit, w / fit, h / fit)
    this.effectsBelow()

    for (const d of sim.defenders) if (!d.alive) this.wreck(d, CYAN)
    if (!a.alive) this.wreck(a, RED)
    for (const d of sim.defenders) if (d.alive) this.defender(sim, d, alpha)
    if (a.alive) this.assassin(sim, ax, ay)
    this.shots(sim, alpha)

    for (const p of this.particles) {
      ctx.globalAlpha = p.life / p.max
      ctx.fillStyle = p.color
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
    }
    ctx.globalAlpha = 1

    for (const u of [...sim.defenders, a]) if (u.alive) this.plate(u, lerp(u.px, u.x, alpha), lerp(u.py, u.y, alpha), text, dt)

    ctx.textAlign = 'center'
    ctx.font = `700 ${text * 1.1}px ${MONO}`
    for (const l of this.labels) {
      ctx.globalAlpha = Math.min(1, l.life * 2.5)
      ctx.fillStyle = l.color
      ctx.fillText(l.text, l.x, l.y)
    }
    ctx.globalAlpha = 1
    if (!this.cover) this.hud(sim, text)
  }

  private floor(x: number, y: number, w: number, h: number) {
    const { ctx } = this
    const cell = 48
    ctx.fillStyle = '#101726'
    ctx.fillRect(0, 0, ARENA.w, ARENA.h)
    ctx.lineWidth = 1
    ctx.strokeStyle = 'rgba(122, 146, 190, 0.07)'
    ctx.beginPath()
    for (let gx = Math.floor(x / cell) * cell; gx < x + w; gx += cell) { ctx.moveTo(gx, y); ctx.lineTo(gx, y + h) }
    for (let gy = Math.floor(y / cell) * cell; gy < y + h; gy += cell) { ctx.moveTo(x, gy); ctx.lineTo(x + w, gy) }
    ctx.stroke()

    // Lane markings: red side, cyan side, centre circle.
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(122, 146, 190, 0.13)'
    ctx.strokeRect(1, 1, ARENA.w - 2, ARENA.h - 2)
    ctx.beginPath()
    ctx.moveTo(ARENA.w / 2, 0)
    ctx.lineTo(ARENA.w / 2, ARENA.h / 2 - 84)
    ctx.moveTo(ARENA.w / 2, ARENA.h / 2 + 84)
    ctx.lineTo(ARENA.w / 2, ARENA.h)
    ctx.moveTo(ARENA.w / 2 + 84, ARENA.h / 2)
    ctx.arc(ARENA.w / 2, ARENA.h / 2, 84, 0, Math.PI * 2)
    ctx.stroke()
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(255, 67, 86, 0.55)'
    ctx.beginPath()
    ctx.moveTo(2, 190)
    ctx.lineTo(2, 350)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(0, 174, 239, 0.55)'
    ctx.beginPath()
    ctx.moveTo(ARENA.w - 2, 190)
    ctx.lineTo(ARENA.w - 2, 350)
    ctx.stroke()
  }

  private effectsBelow() {
    const { ctx } = this
    ctx.lineCap = 'round'
    for (const s of this.streaks) {
      const k = s.life / 0.45
      ctx.globalAlpha = k * 0.75
      ctx.strokeStyle = k > 0.6 ? MAGENTA : PURPLE
      ctx.lineWidth = 3 + 11 * k
      ctx.beginPath()
      ctx.moveTo(s.x0, s.y0)
      ctx.lineTo(s.x1, s.y1)
      ctx.stroke()
    }
    ctx.lineCap = 'butt'
    for (const g of this.ghosts) {
      ctx.globalAlpha = (g.life / 0.3) * 0.35
      ctx.fillStyle = RED
      this.blade(g.x, g.y, g.angle, 15)
      ctx.fill()
    }
    for (const r of this.rings) {
      const k = 1 - r.life / r.max
      ctx.globalAlpha = (1 - k) * 0.8
      ctx.strokeStyle = r.color
      ctx.lineWidth = 5 * (1 - k) + 1
      ctx.beginPath()
      ctx.arc(r.x, r.y, r.r * (0.3 + 0.7 * Math.sqrt(k)), 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  /** Swept-back blade, the only non-convex silhouette in the arena. */
  private blade(x: number, y: number, angle: number, r: number) {
    const { ctx } = this
    const c = Math.cos(angle), s = Math.sin(angle)
    const at = (fx: number, fy: number) => [x + (fx * c - fy * s) * r, y + (fx * s + fy * c) * r] as const
    ctx.beginPath()
    ctx.moveTo(...at(1.6, 0))
    ctx.lineTo(...at(-1.1, 1.05))
    ctx.lineTo(...at(-0.45, 0))
    ctx.lineTo(...at(-1.1, -1.05))
    ctx.closePath()
  }

  private polygon(x: number, y: number, r: number, sides: number, turn: number) {
    const { ctx } = this
    ctx.beginPath()
    for (let i = 0; i < sides; i++) {
      const a = turn + (i / sides) * Math.PI * 2
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
    }
    ctx.closePath()
  }

  private wreck(u: Unit, color: string) {
    const { ctx } = this
    ctx.globalAlpha = 0.4
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    const s = u.r * 0.6
    ctx.beginPath()
    ctx.moveTo(u.x - s, u.y - s)
    ctx.lineTo(u.x + s, u.y + s)
    ctx.moveTo(u.x + s, u.y - s)
    ctx.lineTo(u.x - s, u.y + s)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  private defender(sim: Sim, u: Unit, alpha: number) {
    const { ctx } = this
    const x = lerp(u.px, u.x, alpha), y = lerp(u.py, u.y, alpha)
    const lit = (this.flash.get(u.kind) ?? 0) > 0
    const fx = Math.cos(u.face), fy = Math.sin(u.face)

    if (u.kind === 'tank' && u.windup > 0) {
      const k = 1 - u.windup / TUNING.tank.slamWindup
      ctx.fillStyle = 'rgba(0, 174, 239, 0.12)'
      ctx.strokeStyle = 'rgba(166, 228, 255, 0.6)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(x, y, TUNING.tank.slamRadius, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, y, TUNING.tank.slamRadius * k, 0, Math.PI * 2)
      ctx.fill()
    }
    if (u.kind !== 'tank' && !sim.result) {
      // Sightline: shows how far the gunner's aim lags behind a dashing target.
      const len = u.kind === 'marksman' ? 170 : 110
      const g = ctx.createLinearGradient(x, y, x + fx * len, y + fy * len)
      g.addColorStop(0, 'rgba(0, 174, 239, 0.5)')
      g.addColorStop(1, 'rgba(0, 174, 239, 0)')
      ctx.strokeStyle = g
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + fx * len, y + fy * len)
      ctx.stroke()
    }

    ctx.fillStyle = lit ? '#ffffff' : '#06374d'
    ctx.strokeStyle = lit ? '#ffffff' : CYAN
    ctx.lineWidth = 3
    if (u.kind === 'tank') {
      this.polygon(x, y, u.r, 6, u.face)
      ctx.fill()
      ctx.stroke()
      ctx.strokeStyle = ICE
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(x, y, u.r + 6, u.face - 0.75, u.face + 0.75)
      ctx.stroke()
    } else if (u.kind === 'marksman') {
      ctx.save()
      ctx.strokeStyle = ICE
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + fx * (u.r + 11), y + fy * (u.r + 11))
      ctx.stroke()
      ctx.restore()
      this.polygon(x, y, u.r + 2, 4, u.face)
      ctx.fill()
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.arc(x, y, u.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.strokeStyle = lit ? CYAN : ICE
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(x - 7, y)
      ctx.lineTo(x + 7, y)
      ctx.moveTo(x, y - 7)
      ctx.lineTo(x, y + 7)
      ctx.stroke()
    }
  }

  private assassin(sim: Sim, x: number, y: number) {
    const { ctx } = this
    const a = sim.assassin
    // Recharge ring: the patched value made visible.
    const waiting = sim.dash.left > 0 ? 1 : Math.max(0, sim.dash.readyIn) / Math.max(sim.cooldown, 0.001)
    const charged = 1 - Math.min(1, waiting)
    ctx.lineWidth = 3
    ctx.strokeStyle = 'rgba(255, 49, 140, 0.2)'
    ctx.beginPath()
    ctx.arc(x, y, a.r + 13, 0, Math.PI * 2)
    ctx.stroke()
    if (!sim.result && sim.t > 0) {
      ctx.strokeStyle = MAGENTA
      ctx.beginPath()
      ctx.arc(x, y, a.r + 13, -Math.PI / 2, -Math.PI / 2 + charged * Math.PI * 2)
      ctx.stroke()
    }
    if (a.slow > 0) {
      ctx.strokeStyle = ICE
      ctx.lineWidth = 2
      ctx.setLineDash([5, 6])
      ctx.beginPath()
      ctx.arc(x, y, a.r + 19, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.fillStyle = (this.flash.get('assassin') ?? 0) > 0 ? '#ffffff' : RED
    this.blade(x, y, a.face, a.r)
    ctx.fill()
  }

  private shots(sim: Sim, alpha: number) {
    const { ctx } = this
    for (const p of sim.projectiles) {
      const x = lerp(p.px, p.x, alpha), y = lerp(p.py, p.y, alpha)
      const sp = Math.hypot(p.vx, p.vy), tail = p.from === 'marksman' ? 26 : 16
      ctx.globalAlpha = p.dodged ? 0.35 : 1
      ctx.strokeStyle = 'rgba(0, 174, 239, 0.55)'
      ctx.lineWidth = p.r * 1.3
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x - (p.vx / sp) * tail, y - (p.vy / sp) * tail)
      ctx.stroke()
      ctx.fillStyle = ICE
      ctx.beginPath()
      ctx.arc(x, y, p.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  /** Name and HP bar, with a pale segment trailing recent damage. */
  private plate(u: Unit, x: number, y: number, text: number, dt: number) {
    const { ctx } = this
    const enemy = u.kind === 'assassin'
    const pct = u.hp / u.maxHp
    const lag = Math.max(pct, lerp(this.hpLag.get(u.kind) ?? pct, pct, 1 - Math.exp(-5 * dt)))
    this.hpLag.set(u.kind, lag)
    const w = Math.max(enemy ? 72 : u.kind === 'tank' ? 72 : 58, text * 4.6), h = Math.max(6, text * 0.5)
    const left = Math.min(ARENA.w - w - 4, Math.max(4, x - w / 2))
    // Sit below the unit when there is no headroom.
    const above = y - u.r - 26 - h
    const top = above > text * 1.4 ? above : y + u.r + 26 + text
    ctx.fillStyle = 'rgba(5, 8, 14, 0.85)'
    ctx.fillRect(left - 1.5, top - 1.5, w + 3, h + 3)
    ctx.fillStyle = '#f2d8dc'
    ctx.fillRect(left, top, w * lag, h)
    ctx.fillStyle = enemy ? RED : CYAN
    ctx.fillRect(left, top, w * pct, h)
    ctx.textAlign = 'center'
    ctx.font = `600 ${text}px ${MONO}`
    ctx.fillStyle = enemy ? '#ffb3bb' : '#bfeaff'
    ctx.fillText(UNIT_NAMES[u.kind], left + w / 2, top - text * 0.45)
  }

  private hud(sim: Sim, text: number) {
    const { ctx } = this
    const size = text * 1.2, y = 12 + size
    const time = sim.result?.duration ?? sim.t
    ctx.font = `600 ${size}px ${MONO}`
    ctx.textAlign = 'left'
    ctx.fillStyle = '#8f9bb3'
    ctx.fillText('dashCooldown', 16, y)
    const offset = ctx.measureText('dashCooldown ').width
    ctx.fillStyle = sim.cooldown === COOLDOWN.broken ? '#ff8d98' : ICE
    ctx.fillText(`${sim.cooldown.toFixed(1)}s`, 16 + offset, y)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#e6ebf5'
    ctx.fillText(`${time.toFixed(1)}s`, ARENA.w - 16, y)
    ctx.fillStyle = '#8f9bb3'
    ctx.fillText(`dashes ${sim.dashes}`, ARENA.w - 16 - ctx.measureText('00.0s  ').width, y)
  }
}
