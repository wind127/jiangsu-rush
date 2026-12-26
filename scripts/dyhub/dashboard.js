const element = id => document.getElementById(id)
const login = element('login')
const notice = element('status')
const labels = new Map(Object.entries({
  connecting: '连接中', live: '采集中', stopped: '已停采', closed: '已断开', error: '连接异常',
}))
const rows = new Map()
let busy = false, loading = false, offline = false, lastFetch = 0

async function perform(roomId) {
  if (busy) return
  busy = true
  notice.textContent = !roomId ? '正在打开抖音登录页…' : '正在停止采集…'
  try {
    const url = !roomId ? '/api/accounts/default/login' : '/api/rooms/' + roomId + '/disconnect'
    const response = await fetch(url, { method: 'POST', headers: { 'X-DyHub': '1' } })
    if (response.status === 409) return notice.textContent = '请先停采所有房间，确认专用登录窗口已关闭。'
    if (!response.ok) throw new Error()
    notice.textContent = !roomId ? '' : '已停止采集。'
  } catch {
    notice.textContent = '操作未完成，请检查本机服务和浏览器后重试。'
  } finally {
    busy = false
    refresh()
  }
}

function render({ rooms, loggingIn }) {
  element('empty').hidden = rooms.length > 0
  element('empty').textContent = '暂无房间，请从主持台连接。'
  for (const [id, row] of rows) {
    if (rooms.some(r => r.roomId === id)) continue
    row.remove()
    rows.delete(id)
  }
  for (const { roomId, status, msgCount } of rooms) {
    if (!rows.has(roomId)) {
      const row = document.createElement('li')
      const info = document.createElement('div')
      const label = document.createElement('strong')
      label.textContent = roomId
      info.append(label, document.createElement('small'))
      const stop = document.createElement('button')
      stop.textContent = '停止采集'
      stop.onclick = () => perform(roomId)
      row.append(info, stop)
      rows.set(roomId, row)
      element('rooms').append(row)
    }
    const row = rows.get(roomId)
    row.querySelector('small').textContent = (labels.get(status) ?? '等待状态') + ' · ' + msgCount + ' 条消息'
    row.querySelector('button').hidden = status === 'stopped'
  }
  login.disabled = loggingIn || rooms.some(room => room.status !== 'stopped')
  login.textContent = loggingIn ? '完成后请关闭登录窗口' : '打开抖音登录页'
}

async function refresh() {
  if (loading) return
  loading = true
  try {
    const response = await fetch('/api/stats', { signal: AbortSignal.timeout(4000) })
    if (!response.ok) throw new Error()
    render(await response.json())
    if (offline) notice.textContent = ''
    offline = false
    lastFetch = Date.now()
  } catch {
    offline = true
    login.disabled = true
    notice.textContent = '本机 DyHub 暂时不可用。请检查启动窗口。'
  } finally {
    loading = false
  }
}
login.onclick = () => perform()
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
setInterval(() => { if (!document.hidden && Date.now() - lastFetch >= 1200) refresh() }, 1800)
refresh()
