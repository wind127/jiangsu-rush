// Keep the server at 5 snapshots/s while rendering 20 sampled frames/s.
// These are direct synthetic host commands, not a platform capacity claim.
import { Race } from '../docs/lib/race.js'
import { counties } from '../docs/lib/places.js'
import { course, face, layoutLabels, MAX_VISIBLE } from '../docs/lib/layout.js'

const powers = ['金龙', '冰封', '纸鸢', '祥云', '锦鲤', '加油', '加油', '加油']
const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
const collisions = boxes => boxes.some((a, i) => boxes.slice(i + 1).some(b => intersects(a, b)))
const out = b => b.y < 168 || b.y + b.h > 845 || b.x < 0 || b.x + b.w > 540

export function crowd(seed = 3210) {
  let x = seed
  function pick(n) {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0
    return Math.floor(x * n / 4294967296)
  }
  const result = {
    seed, frames: 0, flags: 0, attempted: 0, capacityRejects: 0, freshFrames: 0,
    errors: { outsideTrack: 0, outsideStage: 0, faceOverlap: 0, flagOnFace: 0, flagOverlap: 0, missing: 0, latest: 0 },
  }
  const errors = result.errors
  for (const batch of [1, 5, 20, 50, 6]) {
    const race = new Race({ id: 'crowd', seconds: 300 })
    const previous = new Map()
    const teams = [...counties]
    for (let i = teams.length; i > 1; i--) {
      const j = pick(i)
      const last = teams[i - 1]
      teams[i - 1] = teams[j]
      teams[j] = last
    }
    for (const p of teams) {
      const joined = race.apply({ id: p.id, kind: 'chat', text: '加' + p.label }, p.id, 'host')
      if (!joined.ok) throw new Error('Failed to build 95-team race')
    }
    let state
    for (let t = 0; t < 300000; t += 50) {
      race.advanceTo(t)
      if (t % 200 === 0) {
        for (let i = 0; i < batch; i++) {
          const p = teams[pick(teams.length)]
          const res = race.apply({ id: t + '-' + i, kind: 'chat', text: powers[pick(powers.length)] }, p.id, 'host')
          result.attempted++
          if (res.error === 'capacity') result.capacityRejects++
          if (!res.ok && !['thaw', 'capacity'].includes(res.error)) throw new Error(res.error)
        }
        state = race.snapshot()
      }
      const items = course(state, previous, 50)
      const faces = items.map(face)
      const labels = layoutLabels(items)
      result.frames++
      result.flags += labels.length
      if (items.some(p => p.t < 0 || p.t > 1)) errors.outsideTrack++
      if (faces.some(out) || labels.some(out)) errors.outsideStage++
      if (collisions(faces)) errors.faceOverlap++
      if (labels.some(b => faces.some(f => intersects(f, b)))) errors.flagOnFace++
      if (collisions(labels)) errors.flagOverlap++
      if (labels.length !== MAX_VISIBLE || labels.filter(b => b.item.rank < 3).length !== 3) errors.missing++
      const last = state.feed[0]
      if (state.time - last.at <= 4500) {
        result.freshFrames++
        if (!labels.some(b => b.item.team.id === last.id)) errors.latest++
      }
    }
  }
  return result
}
