/**
 * The fight simulation. No DOM, no rendering, no wall clock: it takes a dash cooldown and a seed and
 * advances in fixed steps, so a given patch always produces the same replay and every outcome can be
 * checked from Node (see tests/balance.test.ts).
 *
 * Nothing in here branches on "is the cooldown balanced". The cooldown only controls how soon the
 * Assassin may dash again; who wins follows from movement, aim lag, projectiles and collisions.
 */

export const ARENA = { w: 960, h: 540 } as const
export const STEP = 1 / 120
export const COOLDOWN = { min: 0.1, max: 5, step: 0.1, broken: 0.1 } as const
/** Seconds of choreographed positioning before the AI takes over. */
export const OPENING = 0.7
const TIME_LIMIT = 15
export const REPLAY_SEED = 1106

export const TUNING = {
  assassin: {
    hp: 180, speed: 205, radius: 15, mass: 1,
    dashDistance: 275, dashDuration: 0.14, dashDamage: 36,
    slashDamage: 8, slashInterval: 0.5, slashReach: 20,
  },
  tank: { hp: 260, speed: 125, radius: 25, mass: 3, slamDamage: 35, slamRadius: 120, slamWindup: 0.4, slamInterval: 2 },
  marksman: { hp: 94, speed: 125, radius: 15, mass: 1, shotDamage: 14, shotSpeed: 640, shotInterval: 0.5, turnRate: 8 },
  support: { hp: 170, speed: 125, radius: 16, mass: 1.1, shotDamage: 21, shotSpeed: 460, shotInterval: 0.9, turnRate: 6.2, heal: 4, healInterval: 2 },
  /** Extra aim error (radians) right after a dash, fading with the time constant below. */
  aimShock: 0.6,
  aimRecovery: 0.7,
}
export type Tuning = typeof TUNING

export type UnitKind = 'assassin' | 'tank' | 'marksman' | 'support'
export type DefenderKind = Exclude<UnitKind, 'assassin'>

export interface Unit {
  kind: UnitKind
  x: number; y: number
  /** Position at the previous step, for render interpolation. */
  px: number; py: number
  vx: number; vy: number
  r: number; mass: number
  hp: number; maxHp: number
  alive: boolean
  face: number
  attackIn: number
  abilityIn: number
  /** Tank slam wind-up remaining; 0 when idle. */
  windup: number
  slow: number
}

export interface Projectile {
  id: number
  from: 'marksman' | 'support'
  x: number; y: number; px: number; py: number
  vx: number; vy: number
  r: number; damage: number; slow: number
  dodged: boolean
}

export type SimEvent = { t: number; x: number; y: number } & (
  | { type: 'dash'; angle: number }
  | { type: 'dashHit' | 'slash'; target: DefenderKind; damage: number }
  | { type: 'shot'; from: 'marksman' | 'support'; angle: number }
  | { type: 'shotHit'; from: 'marksman' | 'support'; damage: number }
  | { type: 'dodge' }
  | { type: 'slam'; damage: number }
  | { type: 'heal'; target: DefenderKind; amount: number }
  | { type: 'death'; who: UnitKind }
  | { type: 'end' }
)

export type Verdict = 'broken' | 'balanced' | 'nerfed'

export interface FightResult {
  cooldown: number
  verdict: Verdict
  duration: number
  defendersSurvived: number
  assassinHpPct: number
  dashes: number
  dodges: number
  timedOut: boolean
}

