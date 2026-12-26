// Replay synthetic binary frames through the browser and the packaged DyHub
// modules. No platform connection, existing browser profile or account needed.
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocketServer } from 'ws'
import { startServer } from '../server.mjs'

const root = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../vendor/dyhub/', import.meta.url))
const dist = file => join(root, 'dist', file + '.js')
const load = file => import(pathToFileURL(dist(file)))
const protobuf = createRequire(join(root, 'package.json'))('protobufjs')
const schema = readFileSync(dist('proto/douyin.proto'), 'utf8').match(/const DOUYIN_PROTO = `([\s\S]*?)`;/)
assert.ok(schema, 'Missing pinned test schema')
const types = protobuf.parse(schema[1]).root
function encode(name, obj) {
  const t = types.lookupType(name)
  return t.encode(t.fromObject(obj)).finish()
}
const user = { idStr: '9007199254740995', nickName: '本地测试观众' }
function frame(id, type, data, compressed = false) {
  const payload = encode(type, { user, ...data })
  const batch = encode('Response', { messagesList: [{ msgId: id, method: 'Webcast' + type, payload }] })
  return encode('PushFrame', { payloadType: 'msg', payload: compressed ? gzipSync(batch) : batch,
    headersList: compressed ? [{ key: 'compress_type', value: 'gzip' }] : [] })
}

assert.ok(process.env.DYHUB_CHROME, 'Set DYHUB_CHROME to a local Chromium executable')
process.chdir(mkdtempSync(join(tmpdir(), 'rush-replay-')))
const { BrowserManager } = await load('collector/browser')
const { Collector } = await load('collector/collector')
const { EventBus } = await load('pipeline/eventBus')
const { normalize } = await load('pipeline/normalizer')
const { WsDispatcher } = await load('dispatch/wsServer')
const bus = new EventBus(), browser = new BrowserManager()
const room = 'testFixture123'
const statuses = []
let app, clock = 0, frameSocket, preloaded = false, loads = 0, blocked = 0
const collector = new Collector({
  browser,
  onMessage(msg, meta) {
    const event = normalize(msg, meta)
    if (event) bus.publish({ ...event, receivedAt: meta.receivedAt })
  },
  onStatusChange(roomId, status) {
    statuses.push(status)
    bus.publish({ type: 'roomStatus', roomId, platform: 'douyin', data: { status } })
  },
})
const http = createServer((_, res) => res.writeHead(404).end())
const bridge = new WsDispatcher(http, bus, collector)
const fixture = createServer(async (req, res) => {
  if (req.url === '/') {
    loads++
    return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><script>' +
      'const ws=new WebSocket("ws://"+location.host);ws.onmessage=()=>window.gotFrame=true;</script>' +
      '<script src="/early.js"></script>')
  }
  if (req.url === '/early.js') {
    for (let n = 0; n < 80 && !frameSocket; n++) await delay(25)
    await delay(200)
    return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end('window.early=!!window.gotFrame')
  }
  res.writeHead(404).end()
})
const source = new WebSocketServer({ server: fixture })
fixture.listen(0, '127.0.0.1')
await once(fixture, 'listening')
const local = 'http://127.0.0.1:' + fixture.address().port + '/'
source.on('connection', ws => {
  frameSocket = ws
  ws.send(frame(1001, 'ChatMessage', { content: '加昆山' }, true))
})
const api = async (name, body) => {
  const r = await fetch(app.url + '/api/' + name, body && {
    headers: { Origin: app.url, 'X-Rush': '1', 'Content-Type': 'application/json' },
    method: 'POST', body: JSON.stringify(body),
  })
  assert.ok(r.ok)
  return r.json()
}
async function waitFor(test, name) {
  const deadline = performance.now() + 10000
  while (performance.now() < deadline) {
    if (await test()) return
    await delay(25)
  }
  assert.fail('Missing ' + name)
}
try {
  const ctx = await browser.init()
  // No network fallback. The dummy document is entirely local. Its blocking
  // script waits for the first frame to arrive *before* DOMContentLoaded.
  const newPage = ctx.newPage.bind(ctx)
  ctx.newPage = async () => {
    const page = await newPage()
    const navigate = page.goto.bind(page)
    page.goto = (url, options) => {
      assert.equal(url, 'https://live.douyin.com/' + room)
      return navigate(local, options)
    }
    return page
  }
  await ctx.route('**/*', async route => {
    if (route.request().url().startsWith(local)) return route.continue()
    blocked++
    return route.abort()
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  app = await startServer({ port: 0, dyhubPort: http.address().port, bundled: true, now: () => clock })
  const first = await api('state')
  await api('control', { action: 'start', round: first.id, scope: 'county', seconds: 60 })
  await api('dyhub', { action: 'connect', room })
  await waitFor(() => ctx.pages().some(p => p.url() === local), 'synthetic page')
  const page = ctx.pages().find(p => p.url() === local)
  await page.waitForLoadState('domcontentloaded', { timeout: 8000 })
  preloaded = await page.evaluate(() => window.early)
  assert.equal(preloaded, true, 'Expected the first frame before DOMContentLoaded')
  await waitFor(async () => (await api('state')).count === 1, 'early chat')
  for (const [num, kind, data] of [[2, 'LikeMessage', { count: 7 }], [3, 'SocialMessage', { action: 1 }],
    [4, 'GiftMessage', { gift: { name: '玫瑰' }, groupId: 42, repeatCount: 1 }]]) {
    clock += 1000
    frameSocket.send(frame(1000 + num, kind, data, num === 4))
    await waitFor(async () => (await api('state')).count === num, kind)
  }
  clock += 1000
  frameSocket.send(frame(1005, 'GiftMessage', { gift: { name: '玫瑰' }, groupId: 42, repeatCount: 2 }))
  await waitFor(async () => (await api('dyhub')).ignored >= 1, 'combo filter')
  const state = await api('state')
  assert.deepEqual(state.feed.map(item => item.effect), ['koi', 'follow', 'like', 'cheer'])
  assert.ok(!JSON.stringify(state).includes(user.nickName))
  assert.equal(state.teams[0].meters, 654)
  assert.equal(loads, 1)
  await collector.disconnect(room)
  await waitFor(async () => !(await api('dyhub')).active, 'collector stop')
  console.log(JSON.stringify({ source: 'synthetic local browser frames', loads, blocked, preloaded,
    gzip: true, accepted: state.count, comboOnce: true, meters: state.teams[0].meters,
    stopped: true, statuses }, null, 2))
} finally {
  await app?.close()
  frameSocket?.terminate()
  source.close()
  fixture.close()
  bridge.close()
  http.close()
  await collector.disconnectAll()
  await browser.close()
}
