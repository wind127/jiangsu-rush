import { mkdirSync, existsSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'

function install() {
  const [, , root, room, requested = '3210'] = process.argv
  const port = Number(requested)
  if (!root || !/^[1-9]\d{0,15}$/.test(room) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('用法　node adapters/install-blivechat.mjs <blivechat 目录> <真实房间号> [比赛端口]')
  }
  if (!existsSync(resolve(root, 'data'))) throw new Error('没有找到 data 目录，请先启动过一次 blivechat')
  try { import.meta.resolve('ws') } catch { throw new Error('先运行 npm ci --omit=dev --ignore-scripts') }
  const dir = resolve(root, 'data', 'plugins', 'jiangsu-rush')
  if (existsSync(dir)) throw new Error('该插件目录已存在，为防止覆盖，请先检查现有设置')
  const entry = JSON.stringify(new URL('./blivechat.mjs', import.meta.url).href)
  const options = JSON.stringify({ room, port })
  const manifest = {
    name: '苏乡冲顶', version: '1.0.0', author: 'Jiangsu Rush contributors',
    description: '将指定房间的比赛指令转发到本机苏乡冲顶。', run: 'node run.mjs', enabled: true,
  }
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'run.mjs'), 'import { boot } from ' + entry + '\nboot(' + options + ')\n', { flag: 'wx' })
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' })
  console.log('插件已写入 data/plugins/jiangsu-rush。请重启 blivechat，开启“通过服务器转发消息”。')
}

try { install() } catch (e) {
  console.error(e.code ? '安装失败，请检查目录和写入权限' : e.message)
  process.exitCode = 1
}
