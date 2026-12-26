import { connect, localServer } from './lib/client.js'
import { Stage } from './lib/stage.js'
import { timecode } from './lib/paint.js'
import { places } from './lib/places.js'
import { powers } from './lib/rules.js'
import { icons, icon } from './lib/icons.js'
import { $, el, btn, chirp, choosePlace, cityStandings, drawRanks, powerButtons, powerImage } from './lib/widgets.js'

icons()
const stage = new Stage($('.stage'))
const sound = chirp()
$('#sound').hidden = !sound.available
const obs = new URL('./stage.html', location.href).href
const panel = $('#panel')
const body = $('#panelBody')
const field = $('#comment')
const source = 'https://github.com/wind127/jiangsu-rush'
const official = localServer ? '正式开赛' : '单机开赛'
let state, player, rankScope = 'county', online = false, warning = ''
let timer, previousRanks = '', busy = false
const game = connect(receive, status, restore)
const powerKeys = powerButtons($('#powerButtons'), p => send(p.label))

new ResizeObserver(([{ contentRect }]) => {
  if (contentRect.height < 30) return
  const min = window.innerWidth < 901 ? 39 : window.innerHeight < 761 ? 36 : 42
  const rows = Math.max(1, Math.floor(contentRect.height / min))
  $('#ranking').style.setProperty('--rank-height', (contentRect.height / rows) + 'px')
}).observe($('#ranking'))

if (!localServer) {
  $('#environment').textContent = '在线试玩'
  for (const id of ['#copyOBS', '#mobile', '#bridge']) $(id).hidden = true
  $('#stageLink').innerHTML = icon('expand') + '全屏看比赛'
  $('#getApp').hidden = false
  $('#footnote').textContent = '在线试玩只在当前页面运行。手机同场、OBS 和直播接入请使用本机版。'
}
stage.ready.catch(() => alertBar('赛场素材加载失败，请检查网络后刷新。'))

function toast(message) {
  const bar = $('#toast')
  bar.textContent = message
  bar.hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => { bar.hidden = true }, 2800)
}
function alertBar(message) {
  $('#overlayMessage').textContent = message
  $('#overlayMessage').hidden = !message
}
function status(connected) {
  online = connected
  alertBar(online ? warning : '连接中断，正在重新连接本机比赛服务…')
  if (state) controls()
}
async function hostData() {
  const r = await fetch('./api/host', { signal: AbortSignal.timeout(4500) })
  if (!r.ok) throw new Error('无法读取本机设置')
  return r.json()
}
async function restore() {
  if (!localServer) return
  try {
    const info = await hostData()
    warning = info.warning
    if (warning) alertBar(warning)
    if (info.player && info.round === state?.id && state.status !== 'finished') {
      player = info.player
      if (field.value === '加昆山' && state.demo) field.value = ''
      field.placeholder = '正在助力' + places.get(player.team).label
      reply('正在助力' + places.get(player.team).label)
    }
  } catch { /* the event stream will retry on reconnect */ }
}
function reply(message, isError = false) {
  $('#reply').classList.toggle('error', isError)
  $('#reply').textContent = message
}

function show(title, ...children) {
  $('#panelTitle').textContent = title
  body.replaceChildren(...children)
  if (!panel.open) panel.showModal()
  panel.scrollTop = 0
}
$('#dismiss').onclick = () => panel.close()
panel.onclick = event => {
  const b = panel.getBoundingClientRect()
  if (event.target === panel && (event.clientX < b.left || event.clientX > b.right ||
    event.clientY < b.top || event.clientY > b.bottom)) panel.close()
}

function controls() {
  const closed = !online || state.status !== 'running'
  field.disabled = closed
  for (const b of [$('#send'), $('#selectPlace'), ...powerKeys]) b.disabled = busy || closed
  const frozen = powerKeys.find(b => b.dataset.power === 'ice')
  if (state.iceWait) frozen.disabled = true
  frozen.lastElementChild.textContent = state.iceWait ? Math.ceil(state.iceWait / 1000) + '秒冷却' : '冻 3 秒'
  $('#pause').disabled = !online
  $('#start').disabled = !online
}
function reset(s) {
  player = null
  rankScope = s.scope
  $('#rankSwitch').hidden = s.scope === 'city'
  $('#controlTitle').textContent = s.demo ? '模拟弹幕' : '主持人助力'
  field.placeholder = s.scope === 'city' ? '输入 加苏州' : '输入 加昆山'
  field.value = s.demo ? '加昆山' : ''
  reply('发「' + (s.scope === 'city' ? '加苏州' : '加昆山') + '」选队，然后点道具助力。')
  if (panel.open && !$('#fullRanks') && !$('.game-options') && !$('.instructions') && !$('.devices')) panel.close()
}

