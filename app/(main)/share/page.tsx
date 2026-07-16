'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, Share2, Loader2, Gamepad2, Brain, ExternalLink,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import Avatar from '@/components/Avatar'

interface ShareItem {
  id: string
  kind: 'game' | 'problem'
  refId: string
  note: string | null
  createdAt: string
  from: { id: string; name: string | null; avatar: string | null }
  ref: Record<string, unknown> | null
}

export default function ShareInboxPage() {
  const router = useRouter()
  const [shares, setShares] = useState<ShareItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetch('/api/share')
      .then((r) => r.json())
      .then((d) => {
        if (active && !d.error) setShares(d.shares || [])
      })
      .finally(() => active && setLoading(false))
    return () => { active = false }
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
            <Share2 className="w-7 h-7 text-amber-600" />分享收件箱
          </h1>
        </div>

        {shares.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              还没有收到的分享。在对局详情或习题页点「分享给好友」试试！
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {shares.map((s) => {
              const isGame = s.kind === 'game'
              const title = isGame
                ? `${s.ref?.boardSize ?? ''}路对局`
                : `${s.ref?.question || '死活题'}`
              const href = isGame ? `/analysis/${s.refId}` : `/practice?problem=${s.refId}`
              return (
                <Card key={s.id} className="hover-lift transition-all">
                  <CardContent className="py-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white">
                        {isGame ? <Gamepad2 className="w-5 h-5" /> : <Brain className="w-5 h-5" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Avatar src={s.from.avatar} name={s.from.name} className="h-5 w-5 rounded-full text-[10px]" />
                          {s.from.name || '棋友'} 分享了一个{isGame ? '对局' : '死活题'}
                        </div>
                        <Link href={href} className="mt-1 block font-medium hover:text-amber-600 truncate">
                          {title}
                        </Link>
                        {s.note && <p className="mt-1 text-sm text-foreground/80">“{s.note}”</p>}
                        <Link href={href} className="mt-2 inline-flex items-center gap-1 text-xs text-amber-600 hover:underline">
                          查看 <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
