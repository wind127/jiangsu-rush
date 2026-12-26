// Single-profile, read-only session management for the portable build.
// A lost room stays closed until the host explicitly subscribes again.
import type { BrowserManager } from './browser.js'
import { LiveSession } from './liveSession.js'
import { validRoom } from '../guard.js'
import type { RawProtoMessage } from '../proto/douyin.proto.js'

type Status = 'connecting' | 'live' | 'closed' | 'error' | 'stopped'
export type RoomInfo = {
  roomId: string
  startedAt: number
  status: Status
  stats: ReturnType<LiveSession['stats']>
}

interface Options {
  browser: BrowserManager
  onMessage: (raw: RawProtoMessage, meta: { roomId: string, receivedAt: number }) => void
  onStatusChange: (roomId: string, status: Status) => void
  waitMs?: number
}

type Room = RoomInfo & { session?: LiveSession, closing?: Promise<void> }

export class Collector {
  private rooms = new Map<string, Room>()
  constructor(private options: Options) {}

  getRoomInfo(roomId: string): RoomInfo | null {
    const room = this.rooms.get(roomId)
    if (!room) return null
    const { startedAt, status } = room
    return { roomId, startedAt, status, stats: room.session?.stats() ?? room.stats }
  }

  getRooms() {
    return Array.from(this.rooms.keys(), id => this.getRoomInfo(id)!)
  }

  private active(room: Room) {
    return this.rooms.get(room.roomId) === room && (room.status === 'connecting' || room.status === 'live')
  }

  private report(room: Room, state: Status) {
    if (room.status === state) return
    room.status = state
    this.options.onStatusChange(room.roomId, state)
  }

  private async finish(room: Room, state: 'closed' | 'error' | 'stopped') {
    if (state !== 'stopped' && !this.active(room)) return
    this.report(room, state)
    if (room.session) {
      room.stats = room.session.stats()
      room.closing = room.session.stop().catch(() => {})
      room.session = undefined
    }
    await room.closing
  }

  async connect(roomId: string): Promise<RoomInfo> {
    if (!validRoom(roomId)) throw new Error('无效房号')
    const existing = this.rooms.get(roomId)
    if (existing && this.active(existing)) return this.getRoomInfo(roomId)!
    const room: Room = {
      roomId, startedAt: Date.now(), status: 'connecting', stats: { wsCount: 0, frameCount: 0, msgCount: 0 },
    }
    this.rooms.set(roomId, room)
    this.options.onStatusChange(roomId, 'connecting')
    try {
      const { page, cdp, navigate } = await this.options.browser.openRoom('https://live.douyin.com/' + roomId)
      if (!this.active(room)) {
        await page.close()
      } else {
        // All listeners must exist before navigation. The first event can
        // arrive before DOMContentLoaded and before the __connected packet.
        // A push frame alone does not prove the room is live. Reject the
        // entire pending batch on overflow, rather than scoring part of it.
        const pending: { raw: RawProtoMessage, receivedAt: number }[] = []
        let pendingBytes = 0
        const forward = (raw: RawProtoMessage, receivedAt: number) => {
          if (this.active(room)) this.options.onMessage(raw, { roomId, receivedAt })
        }
        const session = new LiveSession(roomId, page, cdp, {
          onMessage: raw => {
            if (!this.active(room)) return
            const receivedAt = Date.now()
            if (room.status === 'live') return forward(raw, receivedAt)
            pendingBytes += raw.payload.byteLength + 2 * (raw.method.length + raw.msgId.length)
            if (pending.length >= 512 || pendingBytes > 1024 * 1024) {
              pending.length = 0
              void this.finish(room, 'error')
              return
            }
            // Detach each view from the decoded frame's backing buffer.
            pending.push({ raw: { ...raw, payload: Uint8Array.from(raw.payload) }, receivedAt })
          },
          onError: () => { void this.finish(room, 'closed') },
        })
        room.session = session
        await navigate()
        if (this.active(room)) {
          const ready = session.waitForLive(this.options.waitMs ?? 30000).then(ok => {
            if (!this.active(room)) return
            if (!ok || session.status !== 'live') return this.finish(room, session.ended ? 'closed' : 'error')
            this.report(room, 'live')
            for (const { raw, receivedAt } of pending) forward(raw, receivedAt)
            pending.length = 0
          }).catch(() => this.finish(room, 'error'))
          if (session.status === 'live') await ready
        }
      }
    } catch {
      await this.finish(room, 'error')
    }
    return { roomId, status: room.status, startedAt: room.startedAt, stats: room.session?.stats() ?? room.stats }
  }

  async disconnect(roomId: string) {
    const room = this.rooms.get(roomId)
    if (room) await this.finish(room, 'stopped')
  }

  async disconnectAll() {
    await Promise.all([...this.rooms.keys()].map(roomId => this.disconnect(roomId)))
  }
}
