'use client'

import { useCurrency } from '@/components/currency-provider'
import { formatMoney } from '@/lib/format'

import { useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  Upload,
} from 'lucide-react'
import { importStatement, previewStatement } from '@/app/actions/import'
import type {
  ColumnMapping,
  ImportResult,
  PreviewResult,
} from '@/lib/import/types'

type Source =
  | { kind: 'csv'; text: string }
  | { kind: 'pdf'; base64: string; password?: string }

const MAPPING_FIELDS: Array<{
  key: keyof ColumnMapping
  label: string
  required: boolean
}> = [
  { key: 'date', label: 'Date', required: true },
  { key: 'description', label: 'Description', required: true },
  { key: 'debit', label: 'Debit / Withdrawal', required: false },
  { key: 'credit', label: 'Credit / Deposit', required: false },
  { key: 'amount', label: 'Single Amount', required: false },
  { key: 'balance', label: 'Balance', required: false },
]

function mappingFromPreview(preview: PreviewResult, templateId: string | null): ColumnMapping | null {
  const detected = preview.mapping
  if (!detected) return null

  if (!templateId) return detected

  try {
    const saved = localStorage.getItem(`fintrack-import-mapping-${templateId}`)
    if (!saved) return detected
    const parsed = JSON.parse(saved) as Partial<ColumnMapping>
    if (!parsed.date || !parsed.description) return detected
    if (!preview.headers.includes(parsed.date) || !preview.headers.includes(parsed.description)) {
      return detected
    }
    return { ...detected, ...parsed }
  } catch {
    return detected
  }
}

