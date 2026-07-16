'use client'

import { useState, useEffect, useRef, useCallback, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, Loader2, Users, Send, Flag, Copy, Check,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import OnlineBoard from '@/components/go/OnlineBoard'
import { RealtimeClient, type RealtimeColor, type RealtimeServerMessage } from '@/lib/realtime/client'
import { CellValue } from '@/types/game'
import { getSessionToken } from '@/lib/security/session-client'

function emptyBoard(size: number): CellValue[][] {
  return Array.from({ length: size }, () => Array<CellValue>(size).fill(0))
}

function OnlinePlayInner() {
  const router = useRouter()
  const params = useSearchParams()
  const friendId = params.get('friend')

  const [boardSize, setBoardSize] = useState(19)
  const [komi, setKomi] = useState(7.5)
  const [rules, setRules] = useState<'chinese' | 'japanese'>('chinese')
  const [phase, setPhase] = useState<'setup' | 'waiting' | 'playing' | 'over'>('setup')
  const [roomId, setRoomId] = useState<string | null>(null)
  const [you, setYou] = useState<RealtimeColor | null>(null)
  const [board, setBoard] = useState<CellValue[][]>(emptyBoard(19))
  const [lastMove, setLastMove] = useState<{ x: number; y: number } | null>(null)
  const [turn, setTurn] = useState<RealtimeColor>('black')
  const [opponent, setOpponent] = useState<string | null>(null)
  const [chat, setChat] = useState<{ from: string; text: string }[]>([])
  const [input, setInput] = useState('')
  const [status, setStatus] = useState('')
  const [copied, setCopied] = useState(false)

  const clientRef = useRef<RealtimeClient | null>(null)

  const handleMsg = useCallback((msg: RealtimeServerMessage) => {
    switch (msg.type) {
      case 'joined':
        setYou(msg.you)
        setBoardSize(msg.boardSize)
        setKomi(msg.komi)
        setRules(msg.rules === 'japanese' ? 'japanese' : 'chinese')
        setBoard(emptyBoard(msg.boardSize))
        setOpponent(msg.opponent)
        setStatus(msg.opponent ? '对手已加入，对局开始！' : '等待对手加入…')
        setPhase(msg.opponent ? 'playing' : 'waiting')
        break
      case 'start':
        setOpponent(msg.opponent)
        setPhase('playing')
        setStatus('对局开始！')
        break
      case 'move': {
        const color: CellValue = msg.color === 'black' ? 1 : 2
        setBoard((b) => {
          const nb = b.map((r) => [...r])
          if (msg.x >= 0 && msg.y >= 0) nb[msg.y][msg.x] = color
          return nb
        })
        setLastMove(msg.x >= 0 && msg.y >= 0 ? { x: msg.x, y: msg.y } : null)
        setTurn(msg.color === 'black' ? 'white' : 'black')
        break
      }
      case 'chat':
        setChat((c) => [...c, { from: msg.from, text: msg.text }])
        break
      case 'opponent_left':
        setStatus('对手离开了房间。')
        setPhase('over')
        break
      case 'game_over':
        setStatus(`对局结束：${msg.result}`)
        setPhase('over')
        if (msg.sgf == null && clientRef.current) {
          // Persisted server-side; redirect to history after a short delay.
          setTimeout(() => router.push('/games'), 2500)
        }
        break
      case 'error':
        setStatus(`错误：${msg.message}`)
        break
    }
  }, [router])

  useEffect(() => {
    return () => clientRef.current?.close()
  }, [])

  function createRoom() {
    const id = `r_${Math.random().toString(36).slice(2, 10)}`
    const token = getSessionToken()
    if (!token) { router.push('/login?from=/online'); return }
    const c = new RealtimeClient(id, token)
    c.onMessage(handleMsg)
    c.connect()
    c.join(boardSize, komi, rules)
    clientRef.current = c
    setRoomId(id)
    setPhase('waiting')
    setStatus('房间已创建，等待对手…')
    // If inviting a friend, send them the link via share.
    if (friendId) {
      fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toId: friendId, kind: 'game', refId: id, note: '邀请你下棋！' }),
      }).catch(() => {})
    }
  }

  function placeMove(x: number, y: number) {
    if (phase !== 'playing' || !you || turn !== you) return
    const color = you
    // local optimistic render
    setBoard((b) => {
      const nb = b.map((r) => [...r])
      nb[y][x] = color === 'black' ? 1 : 2
      return nb
    })
    setLastMove({ x, y })
    setTurn(you === 'black' ? 'white' : 'black')
    clientRef.current?.move(x, y, color)
  }

  function sendChat() {
    const t = input.trim()
    if (!t) return
    clientRef.current?.chat(t)
    setInput('')
  }

  function resign() {
    if (!you) return
    clientRef.current?.resign(you)
    setPhase('over')
  }

  function copyInvite() {
    if (!roomId) return
    const link = `${typeof window !== 'undefined' ? window.location.origin : ''}/online?room=${roomId}`
    navigator.clipboard?.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-4xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-4">
          <Button onClick={() => router.back()} variant="outline" size="sm" className="shrink-0">
            <ArrowLeft className="w-4 h-4 mr-2" />返回
          </Button>
          <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2">
            <Users className="w-7 h-7 text-amber-600" />联机对弈
          </h1>
        </div>

        {phase === 'setup' && (
          <Card className="animate-slide-up">
            <CardHeader>
              <CardTitle className="text-lg">创建房间</CardTitle>
              <CardDescription>生成房间链接，发给好友即可双人实时对弈</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-4">
                <div>
                  <div className="text-xs text-muted-foreground mb-1.5">棋盘</div>
                  <div className="flex gap-2">
                    {[9, 13, 19].map((s) => (
                      <button key={s} onClick={() => setBoardSize(s)}
                        className={`px-4 py-2 rounded-xl font-bold text-sm ${boardSize === s ? 'bg-primary text-primary-foreground' : 'border-2 border-dashed border-muted-foreground/30'}`}>
                        {s}路
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground mb-1.5">规则</div>
                  <div className="flex gap-2">
                    {(['chinese', 'japanese'] as const).map((r) => (
                      <button key={r} onClick={() => setRules(r)}
                        className={`px-4 py-2 rounded-xl font-bold text-sm ${rules === r ? 'bg-primary text-primary-foreground' : 'border-2 border-dashed border-muted-foreground/30'}`}>
                        {r === 'chinese' ? '中国规则' : '日本规则'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <Button onClick={createRoom} size="lg" className="w-full">
                <Users className="w-5 h-5 mr-2" />创建房间
              </Button>
              {friendId && (
                <p className="text-xs text-muted-foreground text-center">
                  将向该好友发送对弈邀请
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {phase !== 'setup' && (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
            {/* Board */}
            <Card>
              <CardContent className="py-4">
                <div className="mb-3 flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <span className={`w-3 h-3 rounded-full ${you === 'black' ? 'bg-black' : 'bg-white border'}`} />
                    你（{you === 'black' ? '黑' : '白'}）
                  </span>
                  <span className="text-muted-foreground">
                    {phase === 'playing'
                      ? (turn === you ? '轮到你落子' : '等待对手…')
                      : status}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={`w-3 h-3 rounded-full ${you === 'white' ? 'bg-black' : 'bg-white border'}`} />
                    对手
                  </span>
                </div>
                <OnlineBoard
                  size={boardSize}
                  board={board}
                  lastMove={lastMove}
                  disabled={phase !== 'playing' || turn !== you}
                  myTurn={phase === 'playing' && turn === you}
                  onMove={placeMove}
                />
                <div className="mt-3 flex gap-2 justify-center">
                  <Button variant="outline" size="sm" onClick={copyInvite}>
                    {copied ? <Check className="w-4 h-4 mr-1.5" /> : <Copy className="w-4 h-4 mr-1.5" />}
                    {copied ? '已复制' : '复制邀请链接'}
                  </Button>
                  <Button variant="destructive" size="sm" onClick={resign} disabled={phase === 'over'}>
                    <Flag className="w-4 h-4 mr-1.5" />认输
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Chat */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">对局聊天</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col h-[360px]">
                <div className="flex-1 overflow-y-auto space-y-2 mb-3">
                  {chat.length === 0 && <p className="text-xs text-muted-foreground text-center py-6">还没有消息</p>}
                  {chat.map((c, i) => (
                    <div key={i} className={`text-sm ${c.from === opponent ? '' : 'text-right'}`}>
                      <span className="inline-block rounded-lg bg-muted px-3 py-1.5">{c.text}</span>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendChat()}
                    placeholder="说点什么…"
                    maxLength={500}
                    className="flex-1 rounded-full border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <Button size="icon" onClick={sendChat}><Send className="w-4 h-4" /></Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {phase === 'waiting' && (
          <Card className="mt-4">
            <CardContent className="py-4 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-amber-600 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground mb-3">{status}</p>
              <Button variant="outline" size="sm" onClick={copyInvite}>
                {copied ? <Check className="w-4 h-4 mr-1.5" /> : <Copy className="w-4 h-4 mr-1.5" />}
                {copied ? '已复制邀请链接' : '复制邀请链接发给好友'}
              </Button>
            </CardContent>
          </Card>
        )}

        {phase === 'over' && (
          <div className="mt-4 text-center">
            <Link href="/games">
              <Button variant="outline">查看对局记录</Button>
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}

export default function OnlinePlayPage() {
  return (
    <Suspense fallback={null}>
      <OnlinePlayInner />
    </Suspense>
  )
}
