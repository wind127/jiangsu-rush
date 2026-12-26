import { line, oval, paint, rect, shape } from './paint.js'

const brown = '#48251f'
const gold = '#ffd65a'
const ivory = '#fff3d7'
const coats = [
  ['#ffad37', '#b74419', '#fff2cd'], ['#f2e9d4', '#61574d', '#ffffff'],
  ['#b0c7d3', '#394255', '#f4f8ff'], ['#ed9f65', '#923827', '#fff7e2'],
  ['#fff7e3', '#e78640', '#fffaf1'], ['#82798f', '#43304d', '#fff1ec'],
]
export const jerseys = ['#bd2b18', '#096366', '#254f8e', '#885020', '#723e79', '#26705a', '#90404c']

export function teamColor(place, rank) {
  return rank < 3 ? jerseys[rank] : jerseys[(place.index % 6) + 1]
}

function paw(c, phase, kit, far) {
  const swing = Math.sin(phase) * 17
  const x = (far ? 5 : -3) + swing
  const y = -26 - Math.max(0, swing * 0.75) - (far ? 4 : 0)
  const sx = far ? 8 : -6
  const elbow = sx + 0.73 * swing - 5
  const ey = -30 - Math.abs(swing) / 6
  for (const [color, width] of [[brown, 13], [kit, 8.5]]) {
    c.beginPath()
    c.moveTo(sx, -42)
    c.lineTo(elbow, ey)
    c.lineTo(x, y)
    paint(c, null, color, width)
  }
  oval(c, x, y - 2, 6, 5, ivory, brown, 2.3, -0.4)
}

function leg(c, phase, far, bounce) {
  const hip = far ? 3 : -5
  const foot = hip - Math.sin(phase) * 21
  const lift = Math.max(0, -Math.cos(phase))
  const y = -5 - lift * 12 + bounce * (1 - lift)
  const knee = hip + (foot - hip) * 0.53 + lift * 8 + 2
  const ky = -16 - lift * 7
  for (const [fill, w] of [[brown, 12.5], [far ? '#bf9265' : ivory, 8.5]]) {
    c.beginPath()
    c.moveTo(hip, -26)
    c.lineTo(knee, ky)
    c.lineTo(foot, y)
    paint(c, null, fill, w)
  }
  line(c, hip, -26, knee, ky, far ? '#11353d' : '#12636a', 9)
  c.save()
  c.translate(foot, y)
  c.rotate(Math.sin(phase) * 0.55)
  shape(c, 'M-5-5Q1-3 4-6L6-2Q13-4 13 3Q9 6-5 4Z', '#422b27', brown, 2)
  line(c, -4, 3, 11, 2, '#ffc668', 1.8)
  c.restore()
}

function head(c, kit, coat, phase, winner, blink) {
  const [fur, stripes, milk] = coat
  c.save()
  c.translate(9, -67)
  c.rotate(0.05 + Math.sin(phase * 2) * 0.035)
  // Ear tips, cheek tufts and colored coat.
  shape(c, 'M-29-5Q-34-26-29-30Q-25-33-9-20Q1-23 14-19Q25-30 29-26Q32-24 28-4L32 4 29 5 33 10Q28 26 5 27Q-20 28-30 15L-35 13-31 9-36 6Z', fur, brown, 3.2)
  shape(c, 'M-26-23-15-16-25-11ZM18-16 26-22 25-10Z', '#ef8668', stripes, 1.3)
  shape(c, 'M-30 7Q-19 12-11 9Q3 4 10 10Q20 3 31 6Q34 23 7 25Q-18 27-30 12Z', milk)
  shape(c, 'M-30-2L-15 2-29 4ZM-32 6-20 9-30 12ZM-11-18-5-18-5-11ZM3-19 9-19 6-11Z', stripes)
  // Racing headband and trailing silk.
  c.save()
  c.translate(-28, -9)
  c.rotate(Math.sin(phase * 2) * 0.1)
  shape(c, 'M-1-1C-15-17-26-1-38-10L-35-1Q-27 5-20 2Q-11-1-4 3L-22 6-32 16Q-13 18-2 5Z', kit, brown, 2.2)
  line(c, -34, -3, -34, -7, gold, 2)
  line(c, -26, 14, -23, 10, gold, 2)
  c.restore()
  shape(c, 'M-32-10Q-5-22 30-12L31-4Q1-14-31-1Z', kit, brown, 2.3)
  shape(c, 'M-31-4Q2-16 30-6', null, gold, 1.6)
  oval(c, 9, -11.5, 5, 5, gold, '#8a4617', 1.5)
  oval(c, 9, -11.5, 2, 2, '#ff8331')
  // Eyes, whiskers and nose.
  for (const x of [-4, 21]) {
    if (blink) line(c, x - 3, 5, x + 3, 5, brown, 2.6)
    else {
      oval(c, x, 4, x < 0 ? 4.8 : 3.5, 6, '#2c1a1e')
      oval(c, x - 0.6, 2, 1.6, 1.9, '#fffffd')
      oval(c, x + 0.7, 7.1, 1.2, 0.8, '#ffb434')
    }
    oval(c, x + (x < 0 ? -6 : 3), 12, 4.2, 2.5, '#fa9174')
  }
  line(c, -10, -4, 1, -1, brown, 2.6)
  line(c, 18, -1, 24, -3.5, brown, 2.3)
  shape(c, 'M6 10Q11 8 15 10L11 13Z', brown)
  shape(c, 'M4 14Q8 16 12 13Q17 15 19 13Q14 27 4 14Z', '#ec634f', brown, 1.7)
  line(c, -18, 12, -33, 10, brown, 1.5)
  line(c, -17, 15, -30, 18, brown, 1.5)
  line(c, 28, 11, 36, 8, brown, 1.4)
  if (winner) {
    c.save()
    c.translate(-2, -23)
    c.rotate(-0.18)
    shape(c, 'M-13 2-18-15-7-9 0-22 8-9 18-15 13 2Z', '#ffbf1c', '#793618', 2.6)
    shape(c, 'M-9-2-13-10-6-6 0-16 4-7Z', '#fff18c')
    rect(c, -14, -3, 28, 6, 2, gold, '#85451d', 1.5)
    oval(c, 0, -4, 3.8, 5.2, '#ed3922', '#8a3b1b', 1.5)
    for (const x of [-18, 0, 18]) oval(c, x, x ? -15 : -22, 2.7, 2.7, gold, brown, 1.2)
    c.restore()
  }
  c.restore()
}

