'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, User, Loader2, Save, MapPin, Link2, FileText, Pencil, Upload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import RankBadge from '@/components/RankBadge'
import Avatar from '@/components/Avatar'
import { PRESET_AVATARS } from '@/lib/avatars'

interface ProfileData {
  id: string
  email: string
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
}

export default function MyProfilePage() {
  const router = useRouter()
  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [form, setForm] = useState({
    name: '', username: '', avatar: '', bio: '', location: '', website: '',
  })

  useEffect(() => {
    let active = true
    fetch('/api/user/me')
      .then((r) => r.json())
      .then((d) => {
        if (!active) return
        if (d.error) {
          if (d.error === 'Not authenticated') router.push('/login?from=/profile/me')
          return
        }
        setProfile(d)
        setForm({
          name: d.name || '', username: d.username || '', avatar: d.avatar || '', bio: d.bio || '',
          location: d.location || '', website: d.website || '',
        })
      })
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [router])

  async function uploadAvatar(file: File) {
    setUploading(true)
    setError(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/user/avatar', { method: 'POST', body: fd })
      const d = await res.json()
      if (!res.ok) { setError(d.error || '上传失败'); return }
      setForm((f) => ({ ...f, avatar: d.avatar }))
      setProfile((p) => (p ? { ...p, avatar: d.avatar } : p))
    } catch {
      setError('网络错误')
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/user/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const d = await res.json()
      if (!res.ok) {
        setError(d.error || '保存失败')
        return
      }
      setProfile((p) => (p ? { ...p, ...d } : p))
      setEditing(false)
    } catch {
      setError('网络错误')
    } finally {
      setSaving(false)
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 p-4">
      <div className="max-w-3xl mx-auto page-enter">
        <div className="mb-6 flex items-center gap-4">
          <Button onClick={() => router.back()} variant="outline" size="sm" className="shrink-0">
            <ArrowLeft className="w-4 h-4 mr-2" />返回
          </Button>
          <h1 className="text-3xl font-bold text-amber-900 dark:text-amber-100 flex items-center gap-2">
            <User className="w-7 h-7 text-amber-600" />我的主页
          </h1>
        </div>

        <Card className="mb-6 animate-slide-up">
          <CardContent className="py-6">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <Avatar src={profile.avatar} name={profile.name} className="h-24 w-24 rounded-2xl text-4xl shadow-md" />
              <div className="text-center sm:text-left flex-1">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <h2 className="text-2xl font-bold">{profile.name || '棋友'}</h2>
                  <RankBadge />
                </div>
                {profile.username && (
                  <div className="text-sm text-muted-foreground mt-0.5">@{profile.username}</div>
                )}
                <div className="text-sm text-muted-foreground mt-1 tabular-nums">
                  {profile.email} · 等级 {profile.level} · 已战 {profile.totalGames} 局
                  {profile.totalGames > 0 ? ` · 胜率 ${Math.round(profile.winRate * 100)}%` : ''}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  加入于 {new Date(profile.createdAt).toLocaleDateString('zh-CN')}
                </div>
                {profile.bio && !editing && (
                  <p className="mt-3 text-sm text-foreground/80 whitespace-pre-wrap">{profile.bio}</p>
                )}
                {(profile.location || profile.website) && !editing && (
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
              {!editing && (
                <Button onClick={() => setEditing(true)} variant="outline" size="sm" className="shrink-0">
                  <Pencil className="w-4 h-4 mr-1.5" />编辑资料
                </Button>
              )}
            </div>

            {editing && (
              <div className="mt-6 space-y-4 border-t pt-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">棋手ID（唯一，可改）</label>
                    <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.replace(/\s/g, '') })} placeholder="如 GoMaster2026" maxLength={20} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">昵称</label>
                    <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="棋友" maxLength={40} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-sm font-medium">头像</label>
                    <div className="flex items-center gap-4">
                      <Avatar src={form.avatar || profile.avatar} name={form.name || profile.name} className="h-16 w-16 rounded-2xl text-2xl" />
                      <div className="flex flex-col gap-2">
                        <label className="cursor-pointer">
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0]
                              if (f) uploadAvatar(f)
                              e.target.value = ''
                            }}
                          />
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-muted">
                            <Upload className="w-4 h-4" />{uploading ? '上传中…' : '上传图片'}
                          </span>
                        </label>
                        <span className="text-xs text-muted-foreground">或选一个预设头像 ↓</span>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {PRESET_AVATARS.map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => setForm({ ...form, avatar: a })}
                          className={`flex h-10 w-10 items-center justify-center rounded-xl text-xl border-2 transition-colors ${form.avatar === a ? 'border-amber-500' : 'border-transparent hover:border-amber-300'}`}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">所在地</label>
                    <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="北京" maxLength={60} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">个人链接</label>
                    <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://..." maxLength={200} />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" />个人简介</label>
                  <textarea
                    value={form.bio}
                    onChange={(e) => setForm({ ...form, bio: e.target.value })}
                    placeholder="介绍一下自己吧…"
                    maxLength={200}
                    rows={3}
                    className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  />
                </div>
                {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
                <div className="flex gap-2">
                  <Button onClick={save} disabled={saving}>
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}<Save className="w-4 h-4 mr-1.5" />保存
                  </Button>
                  <Button onClick={() => setEditing(false)} variant="ghost">取消</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link href="/friends">
            <Card className="hover-lift cursor-pointer transition-all">
              <CardContent className="py-5 text-center">
                <div className="text-2xl font-bold text-amber-700 dark:text-amber-300">好友</div>
                <div className="text-xs text-muted-foreground mt-1">管理好友与请求</div>
              </CardContent>
            </Card>
          </Link>
          <Link href="/messages">
            <Card className="hover-lift cursor-pointer transition-all">
              <CardContent className="py-5 text-center">
                <div className="text-2xl font-bold text-amber-700 dark:text-amber-300">私信</div>
                <div className="text-xs text-muted-foreground mt-1">与好友聊天</div>
              </CardContent>
            </Card>
          </Link>
          <Link href="/share">
            <Card className="hover-lift cursor-pointer transition-all">
              <CardContent className="py-5 text-center">
                <div className="text-2xl font-bold text-amber-700 dark:text-amber-300">分享</div>
                <div className="text-xs text-muted-foreground mt-1">收到的对局与习题</div>
              </CardContent>
            </Card>
          </Link>
        </div>
      </div>
    </div>
  )
}