export interface Sim {
  cooldown: number
  t: number
  assassin: Unit
  defenders: Unit[]
  projectiles: Projectile[]
  dash: { left: number; dx: number; dy: number; hit: Set<UnitKind>; readyIn: number; sinceLast: number }
  dashes: number
  dodges: number
  events: SimEvent[]
  result: FightResult | null
  rng: () => number
  tuning: Tuning
  nextId: number
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Browsers may disagree on the last bit of transcendental functions, and a fight is chaotic enough to
// amplify that into a different winner. Rounding those results (and using sqrt, which IEEE 754 pins
// down exactly, instead of hypot) keeps replays identical across Chrome, Safari and Firefox.
const snap = (v: number) => Math.round(v * 1e9) / 1e9
const sin = (a: number) => snap(Math.sin(a))
const cos = (a: number) => snap(Math.cos(a))
const exp = (a: number) => snap(Math.exp(a))
const atan2 = (y: number, x: number) => snap(Math.atan2(y, x))
const hypot = (x: number, y: number) => Math.sqrt(x * x + y * y)

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const wrapAngle = (a: number) => atan2(sin(a), cos(a))

/** Snap any input to a legal slider value. */
export function clampCooldown(v: number) {
  return Math.round(clamp(v, COOLDOWN.min, COOLDOWN.max) * 10) / 10
}

function unit(kind: UnitKind, x: number, y: number, face: number, t: Tuning): Unit {
  const c = t[kind]
  return {
    kind, x, y, px: x, py: y, vx: 0, vy: 0, r: c.radius, mass: c.mass, hp: c.hp, maxHp: c.hp,
    alive: true, face, attackIn: 0, abilityIn: 0, windup: 0, slow: 0,
  }
}

export function createSim(cooldown: number, seed = REPLAY_SEED, tuning: Tuning = TUNING): Sim {
  const tank = unit('tank', 640, 330, Math.PI, tuning)
  const marksman = unit('marksman', 700, 205, Math.PI, tuning)
  const support = unit('support', 790, 325, Math.PI, tuning)
  // Opening volley: the Marksman shoots first, the Support follows.
  marksman.attackIn = OPENING - 0.15
  support.attackIn = OPENING + 0.35
  support.abilityIn = tuning.support.healInterval
  tank.abilityIn = OPENING + 0.6
  return {
    cooldown, t: 0,
    assassin: unit('assassin', 130, 285, 0, tuning),
    defenders: [tank, marksman, support],
    projectiles: [],
    dash: { left: 0, dx: 0, dy: 0, hit: new Set(), readyIn: OPENING, sinceLast: 10 },
    dashes: 0, dodges: 0, events: [], result: null, rng: mulberry32(seed), tuning, nextId: 1,
  }
}

/** Accelerate towards a desired velocity; `grip` is how quickly the unit gets there. */
function steer(u: Unit, dx: number, dy: number, speed: number, dt: number, grip = 9) {
  const len = hypot(dx, dy)
  const s = u.slow > 0 ? speed * 0.45 : speed
  const tx = len > 1e-6 ? (dx / len) * s : 0
  const ty = len > 1e-6 ? (dy / len) * s : 0
  const k = 1 - exp(-grip * dt)
  u.vx += (tx - u.vx) * k
  u.vy += (ty - u.vy) * k
}

function hurt(sim: Sim, u: Unit, damage: number) {
  if (!u.alive) return
  u.hp = Math.max(0, u.hp - damage)
  if (u.hp === 0) {
    u.alive = false
    u.windup = 0
    sim.events.push({ type: 'death', who: u.kind, t: sim.t, x: u.x, y: u.y })
  }
}

function pickTarget(sim: Sim): Unit | null {
  const a = sim.assassin
  let best: Unit | null = null
  let bestScore = Infinity
  for (const d of sim.defenders) {
    if (!d.alive) continue
    // Squishies first, wounded first, then whoever is closest.
    const score = hypot(d.x - a.x, d.y - a.y) + d.hp * 1.6 + (d.kind === 'marksman' ? -120 : 0)
    if (score < bestScore) { bestScore = score; best = d }
  }
  return best
}

function incomingShot(sim: Sim) {
  const a = sim.assassin
  return sim.projectiles.some((p) => {
    const rx = a.x - p.x, ry = a.y - p.y
    const sp = hypot(p.vx, p.vy)
    const along = (rx * p.vx + ry * p.vy) / sp
    if (along < 0 || along > sp * 0.18) return false
    return Math.abs(rx * p.vy - ry * p.vx) / sp < a.r + p.r + 6
  })
}

function stepAssassin(sim: Sim, dt: number) {
  const a = sim.assassin, c = sim.tuning.assassin, dash = sim.dash
  a.slow = Math.max(0, a.slow - dt)
  a.attackIn -= dt
  dash.sinceLast += dt

  if (dash.left > 0) {
    dash.left -= dt
    if (dash.left <= 0) {
      dash.left = 0
      dash.readyIn = sim.cooldown
      dash.sinceLast = 0
      a.vx = dash.dx * c.speed
      a.vy = dash.dy * c.speed
    }
    return
  }
  dash.readyIn -= dt

  const target = pickTarget(sim)
  if (!target) return
  const dx = target.x - a.x, dy = target.y - a.y
  const dist = hypot(dx, dy) || 1

  if (dash.readyIn <= 0 && (dist < c.dashDistance + 60 || incomingShot(sim))) {
    const angle = atan2(dy, dx) + (sim.rng() - 0.5) * 0.16
    const speed = c.dashDistance / c.dashDuration
    dash.left = c.dashDuration
    dash.dx = cos(angle)
    dash.dy = sin(angle)
    dash.hit = new Set()
    a.vx = dash.dx * speed
    a.vy = dash.dy * speed
    a.face = angle
    a.slow = 0
    sim.dashes++
    sim.events.push({ type: 'dash', angle, t: sim.t, x: a.x, y: a.y })
    return
  }

  // On foot: weave towards the target.
  const weave = sin(sim.t * 5.2) * 0.45
  const ang = atan2(dy, dx) + (dist > 70 ? weave : 0)
  steer(a, cos(ang), sin(ang), c.speed, dt)
  a.face += wrapAngle(atan2(dy, dx) - a.face) * Math.min(1, dt * 14)

  if (a.attackIn <= 0 && dist < a.r + target.r + c.slashReach) {
    a.attackIn = c.slashInterval
    target.vx += (dx / dist) * 60
    target.vy += (dy / dist) * 60
    sim.events.push({ type: 'slash', target: target.kind as DefenderKind, damage: c.slashDamage, t: sim.t, x: target.x, y: target.y })
    hurt(sim, target, c.slashDamage)
  }
}

function shoot(sim: Sim, u: Unit, kind: 'marksman' | 'support') {
  const c = sim.tuning[kind]
  const shock = sim.tuning.aimShock * exp(-sim.dash.sinceLast / sim.tuning.aimRecovery)
  const angle = u.face + (sim.rng() - 0.5) * 2 * (0.03 + shock)
  const x = u.x + cos(angle) * (u.r + 6), y = u.y + sin(angle) * (u.r + 6)
  sim.projectiles.push({
    id: sim.nextId++, from: kind, x, y, px: x, py: y,
    vx: cos(angle) * c.shotSpeed, vy: sin(angle) * c.shotSpeed,
    r: kind === 'marksman' ? 4 : 8, damage: c.shotDamage, slow: kind === 'support' ? 0.8 : 0, dodged: false,
  })
  u.vx -= cos(angle) * 35
  u.vy -= sin(angle) * 35
  u.attackIn = c.shotInterval
  sim.events.push({ type: 'shot', from: kind, angle, t: sim.t, x, y })
}

function stepGunner(sim: Sim, u: Unit, kind: 'marksman' | 'support', dt: number) {
  const a = sim.assassin, c = sim.tuning[kind]
  const dx = a.x - u.x, dy = a.y - u.y
  const dist = hypot(dx, dy) || 1

  // Lead the target, but only as fast as this unit can physically turn.
  const flight = dist / c.shotSpeed
  const leadX = sim.dash.left > 0 ? 0 : a.vx * flight, leadY = sim.dash.left > 0 ? 0 : a.vy * flight
  const err = wrapAngle(atan2(dy + leadY, dx + leadX) - u.face)
  u.face = wrapAngle(u.face + clamp(err, -c.turnRate * dt, c.turnRate * dt))

  // Kite: back off when crowded, close in when far, and drift away from walls.
  const want = kind === 'marksman' ? 250 : 220
  const push = clamp((want - dist) / 60, -1, 1)
  const side = kind === 'marksman' ? 1 : -1
  let mx = (-dx / dist) * push + (-dy / dist) * 0.35 * side
  let my = (-dy / dist) * push + (dx / dist) * 0.35 * side
  mx += clamp((110 - u.x) / 60, 0, 1.4) - clamp((u.x - (ARENA.w - 110)) / 60, 0, 1.4)
  my += clamp((95 - u.y) / 60, 0, 1.4) - clamp((u.y - (ARENA.h - 95)) / 60, 0, 1.4)
  steer(u, mx, my, c.speed, dt, 6)

  u.attackIn -= dt
  if (u.attackIn <= 0 && Math.abs(err) < 0.6) shoot(sim, u, kind)
}

function stepDefenders(sim: Sim, dt: number) {
  const a = sim.assassin
  for (const u of sim.defenders) {
    if (!u.alive) continue
    if (u.kind === 'tank') {
      const c = sim.tuning.tank
      const dist = hypot(a.x - u.x, a.y - u.y) || 1
      u.face += wrapAngle(atan2(a.y - u.y, a.x - u.x) - u.face) * Math.min(1, dt * 6)
      u.abilityIn -= dt
      if (u.windup > 0) {
        steer(u, 0, 0, 0, dt)
        u.windup -= dt
        if (u.windup <= 0) {
          u.windup = 0
          u.abilityIn = c.slamInterval
          const lands = dist < c.slamRadius + a.r && sim.dash.left === 0
          sim.events.push({ type: 'slam', damage: lands ? c.slamDamage : 0, t: sim.t, x: u.x, y: u.y })
          if (lands) {
            a.vx += ((a.x - u.x) / dist) * 260
            a.vy += ((a.y - u.y) / dist) * 260
            a.slow = Math.max(a.slow, 1)
            hurt(sim, a, c.slamDamage)
          }
        }
      } else {
        steer(u, a.x - u.x, a.y - u.y, dist > 55 ? c.speed : 0, dt, 5)
        if (u.abilityIn <= 0 && dist < c.slamRadius * 0.85) u.windup = c.slamWindup
      }
      continue
    }
    stepGunner(sim, u, u.kind as 'marksman' | 'support', dt)
    if (u.kind === 'support') {
      u.abilityIn -= dt
      if (u.abilityIn <= 0) {
        const c = sim.tuning.support
        const hurtAlly = sim.defenders
          .filter((d) => d.alive && d.hp < d.maxHp)
          .sort((p, q) => p.hp / p.maxHp - q.hp / q.maxHp)[0]
        if (hurtAlly) {
          hurtAlly.hp = Math.min(hurtAlly.maxHp, hurtAlly.hp + c.heal)
          u.abilityIn = c.healInterval
          sim.events.push({ type: 'heal', target: hurtAlly.kind as DefenderKind, amount: c.heal, t: sim.t, x: hurtAlly.x, y: hurtAlly.y })
        }
      }
    }
  }
}

/** Distance from point (cx, cy) to the segment travelled this step. */
function sweepDistance(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number) {
  const dx = x1 - x0, dy = y1 - y0
  const len2 = dx * dx + dy * dy
  const k = len2 > 0 ? clamp(((cx - x0) * dx + (cy - y0) * dy) / len2, 0, 1) : 0
  return hypot(x0 + dx * k - cx, y0 + dy * k - cy)
}

function integrate(sim: Sim, dt: number) {
  const units = [sim.assassin, ...sim.defenders]
  for (const u of units) {
    u.px = u.x
    u.py = u.y
    if (!u.alive) {
      const k = exp(-4 * dt)
      u.vx *= k
      u.vy *= k
    }
    u.x += u.vx * dt
    u.y += u.vy * dt
    if (u.x < u.r) { u.x = u.r; u.vx = Math.abs(u.vx) * 0.3 }
    if (u.x > ARENA.w - u.r) { u.x = ARENA.w - u.r; u.vx = -Math.abs(u.vx) * 0.3 }
    if (u.y < u.r) { u.y = u.r; u.vy = Math.abs(u.vy) * 0.3 }
    if (u.y > ARENA.h - u.r) { u.y = ARENA.h - u.r; u.vy = -Math.abs(u.vy) * 0.3 }
  }

  // Body collisions. A dashing Assassin phases through everyone.
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const p = units[i], q = units[j]
      if (!p.alive || !q.alive || (i === 0 && sim.dash.left > 0)) continue
      const dx = q.x - p.x, dy = q.y - p.y
      const d = hypot(dx, dy) || 0.001
      const overlap = p.r + q.r - d
      if (overlap <= 0) continue
      const nx = dx / d, ny = dy / d, total = p.mass + q.mass
      p.x -= nx * overlap * (q.mass / total)
      p.y -= ny * overlap * (q.mass / total)
      q.x += nx * overlap * (p.mass / total)
      q.y += ny * overlap * (p.mass / total)
      const closing = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny
      if (closing < 0) {
        const imp = (-1.2 * closing) / (1 / p.mass + 1 / q.mass)
        p.vx -= (imp / p.mass) * nx
        p.vy -= (imp / p.mass) * ny
        q.vx += (imp / q.mass) * nx
        q.vy += (imp / q.mass) * ny
      }
    }
  }
}

