'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, MessageSquare, Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import Avatar from '@/components/Avatar'

interface Conversation {
  peer: { id: string; name: string | null; avatar: string | null }
  last: { body: string; createdAt: string; fromId: string } | null
  unread: number
}

export default function MessagesPage() {
  const router = useRouter()
  const [convos, setConvos] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const refresh = () => {
      fetch('/api/messages')
        .then((r) => r.json())
        .then((d) => {
          if (active && !d.error) setConvos(d.conversations || [])
          if (active) setLoading(false)
        })
        .catch(() => { if (active) setLoading(false) })
    }
    refresh()
    const t = setInterval(refresh, 5000)
    return () => { active = false; clearInterval(t) }
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-amber-600" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-2xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-4">
          <Button onClick={() => router.back()} variant="outline" size="sm" className="shrink-0">
            <ArrowLeft className="w-4 h-4 mr-2" />返回
          </Button>
          <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2">
            <MessageSquare className="w-7 h-7 text-amber-600" />私信
          </h1>
        </div>

        {convos.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              还没有对话。去 <Link href="/friends" className="text-amber-600 hover:underline">好友列表</Link> 找朋友聊聊吧！
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {convos.map((c) => (
              <Link key={c.peer.id} href={`/messages/${c.peer.id}`}>
                <Card className="hover-lift transition-all">
                  <CardContent className="flex items-center gap-3 py-4">
                    <Avatar src={c.peer.avatar} name={c.peer.name} className="h-12 w-12 shrink-0 rounded-xl text-xl" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium truncate">{c.peer.name || '棋友'}</span>
                        {c.unread > 0 && (
                          <span className="rounded-full bg-amber-600 px-1.5 text-[10px] font-bold text-white">{c.unread}</span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground truncate">
                        {c.last ? (c.last.fromId === c.peer.id ? '' : '我: ') + c.last.body : '开始聊天…'}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
