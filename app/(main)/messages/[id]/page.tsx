'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Send, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Avatar from '@/components/Avatar'

interface Msg { id: string; fromId: string; body: string; createdAt: string; read: boolean }
interface Peer { id: string; name: string | null; avatar: string | null }

export default function ConversationPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const [peer, setPeer] = useState<Peer | null>(null)
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const isNearBottom = () => {
    const el = scrollRef.current
    if (!el) return true
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }

  const load = useCallback(async (initial = false) => {
    const r = await fetch(`/api/messages?peerId=${params.id}`)
    const d = await r.json()
    if (d.error) {
      if (d.error === 'Not friends' || d.error === 'User not found') router.push('/friends')
      if (initial) setLoading(false)
      return
    }
    setPeer(d.peer || { id: params.id, name: null, avatar: null })
    setMessages(d.messages || [])
    if (initial) setLoading(false)
    if (initial || isNearBottom()) {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
    }
  }, [params.id, router])

  // Poll for incoming messages so a friend's reply appears without us sending first.
  useEffect(() => {
    const t = setInterval(() => { void load() }, 3000)
    return () => clearInterval(t)
  }, [load])

  useEffect(() => {
    const run = async () => { await load(true) }
    run()
  }, [params.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    const text = input.trim()
    if (!text || sending) return
    setSending(true)
    setInput('')
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toId: params.id, body: text }),
      })
      if (res.ok) await load()
    } finally {
      setSending(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-amber-600" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 flex flex-col">
      {/* Header */}
      <div className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur-lg">
        <div className="container mx-auto flex h-16 max-w-2xl items-center gap-3 px-4">
          <Button onClick={() => router.back()} variant="ghost" size="icon" className="shrink-0">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <Avatar src={peer?.avatar} name={peer?.name} className="h-9 w-9 rounded-xl text-lg" />
          <div>
            <div className="font-medium">{peer?.name || '棋友'}</div>
            <div className="text-xs text-muted-foreground">好友</div>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="container mx-auto max-w-2xl space-y-3 p-4">
          {messages.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-10">还没有消息，打个招呼吧！</p>
          )}
          {messages.map((m) => {
            const mine = m.fromId === params.id ? false : true
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                  mine
                    ? 'bg-amber-600 text-white rounded-br-sm'
                    : 'bg-muted rounded-bl-sm'
                }`}>
                  {m.body}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Input */}
      <div className="sticky bottom-0 border-t bg-background/80 backdrop-blur-lg">
        <div className="container mx-auto flex max-w-2xl items-center gap-2 p-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && send()}
            placeholder="输入消息…"
            maxLength={2000}
            className="flex-1 rounded-full border border-input bg-background px-4 py-2.5 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button onClick={send} disabled={sending || !input.trim()} size="icon" className="rounded-full">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}
