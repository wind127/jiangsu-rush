import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { assets } from '../lib/http.mjs'
import { startServer } from '../server.mjs'

const engines = { chromium, firefox, webkit }
const engine = process.argv.find(arg => arg.startsWith('--browser='))?.slice('--browser='.length) || 'chromium'
if (!Object.hasOwn(engines, engine)) throw new Error('Choose --browser=chromium, --browser=firefox or --browser=webkit')
// Playwright WebKit injects an inline "body {}" stylesheet for screenshots.
// Keep the production CSP and all console checks intact on that engine.
const captures = engine === 'webkit' ? null : process.env.CAPTURE_DIR
if (!captures && process.env.CAPTURE_DIR) console.warn('WebKit 仅运行检查。请用 Chromium 导出页面截图。')
if (captures) mkdirSync(captures, { recursive: true })
const checks = []
const timings = {}
const errors = []
let clock = 0
const app = await startServer({
  now: () => clock, port: 0, lan: true,
  // Synthetic private address for the QR dialog. The actual pages use loopback.
  addresses: ['192.168.0.10'],
})
const files = assets(fileURLToPath(new URL('../docs', import.meta.url)), false)
const site = createServer((req, res) => {
  const path = req.url.replace(/^\/jiangsu-rush\//, '/')
  const file = files.get(path === '/' ? '/index.html' : path)
  if (file) res.writeHead(200, { 'Content-Type': file.mime }).end(file.data)
  else res.writeHead(404).end()
})
await new Promise(resolve => site.listen(0, '127.0.0.1', resolve))
const pages = 'http://127.0.0.1:' + site.address().port + '/jiangsu-rush/'
let browser

function check(name, value) {
  assert.ok(value, name)
  checks.push(name)
}
async function page(width, height) {
  const p = await browser.newPage({ viewport: { width, height }, locale: 'zh-CN' })
  p.setDefaultTimeout(24000)
  p.on('pageerror', error => errors.push(error.message))
  p.on('console', e => {
    if (e.type() === 'error' && !e.text().includes('ERR_INTERNET_DISCONNECTED')) errors.push(e.text())
  })
  return p
}
async function capture(p, name) {
  if (captures) await p.screenshot({ path: resolve(captures, name + '.png'), fullPage: true })
}
async function ready(p) {
  await p.locator('canvas[data-ready="true"]').first().waitFor()
  await p.evaluate(() => document.fonts.ready)
}
async function screenCheck(p, name) {
  const { width, height, unique, dark, light } = await p.locator('.stage').evaluate(canvas => {
    const { width, height } = canvas
    const ctx = canvas.getContext('2d')
    const bytes = ctx.getImageData(0, 0, width, height).data
    let dark = 0, light = 0
    const palette = new Set()
    for (let i = 0; i < bytes.length; i += 404) {
      const rgb = bytes[i] + bytes[i + 1] + bytes[i + 2]
      if (rgb < 255) dark++
      if (rgb > 600) light++
      palette.add([bytes[i] >> 4, bytes[i + 1] >> 4, bytes[i + 2] >> 4].join(','))
    }
    return { width, height, unique: palette.size, dark, light }
  })
  check(name + ' · 1080×1920 且画布有深浅色与细节', width === 1080 && height === 1920 && unique > 250 && dark > 100 && light > 100)
}

async function responsive(p, width, height) {
  await p.setViewportSize({ width, height })
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const info = await p.evaluate(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect()
    const stage = rect('.stage')
    const buttons = [...document.querySelectorAll('.powers button, #start,#send,#selectPlace,nav button')]
    const off = buttons.filter(b => {
      const box = b.getBoundingClientRect()
      return box.x < -1 || box.right > innerWidth + 1 || b.scrollWidth > b.clientWidth + 1
    })
    return { noScrollX: document.documentElement.scrollWidth <= innerWidth + 1,
      aspect: Math.abs(stage.width / stage.height - 9 / 16) < 0.002,
      visible: rect('#send').bottom <= innerHeight + 6, off: off.map(b => b.id || b.textContent) }
  })
  check(width + '×' + height + ' · 无横向溢出且赛场比例正确', info.noScrollX && info.aspect && !info.off.length)
  if (height >= 640) check(width + '×' + height + ' · 首屏可发送弹幕', info.visible)
}