function stepDashHits(sim: Sim) {
  const a = sim.assassin, c = sim.tuning.assassin, dash = sim.dash
  if (dash.left <= 0) return
  for (const d of sim.defenders) {
    if (!d.alive || dash.hit.has(d.kind)) continue
    if (sweepDistance(a.px, a.py, a.x, a.y, d.x, d.y) > a.r + d.r + 8) continue
    dash.hit.add(d.kind)
    d.vx += dash.dx * (180 / d.mass)
    d.vy += dash.dy * (180 / d.mass)
    sim.events.push({ type: 'dashHit', target: d.kind as DefenderKind, damage: c.dashDamage, t: sim.t, x: d.x, y: d.y })
    hurt(sim, d, c.dashDamage)
  }
}

function stepProjectiles(sim: Sim, dt: number) {
  const a = sim.assassin
  sim.projectiles = sim.projectiles.filter((p) => {
    p.px = p.x
    p.py = p.y
    p.x += p.vx * dt
    p.y += p.vy * dt
    if (p.x < -20 || p.y < -20 || p.x > ARENA.w + 20 || p.y > ARENA.h + 20) return false
    if (sim.result || !a.alive) return true
    // Sweep in the Assassin's frame so neither fast shots nor dashes can tunnel.
    const hit = sweepDistance(p.px - a.px, p.py - a.py, p.x - a.x, p.y - a.y, 0, 0) < a.r + p.r
    if (!hit) return true
    if (sim.dash.left > 0) {
      if (!p.dodged) {
        p.dodged = true
        sim.dodges++
        sim.events.push({ type: 'dodge', t: sim.t, x: a.x, y: a.y })
      }
      return true
    }
    // A shot already phased through stays harmless.
    if (p.dodged) return true
    const sp = hypot(p.vx, p.vy)
    a.vx += (p.vx / sp) * 45
    a.vy += (p.vy / sp) * 45
    a.slow = Math.max(a.slow, p.slow)
    sim.events.push({ type: 'shotHit', from: p.from, damage: p.damage, t: sim.t, x: p.x, y: p.y })
    hurt(sim, a, p.damage)
    return false
  })
}