function receive(s, old) {
  state = s
  stage.update(s)
  if (old?.id !== s.id) reset(s)
  const end = s.status === 'finished'
  const paused = s.status === 'paused'
  const canStart = end || s.demo
  if (s.id !== old?.id || old?.status !== s.status) {
    $('#mode').textContent = end ? '已结算' : paused ? '已暂停' : s.demo ? '演示中' : localServer ? '比赛中' : '单机赛'
    $('#mode').classList.toggle('live', !s.demo && !end)
    $('#pause').hidden = end
    $('#pause').innerHTML = icon(paused ? 'play' : 'pause')
    $('#pause').title = paused ? '继续' : '暂停'
    $('#pause').setAttribute('aria-label', $('#pause').title)
    $('#start').classList.toggle('finish', !canStart)
    $('#start').innerHTML = icon(canStart ? 'flag' : 'trophy') + (s.demo ? official : end ? '再开一局' : '提前结算')
    if (end && old?.id === s.id) {
      sound.play('end')
      if (localServer) restore()
    }
    if (end) reply(s.teams.length ? '本局冠军 · ' + places.get(s.teams[0].id).label + '，共 ' + s.teams[0].meters + ' 米。' : '本局无人参赛，未记入战绩。')
  }
  $('#autoHint').hidden = !s.demo && s.repeat
  $('#stopRepeat').hidden = s.demo || !s.repeat
  $('#autoHint').textContent = s.demo ? '演示队伍会自动参赛' : '主持人道具不扣云气'
  $('#roundMeta').textContent = (s.scope === 'city' ? '城市赛' : '区县赛') + ' · ' + s.teams.length + ' 队 · ' + s.count + ' 次助力'
  $('#clock').textContent = timecode(s.duration - s.time)
  $('#clock').classList.toggle('urgent', s.duration - s.time <= 10000)
  if (s.nextIn !== null) reply('本局已结算，' + Math.ceil(s.nextIn / 1000) + ' 秒后开始下一局。')
  if (old?.id !== s.id || old?.teams[0]?.id !== s.teams[0]?.id || old?.status !== s.status) {
    $('.stage').setAttribute('aria-label', !s.teams.length ? '苏乡冲顶，暂无队伍' :
      '苏乡冲顶，' + places.get(s.teams[0].id).label + (end ? '夺冠' : '领先'))
  }
  controls()
  ranks()
}

function ranks() {
  const key = [state.id, rankScope, ...state.teams.map(t => t.id + '-' + t.meters)].join('/')
  if (key !== previousRanks) {
    const aggregate = state.scope === 'county' && rankScope === 'city'
    const teams = aggregate ? cityStandings(state.teams) : state.teams
    $('#empty').hidden = teams.length > 0
    $('#ranking').setAttribute('aria-label', aggregate ? '按城市汇总区县米数' : '本局名次')
    if (!previousRanks || previousRanks.split('/')[1] !== rankScope) {
      $('#ranking').replaceChildren()
      $('#ranking').scrollTop = 0
    }
    drawRanks($('#ranking'), teams, aggregate ? null : pick)
    previousRanks = key
    for (const b of $('#rankSwitch').children) b.setAttribute('aria-pressed', String(b.dataset.scope === rankScope))
  }
  if (panel.open && $('#fullRanks')) fullRanks()
}

for (const b of $('#rankSwitch').children) b.onclick = () => { rankScope = b.dataset.scope; ranks() }

