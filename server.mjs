import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { Session } from './docs/lib/session.js'
import { bridgeKey, records } from './lib/storage.mjs'
import { createDyHub } from './lib/dyhub.mjs'
import { assets, failure, headers, json, lanAddresses, limit, privateIP, readJSON, sameSecret } from './lib/http.mjs'

const site = fileURLToPath(new URL('./docs', import.meta.url))
const runtime = fileURLToPath(new URL('./.runtime', import.meta.url))
export const DEFAULT_PORT = 3210

export async function startServer({
  port = DEFAULT_PORT, lan = false, token = '', dir = null, now = () => performance.now(),
  addresses = lan ? lanAddresses() : [], dyhubPort = 8757, bundled = false,
} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError('端口不合法')
  if (token && !/^[A-Za-z0-9_-]{24,128}$/.test(token)) throw new Error('RUSH_TOKEN 需要 24–128 位字母、数字、下划线或短横线')
  const files = assets(site)
  const prefix = randomBytes(6).toString('hex')
  const room = randomBytes(12).toString('hex')
  let warning = ''
  const store = records(dir, message => { warning = message })
  const session = new Session({ now: Math.floor(now()), prefix, ...store })
  // DyHub stamps receivedAt on this machine. Do not credit a buffered message
  // from before a round began or from the pause preceding a resume.
  let acceptFrom = Date.now()
  function tick(t = now()) {
    const before = session.race
    session.tick(t)
    if (before !== session.race) acceptFrom = Date.now()
  }
  const hub = createDyHub({
    port: dyhubPort, dir, bundled,
    dispatch(event, receivedAt) {
      tick()
      const race = session.race
      if (race.demo || race.status !== 'running') {
        return { error: 'not_live', message: '已收到互动。只有进行中的正式局计分。' }
      }
      if (Number.isFinite(receivedAt) && receivedAt < acceptFrom) {
        return { error: 'not_live', message: '已跳过本轮开始或恢复前的互动。' }
      }
      return race.apply(event, event.actor, 'bridge')
    },
  })
  const streams = new Set()
  const allow = limit()
  let localHosts, phones, remoteHosts
  const state = () => session.snapshot()

  async function serve(req, res) {
    headers(res)
    const { method, headers: h } = req
    const host = h.host
    const ip = req.socket.remoteAddress
    const admin = ip === '127.0.0.1' && localHosts.has(host)
    if (!admin && !(lan && remoteHosts.has(host) && (privateIP(ip) || ip === '127.0.0.1'))) {
      return failure(res, 403, 'host', '请从本机地址或活动邀请进入')
    }
    if (h.origin && h.origin !== 'http://' + host) return failure(res, 403, 'origin', '来源不匹配')
    const route = req.url.split('?')[0]
    if (method === 'GET' || method === 'HEAD') {
      if (route === '/' && !admin) {
        res.writeHead(302, { Location: '/play.html' })
        return res.end()
      }
      if (!admin && ['/index.html', '/stage.html', '/api/host', '/api/dyhub'].includes(route)) {
        return failure(res, 403, 'host_only', '请通过活动二维码加入')
      }
      const file = files.get(route === '/' ? '/index.html' : route)
      if (file) {
        res.writeHead(200, { 'Content-Type': file.mime })
        return res.end(file.data)
      }
      tick()
      const round = session.race.id
      if (route === '/health') return json(res, 200, { ok: true, round, demo: !!session.demo, status: session.race.status })
      if (route === '/api/dyhub') return json(res, 200, hub.state())
      if (route === '/api/host') return json(res, 200, {
        round, phones, lan, bridge: !!token, warning, player: session.race.player('host'),
      })
      if (route === '/api/state') return json(res, 200, state())
      if (route === '/api/stream' && method === 'GET') {
        if (streams.size >= 150) return failure(res, 503, 'capacity', '观看人数已满')
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no',
          'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive',
        })
        res.write('retry: 1500\ndata: ' + JSON.stringify(state()) + '\n\n')
        streams.add(res)
        res.once('close', () => streams.delete(res))
        return
      }
      return failure(res, 404, 'not_found', '没有此页面')
    }

    if (method !== 'POST') return failure(res, 405, 'method', '不支持此方法')
    const bridge = route === '/api/events'
    const phone = route === '/api/play' || route === '/api/me'
    if (!phone && !admin) return failure(res, 403, 'host_only', '只允许本机操作')
    if (!allow(ip + (bridge ? ':bridge' : phone ? ':phone' : ':console'), now(), bridge ? 500 : phone ? 24 : 60)) {
      return failure(res, 429, 'slow_down', '操作太快，稍后再试')
    }
    if (bridge) {
      if (!token || !sameSecret(h.authorization, 'Bearer ' + token)) return failure(res, 401, 'auth', '未启用或未授权')
    } else if (h['x-rush'] !== '1' || h.origin !== 'http://' + host) {
      return failure(res, 403, 'origin', '请在本机应用中操作')
    }
    if (phone && (!lan || !sameSecret(h['x-room'], room))) return failure(res, 403, 'invite', '邀请已失效，请重新扫码')
    const data = await readJSON(req, res)
    if (!data) return
    if (route === '/api/dyhub') {
      const result = hub.command(data)
      return json(res, result.ok ? 200 : result.error === 'busy' ? 409 : 400, result)
    }
    // Re-check the clock after parsing. An event must arrive before the deadline.
    tick()
    const race = session.race
    if (data.round !== race.id) return failure(res, 409, 'stale', '已换局，请再试一次')
    if (route === '/api/control') {
      const result = session.command(data)
      if (result.ok && ['start', 'resume'].includes(data.action)) acceptFrom = Date.now()
      return json(res, 200, result)
    }
    if (bridge) {
      if (typeof data.actor !== 'string' || !data.actor || data.actor.length > 100) {
        return failure(res, 400, 'bad_actor', '无效的参与者编号')
      }
      return json(res, 200, race.apply(data, 'bridge:' + data.actor, 'bridge'))
    }
    if (phone) {
      if (typeof data.viewer !== 'string' || !/^[a-f0-9]{32}$/.test(data.viewer)) {
        return failure(res, 400, 'bad_viewer', '请重新扫码')
      }
      const actor = 'phone:' + data.viewer
      if (route === '/api/me') return json(res, 200, { ok: true, player: race.player(actor) })
      if (typeof data.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(data.id)) {
        return failure(res, 400, 'bad_id', '缺少有效的事件编号')
      }
      return json(res, 200, race.apply({ id: actor + ':' + data.id, kind: 'chat', text: data.text }, actor, 'phone'))
    }
    if (route === '/api/input') {
      return json(res, 200, race.apply({ id: data.id, kind: 'chat', text: data.text }, 'host', 'host'))
    }
    return failure(res, 404, 'not_found', '没有此接口')
  }

  const server = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, (req, res) => {
    serve(req, res).catch(() => {
      if (!res.headersSent) failure(res, 500, 'internal', '处理失败，请重新尝试')
      else res.end()
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', resolve)
  })
  const actual = server.address().port
  const authority = address => address + (actual === 80 ? '' : ':' + actual)
  localHosts = new Set(['localhost', '127.0.0.1'].map(authority))
  remoteHosts = new Set(lan ? addresses.filter(privateIP).map(authority) : [])
  phones = [...remoteHosts].map(host => 'http://' + host + '/play.html#' + room)

  let last = '', lastSent = -Infinity
  const interval = setInterval(() => {
    const t = now()
    tick(t)
    if (!streams.size) return
    const r = session.race
    const frame = [r.id, r.status, r.time, r.count, session.repeat, session.finishedAt && session.repeat ? Math.floor(t / 250) : 0].join('/')
    if (last === frame && t - lastSent < 5000) return
    last = frame
    lastSent = t
    const message = 'data: ' + JSON.stringify(state()) + '\n\n'
    for (const res of streams) if (!res.writableNeedDrain) res.write(message)
  }, 200)

  return {
    url: 'http://' + authority('127.0.0.1'),
    hubDown: hub.hubDown,
    async close() {
      hub.stop()
      clearInterval(interval)
      for (const res of streams) res.end()
      await new Promise(resolve => {
        server.close(resolve)
        server.closeAllConnections()
      })
    },
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    port: { type: 'string' }, lan: { type: 'boolean' }, bridge: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) {
    console.log('node server.mjs [--port 3210] [--lan] [--bridge]\n--lan  启用同网手机助力\n--bridge  启用本机直播事件接口\n主持台可选连接本机 DyHub，默认端口 8757，可用 DYHUB_PORT 修改。')
    return
  }
  const port = Number(values.port ?? process.env.PORT ?? DEFAULT_PORT)
  const token = process.env.RUSH_TOKEN || (values.bridge ? bridgeKey(runtime, true) : '')
  const dyhubPort = Number(process.env.DYHUB_PORT || 8757)
  const app = await startServer({ port, lan: values.lan, token, dir: runtime, dyhubPort })
  console.log('苏乡冲顶 · 已启动\n控制台  ' + app.url + '/\nOBS     ' + app.url + '/stage.html  (1080 × 1920)')
  if (values.lan) console.log('手机助力已开启，请在控制台查看同网二维码。仅在可信局域网中使用。')
  if (token) console.log('本机直播接入已开启，请在控制台开始正式局。')
  console.log('按 Ctrl+C 停止')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => {
    console.error(e.code === 'EADDRINUSE' ? '端口被占用，请尝试 node server.mjs --port 3211' :
      e.code && !e.code.startsWith('ERR_PARSE_ARGS') ? '启动失败，请检查目录权限和启动参数。' : e.message)
    process.exitCode = 1
  })
}
