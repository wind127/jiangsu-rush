import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { startServer } from '../server.mjs'
import { interactionMap, roomNumber } from '../lib/dyhub.mjs'

const room = 'test_852'
const viewer = '900719925474099319'
const sample = (id, type = 'chat', data = { content: '加昆山' }) =>
  ({ roomId: room, platform: 'douyin', type, data, user: { id: viewer, nickname: '私密样本' }, id })

test('room numbers, exact live URLs and optional tracking parameters only', () => {
  for (const input of [room, '  ' + room, 'https://live.douyin.com/' + room + '/?share=test#part']) {
    assert.equal(roomNumber(input), room)
  }
  for (const bad of [null, 5, '00', 'john:pw', {}, 'a'.repeat(65), 'a/b', 'a\nb',
    'https://live.douyin.com.example.org/12', 'https://live.douyin.com@localhost/123',
    'https://live.douyin.com:9889/32', 'https://live.douyin.com/92/../56',
    'http://other.example.org/56', 'https://v.douyin.com/sharelink/']) {
    assert.equal(roomNumber(bad), '')
  }
})

test('map only accepted commands and anonymize per room and per process', () => {
  const map = interactionMap()
  const msg = sample('9023372036854775828')
  const result = map(msg, room)
  assert.equal(result.text, '加昆山')
  assert.equal(map(msg, room), undefined)
  const again = map(sample('follow', 'follow', { action: 1 }), room)
  assert.equal(again.actor, result.actor)
  assert.equal(again.kind, 'follow')
  const different = map({ ...msg, roomId: 'different' }, 'different')
  assert.notEqual(different.actor, result.actor)
  assert.notEqual(interactionMap()(msg, room).actor, result.actor)
  for (const text of [viewer, msg.id, msg.user.nickname]) assert.ok(!JSON.stringify(result).includes(text))
  for (const row of [null, 5, { ...msg, roomId: 'wrong' }, { ...msg, platform: 'other' }, sample(5),
    sample('a', 'like', { count: 0 }), sample('b', 'follow', { action: 2 }), sample('c', 'chat', { content: '你好' }),
    sample('d', 'chat', { content: '加油', sticker: true }), sample('e', 'chat', { content: '加鼓楼' }),
    { ...sample('f'), user: { id: '0' } }, sample('g', 'chat', { content: ['加昆山'] })]) {
    assert.equal(map(row, room), undefined)
  }
})

test('one mapped gift per combo, ID override wins, ungrouped progress is ignored', () => {
  const map = interactionMap()
  const gift = { giftName: '玫瑰', giftId: '5', groupId: '77' }
  assert.equal(map(sample('a', 'gift', gift), room, new Map([['5', 'dragon']])).item, 'dragon')
  assert.equal(map(sample('b', 'gift', { ...gift, repeatEnd: true }), room), undefined)
  assert.equal(map(sample('c', 'gift', { ...gift, groupId: '78' }), room).item, 'koi')
  for (const data of [{ groupId: '0', repeatEnd: true }, { groupId: '0', repeatCount: 9 },
    { comboCount: -2 }, { repeatCount: '1' }, { repeatEnd: '0' }, { giftName: '未知' }]) {
    assert.equal(map(sample('x', 'gift', { ...gift, groupId: '', ...data }), room), undefined)
  }
  for (const id of ['1', '2']) assert.equal(map(sample(id, 'gift', { ...gift, groupId: '0' }), room).item, 'koi')
})

async function setup(t, options = {}) {
  let time = 0
  const app = await startServer({ port: 0, now: () => time, ...options })
  t.after(app.close)
  async function req(route, body, headers) {
    const res = await fetch(app.url + '/api/' + route, body ? {
      method: 'POST', headers: { Origin: app.url, 'X-Rush': '1', 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    } : {})
    return { code: res.status, ...await res.json() }
  }
  async function until(check) {
    const end = performance.now() + 6000
    do {
      const data = await req('dyhub')
      if (check(data)) return data
      await delay(25)
    } while (performance.now() < end)
    assert.fail('Timed out waiting for the local fixture')
  }
  return { app, req, until, advance: ms => { time += ms } }
}

test('host-only subscription control, no client-selected ports, invalid configuration fails closed', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'rush-gifts-'))
  const { req, app } = await setup(t, { dir })
  const body = { action: 'connect', room }
  assert.equal((await req('dyhub')).status, 'idle')
  assert.equal((await req('dyhub', body, { Origin: 'https://example.org' })).code, 403)
  assert.equal((await req('dyhub', body, { 'X-Rush': '' })).code, 403)
  assert.equal((await req('dyhub', { action: 'connect', room: 'http://127.0.0.1:9999/' })).code, 400)
  assert.equal((await req('dyhub', { action: 'start' })).code, 400)
  writeFileSync(join(dir, 'dyhub-gifts.json'), '{"1":"unregistered"}')
  assert.equal((await req('dyhub', body)).error, 'gifts')
  assert.equal((await req('dyhub')).active, false)
  assert.equal((await fetch(app.url + '/.runtime/dyhub-gifts.json')).status, 404)
  await assert.rejects(startServer({ dyhubPort: -1 }), /DYHUB_PORT/)
})

