/**
 * Standalone realtime WebSocket server for online PvP Go games.
 *
 * Runs as an independent Node process (port 3001) alongside Next (3000).
 * Why separate: Next 16's Turbopack dev server does not expose a clean
 * custom-server hook for raw WebSocket upgrades, and bundling WS into the
 * Next runtime would conflict with its lifecycle. An independent process
 * keeps the realtime path simple and deployable (scale it separately).
 *
 * Protocol (JSON lines):
 *   client → server:
 *     { type: 'join',     roomId, token, boardSize, komi, rules }
 *     { type: 'move',     x, y, color }      // color: 'black' | 'white', x/y: -1..N-1 (pass if both -1)
 *     { type: 'chat',     text }              // in-room chat
 *     { type: 'resign',   color }
 *   server → client:
 *     { type: 'joined',   roomId, you: 'black'|'white', opponent, boardSize, komi, rules, moves:[] }
 *     { type: 'start',     opponent }          // both players present
 *     { type: 'move',     x, y, color, by }   // broadcast (by = sender color)
 *     { type: 'chat',     from, text }
 *     { type: 'opponent_left' }
 *     { type: 'game_over', result, winner, sgf }
 *     { type: 'error',    message }
 */
import { WebSocketServer, WebSocket } from 'ws'
import { createHash } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { GoRules } from '../lib/game/rules'
import { generateSGF } from '../lib/sgf/parser'
import { Player } from '../types/game'
import { reportError } from '../lib/observability/report'

const PORT = Number(process.env.WS_PORT || 3001)
const prisma = (() => {
  const adapter = new PrismaBetterSqlite3({ url: (process.env.DATABASE_URL || 'file:./prisma/dev.db').replace(/^file:/, '') })
  return new PrismaClient({ adapter })
})()

interface PlayerConn {
  ws: WebSocket
  userId: string
  color: Player | null
}

interface Room {
  id: string
  boardSize: number
  komi: number
  rules: string
  players: Map<string, PlayerConn> // userId → conn
  moves: { x: number; y: number; color: Player }[]
  rules_engine: GoRules
  started: boolean
  gameId: string | null
  createdAt: number
}

interface ClientMsg {
  type: 'join' | 'move' | 'chat' | 'resign'
  roomId?: string
  token?: string
  boardSize?: number
  komi?: number
  rules?: string
  x?: number
  y?: number
  color?: Player
  text?: string
}

const rooms = new Map<string, Room>()

function send(ws: WebSocket, obj: unknown) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj))
}

async function authToken(token: string | undefined): Promise<string | null> {
  if (!token) return null
  const id = token.startsWith('gs_')
    ? createHash('sha256').update(token).digest('hex')
    : token
  const session = await prisma.session.findUnique({ where: { id } })
  if (!session) return null
  if (session.expiresAt.getTime() < Date.now()) return null
  return session.userId
}

function otherColor(c: Player): Player {
  return c === 'black' ? 'white' : 'black'
}

function broadcast(room: Room, obj: unknown, exceptUserId?: string) {
  for (const p of room.players.values()) {
    if (exceptUserId && p.userId === exceptUserId) continue
    send(p.ws, obj)
  }
}

async function persistGame(room: Room, winner: Player | 'draw' | null, resigned: boolean) {
  try {
    const black = [...room.players.values()].find((p) => p.color === 'black')
    const white = [...room.players.values()].find((p) => p.color === 'white')
    const sgf = generateSGF(
      room.moves.map((m) => ({ x: m.x, y: m.y, color: m.color })),
      {
        boardSize: room.boardSize,
        komi: room.komi,
        rules: room.rules,
        blackPlayer: black?.userId || 'black',
        whitePlayer: white?.userId || 'white',
      },
    )
    const result = resigned
      ? `${winner === 'black' ? 'B' : 'W'}+R`
      : (winner === 'draw' ? 'Draw' : `${winner === 'black' ? 'B' : 'W'}+?`)

    // Attribute the game to both players; store one Game row per participant
    // so each sees it in their history. Black's row is the canonical one.
    const game = await prisma.game.create({
      data: {
        userId: black?.userId || 'default-user',
        opponent: white?.userId || 'white',
        boardSize: room.boardSize,
        komi: room.komi,
        rules: room.rules,
        result,
        winner: winner ?? undefined,
        mode: 'pvp-online',
        blackId: black?.userId,
        whiteId: white?.userId,
        roomId: room.id,
        sgfContent: sgf,
        duration: Math.floor((Date.now() - room.createdAt) / 1000),
      },
    })
    room.gameId = game.id

    // Move rows for replay.
    if (room.moves.length > 0) {
      await prisma.move.createMany({
        data: room.moves.map((m, i) => ({
          gameId: game.id,
          moveNumber: i + 1,
          x: m.x,
          y: m.y,
          color: m.color,
        })),
      })
    }

    // Mirror a second Game row for the white player's history.
    if (white?.userId && white.userId !== black?.userId) {
      const wg = await prisma.game.create({
        data: {
          userId: white.userId,
          opponent: black?.userId || 'black',
          boardSize: room.boardSize,
          komi: room.komi,
          rules: room.rules,
          result,
          winner: winner ?? undefined,
          mode: 'pvp-online',
          blackId: black?.userId,
          whiteId: white.userId,
          roomId: room.id,
          sgfContent: sgf,
          duration: Math.floor((Date.now() - room.createdAt) / 1000),
        },
      })
      await prisma.move.createMany({
        data: room.moves.map((m, i) => ({
          gameId: wg.id,
          moveNumber: i + 1,
          x: m.x,
          y: m.y,
          color: m.color,
        })),
      })
    }
  } catch (e) {
    reportError(e, { room: room.id })
  }
}

