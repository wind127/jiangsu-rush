import { places, matchingPlaces } from './places.js'
import { powers } from './rules.js'

export const $ = selector => document.querySelector(selector)
export function el(tag, cls, value) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (value !== undefined) node.textContent = value
  return node
}
export function btn(cls, label, onClick) {
  const button = el('button', cls, label)
  button.type = 'button'
  button.onclick = onClick
  return button
}

export function powerImage(power) {
  const img = el('img')
  img.src = new URL('../assets/' + power.id + '.svg', import.meta.url).href
  img.alt = ''
  return img
}

export function powerButtons(target, onPick, viewer = false) {
  return powers.map(p => {
    const b = btn('', '', () => onPick(p))
    b.dataset.power = p.id
    b.title = p.hint
    b.append(powerImage(p), el('span', '', p.label), el('small', '', viewer ? (p.cost ? p.cost + ' 气' : '+1 气') : p.detail))
    target.append(b)
    return b
  })
}

export function choosePlace(scope, onPick) {
  const search = el('input')
  search.type = 'search'
  search.placeholder = scope === 'city' ? '查找城市' : '查找城市、区县，如苏州、昆山'
  search.setAttribute('aria-label', '搜索家乡')
  const container = el('div', 'picker')
  function filter() {
    const found = matchingPlaces(search.value, scope)
    container.replaceChildren()
    let group
    for (const item of found) {
      const city = places.get(item.city)
      if (group !== city && scope === 'county') container.append(el('h3', '', city.name))
      group = city
      container.append(btn('', item.label, () => onPick(item)))
    }
    if (!found.length) container.append(el('p', 'sub', '没有匹配的队伍，请换个地名。'))
    container.scrollTop = 0
  }
  search.oninput = filter
  filter()
  return [search, container]
}

export function cityStandings(teams) {
  const map = new Map()
  for (const team of teams) {
    const id = places.get(team.id).city
    if (!map.has(id)) map.set(id, { id, meters: 0, hits: 0 })
    const row = map.get(id)
    row.meters += team.meters
    row.hits += team.hits
  }
  return [...map.values()].sort((a, b) => b.meters - a.meters)
}

export function drawRanks(list, teams, onPick, field = teams) {
  while (list.children.length > teams.length) list.lastElementChild.remove()
  const format = n => n.toLocaleString('en-US')
  teams.forEach((team, i) => {
    const place = places.get(team.id)
    let li = list.children[i]
    if (!li) {
      li = el('li', 'rank-row')
      const number = el('span', 'rank-num', i + 1)
      const title = onPick ? btn('rank-name', '', () => onPick(places.get(li.dataset.id))) : el('span', 'rank-name')
      const area = el('span', 'rank-area')
      const strength = el('span', 'rank-bar')
      strength.append(el('b'))
      li.append(number, title, area, strength, el('span', 'rank-meter'))
      list.append(li)
    }
    const [number, name, city, bar, score] = li.children
    const rank = field === teams ? i + 1 : field.indexOf(team) + 1
    if (li.dataset.rank !== String(rank)) {
      li.dataset.rank = rank
      number.textContent = rank
    }
    if (li.dataset.id !== team.id) {
      li.dataset.id = team.id
      name.textContent = place.label
      if (onPick) name.title = '选中' + place.label + '，再发送弹幕'
    }
    city.textContent = place.city === place.id ? format(team.hits) + '次' : places.get(place.city).label
    score.textContent = format(team.meters) + ' 米'
    bar.firstElementChild.style.width = team.meters / Math.max(field[0].meters, 1) * 100 + '%'
  })
}

export function chirp(AudioEngine = globalThis.AudioContext ?? globalThis.webkitAudioContext, timeoutMs = 2500) {
  let audio
  return {
    available: typeof AudioEngine === 'function',
    enabled: false,
    async toggle() {
      if (this.enabled) {
        this.enabled = false
        return false
      }
      let timer
      try {
        audio ??= new AudioEngine()
        // Some browsers expose Web Audio without a working output device.
        // Keep the control usable even if resume() never settles.
        await Promise.race([
          audio.resume(),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Audio timeout')), timeoutMs) }),
        ])
        if (audio.state !== 'running') throw new Error('Audio unavailable')
        this.enabled = true
        this.play('ready')
      } catch {
        this.enabled = false
        try { audio?.close()?.catch(() => {}) } catch { /* device already detached */ }
        audio = null
        return null
      } finally {
        clearTimeout(timer)
      }
      return this.enabled
    },
    play(kind) {
      if (!this.enabled || !audio || globalThis.document?.hidden) return
      const melody = kind === 'end' ? [392, 523.25, 659.25, 783.99, 1046.5] :
        kind === 'boost' ? [659.25, 880, 987.77] : [523.25, 783.99]
      melody.forEach((hz, i) => {
        const t = audio.currentTime + 0.09 * i
        const osc = audio.createOscillator()
        const gain = audio.createGain()
        osc.type = 'sine'
        osc.frequency.value = hz
        gain.gain.setValueAtTime(0.001, t)
        gain.gain.exponentialRampToValueAtTime(0.085, t + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45)
        osc.connect(gain).connect(audio.destination)
        osc.start(t)
        osc.stop(t + 0.46)
      })
    },
  }
}
