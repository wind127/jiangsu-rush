// Offline portable-build regression. The dispatcher and session code are
// real, the browser and all room activity are simulated in memory.
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const dir = resolve(process.argv[2] ?? 'vendor/dyhub')
const load = name => import(pathToFileURL(join(dir, 'dist', name + '.js')))
const { localRequest, localSocket } = await load('guard')
const { Collector } = await load('collector/collector')
const { EventBus } = await load('pipeline/eventBus')
const { WsDispatcher } = await load('dispatch/wsServer')

const host = '127.0.0.1:8757'
const req = (headers, url = '/api/stats') => ({
  socket: { localPort: 8757, remoteAddress: '127.0.0.1' },
  method: 'GET', url, headers: { host, ...headers },
})
const subscription = '/ws?roomId=fixture123&types=chat,like,gift,follow,roomStatus'
const visit = { 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }
assert.ok(localRequest(req({})))
assert.ok(localRequest(req(visit, '/'), true))
assert.ok(!localRequest(req(visit), true))
assert.ok(localSocket(req({}, subscription)))
for (const headers of [{ origin: 'https://example.org' }, { host: 'example.org' }, { 'sec-fetch-site': 'same-site' }]) {
  assert.ok(!localRequest(req(headers)))
  assert.ok(!localSocket(req(headers, subscription)))
}
for (const path of ['/ws', '/ws?roomId=0', '/ws?roomId=../invalid', subscription + '&roomId=2']) {
  assert.ok(!localSocket(req({}, path)))
}

// Tiny synthetic PushFrame with one WebcastChatMessage. All length-delimited
// fields in this fixture are short enough for a one-byte length.
const field = (tag, bytes) => [tag, bytes.length, ...bytes]
const chat = [...field(18, [8, 1]), ...field(26, Buffer.from('加昆山'))]
const message = [...field(10, Buffer.from('WebcastChatMessage')), ...field(18, chat), 24, 1]
const payloadData = Buffer.from([...field(58, Buffer.from('msg')), ...field(66, field(10, message))]).toString('base64')
const pages = []
const messages = [], statuses = []
let mode = 'live'
const browser = {
  async openRoom() {
    const phase = mode
    const page = new EventEmitter()
    const cdp = new EventEmitter()
    page.close = async () => { page.closed = true; page.emit('close') }
    page.content = async () => phase === 'ended' ? '{"room":{"id_str":"1","status":4}}' : ''
    page.push = () => cdp.emit('Network.webSocketFrameReceived', { requestId: '1', response: { payloadData } })
    page.drop = () => cdp.emit('Network.webSocketClosed', { requestId: '1' })
    pages.push(page)
    if (phase === 'slow') await delay(50)
    return { page, cdp, async navigate() {
      if (phase !== 'silent') {
        page.push()
        page.earlyBy = Date.now()
        await delay(8)
      }
      if (phase === 'unavailable') throw new Error('Simulated load error')
    } }
  },
}
const id = 'fixture123'
let reported
const collector = new Collector({
  browser, waitMs: 50, onStatusChange: (_, state) => { reported = state; statuses.push(state) },
  onMessage: (raw, meta) => messages.push({ raw, meta, reported }),
})
function expect(state) {
  assert.equal(reported, state)
  assert.equal(collector.getRoomInfo(id).status, state)
}
const server = createServer()
const dispatcher = new WsDispatcher(server, new EventBus(), collector)
async function resubscribe() {
  const socket = new WebSocket('ws://127.0.0.1:' + server.address().port + subscription)
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Local resubscription timeout')), 5000)
      socket.onmessage = e => {
        const packet = JSON.parse(e.data)
        if (packet.type === '__connected' && packet.room.status === 'live') {
          clearTimeout(timeout)
          resolve()
        }
      }
    })
  } finally {
    socket.close()
  }
  expect('live')
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await collector.connect(id)
  expect('live')
  assert.equal(messages.length, 1)
  assert.equal(messages[0].reported, 'live')
  assert.equal(messages[0].raw.method, 'WebcastChatMessage')
  assert.deepEqual([...messages[0].raw.payload], chat)
  assert.ok(messages[0].meta.receivedAt <= pages[0].earlyBy)
  pages[0].push()
  assert.equal(messages.length, 2)
  await collector.connect(id)
  assert.equal(pages.length, 1)
  pages[0].drop()
  expect('closed')
  await resubscribe()
  await collector.disconnect(id)
  mode = 'silent'
  await collector.connect(id)
  expect('connecting')
  for (let i = 0; i < 60 && reported === 'connecting'; i++) await delay(50)
  expect('error')
  mode = 'live'
  await resubscribe()
  await collector.disconnect(id)
  const accepted = messages.length
  const offset = statuses.length
  mode = 'ended'
  await collector.connect(id)
  await delay(0)
  expect('closed')
  mode = 'unavailable'
  await collector.connect(id)
  expect('error')
  assert.equal(messages.length, accepted)
  assert.deepEqual(statuses.slice(offset), ['connecting', 'closed', 'connecting', 'error'])
  mode = 'slow'
  const stale = collector.connect(id)
  await collector.disconnect(id)
  mode = 'live'
  await collector.connect(id)
  await stale
  expect('live')
  assert.ok(!pages.at(-1).closed)
  await collector.disconnectAll()
  for (const page of pages) page.push()
  expect('stopped')
  assert.equal(messages.length, accepted + 1)
  assert.equal(pages.length, 8)
  assert.ok(pages.every(page => page.closed))
  console.log('DyHub portable checks passed. Loopback access, 8 simulated pages, manual recovery, stale frames and stop verified.')
} finally {
  await collector.disconnectAll()
  dispatcher.close()
  server.close()
}
