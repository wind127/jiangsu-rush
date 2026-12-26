import { along } from './track.js'
import { clamp, W } from './paint.js'
import { places } from './places.js'
import { teamColor } from './runner.js'

export const MAX_VISIBLE = 11
// The clock, streak and sprint notice share one row, clear of the top flags.
export const badges = {
  streak: { x: 8, y: 133, w: 116, h: 32 },
  sprint: { x: 416, y: 133, w: 116, h: 32 },
}
const labelTop = 169, labelBottom = 842

// Give the leaders, recent boosts and a rotating group of challengers screen time.
// The complete ranking always remains available in the control panel.
export function visibleRanks(state) {
  const n = state.teams.length
  if (n <= MAX_VISIBLE) return Array.from({ length: n }, (_, rank) => rank)
  const ranks = new Set([0, 1, 2, 3, 4, 5, 6])
  for (const event of state.feed) {
    if (ranks.size >= MAX_VISIBLE - 2 || state.time - event.at > 4500) break
    const rank = state.teams.findIndex(t => t.id === event.id)
    if (rank >= 0) ranks.add(rank)
  }
  const begin = Math.floor(state.time / 5500) * 2
  for (let i = 0; ranks.size < MAX_VISIBLE; i++) ranks.add(7 + (begin + i) % (n - 7))
  return [...ranks].sort((a, b) => a - b)
}

export function course(state, previous = new Map(), delta = 0) {
  const selected = visibleRanks(state)
  if (!selected.length) return []
  const first = Math.max(1, state.teams[0].meters)
  const n = selected.length
  const progress = state.time / state.duration
  // An elastic camera: the road illustrates rank/gap rather than a fixed finish
  // distance. The result always uses the server's actual meters at the bell.
  const head = state.status === 'finished' ? 0.975 :
    clamp(0.14 + 0.25 * Math.min(n / 6, 1) + 0.50 * (1 - Math.exp(-first / 1400)) + 0.14 * progress,
      0.05 + (n - 1) * 0.054, 0.94)
  let last = 2
  const runners = selected.map((rank, i) => {
    const team = state.teams[rank]
    const place = places.get(team.id)
    const spread = (1 - i / Math.max(1, n - 1)) ** 1.38
    const gap = 0.60 * spread + 0.40 * team.meters / first
    // Reserve the minimum interval for every remaining runner, even if
    // one team gains several large boosts before the next server snapshot.
    const target = clamp(0.03 + (head - 0.03) * gap, 0.03 + (n - i - 1) * 0.047, last - 0.047)
    last = target
    const prev = previous.get(team.id) ?? target
    const d = (target - prev) * (1 - Math.exp(-delta / 180))
    const t = prev + clamp(d, -0.00054 * delta, 0.00054 * delta)
    previous.set(team.id, t)
    const road = along(t)
    const size = rank === 0 ? 0.77 : rank < 3 ? 0.65 : 0.58 + 0.045 * (1 - t)
    const boosting = state.time - team.last < 1650 && (team.last > 0 || !state.demo)
    const mounted = boosting && !team.ice && ['dragon', 'koi', 'kite'].includes(team.effect)
    const carry = (mounted ? 12 : 0) + (team.cloud && !team.ice ? 10 : 0)
    return { x: road.x, y: road.y, roadY: road.y, size, dir: road.dir, t, rank, team, place,
      boosting, mounted, carry, kit: teamColor(place, rank) }
  })
  // A faster cat bounds over a slower one. Keep its contact shadow on the
  // road, and use the lifted position for label placement and face clearance.
  const byHeight = runners.map(p => ({ p, ...face(p) })).sort((a, b) => a.cy - b.cy)
  for (let i = byHeight.length - 2; i >= 0; i--) {
    const a = byHeight[i]
    for (let j = i + 1; j < byHeight.length; j++) {
      const b = byHeight[j]
      const dx = Math.abs(a.cx - b.cx)
      if (dx >= 76) continue
      const contact = dx < (a.w + b.w) / 2 + 2 ? (a.h + b.h) / 2 + 2 : 0
      const arc = clamp(b.cy - 247, 36, 54) * (1 - (dx / 76) ** 2)
      const separation = Math.max(contact, arc)
      const lift = Math.max(0, a.cy - b.cy + separation)
      a.cy -= lift
      a.p.y -= lift
    }
  }
  return runners
}

