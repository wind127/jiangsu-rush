import { randomBytes } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { cpus } from 'node:os'
import { cities, counties, places } from '../docs/lib/places.js'
import { parseAction } from '../docs/lib/rules.js'
import { Race } from '../docs/lib/race.js'
import { Session } from '../docs/lib/session.js'
import { badges, course, face, layoutLabels } from '../docs/lib/layout.js'
import { startServer } from '../server.mjs'
import { crowd } from './crowd.mjs'

const rows = []
const metrics = {}
function check(name, value, goal, pass) {
  rows.push({ name, value, goal, pass: !!pass })
}
function random(seed) {
  let x = seed
  return () => {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0
    return x / 4294967296
  }
}
function percentile(values, p) {
  return Number([...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1].toFixed(2))
}
function hitCount(value, total) { return value + '/' + total }

function language() {
  const positives = []
  for (const p of counties) {
    const city = places.get(p.city)
    for (const raw of ['加' + p.label, ' 加 ' + city.name + ' ' + p.name + ' ！', '＋江苏省' + city.name + p.name,
      '+' + city.label + (p.name.length > 2 ? p.name.slice(0, -1) : p.name)]) {
      positives.push([raw, 'county', p.id], [raw, 'city', city.id])
    }
  }
  for (const c of cities) for (const k of [c.name, c.label]) positives.push(['加' + k, 'city', c.id])
  const bad = ['加鼓楼', '＋鼓楼区', '加江苏', '加上海', '加江苏省', '加重庆', '加', '加丰', '加沛', '', '现在哪队赢']
  for (const item of counties) bad.push(item.name, '想加' + item.name, '加' + item.name + '呀',
    '加' + item.name + '加玄武', '++' + item.name, '加' + item.name + '123')
  const parse = (text, scope) => parseAction({ kind: 'chat', text }, scope)
  const ok = positives.filter(([raw, scope, id]) => parse(raw, scope).place?.id === id).length
  const wrong = bad.filter(raw => !parse(raw, 'county').error).length
  check('地名命中', hitCount(ok, positives.length), '100%', ok === positives.length)
  check('非指令或歧义误入队', hitCount(wrong, bad.length), '0', wrong === 0)
}

// Independent oracle: fixed 100 ms steps for every team, rather than the
// production engine's lazy piecewise integration. Fixed actions use host rules.
function simulation() {
  const rng = random(320583)
  const word = ['加油', '锦鲤', '冰封', '纸鸢', '祥云', '金龙']
  const jump = [100, 300, 60, 520, 200, 1200]
  let comparisons = 0, mismatches = 0, actions = 0, retries = 0, doubled = 0, deadlines = 0
  for (let seed = 0; seed < 100; seed++) {
    const r = new Race({ id: 'run' + seed, seconds: 60 })
    const people = counties.slice(0, 2 + Math.floor(94 * rng())).map((p, i) => {
      r.apply({ id: 'p' + i, kind: 'chat', text: '加' + p.label }, String(i), 'host')
      return { id: p.id, mm: 100000, ice: 0, cloud: 0 }
    })
    let iceReady = 0
    for (let tick = 1; tick <= 600; tick++) {
      for (const p of people) {
        if (tick > p.ice) p.mm += 600 + (tick <= p.cloud ? 6000 : 0)
      }
      r.advanceTo(tick * 100)
      const i = Math.floor(rng() * people.length)
      const k = Math.floor(rng() * word.length)
      const evt = { kind: 'chat', id: String(tick), text: word[k] }
      const result = r.apply(evt, String(i), 'host')
      actions++
      const allowed = tick < 600 && (k !== 2 || tick >= iceReady)
      if (tick === 600 && !result.ok) deadlines++
      if (result.ok !== allowed) mismatches++
      if (allowed) {
        const p = people[i]
        p.mm += jump[k] * 1000
        if (k === 4) p.cloud = tick + 80
        if (k === 2) {
          iceReady = tick + 120
          for (const other of people) if (other !== p) other.ice = tick + 30
        }
        if (tick % 4 === 0) {
          retries++
          if (r.apply(evt, String(i), 'host').error !== 'duplicate') doubled++
        }
      }
      if (tick % 20 === 0) {
        const reference = people.map(p => [p.id, Math.floor(p.mm / 1000)]).sort((a, b) => b[1] - a[1])
        const actual = r.snapshot().teams
        for (const [i, [id, m]] of reference.entries()) {
          comparisons++
          if (actual[i]?.id !== id || actual[i]?.meters !== m) mismatches++
        }
      }
    }
  }
  metrics.simulatedActions = actions
  check('计分、排名和接受结果与独立模型不符', hitCount(mismatches, actions + comparisons), '0', !mismatches)
  check('重复事件未被拦截', hitCount(doubled, retries), '0', !doubled)
  check('截止时刻拒绝计分', hitCount(deadlines, 100), '100%', deadlines === 100)
}