function fullRanks() {
  const filter = $('#query').value.trim()
  const teams = state.teams.filter(t => {
    const p = places.get(t.id)
    return [p.label, p.name, places.get(p.city).name].join(' ').includes(filter)
  })
  drawRanks($('#fullRanks'), teams, null, state.teams)
  $('#noMatch').hidden = teams.length > 0
  const book = state.history
  const note = state.demo ? '演示局不会写入战绩。' : !book.best ? '完成第一局后，这里会显示本机纪录。' :
    '本机纪录  ' + places.get(book.best.id).label + ' ' + book.best.meters + ' 米 · ' +
    places.get(book.last).label + ' ' + book.streak + ' 连胜'
  $('#recordText').textContent = note
  $('#recent').textContent = !book.recent.length ? '' : '近 ' + book.recent.length + ' 局冠军（最近在前）　' +
    book.recent.map(r => places.get(r.id).label + ' ' + r.meters + ' 米').join('　')
}

$('#more').onclick = () => {
  const query = el('input')
  query.type = 'search'
  query.id = 'query'
  query.placeholder = '按队伍或城市找排名'
  query.setAttribute('aria-label', query.placeholder)
  query.oninput = fullRanks
  const list = el('ol', 'ranks')
  list.id = 'fullRanks'
  const empty = el('p', 'empty', '没找到参赛队伍')
  empty.id = 'noMatch'
  const book = el('p', 'history')
  book.id = 'recordText'
  const recent = el('p', 'sub')
  recent.id = 'recent'
  show('完整榜单与战绩', query, list, empty, book, recent)
  fullRanks()
}

function pick(place) {
  if (state.status !== 'running') return
  field.value = '加' + place.label
  panel.close()
  field.focus()
  reply('点击发送，给' + place.label + '助力 100 米。')
}
$('#selectPlace').onclick = () => {
  const [search, list] = choosePlace(state.scope, pick)
  show('选择家乡', search, list)
  search.focus()
}

async function send(text) {
  if (busy || !online || state?.status !== 'running') return
  busy = true
  controls()
  try {
    const isPower = powers.some(p => p.label === text)
    if (!player && isPower) {
      reply('先发一条「加地名」弹幕选队，如' + (state.scope === 'city' ? '加南京' : '加江宁') + '。', true)
      return
    }
    const round = state.id
    const result = await game.input(text)
    if (round !== state.id) return
    if (result.ok) {
      player = result.player
      sound.play(isPower ? 'boost' : 'ready')
      if (text === field.value.trim()) field.value = ''
      field.placeholder = '正在助力' + places.get(player.team).label
    }
    reply(result.message, !result.ok)
  } finally {
    busy = false
    controls()
  }
}
$('#sendForm').onsubmit = e => { e.preventDefault(); send(field.value.trim()) }

async function command(data) {
  const result = await game.control(data)
  if (result.ok) panel.close()
  else toast(result.message)
  return result
}
$('#pause').onclick = () => command({ action: state.status === 'paused' ? 'resume' : 'pause' })
$('#stopRepeat').onclick = () => command({ action: 'stopRepeat' })
$('#start').onclick = () => {
  if (!state) return
  if (state.status !== 'finished' && !state.demo) {
    show('提前结算', el('p', '', '按现在的米数结束本局。结算后不能继续，确定结束吗？'),
      btn('primary wide', '确认结算', () => command({ action: 'finish' })))
    return
  }
  show(official, $('#newGame').content.cloneNode(true))
  const options = $('.game-options')
  if (!state.demo) {
    options.elements.scope.value = state.scope
    options.elements.seconds.value = state.duration / 1000
    options.elements.repeat.checked = state.repeat
    $('#returnDemo').hidden = false
    $('#returnDemo').onclick = () => command({ action: 'demo' })
  }
  if (!localServer) $('#startTip').textContent = '在本页面从零开一局，用弹幕和道具轮流助力。刷新后回到演示。多人同场请用本机版。'
  options.onsubmit = e => {
    e.preventDefault()
    command({ action: 'start', scope: options.elements.scope.value, seconds: Number(options.elements.seconds.value),
      repeat: options.elements.repeat.checked })
  }
}

$('#help').onclick = () => {
  show('玩法说明', $('#instructions').content.cloneNode(true))
  for (const p of powers.slice(1)) {
    const row = el('div', 'power-row')
    row.append(powerImage(p), el('strong', '', p.label + ' · ' + p.cost + ' 气'), el('span', '', p.detail + '　' + p.hint))
    $('#powerList').append(row)
  }
}

