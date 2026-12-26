// Local, read-only DyHub distribution for Jiangsu Rush. Only the explicit
// login and stop actions change the state of the bundled browser.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { EventBus } from './pipeline/eventBus.js'
import { EventDeduplicator } from './pipeline/dedupe.js'
import { normalize } from './pipeline/normalizer.js'
import { BrowserManager } from './collector/browser.js'
import { Collector } from './collector/collector.js'
import { WsDispatcher } from './dispatch/wsServer.js'
import { localRequest, validRoom } from './guard.js'

const port = Number(process.env.DYHUB_PORT ?? 8757)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('无效的 DyHub 端口')
const bus = new EventBus()
const dedupe = new EventDeduplicator(200_000)
const browser = new BrowserManager()
const collector = new Collector({
  browser,
  onMessage(message, meta) {
    const event = normalize(message, meta)
    if (!event || !['chat', 'like', 'follow', 'gift'].includes(event.type)) return
    event.receivedAt = meta.receivedAt
    if (!dedupe.isDuplicate(event.roomId + ':' + event.id)) bus.publish(event)
  },
  onStatusChange(roomId, status) {
    const now = Date.now()
    bus.publish({
      id: 'rs_' + roomId + '_' + now, roomId, platform: 'douyin',
      type: 'roomStatus', ts: now, receivedAt: now, data: { status },
    })
  },
})

const assets = [
  ['/', ['text/html', 'dashboard.html']],
  ['/dashboard.css', ['text/css', 'dashboard.css']],
  ['/dashboard.js', ['text/javascript', 'dashboard.js']],
] as const
const files = new Map<string, {mime: string, content: Buffer}>(assets.map(([url, [mime, file]]) => [url, {
  mime: mime + '; charset=utf-8', content: readFileSync(new URL('./ui/' + file, import.meta.url)),
}] as const))

async function route(req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, data: unknown) =>
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data))
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (!localRequest(req, true)) return send(403, { ok: false })
  const path = req.url ?? ''
  if (req.method === 'GET') {
    const file = files.get(path)
    if (file) return res.writeHead(200, { 'Content-Type': file.mime }).end(file.content)
    if (path === '/api/accounts') return send(200, { accounts: [{ id: 'default', name: '默认', opening: browser.loggingIn }] })
    if (path === '/api/rooms' || path === '/api/stats') {
      const rooms = collector.getRooms().map(({ roomId, status, stats }) =>
        ({ roomId, status, msgCount: stats.msgCount }))
      return send(200, { rooms, wsClients: dispatcher.clientCount(), loggingIn: browser.loggingIn })
    }
  }
  if (req.method === 'POST') {
    if (req.headers.origin !== 'http://127.0.0.1:' + port || req.headers['x-dyhub'] !== '1')
      return send(403, { ok: false })
    if (path === '/api/accounts/default/login') {
      if (browser.loggingIn || collector.getRooms().some(r => r.status !== 'stopped'))
        return send(409, { ok: false })
      await browser.login()
      return send(200, { ok: true })
    }
    const roomId = /^\/api\/rooms\/([^/]+)\/disconnect$/.exec(path)?.[1]
    if (roomId && validRoom(roomId)) {
      await collector.disconnect(roomId)
      return send(200, { ok: true })
    }
  }
  return send(404, { ok: false })
}

const server = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, (req, res) => {
  route(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})
const dispatcher = new WsDispatcher(server, bus, collector)
let closing = false
async function close() {
  if (closing) return
  closing = true
  server.close()
  dispatcher.close()
  await collector.disconnectAll().catch(() => {})
  await browser.close()
  process.exit(0)
}
process.once('SIGINT', close)
process.once('SIGTERM', close)
server.once('error', (err: NodeJS.ErrnoException) => {
  console.error(err.code === 'EADDRINUSE' ? 'EADDRINUSE' : 'DyHub 无法监听本机端口')
  process.exit(1)
})
server.listen(port, '127.0.0.1', () => {
  console.log('[dyhub] 管理台就绪: http://127.0.0.1:' + port)
})