/** The verdict reads only the physical end state, never the cooldown that caused it. */
export function judge(assassinHpPct: number, defendersSurvived: number): Verdict {
  if (assassinHpPct <= 0) return defendersSurvived === 3 ? 'nerfed' : 'balanced'
  if (defendersSurvived === 0) return assassinHpPct <= 0.25 ? 'balanced' : 'broken'
  return 'balanced'
}

export function step(sim: Sim) {
  const dt = STEP
  sim.t += dt
  if (sim.result) {
    // Aftermath: let bodies slide to a stop and stray shots leave the arena.
    sim.dash.left = 0
    for (const u of [sim.assassin, ...sim.defenders]) if (u.alive) steer(u, 0, 0, 0, dt, 5)
    integrate(sim, dt)
    stepProjectiles(sim, dt)
    return
  }

  if (sim.t < OPENING) {
    // Scripted opening: everyone walks to their mark; the Marksman fires the first shot.
    steer(sim.assassin, 1, -0.12, 340, dt, 6)
    const [tank, marksman, support] = sim.defenders
    steer(tank, -1, 0, 70, dt, 6)
    steer(marksman, -1, 0.1, 60, dt, 6)
    steer(support, -1, 0, 80, dt, 6)
    marksman.attackIn -= dt
    support.attackIn -= dt
    tank.abilityIn -= dt
    marksman.face = atan2(sim.assassin.y - marksman.y, sim.assassin.x - marksman.x)
    if (marksman.attackIn <= 0) shoot(sim, marksman, 'marksman')
    sim.dash.readyIn -= dt
  } else {
    stepAssassin(sim, dt)
    stepDefenders(sim, dt)
  }
  integrate(sim, dt)
  stepDashHits(sim)
  stepProjectiles(sim, dt)

  const left = sim.defenders.filter((d) => d.alive).length
  const timedOut = sim.t >= TIME_LIMIT
  if (!sim.assassin.alive || left === 0 || timedOut) {
    const pct = sim.assassin.hp / sim.assassin.maxHp
    sim.result = {
      cooldown: sim.cooldown, verdict: judge(pct, left), duration: sim.t, defendersSurvived: left,
      assassinHpPct: pct, dashes: sim.dashes, dodges: sim.dodges, timedOut,
    }
    sim.events.push({ type: 'end', t: sim.t, x: sim.assassin.x, y: sim.assassin.y })
  }
}

/** Run a whole fight without rendering. */
export function simulate(cooldown: number, seed = REPLAY_SEED, tuning: Tuning = TUNING): FightResult {
  const sim = createSim(cooldown, seed, tuning)
  while (!sim.result) {
    step(sim)
    sim.events.length = 0
  }
  return sim.result
}