$('#sound').onclick = async () => {
  $('#sound').disabled = true
  const enabled = await sound.toggle()
  $('#sound').disabled = false
  if (enabled === null) return toast('无法开启音效，请检查音频设备和浏览器权限。比赛可继续。')
  $('#sound').innerHTML = icon(enabled ? 'speaker' : 'mute') + '<span>' + (enabled ? '音效开' : '音效关') + '</span>'
  $('#sound').setAttribute('aria-label', enabled ? '关闭音效' : '开启音效')
  $('#sound').setAttribute('aria-pressed', String(enabled))
}

async function expand() {
  if (document.fullscreenElement) return document.exitFullscreen()
  try { await $('.screen').requestFullscreen() } catch { toast('此浏览器不支持全屏，可旋转屏幕观看') }
}
$('#expand').onclick = expand
$('#stageLink').onclick = localServer ? () => window.open(obs, '_blank', 'noopener') : expand
async function copy(value, success) {
  try {
    await navigator.clipboard.writeText(value)
    toast(success)
  } catch {
    const input = el('input')
    input.type = 'text'
    input.readOnly = true
    input.value = value
    show('请手动复制', input)
    input.select()
  }
}
$('#copyOBS').onclick = () => copy(obs, 'OBS 地址已复制，浏览器源设为 1080 × 1920')

function example(command) {
  const p = el('p')
  p.append(el('code', '', command))
  return p
}

$('#bridge').onclick = async () => {
  try {
    const { bridge } = await hostData()
    const link = el('a', 'link wide', '查看 B 站插件和事件接入指南')
    link.href = source + '/blob/main/guide/INTEGRATIONS.md'
    link.rel = 'noopener'
    link.target = '_blank'
    show('直播接入', el('p', '', bridge ? '本机事件接口已开启。只有正式局接收直播事件。' : '先在终端停止服务，再用以下命令启动本机事件接口。'),
      example(bridge ? 'POST /api/events' : 'node server.mjs --bridge'),
      el('p', 'sub', 'B 站可通过 blivechat 插件转发。其他平台需要有权限的事件源，复制 OBS 地址只会输出画面。'), link)
  } catch (e) { toast(e.message) }
}

$('#mobile').onclick = async () => {
  try {
    const { phones, lan } = await hostData()
    if (!lan) {
      show('手机同场助力', el('p', '', '电脑和手机连同一可信 Wi-Fi。在终端按 Ctrl+C 停止本机服务，再运行下方命令。刷新后点「手机助力」扫码。'),
        example('node server.mjs --lan'), el('p', 'sub', '重启会结束进行中的比赛。请先结算当前正式局。'))
      return
    }
    if (!phones.length) {
      show('手机同场助力', el('p', '', '没有找到可用的局域网 IPv4 地址。请接入家庭或活动 Wi-Fi，重新启动比赛服务。'))
      return
    }
    const { default: qr } = await import('./vendor/qrcodegen.js')
    const content = el('div', 'devices')
    const canvas = el('canvas')
    const select = el('select')
    select.setAttribute('aria-label', '选择局域网地址')
    phones.forEach((phone, i) => select.add(new Option(new URL(phone).host, String(i))))
    select.hidden = phones.length === 1
    select.onchange = () => {
      const code = qr.QrCode.encodeText(phones[select.value], qr.QrCode.Ecc.MEDIUM)
      const n = 8
      canvas.width = canvas.height = (code.size + 8) * n
      const c = canvas.getContext('2d')
      c.fillStyle = 'white'
      c.fillRect(0, 0, canvas.width, canvas.height)
      c.fillStyle = '#093937'
      for (let i = 0; i < code.size; i++) for (let j = 0; j < code.size; j++) {
        if (code.getModule(i, j)) c.fillRect((i + 4) * n, (j + 4) * n, n, n)
      }
    }
    select.onchange()
    content.append(canvas, select, btn('link', '复制邀请链接', () => copy(phones[select.value], '邀请链接已复制')))
    show('手机同场助力', el('p', '', '手机与电脑连接同一 Wi-Fi 后扫码。只把二维码和链接给现场参与者，重启服务后邀请失效。'), content)
  } catch { toast('无法生成邀请，请确认服务在线。') }
}
