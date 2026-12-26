import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { networkInterfaces } from 'node:os'
import { timingSafeEqual } from 'node:crypto'

const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
}

export function assets(root, serverMode = true) {
  const files = new Map()
  function walk(dir, prefix) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
      const path = join(dir, entry.name)
      const url = prefix + '/' + entry.name
      if (entry.isDirectory()) walk(path, url)
      else if (entry.isFile() && Object.hasOwn(mime, extname(entry.name))) {
        const ext = extname(entry.name)
        const bytes = readFileSync(path)
        files.set(url, {
          mime: mime[ext],
          data: ext === '.html' && serverMode ? bytes.toString('utf8').replace('name="rush" content="static"', 'name="rush" content="server"') : bytes,
        })
      }
    }
  }
  walk(root, '')
  return files
}

export function privateIP(ip) {
  return /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip)
}

export function lanAddresses() {
  const ips = Object.values(networkInterfaces()).flat().filter(net =>
    !net.internal && net.family === 'IPv4' && privateIP(net.address))
  return [...new Set(ips.map(net => net.address))]
}

export function sameSecret(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function headers(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'")
}

export function json(res, code, object) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(object))
}

export function failure(res, status, error, message) {
  json(res, status, { ok: false, error, message })
}

export async function readJSON(req, res) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    failure(res, 415, 'type', '请发送 JSON')
    return
  }
  const chunks = []
  let bytes = 0
  try {
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > 4096) {
        failure(res, 413, 'too_large', '事件过长')
        return
      }
      chunks.push(chunk)
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch { /* respond without user input */ }
  failure(res, 400, 'json', '无法解析事件')
}

// Bounded per-address budget. Individual participants have a separate in-game cooldown.
export function limit() {
  const clients = new Map()
  return (key, now, max) => {
    let slot = clients.get(key)
    if (!slot || now - slot.since >= 1000) {
      if (clients.size >= 2048) {
        for (const [ip, bucket] of clients) if (now - bucket.since >= 1000) clients.delete(ip)
        if (clients.size >= 2048) return false
      }
      slot = { since: now, hits: 0 }
      clients.set(key, slot)
    }
    return ++slot.hits <= max
  }
}
