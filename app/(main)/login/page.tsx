'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Sparkles, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  function validate(): string | null {
    if (!EMAIL_RE.test(email.trim())) return '请输入有效的邮箱地址'
    if (mode === 'register') {
      if (password.length < 8) return '密码至少 8 位'
      if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
        return '密码需同时包含字母和数字'
      }
    } else if (!password) {
      return '请输入密码'
    }
    return null
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const v = validate()
    if (v) {
      setError(v)
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'register' ? { email, password, name } : { email, password }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Request failed')
        return
      }
      router.push('/play')
      router.refresh()
    } catch {
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="container mx-auto flex min-h-[70vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 shadow-lg">
        <div className="mb-6 flex flex-col items-center gap-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 shadow">
            <Sparkles className="h-6 w-6 text-white" />
          </div>
          <h1 className="text-xl font-bold">{mode === 'login' ? '登录 Go Sensei AI' : '注册新账户'}</h1>
          <p className="text-sm text-muted-foreground">智能围棋教学平台</p>
        </div>

        <form onSubmit={submit} className="space-y-4" noValidate>
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-sm font-medium">昵称（可选）</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="棋友" maxLength={40} autoComplete="nickname" />
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium">邮箱</label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" inputMode="email" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">密码</label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少8位，含字母/数字/符号" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>
          )}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {mode === 'login' ? '登录' : '注册并登录'}
          </Button>
        </form>

        <div className="mt-4 text-center text-sm text-muted-foreground">
          {mode === 'login' ? (
            <span>还没有账户？ <button className="text-amber-600 hover:underline" onClick={() => setMode('register')}>立即注册</button></span>
          ) : (
            <span>已有账户？ <button className="text-amber-600 hover:underline" onClick={() => setMode('login')}>去登录</button></span>
          )}
        </div>
        <div className="mt-3 text-center">
          <Link href="/play" className="text-xs text-muted-foreground hover:underline">先随便玩玩（游客模式）</Link>
        </div>
      </div>
    </div>
  )
}
