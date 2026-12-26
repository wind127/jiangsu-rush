import assert from 'node:assert/strict'
import { test } from 'node:test'
import { request } from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '../server.mjs'
import { bridgeKey } from '../lib/storage.mjs'

const secret = () => randomBytes(24).toString('hex')
async function setup(t, options = {}) {
  let clock = 0
  const app = await startServer({ port: 0, now: () => clock, ...options })
  t.after(app.close)
  const url = app.url
  const get = path => fetch(url + path).then(r => r.json())
  const post = async (path, data, headers = {}) => {
    const r = await fetch(url + '/api/' + path, {
      method: 'POST', body: typeof data === 'string' ? data : JSON.stringify(data),
      headers: { Origin: url, 'X-Rush': '1', 'Content-Type': 'application/json', ...headers },
    })
    return { status: r.status, ...await r.json() }
  }
  const control = async data => post('control', { round: (await get('/health')).round, ...data })
  const start = async () => (await control({ action: 'start', seconds: 30, scope: 'county' })).round
  return { url, get, post, control, start, setTime: ms => { clock = ms } }
}

test('fresh server reports demo, rejects old round writes, never exposes private files', async t => {
  const { url, get, post, start } = await setup(t)
  const initial = await get('/health')
  assert.equal(initial.demo, true)
  const round = await start()
  assert.notEqual(initial.round, round)
  assert.equal((await get('/api/state')).teams.length, 0)
  const stale = await post('input', { round: initial.round, id: 'a', text: '加吴江' })
  assert.equal(stale.status, 409)
  assert.equal((await post('input', { round, id: 'a', text: '加吴江' })).ok, true)
  for (const path of ['/.runtime/bridge.key', '/server.mjs', '/.git/config', '/package.json', '/.env', '/docs/../.runtime/scores.json']) {
    assert.equal((await fetch(url + path)).status, 404)
  }
  assert.equal((await get('/api/host')).bridge, false)
  assert.equal((await post('events', { round })).status, 401)
})

test('input checks content type, origin, JSON structure and bounded body', async t => {
  const { post, start } = await setup(t)
  const body = { round: await start(), id: 'x', text: '加宜兴' }
  assert.equal((await post('input', body, { Origin: 'https://example.org' })).status, 403)
  assert.equal((await post('input', body, { 'X-Rush': '0' })).status, 403)
  assert.equal((await post('input', body, { 'Content-Type': 'text/plain' })).status, 415)
  for (const bad of ['{', 'null', '[]', '42']) assert.equal((await post('input', bad)).status, 400)
  assert.equal((await post('input', { ...body, extra: 'a'.repeat(5000) })).status, 413)
  assert.equal((await post('input', body)).ok, true)
})

test('bridge scoped to local machine, credentials, round, deduplication and closing time', async t => {
  const token = secret()
  const { post, get, start, setTime } = await setup(t, { token })
  const auth = { Authorization: 'Bearer ' + token }
  const actor = secret()
  const data = { kind: 'chat', id: secret(), actor, text: '加沭阳县', round: (await get('/health')).round }
  assert.equal((await post('events', data, auth)).error, 'wrong_mode')
  data.round = await start()
  assert.equal((await post('events', data, { Authorization: 'Bearer ' + secret() })).status, 401)
  assert.equal((await post('events', data, auth)).ok, true)
  assert.equal((await post('events', data, auth)).error, 'duplicate')
  setTime(29999)
  assert.equal((await post('events', { ...data, id: secret(), kind: 'gift', item: 'kite' }, auth)).ok, true)
  setTime(30000)
  assert.equal((await post('events', { ...data, id: secret(), kind: 'like' }, auth)).error, 'closed')
  const state = await get('/api/state')
  assert.equal(state.teams[0].meters, 800)
  const summary = JSON.stringify([state, await get('/api/host')])
  for (const privateValue of [actor, data.id, token, data.text]) assert.ok(!summary.includes(privateValue))
})

