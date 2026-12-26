export const W = 540
export const H = 960
export const ink = '#192e33'
export const sans = '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif'
export const brush = 'RushBrush,"STKaiti","KaiTi",serif'
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

const paths = new Map()
export function shape(c, d, fill, stroke, width = 1) {
  if (!paths.has(d)) paths.set(d, new Path2D(d))
  const path = paths.get(d)
  if (fill) {
    c.fillStyle = fill
    c.fill(path)
  }
  if (stroke) {
    c.lineWidth = width
    c.strokeStyle = stroke
    c.stroke(path)
  }
}

export function oval(c, x, y, rx, ry, fill, stroke, width = 1, tilt = 0) {
  c.beginPath()
  c.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2)
  paint(c, fill, stroke, width)
}

export function paint(c, fill, stroke, width = 1) {
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = width
    c.stroke()
  }
}

export function line(c, x, y, u, v, color, width = 1) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(u, v)
  paint(c, null, color, width)
}

export function poly(c, points, fill, stroke, width) {
  c.beginPath()
  c.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y)
  c.closePath()
  paint(c, fill, stroke, width)
}

export function rect(c, x, y, w, h, r, fill, stroke, width) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  paint(c, fill, stroke, width)
}

export function text(c, value, x, y, size, color, options = {}) {
  const { weight = 700, font = sans, align = 'center', outline, width = 3, max = W } = options
  c.fillStyle = color
  c.font = weight + ' ' + size + 'px ' + font
  c.textAlign = align
  c.textBaseline = 'middle'
  if (outline) {
    c.lineWidth = width
    c.strokeStyle = outline
    c.strokeText(value, x, y, max)
  }
  c.fillText(value, x, y, max)
}

export function gradient(c, y, stop, ...colors) {
  const g = c.createLinearGradient(0, y, 0, stop)
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}

export function layer(scale, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const c = canvas.getContext('2d')
  c.scale(scale, scale)
  c.lineJoin = c.lineCap = 'round'
  draw(c)
  return canvas
}

export function timecode(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
}
