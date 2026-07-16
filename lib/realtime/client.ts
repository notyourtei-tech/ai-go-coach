'use client'

export type RealtimeColor = 'black' | 'white'

export interface RealtimeMove { x: number; y: number; color: RealtimeColor }
export interface RealtimeChat { from: string; text: string }

export type RealtimeServerMessage =
  | { type: 'joined'; you: RealtimeColor; boardSize: number; komi: number; rules: string; moves: unknown[]; opponent: string | null }
  | { type: 'start'; opponent: string | null }
  | { type: 'move'; x: number; y: number; color: RealtimeColor }
  | { type: 'chat'; from: string; text: string }
  | { type: 'opponent_left' }
  | { type: 'game_over'; result: string; winner: RealtimeColor | null; sgf: string | null }
  | { type: 'error'; message: string }

type Handler = (msg: RealtimeServerMessage) => void

/**
 * Thin WebSocket client for the standalone realtime server (port 3001 by default,
 * configurable via NEXT_PUBLIC_WS_URL). Auto-reconnects with backoff.
 */
export class RealtimeClient {
  private ws: WebSocket | null = null
  private url: string
  private token: string
  private handlers = new Set<Handler>()
  private closed = false
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectDelay = 1000

  constructor(roomId: string, token: string) {
    this.token = token
    const base = process.env.NEXT_PUBLIC_WS_URL || `ws://${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}:3001`
    this.url = `${base}/?room=${encodeURIComponent(roomId)}`
  }

  onMessage(h: Handler) { this.handlers.add(h); return () => this.handlers.delete(h) }
  private emit(msg: RealtimeServerMessage) { this.handlers.forEach((h) => h(msg)) }

  connect() {
    this.closed = false
    try {
      this.ws = new WebSocket(this.url)
    } catch {
      this.scheduleReconnect()
      return
    }
    this.ws.onopen = () => { this.reconnectDelay = 1000 }
    this.ws.onmessage = (ev) => {
      try { this.emit(JSON.parse(ev.data) as RealtimeServerMessage) } catch { /* ignore */ }
    }
    this.ws.onclose = () => {
      if (!this.closed) this.scheduleReconnect()
    }
    this.ws.onerror = () => { this.ws?.close() }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, 10000)
      this.connect()
    }, this.reconnectDelay)
  }

  join(boardSize: number, komi: number, rules: string) {
    this.send({ type: 'join', roomId: this.roomId, token: this.token, boardSize, komi, rules })
  }

  move(x: number, y: number, color: RealtimeColor) {
    this.send({ type: 'move', x, y, color })
  }

  chat(text: string) {
    this.send({ type: 'chat', text })
  }

  resign(color: RealtimeColor) {
    this.send({ type: 'resign', color })
  }

  private send(obj: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj))
  }

  private get roomId(): string {
    const m = this.url.match(/room=([^&]+)/)
    return m ? decodeURIComponent(m[1]) : ''
  }

  close() {
    this.closed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.ws?.close()
  }
}