function base64File(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export default function ImportPage() {
  const currency = useCurrency()
  const fmt = (v: number) => formatMoney(v, currency)
  const [source, setSource] = useState<Source | null>(null)
  const [fileName, setFileName] = useState('')
  const [password, setPassword] = useState('')
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [mapping, setMapping] = useState<ColumnMapping | null>(null)
  const [paymentMethod, setPaymentMethod] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [importing, setImporting] = useState(false)

  const reset = () => {
    setPreview(null)
    setMapping(null)
    setResult(null)
    setError('')
    setNeedsPassword(false)
    setPassword('')
  }

  const loadPreview = async (nextSource: Source) => {
    setParsing(true)
    setError('')
    try {
      const data = await previewStatement(nextSource)
      setPreview(data)
      setMapping(mappingFromPreview(data, data.templateId))
      if (data.rows.length === 0) {
        setError(data.errors[0]?.message ?? 'No transactions found in this file.')
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not read this file.'
      setError(message)
      if (/password-protected/i.test(message)) setNeedsPassword(true)
    } finally {
      setParsing(false)
    }
  }

  const handleFile = async (file: File) => {
    reset()
    setFileName(file.name)

    if (file.size > 5 * 1024 * 1024) {
      setError('File is too large. Maximum size is 5 MB.')
      return
    }

    if (file.name.toLowerCase().endsWith('.pdf')) {
      const nextSource: Source = { kind: 'pdf', base64: await base64File(file) }
      setSource(nextSource)
      await loadPreview(nextSource)
      return
    }

    const text = await file.text()
    const nextSource: Source = { kind: 'csv', text }
    setSource(nextSource)
    await loadPreview(nextSource)
  }

  const applyPassword = async () => {
    if (!source || source.kind !== 'pdf') return
    const nextSource: Source = { ...source, password }
    setSource(nextSource)
    await loadPreview(nextSource)
  }

  const updateMapping = (key: keyof ColumnMapping, value: string) => {
    setMapping((current) => ({
      date: current?.date ?? '',
      description: current?.description ?? '',
      ...current,
      [key]: value || undefined,
    }))
  }

  const handleImport = async () => {
    if (!source || !mapping) return

    setImporting(true)
    setError('')
    try {
      const imported = await importStatement({
        source,
        mapping,
        paymentMethod: paymentMethod || undefined,
      })
      setResult(imported)

      if (preview?.templateId) {
        localStorage.setItem(
          `fintrack-import-mapping-${preview.templateId}`,
          JSON.stringify(mapping)
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.')
    } finally {
      setImporting(false)
    }
  }

  const mappingComplete =
    Boolean(mapping?.date) &&
    Boolean(mapping?.description) &&
    Boolean(mapping?.debit || mapping?.credit || mapping?.amount)
  const canImport = Boolean(source) && mappingComplete

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-3xl font-bold">Import bank statement</h1>
        <p className="text-muted mt-1">
          CSV or text-based PDF. No bank credentials, ever — the file stays in this request.
        </p>
      </div>

      {!result && (
        <div className="card p-6 space-y-4">
          <label
            htmlFor="statement-file"
            className="flex flex-col items-center justify-center gap-3 border-2 border-dashed border-border rounded-xl p-10 cursor-pointer hover:border-primary/60 transition-colors"
          >
            {parsing ? (
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            ) : (
              <Upload className="w-8 h-8 text-muted" />
            )}
            <span className="font-medium">
              {fileName || 'Choose a CSV or PDF statement'}
            </span>
            <span className="text-sm text-muted">
              HDFC, ICICI, SBI, Axis templates detected automatically · max 5 MB
            </span>
            <input
              id="statement-file"
              type="file"
              accept=".csv,.txt,.pdf,text/csv,application/pdf"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void handleFile(file)
              }}
            />
          </label>

          {needsPassword && (
            <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
              <div className="flex-1">
                <label htmlFor="pdf-password" className="block text-sm font-medium mb-2">
                  PDF password (kept in memory only)
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
                  <input
                    id="pdf-password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
              <button onClick={applyPassword} className="btn-secondary">
                Unlock PDF
              </button>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      )}

      {preview && !result && preview.headers.length > 0 && (
        <>
          <div className="card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">Map columns</h2>
                <p className="text-sm text-muted">
                  {preview.totalRows} rows found
                  {preview.templateName ? ` · ${preview.templateName} template` : ''}
                </p>
              </div>
              {preview.templateName && (
                <span className="text-xs px-2 py-1 rounded-full bg-primary/10 text-primary font-medium">
                  {preview.templateName}
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {MAPPING_FIELDS.map((field) => (
                <div key={field.key}>
                  <label className="block text-sm font-medium mb-2">
                    {field.label}
                    {field.required && <span className="text-destructive ml-1">*</span>}
                  </label>
                  <select
                    aria-label={`${field.label} column`}
                    value={mapping?.[field.key] ?? ''}
                    onChange={(event) => updateMapping(field.key, event.target.value)}
                    className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="">Not mapped</option>
                    {preview.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </div>
              ))}

              <div>
                <label htmlFor="payment-method" className="block text-sm font-medium mb-2">
                  Account / payment method
                </label>
                <input
                  id="payment-method"
                  type="text"
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                  placeholder="e.g. HDFC savings"
                  className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg p-3">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <label className="text-sm font-medium" htmlFor="date-order">
                Date order
              </label>
              <select
                id="date-order"
                aria-label="Date order"
                value={mapping?.dateOrder ?? 'DMY'}
                onChange={(event) => updateMapping('dateOrder', event.target.value)}
                className="px-3 py-2 bg-input border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="DMY">Day / Month / Year</option>
                <option value="MDY">Month / Day / Year</option>
              </select>
              {preview.suggestedDateOrder && preview.suggestedDateOrder !== (mapping?.dateOrder ?? 'DMY') && (
                <span className="text-xs text-muted">
                  Sample dates suggest {preview.suggestedDateOrder === 'DMY' ? 'Day/Month' : 'Month/Day'} — not auto-applied.
                </span>
              )}
            </div>

            {preview.totals && (
              <p className="text-sm text-muted">
                Parsed totals: {preview.totals.validRows} valid rows · {preview.totals.errorRows} with errors ·
                debits {fmt(preview.totals.debitTotal)} · credits {fmt(preview.totals.creditTotal)}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <p className="text-xs text-muted">
                Duplicates are skipped automatically using a date + amount + description hash.
              </p>
              <button
                onClick={handleImport}
                disabled={!canImport || importing}
                className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
              >
                {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                Import {preview.totalRows} rows
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-6 py-4 border-b border-border">
              <h2 className="font-semibold">Preview (first {preview.rows.length} rows)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-muted">
                  <tr>
                    {preview.headers.map((header) => (
                      <th key={header} className="px-4 py-3 font-medium whitespace-nowrap">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {preview.rows.map((row, index) => (
                    <tr key={index}>
                      {preview.headers.map((header) => (
                        <td key={header} className="px-4 py-2 whitespace-nowrap text-muted">
                          {row[header]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {result && (
        <div className="card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-secondary" />
            <div>
              <h2 className="text-xl font-semibold">Import complete</h2>
              <p className="text-sm text-muted">
                {result.imported} imported · {result.skipped} duplicates skipped
                {result.errors.length > 0 ? ` · ${result.errors.length} rows need attention` : ''}
              </p>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="rounded-lg border border-budget-warning/30 bg-budget-warning/10 p-4 space-y-1">
              <p className="text-sm font-medium">Rows skipped</p>
              {result.errors.slice(0, 10).map((rowError) => (
                <p key={`${rowError.row}-${rowError.message}`} className="text-xs text-muted">
                  Row {rowError.row}: {rowError.message}
                </p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <Link href="/expenses?imported=1" className="btn-primary inline-flex items-center gap-2">
              View imported expenses
              <ArrowRight className="w-4 h-4" />
            </Link>
            <button
              onClick={() => {
                reset()
                setSource(null)
                setFileName('')
                setPreview(null)
              }}
              className="btn-secondary"
            >
              Import another file
            </button>
          </div>
        </div>
      )}

      <div className="card p-5 text-sm text-muted space-y-2">
        <p className="font-medium text-foreground">How import works</p>
        <p>
          Debits become expenses and credits become income. Transactions are categorized using your
          saved rules, then keyword matching. Re-importing the same statement is safe.
        </p>
        <p>
          PDF not readable? Export a CSV from your bank&apos;s net-banking portal and upload that
          instead. Password-protected PDFs are unlocked in memory and never stored.
        </p>
      </div>
    </div>
  )
}

