import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { firstOrder } from '#simulation'
import { find } from '#events'
import { drinkFor, drinkModel } from '../../../src/simulation/drink/model.ts'

const { legacy } = drinkModel('caffeine')

const close = (actual: number, expected: number, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + ' vs ' + expected)

test('archived 481-minute grid, all six reference columns', () => {
  const csv = readFileSync(new URL('./fixtures/8h.csv', import.meta.url), 'utf8')
  const rows = csv.trim().split('\n').slice(1)
  const runs = [3, 5, 8].map(h => legacy(h))
  assert.equal(rows.length, 481)
  rows.forEach((row, i) => {
    const [seconds, fast, base, slow, gut, removed, plasma] = row.split(',').map(Number)
    assert.equal(seconds, i * 60)
    const [a, b, c] = runs.map(run => run.at(i))
    close(a.systemic, fast)
    close(b.systemic, base)
    close(c.systemic, slow)
    close(b.gut, gut)
    close(b.removed, removed)
    close(b.plasma, plasma)
  })
})

test('peak time, plasma proxy, endpoint and mass over 24 h', () => {
  for (const [half, peak, proxy, end] of [[3, 45.39, 1.714, 16.71], [5, 52.24, 1.809, 34.17], [8, 58.76, 1.875, 51.11]]) {
    const model = legacy(half, 1440)
    assert.ok(Object.isFrozen(model))
    close(model.peak, peak, 0.005)
    close(model.at(model.peak).plasma, proxy, 0.0005)
    close(model.at(480).systemic, end, 0.005)
    for (let i = 0; i <= 14400; i++) {
      const { gut, systemic, removed, rate } = model.at(i / 10)
      close(gut + systemic + removed, 100, 1e-12)
      close(rate, systemic * Math.LN2 / half)
      assert.ok(Math.min(gut, systemic, removed) >= 0)
    }
  }
})

test('equal and nearly equal rates approach the analytical limit on both sides', () => {
  for (const delta of [0, 1e-14, -1e-14, 1e-10, -1e-10]) {
    const curve = firstOrder(4, 4 + delta)
    close(curve.peak, 0.25)
    for (const t of [0, 1e-12, 0.25, 1, 24]) close(curve.systemic(t), 4 * t * Math.exp(-4 * t))
  }
})

test('only permitted assumptions and timestamps reach the model', () => {
  for (const half of [0, 4, NaN, 10]) assert.throws(() => legacy(half), RangeError)
  for (const t of [-1, 481, NaN, Infinity]) assert.throws(() => legacy().at(t), RangeError)
  assert.deepEqual(legacy().at(0), { gut: 100, systemic: 0, plasma: 0, removed: 0, rate: 0 })
})

test('drink selection requires a matched active solute and breakdown product', () => {
  const definition = find('coffee')
  assert.equal(definition.kind, 'directed')
  if (definition.kind !== 'directed') return
  const { solutes } = definition
  assert.equal(drinkFor(definition).chemistry.substance, solutes.plasma)
  for (const overrides of [{ plasma: 'unknown' }, { plasma: 'constructor' },
    { venous: solutes.primaryPlasma }, { primaryPlasma: solutes.plasma }]) {
    assert.throws(() => drinkFor({ ...definition, solutes: { ...solutes, ...overrides } }), RangeError)
  }
})
