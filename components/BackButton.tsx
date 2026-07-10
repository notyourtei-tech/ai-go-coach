'use client'

import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { cn } from '@/lib/utils'

interface BackButtonProps {
  /** 跳转目标；不传则调用 router.back() */
  href?: string
  /** 自定义返回文案，默认“返回” */
  label?: string
  className?: string
  onClick?: () => void
}

/**
 * 高对比度返回按钮。
 * 使用实色底 + 深色文字，确保在浅色渐变背景与暗色模式下都清晰可读，
 * 解决“左上角返回按钮看不清”的问题。
 */
export default function BackButton({ href, label = '返回', className, onClick }: BackButtonProps) {
  const router = useRouter()

  const handle = () => {
    if (onClick) {
      onClick()
      return
    }
    if (href) {
      router.push(href)
    } else {
      router.back()
    }
  }

  return (
    <button
      type="button"
      onClick={handle}
      className={cn(
        'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold',
        'bg-white text-gray-900 shadow-md ring-1 ring-gray-300',
        'hover:bg-gray-100 hover:shadow-lg active:scale-[0.98]',
        'dark:bg-gray-800 dark:text-gray-50 dark:ring-gray-600 dark:hover:bg-gray-700',
        'transition-all duration-200 shrink-0',
        className
      )}
    >
      <ArrowLeft className="h-4 w-4 shrink-0" />
      {label}
    </button>
  )
}