function cloud(c, t) {
  c.save()
  c.translate(-12, -3 + Math.sin(t) * 1.4)
  shape(c, 'M-48 1Q-29 0-27-9Q-23-18-11-13Q2-31 13-13Q26-23 34-10Q47-10 44 0Q39 8 5 5T-48 1Z', '#fff3bb', '#b97024', 2.5)
  shape(c, 'M-30 1Q-21 0-16-5M18-6Q27-14 31-6Q31 0 25-2M-6-7Q5-20 12-9Q16-1 3-2', null, '#f0a535', 2)
  c.restore()
}

export function runner(c, item, time, icons, animate) {
  const { x, y, size, dir, team, place, rank, kit, boosting } = item
  const phase = animate && !team.ice ? time / (boosting ? 45 : 71) + place.index : 0.94
  const bounce = Math.abs(Math.sin(phase)) * 3.2
  c.save()
  c.translate(x, y)
  c.scale(dir * size, size)
  const altitude = item.roadY - y
  oval(c, 0, 1 + altitude / size, 32, 6, '#5327134a')
  if (altitude > 15) cloud(c, phase)
  if (team.cloud && !team.ice) cloud(c, phase * 0.5)
  if (boosting && !team.ice) {
    for (let j = 0; j < 4; j++) {
      const left = -47 - 11 * Math.sin(phase + j)
      line(c, left - j * 7, -8 - j * 12, left + 17, -10 - j * 12, '#fff8ce', 3.2)
    }
  }
  if (item.mounted) {
    c.drawImage(icons[team.effect], -9, -41, 66, 52)
    c.translate(-7, -12)
  }
  c.translate(0, -bounce - (team.cloud && !team.ice ? 10 : 0))
  const coat = coats[rank === 0 ? 0 : (place.index + 2) % coats.length]
  c.save()
  c.translate(-12, -28)
  c.rotate(0.1 + Math.sin(phase) * 0.19)
  for (const [color, width] of [[brown, 15], [coat[0], 10.5]]) {
    c.beginPath()
    c.moveTo(0, 1)
    c.bezierCurveTo(-25, 3, -16, -19, -32, -12)
    paint(c, null, color, width)
  }
  line(c, -12, 0, -10, -7, coat[1], 4)
  line(c, -20, -5, -16, -11, coat[1], 4)
  oval(c, -31, -12, 5.7, 5.1, coat[2])
  c.restore()
  leg(c, phase + Math.PI, true, bounce)
  paw(c, phase + Math.PI, kit, true)
  leg(c, phase, false, bounce)
  shape(c, 'M-11-48Q-3-54 12-46L15-33 12-26 16-22Q0-16-20-25L-15-34Z', kit, brown, 2.5)
  shape(c, 'M-16-31Q0-25 14-29M-18-25Q-1-19 13-23M6-42 6-29', null, gold, 2.1)
  line(c, -16, -29, -28, -22, '#087a70', 4)
  paw(c, phase, kit, false)
  head(c, kit, coat, phase, rank === 0, animate && (time + place.index * 321) % 3200 < 84)
  if (team.ice) {
    shape(c, 'M-28 0-40-57-22-43-7-24 8-41 27-29 41-48 34 1Z', '#89ddffb8', '#f1ffff', 2.8)
    c.drawImage(icons.ice, -15, -45, 38, 38)
  }
  c.restore()
}