async function fixture(t, options = {}) {
  const ws = await import('ws').catch(() => null)
  if (!ws) { t.skip('Run npm ci to test the local WebSocket'); return }
  const server = new ws.WebSocketServer({ host: '127.0.0.1', port: 0 })
  await once(server, 'listening')
  t.after(() => {
    for (const socket of server.clients) socket.terminate()
    server.close()
  })
  const client = await setup(t, { dyhubPort: server.address().port, ...options })
  const conn = once(server, 'connection')
  const result = await client.req('dyhub', { action: 'connect', room: 'https://live.douyin.com/' + room + '?drop=private', port: 9999 })
  assert.equal(result.ok, true)
  assert.equal(result.port, server.address().port)
  const [socket, request] = await conn
  assert.equal(request.url, '/ws?roomId=' + room + '&types=chat%2Clike%2Cgift%2Cfollow%2CroomStatus')
  const send = frame => socket.send(JSON.stringify(frame))
  send({ type: '__hello', roomId: room })
  send({ type: '__connected', roomId: room, room: { status: 'live' } })
  await client.until(data => data.status === 'subscribed')
  return { ...client, send, server, socket }
}

test('subscription crosses rounds, but incoming events respect the match boundary', { timeout: 12000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'rush-live-'))
  writeFileSync(join(dir, 'dyhub-gifts.json'), '\uFEFF{"5":"dragon"}')
  const ctx = await fixture(t, { dir })
  if (!ctx) return
  const { req, until, advance, socket, send } = ctx
  const connect = { action: 'connect', room: 'another' }
  assert.equal((await req('dyhub', connect)).code, 409)
  send(sample('1'))
  await until(s => s.ignored === 1)
  const round = (await req('control', { action: 'start', scope: 'county', seconds: 30, round: (await req('state')).id })).round
  socket.send('broken')
  send({ ...sample('not-here'), roomId: 'different' })
  send(sample('1'))
  send({ ...sample('delayed'), receivedAt: Date.now() - 60000 })
  send(sample('2'))
  await until(s => s.accepted === 1 && s.ignored === 4)
  advance(1000)
  send(sample('3', 'gift', { giftName: '玫瑰', giftId: '5' }))
  await until(s => s.accepted === 2)
  send(sample('4'))
  await until(s => s.failed === 1)
  assert.equal((await req('state')).teams[0].meters, 1306)
  await req('control', { action: 'pause', round })
  send(sample('5'))
  await until(s => s.ignored === 5)
  await req('control', { action: 'resume', round })
  advance(29000)
  send(sample('6'))
  const final = await until(s => s.ignored === 6)
  const state = await req('state')
  assert.equal(state.count, 2)
  assert.equal(state.status, 'finished')
  assert.ok(!JSON.stringify(state).includes(room))
  assert.ok(!JSON.stringify(final).includes(viewer))
  assert.equal((await req('dyhub', { action: 'disconnect' })).status, 'idle')
})

test('upstream errors disclose no raw data and never auto-restart a stopped source', async t => {
  const ctx = await fixture(t)
  if (!ctx) return
  const { send, until, req, app } = ctx
  send({ type: '__error', roomId: room, error: 'do not display' })
  const error = await until(s => s.status === 'error')
  assert.ok(!error.active && !JSON.stringify(error).includes('do not display'))
  app.hubDown()
  assert.equal((await req('dyhub', { action: 'connect', room })).error, 'offline')
})

test('manual disconnect cancels a pending local retry', async t => {
  const ctx = await fixture(t)
  if (!ctx) return
  ctx.socket.terminate()
  await ctx.until(s => s.status === 'retrying')
  await ctx.req('dyhub', { action: 'disconnect' })
  await delay(1150)
  assert.equal((await ctx.req('dyhub')).status, 'idle')
  assert.equal(ctx.server.clients.size, 0)
})
