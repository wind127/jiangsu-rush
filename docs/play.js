import { localServer, randomId, store, post, connect } from './lib/client.js'
import { choosePlace, drawRanks, powerButtons, el, $ } from './lib/widgets.js'
import { places } from './lib/places.js'
import { powers } from './lib/rules.js'
import { icons } from './lib/icons.js'
import { timecode } from './lib/paint.js'

icons()
const viewer = store.get('viewer') || randomId()
store.set('viewer', viewer)
let room = location.hash.slice(1)
try {
  if (room) {
    sessionStorage.setItem('room', room)
    history.replaceState(null, '', location.pathname)
  } else room = sessionStorage.getItem('room') || ''
} catch { /* a restricted browser can still play in the current page */ }

let state, player, stage, busy = false, selecting = true, online = false, blockedUntil = 0
const invite = { 'X-Room': room }
const keys = powerButtons($('#powerButtons'), p => play(p.label), true)
keys[0].remove()
for (let i = 0; i < 6; i++) $('#charge').append(el('i'))
$('#cheer').onclick = () => play('加油')
$('#change').onclick = () => { selecting = !selecting; renderPlayer() }

function problem(title, detail) {
  $('#content').hidden = true
  $('#watch').hidden = true
  $('#problem').hidden = false
  $('#problem').replaceChildren(el('h2', '', title), el('p', '', detail))
}

function message(text, error = false) {
  $('#reply').classList.toggle('error', error)
  $('#reply').textContent = text
}

function renderPlayer() {
  const t = state.teams.findIndex(t => t.id === player?.team)
  const running = state.status === 'running'
  const choose = selecting || !player
  $('#change').hidden = !player || !running
  $('#change').textContent = selecting ? '取消' : '换队'
  $('#myTeam').textContent = choose && running ? '选择你的家乡' :
    player ? places.get(player.team).label + (t < 0 ? ' · 已助力' : ' · 第 ' + (t + 1) + ' 名 · ' + state.teams[t].meters + ' 米') :
      state.status === 'paused' ? '比赛暂停，等主持人继续' : '等待下一局'
  $('#pick').hidden = !running || !choose
  $('#boost').hidden = choose || !running
  if (choose) return
  $('#points').textContent = player.charge + '/6'
  Array.from($('#charge').children).forEach((node, i) => node.classList.toggle('filled', i < player.charge))
  const wait = !online || busy || performance.now() < blockedUntil
  $('#cheer').disabled = wait || !running
  keys.forEach((button, i) => {
    const cooling = powers[i].id === 'ice' && state.iceWait > 0
    button.disabled = wait || !running || cooling || powers[i].cost > player.charge
    if (powers[i].id === 'ice') button.lastElementChild.textContent = cooling ? Math.ceil(state.iceWait / 1000) + '秒' : '2 气'
  })
}

async function identify(round) {
  const answer = await post('me', { viewer, round }, invite)
  if (state.id !== round) return
  if (!answer.ok) return problem('无法加入', answer.message)
  player = answer.player
  selecting = !player
  $('#problem').hidden = true
  $('#content').hidden = false
  $('#watch').hidden = false
  renderPlayer()
}

async function play(text) {
  if (busy || !online || state.status !== 'running') return
  const round = state.id
  busy = true
  renderPlayer()
  const answer = await post('play', { text, id: randomId(), viewer, round }, invite)
  busy = false
  if (state.id !== round) return
  if (answer.ok) {
    player = answer.player
    selecting = false
    blockedUntil = performance.now() + 800
    setTimeout(renderPlayer, 810)
  }
  if (answer.wait) blockedUntil = performance.now() + answer.wait
  message(answer.message, !answer.ok)
  renderPlayer()
}

function receive(s, old) {
  state = s
  if (!old || s.id !== old.id) {
    player = null
    selecting = true
    blockedUntil = 0
    message('')
    $('#pick').replaceChildren(...choosePlace(s.scope, p => play('加' + p.label)))
    identify(s.id)
  }
  $('#summary').textContent = (s.demo ? '演示局' : s.scope === 'city' ? '城市赛' : '区县赛') +
    ' · ' + s.teams.length + ' 队 · ' + (s.status === 'running' ? '进行中' : s.status === 'paused' ? '暂停' : '已结束')
  $('#clock').textContent = timecode(s.duration - s.time)
  $('#clock').classList.toggle('urgent', s.duration - s.time < 10000)
  $('#boardTitle').textContent = s.status === 'finished' ? '最终排名' : '本局排名'
  $('#none').hidden = !!s.teams.length
  drawRanks($('#teams'), s.teams)
  renderPlayer()
  if (stage && $('#watchPanel').open) stage.update(s)
}

$('#watch').onclick = async () => {
  if (!stage) {
    const { Stage } = await import('./lib/stage.js')
    stage = new Stage($('.stage'))
  }
  stage.update(state)
  $('#watchPanel').showModal()
}
$('#dismiss').onclick = () => $('#watchPanel').close()
if (!localServer || !room) {
  problem('需要活动邀请', '请连接主持人所在的 Wi-Fi，扫描主持台「手机助力」中的二维码进入。')
} else {
  connect(receive, connected => {
    online = connected
    if (!online) problem('等待赛场重连', '请保持与主持人连接同一 Wi-Fi。')
    else if (state) identify(state.id)
  })
}
