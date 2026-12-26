import test from 'node:test'
import assert from 'node:assert/strict'
import { cities, counties, places, resolvePlace, matchingPlaces } from '../docs/lib/places.js'
import { Race } from '../docs/lib/race.js'
import { Session, readHistory } from '../docs/lib/session.js'
import { parseAction } from '../docs/lib/rules.js'

const join = (text, id = '1') => ({ id, kind: 'chat', text })
const live = (options = {}) => new Race({ id: 'test', ...options })
const meters = (race, code) => race.snapshot().teams.find(team => team.id === code).meters

test('official totals and unique six-digit IDs, including all types of division', () => {
  assert.equal(places.size, 108)
  assert.equal(cities.length, 13)
  assert.equal(counties.length, 95)
  assert.deepEqual(['区', '市', '县'].map(end => counties.filter(x => x.name.endsWith(end)).length), [55, 21, 19])
  for (const item of counties) {
    assert.match(item.id, /^32\d{4}$/)
    const city = places.get(item.city)
    assert.equal(item.id.slice(0, 4), city.id.slice(0, 4))
    assert.ok(city.members.includes(item))
  }
})

test('every full address, unique short name, district label, city and city alias resolves', () => {
  for (const item of counties) {
    const city = places.get(item.city)
    for (const key of [city.name + item.name, '江苏省' + city.name + item.name, item.label]) {
      assert.equal(resolvePlace(key).place.id, item.id)
      assert.equal(resolvePlace(key, 'city').place.id, city.id)
    }
    if (item.name !== '鼓楼区' && item.name.length > 2) {
      assert.equal(resolvePlace(item.name.slice(0, -1)).place.id, item.id)
    }
  }
  for (const city of cities) {
    assert.equal(resolvePlace(city.label, 'city').place.id, city.id)
    assert.equal(resolvePlace(city.name, 'city').place.id, city.id)
    assert.equal(resolvePlace(city.name).error, 'need_county')
  }
})

test('ambiguous names are rejected instead of crediting the first city', () => {
  for (const key of ['鼓楼', '鼓楼区']) {
    for (const scope of ['county', 'city']) assert.equal(resolvePlace(key, scope).error, 'ambiguous')
  }
  assert.equal(resolvePlace('南京鼓楼').place.id, '320106')
  assert.equal(resolvePlace('徐州市鼓楼区').place.id, '320302')
  assert.equal(resolvePlace('淮安').place.id, '320803')
  assert.equal(resolvePlace('淮安', 'city').place.id, '320800')
  assert.deepEqual(matchingPlaces('鼓楼', 'county').map(p => p.id), ['320106', '320302'])
  assert.equal(matchingPlaces('加苏州', 'county').length, 9)
})

test('normalize full-width and whitespace but reject guesses or unrelated chat', () => {
  assert.equal(parseAction(join(' ＋ 江苏 省 苏州 市 昆山 市！！'), 'county').place.id, '320583')
  assert.equal(parseAction(join('加\u200b沭阳。'), 'county').place.id, '321322')
  for (const bad of [undefined, '', {}, 1, '加', '加南京玄武区加昆山', '加丰', '加上海', '加油苏州',
    '真想加昆山', '加昆山<script>', '加入吴江', '加' + '昆山'.repeat(60), '加constructor']) {
    assert.equal(parseAction(join(bad), 'county').ok, false)
  }
  assert.equal(parseAction({ kind: 'gift', item: 'constructor' }).error, 'bad_item')
})

test('integrates speed changes exactly once regardless of snapshot frequency', () => {
  const run = step => {
    const r = live()
    r.apply(join('加昆山'), 'a', 'host')
    r.apply(join('加江宁', '2'), 'b', 'host')
    r.apply(join('祥云', '3'), 'a', 'host')
    for (let t = 0; t < 2000; t += step) {
      r.advanceTo(t)
      r.snapshot()
    }
    r.advanceTo(2000)
    assert.equal(meters(r, '320583'), 432)
    r.apply(join('冰封', '4'), 'b', 'host')
    r.advanceTo(4500)
    assert.equal(meters(r, '320583'), 432)
    r.apply(join('加油', '5'), 'a', 'host')
    assert.equal(r.apply(join('冰封', '6'), 'a', 'host').error, 'thaw')
    r.advanceTo(9000)
    assert.equal(meters(r, '320583'), 400 + 6 * 6 + 5 * 60)
    assert.equal(meters(r, '320115'), 160 + 9 * 6)
    return r.snapshot()
  }
  assert.deepEqual(run(13), run(5000))
})

test('input validation is atomic, cooldown and duplicate events cannot inflate scores', () => {
  const r = live()
  assert.equal(r.apply(join('加油'), 'u').error, 'join_first')
  assert.equal(r.apply(join('加鼓楼'), 'u').error, 'ambiguous')
  assert.equal(r.apply(join('加昆山'), 'u').ok, true)
  assert.equal(r.apply(join('加昆山'), 'u').error, 'duplicate')
  assert.equal(r.apply(join('加油', '2'), 'u').error, 'cooldown')
  r.advanceTo(800)
  const before = r.snapshot()
  assert.equal(r.apply(join('金龙', '2'), 'u').error, 'charge')
  assert.deepEqual(r.snapshot(), before)
  assert.equal(r.apply(join('加油', '2'), 'u').player.charge, 2)
  r.advanceTo(1600)
  assert.equal(r.apply(join('锦鲤', '3'), 'u').player.charge, 0)
  assert.equal(r.snapshot().teams[0].people, 1)
  assert.equal(r.count, 3)
  assert.equal(r.apply(join('加昆山', ''), 'u').error, 'bad_id')
})

