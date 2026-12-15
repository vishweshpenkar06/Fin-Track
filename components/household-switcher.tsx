'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Users } from 'lucide-react'
import { getHouseholds } from '@/app/actions/household'

interface HouseholdOption {
  id: string
  name: string
}

const STORAGE_KEY = 'fintrack-active-household'

export default function HouseholdSwitcher() {
  const router = useRouter()
  const [households, setHouseholds] = useState<HouseholdOption[]>([])
  const [activeId, setActiveId] = useState('')

  useEffect(() => {
    getHouseholds()
      .then((rows) => {
        setHouseholds(rows)
        const stored = localStorage.getItem(STORAGE_KEY)
        const initial = rows.find((row) => row.id === stored)?.id ?? rows[0]?.id ?? ''
        setActiveId(initial)
        if (initial) localStorage.setItem(STORAGE_KEY, initial)
      })
      .catch(() => setHouseholds([]))
  }, [])

  if (households.length === 0) return null

  return (
    <label className="hidden sm:flex items-center gap-2 text-sm text-muted">
      <Users className="w-4 h-4" />
      <span className="sr-only">Active household</span>
      <select
        value={activeId}
        onChange={(event) => {
          const id = event.target.value
          setActiveId(id)
          localStorage.setItem(STORAGE_KEY, id)
          router.push(`/household?householdId=${id}`)
          router.refresh()
        }}
        className="bg-input border border-border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
      >
        {households.map((household) => (
          <option key={household.id} value={household.id}>
            {household.name}
          </option>
        ))}
      </select>
    </label>
  )
}
