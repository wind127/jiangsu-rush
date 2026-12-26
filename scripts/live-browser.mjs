import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium, firefox, webkit } from 'playwright'
import { WebSocketServer } from 'ws'
import { startServer } from '../server.mjs'

const { values } = parseArgs({ options: { browser: { type: 'string', default: 'chromium' } } })
const engine = values.browser
const engines = { chromium, firefox, webkit }
if (!Object.hasOwn(engines, engine)) throw new Error('Expected chromium, firefox or webkit')
// WebKit screenshot capture injects inline CSS, which the production CSP forbids.
const captures = engine === 'webkit' ? null : process.env.CAPTURE_DIR
if (captures) mkdirSync(captures, { recursive: true })
if (!captures && process.env.CAPTURE_DIR) console.warn('请用 Chromium 或 Firefox 导出接入截图。')

// Both ports are ephemeral. The real game subscribes only to this loopback fixture.
const roomId = 'demo321'
const hub = new WebSocketServer({ host: '127.0.0.1', port: 0 })
await once(hub, 'listening')
let socket, browser, app, clock = 0
const subscriptions = []
const checks = []
const errors = []
hub.on('connection', (ws, req) => {
  socket = ws
  subscriptions.push(new URL(req.url, 'ws://127.0.0.1'))
  ws.send(JSON.stringify({ type: '__hello', roomId }))
  ws.send(JSON.stringify({ type: '__connected', roomId, room: { status: 'live' } }))
})

function send(id, type, data, viewer = 0) {
  socket.send(JSON.stringify({
    platform: 'douyin', roomId, id: 'synthetic-' + id, type, data, receivedAt: Date.now(),
    user: { id: 'actor-' + viewer, nickname: 'virtual-name' },
  }))
}

function check(label, valid) {
  assert.ok(valid, label)
  checks.push(label)
}

async function page(width, height) {
  const p = await browser.newPage({ viewport: { width, height }, locale: 'zh-CN', serviceWorkers: 'block' })
  p.setDefaultTimeout(20000)
  // A pasted Douyin URL is just form input. Never open it or contact an external service.
  await p.route('**/*', route => {
    if (new URL(route.request().url()).origin === app.url) return route.continue()
    errors.push('非比赛服务请求')
    return route.abort()
  })
  await p.routeWebSocket('**/*', ws => {
    errors.push('浏览器不应直接连接 WebSocket')
    return ws.close()
  })
  p.on('pageerror', e => errors.push(e.name))
  p.on('console', e => { if (e.type() === 'error') errors.push('页面控制台错误') })
  return p
}

