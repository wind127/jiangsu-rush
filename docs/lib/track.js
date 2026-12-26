import { W, H, gradient, line, oval, paint, poly, rect, clamp } from './paint.js'

// An elevated plank road. Sample by distance in the road plane, then project
// its normals so the deck narrows on the way to the pavilion.
const curves = [
  [54, 799, 200, 844, 481, 811, 470, 739],
  [470, 739, 458, 658, 55, 739, 66, 610],
  [66, 610, 76, 517, 459, 602, 461, 483],
  [461, 483, 463, 399, 95, 486, 101, 363],
  [101, 363, 107, 286, 401, 343, 389, 271],
  [389, 271, 385, 246, 352, 242, 322, 239],
]
const perspective = 0.47
const samples = []
let distance = 0
for (const [x0, y0, x1, y1, x2, y2, x3, y3] of curves) {
  for (let i = 0; i <= 200; i++) {
    const t = i / 200
    const u = 1 - t
    const cubic = (a, b, c, d) => u ** 3 * a + 3 * u ** 2 * t * b + 3 * u * t ** 2 * c + t ** 3 * d
    const tangent = (a, b, c, d) => u * u * (b - a) + 2 * u * t * (c - b) + t * t * (d - c)
    const x = cubic(x0, x1, x2, x3)
    const y = cubic(y0, y1, y2, y3)
    const dx = tangent(x0, x1, x2, x3)
    const dy = tangent(y0, y1, y2, y3) / perspective
    const norm = Math.hypot(dx, dy)
    const prev = samples.at(-1)
    if (prev) distance += Math.hypot(x - prev.x, (y - prev.y) / perspective)
    samples.push({ x, y, d: distance, nx: -dy / norm, ny: dx / norm * perspective, dir: dx > 0 ? 1 : -1 })
  }
}

const points = []
let cursor = 0
for (let i = 0; i <= 1200; i++) {
  const d = distance * i / 1200
  while (cursor < samples.length - 1 && samples[cursor + 1].d < d) cursor++
  const a = samples[cursor], b = samples[cursor + 1] ?? a
  const r = (d - a.d) / (b.d - a.d || 1)
  const lerp = field => a[field] + (b[field] - a[field]) * r
  const t = i / 1200
  points.push({ x: lerp('x'), y: lerp('y'), nx: lerp('nx'), ny: lerp('ny'),
    dir: a.dir, size: 1.08 - t * 0.61, t })
}

export function along(t) {
  return points[clamp(Math.round(t * 1200), 0, 1200)]
}

function edge(p, side, height = 0) {
  return { x: p.x + p.nx * side * p.size, y: p.y + (p.ny * side + height) * p.size }
}

function post(c, p, side) {
  const a = edge(p, side)
  const s = p.size
  c.save()
  c.translate(a.x, a.y)
  c.scale(s, s)
  rect(c, -2.8, -16, 5.6, 18, 1.2, '#754128', '#492d20', 0.8)
  line(c, -1.1, -14, -1.1, -1, '#d48d4e', 1.7)
  rect(c, -3.1, -13, 6.2, 2, 0.4, '#e7b761')
  oval(c, 0, -16, 3.2, 1.9, '#f2ce87', '#754326', 0.9)
  c.restore()
}

function lantern(c, p, side) {
  const a = edge(p, side)
  c.save()
  c.translate(a.x, a.y)
  const s = p.size
  c.scale(s, s)
  const sign = a.x < W / 2 ? -1 : 1
  line(c, 0, 1, 0, -42, '#623626', 4.5)
  line(c, 0, -40, sign * 17, -40, '#6d3926', 3.5)
  c.translate(sign * 14, -25)
  line(c, 0, -15, 0, 16, '#ba4021', 2.4)
  oval(c, 0, 0, 8.2, 9, '#c92f21', '#773621', 1.2)
  oval(c, 0, 0, 5.5, 8.5, '#ff5526')
  oval(c, -1.6, -1, 2.3, 5.2, '#ffa23f')
  for (const y of [-9, 8]) rect(c, -3.6, y, 7.2, 2.2, 0.4, '#ffce62', '#81351c', 0.7)
  c.restore()
}