function startRoom(room: Room) {
  room.started = true
  for (const p of room.players.values()) {
    send(p.ws, {
      type: 'start',
      opponent: [...room.players.values()].find((o) => o.userId !== p.userId)?.userId || null,
      you: p.color,
    })
  }
}

const wss = new WebSocketServer({ port: PORT })

wss.on('connection', (ws) => {
  ws.on('message', async (raw) => {
    let msg: ClientMsg
    try { msg = JSON.parse(raw.toString()) as ClientMsg } catch { return send(ws, { type: 'error', message: 'bad json' }) }

    if (msg.type === 'join') {
      const userId = await authToken(msg.token)
      if (!userId) return send(ws, { type: 'error', message: 'unauthorized' })
      const roomId = msg.roomId
      if (!roomId) return send(ws, { type: 'error', message: 'roomId required' })

      let room = rooms.get(roomId)
      if (!room) {
        // First player creates the room with the requested settings.
        const boardSize = [9, 13, 19].includes(Number(msg.boardSize)) ? Number(msg.boardSize) : 19
        const komi = typeof msg.komi === 'number' && msg.komi >= 0 && msg.komi <= 20 ? msg.komi : 7.5
        const rules = msg.rules === 'japanese' ? 'japanese' : 'chinese'
        room = {
          id: roomId,
          boardSize, komi, rules,
          players: new Map(),
          moves: [],
          rules_engine: new GoRules(boardSize),
          started: false,
          gameId: null,
          createdAt: Date.now(),
        }
        rooms.set(roomId, room)
      }

      if (room.players.size >= 2) return send(ws, { type: 'error', message: 'room full' })
      if (room.players.has(userId)) return send(ws, { type: 'error', message: 'already joined' })

      const color: Player = room.players.size === 0 ? 'black' : 'white'
      room.players.set(userId, { ws, userId, color })

      send(ws, {
        type: 'joined',
        roomId: room.id,
        you: color,
        boardSize: room.boardSize,
        komi: room.komi,
        rules: room.rules,
        moves: room.moves,
        opponent: [...room.players.values()].find((o) => o.userId !== userId)?.userId || null,
      })

      if (room.players.size === 2) startRoom(room)
      return
    }

    // All other messages require an authenticated, joined player.
    // We locate the player by matching ws.
    let room: Room | undefined
    let me: PlayerConn | undefined
    for (const r of rooms.values()) {
      for (const p of r.players.values()) {
        if (p.ws === ws) { room = r; me = p; break }
      }
      if (room) break
    }
    if (!room || !me) return send(ws, { type: 'error', message: 'not in room' })

    if (msg.type === 'move') {
      if (!room.started) return send(ws, { type: 'error', message: 'waiting for opponent' })
      const x = Number(msg.x)
      const y = Number(msg.y)
      const color = msg.color as Player
      if (color !== me.color) return send(ws, { type: 'error', message: 'not your turn' })

      // Pass move.
      if (x === -1 && y === -1) {
        room.moves.push({ x: -1, y: -1, color })
        broadcast(room, { type: 'move', x: -1, y: -1, color, by: color })
        return
      }
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= room.boardSize || y >= room.boardSize) {
        return send(ws, { type: 'error', message: 'out of bounds' })
      }
      if (!room.rules_engine.isValidMove(x, y, color)) {
        return send(ws, { type: 'error', message: 'illegal move' })
      }
      room.rules_engine.placeStone(x, y, color)
      room.moves.push({ x, y, color })
      broadcast(room, { type: 'move', x, y, color, by: color })
      return
    }

    if (msg.type === 'chat') {
      const text = String(msg.text || '').slice(0, 500)
      if (!text) return
      broadcast(room, { type: 'chat', from: me.userId, text }, undefined)
      return
    }

    if (msg.type === 'resign') {
      if (!me.color) return send(ws, { type: 'error', message: 'not seated' })
      const winner = otherColor(me.color)
      await persistGame(room, winner, true)
      broadcast(room, { type: 'game_over', result: `${winner === 'black' ? 'B' : 'W'}+R`, winner, sgf: null })
      rooms.delete(room.id)
      return
    }
  })

  ws.on('close', () => {
    for (const room of rooms.values()) {
      for (const p of room.players.values()) {
        if (p.ws === ws) {
          room.players.delete(p.userId)
          broadcast(room, { type: 'opponent_left' })
          if (room.players.size === 0) rooms.delete(room.id)
          return
        }
      }
    }
  })
})

console.log(`[realtime] WebSocket server listening on :${PORT}`)
