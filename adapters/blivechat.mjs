import WebSocket from 'ws'
import { fromBLC, localRelay } from './events.mjs'

export function boot({ room, port, env = process.env, relay, report = console.warn }) {
  const apiPort = Number(env.BLC_PORT)
  if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535 || !env.BLC_TOKEN || !/^[1-9]\d{0,15}$/.test(room)) {
    throw new Error('请从 blivechat 启动插件并设置正确的直播间号')
  }
  const forward = relay ?? localRelay({ port })
  const socket = new WebSocket('ws://127.0.0.1:' + apiPort + '/api/plugin/websocket', {
    headers: { Authorization: 'Bearer ' + env.BLC_TOKEN }, maxPayload: 1024 * 1024,
    handshakeTimeout: 5000, followRedirects: false,
  })
  const queue = []
  let ready = false, busy = false
  async function drain() {
    if (busy) return
    busy = true
    try {
      while (queue.length) {
        const batch = queue.splice(0, 40).filter(entry => Date.now() - entry.at < 2500)
        const outcomes = await forward(batch.map(entry => entry.event))
        if (outcomes.includes('auth')) report('本机比赛接口未授权，请检查启动参数')
      }
    } catch {
      queue.length = 0
      report('无法连接本机比赛服务')
    } finally {
      busy = false
    }
  }
  const pulse = setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ cmd: 0, data: {} }))
  }, 25000)
  socket.on('message', raw => {
    let packet
    try { packet = JSON.parse(raw.toString()) } catch { return }
    if (packet?.cmd === 1) ready = true
    if (!ready) return
    const event = fromBLC(packet, room)
    if (!event || queue.length >= 500) return
    queue.push({ event, at: Date.now() })
    void drain()
  })
  socket.once('close', () => { clearInterval(pulse); queue.length = 0 })
  socket.on('error', () => report('本机 blivechat 连接中断，请在插件页重新启用'))
  return socket
}
