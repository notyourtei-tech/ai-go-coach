'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, Users, UserPlus, Check, X, Search, Loader2, MessageSquare, UserX,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import Avatar from '@/components/Avatar'

interface Peer { id: string; name: string | null; username: string | null; avatar: string | null; level: number }
interface Incoming { id: string; user: Peer }
interface SearchUser extends Peer { bio: string | null }

export default function FriendsPage() {
  const router = useRouter()
  const [friends, setFriends] = useState<Peer[]>([])
  const [incoming, setIncoming] = useState<Incoming[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchUser[]>([])
  const [searching, setSearching] = useState(false)

  const load = useCallback(async () => {
    const r = await fetch('/api/friends')
    const d = await r.json()
    if (!d.error) {
      setFriends(d.friends || [])
      setIncoming(d.incoming || [])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    const run = async () => { await load() }
    run()
  }, [load])

  // Debounced user search.
  useEffect(() => {
    const q = query.trim()
    const t = setTimeout(async () => {
      if (q.length < 1) { setResults([]); setSearching(false); return }
      setSearching(true)
      const r = await fetch(`/api/users?q=${encodeURIComponent(q)}`)
      const d = await r.json()
      if (!d.error) setResults(d.users || [])
      setSearching(false)
    }, 300)
    return () => clearTimeout(t)
  }, [query])

  async function accept(id: string) {
    await fetch(`/api/friends/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'accept' }),
    })
    load()
  }
  async function reject(id: string) {
    await fetch(`/api/friends/${id}`, { method: 'DELETE' })
    load()
  }
  async function addFriend(friendId: string) {
    await fetch('/api/friends', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ friendId }),
    })
    setQuery('')
    setResults([])
    load()
  }
  async function removeFriend(friendId: string) {
    await fetch(`/api/friends/${friendId}`, { method: 'DELETE' })
    load()
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-amber-600" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-3xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-4">
          <Button onClick={() => router.back()} variant="outline" size="sm" className="shrink-0">
            <ArrowLeft className="w-4 h-4 mr-2" />返回
          </Button>
          <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2">
            <Users className="w-7 h-7 text-amber-600" />好友
          </h1>
        </div>

        {/* Search */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-amber-600" />添加好友
            </CardTitle>
            <CardDescription>按昵称或邮箱查找棋手</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="输入昵称或邮箱…"
                className="pl-9"
              />
            </div>
            {searching && <p className="text-xs text-muted-foreground">搜索中…</p>}
            {results.length > 0 && (
              <div className="space-y-2">
                {results.map((u) => (
                  <div key={u.id} className="flex items-center justify-between rounded-lg border p-3">
                    <div className="flex items-center gap-3">
                      <Avatar src={u.avatar} name={u.name} className="h-10 w-10 rounded-xl text-lg" />
                      <div>
                        <div className="text-sm font-medium">{u.name || '棋友'}</div>
                        <div className="text-xs text-muted-foreground">{u.username ? `@${u.username}` : `等级 ${u.level}`}</div>
                      </div>
                    </div>
                    <Button size="sm" onClick={() => addFriend(u.id)}>
                      <UserPlus className="w-4 h-4 mr-1.5" />添加
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Incoming requests */}
        {incoming.length > 0 && (
          <Card className="mb-6 border-amber-300/50">
            <CardHeader>
              <CardTitle className="text-lg">好友请求（{incoming.length}）</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {incoming.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-lg border p-3">
                  <Link href={`/profile/${r.user.id}`} className="flex items-center gap-3 hover:opacity-80">
                      <Avatar src={r.user.avatar} name={r.user.name} className="h-10 w-10 rounded-xl text-lg" />
                      <span className="text-sm font-medium">{r.user.name || '棋友'}{r.user.username ? ` · @${r.user.username}` : ''}</span>
                  </Link>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => accept(r.id)} className="bg-emerald-600 hover:bg-emerald-700">
                      <Check className="w-4 h-4 mr-1" />接受
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => reject(r.id)}>
                      <X className="w-4 h-4 mr-1" />拒绝
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Friends list */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">我的好友（{friends.length}）</CardTitle>
          </CardHeader>
          <CardContent>
            {friends.length === 0 ? (
              <p className="text-sm text-muted-foreground">还没有好友，去上面添加吧！</p>
            ) : (
              <div className="space-y-2">
                {friends.map((f) => (
                  <div key={f.id} className="flex items-center justify-between rounded-lg border p-3">
                    <Link href={`/profile/${f.id}`} className="flex items-center gap-3 hover:opacity-80">
                      <Avatar src={f.avatar} name={f.name} className="h-10 w-10 rounded-xl text-lg" />
                      <div>
                        <div className="text-sm font-medium">{f.name || '棋友'}</div>
                        <div className="text-xs text-muted-foreground">{f.username ? `@${f.username}` : `等级 ${f.level}`}</div>
                      </div>
                    </Link>
                    <div className="flex gap-2">
                      <Link href={`/messages/${f.id}`}>
                        <Button size="sm" variant="outline">
                          <MessageSquare className="w-4 h-4 mr-1.5" />私信
                        </Button>
                      </Link>
                      <Link href={`/online?friend=${f.id}`}>
                        <Button size="sm" variant="outline">
                          <UserPlus className="w-4 h-4 mr-1.5" />邀请对弈
                        </Button>
                      </Link>
                      <Button size="sm" variant="ghost" onClick={() => removeFriend(f.id)} title="删除好友">
                        <UserX className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
