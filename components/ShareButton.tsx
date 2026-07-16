'use client'

import { useState, useEffect, useRef } from 'react'
import { Share2, Loader2, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Avatar from '@/components/Avatar'

interface Friend { id: string; name: string | null; avatar: string | null }

export default function ShareButton({
  kind,
  refId,
  label = '分享给好友',
}: {
  kind: 'game' | 'problem'
  refId: string
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [friends, setFriends] = useState<Friend[]>([])
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState<Set<string>>(new Set())
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    async function run() {
      setLoading(true)
      try {
        const r = await fetch('/api/friends')
        const d = await r.json()
        if (active && !d.error) setFriends(d.friends || [])
      } finally {
        if (active) setLoading(false)
      }
    }
    run()
    return () => { active = false }
  }, [open])

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  async function share(toId: string) {
    const res = await fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toId, kind, refId }),
    })
    if (res.ok) {
      setSent((s) => new Set(s).add(toId))
      setTimeout(() => setOpen(false), 800)
    }
  }

  return (
    <div className="relative inline-block" ref={ref}>
      <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>
        <Share2 className="w-4 h-4 mr-1.5" />{label}
      </Button>
      {open && (
        <div className="absolute z-50 mt-2 w-60 rounded-xl border bg-card shadow-lg p-2">
          {loading ? (
            <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-amber-600" /></div>
          ) : friends.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">还没有好友</p>
          ) : (
            <div className="max-h-64 overflow-y-auto space-y-1">
              {friends.map((f) => (
                <button
                  key={f.id}
                  onClick={() => share(f.id)}
                  disabled={sent.has(f.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted transition-colors disabled:opacity-60"
                >
                  <Avatar src={f.avatar} name={f.name} className="h-7 w-7 rounded-full text-xs" />
                  <span className="flex-1 truncate">{f.name || '棋友'}</span>
                  {sent.has(f.id) && <Check className="w-4 h-4 text-emerald-600" />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
