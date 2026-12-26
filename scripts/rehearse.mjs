// A wall-clock rehearsal with local protocol fixtures. No live accounts or
// external network, real passwords, viewer records, OBS, or persistent scores.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocketServer } from 'ws'
import { chromium } from 'playwright'
import { counties } from '../docs/lib/places.js'
import { startServer } from '../server.mjs'

const token = randomBytes(24).toString('hex')
const pluginToken = randomBytes(24).toString('hex')
const workspace = mkdtempSync(join(tmpdir(), 'rush-rehearsal-'))
const app = await startServer({ port: 0, token })
const port = new URL(app.url).port
const fixture = new WebSocketServer({ host: '127.0.0.1', port: 0 })
const listening = once(fixture, 'listening')
const children = []
const env = { ...process.env, RUSH_TOKEN: token }
const results = {}
let browser

function get(path) {
  return fetch(app.url + path, { signal: AbortSignal.timeout(5000) }).then(r => r.json())
}
async function send(path, body) {
  const { round } = await get('/health')
  const res = await fetch(app.url + '/api/' + path, {
    method: 'POST', headers: { Origin: app.url, 'X-Rush': '1', 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ round, ...body }), signal: AbortSignal.timeout(5000),
  })
  return res.json()
}
function run(file, args, options = {}) {
  const child = spawn(process.execPath, [file, ...args], { env, windowsHide: true, ...options })
  children.push(child)
  return child
}
async function until(predicate, timeout) {
  const start = performance.now()
  while (performance.now() - start < timeout) {
    const s = await get('/api/state')
    if (predicate(s)) return s
    await delay(125)
  }
  throw new Error('Rehearsal deadline missed')
}
const assertOK = result => assert.ok(result.ok, result.error)
const start = async () => assertOK(await send('control', { action: 'start', scope: 'county', seconds: 30 }))
const action = (p, text, prefix) => send('events', { actor: 'sim' + p, id: prefix + p, kind: 'chat', text })

try {
  await listening
  mkdirSync(join(workspace, 'data'))
  execFileSync(process.execPath, ['adapters/install-blivechat.mjs', workspace, '1001', port], { windowsHide: true })
  const plugin = join(workspace, 'data', 'plugins', 'jiangsu-rush')
  const config = JSON.parse(readFileSync(join(plugin, 'plugin.json'), 'utf8'))
  assert.equal(config.run, 'node run.mjs')
  const connection = once(fixture, 'connection', { signal: AbortSignal.timeout(8000) })
  run('run.mjs', [], { cwd: plugin, env: { ...env, BLC_PORT: String(fixture.address().port), BLC_TOKEN: pluginToken } })
  const [ws, request] = await connection
  assert.ok(request.headers.authorization === 'Bearer ' + pluginToken)
  let pulse = false
  ws.on('message', raw => { if (JSON.parse(String(raw)).cmd === 0) pulse = true })
  ws.send(JSON.stringify({ cmd: 1, data: {} }))
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, locale: 'zh-CN' })
  await page.goto(app.url + '/stage.html')
  await page.locator('canvas[data-ready=true]').waitFor()
  // Two short rounds earn a streak. Then put all 95 teams on the board.
  for (let n = 0; n < 2; n++) {
    await start()
    assertOK(await action(n, '加昆山', 'warmup'))
    assertOK(await send('control', { action: 'finish' }))
  }
  await start()
  const began = performance.now()
  const data = Array(19).fill(0)
  data[4] = '加昆山'
  data[11] = 'fixture-blc-event'
  data[16] = 'fixture-blc-actor'
  const packet = JSON.stringify({ cmd: 50, extra: { roomId: 1001 }, data })
  ws.send(packet)
  ws.send(packet)
  await until(s => s.teams.length === 1 && s.teams[0].id === '320583', 5000)
  const dy = run('adapters/douyin.mjs', [port])
  const closed = once(dy, 'close', { signal: AbortSignal.timeout(8000) })
  let response = ''
  dy.stdout.on('data', chunk => { response += chunk })
  const record = { msg_type_str: 'live_comment', msg_id: 'fixture-dy-event', sec_open_id: 'fixture-dy-actor', content: '加江宁' }
  dy.stdin.end(JSON.stringify({ type: 'event', eventName: 'OPEN_LIVE_DATA', params: { payload: [record, record] } }) + '\n')
  assert.equal((await closed)[0], 0)
  assert.deepEqual(JSON.parse(response).outcomes, ['accepted', 'duplicate'])
  results.adapters = ['blivechat + WebSocket', 'OPEN_LIVE_DATA + stdin']
  const others = counties.filter(c => !['320583', '320115'].includes(c.id))
  for (let i = 0; i < others.length; i += 8) {
    const batch = await Promise.all(others.slice(i, i + 8).map(c => action(c.id, '加' + c.label, 'join')))
    batch.forEach(assertOK)
  }
  assertOK(await send('input', { id: 'host', text: '加昆山' }))
  assertOK(await send('input', { id: 'finish-line', text: '金龙' }))
  const mid = await until(s => s.time > 22000, 25000)
  assert.equal(mid.teams.length, 95)
  assert.equal(mid.count, 97)
  assert.equal(mid.history.streak, 2)
  assert.equal(mid.status, 'running')
  await page.waitForFunction(() => document.querySelector('canvas').ariaLabel.includes('昆山'))
  if (process.env.CAPTURE_DIR) {
    mkdirSync(process.env.CAPTURE_DIR, { recursive: true })
    await page.screenshot({ path: resolve(process.env.CAPTURE_DIR, 'sprint.png') })
  }
  const end = await until(s => s.status === 'finished', 12000)
  results.elapsedMs = Math.round(performance.now() - began)
  assert.equal(end.time, 30000)
  assert.equal(end.history.streak, 3)
  assert.ok(pulse)
  assert.equal((await action('late', '加金坛', 'late')).error, 'closed')
  const locked = await get('/api/state')
  assert.deepEqual(locked.teams, end.teams)
  assert.equal(end.teams[0].id, '320583')
  Object.assign(results, { gameMs: end.time, teams: end.teams.length, actions: end.count, streak: end.history.streak,
    heartbeat: pulse, duplicateFiltered: true, afterDeadlineLocked: true })
  console.log(JSON.stringify(results, null, 2))
} finally {
  for (const client of fixture.clients) client.terminate()
  for (const child of children) if (child.exitCode === null) child.kill()
  fixture.close()
  await browser?.close()
  await app.close()
}
