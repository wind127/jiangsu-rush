import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

export function records(dir, warn) {
  if (!dir) return { history: undefined, save() {} }
  const path = join(dir, 'scores.json')
  let history
  try {
    history = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') {
      warn('战绩文件无法读取，保留原文件，本次仅在内存中记录')
      return { history: undefined, save() {} }
    }
  }
  return {
    history,
    save(books) {
      try {
        mkdirSync(dir, { recursive: true, mode: 0o700 })
        const tmp = join(dir, 'scores-' + process.pid + '.tmp')
        writeFileSync(tmp, JSON.stringify(books, null, 2), { mode: 0o600 })
        renameSync(tmp, path)
      } catch {
        warn('战绩文件无法写入，本局战绩仅在内存中保留')
      }
    },
  }
}

export function bridgeKey(dir, create = false) {
  const path = join(dir, 'bridge.key')
  if (create) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    try {
      writeFileSync(path, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
  }
  const key = readFileSync(path, 'utf8').trim()
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('本机接入密钥格式有误')
  return key
}
