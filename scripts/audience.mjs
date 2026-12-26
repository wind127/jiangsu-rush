// 95 independent HTTP clients on a single machine. No platform traffic.
// Default: loopback only. --lan uses this computer's private IPv4 interface.
import { request } from 'node:http'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { counties } from '../docs/lib/places.js'
import { startServer } from '../server.mjs'

const physical = process.argv.includes('--lan')
const app = await startServer({ port: 0, lan: true, addresses: physical ? undefined : ['192.168.0.10'] })
const streams = []
const id = () => randomBytes(16).toString('hex')
const actors = counties.map(() => id())
const echo = []
const timeout = 7000
let closing = false, streamErrors = 0

async function control(data) {
  const { round } = await fetch(app.url + '/health').then(r => r.json())
  const r = await fetch(app.url + '/api/control', {
    method: 'POST', headers: { 'X-Rush': '1', Origin: app.url, 'Content-Type': 'application/json' },
    body: JSON.stringify({ round, ...data }),
  })
  const answer = await r.json()
  assert.ok(answer.ok, answer.error)
  return answer.round
}

function watch(origin) {
  const s = { count: -1, frames: 0 }
  const problem = () => { if (!closing) streamErrors++ }
  s.req = request(origin + '/api/stream', { agent: false }, res => {
    if (res.statusCode !== 200) { problem(); res.resume(); return }
    let pending = ''
    res.setEncoding('utf8')
    res.on('error', problem)
    res.on('data', chunk => {
      pending += chunk
      let eol
      while ((eol = pending.indexOf('\n\n')) !== -1) {
        const line = pending.slice(0, eol).split('\n').find(row => row.startsWith('data: '))
        pending = pending.slice(eol + 2)
        if (!line) continue
        const state = JSON.parse(line.slice(6))
        if (state.count < s.count) problem()
        s.count = state.count
        s.teams = state.teams.length
        s.winner = state.teams[0]?.id
        s.status = state.status
        if (state.status === 'finished') s.final = JSON.stringify(state.teams)
        s.frames++
      }
    })
  })
  s.req.on('error', problem)
  streams.push(s)
  s.req.end()
}

async function waitForAll(condition) {
  const start = performance.now()
  while (!streams.every(condition)) {
    if (streamErrors || performance.now() - start > timeout) throw new Error('Audience did not converge')
    await delay(10)
  }
}

try {
  const { phones } = await fetch(app.url + '/api/host').then(r => r.json())
  if (!phones.length) throw new Error('No active private IPv4 interface. Omit --lan for loopback.')
  const invite = new URL(phones[0])
  const origin = physical ? invite.origin : app.url
  const round = await control({ action: 'start', scope: 'county', seconds: 60 })
  async function cheer(n, text) {
    const r = await fetch(origin + '/api/play', {
      method: 'POST', signal: AbortSignal.timeout(timeout), redirect: 'error',
      headers: { 'X-Rush': '1', Origin: origin, 'X-Room': invite.hash.slice(1), 'Content-Type': 'application/json' },
      body: JSON.stringify({ viewer: actors[n], round, id: id(), text }),
    })
    const answer = await r.json()
    assert.ok(answer.ok, answer.error)
  }
  for (const _ of counties) watch(origin)
  await waitForAll(s => s.count === 0)
  // Share a single IP and respect the rate limit. Measure each batch through
  // the last reader, including delivery and JSON parsing.
  for (let i = 0; i < counties.length; i += 19) {
    if (i) await delay(1100)
    const start = performance.now()
    const batch = counties.slice(i, i + 19)
    await Promise.all(batch.map((p, j) => cheer(i + j, '加' + p.label)))
    await waitForAll(s => s.count === i + batch.length && s.teams === i + batch.length)
    echo.push(Math.ceil(performance.now() - start))
  }
  const start = performance.now()
  await cheer(0, '加油')
  await waitForAll(s => s.count === 96 && s.winner === counties[0].id)
  echo.push(Math.ceil(performance.now() - start))
  await control({ action: 'finish' })
  await waitForAll(s => s.status === 'finished' && s.winner === counties[0].id)
  const state = await fetch(app.url + '/api/state').then(r => r.json())
  assert.equal(state.count, 96)
  assert.equal(state.players, 95)
  assert.equal(state.teams.length, 95)
  const final = JSON.stringify(state.teams)
  assert.ok(streams.every(s => s.final === final && s.count === state.count), 'Standings differ across listeners')
  assert.equal(streamErrors, 0)
  assert.ok(Math.max(...echo) <= 2500, 'Slowest observer missed the 2.5 s target')
  console.log(JSON.stringify({
    mode: physical ? 'same-machine-private-ipv4' : 'loopback', participants: state.players,
    teams: state.teams.length, accepted: state.count, streams: streams.length,
    allReadersMs: echo, minFrames: Math.min(...streams.map(s => s.frames)), streamErrors,
    resultsAgree: true, matchedRankRows: state.teams.length * streams.length,
  }, null, 2))
} catch (error) {
  // The underlying HTTP error can include a private interface address.
  console.error('Audience check failed:', error.name, 'streams:', streams.length, 'errors:', streamErrors)
  process.exitCode = 1
} finally {
  closing = true
  for (const s of streams) s.req.destroy()
  await app.close()
}
