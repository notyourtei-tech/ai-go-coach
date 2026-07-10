'use client'

import { useEffect } from 'react'

// Registers the service worker for offline support. Network-first by design,
// so it never breaks the dev/HMR experience or serves stale navigations online.
export default function PWARegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!('serviceWorker' in navigator)) return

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
