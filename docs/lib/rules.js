import { normalize, resolvePlace } from './places.js'

export const DURATIONS = [30, 60, 180, 300, 600]
export const COOLDOWN = 800
export const MAX_CHARGE = 6
export const BASE_SPEED = 6
export const CLOUD_SPEED = 60
export const ICE_TIME = 3000
export const ICE_INTERVAL = 12000
export const CLOUD_TIME = 8000

// The same catalog drives the parser, scoring and on-screen hints.
export const powers = [
  { id: 'cheer', label: '加油', meters: 100, cost: 0, detail: '+100 米', hint: '云气 +1' },
  { id: 'koi', label: '锦鲤', meters: 300, cost: 2, detail: '+300 米', hint: '召唤锦鲤' },
  { id: 'ice', label: '冰封', meters: 60, cost: 2, detail: '冻 3 秒', hint: '其他队停跑 3 秒，自己前进 60 米' },
  { id: 'kite', label: '纸鸢', meters: 520, cost: 3, detail: '+520 米', hint: '纸鸢带队飞跃' },
  { id: 'cloud', label: '祥云', meters: 200, cost: 3, detail: '加速 8 秒', hint: '前进 200 米，8 秒内每秒多跑 60 米' },
  { id: 'dragon', label: '金龙', meters: 1200, cost: 6, detail: '+1200 米', hint: '金龙护送冲刺' },
]
export const powerById = new Map(powers.map(power => [power.id, power]))
const words = new Map(powers.map(power => [power.label, power]))
const like = { id: 'like', label: '点赞', meters: 30, cost: 0 }
const follow = { id: 'follow', label: '关注', meters: 200, cost: 0 }

export const reject = (error, message, extra) => ({ ok: false, error, message, ...extra })

export function parseAction(event, scope) {
  if (!event || typeof event !== 'object') return reject('bad_event', '无效事件')
  if (event.kind === 'like') return { power: like }
  if (event.kind === 'follow') return { power: follow }
  if (event.kind === 'gift') {
    const power = powerById.get(event.item)
    return power ? { power } : reject('bad_item', '未配置此道具')
  }
  if (event.kind !== 'chat') return reject('bad_event', '仅支持弹幕、点赞、关注和道具')
  const key = normalize(event.text)
  if (words.has(key)) return { power: words.get(key) }
  if (!/^[+加].+$/u.test(key)) return reject('syntax', '输入「加」和家乡地名，或发「加油」')
  const { place, error, message } = resolvePlace(key.slice(1), scope)
  if (!place) return reject(error, message)
  return { place, power: powers[0] }
}
