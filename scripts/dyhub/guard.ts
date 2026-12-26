import type { IncomingMessage } from 'node:http'

// Only the setup document may be opened from the game on a different port.
// Node's built-in WebSocket sends neither Origin nor Sec-Fetch-Site.
export function localRequest(req: IncomingMessage, allowEntry = false) {
  const { headers: h, socket } = req
  const authority = '127.0.0.1:' + socket.localPort
  if (socket.remoteAddress !== '127.0.0.1' || h.host !== authority) return false
  if (allowEntry && req.method === 'GET' && req.url === '/' &&
      h['sec-fetch-mode'] === 'navigate' && h['sec-fetch-dest'] === 'document') return true
  if (h.origin !== undefined && h.origin !== 'http://' + authority) return false
  return h['sec-fetch-site'] === undefined || h['sec-fetch-site'] === 'same-origin'
}

export function validRoom(id: string) {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id) && !/^0+$/.test(id)
}

export function localSocket(req: IncomingMessage) {
  if (!localRequest(req) || !req.url?.startsWith('/ws?')) return false
  const params = new URLSearchParams(req.url.slice(4))
  return params.getAll('roomId').length === 1 && validRoom(params.get('roomId') ?? '')
}
