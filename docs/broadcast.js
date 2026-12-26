import { Stage } from './lib/stage.js'
import { connect } from './lib/client.js'
import { places } from './lib/places.js'

const canvas = document.querySelector('canvas')
const stage = new Stage(canvas)
const alert = document.querySelector('.offline')
connect(state => {
  stage.update(state)
  const top = state.teams[0]
  canvas.setAttribute('aria-label', top ? '第一名 ' + places.get(top.id).label + ' ' + top.meters + ' 米' : '等待第一支队伍')
}, online => { alert.hidden = online })
stage.ready.catch(() => {
  alert.textContent = '赛场素材加载失败，请刷新页面'
  alert.hidden = false
})
