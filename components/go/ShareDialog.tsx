'use client'

import { useRef, useState } from 'react'
import { QRCode } from 'react-qr-code'
import { Share2, Copy, Download, X, Check } from 'lucide-react'

interface Props {
  open: boolean
  onClose: () => void
  url: string
  title?: string
}

export default function ShareDialog({ open, onClose, url, title }: Props) {
  const [copied, setCopied] = useState(false)
  const qrWrapRef = useRef<HTMLDivElement>(null)

  if (!open) return null

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // fallback for non-secure contexts
      const ta = document.createElement('textarea')
      ta.value = url
      document.body.appendChild(ta)
      ta.select()
      try {
        document.execCommand('copy')
      } catch {
        /* noop */
      }
      document.body.removeChild(ta)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const downloadQR = () => {
    const svg = qrWrapRef.current?.querySelector('svg')
    if (!svg) return
    const xml = new XMLSerializer().serializeToString(svg)
    const blob = new Blob([xml], { type: 'image/svg+xml' })
    const obj = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = obj
    a.download = 'share-qr.svg'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(obj)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-bold text-gray-800 dark:text-gray-100">
            <Share2 className="h-5 w-5 text-fuchsia-600" />
            分享棋谱
          </h3>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
            aria-label="关闭"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {title && <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">{title}</p>}

        <div className="mb-4 flex justify-center rounded-xl bg-white p-3">
          <div ref={qrWrapRef}>
            <QRCode value={url} size={160} bgColor="#ffffff" fgColor="#111827" level="M" />
          </div>
        </div>

        <p className="mb-1 text-xs font-medium text-gray-500">分享链接</p>
        <div className="mb-3 flex gap-2">
          <input
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-gray-50 px-2 py-1.5 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
          />
          <button
            onClick={copyLink}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-600"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? '已复制' : '复制'}
          </button>
        </div>

        <button
          onClick={downloadQR}
          className="flex w-full items-center justify-center gap-1 rounded-lg bg-gray-100 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200"
        >
          <Download className="h-4 w-4" /> 下载二维码
        </button>
      </div>
    </div>
  )
}