async function journey() {
  const host = await page(1280, 780)
  const status = key => host.locator('#dyStatus[data-status="' + key + '"]').waitFor()
  const text = (selector, part) => host.locator(selector).filter({ hasText: part }).first().waitFor()
  const capture = async name => {
    if (captures) await host.screenshot({ path: resolve(captures, name + '.png') })
  }
  await host.goto(app.url + '/?live')
  await status('idle')
  await host.locator('.stage[data-ready=true]').waitFor()
  await host.evaluate(() => document.fonts.ready)
  check('启动只显示接入面板，未连接任何房间', !subscriptions.length && await host.isVisible('#dyRoom'))
  const address = 'https://live.douyin.com/' + roomId
  await host.fill('#dyRoom', address)
  await capture('live-connect')
  await host.fill('#dyRoom', address + '?source=unused-tag')
  await host.press('#dyRoom', 'Enter')
  await status('subscribed')
  check('完整网址按回车订阅，去除分享参数', subscriptions.length === 1 &&
    subscriptions[0].searchParams.get('roomId') === roomId && !subscriptions[0].href.includes('unused-tag'))
  send('demo', 'chat', { content: '加昆山' })
  await status('receiving')
  await text('#dyIgnored', /^1$/)
  check('演示局收到互动但不计分', await host.innerText('#dyAccepted') === '0')
  await host.keyboard.press('Escape')

  // Use the invitation in memory. Never save or print a QR image or a room token.
  await host.click('#mobile')
  await host.locator('.devices canvas').waitFor()
  const settings = await fetch(app.url + '/api/host').then(r => r.json())
  const invite = new URL(settings.phones[0])
  check('订阅期间仍能打开手机二维码', await host.locator('.devices canvas').evaluate(c => c.width >= 200))
  await host.click('#dismiss')
  await host.click('#start')
  await host.click('.game-options button[type=submit]')
  await text('#mode', '比赛中')
  const phone = await page(390, 844)
  await phone.goto(app.url + invite.pathname + invite.hash)
  await phone.fill('#pick input', '江宁')
  await phone.locator('#pick .picker button').first().click()
  await text('#ranking', '江宁区')
  check('正式局手机选队且邀请从地址栏移除', !new URL(phone.url()).hash && subscriptions.length === 1)

  const places = ['昆山', '广陵', '兴化', '东台', '南京鼓楼', '宜兴', '高邮']
  places.forEach((name, i) => send('chat-' + i, 'chat', { content: '加' + name }, i))
  await text('#roundMeta', '8 次助力')
  clock += 1000 // Past the per-viewer cooldown, without a wall-clock delay.
  for (const repeatCount of [1, 2]) {
    send('gift-' + repeatCount, 'gift', { giftName: '玫瑰', groupId: 'demo-group', repeatCount })
  }
  await text('#ranking li:first-child', '昆山市')
  await host.click('#bridge')
  await text('#dyAccepted', /^8$/)
  await text('#dyIgnored', /^2$/)
  check('关闭面板后仍计分，连击只触发一次锦鲤', await host.innerText('#dyFailed') === '0' &&
    (await host.innerText('#dyMessage')).includes('锦鲤'))
  await capture('live-receiving')

  const stage = await page(540, 960)
  await stage.goto(app.url + '/stage.html')
  await stage.locator('canvas[aria-label*="昆山"]').waitFor()
  await phone.locator('#teams li').first().filter({ hasText: '昆山市' }).waitFor()
  const state = await fetch(app.url + '/api/state').then(r => r.json())
  check('观众、投屏和主持台榜首一致', state.count === 9 && state.teams.length === 8 && state.teams[0].meters === 406)
  check('公共赛况不含房间、消息、观众和连击标识',
    !/demo321|unused-tag|synthetic-|actor-|virtual-name|demo-group/.test(JSON.stringify(state)))
  await stage.close()
  await phone.close()

  const reconnected = once(hub, 'connection', { signal: AbortSignal.timeout(15000) })
  socket.terminate()
  await reconnected
  await status('subscribed')
  send('chat-0', 'chat', { content: '加昆山' })
  await text('#dyIgnored', /^3$/)
  check('断线自动恢复且重放消息不重计', subscriptions.length === 2 && await host.innerText('#dyAccepted') === '8')
  await host.setViewportSize({ width: 320, height: 640 })
  await host.reload()
  await status('receiving')
  check('刷新保留房间，未重复连接', subscriptions.length === 2 && (await host.innerText('#dyCurrentRoom')).includes(roomId))
  const fits = selector => host.locator(selector).evaluate(button => {
    const box = button.getBoundingClientRect()
    const panel = button.closest('dialog')
    return panel.scrollWidth <= panel.clientWidth + 1 && box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight
  })
  check('320 像素宽度下停止按钮可见', await fits('#dyDisconnect'))
  const closed = once(socket, 'close', { signal: AbortSignal.timeout(10000) })
  await host.click('#dyDisconnect')
  await closed
  await status('idle')
  check('停止后显示连接入口并保留比赛', await fits('#dyConnect') && await host.innerText('#mode') === '比赛中')
  await host.fill('#dyRoom', roomId)
  await host.click('#dyConnect')
  await status('subscribed')
  check('直接输入房间号可重新订阅', subscriptions.length === 3 && await host.innerText('#dyAccepted') === '0')
  await host.click('#dyDisconnect')
  await status('idle')
  app.hubDown()
  await status('error')
  const unavailable = await host.isDisabled('#dyConnect') && await host.isHidden('#dyConsole')
  await host.click('#dismiss')
  await host.click('#pause')
  await text('#mode', '已暂停')
  check('内置 DyHub 退出后禁用接入，仍可控制比赛', unavailable && subscriptions.length === 3)
  check('浏览器无报错或外部请求', errors.length === 0)
}

try {
  app = await startServer({
    port: 0, dyhubPort: hub.address().port, bundled: true, now: () => clock,
    lan: true, addresses: ['192.168.0.10'], // Synthetic QR address, all page requests use loopback.
  })
  browser = await engines[engine].launch({ headless: true })
  await journey()
  console.log(JSON.stringify({ engine, browser: browser.version(), source: 'mock-dyhub', passed: checks.length, checks }, null, 2))
} catch (error) {
  console.error('Last checks:', checks.slice(-3), errors)
  throw error
} finally {
  await browser?.close()
  await app?.close()
  for (const client of hub.clients) client.terminate()
  hub.close()
}
