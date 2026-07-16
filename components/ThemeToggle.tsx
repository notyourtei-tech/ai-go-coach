'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Listener = () => void
const listeners = new Set<Listener>()
const notify = () => listeners.forEach((l) => l())

function subscribe(callback: () => void): () => void {
  listeners.add(callback)
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  mq.addEventListener('change', notify)
  return () => {
    listeners.delete(callback)
    mq.removeEventListener('change', notify)
  }
}

function getSnapshot(): boolean {
  const saved = localStorage.getItem('theme')
  return saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

// Must match the value the server renders so hydration is consistent.
function getServerSnapshot(): boolean {
  return false
}

export default function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  const toggle = () => {
    const next = !dark
    if (next) {
      document.documentElement.classList.add('dark')
      localStorage.setItem('theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('theme', 'light')
    }
    notify()
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      className="rounded-full transition-all duration-300 hover:bg-accent"
      aria-label="切换主题"
    >
      {dark ? <Sun className="h-[18px] w-[18px] transition-transform rotate-0 scale-100" />
           : <Moon className="h-[18px] w-[18px] transition-transform rotate-90 scale-100" />}
    </Button>
  )
}
