// Run against a built DyHub. Use its real event bus and WS dispatcher, never its
// collector, account store, browser or platform connection.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { counties } from '../docs/lib/places.js'
import { startServer } from '../server.mjs'

const root = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../vendor/dyhub/', import.meta.url))
async function upstream(relative) {
  const file = join(root, 'dist', relative)
  assert.ok(existsSync(file), '请提供已构建的 DyHub 根目录，缺少 dist/' + relative)
  return import(pathToFileURL(file))
}
const { EventBus } = await upstream('pipeline/eventBus.js')
const { WsDispatcher } = await upstream('dispatch/wsServer.js')
const room = '990000000001'
const viewer = { id: '9007199254740993', nickname: '模拟观众甲' }
const other = { id: '9007199254740992', nickname: '模拟观众乙' }
const bus = new EventBus()
const server = createServer((req, res) => res.writeHead(404).end())
const sockets = new Set()
const subscriptions = []
let live, starts = 0
server.on('upgrade', (req, socket) => {
  subscriptions.push(new URL(req.url, 'http://127.0.0.1').searchParams.get('roomId'))
  sockets.add(socket)
  socket.once('close', () => sockets.delete(socket))
})
const hub = new WsDispatcher(server, bus, {
  // A running collector outlives individual subscribers. On reconnect the
  // dispatcher should reuse the active room without starting a second one.
  getRoomInfo: id => live?.roomId === id ? live : undefined,
  async connect(roomId) {
    starts++
    assert.equal(roomId, room)
    live = { roomId, status: 'live' }
    return live
  },
})

