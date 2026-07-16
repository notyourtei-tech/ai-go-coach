'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import ThemeToggle from './ThemeToggle'
import SettingsPanel from './SettingsPanel'
import {
  Gamepad2, Users, BookOpen, BarChart3, Menu, X, Sparkles, AlertTriangle, Swords, Target, Smartphone,
  UserPlus, MessageCircle, User,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import RankBadge from './RankBadge'

type InstallPrompt = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const NAV_ITEMS = [
  { href: '/play', label: '对弈', icon: Gamepad2 },
  { href: '/online', label: '联机', icon: Users },
  { href: '/players', label: '棋手', icon: Users },
  { href: '/practice', label: '练习', icon: BookOpen },
  { href: '/mistakes', label: '错题本', icon: AlertTriangle },
  { href: '/match', label: '匹配', icon: Target },
  { href: '/solver', label: '求解器', icon: Swords },
  { href: '/stats', label: '统计', icon: BarChart3 },
]

export default function Navbar() {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as InstallPrompt)
    }
    const onInstalled = () => setInstalled(true)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const handleInstall = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/80 backdrop-blur-lg supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        {/* Logo */}
        <Link href="/play" className="flex items-center gap-2.5 group">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 shadow-md group-hover:shadow-lg transition-shadow">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <span className="hidden sm:inline-block text-lg font-bold bg-gradient-to-r from-amber-600 to-amber-800 dark:from-amber-400 dark:to-amber-200 bg-clip-text text-transparent">
            Go Sensei AI
          </span>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + '/')
            return (
              <Link key={item.href} href={item.href}>
                <Button
                  variant={isActive ? 'secondary' : 'ghost'}
                  size="sm"
                  className={cn(
                    'gap-2 transition-all duration-200',
                    isActive && 'bg-accent text-accent-foreground font-medium'
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Button>
              </Link>
            )
          })}
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-1">
          {installPrompt && !installed && (
            <Button
              variant="ghost"
              size="icon"
              title="安装到主屏幕"
              onClick={handleInstall}
              className="text-amber-600 hover:text-amber-700 hover:bg-amber-100/60 dark:hover:bg-amber-900/20"
            >
              <Smartphone className="h-5 w-5" />
            </Button>
          )}
          <RankBadge className="hidden sm:inline-flex" />
          <ThemeToggle />
          <Link href="/friends" title="好友">
            <Button variant="ghost" size="icon" className="text-amber-600 hover:text-amber-700 hover:bg-amber-100/60 dark:hover:bg-amber-900/20">
              <UserPlus className="h-5 w-5" />
            </Button>
          </Link>
          <Link href="/messages" title="私信">
            <Button variant="ghost" size="icon" className="text-amber-600 hover:text-amber-700 hover:bg-amber-100/60 dark:hover:bg-amber-900/20">
              <MessageCircle className="h-5 w-5" />
            </Button>
          </Link>
          <Link href="/profile/me" title="我的主页">
            <Button variant="ghost" size="icon" className="text-amber-600 hover:text-amber-700 hover:bg-amber-100/60 dark:hover:bg-amber-900/20">
              <User className="h-5 w-5" />
            </Button>
          </Link>
          <SettingsPanel />
          
          {/* Mobile menu button */}
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>

      {/* Mobile Nav */}
      {mobileOpen && (
        <nav className="md:hidden border-t bg-background animate-slide-down">
          <div className="container mx-auto px-4 py-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href + '/')
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-accent text-accent-foreground'
                      : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                  )}
                >
                  <item.icon className="h-5 w-5" />
                  {item.label}
                </Link>
              )
            })}
          </div>
        </nav>
      )}
    </header>
  )
}
