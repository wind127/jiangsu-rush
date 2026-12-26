import { W, H, brush, clamp, gradient, layer, line, oval, paint, rect, shape, text, timecode } from './paint.js'
import { backdrop, rails } from './track.js'
import { runner } from './runner.js'
import { badges, course, layoutLabels } from './layout.js'
import { places } from './places.js'
import { powers } from './rules.js'

const gold = '#ffe89b'
const ink = '#14353b'
const paper = '#fff9e7'
const red = '#b52716'
const titleStyle = { font: brush, weight: 400 }
const format = n => n.toLocaleString('en-US')
const label = id => places.get(id)?.label ?? '—'
let artwork
function loadArt() {
  if (!artwork) {
    const names = { mountain: 'yunshan.webp', cat: 'xiaosu.webp' }
    for (const power of powers) names[power.id] = power.id + '.svg'
    artwork = Promise.all(Object.entries(names).map(async ([key, file]) => {
      const image = new Image()
      image.src = new URL('../assets/' + file, import.meta.url).href
      await image.decode()
      return [key, image]
    })).then(Object.fromEntries)
  }
  return artwork
}

function masthead(c) {
  c.save()
  c.translate(262, 52)
  c.rotate(-0.036)
  shape(c, 'M-132 30Q-49 17 125 26L95 28 144 32Q42 26-94 34L-74 30Z', '#c64f24ad')
  for (const [i, letter] of [...'苏乡冲顶'].entries()) {
    const x = [-103, -39, 28, 99][i]
    const y = [1, -2, 1, -1][i]
    const sz = [79, 82, 87, 80][i]
    text(c, letter, x + 1.5, y + 3, sz, '#7c42162f', { ...titleStyle, outline: '#fff7e3', width: 5 })
    text(c, letter, x, y, sz, i < 2 ? '#132e32' : '#b52b16', { ...titleStyle, outline: i < 2 ? '#132e32' : '#aa3018', width: 1 })
  }
  rect(c, 146, -22, 20, 40, 4, '#b4341f')
  rect(c, 148, -20, 16, 36, 2, null, '#fff4c9', 0.9)
  text(c, '江', 156, -10, 15.5, paper, titleStyle)
  text(c, '苏', 156, 6, 15.5, paper, titleStyle)
  c.restore()
  c.save()
  c.translate(270, 107)
  shape(c, 'M-169-11L-142-12-152-15Q-13-19 149-15L143-11 170-13 157-8 162-3 150 0 172 8 149 8 166 14Q-25 19-161 14L-145 9-175 9-161 3-173-2-151-7Z', '#123f42')
  line(c, -145, 13, 143, 14, '#ffde87', 0.7)
  c.restore()
}

function badge(c, { x, y, w, h }, words) {
  rect(c, x, y, w, h, 13, '#a42b1a', gold, 1.5)
  text(c, words, x + w / 2, y + h / 2, 16, paper, { max: w - 10 })
}

function header(c, s, remaining) {
  const city = s.scope === 'city'
  text(c, '发', 164, 107, 17, paper)
  text(c, city ? '「加苏州」' : '「加昆山」', 219, 107, 21.5, '#ffdc78')
  text(c, '为家乡冲顶', 328, 107, 19, paper)
  const late = remaining <= 10000
  const mode = s.demo ? '演示' : city ? '城市' : '区县'
  rect(c, 130, 132, 280, 34, 17, '#fffae9ee', '#ab7847', 1)
  rect(c, 133, 135, 61, 28, 14, s.demo ? '#1d6161' : red)
  text(c, mode + (s.demo ? '局' : '赛'), 163, 149, 14.5, paper)
  text(c, timecode(remaining), 242, 149.5, 24, late ? red : ink, { font: 'Arial,sans-serif', weight: 800 })
  line(c, 289, 140, 289, 158, '#c6ad79')
  text(c, s.teams.length + ' 队参赛', 346, 149, 17, ink)
  if (s.history.streak > 1) {
    badge(c, badges.streak, label(s.history.last) + ' ' + s.history.streak + ' 连胜')
  }
  if (s.status === 'running' && late && s.teams.length > 0) {
    badge(c, badges.sprint, '最后冲刺 ' + Math.max(1, Math.ceil(remaining / 1000)))
  }
}

