'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, User, Loader2, MapPin, Link2, FileText, Trophy, Swords, UserPlus, Check, X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import RankBadge from '@/components/RankBadge'
import Avatar from '@/components/Avatar'

interface PublicGame {
  id: string
  boardSize: number
  komi: number
  rules: string
  result: string | null
  winner: string | null
  mode: string
  createdAt: string
  _count: { moves: number }
}

interface PublicProfile {
  id: string
  name: string | null
  username: string | null
  avatar: string | null
  level: number
  totalGames: number
  winRate: number
  bio: string | null
  location: string | null
  website: string | null
  createdAt: string
  friendship?: { isFriend: boolean; outgoing: { id: string; status: string } | null }
}

export default function UserProfilePage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const [games, setGames] = useState<PublicGame[]>([])
  const [solved, setSolved] = useState(0)
  const [loading, setLoading] = useState(true)
  const [friendAction, setFriendAction] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const [p, g] = await Promise.all([
      fetch(`/api/users/${params.id}`).then((r) => r.json()),
      fetch(`/api/users/${params.id}`).then((r) => r.json()),
    ])
    if (p.error) {
      if (p.error === 'User not found') router.push('/friends')
      setLoading(false)
      return
    }
    setProfile(p.user)
    setGames(g.recentGames || [])
    setSolved(g.solvedProblems || 0)
    setLoading(false)
  }, [params.id, router])

  useEffect(() => {
    const run = async () => { await load() }
    run()
  }, [params.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function friendOp(op: 'add' | 'accept' | 'reject' | 'remove') {
    setFriendAction(true)
    try {
      if (op === 'add') {
        await fetch('/api/friends', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ friendId: params.id }),
        })
      } else {
        await fetch(`/api/friends/${params.id}`, { method: 'DELETE' })
      }
      await load()
    } finally {
      setFriendAction(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-amber-600" />
      </div>
    )
  }
  if (!profile) return null

  const rel = profile.friendship
  const isFriend = rel?.isFriend
  const outgoing = rel?.outgoing

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-3xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-4">
          <Button onClick={() => router.back()} variant="outline" size="sm" className="shrink-0">
            <ArrowLeft className="w-4 h-4 mr-2" />返回
          </Button>
          <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2">
            <User className="w-7 h-7 text-amber-600" />棋手主页
          </h1>
        </div>

        <Card className="mb-6 animate-slide-up">
          <CardContent className="py-6">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <Avatar src={profile.avatar} name={profile.name} className="h-20 w-20 rounded-2xl text-3xl shadow-md" />
              <div className="text-center sm:text-left flex-1">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <h2 className="text-2xl font-bold">{profile.name || '棋友'}</h2>
                  <RankBadge />
                </div>
                {profile.username && (
                  <div className="text-sm text-muted-foreground mt-0.5">@{profile.username}</div>
                )}
                <div className="text-sm text-muted-foreground mt-1 tabular-nums">
                  等级 {profile.level} · 已战 {profile.totalGames} 局
                  {profile.totalGames > 0 ? ` · 胜率 ${Math.round(profile.winRate * 100)}%` : ''}
                </div>
                {profile.bio && (
                  <p className="mt-3 text-sm text-foreground/80 whitespace-pre-wrap flex items-start gap-1.5 justify-center sm:justify-start">
                    <FileText className="w-3.5 h-3.5 mt-0.5 shrink-0 text-muted-foreground" />{profile.bio}
                  </p>
                )}
                {(profile.location || profile.website) && (
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground justify-center sm:justify-start">
                    {profile.location && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{profile.location}</span>}
                    {profile.website && (
                      <a href={profile.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-amber-600 hover:underline">
                        <Link2 className="w-3.5 h-3.5" />个人链接
                      </a>
                    )}
                  </div>
                )}
              </div>
              <div className="shrink-0">
                {isFriend ? (
                  <div className="flex flex-col gap-2">
                    <Button variant="secondary" size="sm" disabled>
                      <Check className="w-4 h-4 mr-1.5" />已是好友
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => friendOp('remove')} disabled={friendAction}>
                      <X className="w-4 h-4 mr-1.5" />删除好友
                    </Button>
                  </div>
                ) : outgoing ? (
                  <Button variant="outline" size="sm" disabled>
                    {outgoing.status === 'pending' ? '请求已发送' : '—'}
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => friendOp('add')} disabled={friendAction} className="bg-amber-600 hover:bg-amber-700">
                    <UserPlus className="w-4 h-4 mr-1.5" />加为好友
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
          <Card><CardContent className="py-4 text-center">
            <Trophy className="w-5 h-5 mx-auto text-amber-600 mb-1" />
            <div className="text-xl font-bold tabular-nums">{profile.totalGames}</div>
            <div className="text-xs text-muted-foreground">总对局</div>
          </CardContent></Card>
          <Card><CardContent className="py-4 text-center">
            <Swords className="w-5 h-5 mx-auto text-emerald-600 mb-1" />
            <div className="text-xl font-bold tabular-nums">{Math.round(profile.winRate * 100)}%</div>
            <div className="text-xs text-muted-foreground">胜率</div>
          </CardContent></Card>
          <Card><CardContent className="py-4 text-center">
            <FileText className="w-5 h-5 mx-auto text-sky-600 mb-1" />
            <div className="text-xl font-bold tabular-nums">{solved}</div>
            <div className="text-xs text-muted-foreground">已解习题</div>
          </CardContent></Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">最近对局</CardTitle>
            <CardDescription>公开战绩</CardDescription>
          </CardHeader>
          <CardContent>
            {games.length === 0 ? (
              <p className="text-sm text-muted-foreground">还没有对局记录</p>
            ) : (
              <div className="space-y-2">
                {games.map((g) => (
                  <Link key={g.id} href={`/analysis/${g.id}`} className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/50 transition-colors">
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-medium">{g.boardSize}路</span>
                      <span className="text-xs text-muted-foreground">{g._count.moves} 手</span>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold">{g.result || '进行中'}</div>
                      <div className="text-xs text-muted-foreground">{new Date(g.createdAt).toLocaleDateString('zh-CN')}</div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
