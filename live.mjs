// Opt-in launcher for the paired Windows build. The offline server and an
// independently installed DyHub never belong to this launcher's lifecycle.
import { fork, spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { startServer } from './server.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const entry = join(root, 'vendor', 'dyhub', 'dist', 'index.js')
const dir = join(root, '.runtime', 'live')
const stateFile = join(dir, 'launcher.json')
const stopFile = join(dir, 'stop-request')
const host = '127.0.0.1'
const url = port => 'http://' + host + ':' + port
const busy = err => ['EADDRINUSE', 'EACCES'].includes(err.code)
const { values } = parseArgs({ options: {
  stop: { type: 'boolean' }, open: { type: 'boolean' }, lan: { type: 'boolean' }, worker: { type: 'boolean' },
} })

function number(env, fallback) {
  const n = Number(process.env[env] || fallback)
  if (!Number.isInteger(n) || n < 0 || n > 65535) throw Error('请检查端口 ' + env)
  return n
}

function show({ port, dyhubPort, lan }) {
  const link = url(port) + '/?live'
  console.log('苏乡冲顶 · 本机主持台  ' + link)
  console.log('投屏  ' + url(port) + '/stage.html  (1080 × 1920)')
  console.log('DyHub  ' + url(dyhubPort) + '/')
  console.log('手机同场' + (lan ? '已启用' : '未开启') + '。仅连接本人或获授权的房间。')
  console.log('双击「停止联动.cmd」或按 Ctrl+C 退出本目录的两项服务。')
  if (values.open && process.platform === 'win32' && process.env.RUSH_NO_OPEN !== '1') {
    const browser = spawn(join(process.env.SystemRoot, 'System32', 'rundll32.exe'),
      ['url.dll,FileProtocolHandler', link], { stdio: 'ignore', windowsHide: true, detached: true })
    browser.on('error', () => console.log('请手动打开上方主持台链接。'))
    browser.unref()
  }
}

// Hold the lock across browser startup and shutdown. No network commands
// can be sent to this pipe. Stop requests must be written inside this copy.
async function lockDirectory() {
  let path = realpathSync.native(dir)
  if (process.platform === 'win32') path = path.toLowerCase()
  const suffix = 'jiangsu-rush-' + createHash('sha256').update(path).digest('hex').slice(0, 32)
  const address = process.platform === 'win32' ? '\\\\.\\pipe\\' + suffix :
    process.platform === 'linux' ? '\0' + suffix : join(dir, 'launcher.sock')
  const lock = createServer(socket => socket.destroy())
  try {
    lock.listen(address)
    await once(lock, 'listening')
    return lock
  } catch (err) {
    if (err.code === 'EADDRINUSE') return null
    throw err
  }
}

function readState() {
  try { return JSON.parse(readFileSync(stateFile, 'utf8')) } catch { return null }
}

async function existing() {
  for (let n = 0; n < 300; n++) {
    const state = readState()
    if (state?.id && state.port && state.dyhubPort) {
      const status = await fetch(url(state.port) + '/api/dyhub', {
        redirect: 'error', signal: AbortSignal.timeout(2000),
      }).then(r => r.json()).catch(() => null)
      if (status?.bundled && status.port === state.dyhubPort) {
        if (!values.stop) return show(state)
        writeFileSync(stopFile, state.id, { mode: 0o600 })
        for (let i = 0; i < 150; i++) {
          await delay(100)
          if (readState()?.id !== state.id) return console.log('本目录的联动服务已停止。')
        }
        throw Error('关闭超时，请检查联动窗口。')
      }
    }
    await delay(200)
  }
  throw Error('已有服务正在启动或退出，请查看原启动窗口。')
}

function childEnvironment(port) {
  const temp = join(dir, 'tmp')
  mkdirSync(temp, { recursive: true, mode: 0o700 })
  // Start with a fresh environment. Never pass through a platform login,
  // API key, existing browser data directory or optional Node startup hooks.
  const env = { DYHUB_HOST: host, DYHUB_PORT: String(port), DYHUB_COLLECTOR: 'browser',
    DYHUB_HEADED: '0', TEMP: temp, TMP: temp, TMPDIR: temp }
  for (const key of ['SystemRoot', 'WINDIR', 'ComSpec', 'ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA',
    'APPDATA', 'USERPROFILE', 'HOME', 'PATH', 'PATHEXT', 'LANG', 'DISPLAY', 'XDG_RUNTIME_DIR', 'DYHUB_CHROME']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  if (process.platform === 'win32' && !env.DYHUB_CHROME) {
    const dirs = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean)
    const browsers = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
    const exe = browsers.flatMap(b => dirs.map(d => join(d, b))).find(existsSync)
    if (exe) env.DYHUB_CHROME = exe
  }
  return env
}

async function freePort(preferred) {
  const probe = createServer()
  try {
    probe.listen(preferred, host)
    await once(probe, 'listening')
  } catch (e) {
    if (preferred && busy(e)) return freePort(0)
    throw e
  }
  const { port } = probe.address()
  await new Promise(resolve => probe.close(resolve))
  return port
}

function launch(port) {
  const child = fork(fileURLToPath(import.meta.url), ['--worker'], {
    cwd: dir, env: childEnvironment(port), execArgv: [], windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  })
  // The third-party output can include room information. Consume only the
  // fixed readiness line and never copy the rest into the user console.
  const ready = new Promise((resolve, reject) => {
    const fail = () => reject(Error('DyHub 未能启动，请检查浏览器、解压目录和端口。'))
    const timeout = setTimeout(fail, 60000)
    child.stderr.resume()
    createInterface({ input: child.stdout }).on('line', line => {
      if (line === '[dyhub] 管理台就绪: ' + url(port)) {
        clearTimeout(timeout)
        resolve()
      }
    })
    child.once('error', () => { clearTimeout(timeout); fail() })
    child.once('exit', () => { clearTimeout(timeout); fail() })
  })
  return { child, ready }
}

async function run() {
  if (!existsSync(entry)) throw Error('未找到内置 DyHub。请完整解压联动版，或按 guide/DYHUB.md 构建。')
  const id = randomUUID()
  let app, child, timer, stop
  const stopped = new Promise(resolve => { stop = resolve })
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  writeFileSync(stateFile, JSON.stringify({ id }), { mode: 0o600 })
  try {
    const dyhubPort = await freePort(number('DYHUB_PORT', 8757))
    const worker = launch(dyhubPort)
    child = worker.child
    await worker.ready
    const lan = !!values.lan
    const start = port => startServer({ port, dyhubPort, bundled: true, dir, lan })
    const requested = number('PORT', 3210)
    try { app = await start(requested) } catch (err) {
      if (!requested || !busy(err)) throw err
      app = await start(0)
    }
    const port = Number(new URL(app.url).port || 80)
    const info = { id, port, dyhubPort, lan }
    const stats = await fetch(url(dyhubPort) + '/api/stats', {
      redirect: 'error', signal: AbortSignal.timeout(4000),
    }).then(r => r.json())
    if (!Array.isArray(stats.rooms) || typeof stats.wsClients !== 'number' || !child.connected) {
      throw Error('DyHub 本机自检未通过。')
    }
    writeFileSync(stateFile, JSON.stringify(info))
    timer = setInterval(() => {
      try { if (readFileSync(stopFile, 'utf8') === id) stop() } catch { /* no stop request */ }
    }, 250)
    child.once('exit', () => {
      if (timer) {
        app.hubDown()
        console.error('DyHub 已退出，本站比赛仍在继续。请在结算后重启联动服务。')
      }
    })
    show(info)
    await stopped
  } finally {
    clearInterval(timer)
    timer = null
    await app?.close()
    if (child?.connected) {
      const exit = once(child, 'exit')
      const guard = setTimeout(() => child.kill(), 9000)
      child.disconnect()
      try { await exit } finally { clearTimeout(guard) }
    }
    writeFileSync(stateFile, '{}')
  }
}

async function main() {
  if (values.worker && process.send) {
    process.once('disconnect', () => {
      if (process.listenerCount('SIGTERM')) process.emit('SIGTERM')
      else process.exit(0)
    })
    return import(pathToFileURL(entry))
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const lock = await lockDirectory()
  if (!lock) return existing()
  try {
    if (values.stop) return console.log('本目录的联动服务未运行。')
    await run()
  } finally { lock.close() }
}

main().catch(err => {
  console.error('启动器提示', err.code || err.message)
  process.exitCode = 1
  if (process.connected) process.exit(1)
})
