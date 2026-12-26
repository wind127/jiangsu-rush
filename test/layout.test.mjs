import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Race } from '../docs/lib/race.js'
import { counties } from '../docs/lib/places.js'
import { badges, course, face, layoutLabels, MAX_VISIBLE } from '../docs/lib/layout.js'
import { Session } from '../docs/lib/session.js'

function fleet() {
  const r = new Race({ id: 'full', seconds: 600 })
  for (const p of counties) r.apply({ id: p.id, kind: 'chat', text: '加' + p.label }, p.id, 'host')
  return r
}

function separate(a, b) {
  return a.x + a.w <= b.x || a.y + a.h <= b.y || b.x + b.w <= a.x || b.y + b.h <= a.y
}

test('a 95-way tie fits on the deck, shows the latest team and does not collapse at the start', () => {
  const r = fleet()
  const items = course(r.snapshot())
  assert.equal(items.length, MAX_VISIBLE)
  assert.ok(items.every(p => p.t >= 0 && p.t <= 1))
  assert.ok(items.some(p => p.team.id === counties.at(-1).id))
  const faces = items.map(face)
  for (const [i, a] of faces.entries()) assert.ok(faces.slice(i + 1).every(b => separate(a, b)))
})

test('the second and third pennants stay separate at the right bend after 192.5 seconds', () => {
  const race = fleet()
  race.advanceTo(192500)
  const items = course(race.snapshot())
  const boxes = layoutLabels(items)
  assert.equal(boxes.length, items.length)
  for (const [i, a] of boxes.entries()) {
    assert.ok(boxes.slice(i + 1).every(b => separate(a, b)))
    assert.ok(items.every(p => separate(a, face(p))))
  }
})

test('rotation covers a full field without dropping the podium', () => {
  const r = fleet(), visible = new Set()
  for (let t = 0; t < 250000; t += 5500) {
    r.advanceTo(t)
    const items = course(r.snapshot())
    assert.deepEqual(items.slice(0, 3).map(p => p.rank), [0, 1, 2])
    for (const p of items) visible.add(p.team.id)
  }
  assert.equal(visible.size, 95)
})

test('the sprint and streak notices cannot hide the leaders in the last ten seconds', () => {
  const clock = { x: 130, y: 132, w: 280, h: 34 }
  const { streak, sprint } = badges
  assert.ok(separate(streak, sprint) && separate(streak, clock) && separate(sprint, clock))
  for (let seed = 32; seed <= 36; seed++) {
    const session = new Session({ seed })
    for (let t = 170000; t < 180000; t += 250) {
      session.tick(t)
      const labels = layoutLabels(course(session.snapshot()))
      assert.ok(labels.every(a => [streak, sprint, clock].every(b => separate(a, b))))
    }
  }
})
