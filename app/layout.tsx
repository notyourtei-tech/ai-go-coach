import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import Navbar from '@/components/Navbar'
import PWARegister from '@/components/PWARegister'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Go Sensei AI - 智能围棋教学平台',
  description: '通过AI导师模式系统性提升围棋水平。支持AI对弈、棋谱分析、专项练习、历史棋手模拟。',
  applicationName: 'Go Sensei AI',
  keywords: ['围棋', 'AI围棋', '围棋学习', '围棋教学', 'Go', 'Baduk', 'Weiqi'],
  authors: [{ name: 'Go Sensei AI' }],
  formatDetection: { telephone: false },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Go Sensei AI',
  },
  icons: {
    icon: '/icon-192.svg',
    apple: '/icon-192.svg',
  },
  openGraph: {
    title: 'Go Sensei AI - 智能围棋教学平台',
    description: '通过AI导师模式系统性提升围棋水平',
    type: 'website',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#b45309' },
    { media: '(prefers-color-scheme: dark)', color: '#111827' },
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className={`${inter.className} antialiased`}>
        <ErrorBoundary>
          <div className="relative flex min-h-screen flex-col">
            <Navbar />
            <main className="flex-1">
              {children}
            </main>
            <footer className="border-t py-4 text-center text-xs text-muted-foreground">
              Go Sensei AI © {new Date().getFullYear()} — 智能围棋教学平台
            </footer>
          </div>
        </ErrorBoundary>
        <PWARegister />
      </body>
    </html>
  )
}