export function face(p) {
  const cx = p.x + (p.mounted ? 2 : 9) * p.dir * p.size
  const cy = p.y - (67 + p.carry) * p.size
  return { cx, cy, x: cx - 30 * p.size, y: cy - 22 * p.size, w: 60 * p.size, h: 44 * p.size }
}

function overlap(a, b, pad = 3) {
  return Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + pad) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + pad)
}

// Assign text boxes in rank order. Consider either side and the space above
// each cat before allowing a label to cover another runner.
export function layoutLabels(items) {
  const cats = items.map(p => ({
    x: p.x - 44 * p.size, y: p.y - p.size * ((p.rank === 0 ? 117 : 98) + p.carry),
    w: p.size * 88, h: p.size * (95 + p.carry),
  }))
  const boxes = []
  for (const p of items) {
    const podium = p.rank < 3
    const w = podium ? 58 + p.place.label.length * 20 : 21 + p.place.label.length * 17
    const h = podium ? 50 : 26
    const above = p.y - ((p.rank === 0 ? 118 : 98) + p.carry) * p.size - h - 5
    const side = p.x > W / 2 ? -1 : 1
    let best, min = Infinity
    for (const [dx, dy, penalty] of [
      [0, 0, 0], [0.28, 1, 5], [-0.28, 1, 6], [0.76, 34, 10], [-0.76, 34, 11],
      [0, -28, 18], [0.95, 10, 24], [-0.95, 10, 25], [0, 32 + h + 34, 38],
      [0.92, -29, 45], [-0.92, -29, 46], [0, -57, 65],
    ]) {
      const x = clamp(p.x - w / 2 + w * dx * side, 8, W - w - 8)
      const y = clamp(above + dy, labelTop, labelBottom - h)
      const box = { x, y, w, h, item: p }
      const score = penalty + boxes.reduce((s, b) => s + overlap(box, b) * 1000, 0)
        + cats.reduce((s, b) => s + overlap(box, b) * 0.35, 0)
      if (score < min) {
        min = score
        best = box
      }
      if (score === 0) break
    }
    if (boxes.some(b => overlap(b, best, 2)) || cats.some(b => overlap(b, best, 0))) {
      // Crowded switchbacks sometimes need a position between the usual anchors.
      let distance = Infinity
      for (let dy = -100; dy <= 115; dy += 12) {
        for (let dx = -160; dx <= 160; dx += 16) {
          const x = clamp(p.x - w / 2 + dx, 8, W - w - 8)
          const y = clamp(above + dy, labelTop, labelBottom - h)
          const d = (x + w / 2 - p.x) ** 2 + (y - above) ** 2
          if (d >= distance) continue
          const box = { x, y, w, h, item: p }
          if (boxes.some(b => overlap(b, box, 3)) || cats.some(b => overlap(b, box, 0))) continue
          distance = d
          best = box
        }
      }
      // When a pack overtakes on a bend, the closest clear slot can lie
      // outside the local grid. Search the edges of the actual obstacles.
      if (!Number.isFinite(distance)) {
        const obstacles = [...cats, ...boxes]
        const xs = [p.x - w / 2, ...obstacles.flatMap(b => [b.x - w - 4, b.x + b.w + 4])]
        const ys = [above, ...obstacles.flatMap(b => [b.y - h - 4, b.y + b.h + 4])]
        for (const x0 of xs) for (const y0 of ys) {
          const x = clamp(x0, 8, W - w - 8)
          const y = clamp(y0, labelTop, labelBottom - h)
          const d = (x + w / 2 - p.x) ** 2 + (y - above) ** 2
          if (d >= distance) continue
          const box = { x, y, w, h, item: p }
          if (obstacles.some(b => overlap(b, box, 3))) continue
          distance = d
          best = box
        }
      }
    }
    if (podium || !boxes.some(b => overlap(b, best, 0))) boxes.push(best)
  }
  return boxes
}
