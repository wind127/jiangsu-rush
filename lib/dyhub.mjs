// Only the host can opt in. The upstream WebSocket address never comes from a browser.
import { createHmac, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseAction, powerById } from '../docs/lib/rules.js'

const gifts = new Map([
  ['玫瑰', 'koi'], ['小心心', 'cheer'], ['爱你哟', 'kite'], ['人气票', 'cloud'],
  ['冰雪奇缘', 'ice'], ['嘉年华', 'dragon'],
])
const identifier = v => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(v) && !/^0+$/.test(v)
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const statuses = new Set(['connecting', 'live', 'closed', 'stopped', 'error'])
const counters = () => ({ accepted: 0, ignored: 0, failed: 0, hasEvents: false })

// Do not resolve short URLs, follow redirects, or retain tracking parameters.
export function roomNumber(input) {
  if (typeof input !== 'string' || input.length > 2048) return ''
  const value = input.trim()
  const url = /^https:\/\/live\.douyin\.com\/([a-z0-9][a-z0-9_-]{0,63})\/?(?:[?#][^\s]*)?$/i.exec(value)
  const room = url?.[1] ?? value
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(room) && !/^0+$/.test(room) ? room : ''
}

function readGifts(dir) {
  const mappings = new Map()
  if (!dir) return mappings
  let source
  try {
    source = readFileSync(join(dir, 'dyhub-gifts.json'), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return mappings
    throw err
  }
  const config = JSON.parse(source.replace(/^\uFEFF/, ''))
  if (!record(config)) throw new Error('Expected a gift map')
  for (const [id, key] of Object.entries(config)) {
    if (!identifier(id) || !powerById.has(key)) throw new Error('Invalid gift mapping')
    mappings.set(id, key)
  }
  return mappings
}

function remember(cache, key) {
  cache.add(key)
  if (cache.size > 8192) cache.delete(cache.values().next().value)
}

// Keep only pseudonymous keys in memory. Retries, reconnects and new rounds
// share the same short history. Heavy chat traffic cannot evict gift groups.
export function interactionMap() {
  const salt = randomBytes(32)
  const mask = (...key) => 'hub:' + createHmac('sha256', salt).update(JSON.stringify(key)).digest('base64url')
  const seen = new Set(), groups = new Set()
  return (event, room, byId = new Map()) => {
    if (event?.platform !== 'douyin' || event.roomId !== room || !identifier(event.id) ||
        !identifier(event.user?.id) || !record(event.data)) return
    const { data, type } = event
    const key = mask('message', room, event.id)
    if (seen.has(key)) return
    const actor = mask('player', room, event.user.id)
    let id = key, action
    if (type === 'chat') {
      action = { kind: 'chat', text: data.content }
      if (data.sticker || (parseAction(action, 'county').error && parseAction(action, 'city').error)) return
    } else if (type === 'like' && Number.isSafeInteger(data.count) && data.count > 0) {
      action = { kind: 'like' }
    } else if (type === 'follow' && data.action === 1) {
      action = { kind: 'follow' }
    } else if (type === 'gift') {
      if ([data.repeatCount, data.comboCount].some(n => n !== undefined && (!Number.isSafeInteger(n) || n < 0)) ||
          (data.repeatEnd !== undefined && typeof data.repeatEnd !== 'boolean')) return
      const gift = identifier(data.giftId) ? data.giftId : ''
      const item = byId.get(gift) ?? gifts.get(data.giftName)
      if (!item) return
      if (identifier(data.groupId)) {
        id = mask('combo', room, actor, gift || item, data.groupId)
        if (groups.has(id)) return
        remember(groups, id)
      } else if (data.repeatEnd || data.repeatCount > 1 || data.comboCount > 1) return
      action = { kind: 'gift', item }
    } else return
    remember(seen, key)
    return { actor, id, ...action }
  }
}

export function createDyHub({ port, dir, bundled, dispatch }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid DYHUB_PORT')
  let room = '', status = 'idle', message = '支持弹幕、点赞、关注和礼物。'
  let tally = counters(), socket, timer, retries, byId, unavailable = false
  const map = interactionMap()
  const state = () => ({ port, room, bundled, unavailable, active: !!room, status, message, ...tally })

  function update(next, text) {
    status = next
    message = text
  }

  function detach() {
    clearTimeout(timer)
    const old = socket
    socket = null
    old?.close()
  }

  function stop(next = 'idle', text = '已停止接收。如需停止采集，请在 DyHub 管理页断开房间。') {
    room = ''
    detach()
    update(next, text)
  }

  function subscribe() {
    update('connecting', '正在连接本机 DyHub。')
    const url = new URL('ws://127.0.0.1:' + port + '/ws')
    url.searchParams.set('roomId', room)
    url.searchParams.set('types', 'chat,like,gift,follow,roomStatus')
    const current = new WebSocket(url)
    socket = current
    const retry = () => {
      if (socket !== current) return
      detach()
      const delay = Math.min(30, 2 ** Math.min(5, retries++))
      update('retrying', '本机 DyHub 连接中断，' + delay + ' 秒后重试。请确认服务已启动。')
      timer = setTimeout(subscribe, delay * 1000)
    }
    current.onerror = current.onclose = retry
    timer = setTimeout(retry, 15000)
    current.onmessage = ({ data }) => {
      if (socket !== current) return
      if (typeof data !== 'string' || data.length > 262144) { tally.ignored++; return }
      let row
      try { row = JSON.parse(data) } catch { tally.ignored++; return }
      if (row?.roomId !== room) return
      if (row.type === '__hello' || row.type === '__connecting') {
        clearTimeout(timer)
        update('connecting', '本机 DyHub 已连接，等待直播间就绪。')
        timer = setTimeout(() => stop('error', '直播间长时间没有响应，请在 DyHub 检查账号和开播状态。'), 60000)
        return
      }
      if (row.type === '__error') {
        stop('error', 'DyHub 无法连接该房间，请检查账号和房间号后重试。')
        return
      }
      if (row.type === '__connected' || row.type === 'roomStatus') {
        const next = row.type === '__connected' ? row.room?.status : row.data?.status
        if (!statuses.has(next)) return
        clearTimeout(timer)
        if (next === 'live') {
          retries = 0
          if (status !== 'receiving') update('subscribed', '直播间已连接，等待互动。')
        } else if (next === 'connecting') {
          if (status === 'receiving') return
          update('connecting', '正在等待直播间开播。')
          timer = setTimeout(() => stop('error', '直播间无响应。请在 DyHub 检查后重新连接。'), 60000)
        } else if (next === 'error') {
          stop('error', '采集异常，请在 DyHub 检查并停采后重新连接。')
        } else {
          stop('offline', next === 'stopped' ? 'DyHub 已停止采集。' : '直播已结束或房间离线，请在 DyHub 确认停采后重新连接。')
        }
        return
      }
      if (row.platform !== 'douyin') { tally.ignored++; return }
      clearTimeout(timer)
      tally.hasEvents = true
      retries = 0
      if (status !== 'receiving') update('receiving', '已收到本房间的互动。')
      const input = map(row, room, byId)
      if (!input) { tally.ignored++; return }
      try {
        const result = dispatch(input, row.receivedAt)
        if (result.ok) tally.accepted++
        else if (['not_live', 'duplicate'].includes(result.error)) tally.ignored++
        else tally.failed++
        if (result.error !== 'duplicate') message = result.message
      } catch {
        tally.failed++
        message = '互动处理失败，请检查场次状态。'
      }
    }
  }

  function command(input) {
    if (input.action === 'disconnect') {
      stop()
    } else if (input.action === 'connect') {
      if (unavailable) return { ok: false, error: 'offline', message }
      if (room) return { ok: false, error: 'busy', message: '请先停止当前订阅，再切换直播间。' }
      const id = roomNumber(input.room)
      if (!id) return { ok: false, error: 'bad_room', message: '请输入房间号或 https://live.douyin.com/ 开头的完整直播间网址。' }
      try { byId = readGifts(dir) } catch {
        const file = bundled ? '.runtime/live/dyhub-gifts.json' : '.runtime/dyhub-gifts.json'
        return { ok: false, error: 'gifts', message: '请检查 ' + file + ' 的格式和道具代码。' }
      }
      room = id
      retries = 0
      tally = counters()
      subscribe()
    } else return { ok: false, error: 'action', message: '未知的接入操作。' }
    return { ok: true, ...state() }
  }

  function hubDown() {
    unavailable = true
    stop('error', '内置 DyHub 已退出。本局仍可继续，结算后请重启直播联动。')
  }
  return { state, command, stop, hubDown }
}
