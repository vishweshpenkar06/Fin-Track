'use client'

import { createContext, useContext } from 'react'
import { normalizeCurrency } from '@/lib/format'

const CurrencyContext = createContext<string>('INR')

export function CurrencyProvider({
  currency,
  children,
}: {
  currency?: string | null
  children: React.ReactNode
}) {
  return (
    <CurrencyContext.Provider value={normalizeCurrency(currency)}>
      {children}
    </CurrencyContext.Provider>
  )
}

/** The signed-in user's currency code (threaded from the server layout). */
export function useCurrency(): string {
  return useContext(CurrencyContext)
}