function overlaps(a, b) {
  return Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
    Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y)
}

function readability() {
  let frames = 0, clipped = 0, overlapsFound = 0, hidden = 0, missingBoost = 0, badOrder = 0, nameCount = 0
  let outside = 0, faceClashes = 0, faceBlocked = 0
  const seen = new Set()
  function assess(state, recent) {
    frames++
    const items = course(state), labels = layoutLabels(items)
    if (items.some(p => p.t < 0 || p.t > 1)) outside++
    if (items.some((p, i) => i && items[i - 1].t < p.t)) badOrder++
    if (labels.filter(b => b.item.rank < 3).length !== Math.min(state.teams.length, 3)) hidden++
    if (recent && !items.some(p => p.team.id === recent)) missingBoost++
    for (const [i, b] of labels.entries()) {
      nameCount++
      if (b.x < 0 || b.y < 169 || b.x + b.w > 540 || b.y + b.h > 842) clipped++
      if (labels.slice(i + 1).some(a => overlaps(a, b))) overlapsFound++
    }
    return items
  }
  for (let seed = 0; seed < 5; seed++) {
    const sim = new Session({ seed: 32 + seed })
    for (let now = 0; now < 180000; now += 250) {
      sim.tick(now)
      assess(sim.snapshot())
    }
  }
  const rng = random(3210)
  const r = new Race({ id: 'crowd', seconds: 600 })
  for (const p of counties) {
    r.apply({ id: p.id, kind: 'chat', text: '加' + p.label }, p.id, 'host')
    assess(r.snapshot(), p.id)
  }
  for (let t = 0; t < 250000; t += 5500) {
    r.advanceTo(t)
    for (const item of assess(r.snapshot())) seen.add(item.team.id)
  }
  for (let k = 0; k < 1000; k++) {
    const id = counties[Math.floor(rng() * 95)].id
    r.advanceTo(250000 + k * 300)
    r.apply({ id: String(k), kind: 'chat', text: '加油' }, id, 'host')
    assess(r.snapshot(), id)
  }
  metrics.layoutFrames = frames
  metrics.labels = nameCount
  check('前三缺失或名次倒置的布局', hitCount(hidden + badOrder, frames), '0', hidden + badOrder === 0)
  check('跑出赛道的布局', hitCount(outside, frames), '0', outside === 0)
  check('旗帜越界', hitCount(clipped, nameCount), '0', clipped === 0)
  check('互相遮挡的旗帜', hitCount(overlapsFound, nameCount), '0', overlapsFound === 0)
  check('静态满员轮播覆盖', hitCount(seen.size, 95), '100%', seen.size === 95)
  check('刚助力的队伍未入镜', hitCount(missingBoost, 1095), '0', missingBoost === 0)
  let animated = 0, badgeClashes = 0, hudClashes = 0
  for (let seed = 0; seed < 5; seed++) {
    const sim = new Session({ seed: 32 + seed })
    const positions = new Map()
    for (let now = 0; now < 180000; now += 50) {
      sim.tick(now)
      const items = course(sim.snapshot(), positions, 50)
      const faces = items.map(face)
      const labels = layoutLabels(items)
      if (labels.some(a => Object.values(badges).some(b => overlaps(a, b)))) hudClashes++
      if (faces.some((a, i) => faces.slice(i + 1).some(b => overlaps(a, b)))) faceClashes++
      if (labels.some(a => faces.some(b => overlaps(a,b)))) faceBlocked++
      if (labels.some((a, i) => labels.slice(i + 1).some(b => overlaps(a,b)))) badgeClashes++
      animated++
    }
  }
  metrics.motionFrames = animated
  check('运动采样中角色面部框相交', hitCount(faceClashes, animated), '0', faceClashes === 0)
  check('运动采样中旗帜盖住面部框', hitCount(faceBlocked, animated), '0', faceBlocked === 0)
  check('运动采样中旗帜相交', hitCount(badgeClashes, animated), '0', badgeClashes === 0)
  check('连胜、冲刺提示区域遮挡旗帜', hitCount(hudClashes, animated), '0', hudClashes === 0)
}