function skills(c, art) {
  c.fillStyle = gradient(c, 827, 916, '#062f3000', '#073d3ae0', '#083c3a')
  c.fillRect(0, 827, W, 134)
  c.fillStyle = '#083c3a'
  c.fillRect(0, 914, W, 46)
  line(c, 13, 881, 527, 881, '#deb975', 1.1)
  for (let i = 0; i < powers.length; i++) {
    const p = powers[i]
    const x = 50 + 88 * i
    if (i) line(c, x - 44, 893, x - 44, 948, '#b5bf9359')
    c.drawImage(art[p.id], x - 19, 882, 38, 38)
    text(c, p.label, x, 925, 16.5, '#fff6d7')
    text(c, p.cost ? p.cost + ' 气' : '+1 气', x, 945, 13, '#ffdc83')
  }
}

function ribbon(c, s) {
  const event = s.feed[0]
  const fresh = event && s.time - event.at < 3800 && s.status === 'running'
  const message = fresh ? label(event.id) + '  ' + event.verb + '  +' + event.meters + ' 米' :
    s.history.best ? '本机纪录   ' + label(s.history.best.id) + '  ' + format(s.history.best.meters) + ' 米' :
      '发「加油」攒云气，发道具名使用'
  rect(c, 96, 845, 348, 32, 16, '#133332eb', '#eac17a', 1)
  text(c, message, W / 2, 861, 17.5, fresh ? '#ffe595' : '#fff5d8', { max: 323 })
}

function flag(c, box) {
  const { item: p, x, y, w, h } = box
  const podium = p.rank < 3
  const mid = x + w / 2
  const tip = y + h
  const left = x + 2
  const right = x + w - 2
  if (Math.abs(mid - p.x) > 12 || Math.abs(tip - p.y + p.size * 99) > 10) {
    const endX = p.x - p.dir * 19 * p.size
    const endY = p.y - 70 * p.size
    const fromX = clamp(endX, left + 12, right - 12)
    line(c, fromX, tip - 8, endX, endY, '#fff0b3', 3.4)
    line(c, fromX, tip - 8, endX, endY, '#6c452a', 1.6)
  }
  c.save()
  c.translate(mid, y)
  if (podium) {
    rect(c, -39, 21, 78, 28, [2, 2, 11, 11], '#fff6da', '#996331', 1.4)
    text(c, format(p.team.meters) + ' 米', 0, 38.8, 15, '#702817', { max: 69 })
  }
  const half = w / 2
  const height = podium ? 29 : 25
  c.beginPath()
  c.moveTo(-half, 0)
  c.quadraticCurveTo(0, 2, half, 0)
  c.lineTo(half - 6, height / 2)
  c.lineTo(half, height)
  c.quadraticCurveTo(0, height + 2, -half, height)
  c.lineTo(-half + 6, height / 2)
  c.closePath()
  paint(c, p.kit, '#613d29', 2)
  paint(c, null, podium ? '#ffda78' : '#ffefc5', 1.25)
  if (podium) {
    oval(c, -half + 19, 15, 10, 10, '#ffde81', '#ffd269', 1)
    text(c, p.rank + 1, -half + 19, 15.5, 16, '#702d13', { weight: 900, font: 'Arial,sans-serif' })
  }
  text(c, p.place.label, podium ? 9 : 0, height * 0.5 + 1, podium ? 20 : 16.5, '#fffbee',
    { weight: 800, max: w - (podium ? 42 : 17) })
  c.restore()
}

function gusts(c, time) {
  for (let i = 0; i < 15; i++) {
    const phase = time * 0.0009 + 2.3 * i
    const x = ((time * (0.009 + i % 3 * 0.004) + 113 * i) % 600) - 30 + Math.cos(phase) * 20
    const y = 180 + ((time * (0.018 + i % 4 * 0.004) + 97 * i) % 690)
    oval(c, x, y, 3 + i % 3, 1.15 + 0.7 * Math.cos(phase), i % 2 ? '#fb6357b0' : '#fff2b2dc', null, 1, phase)
  }
}

