import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chirp } from '../docs/lib/widgets.js'

class Output {
  constructor() {
    this.currentTime = 0
    this.notes = 0
    this.destination = {}
  }
  async resume() { this.state = 'running' }
  async close() { this.state = 'closed' }
  createOscillator() {
    return { frequency: {}, connect: target => target, start: () => { this.notes++ }, stop() {} }
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }
  }
}

test('sound starts muted, toggles and never plays extra notes while muted', async () => {
  const device = new Output()
  const sound = chirp(class { constructor() { return device } })
  assert.equal(sound.enabled, false)
  assert.equal(await sound.toggle(), true)
  assert.equal(device.notes, 2)
  sound.play('boost')
  assert.equal(device.notes, 5)
  sound.play('end')
  assert.equal(device.notes, 10)
  assert.equal(await sound.toggle(), false)
  sound.play('boost')
  assert.equal(device.notes, 10)
})

test('an unavailable or denied audio context leaves the game muted and retryable', async () => {
  assert.equal(chirp(null).available, false)
  let denied = true
  const sound = chirp(class extends Output {
    async resume() {
      if (denied) throw new Error('Blocked')
      await super.resume()
    }
  })
  assert.equal(await sound.toggle(), null)
  assert.equal(sound.enabled, false)
  denied = false
  assert.equal(await sound.toggle(), true)
})

test('a stalled sound device times out, is released, and can be replaced', { timeout: 2000 }, async () => {
  let closes = 0
  const sound = chirp(class extends Output {
    resume() { return closes ? super.resume() : new Promise(() => {}) }
    async close() { closes++; await super.close() }
  }, 20)
  assert.equal(await sound.toggle(), null)
  assert.equal(closes, 1)
  assert.equal(sound.enabled, false)
  assert.equal(await sound.toggle(), true)
})
