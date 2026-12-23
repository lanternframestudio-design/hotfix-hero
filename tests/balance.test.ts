import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clampCooldown, simulate } from '../src/game/sim.ts'

// Every value the slider can produce, with the seed the app ships.
const all = Array.from({ length: 50 }, (_, i) => simulate((i + 1) / 10))
const between = (lo: number, hi: number) => all.filter((r) => r.cooldown >= lo && r.cooldown <= hi)

test('no replay hits the time limit', () => {
  assert.deepEqual(all.filter((r) => r.timedOut).map((r) => r.cooldown), [])
})

test('0.1s wipes all three defenders in about five seconds', () => {
  const [r] = all
  assert.equal(r.verdict, 'broken')
  assert.ok(r.duration > 4.5 && r.duration < 5.7, `took ${r.duration}`)
  assert.ok(r.dodges > 0)
})

test('below 1.0s stays broken', () => {
  for (const r of between(0.1, 0.9)) assert.equal(r.verdict, 'broken', `at ${r.cooldown}`)
})

test('1.2s to 2.2s is a close fight with one or two survivors', () => {
  for (const r of between(1.2, 2.2)) {
    assert.equal(r.verdict, 'balanced', `at ${r.cooldown}`)
    assert.ok(r.defendersSurvived === 1 || r.defendersSurvived === 2, `at ${r.cooldown}`)
  }
})

test('3.0s and above strands the assassin after one or two dashes', () => {
  for (const r of between(3, 5)) {
    assert.equal(r.verdict, 'nerfed', `at ${r.cooldown}`)
    assert.ok(r.dashes <= 2, `at ${r.cooldown}`)
  }
})

test('the shape does not depend on the shipped seed', () => {
  const share = (cooldown: number, verdict: string) =>
    Array.from({ length: 100 }, (_, i) => simulate(cooldown, i + 1)).filter((r) => r.verdict === verdict).length
  assert.ok(share(0.1, 'broken') >= 95)
  assert.ok(share(1.5, 'balanced') >= 80)
  assert.ok(share(3.5, 'nerfed') >= 95)
})

test('typed values snap to the slider range', () => {
  assert.equal(clampCooldown(-4), 0.1)
  assert.equal(clampCooldown(99), 5)
  assert.equal(clampCooldown(1.26), 1.3)
})