test('phone admission, identity separation, cooldown and no privilege escalation', async t => {
  const { post, start, get } = await setup(t, { lan: true, addresses: ['192.168.0.10'] })
  const round = await start()
  const host = await get('/api/host')
  const header = { 'X-Room': new URL(host.phones[0]).hash.slice(1) }
  const data = { round, viewer: secret().slice(0, 32), text: '加盱眙', id: '1', kind: 'gift', item: 'dragon', source: 'host' }
  assert.equal((await post('play', data)).status, 403)
  assert.equal((await post('play', { ...data, id: null }, header)).status, 400)
  assert.equal((await post('play', data, header)).entry.meters, 100)
  assert.equal((await post('play', { ...data, id: '2', text: '金龙' }, header)).error, 'cooldown')
  assert.equal((await post('play', { ...data, viewer: secret().slice(0, 32) }, header)).ok, true)
  assert.equal((await post('me', data, header)).player.team, '320830')
  const summary = await get('/api/state')
  assert.equal(summary.teams[0].people, 2)
  assert.equal(summary.teams[0].meters, 200)
  assert.ok(!JSON.stringify(summary).includes(data.viewer))
  assert.ok(!JSON.stringify(summary).includes(header['X-Room']))
})

test('LAN host gets the viewer page only and does not get admin capabilities', async t => {
  const { url, get } = await setup(t, { lan: true, addresses: ['192.168.0.10'] })
  const { host } = new URL((await get('/api/host')).phones[0])
  const asViewer = (path, method = 'GET', authority = host) => new Promise((resolve, reject) => {
    request(url + path, { method, headers: { Host: authority, Origin: 'http://' + authority, 'X-Rush': '1' } }, res => {
      res.resume()
      resolve(res.statusCode)
    }).on('error', reject).end()
  })
  assert.equal(await asViewer('/'), 302)
  assert.equal(await asViewer('/api/host'), 403)
  assert.equal(await asViewer('/api/dyhub'), 403)
  assert.equal(await asViewer('/api/dyhub', 'POST'), 403)
  assert.equal(await asViewer('/api/state'), 200)
  assert.equal(await asViewer('/api/control', 'POST'), 403)
  assert.equal(await asViewer('/api/input', 'POST'), 403)
  assert.equal(await asViewer('/api/events', 'POST'), 403)
  assert.equal(await asViewer('/health', 'GET', 'example.org'), 403)
})

test('event streams publish an immediate snapshot and recover the current state on reconnect', async t => {
  const { url, start, post } = await setup(t)
  async function read() {
    const r = await fetch(url + '/api/stream', { signal: AbortSignal.timeout(3000) })
    const reader = r.body.getReader()
    const decoder = new TextDecoder()
    let frame = ''
    while (!frame.includes('\n\n')) frame += decoder.decode((await reader.read()).value, { stream: true })
    await reader.cancel()
    return JSON.parse(frame.split('data: ')[1].split('\n')[0])
  }
  assert.equal((await read()).demo, true)
  const round = await start()
  await post('input', { round, id: '1', text: '加常熟' })
  const [left, right] = await Promise.all([read(), read()])
  assert.deepEqual(left, right)
  assert.equal(left.teams[0].id, '320581')
})

test('local records survive restart with no event identifiers and no credentials in results', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'rush-test-'))
  const key = bridgeKey(dir, true)
  assert.equal(bridgeKey(dir, true), key)
  const a = await setup(t, { dir })
  const round = await a.start()
  const id = secret()
  await a.post('input', { round, text: '加姜堰', id })
  await a.control({ action: 'finish' })
  const saved = readFileSync(join(dir, 'scores.json'), 'utf8')
  assert.ok(!saved.includes(id) && !saved.includes(key))
  const b = await setup(t, { dir })
  await b.start()
  assert.equal((await b.get('/api/state')).history.last, '321204')
})
