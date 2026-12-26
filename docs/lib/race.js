import { places } from './places.js'
import {
  BASE_SPEED, CLOUD_SPEED, CLOUD_TIME, ICE_TIME, ICE_INTERVAL, MAX_CHARGE,
  COOLDOWN, DURATIONS, parseAction, reject,
} from './rules.js'

const MAX_PLAYERS = 12000
const MAX_EVENTS = 60000
const validKey = key => typeof key === 'string' && key.length > 0 && key.length <= 128 && !/[\x00-\x1F]/u.test(key)

// Position is stored in millimeters. Only changes of velocity or boosts commit
// a position, so polling and dropped frames cannot change the outcome.
function position(team, time) {
  const start = Math.max(team.at, team.iceUntil)
  return team.mm + BASE_SPEED * Math.max(0, time - start)
    + CLOUD_SPEED * Math.max(0, Math.min(team.cloudUntil, time) - start)
}

function commit(team, now) {
  team.mm = position(team, now)
  team.at = now
}

function newTeam(id, order, now) {
  return {
    id, order, at: now, mm: 0, iceUntil: 0, cloudUntil: 0,
    people: 0, hits: 0, last: now, effect: 'cheer',
  }
}

export class Race {
  constructor({ id, scope = 'county', seconds = 180, demo = false }) {
    if (!['county', 'city'].includes(scope) || !DURATIONS.includes(seconds)) {
      throw new RangeError('Invalid race settings')
    }
    this.id = id
    this.scope = scope
    this.duration = seconds * 1000
    this.demo = demo
    this.status = 'running'
    this.time = 0
    this.teams = new Map()
    this.players = new Map()
    this.seen = new Set()
    this.feed = []
    this.iceReady = 0
    this.count = 0
  }

  advanceTo(ms) {
    if (this.status !== 'running' || !Number.isFinite(ms)) return
    this.time = Math.min(this.duration, Math.max(this.time, Math.floor(ms)))
    if (this.time === this.duration) this.status = 'finished'
  }

  player(actor) {
    const p = this.players.get(actor)
    return p ? { team: p.team, charge: p.charge, hits: p.hits } : null
  }

  // Only trusted adapters set source and actor. They never come from a phone's JSON body.
  apply(event, actor, source = 'bridge') {
    if (this.status !== 'running') return reject('closed', this.status === 'paused' ? '比赛已暂停' : '本局已经结束')
    if (!validKey(actor) || !validKey(event?.id)) return reject('bad_id', '缺少有效的事件或参与者编号')
    if (!this.demo && source === 'demo') return reject('wrong_mode', '正式局不接收演示数据')
    if (this.demo && source === 'bridge') return reject('wrong_mode', '请先开正式局，再发送直播事件')
    const key = source + ':' + event.id
    if (this.seen.has(key)) return reject('duplicate', '已处理该事件')
    const action = parseAction(event, this.scope)
    if (action.error) return action
    const previous = this.players.get(actor)
    const id = action.place?.id ?? previous?.team
    if (!id) return reject('join_first', this.scope === 'city' ? '先选城市，如「加苏州」' : '先选区县，如「加昆山」')
    if (this.seen.size >= MAX_EVENTS || (!previous && this.players.size >= MAX_PLAYERS)) {
      return reject('capacity', '本局已达到参与上限')
    }
    const now = this.time
    const p = previous ?? { charge: 0, hits: 0, last: -Infinity, followed: false, helped: new Set() }
    const { power } = action
    const manual = source === 'host' || source === 'demo'
    const cost = (manual || event.kind === 'gift') ? 0 : power.cost
    if (power.id === 'follow' && p.followed) return reject('already_followed', '关注每人每局只计一次')
    if (!manual && now - p.last < COOLDOWN) {
      return reject('cooldown', '稍等一下再助力', { wait: COOLDOWN - (now - p.last) })
    }
    if (p.charge < cost) return reject('charge', '还需 ' + (cost - p.charge) + ' 点云气，发「加油」补充')
    if (power.id === 'ice' && this.iceReady > now) {
      return reject('thaw', '冰封冷却中，还需 ' + Math.ceil((this.iceReady - now) / 1000) + ' 秒')
    }

    const team = this.teams.get(id) ?? newTeam(id, this.teams.size, now)
    this.teams.set(id, team)
    this.seen.add(key)
    commit(team, now)
    if (power.id === 'ice') {
      this.iceReady = now + ICE_INTERVAL
      for (const other of this.teams.values()) {
        if (other.id === id) continue
        commit(other, now)
        other.iceUntil = now + ICE_TIME
      }
    }
    if (power.id === 'cloud') team.cloudUntil = now + CLOUD_TIME
    if (power.id === 'follow') p.followed = true
    const gain = power.id === 'cheer' || power.id === 'like' ? 1 : 0
    p.charge = Math.min(MAX_CHARGE, p.charge + gain - cost)
    p.team = id
    p.hits++
    p.last = now
    if (!p.helped.has(id)) {
      team.people++
      p.helped.add(id)
    }
    this.players.set(actor, p)
    team.mm += power.meters * 1000
    team.hits++
    team.last = now
    team.effect = power.id
    const label = places.get(id).label
    const verb = action.place && !previous ? '加入' : power.label
    const entry = { n: ++this.count, at: now, id, effect: power.id, verb, meters: power.meters, source }
    this.feed.unshift(entry)
    if (this.feed.length > 12) this.feed.pop()
    return {
      ok: true, message: label + ' · ' + verb + ' +' + power.meters + ' 米',
      entry, player: this.player(actor),
    }
  }

  snapshot() {
    const t = this.time
    const teams = Array.from(this.teams.values(), team => ({
      id: team.id, meters: Math.floor(position(team, t) / 1000),
      hits: team.hits, people: team.people, last: team.last,
      effect: team.effect, ice: Math.max(0, team.iceUntil - t), cloud: Math.max(0, team.cloudUntil - t),
    }))
    // ECMAScript stable sort preserves team insertion order at a whole-meter tie.
    teams.sort((a, b) => b.meters - a.meters)
    return {
      id: this.id, scope: this.scope, status: this.status, demo: this.demo,
      time: t, duration: this.duration, count: this.count,
      iceWait: Math.max(0, this.iceReady - t), players: this.players.size,
      teams, feed: this.feed.slice(),
    }
  }
}
