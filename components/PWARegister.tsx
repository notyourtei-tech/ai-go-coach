'use client'

import { useEffect } from 'react'

// Registers the service worker for offline support (production only).
//
// In development we NEVER register a SW and actively unregister any that a
// previous session installed, then clear its caches. A stale SW that serves
// cached /_next/static chunks (which change on every dev/HMR rebuild) will feed
// the page mismatched JS, breaking hydration and leaving a blank/white screen.
export default function PWARegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!('serviceWorker' in navigator)) return

    // Dev / non-production: heal any previously-installed SW and bail out.
    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister())
      }).catch(() => {})
      if ('caches' in window) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {})
      }
      return
    }

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing
            if (!installing) return
            installing.addEventListener('statechange', () => {
              // A new SW is ready and an old one is controlling → activate immediately.
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                installing.postMessage('SKIP_WAITING')
              }
            })
          })
        })
        .catch(() => {
          /* registration is best-effort */
        })
    }

    if (document.readyState === 'complete') register()
    else window.addEventListener('load', register, { once: true })

    return () => window.removeEventListener('load', register)
  }, [])

  return null
}
