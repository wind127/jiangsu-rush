// Smoke-test a fresh extraction. Do not subscribe, open a login window or
// send real messages. Occupied ports are created by this test itself.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

assert.equal(process.platform, 'win32', 'This check needs Windows x64')
assert.ok(process.argv[2], 'Pass a freshly extracted JiangsuRush directory')
const root = resolve(process.argv[2])
for (const file of ['runtime/node.exe', '直播联动.cmd', '停止联动.cmd', 'vendor/dyhub/manifest.json',
  '创建桌面快捷方式.cmd', 'JiangsuRush.ico', 'live.mjs']) {
  assert.ok(existsSync(join(root, file)), file)
}
const data = join(root, '.runtime/live')
assert.ok(!existsSync(data), 'Use a new extraction to keep existing games and accounts untouched')
const resolveState = () => {
  try { return JSON.parse(readFileSync(join(data, 'launcher.json'), 'utf8')) } catch { return {} }
}
const powershell = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0')
const env = {
  ...process.env, RUSH_NO_OPEN: '1',
  PATH: [join(process.env.SystemRoot, 'System32'), process.env.SystemRoot, powershell].join(';'),
}
const host = '127.0.0.1'
const local = n => 'http://' + host + ':' + n
const occupied = []
for (const key of ['PORT', 'DYHUB_PORT']) {
  const s = createServer(c => c.destroy())
  s.listen(0, host)
  await once(s, 'listening')
  occupied.push(s)
  env[key] = String(s.address().port)
}

function run(name, ...args) {
  return spawn(process.env.ComSpec, ['/d', '/c', name, ...args], { env, cwd: root, windowsHide: true, stdio: 'ignore' })
}
async function done(child) {
  if (child.exitCode !== null) return assert.equal(child.exitCode, 0)
  const [code] = await once(child, 'exit', { signal: AbortSignal.timeout(20000) })
  assert.equal(code, 0)
}
async function checkShortcut() {
  // Never write to the real desktop or ask Explorer to open a shortcut.
  const path = join(root, '苏乡冲顶.lnk')
  assert.ok(!existsSync(path), 'Expected a fresh extraction without a shortcut')
  await done(run('创建桌面快捷方式.cmd', '--here'))
  const original = readFileSync(path)
  const stamp = statSync(path, { bigint: true }).mtimeNs
  await done(run('创建桌面快捷方式.cmd', '--here'))
  assert.deepEqual(readFileSync(path), original)
  assert.equal(statSync(path, { bigint: true }).mtimeNs, stamp, 'Shortcut was rewritten')
  const script = `
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($env:RUSH_TEST_LINK)
    $link | Select-Object TargetPath,Arguments,WorkingDirectory,IconLocation,WindowStyle | ConvertTo-Json -Compress
  `
  const link = JSON.parse(execFileSync(join(powershell, 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
      cwd: root, env: { ...env, RUSH_TEST_LINK: path }, windowsHide: true, encoding: 'utf8', timeout: 20000,
    }))
  assert.equal(link.TargetPath.toLowerCase(), join(root, 'runtime/node.exe').toLowerCase())
  assert.equal(link.WorkingDirectory.toLowerCase(), root.toLowerCase())
  assert.equal(link.Arguments, '"' + join(root, 'live.mjs') + '" --open')
  assert.equal(link.IconLocation.replace(/,\s*0$/, ',0').toLowerCase(), join(root, 'JiangsuRush.ico,0').toLowerCase())
  assert.equal(link.WindowStyle, 7)
  return link
}
const check = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(4000), redirect: 'error' })
async function json(url) {
  const r = await check(url)
  assert.equal(r.status, 200)
  return r.json()
}
let browser, instance, state
try {
  const link = await checkShortcut()
  instance = run('直播联动.cmd')
  const until = performance.now() + 65000
  do {
    await delay(100)
    state = resolveState()
    if (state?.port && state.dyhubPort) break
    assert.equal(instance.exitCode, null, 'Launcher unexpectedly stopped')
  } while (performance.now() < until)
  assert.ok(state?.port && state.dyhubPort)
  assert.ok(!state.lan)
  assert.notEqual(state.port, Number(env.PORT))
  assert.notEqual(state.dyhubPort, Number(env.DYHUB_PORT))
  const desk = local(state.port), hub = local(state.dyhubPort)
  assert.ok((await json(desk + '/health')).ok)
  assert.equal((await json(desk + '/api/host')).bridge, false)
  const info = await json(desk + '/api/dyhub')
  assert.ok(info.bundled && !info.active && info.status === 'idle')
  assert.equal(info.port, state.dyhubPort)
  assert.equal((await check(desk + '/stage.html')).status, 200)
  const stats = await json(hub + '/api/stats')
  assert.deepEqual(stats.rooms, [])
  assert.equal(stats.wsClients, 0)
  assert.equal((await check(hub + '/api/stats', { headers: { Origin: 'https://example.org' } })).status, 403)
  assert.equal((await check(hub + '/api/webhooks')).status, 404)
  await done(run('直播联动.cmd'))
  assert.equal(resolveState().id, state.id)
  // Replay only the verified command line. RUSH_NO_OPEN suppresses the browser.
  const [, entry, flag] = /^"([^"]+)" (--open)$/.exec(link.Arguments)
  await done(spawn(link.TargetPath, [entry, flag], {
    cwd: link.WorkingDirectory, env, windowsHide: true, stdio: 'ignore',
  }))
  assert.equal(resolveState().id, state.id)
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ locale: 'zh-CN' })
  const outside = []
  await context.route('**/*', route => {
    if ([desk, hub].includes(new URL(route.request().url()).origin)) return route.continue()
    outside.push('unexpected request')
    return route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  await page.goto(desk + '/?live')
  await page.locator('#dyStatus[data-status=idle]').waitFor()
  await page.locator('#dySetup').filter({ hasText: '已启动' }).waitFor()
  assert.equal(await page.locator('#dyConsole').getAttribute('href'), hub + '/')
  const [control] = await Promise.all([context.waitForEvent('page'), page.click('#dyConsole')])
  await control.locator('#empty').filter({ hasText: '暂无房间' }).waitFor({ timeout: 10000 })
  assert.ok(await control.locator('#login').isEnabled())
  assert.equal(await page.inputValue('#dyRoom'), '')
  assert.deepEqual(outside, [])
  assert.equal((await json(hub + '/api/stats')).wsClients, 0)
  assert.ok(!existsSync(join(data, 'data/browser-profile')))
  await browser.close()
  browser = null
  await done(run('停止联动.cmd'))
  await done(instance)
  for (const url of [desk + '/health', hub + '/api/stats']) await assert.rejects(check(url))
  assert.ok(occupied.every(server => server.listening))
  console.log(JSON.stringify({ portable: true, noGlobalNode: true, originalPortsPreserved: true,
    shortcutVerified: true, shortcutUnchanged: true, duplicateLaunchReused: true, desk: true, stage: true, dashboard: true,
    activeRooms: 0, externalRequests: 0, bothStopped: true }, null, 2))
} finally {
  await browser?.close()
  if (instance && instance.exitCode === null && resolveState().id) {
    await done(run('停止联动.cmd')).catch(() => {})
  }
  if (instance?.exitCode === null) instance.kill()
  for (const s of occupied) s.close()
}
