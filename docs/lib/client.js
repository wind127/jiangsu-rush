import { Session } from './session.js'

export const localServer = document.querySelector('meta[name=rush]')?.content === 'server'
export const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  b => b.toString(16).padStart(2, '0')).join('')
export const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem('rush:' + key)) } catch { return null }
  },
  set(key, value) {
    try { localStorage.setItem('rush:' + key, JSON.stringify(value)) } catch { /* private browsing */ }
  },
}

export async function post(endpoint, data, headers = {}) {
  try {
    const r = await fetch('./api/' + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Rush': '1', ...headers },
      body: JSON.stringify(data), signal: AbortSignal.timeout(5000),
    })
    return await r.json()
  } catch {
    return { ok: false, error: 'network', message: '连接失败，请检查比赛服务是否仍在运行' }
  }
}

export function connect(onState, onStatus, onReady = () => {}) {
  let snapshot, session
  const push = state => {
    const old = snapshot
    snapshot = state
    onState(state, old)
  }
  if (localServer) {
    const stream = new EventSource('./api/stream')
    let opening = true
    stream.onopen = () => { opening = true; onStatus(true) }
    stream.onmessage = event => {
      push(JSON.parse(event.data))
      if (opening) { opening = false; onReady() }
    }
    stream.onerror = () => onStatus(false)
  } else {
    // GitHub Pages: same engine in one tab, no network service or fake backend.
    session = new Session({
      now: Math.floor(performance.now()), history: store.get('solo'),
      save: records => store.set('solo', records), prefix: randomId(),
    })
    onStatus(true)
    const tick = () => {
      session.tick(performance.now())
      push(session.snapshot())
    }
    queueMicrotask(() => { tick(); onReady() })
    setInterval(tick, 200)
  }

  async function send(route, data) {
    if (!snapshot) return { ok: false, message: '正在等待比赛连接' }
    const round = snapshot.id
    if (session) {
      session.tick(performance.now())
      if (round !== session.race.id) return { ok: false, message: '已换局，请重试' }
      const answer = route === 'control' ? session.command(data) :
        session.race.apply({ ...data, kind: 'chat' }, 'host', 'host')
      push(session.snapshot())
      return answer
    }
    return post(route, { ...data, round })
  }

  return {
    input: text => send('input', { id: randomId(), text }),
    control: data => send('control', data),
  }
}
