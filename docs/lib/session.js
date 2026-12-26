import { Race } from './race.js'
import { Demo } from './demo.js'
import { places } from './places.js'
import { DURATIONS, reject } from './rules.js'

const blank = () => ({ rounds: 0, last: '', streak: 0, best: null, recent: [] })
const positive = n => Number.isSafeInteger(n) && n > 0

export function readHistory(value) {
  const books = { county: blank(), city: blank() }
  for (const scope of Object.keys(books)) {
    const book = value?.[scope]
    const validId = id => places.has(id) && (places.get(id).city === id) === (scope === 'city')
    const validRound = entry => validId(entry?.id) && positive(entry.meters)
      && positive(entry.teams) && positive(entry.hits)
    if (!validId(book?.last) || !positive(book.rounds) || !positive(book.streak)
        || !validRound(book.best) || !Array.isArray(book.recent) || !book.recent.every(validRound)) continue
    const clean = ({ id, meters, teams, hits }) => ({ id, meters, teams, hits })
    books[scope] = {
      rounds: book.rounds, last: book.last, streak: book.streak, best: clean(book.best),
      recent: book.recent.slice(0, 5).map(clean),
    }
  }
  return books
}

export class Session {
  constructor({ now = 0, prefix = 'game', history, save = () => {}, seed = 32 } = {}) {
    this.serial = 0
    this.prefix = prefix
    this.seed = seed
    this.wall = now
    this.save = save
    this.history = readHistory(history)
    this.start({ scope: 'county', seconds: 180, demo: true })
  }

  start({ scope, seconds, demo = false, repeat = false }) {
    this.race = new Race({ id: this.prefix + '-' + (++this.serial), scope, seconds, demo })
    this.demo = demo ? new Demo(this.race, this.seed + this.serial - 1) : null
    this.repeat = demo || repeat
    this.finishedAt = null
  }

  settle() {
    if (this.finishedAt !== null) return
    this.race.status = 'finished'
    this.finishedAt = this.wall
    if (this.demo || !this.race.teams.size) return
    const state = this.race.snapshot()
    const winner = state.teams[0]
    const prev = this.history[state.scope]
    const row = { id: winner.id, meters: winner.meters, teams: state.teams.length, hits: state.count }
    this.history[state.scope] = {
      rounds: prev.rounds + 1, last: winner.id, streak: prev.last === winner.id ? prev.streak + 1 : 1,
      best: !prev.best || row.meters > prev.best.meters ? row : prev.best,
      recent: [row, ...prev.recent.slice(0, 4)],
    }
    this.save(this.history)
  }

  tick(now) {
    if (!Number.isFinite(now)) throw new TypeError('Invalid clock')
    const wall = Math.max(this.wall, Math.floor(now))
    const elapsed = wall - this.wall
    this.wall = wall
    const race = this.race
    if (race.status === 'running') {
      const target = Math.min(race.duration, race.time + elapsed)
      this.demo?.through(target)
      race.advanceTo(target)
      if (race.status === 'finished') this.settle()
    }
    if (this.finishedAt !== null && this.repeat && wall - this.finishedAt >= 10000) {
      this.start({ scope: race.scope, seconds: race.duration / 1000, demo: race.demo, repeat: true })
    }
  }

  command(command) {
    const { action, scope, seconds, repeat } = command ?? {}
    const race = this.race
    if (action === 'start' || action === 'demo') {
      if (!this.demo && race.status !== 'finished') return reject('busy', '请先结算当前比赛')
      if (action === 'demo') this.start({ scope: 'county', seconds: 180, demo: true })
      else if (['county', 'city'].includes(scope) && DURATIONS.includes(seconds)) {
        this.start({ scope, seconds, repeat: repeat === true })
      } else return reject('settings', '请检查比赛范围和时长')
    } else if (action === 'pause' && race.status === 'running') race.status = 'paused'
    else if (action === 'resume' && race.status === 'paused') race.status = 'running'
    else if (action === 'finish' && race.status !== 'finished') this.settle()
    else if (action === 'stopRepeat' && this.repeat && !this.demo) this.repeat = false
    else return reject('transition', '当前状态无法执行此操作')
    return { ok: true, round: this.race.id }
  }

  snapshot() {
    const race = this.race.snapshot()
    return {
      ...race, repeat: this.repeat,
      nextIn: this.repeat && this.finishedAt !== null ? 10000 - (this.wall - this.finishedAt) : null,
      history: this.demo ? blank() : this.history[race.scope],
    }
  }
}
