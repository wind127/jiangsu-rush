// Render the game's own scene on a deterministic clock. No desktop capture,
// user messages or live platform traffic are involved.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { startServer } from '../server.mjs'

const output = resolve(process.env.MEDIA_DIR || 'dist/media')
const proof = process.argv.includes('--proof')
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
mkdirSync(output, { recursive: true })
const app = await startServer({ port: 0 })
let browser

function encode(name, fps, args) {
  const p = spawn(ffmpeg, ['-v', 'error', '-n', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg',
    '-i', 'pipe:0', '-an', '-map_metadata', '-1', ...args, resolve(output, name)],
  { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true })
  const done = once(p, 'close')
  return {
    async frame(data) {
      if (!p.stdin.write(Buffer.from(data, 'base64'))) await once(p.stdin, 'drain')
    },
    async finish() {
      p.stdin.end()
      const [code] = await done
      if (code !== 0) throw new Error('FFmpeg failed for ' + name)
    },
  }
}

async function compose() {
  const { Stage } = await import('/lib/stage.js')
  const { Session } = await import('/lib/session.js')
  const { text, brush, line, oval } = await import('/lib/paint.js')
  const session = new Session()
  const canvas = document.querySelector('canvas')
  const stage = new Stage(canvas)
  await stage.ready
  cancelAnimationFrame(stage.frame)
  const night = new Image()
  night.src = '/assets/dusk.webp'
  await night.decode()
  const cover = document.createElement('canvas')
  cover.width = 1408
  cover.height = 792
  const c = cover.getContext('2d')
  c.lineJoin = 'round'
  const white = '#fff7da'
  const amber = '#ffdc8d'
  function hero(en) {
    c.drawImage(night, 0, 0, 1408, 792)
    const shade = c.createLinearGradient(0, 0, 1350, 430)
    for (const [stop, color] of [[0, '#06181918'], [.25, '#062e34bc'], [.50, '#0236399c'], [.80, '#0a252523'], [1, '#0c2b271c']]) {
      shade.addColorStop(stop, color)
    }
    c.fillStyle = shade
    c.fillRect(0, 0, 1408, 792)
    const mid = 490
    c.save()
    c.shadowColor = '#001c1cbe'
    c.shadowBlur = 18
    c.shadowOffsetY = 4
    const cutoff = en ? 196 : 166
    for (const dir of [-1, 1]) {
      line(c, mid + cutoff * dir, 99, mid + (cutoff + 78) * dir, 99, '#edc174', 1.8)
      oval(c, mid + cutoff * dir, 99, 5, 5, '#ffda82')
    }
    text(c, en ? '13 cities, 95 hometowns' : '江苏 13 市　95 个区县', mid, 99, 28, amber, { max: 490 })
    if (en) {
      text(c, 'Jiangsu Rush', mid, 218, 110, white, { font: 'Georgia, serif', max: 725, weight: 800 })
    } else {
      c.save()
      c.translate(mid - 8, 222)
      c.rotate(-0.045)
      for (const [i, glyph] of [...'苏乡冲顶'].entries()) {
        const size = [174, 184, 202, 187][i]
        const color = i < 2 ? white : '#ffcf67'
        text(c, glyph, (i - 1.5) * 157, [0, 0, 8, 3][i], size, color, {
          font: brush, weight: 400, outline: color, width: 1.8,
        })
      }
      c.restore()
    }
    text(c, en ? 'Type “加昆山” to race for Kunshan.' : '发一句「加昆山」，带家乡上场', mid, 367, en ? 36 : 40, '#fffef2',
      { max: 720, weight: 700, outline: '#0b434383', width: 4 })
    c.restore()
    c.save()
    c.shadowColor = '#082727a0'
    c.shadowBlur = 24
    c.shadowOffsetY = 12
    c.drawImage(stage.art.cat, mid - 268, 405, 506, 337.33)
    c.restore()
    c.save()
    const x = 887, y = 28, w = 414, h = 736
    c.shadowColor = '#041b1eb8'
    c.shadowOffsetY = 8
    c.shadowBlur = 34
    c.fillStyle = '#123b3c'
    c.beginPath()
    c.roundRect(x - 6, y - 6, w + 12, h + 12, 25)
    c.fill()
    c.shadowColor = 'transparent'
    c.lineWidth = 3
    c.strokeStyle = '#ffd37e'
    c.stroke()
    c.beginPath()
    c.roundRect(x, y, w, h, 20)
    c.clip()
    c.drawImage(canvas, x, y, w, h)
    c.restore()
    return cover
  }
  const actions = [[900, '加昆山'], [2450, '加油'], [5375, '金龙'], [7700, '祥云'], [9750, '加油'], [10600, '锦鲤']]
  let cursor = 0
  let previous = 0
  function render(t) {
    session.tick(t)
    if (actions[cursor]?.[0] <= t) {
      session.race.apply({ id: String(++cursor), kind: 'chat', text: actions[cursor - 1][1] }, 'host', 'host')
    }
    if (t >= 12000 && session.race.status === 'running') session.command({ action: 'finish' })
    const snap = session.snapshot()
    stage.update(snap)
    stage.received = t
    stage.render(t, t - previous)
    previous = t
  }
  window.sample = ({ t, banners, raw }) => {
    render(t)
    const encode = img => img.toDataURL(raw ? 'image/png' : 'image/jpeg', .97).split(',')[1]
    return { race: encode(canvas), covers: banners ? [encode(hero(false)), encode(hero(true))] : [] }
  }
}

try {
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 540, height: 960 }, locale: 'zh-CN', reducedMotion: 'no-preference' })
  await page.route('**/capture', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><link rel="stylesheet" href="/base.css"><canvas></canvas>' }))
  await page.goto(app.url + '/capture')
  await page.evaluate(compose)
  if (proof) {
    const { race, covers } = await page.evaluate(() => window.sample({ t: 0, banners: true, raw: true }))
    for (const [i, name] of ['stage', 'banner', 'banner-en'].entries()) {
      writeFileSync(resolve(output, name + '.png'), Buffer.from([race, ...covers][i], 'base64'))
    }
  } else {
    const fps = 24
    const video = encode('JiangsuRush-demo.mp4', fps, ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'fast', '-crf', '18', '-movflags', '+faststart'])
    const web = ['banner.webp', 'banner-en.webp'].map(name => encode(name, fps / 2,
      ['-c:v', 'libwebp_anim', '-loop', '0', '-quality', '86', '-compression_level', '4']))
    for (let i = 0; i < 15 * fps; i++) {
      const params = { t: Math.floor(i * 1000 / fps), banners: i % 2 === 0 && i < 8 * fps }
      const { race, covers } = await page.evaluate(data => window.sample(data), params)
      await video.frame(race)
      for (const [j, data] of covers.entries()) await web[j].frame(data)
      if (i % fps === 0) console.log('Rendered ' + i / fps + 's')
      if (i === 8 * fps) await Promise.all(web.map(w => w.finish()))
    }
    await video.finish()
  }
} finally {
  await browser?.close()
  await app.close()
}
