import { describe, it, expect } from 'vitest'
import { decryptBackup, encryptBackup, envelopeToJson } from '@/lib/crypto/backup'
import { backupDataSchema, type BackupData } from '@/lib/backup/schema'
import { incomingWins, resolveLastWriteWins } from '@/lib/local/conflict'

const DATA: BackupData = {
  version: 1,
  exportedAt: '2026-04-20T00:00:00.000Z',
  expenses: [
    {
      id: 'e1',
      amount: '450.00',
      category: 'Dining',
      description: 'Secret Merchant Name',
      date: '2026-04-01',
      paymentMethod: 'HDFC',
      createdAt: '2026-04-01T00:00:00.000Z',
      updatedAt: '2026-04-01T00:00:00.000Z',
    },
  ],
  budgets: [
    {
      id: 'b1', category: 'Dining', limit: '5000.00', month: '2026-04', alerts: true,
      createdAt: '2026-04-01T00:00:00.000Z', updatedAt: '2026-04-01T00:00:00.000Z',
    },
  ],
  income: [],
  goals: [
    {
      id: 'g1', name: 'Emergency fund', targetAmount: '100000.00', currentAmount: '25000.00',
      createdAt: '2026-04-01T00:00:00.000Z', updatedAt: '2026-04-01T00:00:00.000Z',
    },
  ],
}

describe('Encrypted backup', () => {
  it('round-trips a backup', async () => {
    const envelope = await encryptBackup(DATA, 'correct horse battery')
    const restored = await decryptBackup(JSON.parse(envelopeToJson(envelope)), 'correct horse battery')
    expect(restored).toEqual(DATA)
  })

  it('never includes plaintext in the envelope', async () => {
    const envelope = await encryptBackup(DATA, 'correct horse battery')
    const serialized = envelopeToJson(envelope)
    expect(serialized).not.toContain('Secret Merchant Name')
    expect(serialized).not.toContain('Emergency fund')
    expect(envelope.algorithm).toBe('AES-GCM')
    expect(envelope.kdf).toBe('PBKDF2-SHA256')
  })

  it('rejects a wrong passphrase', async () => {
    const envelope = await encryptBackup(DATA, 'correct horse battery')
    await expect(decryptBackup(envelope, 'wrong passphrase')).rejects.toThrow(/decrypt/i)
  })

  it('rejects tampered ciphertext', async () => {
    const envelope = await encryptBackup(DATA, 'correct horse battery')
    const tampered = {
      ...envelope,
      data: envelope.data.slice(0, -4) + 'AAAA',
    }
    await expect(decryptBackup(tampered, 'correct horse battery')).rejects.toThrow()
  })

  it('requires a passphrase of at least 8 characters', async () => {
    await expect(encryptBackup(DATA, 'short')).rejects.toThrow(/8 characters/)
  })

  it('rejects backups with missing timestamps (Sprint 04: no invented updatedAt)', () => {
    const noTs = {
      ...DATA,
      expenses: DATA.expenses.map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest),
    }
    expect(backupDataSchema.safeParse(noTs).success).toBe(false)
  })

  it('validates backup shape on decrypt', async () => {
    const invalid = { ...DATA, expenses: [{ id: 'x' }] }
    expect(backupDataSchema.safeParse(invalid).success).toBe(false)
  })
})

describe('Last-write-wins conflicts', () => {
  it('accepts newer writes and rejects older ones', () => {
    expect(incomingWins(200, 100)).toBe(true)
    expect(incomingWins(100, 200)).toBe(false)
    expect(incomingWins(100, 100)).toBe(true)
  })

  it('returns the winning record', () => {
    const local = { id: 'e1', updatedAt: 100 }
    const remote = { id: 'e1', updatedAt: 200 }
    expect(resolveLastWriteWins(local, remote)).toBe(remote)
    expect(resolveLastWriteWins(remote, local)).toBe(remote)
    expect(resolveLastWriteWins(undefined, remote)).toBe(remote)
  })
})

describe('Tombstone rule (Sprint 04)', () => {
  it('blocks stale offline upserts older than the delete', async () => {
    const { isBlockedByTombstone } = await import('@/lib/local/conflict')
    expect(isBlockedByTombstone(900, 1000)).toBe(true)
    expect(isBlockedByTombstone(1000, 1000)).toBe(true)
    expect(isBlockedByTombstone(1001, 1000)).toBe(false)
    expect(isBlockedByTombstone(1, null)).toBe(false)
    expect(isBlockedByTombstone(1, undefined)).toBe(false)
  })
})
