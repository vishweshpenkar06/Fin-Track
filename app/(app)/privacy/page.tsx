'use client'

import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react'
import { deleteAllUserData } from '@/app/actions/settings'
import { getBackupData, restoreBackup } from '@/app/actions/backup'
import { decryptBackup, encryptBackup, envelopeToJson } from '@/lib/crypto/backup'
import {
  clearLocalData,
  countDeadLetterItems,
  discardDeadLetterItems,
  flushLocalQueue,
  getLastSyncStatus,
  isLocalFirstEnabled,
  setLocalFirstEnabled,
} from '@/lib/local/local-first'

export default function PrivacyPage() {
  const [localEnabled, setLocalEnabled] = useState(false)
  const [online, setOnline] = useState(true)
  const [passphrase, setPassphrase] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const [deadLetters, setDeadLetters] = useState(0)

  useEffect(() => {
    setLocalEnabled(isLocalFirstEnabled())
    setSyncMessage(getLastSyncStatus()?.message ?? null)
    void countDeadLetterItems().then(setDeadLetters)
    setOnline(navigator.onLine)
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const clearPassphrase = () => {
    setPassphrase('')
    setConfirm('')
  }

  const handleExport = async () => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (passphrase.length < 8) throw new Error('Use a passphrase of at least 8 characters.')
      if (passphrase !== confirm) throw new Error('Passphrases do not match.')

      const data = await getBackupData()
      const envelope = await encryptBackup(data, passphrase)
      const blob = new Blob([envelopeToJson(envelope)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `fintrack-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)

      clearPassphrase()
      setMessage('Encrypted backup downloaded. Keep the passphrase safe — it cannot be recovered.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup export failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleRestore = async (file: File) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (passphrase.length < 8) throw new Error('Enter the backup passphrase first.')
      const envelope: unknown = JSON.parse(await file.text())
      const data = await decryptBackup(envelope, passphrase)
      const result = await restoreBackup(data)
      clearPassphrase()
      setMessage(
        `Restored ${result.restored} records (${result.expenses} expenses, ${result.budgets} budgets, ${result.income} income, ${result.goals} goals).`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await deleteAllUserData()
      await clearLocalData()
      setConfirmDelete(false)
      setMessage('All financial data deleted from the server and this device.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <ShieldCheck className="w-8 h-8 text-primary" />
          Privacy & data
        </h1>
        <p className="text-muted mt-1">You control where your financial data lives.</p>
      </div>

      {error && (
        <div className="card p-4 border-destructive/30 bg-destructive/10 flex items-start gap-2 text-sm">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="card p-4 border-secondary/30 bg-secondary/10 flex items-start gap-2 text-sm">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      <div className="card p-6 space-y-4">
        <h2 className="text-lg font-semibold">How your data flows</h2>
        <ul className="text-sm text-muted space-y-2 list-disc pl-5">
          <li>Bank statements are parsed in memory. We never ask for or store bank credentials.</li>
          <li>Transactions are stored in your own database row, scoped to your user id.</li>
          <li>
            Categorization runs locally with keyword rules and your saved corrections. No external
            AI API is required.
          </li>
          <li>
            In local-first mode, expenses and budgets live in this browser&apos;s IndexedDB and sync
            to the server when you reconnect.
          </li>
          <li>
            Encrypted backups use AES-GCM with a key derived from your passphrase. The passphrase is
            never sent or stored.
          </li>
        </ul>
      </div>

      <div className="card p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <HardDrive className="w-5 h-5 mt-0.5 text-primary shrink-0" />
            <div>
              <h2 className="font-semibold">Local-first mode</h2>
              <p className="text-sm text-muted">
                Keep expenses and budgets on this device, sync when online. Currently{' '}
                <span className="font-medium text-foreground">
                  {localEnabled ? 'enabled' : 'disabled'}
                </span>
                {localEnabled && !online ? ' · offline' : ''}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!online && <Wifi className="w-4 h-4 text-budget-warning" />}
            <button
              onClick={async () => {
                const next = !localEnabled
                setLocalFirstEnabled(next)
                setLocalEnabled(next)
                // Sprint 06: actually (un)register the service worker now —
                // the provider only registers on mount when already enabled.
                try {
                  if (next) {
                    if ('serviceWorker' in navigator) {
                      await navigator.serviceWorker.register('/sw.js')
                    }
                  } else if ('serviceWorker' in navigator) {
                    const reg = await navigator.serviceWorker.getRegistration()
                    await reg?.unregister()
                  }
                } catch {
                  // Registration is best-effort; local-first still works online.
                }
                setMessage(
                  next
                    ? 'Local-first enabled. Reloading...'
                    : 'Local-first disabled. Server mode will be used after reload.'
                )
              }}
              className={localEnabled ? 'btn-secondary' : 'btn-primary'}
            >
              {localEnabled ? 'Disable' : 'Enable'}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void clearLocalData().then(() => setMessage('Local device data cleared.'))}
            className="btn-secondary"
          >
            Clear device data
          </button>

          {(syncMessage || deadLetters > 0) && (
            <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
              {syncMessage && <p className="text-destructive">{syncMessage}</p>}
              {deadLetters > 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    {deadLetters} change(s) could not sync and were set aside.
                  </span>
                  <button
                    className="btn-secondary px-3 py-1 text-xs"
                    onClick={() =>
                      void discardDeadLetterItems().then((n) => {
                        setDeadLetters(0)
                        setMessage(`Discarded ${n} unsyncable change(s).`)
                      })
                    }
                  >
                    Discard them
                  </button>
                </div>
              )}
              <button
                className="btn-secondary px-3 py-1 text-xs"
                onClick={() =>
                  void flushLocalQueue().then((r) => {
                    setSyncMessage(getLastSyncStatus()?.message ?? null)
                    void countDeadLetterItems().then(setDeadLetters)
                    setMessage(`Sync retry: ${r.processed} applied, ${r.skipped} skipped.`)
                  })
                }
              >
                Retry sync now
              </button>
            </div>
          )}
          <span className="text-xs text-muted self-center">
            Server data is untouched. Pending offline changes will be discarded.
          </span>
        </div>
      </div>

      <div className="card p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Lock className="w-5 h-5 mt-0.5 text-primary shrink-0" />
          <div>
            <h2 className="font-semibold">Encrypted backup</h2>
            <p className="text-sm text-muted">
              AES-GCM 256-bit, PBKDF2 key derivation. Pro feature. The passphrase never leaves this
              page.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="backup-passphrase" className="block text-sm font-medium mb-2">
              Passphrase
            </label>
            <input
              id="backup-passphrase"
              type="password"
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              autoComplete="new-password"
              className="w-full px-4 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div>
            <label htmlFor="backup-confirm" className="block text-sm font-medium mb-2">
              Confirm passphrase
            </label>
            <input
              id="backup-confirm"
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="new-password"
              className="w-full px-4 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleExport}
            disabled={busy}
            className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Export encrypted backup
          </button>

          <label className="btn-secondary inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            Restore backup
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void handleRestore(file)
                event.target.value = ''
              }}
            />
          </label>
        </div>
      </div>

      <div className="card p-6 space-y-4 border-destructive/30">
        <div className="flex items-start gap-3">
          <Trash2 className="w-5 h-5 mt-0.5 text-destructive shrink-0" />
          <div>
            <h2 className="font-semibold">Delete all data</h2>
            <p className="text-sm text-muted">
              Permanently removes expenses, budgets, income, goals, recurring series, category rules,
              household links, and local device data. Your login is kept.
            </p>
          </div>
        </div>

        {confirmDelete ? (
          <div className="flex flex-wrap gap-3">
            <button
              onClick={handleDelete}
              disabled={busy}
              className="btn-primary bg-destructive inline-flex items-center gap-2 disabled:opacity-50"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Yes, delete everything
            </button>
            <button onClick={() => setConfirmDelete(false)} className="btn-secondary">
              Cancel
            </button>
          </div>
        ) : (
          <button onClick={() => setConfirmDelete(true)} className="btn-secondary">
            Delete all financial data
          </button>
        )}
      </div>
    </div>
  )
}
