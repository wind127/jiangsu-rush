import { post } from './client.js'
import { icons } from './icons.js'
import { $ } from './widgets.js'

const labels = {
  idle: '未连接', connecting: '连接中', subscribed: '已订阅', receiving: '接收中',
  offline: '直播间离线', retrying: '重连中', error: '连接异常',
}

// The subscription belongs to this server, independent of the current round and dialog.
export function setupLiveDesk({ show, hostData, source }) {
  const entry = $('#bridge')
  const panel = $('#panel')
  const root = $('#liveSource').content.firstElementChild.cloneNode(true)
  const find = selector => root.querySelector(selector)
  const field = find('#dyRoom')
  const start = find('#dyConnect')
  const stop = find('#dyDisconnect')
  const notice = find('#dyError')
  const consoleLink = find('#dyConsole')
  const open = () => panel.open && root.isConnected
  let info, pending = false, timer, revision = 0
  icons(root)
  find('#bridgeGuide').href = source + '/blob/main/guide/INTEGRATIONS.md'

  function status(key, message) {
    const title = labels[key] || labels.error
    const pill = find('#dyStatus')
    if (pill.textContent !== title) pill.textContent = title
    pill.dataset.status = entry.dataset.status = key
    entry.title = '抖音直播间 · ' + title
    find('#dyMessage').textContent = message
  }

  function render(data) {
    info = data
    const { active, room, accepted, ignored, failed, bundled, port } = data
    const current = find('#dyCurrentRoom')
    current.hidden = !active
    current.textContent = active ? '房间 ' + room : ''
    status(data.status, data.message || (active && !data.hasEvents ? '等待直播间的首条互动。' : ''))
    find('#dyCounts').hidden = !active && !accepted && !ignored && !failed
    find('#dyAccepted').textContent = accepted
    find('#dyIgnored').textContent = ignored
    find('#dyFailed').textContent = failed
    find('#dyJoin').hidden = start.hidden = field.disabled = active
    stop.hidden = !active
    stop.disabled = false
    start.disabled = !!data.unavailable
    if (active) field.value = ''
    find('#dySetup').textContent = data.unavailable ? '内置 DyHub 已退出' :
      bundled ? '内置 DyHub 已启动' : active ? '外接本机 DyHub' : '请先启动本机 DyHub'
    find('#dySignIn').hidden = !bundled || !!data.unavailable
    consoleLink.href = 'http://127.0.0.1:' + Number(port) + '/'
    consoleLink.hidden = !!data.unavailable
  }

  function error(message = '') {
    notice.textContent = message
    notice.hidden = !message
  }

  function schedule() {
    clearTimeout(timer)
    if (open() || info?.active) timer = setTimeout(refresh, open() ? 1500 : 5000)
  }

  async function refresh() {
    if (pending) return
    const request = ++revision
    clearTimeout(timer)
    try {
      const response = await fetch('./api/dyhub', { signal: AbortSignal.timeout(4500) })
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (request === revision) render(data)
    } catch {
      if (request === revision) {
        status('error', '无法读取直播状态，请检查本机比赛服务。')
        start.disabled = true
      }
    }
    if (request === revision) schedule()
  }

  async function change(action) {
    if (pending || !info) return
    const joining = action === 'connect'
    const room = field.value.trim()
    if (joining && !room) {
      error('请输入房间号或直播间网址。')
      return field.focus()
    }
    // A slow read from before the click must never restore a stopped subscription.
    ++revision
    clearTimeout(timer)
    error()
    pending = start.disabled = stop.disabled = field.readOnly = true
    const result = await post('dyhub', joining ? { action, room } : { action })
    pending = start.disabled = stop.disabled = field.readOnly = false
    if (!result.ok) {
      error(result.message || '操作失败，请检查 DyHub 后重试。')
      if (joining && open()) field.focus()
      return refresh()
    }
    render(result)
    if (open()) (result.active ? stop : field).focus({ preventScroll: true })
    schedule()
  }

  field.oninput = () => error()
  find('#dyForm').onsubmit = event => {
    event.preventDefault()
    if (!start.disabled && !start.hidden) change('connect')
  }
  stop.onclick = () => change('disconnect')
  entry.onclick = async () => {
    error()
    show('直播接入', root)
    if (!info?.active) field.focus({ preventScroll: true })
    refresh()
    try {
      const { bridge, lan } = await hostData()
      find('#bridgeTip').textContent = bridge ? '本机事件接口已开启。只有正式局接收直播事件。' :
        '需要本机事件接口时，先结算比赛，再停止服务并重新启动。'
      find('#bridgeExample').textContent = bridge ? 'POST /api/events' : 'node server.mjs --bridge' + (lan ? ' --lan' : '')
    } catch {
      find('#bridgeTip').textContent = '无法读取本机接口状态。'
      find('#bridgeExample').textContent = ''
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
  if (new URLSearchParams(location.search).has('live')) entry.click()
  else refresh()

  return race => {
    const pick = race.scope === 'city' ? '加苏州' : '加昆山'
    find('#dyRace').textContent = race.demo ? '演示局不计分。连接后点「正式开赛」，先发「加昆山」选队。' :
      race.status === 'finished' ? '本局已结束。点「再开一局」后，观众需重新选队。' :
      race.status === 'paused' ? '比赛已暂停。继续比赛后，新的互动才会计分。' :
      '正式局进行中。先发「' + pick + '」选队，再发「加油」助力。'
  }
}
