import { createHmac } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { bridgeKey } from '../lib/storage.mjs'
import { parseAction } from '../docs/lib/rules.js'

const runtime = fileURLToPath(new URL('../.runtime', import.meta.url))
const identifier = value => (typeof value === 'string' && value.length > 0 && value.length <= 200) ||
  (Number.isSafeInteger(value) && value > 0)

function chat(text) {
  const event = { kind: 'chat', text }
  return parseAction(event, 'county').error && parseAction(event, 'city').error ? null : event
}

function tagged(platform, id, uid, action) {
  if (!identifier(id) || !identifier(uid) || !action) return null
  return { ...action, id: platform + ':' + id, actor: platform + ':' + uid }
}

export function fromBLC(packet, room) {
  const { cmd, data, extra } = packet || {}
  if (!room || !extra || String(extra.roomId) !== String(room) || extra.isFromPlugin) return null
  if (cmd === 50 && Array.isArray(data) && data.length >= 17 && !data[6] && !data[13] && !data[18]) {
    return tagged('blc', data[11], data[16], chat(data[4]))
  }
  if (cmd === 51 && data && Number.isInteger(data.num) && data.num > 0) {
    return tagged('blc', data.id, data.uid, { kind: 'gift', item: 'koi' })
  }
  return null
}

// Consume already authorized OPEN_LIVE_DATA messages from a local companion
// integration. Do not read browser storage or connect to a platform account.
export function fromDouyin(packet) {
  if (packet?.eventName !== 'OPEN_LIVE_DATA' || !Array.isArray(packet.params?.payload)) return []
  const events = []
  for (const row of packet.params.payload) {
    if (!row || typeof row !== 'object') continue
    let action
    if (row.msg_type_str === 'live_comment') action = chat(row.content)
    if (row.msg_type_str === 'live_like' && row.like_num > 0) action = { kind: 'like' }
    if (row.msg_type_str === 'live_follow' && row.user_follow_action === 1) action = { kind: 'follow' }
    if (row.msg_type_str === 'live_gift' && row.gift_num > 0) action = { kind: 'gift', item: 'koi' }
    const event = tagged('dy', row.msg_id, row.sec_open_id, action)
    if (event) events.push(event)
  }
  return events
}

export function localRelay({ port = 3210, token = process.env.RUSH_TOKEN || bridgeKey(runtime) } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new RangeError('端口不合法')
  const base = 'http://127.0.0.1:' + port
  const mask = text => createHmac('sha256', token).update(text).digest('hex')
  return async function forward(events) {
    if (!events.length) return []
    const check = await fetch(base + '/health', { redirect: 'error', signal: AbortSignal.timeout(2000) })
    const { round, demo, status } = await check.json()
    if (!check.ok || !round || demo || status !== 'running') return events.map(() => 'not_live')
    const results = []
    for (const event of events) {
      const { kind, id, actor, text, item } = event
      const body = { round, kind, text, item, id: mask('event:' + id), actor: mask('actor:' + actor) }
      const response = await fetch(base + '/api/events', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(2000),
      })
      const result = await response.json()
      results.push(result.ok ? 'accepted' : result.error)
    }
    return results
  }
}