function speed() {
  const trials = []
  for (let k = 0; k < 6; k++) {
    const r = new Race({ id: 'load', seconds: 600 })
    const start = performance.now()
    for (let i = 0; i < 20000; i++) {
      const j = i % 95
      r.advanceTo(i * 12)
      const res = r.apply({ id: String(i), kind: 'chat', text: '加' + counties[j].label }, String(j))
      if (!res.ok) throw new Error(res.error)
      if (i % 16 === 0) JSON.stringify(r.snapshot())
    }
    if (k) trials.push(Math.floor(20000 * 1000 / (performance.now() - start)))
  }
  metrics.eventsPerSecond = trials
  const throughput = percentile(trials, .5)
  check('95 队计分含快照，中位事件/秒', throughput, '≥ 2000', throughput >= 2000)
}

function bursts() {
  const sample = crowd()
  metrics.crowd = sample
  const { errors: e, frames, freshFrames } = sample
  const zero = (name, value, total = frames) => check(name, hitCount(value, total), '0', value === 0)
  zero('满员反超时跑出赛道', e.outsideTrack)
  zero('满员反超时角色面部或旗帜越界', e.outsideStage)
  zero('满员反超时角色面部框相交', e.faceOverlap)
  zero('满员反超时旗帜盖住面部框', e.flagOnFace)
  zero('满员反超时旗帜相交', e.flagOverlap)
  zero('满员反超时缺少在场队旗或前三名', e.missing)
  zero('满员反超时最近一次有效助力未入镜', e.latest, freshFrames)
}

async function transport() {
  const token = randomBytes(24).toString('hex')
  const app = await startServer({ token, port: 0 })
  const { url } = app
  const send = async (path, data) => {
    const response = await fetch(url + '/api/' + path, {
      method: 'POST', body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json', 'X-Rush': '1', Origin: url, Authorization: 'Bearer ' + token },
    })
    return response.json()
  }
  try {
    const { round } = await fetch(url + '/health').then(r => r.json())
    const start = await send('control', { round, action: 'start', seconds: 60, scope: 'county' })
    const timings = []
    let successes = 0
    for (let batch = 0; batch < 50; batch++) {
      await Promise.all(Array.from({ length: 8 }, async (_, j) => {
        const n = batch * 8 + j
        const then = performance.now()
        const result = await send('events', { round: start.round, actor: String(n), kind: 'chat',
          text: '加' + counties[n % 95].label, id: String(n) })
        if (result.ok) successes++
        timings.push(performance.now() - then)
      }))
    }
    const state = await fetch(url + '/api/state').then(r => r.json())
    const p95 = percentile(timings, 0.95)
    metrics.localHttpMs = { p50: percentile(timings, 0.5), p95, p99: percentile(timings, 0.99) }
    check('本机 HTTP 8 并发，成功并入账', hitCount(successes, 400), '400 且 95 队', successes === 400 && state.count === 400 && state.teams.length === 95)
    check('本机 HTTP 往返 p95 毫秒', p95, '≤ 250', p95 <= 250)
  } finally { await app.close() }
}

language()
simulation()
readability()
bursts()
speed()
await transport()
const report = {
  version: 1, environment: { platform: process.platform, arch: process.arch, node: process.version, cpus: cpus().length },
  rows, metrics, pass: rows.every(r => r.pass),
}
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2))
else {
  console.table(rows)
  console.log(report.pass ? '全部达标' : '存在未达标项目')
}
if (!report.pass) process.exitCode = 1
