// Build the opt-in, loopback-only DyHub component from pinned Git objects.
// Usage: node scripts/prepare-dyhub.mjs <local DyHub repo> <new output dir>
// Requires Git, npm and Node.js. Set npm_config_offline=true for a primed cache.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ref = '441276b6cd11262092c1a31868566c8fa4c74a23'
const [repo, target] = process.argv.slice(2)
assert.ok(repo && target, 'Usage: node scripts/prepare-dyhub.mjs <local DyHub repo> <new output dir>')
const out = resolve(target)
assert.ok(!existsSync(out), 'Use a new directory, never an installed copy of DyHub')
const patches = fileURLToPath(new URL('./dyhub/', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'jiangsu-dyhub-'))
const opts = { windowsHide: true, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 }
const upstream = file => execFileSync('git', ['-C', resolve(repo), '--no-replace-objects', 'cat-file', 'blob', ref + ':' + file], opts)
const write = (root, name, bytes) => {
  assert.match(name, /^(?!.*(?:^|\/)\.)[a-zA-Z0-9_@/.-]+$/)
  const dest = join(root, name)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, bytes, { flag: 'wx' })
}
const local = file => readFileSync(join(patches, file), 'utf8').replaceAll('\r\n', '\n')
const read = file => readFileSync(join(scratch, file))
const json = value => JSON.stringify(value, null, 2) + '\n'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

function npm() {
  if (process.env.npm_execpath?.endsWith('npm-cli.js')) return process.env.npm_execpath
  if (process.platform !== 'win32') return realpathSync(execFileSync('which', ['npm'], opts).trim())
  const path = execFileSync('where.exe', ['npm.cmd'], opts).split(/\r?\n/)[0]
  return join(dirname(path), 'node_modules/npm/bin/npm-cli.js')
}

// Only install from the upstream lockfile. No scripts or executables from
// package installation hooks are needed. TypeScript is also pinned there.
const pkg = JSON.parse(upstream('package.json'))
const lock = JSON.parse(upstream('package-lock.json'))
assert.equal(pkg.version, '0.3.1')
assert.equal(pkg.license, 'MIT')
for (const [name, entry] of Object.entries(lock.packages)) {
  if (!name) continue
  assert.ok(name.startsWith('node_modules/') && !name.includes('..'))
  assert.match(entry.resolved, /^https:\/\/registry\.npmmirror\.com\//)
  assert.match(entry.integrity, /^sha512-/)
}
write(scratch, 'package.json', json(pkg))
write(scratch, 'package-lock.json', json(lock))
write(scratch, 'tsconfig.json', upstream('tsconfig.json'))
execFileSync(process.execPath, [npm(), 'ci', '--ignore-scripts', '--no-bin-links', '--no-audit',
  '--no-fund', '--prefer-offline', '--registry=https://registry.npmjs.org', '--replace-registry-host=always'],
{ cwd: scratch, windowsHide: true, stdio: 'inherit' })

// Keep the event protocol and dispatcher. Build only browser reception,
// without any of the upstream control panel's write/export features.
const src = (name, text) => write(scratch, 'src/' + name + '.ts', text)
const original = name => upstream('src/' + name + '.ts')
function replaceOnce(text, start, end, replacement = '') {
  const index = text.indexOf(start)
  const limit = text.indexOf(end, index + start.length)
  assert.ok(index >= 0 && limit > index, 'Unexpected upstream source near ' + start)
  return text.slice(0, index) + replacement + text.slice(limit)
}
for (const name of ['types/events', 'pipeline/eventBus', 'pipeline/normalizer', 'pipeline/dedupe', 'proto/douyin.proto']) {
  src(name, original(name))
}
for (const file of ['index', 'guard', 'collector/browser', 'collector/collector']) {
  src(file, local(file.split('/').at(-1) + '.ts'))
}
const ws = original('dispatch/wsServer')
const constructor = "new WebSocketServer({ server: httpServer, path: '/ws' })"
assert.ok(ws.includes(constructor))
const existing = "info && info.status !== 'stopped'"
assert.ok(ws.includes(existing))
src('dispatch/wsServer', "import { localSocket } from '../guard.js'\n" + ws
  .replace(existing, "info && (info.status === 'connecting' || info.status === 'live')")
  .replace(constructor,
    "new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 4096, verifyClient: ({ req }: { req: import('node:http').IncomingMessage }) => localSocket(req) })"))

// Keep the HTML status parser, not the independent metadata HTTP client.
const statusFunction = original('collector/roomMeta').match(/export function parseRoomStatus\([^]*?\n}/)?.[0]
assert.ok(statusFunction)
src('collector/roomMeta', statusFunction + '\n')
let session = original('collector/liveSession')
session = replaceOnce(session, '  /** 页面播放器最近请求', '\n}')
session = replaceOnce(session, '/** 直播间弹幕输入框', 'export class LiveSession')
session = replaceOnce(session, '  /** 发送队列', '  constructor(')
session = replaceOnce(session, '  /**\n   * 以登录账号', '  stats()')
src('collector/liveSession', session)


execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json', '--sourceMap', 'false',
  '--removeComments', '--types', 'node', '--newLine', 'lf'], { cwd: scratch, windowsHide: true, stdio: 'inherit' })