let app, clock = 0
function emit(id, type, data, user = viewer, roomId = room) {
  const ts = Date.now()
  bus.publish({ platform: 'douyin', roomId, type, data, user, id, ts, receivedAt: ts })
}
function checkPrivacy(name, text) {
  for (const raw of [viewer.id, other.id, '模拟观众', '9300000032']) {
    assert.ok(!text.includes(raw), name + ' 泄露观众标识')
  }
  if (name !== 'dyhub') assert.ok(!text.includes(room), '公共赛况泄露房间号')
}
async function api(name, body) {
  const response = await fetch(app.url + '/api/' + name, {
    method: body ? 'POST' : 'GET',
    headers: { Origin: app.url, 'X-Rush': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(3000), redirect: 'error',
  })
  assert.equal(response.status, 200, name)
  const text = await response.text()
  checkPrivacy(name, text)
  const result = JSON.parse(text)
  if (body) assert.ok(result.ok, result.message)
  return result
}
async function waitFor(label, check) {
  const deadline = performance.now() + 10000
  do {
    const status = await api('dyhub')
    if (check(status)) return status
    await delay(25)
  } while (performance.now() < deadline)
  assert.fail('等待超时，未观察到' + label)
}
const subscribed = s => s.active && s.room === room && ['subscribed', 'receiving'].includes(s.status)
const drop = () => { for (const socket of sockets) socket.destroy() }

// Time two bursts from the first bus publication until one local SSE listener
// has parsed the updated standings. Use wall time here, not the race clock.
async function burstTest(round) {
  const response = await fetch(app.url + '/api/stream', { signal: AbortSignal.timeout(10000) })
  assert.equal(response.status, 200)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  async function receive(count) {
    for (;;) {
      const end = pending.indexOf('\n\n')
      if (end < 0) {
        const chunk = await reader.read()
        assert.ok(!chunk.done, '赛况流意外结束')
        pending += chunk.value
        continue
      }
      const frame = pending.slice(0, end)
      pending = pending.slice(end + 2)
      checkPrivacy('stream', frame)
      const state = JSON.parse(frame.split('data: ')[1])
      assert.equal(state.id, round)
      assert.ok(state.count <= count, '重放消息重复得分')
      if (state.count === count) return state
    }
  }
  try {
    assert.equal(counties.length, 95)
    await receive(0)
    const delays = []
    for (const type of ['chat', 'like']) {
      const join = type === 'chat'
      if (!join) clock += 1000
      const start = performance.now()
      for (const county of counties) {
        const user = { id: '93000000' + county.id, nickname: '模拟观众' + county.id }
        const data = join ? { content: '加' + county.label } : { count: 1 }
        for (let i = 0; i < 2; i++) emit(type + county.id, type, data, user)
      }
      const state = await receive(join ? 95 : 190)
      delays.push(Math.ceil(performance.now() - start))
      assert.equal(state.players, 95)
      assert.deepEqual(state.teams.map(t => t.id), counties.map(c => c.id))
      assert.ok(state.teams.every(t => t.hits === (join ? 1 : 2) && t.meters === (join ? 100 : 136)))
    }
    const end = await waitFor('190 条重发消息全部过滤', s => s.ignored === 190)
    assert.equal(end.accepted, 190)
    assert.equal(end.failed, 0)
    assert.ok(Math.max(...delays) <= 2500, '本机收榜超过 2.5 秒')
    return {
      teams: 95, accepted: end.accepted, ignored: end.ignored, failed: end.failed,
      joinToStreamMs: delays[0], likeToStreamMs: delays[1],
    }
  } finally {
    await reader.cancel()
  }
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const dyhubPort = server.address().port
  app = await startServer({ port: 0, dyhubPort, now: () => clock })
  const initial = await api('dyhub')
  assert.equal(initial.port, dyhubPort, '仅可使用本次测试创建的 DyHub')
  assert.equal(initial.status, 'idle')
  assert.equal(hub.clientCount(), 0)
  const demo = await api('state')
  assert.ok(demo.demo)
  await api('dyhub', { action: 'connect', room: 'https://live.douyin.com/' + room })
  await waitFor('本机订阅', subscribed)
  emit('1', 'chat', { content: '加昆山' })
  await waitFor('演示局忽略事件', s => s.ignored > 0)
  assert.deepEqual(await api('state'), demo)

  await api('control', { action: 'start', scope: 'county', seconds: 60, round: demo.id })
  emit('2', 'chat', { content: '加广陵' }, viewer, '990000000002')
  emit('3', 'chat', { content: '加昆山' })
  emit('4', 'chat', { content: '加江宁' }, other)
  await waitFor('两名观众入队', s => s.accepted === 2)
  const joined = await api('state')
  assert.equal(joined.players, 2)
  assert.deepEqual(joined.teams.map(t => t.id), ['320583', '320115'])

  // Advance the match clock beyond the per-viewer cooldown before replaying
  // a message. A duplicate must not take the next legitimate action's place.
  clock = 1000
  emit('3', 'chat', { content: '加昆山' })
  emit('5', 'like', { count: 17, total: 9000 })
  await waitFor('点赞', s => s.accepted === 3)
  clock = 2000
  emit('6', 'follow', { action: 1 })
  await waitFor('关注', s => s.accepted === 4)
  clock = 3000
  const gift = { giftId: '1001', giftName: '玫瑰', groupId: '88', combo: true }
  emit('7', 'gift', { ...gift, repeatCount: 1 })
  await waitFor('礼物', s => s.accepted === 5)

  drop()
  await waitFor('自动重连', s => subscriptions.length >= 2 && hub.clientCount() === 1 && subscribed(s))
  clock = 4000
  emit('5', 'like', { count: 17, total: 9000 })
  emit('8', 'gift', { ...gift, repeatCount: 2 })
  emit('9', 'gift', { ...gift, repeatCount: 2, repeatEnd: true })
  emit('10', 'chat', { content: '加油' })
  const received = await waitFor('重连后助力', s => s.accepted === 6)
  assert.equal(received.status, 'receiving')
  const result = await api('state')
  assert.equal(result.count, 6)
  assert.deepEqual(result.feed.map(row => row.effect), ['cheer', 'koi', 'follow', 'like', 'cheer', 'cheer'])
  assert.deepEqual(result.teams.map(t => t.meters), [754, 124])

  // A reconnect can replay an older chat after the race has changed. The new
  // round has its own score table, so this checks the adapter's own history.
  await api('control', { action: 'pause', round: result.id })
  clock = 5000
  emit('11', 'chat', { content: '加广陵' })
  const paused = await waitFor('暂停时忽略互动', s => s.ignored > received.ignored)
  await api('control', { action: 'finish', round: result.id })
  emit('12', 'chat', { content: '加广陵' })
  const finished = await waitFor('结算后忽略互动', s => s.ignored > paused.ignored)
  assert.deepEqual((await api('state')).teams, result.teams)
  await api('control', { action: 'start', scope: 'county', seconds: 60, round: result.id })
  emit('3', 'chat', { content: '加昆山' })
  emit('13', 'chat', { content: '加江宁' })
  const next = await waitFor('跨局重试去重', s => s.accepted === 7 && s.ignored > finished.ignored)
  assert.equal(next.failed, 0)
  assert.deepEqual((await api('state')).teams.map(t => t.id), ['320115'])

  await api('dyhub', { action: 'disconnect' })
  await waitFor('主动断开', s => !s.active && hub.clientCount() === 0)
  clock = 6000
  emit('14', 'chat', { content: '加广陵' })
  const second = await api('state')
  assert.equal(second.count, 1)
  assert.deepEqual(subscriptions, [room, room])
  await api('control', { action: 'finish', round: second.id })
  const third = await api('control', { action: 'start', scope: 'county', seconds: 60, round: second.id })
  await api('dyhub', { action: 'connect', room })
  await waitFor('房间号重连', subscribed)
  const burst = await burstTest(third.round)
  assert.equal(starts, 1)
  assert.deepEqual(subscriptions, [room, room, room])
  live.status = 'stopped'
  emit('15', 'roomStatus', { status: 'stopped' })
  await waitFor('上游停采', s => !s.active && s.status === 'offline' && hub.clientCount() === 0)
  console.log(JSON.stringify({
    source: 'DyHub EventBus + WsDispatcher', collector: 'simulated',
    demoIsolated: true, roomsIsolated: true, viewerDataHidden: true,
    firstTwoRounds: {
      players: result.players, accepted: next.accepted, failed: next.failed,
      giftGroupsScored: result.feed.filter(row => row.effect === 'koi').length,
    },
    burst,
    reconnected: true, replayFiltered: true, disconnected: true, upstreamStopped: true,
  }, null, 2))
} finally {
  try { await app?.close() } finally {
    drop()
    hub.close()
    server.close()
  }
}