test('a switched team gets future events only, and each contributor is counted once per team', () => {
  const r = live()
  for (const [i, text] of ['加江宁', '加昆山', '加江宁'].entries()) {
    r.advanceTo(i * 1000)
    r.apply(join(text, String(i)), 'u')
  }
  r.advanceTo(3000)
  r.apply({ kind: 'like', id: 'like' }, 'u')
  r.advanceTo(4000)
  r.apply({ kind: 'follow', id: 'f' }, 'u')
  r.advanceTo(5000)
  assert.equal(r.apply({ kind: 'follow', id: 'g' }, 'u').error, 'already_followed')
  assert.equal(meters(r, '320115'), 460)
  assert.equal(meters(r, '320583'), 124)
  assert.equal(r.snapshot().players, 1)
  assert.deepEqual(r.snapshot().teams.map(team => team.people), [1, 1])
})

test('no implicit monetary multiplier, charges capped, bridge cannot post into demo', () => {
  const r = live()
  r.apply(join('加高邮'), 'u')
  for (let i = 1; i <= 10; i++) {
    r.advanceTo(i * 1000)
    r.apply(join('加油', 'h' + i), 'u')
  }
  assert.equal(r.player('u').charge, 6)
  r.advanceTo(11000)
  const gift = r.apply({ kind: 'gift', id: 'g', item: 'dragon', num: 800 }, 'u')
  assert.equal(gift.entry.meters, 1200)
  assert.equal(gift.player.charge, 6)
  assert.equal(r.apply(join('加常熟'), 'u', 'demo').error, 'wrong_mode')
  assert.equal(new Session().race.apply(join('加常熟'), 'u').error, 'wrong_mode')
})

test('a whole-meter tie preserves entry order and the deadline is exclusive', () => {
  const r = live({ seconds: 30 })
  r.apply(join('加江都'), 'p')
  r.apply(join('加江宁', 'b'), 'q')
  assert.deepEqual(r.snapshot().teams.map(t => t.id), ['321012', '320115'])
  r.advanceTo(29999)
  assert.equal(r.apply(join('加油', 'c'), 'q').ok, true)
  r.advanceTo(30000)
  assert.equal(r.apply(join('加油', 'd'), 'p').error, 'closed')
  assert.equal(r.snapshot().teams[0].id, '320115')
  r.advanceTo(200000)
  assert.equal(r.snapshot().teams[0].meters, 380)
})

test('paused time is excluded, stale commands rejected, settlement saved exactly once', () => {
  const saves = []
  const s = new Session({ save: value => saves.push(structuredClone(value)) })
  s.command({ action: 'start', seconds: 30, scope: 'county' })
  s.race.apply(join('加姑苏'), 'u')
  s.tick(1600)
  assert.ok(s.command({ action: 'pause' }).ok)
  s.tick(70000)
  assert.equal(s.race.time, 1600)
  assert.equal(s.race.apply(join('加油', '2'), 'u').error, 'closed')
  assert.equal(s.command({ action: 'demo' }).error, 'busy')
  assert.equal(s.command({ action: 'pause' }).error, 'transition')
  s.command({ action: 'resume' })
  s.tick(69999)
  s.tick(98400)
  s.tick(120000)
  assert.equal(s.race.status, 'finished')
  assert.equal(saves.length, 1)
  assert.equal(saves[0].county.best.meters, 280)
  assert.equal(s.command({ action: 'finish' }).ok, false)
  assert.equal(saves.length, 1)
})

test('streak persists across non-empty official rounds, city and demo histories are isolated', () => {
  const s = new Session()
  const start = { action: 'start', scope: 'county', seconds: 30 }
  for (const team of ['昆山', '', '昆山', '苏州', '江宁']) {
    s.command({ ...start, scope: team === '苏州' ? 'city' : 'county' })
    if (team) s.race.apply(join('加' + team), 'u')
    s.command({ action: 'finish' })
    if (team === '苏州') assert.equal(s.history.county.streak, 2)
  }
  assert.equal(s.history.county.rounds, 3)
  assert.equal(s.history.county.streak, 1)
  assert.equal(s.history.city.rounds, 1)
  assert.equal(s.history.county.best.id, '320583')
  s.command({ action: 'demo' })
  assert.equal(s.snapshot().history.rounds, 0)
  const restored = new Session({ history: JSON.parse(JSON.stringify(s.history)) })
  assert.deepEqual(restored.history, s.history)
  assert.equal(readHistory({ county: { last: 'not a district' } }).county.last, '')
})

test('auto rounds reset membership and IDs after exactly 10 seconds', () => {
  const s = new Session()
  s.command({ action: 'start', seconds: 30, scope: 'city', repeat: true })
  const id = s.race.id
  s.race.apply(join('加宜兴'), 'u')
  assert.equal(s.race.player('u').team, '320200')
  s.tick(30000)
  s.tick(39999)
  assert.equal(s.snapshot().nextIn, 1)
  s.tick(40000)
  assert.notEqual(s.race.id, id)
  assert.equal(s.race.player('u'), null)
  assert.equal(s.snapshot().teams.length, 0)
  s.command({ action: 'stopRepeat' })
  s.tick(70000)
  s.tick(90000)
  assert.equal(s.race.status, 'finished')
})

test('seeded demo is repeatable and does not depend on rendering', () => {
  const s = new Session()
  const slow = new Session()
  for (let now = 0; now < 180000; now += 155) s.tick(now)
  s.tick(180000)
  slow.tick(180000)
  assert.deepEqual(s.snapshot(), slow.snapshot())
  assert.equal(s.snapshot().teams.length, 11)
  assert.equal(s.history.county.rounds, 0)
  assert.ok(s.snapshot().count > 100)
})