const files = {}
function add(name, bytes) {
  write(out, name, bytes)
  files[name] = hash(bytes)
}
function paths(folder) {
  const root = join(scratch, folder)
  return readdirSync(root, { recursive: true }).map(name => name.replaceAll('\\', '/')).sort().filter(name => {
    const file = lstatSync(join(root, name))
    assert.ok(!file.isSymbolicLink())
    return file.isFile()
  })
}
mkdirSync(dirname(out), { recursive: true })
mkdirSync(out)
const info = { name: pkg.name, version: pkg.version, ref }
add('package.json', json({ ...info, private: true, license: pkg.license, type: 'module' }))
add('LICENSE', upstream('LICENSE'))
for (const file of paths('dist')) {
  assert.match(file, /^[a-zA-Z0-9/.-]+\.js$/)
  const code = read('dist/' + file)
  assert.doesNotMatch(code.toString('utf8'), /accountStore|sendChat|lightweightSession|cookie|screenShot|streamUrl|webhook/i)
  add('dist/' + file, code)
}
for (const ext of ['html', 'css', 'js']) add('dist/ui/dashboard.' + ext, local('dashboard.' + ext))

const notices = [
  'DyHub ' + pkg.version + ' (MIT) | https://github.com/ymstar/dyhub/tree/' + ref,
  'Modifications for Jiangsu Rush (MIT, see the application LICENSE)',
  'Only browser reception, the event pipeline and WebSocket dispatch are included.',
  'The dedicated profile, local-only dashboard, browser controls and request guards replace the upstream versions.',
  'No lightweight collector, signing assets, chat sending, cookie management, screen capture or forwarding API.',
  'GitHub source and build instructions at https://github.com/wind127/jiangsu-rush',
  '', 'Third-party packages and their licenses',
]
// Explicitly select the modules required at runtime. No tools, test files,
// browser binaries, signed URLs, old installations or user data.
const runtime = {
  long: /^(?:index\.js|umd\/(?:index\.js|package\.json))$/,
  pako: /^dist\/pako\.(?:mjs|cjs\.js)$/,
  'playwright-core': /^(?:index\.m?js|browsers\.json|lib\/(?:bootstrap|package|coreBundle|serverRegistry|utilsBundle)\.js|lib\/server\/chromium\/appIcon\.png)$/,
  protobufjs: /^(?:index\.js|src\/[\w/-]+\.js)$/,
  ws: /^(?:index\.js|wrapper\.mjs|lib\/[\w-]+\.js)$/,
}
for (const [name, include] of Object.entries(runtime)) {
  const folder = 'node_modules/' + name
  const metadata = JSON.parse(read(folder + '/package.json'))
  const entry = lock.packages[folder]
  assert.equal(metadata.name, name)
  assert.equal(metadata.version, entry.version)
  assert.ok(['MIT', 'Apache-2.0', 'BSD-3-Clause', '(MIT AND Zlib)'].includes(entry.license))
  for (const dep of Object.keys(metadata.dependencies ?? {})) assert.ok(Object.hasOwn(runtime, dep))
  for (const path of paths(folder)) {
    if (path !== 'package.json' && !/(?:^|\.)(?:LICENSE|NOTICE|ThirdPartyNotices\.txt)$/i.test(path) && !include.test(path)) continue
    const key = folder + '/' + path
    add(key, read(key))
  }
  assert.ok(files[folder + '/LICENSE'])
  if (name === 'pako') {
    const { sourcesContent } = JSON.parse(read(folder + '/dist/pako.mjs.map'))
    const credits = new Set(sourcesContent.map(text => text?.match(/^\/\/ \(C\)[^]*?source distribution\./)?.[0]).filter(Boolean))
    assert.ok(credits.size)
    add(folder + '/ZLIB-NOTICE.txt', [...credits].join('\n\n') + '\n')
  }
  notices.push(name + '@' + entry.version + '  ' + entry.license + '  ' + folder + '/LICENSE')
}
add('THIRD-PARTY.txt', notices.join('\n') + '\n')
write(out, 'manifest.json', json({ ...info, files }))
console.log('Verified DyHub ' + pkg.version + ' with ' + Object.keys(files).length + ' runtime files.')