function result(c, s, art, time, animate) {
  const pause = s.status === 'paused'
  const waiting = s.status === 'running'
  const winner = s.teams[0]
  const empty = !winner
  const finished = !pause && !waiting
  c.save()
  if (!waiting) {
    c.fillStyle = '#102c31a1'
    c.fillRect(0, 0, W, H)
  }
  if (finished && winner && animate) {
    for (let i = 0; i < 72; i++) {
      const x = (77 * i + Math.cos(time / 620 + i) * 30) % W
      const y = (i * 37 + time * (0.08 + i % 4 * 0.014)) % H
      oval(c, x, y, 5.6, 2, [gold, '#ff6d31', paper, '#fcac31'][i % 4], null, 1, i + time / 200)
    }
  }
  c.translate(W / 2, 473)
  const hh = finished && winner ? 181 : 100
  rect(c, -193, -hh, 386, hh * 2, 19, '#fff7ddeF', '#533b26', 3)
  rect(c, -187, -hh + 6, 374, hh * 2 - 12, 15, null, '#c18d41', 1.3)
  c.drawImage(art.cat, -95, -hh - 112, 190, 126.67)
  if (pause) {
    text(c, '已暂停', 0, -25, 55, red, titleStyle)
    text(c, '剩余 ' + timecode(s.duration - s.time) + '，等待主持人继续', 0, 37, 20, ink)
  } else if (waiting || empty) {
    text(c, waiting ? '等你开跑' : '本局已结束', 0, -37, 47, red, titleStyle)
    text(c, waiting ? (s.scope === 'county' ? '发「加昆山」或「加江宁」' : '发「加苏州」或「加南京」') : '本局没有队伍参赛', 0, 14, 23, ink)
    text(c, waiting ? '带家乡上场，发「加油」前进 100 米' : (s.nextIn ? Math.ceil(s.nextIn / 1000) + ' 秒后开始下一局' : '等主持人再开一局'), 0, 56, 17, '#785135')
  } else {
    text(c, s.demo ? '演示局 · 冠军' : s.scope === 'county' ? '区县赛 · 冠军' : '城市赛 · 冠军', 0, -140, 19, '#7e522f')
    text(c, label(winner.id), 0, -86, 54, red, { ...titleStyle, font: '"STKaiti","KaiTi",' + brush, weight: 800 })
    text(c, format(winner.meters) + ' 米', 0, -33, 30, ink)
    line(c, -154, -3, 154, -3, '#c19454')
    s.teams.slice(1, 3).forEach((team, i) => {
      const y = i * 38 + 27
      text(c, (i === 0 ? '亚军    ' : '季军    ') + label(team.id), -141, y, 19.5, ink, { align: 'left' })
      text(c, format(team.meters) + ' 米', 141, y, 19, ink, { align: 'right' })
    })
    text(c, s.teams.length + ' 支队伍  ·  ' + format(s.count) + ' 次助力' + (s.history.streak > 1 ? '  ·  ' + s.history.streak + ' 连胜' : ''), 0, 105, 17, '#86592d')
    text(c, s.nextIn ? Math.ceil(s.nextIn / 1000) + ' 秒后开始下一局' : '本局已结算', 0, 143, 19, red)
  }
  c.restore()
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas
    this.positions = new Map()
    this.motion = matchMedia('(prefers-reduced-motion: reduce)')
    this.ready = this.init()
  }

  async init() {
    const [art] = await Promise.all([loadArt(), document.fonts.load('64px RushBrush', '苏乡冲顶')])
    this.art = art
    this.base = layer(2, c => { backdrop(c, art); masthead(c) })
    this.front = layer(2, c => { rails(c, true); skills(c, art) })
    // Keep the illustrated CSS fallback visible while images/fonts decode.
    this.c = this.canvas.getContext('2d')
    this.canvas.width = W * 2
    this.canvas.height = H * 2
    this.c.scale(2, 2)
    this.c.lineCap = this.c.lineJoin = 'round'
    this.frame = requestAnimationFrame(t => this.loop(t))
  }

  update(state) {
    if (state.id !== this.state?.id) this.positions.clear()
    this.state = state
    this.received = performance.now()
  }

  loop(time) {
    this.frame = requestAnimationFrame(t => this.loop(t))
    if (!this.state || document.hidden || !this.canvas.getClientRects().length) return
    if (time - (this.last ?? 0) < (this.motion.matches ? 190 : 1000 / 30 - 1)) return
    const dt = Math.min(100, time - (this.last ?? time))
    this.last = time
    this.render(time, dt)
  }

  render(time, delta) {
    const s = this.state
    const c = this.c
    const animate = !this.motion.matches
    const running = s.status === 'running'
    const offset = running ? clamp(time - this.received, 0, 350) : 0
    const clock = s.time + offset
    const remaining = s.duration - clock
    c.drawImage(this.base, 0, 0, W, H)
    if (animate) gusts(c, clock)
    const items = course(s, animate ? this.positions : new Map(), delta)
    for (const p of [...items].reverse()) runner(c, p, clock, this.art, animate && running)
    c.drawImage(this.front, 0, 0, W, H)
    const boxes = layoutLabels(items)
    for (const box of boxes.reverse()) flag(c, box)
    header(c, s, remaining)
    ribbon(c, s)
    if (!running || !s.teams.length) result(c, s, this.art, time, animate)
    if (!this.canvas.dataset.ready) this.canvas.dataset.ready = 'true'
  }
}
