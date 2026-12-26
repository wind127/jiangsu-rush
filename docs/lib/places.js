import areas from './areas.js'

export const cities = []
export const counties = []
export const places = new Map()
const alias = new Map()
const cityAlias = new Map()

const short = name => name.length > 2 ? name.slice(0, -1) : name

function remember(map, key, item) {
  if (!map.has(key)) map.set(key, [])
  const options = map.get(key)
  if (!options.includes(item)) options.push(item)
}

for (const [id, name, members] of areas) {
  const city = { id, name, label: short(name), city: id, index: cities.length, members: [] }
  cities.push(city)
  places.set(id, city)
  for (const key of [name, city.label]) remember(cityAlias, key, city)
  for (const [code, district] of Object.entries(members)) {
    const label = district === '鼓楼区' ? city.label + '鼓楼' : district
    const item = { id: code, name: district, label, city: id, index: counties.length }
    counties.push(item)
    places.set(code, item)
    city.members.push(item)
    for (const prefix of ['', name, city.label]) {
      for (const suffix of [district, short(district)]) remember(alias, prefix + suffix, item)
    }
  }
}

export function optionsFor(scope) {
  return scope === 'city' ? cities : counties
}

// Never infer a destination from a substring of a message.
export function normalize(text) {
  if (typeof text !== 'string' || text.length > 48) return ''
  return text.normalize('NFKC').replace(/[\s\u200b-\u200d\ufeff]/gu, '').replace(/[!。]+$/u, '')
}

export function resolvePlace(name, scope = 'county') {
  const key = normalize(name).replace(/^江苏省?/, '')
  const city = cityAlias.get(key)?.[0]
  if (scope === 'city' && city) return { place: city }

  const matches = alias.get(key) || []
  if (matches.length > 1) {
    return { error: 'ambiguous', message: '请写明城市，发「加南京鼓楼」或「加徐州鼓楼」' }
  }
  if (matches.length === 1) {
    const area = matches[0]
    return { place: scope === 'city' ? places.get(area.city) : area }
  }
  if (city) {
    const examples = city.members.slice(0, 2).map(item => '加' + item.label).join('、')
    return { error: 'need_county', message: '本局比区县，请发具体地名，如' + examples }
  }
  const example = scope === 'city' ? '加苏州' : '加昆山'
  return { error: 'unknown', message: '没找到这支江苏队伍，请检查地名，如「' + example + '」' }
}

export function matchingPlaces(query, scope) {
  const key = normalize(query).replace(/^[+加]/, '').replace(/^江苏省?/, '')
  return optionsFor(scope).filter(place => {
    const parent = places.get(place.city)
    return [place.label, place.name, parent.label + place.name, parent.name + place.name]
      .some(name => name.includes(key))
  })
}
