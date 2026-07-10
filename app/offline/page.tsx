'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { WifiOff, RefreshCw, Home } from 'lucide-react'

export default function OfflinePage() {
  const router = useRouter()
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="glass-card rounded-2xl max-w-md w-full p-8 text-center animate-scale-in">
        <div className="relative inline-flex items-center justify-center mb-5">
          <div className="absolute inset-0 rounded-full bg-muted/60 blur-2xl" />
          <div className="relative flex items-center justify-center w-16 h-16 rounded-2xl bg-muted">
            <WifiOff className="w-8 h-8 text-muted-foreground" />
          </div>
        </div>
        <h1 className="text-2xl font-extrabold mb-2">当前处于离线状态</h1>
        <p className="text-sm text-muted-foreground leading-relaxed mb-6">
          你访问过的页面已缓存，可继续使用。恢复网络后将自动加载最新内容。
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => router.refresh()}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <RefreshCw className="w-4 h-4" />
            重试
          </button>
          <Link
            href="/"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold border border-border hover:bg-muted transition-colors"
          >
            <Home className="w-4 h-4" />
            首页
          </Link>
        </div>
      </div>
    </div>
  )
}