function deck(c) {
  c.save()
  c.lineJoin = 'round'
  c.lineCap = 'round'
  for (let i = 1200; i > 0; i -= 4) {
    const a = points[i], b = points[i - 4]
    for (const side of [-41, 41]) {
      const band = (top, bottom, color) => poly(c, [edge(a, side, top), edge(b, side, top),
        edge(b, side, bottom), edge(a, side, bottom)], color, color, 0.65)
      band(0, 13, '#55372a')
      band(3, 11.3, i % 24 === 0 ? '#824829' : '#955a36')
      band(0, 3, '#c68346')
      band(9.4, 10.6, '#cf8c4d')
    }
  }
  const warm = ['#f5d099', '#f9d7a0', '#eec18b', '#f6ce90', '#f8d19c', '#f5c783']
  let index = 0
  for (let i = 1200; i > 0;) {
    const a = points[i]
    const step = Math.min(i, Math.round(9.2 * a.size))
    const b = points[i - step]
    const width = 42 + Math.sin(i) * 0.7
    poly(c, [edge(a, -width), edge(a, width), edge(b, width), edge(b, -width)],
      warm[index++ % warm.length], '#bf834c', a.size * 1.25)
    for (let k = 0; k < 3; k++) {
      const q = points[i - Math.floor(step * (0.2 + 0.3 * k))]
      const from = k === 0 ? -38 : -32 + Math.sin(i + k) * 20
      const l = edge(q, from)
      const r = edge(q, k === 0 ? 37 : from + 20 + k * 5)
      line(c, l.x, l.y, r.x, r.y, k === 0 ? '#fff4c5' : '#cb87482e', q.size * 0.9)
    }
    for (const side of [-1, 1]) {
      const nail = edge(points[i - Math.floor(step / 2)], side * 33.5)
      oval(c, nail.x, nail.y, 1.05 * a.size, 0.72 * a.size, '#a36536')
    }
    i -= step
  }
  for (const side of [-39, 39]) {
    for (const [h, col, w] of [[0, '#704224', 3], [-1, '#f1bb6f', 1.6]]) {
      c.beginPath()
      for (const p of points) {
        const a = edge(p, side, h)
        c.lineTo(a.x, a.y)
      }
      paint(c, null, col, w)
    }
  }
  c.restore()
}

export function rails(c, front) {
  for (const side of [-38, 38]) {
    for (let i = 0; i < 1200;) {
      const a = points[i]
      const j = Math.min(i + Math.round(a.size * 33), 1200)
      const b = points[j]
      if ((a.ny * side > 0) === front) {
        const p = edge(a, side, -10), q = edge(b, side, -10)
        const m = edge(points[Math.round((i + j) / 2)], side, -1.5)
        for (const [offset, color, width] of [[0, '#593621', 2.8], [-0.7, '#cfa067', 1.25]]) {
          c.beginPath()
          c.moveTo(p.x, p.y + offset)
          c.quadraticCurveTo(m.x, m.y + offset, q.x, q.y + offset)
          paint(c, null, color, width * a.size)
        }
        post(c, a, side)
      }
      i = j
    }
  }
  if (front) {
    for (const t of [0.196, 0.416, 0.638, 0.838]) {
      const p = along(t)
      lantern(c, p, p.x < W / 2 ? -38 : 38)
    }
  }
}

export function backdrop(c, art) {
  c.drawImage(art.mountain, 0, 0, W, H)
  // A light ground shadow below the high timber deck.
  c.save()
  c.globalAlpha = 0.18
  for (let i = 0; i < points.length; i += 3) {
    const p = points[i]
    if (i === 0) c.beginPath()
    c.lineTo(p.x, p.y + p.size * 21)
  }
  c.shadowColor = '#5f4b32'
  c.shadowBlur = 18
  paint(c, null, '#78503477', 20)
  c.restore()
  deck(c)
  rails(c, false)
  c.fillStyle = gradient(c, 229, 555, '#fffee851', '#fff7d70a', '#fff0bf00')
  c.fillRect(0, 230, W, 355)
}