async function waitText(p, selector, part) {
  await p.locator(selector).filter({ hasText: part }).first().waitFor()
}

async function journey() {
  const host = await page(1440, 900)
  const loadStart = performance.now()
  await host.goto(app.url)
  await ready(host)
  timings.firstFrameMs = Math.round(performance.now() - loadStart)
  await screenCheck(host, '主持台')
  check('演示局有可见榜单', await host.locator('#ranking li').count() === 11)
  await capture(host, 'studio')
  for (const size of [[1280,720], [1024,768], [901,810], [768,1024], [390,844], [320,640], [1440,900]]) {
    await responsive(host, ...size)
    if (size[0] === 390 || size[0] === 1280) await capture(host, 'layout-' + size[0])
  }
  const sound = await host.evaluate(() => typeof (globalThis.AudioContext ?? globalThis.webkitAudioContext) === 'function')
  if (sound) {
    await host.click('#sound')
    await host.locator('#sound[aria-pressed=true], #toast:not([hidden])').first().waitFor({ timeout: 6500 })
    if (await host.getAttribute('#sound', 'aria-pressed') === 'true') {
      await host.click('#sound')
      await host.locator('#sound[aria-pressed=false]').waitFor()
      check('可开启与关闭合成音效', await host.isEnabled('#sound'))
    } else {
      check('无可用音频输出时给出提示并允许重试', (await host.innerText('#toast')).includes('无法开启音效') &&
        await host.isEnabled('#sound') && await host.isEnabled('#send'))
    }
  } else {
    check('无 Web Audio 接口时隐藏音效开关', await host.isHidden('#sound'))
  }
  await host.click('#help')
  check('道具说明', await host.locator('.power-row').count() === 5)
  await host.keyboard.press('Escape')
  await host.click('#pause')
  await waitText(host, '#mode', '已暂停')
  check('暂停时无法发送', await host.locator('#send').isDisabled())
  await host.click('#pause')
  await waitText(host, '#mode', '演示中')
  await host.click('#selectPlace')
  await host.fill('#panel input[type=search]', '鼓楼')
  check('重名的两个鼓楼可选', await host.locator('.picker button').count() === 2)
  await host.getByRole('button', { name: '徐州鼓楼', exact: true }).click()
  await host.click('#send')
  await waitText(host, '#reply', '徐州鼓楼')
  await host.click('[data-power=dragon]')
  await waitText(host, '#reply', '1200')
  await host.click('#rankSwitch [data-scope=city]')
  await waitText(host, '#ranking', '徐州')
  await host.click('#rankSwitch [data-scope=county]')
  await host.click('#more')
  await host.fill('#query', '东台')
  check('完整榜单可筛选', await host.locator('#fullRanks li').count() === 1)
  const rank = await host.locator('#ranking li').filter({ hasText: '东台市' }).locator('.rank-num').innerText()
  const filtered = await host.locator('#fullRanks li').evaluate(li => ({
    rank: li.dataset.rank, width: parseFloat(li.querySelector('.rank-bar b').style.width),
  }))
  check('筛选保留实际名次与相对榜首进度', filtered.rank === rank && Number(rank) > 3 && filtered.width < 100)
  await host.click('#dismiss')

  await host.click('#mobile')
  await host.locator('.devices canvas').waitFor()
  check('同网二维码由页面生成', await host.locator('.devices canvas').evaluate(c => c.width >= 200))
  const info = await fetch(app.url + '/api/host').then(r => r.json())
  const url = new URL(info.phones[0])
  if (process.argv.includes('--decode-qr')) {
    // Optional independent round trip. Pipe the pixels and ephemeral invitation
    // through memory, keeping both out of the report and screenshots.
    const png = await host.locator('.devices canvas').evaluate(c => c.toDataURL().split(',')[1])
    const result = spawnSync(process.env.PYTHON || 'python', ['-I', '-B', '-c', [
      'import sys, cv2, numpy as np',
      'im = cv2.imdecode(np.frombuffer(sys.stdin.buffer.read(), dtype=np.uint8), cv2.IMREAD_GRAYSCALE)',
      'sys.stdout.write(cv2.QRCodeDetector().detectAndDecode(im)[0])',
    ].join('\n')], { input: Buffer.from(png, 'base64'), windowsHide: true })
    check('独立解码二维码，地址和本局邀请一致', result.status === 0 && result.stdout.toString() === url.href)
  }
  await host.click('#dismiss')
  await host.click('#start')
  await host.locator('.lengths label').first().click()
  await capture(host, 'start')
  await host.click('.game-options [type=submit]')
  await waitText(host, '#mode', '比赛中')
  await waitText(host, '#clock', '00:30')
  check('正式局不继承演示榜', await host.locator('#ranking li').count() === 0)
  await host.fill('#comment', '加鼓楼')
  await host.click('#send')
  await waitText(host, '#reply', '徐州鼓楼')
  check('误入队保护', await host.locator('#reply').evaluate(el => el.classList.contains('error')))

  const obs = await page(1080, 1920)
  await obs.goto(app.url + '/stage.html')
  await ready(obs)
  check('投屏页隐藏主持操作', !(await obs.locator('button, input, form, a').count()))
  await screenCheck(obs, 'OBS')
  await capture(obs, 'waiting')
  const phone = await page(390, 844)
  await phone.goto(app.url + url.pathname + url.hash)
  await phone.locator('#pick input').waitFor()
  check('邀请片段不会留在地址栏', !new URL(phone.url()).hash)
  await phone.fill('#pick input', '江宁')
  const start = performance.now()
  await phone.locator('#pick .picker button').first().click()
  await waitText(host, '#ranking', '江宁区')
  await obs.waitForFunction(() => document.querySelector('canvas').ariaLabel.includes('江宁区'))
  timings.phoneToStageMs = Math.round(performance.now() - start)
  check('手机→投屏和主持台', timings.phoneToStageMs < 2500)
  await waitText(phone, '#points', '1/6')
  await host.fill('#comment', '加昆山')
  await host.click('#send')
  await waitText(host, '#reply', '昆山')
  await host.click('[data-power=kite]')
  await obs.waitForFunction(() => document.querySelector('canvas').ariaLabel.includes('昆山'))
  check('投屏跟随反超', await obs.getAttribute('canvas', 'aria-label').then(s => s.includes('昆山')))
  await host.reload()
  await waitText(host, '#reply', '正在助力昆山市')
  check('刷新后恢复主持人选队', (await host.getAttribute('#comment', 'placeholder')).includes('昆山市'))
  clock += 1050
  await phone.click('#cheer')
  await waitText(phone, '#points', '2/6')
  clock += 900
  await phone.click('[data-power=koi]')
  await waitText(phone, '#points', '0/6')
  check('手机受云气限制', await phone.locator('[data-power=dragon]').isDisabled())
  await phone.reload()
  await waitText(phone, '#myTeam', '江宁区')
  check('刷新后恢复本人队伍', await phone.locator('#points').innerText() === '0/6')
  await capture(phone, 'phone')
  await phone.click('#watch')
  await ready(phone)
  await phone.click('#dismiss')
  await obs.reload()
  await ready(obs)
  check('投屏刷新后恢复榜首', (await obs.getAttribute('canvas', 'aria-label')).includes('昆山'))

  await host.click('#pause')
  await waitText(phone, '#summary', '暂停')
  await waitText(host, '#mode', '已暂停')
  clock += 39000
  const paused = await fetch(app.url + '/api/state').then(r => r.json())
  check('三端暂停时长一致', paused.time === 1950 && paused.status === 'paused')
  await host.click('#pause')
  await waitText(phone, '#summary', '进行中')
  await waitText(host, '#mode', '比赛中')
  clock += 28050
  await waitText(phone, '#boardTitle', '最终排名')
  await waitText(host, '#reply', '冠军')
  check('终局锁分', await host.locator('#send').isDisabled())
  await obs.waitForTimeout(450)
  await capture(obs, 'podium')
  await host.click('#more')
  await waitText(host, '#recordText', '1 连胜')
  await host.click('#dismiss')
  await host.click('#start')
  await host.locator('.choices label').nth(1).click()
  await host.click('.game-options [type=submit]')
  await host.locator('#panel').waitFor({ state: 'hidden' })
  await waitText(host, '#roundMeta', '城市赛')
  await waitText(phone, '#summary', '城市赛')
  await phone.locator('#pick input').waitFor()
  check('开新局清空绑定，切换为城市模式', await phone.locator('#pick .picker button').count() === 13)
  await host.fill('#comment', '加盱眙')
  check('主持台已切换到城市赛并可输入区县名', await host.inputValue('#comment') === '加盱眙')
  await host.click('#send')
  await waitText(host, '#reply', '淮安')
  await waitText(host, '#ranking', '淮安')
  await host.click('#start')
  await host.getByRole('button', { name: '确认结算' }).click()
  await waitText(host, '#reply', '淮安')
  await waitText(host, '#mode', '已结算')
  await host.click('#start')
  await host.click('#returnDemo')
  await waitText(host, '#mode', '演示中')
  check('可返回独立演示局', await host.locator('#ranking li').count() === 11)
  for (const p of [phone, host, obs]) await p.close()

  const solo = await page(1366, 768)
  await solo.addInitScript(() => {
    for (const key of ['AudioContext', 'webkitAudioContext']) {
      Object.defineProperty(globalThis, key, { configurable: true, value: undefined })
    }
  })
  let apiCalls = 0
  solo.on('request', r => { if (r.url().includes('/api/')) apiCalls++ })
  await solo.emulateMedia({ reducedMotion: 'reduce' })
  await solo.goto(pages)
  await ready(solo)
  check('静态试玩在无音频环境中仍可操作', await solo.isHidden('#sound') && await solo.isEnabled('#send'))
  check('静态试玩隐藏本机接入', await solo.isHidden('#mobile') && await solo.isVisible('#getApp'))
  await solo.click('#send')
  await waitText(solo, '#reply', '100')
  await solo.click('[data-power=dragon]')
  await waitText(solo, '#reply', '1200')
  await solo.click('#start')
  await solo.click('.game-options [type=submit]')
  await waitText(solo, '#mode', '单机赛')
  await solo.fill('#comment', '加南京鼓楼')
  await solo.click('#send')
  await waitText(solo, '#ranking', '南京鼓楼')
  check('子路径纯静态试玩，未尝试后端请求', apiCalls === 0)
  await solo.close()
  assert.deepEqual(errors, [], '浏览器脚本和网络错误')
}

try {
  browser = await engines[engine].launch({ headless: true })
  await journey()
  console.log(JSON.stringify({ engine, browser: browser.version(), passed: checks.length, timings, checks }, null, 2))
} catch (error) {
  console.error('Last checks:', checks.slice(-3), errors)
  for (const context of browser?.contexts() ?? []) {
    for (const p of context.pages()) {
      const fields = await p.locator('#mode, #roundMeta, #summary, #reply, .game-options button[type=submit]').allTextContents().catch(() => [])
      console.error('View at failure:', fields)
    }
  }
  throw error
} finally {
  await browser?.close()
  await app.close()
  await new Promise(resolve => site.close(resolve))
}
