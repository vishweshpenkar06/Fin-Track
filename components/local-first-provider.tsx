'use client'

import { useEffect } from 'react'
import { flushLocalQueue, isLocalFirstEnabled } from '@/lib/local/local-first'

export default function LocalFirstProvider() {
  useEffect(() => {
    if (!isLocalFirstEnabled()) return

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((error) => {
        console.error('Service worker registration failed:', error)
      })
    }

    void flushLocalQueue()

    const handleOnline = () => {
      void flushLocalQueue()
    }

    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [])

  return null
}
