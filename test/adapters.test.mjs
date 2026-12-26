import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fromBLC, fromDouyin, localRelay } from '../adapters/events.mjs'
import { startServer } from '../server.mjs'

function blc(text) {
  const data = Array(19).fill(0)
  data[2] = 'unused-name'
  data[4] = text
  data[11] = 'text-id'
  data[16] = 'unit-viewer'
  return { cmd: 50, extra: { roomId: 15 }, data }
}
function dy(payload) {
  return { eventName: 'OPEN_LIVE_DATA', params: { payload } }
}

test('blivechat accepts only matching rooms and commands, drops plugin or mirrored messages', () => {
  const packet = blc('加昆山')
  assert.deepEqual(fromBLC(packet, '15'), { actor: 'blc:unit-viewer', id: 'blc:text-id', kind: 'chat', text: '加昆山' })
  assert.equal(fromBLC(blc('普通评论'), 15), null)
  assert.equal(fromBLC(packet, 16), null)
  packet.extra.isFromPlugin = true
  assert.equal(fromBLC(packet, '15'), null)
  packet.extra.isFromPlugin = false
  packet.data[18] = true
  assert.equal(fromBLC(packet, 15), null)
  assert.equal(fromBLC({ cmd: 51, extra: { roomId: 15 }, data: {
    uid: 'a', id: 'b', num: 999, giftName: 'ignored',
  } }, 15).item, 'koi')
})

test('Douyin OPEN_LIVE_DATA normalizes comment, like, gift and follow; ignores unfollow and non-game messages', () => {
  const base = { nickname: 'unused-name', avatar_url: 'unused-avatar', sec_open_id: 'unit-viewer' }
  const actions = fromDouyin(dy([
    { ...base, msg_type_str: 'live_comment', msg_id: 'a', content: '加丹阳' },
    { ...base, msg_type_str: 'live_like', msg_id: 'b', like_num: 555 },
    { ...base, msg_type_str: 'live_follow', msg_id: 'c', user_follow_action: 1 },
    { ...base, msg_type_str: 'live_gift', msg_id: 'd', gift_num: 4 },
    { ...base, msg_type_str: 'live_follow', msg_id: 'e', user_follow_action: 2 },
    { ...base, msg_type_str: 'live_comment', msg_id: 'f', content: '闲聊' },
    { ...base, msg_type_str: 'live_like', like_num: 1 }, null, 42,
  ]))
  assert.deepEqual(actions.map(e => e.kind), ['chat', 'like', 'follow', 'gift'])
  assert.ok(!JSON.stringify(actions).includes('unused'))
  assert.deepEqual(fromDouyin({ params: { payload: actions } }), [])
})

test('batch relay to local service requires a live round, deduplicates and omits identity from standings', async t => {
  const token = randomBytes(20).toString('hex')
  let ms = 0
  const app = await startServer({ port: 0, now: () => ms, token })
  t.after(app.close)
  const relay = localRelay({ port: Number(new URL(app.url).port), token })
  const data = { msg_type_str: 'live_comment', msg_id: 'msg1', content: '加丹阳', sec_open_id: 'unit-user' }
  const first = fromDouyin(dy([data]))
  assert.deepEqual(await relay(first), ['not_live'])
  const { round } = await fetch(app.url + '/health').then(r => r.json())
  const start = await fetch(app.url + '/api/control', {
    method: 'POST', headers: { Origin: app.url, 'X-Rush': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ round, action: 'start', scope: 'county', seconds: 60 }),
  })
  assert.ok((await start.json()).ok)
  assert.deepEqual(await relay([...first, ...first]), ['accepted', 'duplicate'])
  ms = 1000
  assert.deepEqual(await relay(fromDouyin(dy([{ ...data, msg_type_str: 'live_like', like_num: 5, msg_id: 'msg2' }]))), ['accepted'])
  const state = await fetch(app.url + '/api/state').then(r => r.json())
  assert.equal(state.teams[0].meters, 136)
  assert.equal(state.teams[0].id, '321181')
  assert.ok(!JSON.stringify(state).includes(data.sec_open_id))
})

test('blivechat plugin authenticates against a local WebSocket fixture and waits for BLC_INIT', { timeout: 8000 }, async t => {
  const ws = await import('ws').catch(() => null)
  if (!ws) return t.skip('Optional adapter requires npm ci --omit=dev')
  const { boot } = await import('../adapters/blivechat.mjs')
  const server = new ws.WebSocketServer({ host: '127.0.0.1', port: 0 })
  t.after(() => { for (const socket of server.clients) socket.terminate(); server.close() })
  await new Promise(resolve => server.once('listening', resolve))
  const token = randomBytes(16).toString('hex')
  const connected = new Promise(resolve => server.once('connection', (socket, req) => resolve({ socket, req })))
  const rows = []
  let complete
  const received = new Promise(resolve => { complete = resolve })
  const client = boot({
    room: '15', env: { BLC_PORT: server.address().port, BLC_TOKEN: token },
    relay: async events => { rows.push(...events); complete(); return ['accepted'] },
  })
  t.after(() => client.terminate())
  const { socket, req } = await connected
  assert.ok(req.headers.authorization === 'Bearer ' + token)
  assert.equal(req.url, '/api/plugin/websocket')
  for (const packet of [blc('加丹阳'), { cmd: 1, data: {} }, blc('加新沂')]) socket.send(JSON.stringify(packet))
  await received
  assert.deepEqual(rows.map(e => e.text), ['加新沂'])
})
