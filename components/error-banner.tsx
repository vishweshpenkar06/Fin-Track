'use client'

import { AlertTriangle } from 'lucide-react'

export default function ErrorBanner({
  message,
  onRetry,
}: {
  message: string
  onRetry?: () => void
}) {
  return (
    <div className="card p-4 border-destructive/30 bg-destructive/10 flex flex-wrap items-center gap-3 text-sm text-destructive">
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="btn-secondary px-3 py-1 text-xs">
          Retry
        </button>
      )}
    </div>
  )
}
