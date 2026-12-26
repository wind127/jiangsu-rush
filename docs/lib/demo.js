// Deterministic sample events. The simulation uses the same scoring path as players.
const opening = [
  ['昆山', 'dragon', 'dragon', 'kite', 'koi'],
  ['江宁', 'dragon', 'kite', 'kite', 'cloud'],
  ['广陵', 'dragon', 'kite', 'koi'],
  ['宜兴', 'dragon', 'koi'],
  ['海州', 'dragon'],
  ['武进', 'kite', 'koi'],
  ['崇川', 'kite'],
  ['东台', 'koi', 'cheer'],
  ['高邮', 'koi'],
  ['泗洪', 'cheer'],
  ['丹阳'],
]
const moves = ['cheer', 'koi', 'cheer', 'kite', 'cheer', 'koi', 'cheer', 'cloud', 'cheer', 'dragon']

export class Demo {
  constructor(race, seed) {
    this.race = race
    this.random = seed >>> 0
    this.serial = 0
    this.next = 1800
    this.turn = 0
    for (let i = opening.length - 1; i >= 0; i--) {
      const [name, ...items] = opening[i]
      const actor = 'sample:' + i
      this.emit(actor, { kind: 'chat', text: '加' + name })
      for (const item of items) this.emit(actor, { kind: 'gift', item })
    }
  }

  emit(actor, event) {
    this.race.apply({ ...event, id: String(++this.serial) }, actor, 'demo')
  }

  sample() {
    this.random = (Math.imul(1664525, this.random) + 1013904223) >>> 0
    return this.random / 4294967296
  }

  through(time) {
    while (this.next <= time && this.next < this.race.duration) {
      this.race.advanceTo(this.next)
      const i = Math.floor(this.sample() * (this.turn % 3 === 0 ? 3 : opening.length))
      const item = this.turn % 24 === 17 ? 'ice' : moves[Math.floor(this.sample() * moves.length)]
      this.emit('sample:' + i, { kind: 'gift', item })
      this.turn++
      this.next += 1100 + Math.floor(this.sample() * 1100)
    }
  }
}
