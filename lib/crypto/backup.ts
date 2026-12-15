import { z } from 'zod'
import { backupDataSchema, type BackupData } from '@/lib/backup/schema'

// OWASP recommends 600k for PBKDF2-HMAC-SHA256. New backups use this;
// decrypt reads the stored count, so older (210k) backups still open.
const ITERATIONS = 600_000
const SALT_BYTES = 16
const IV_BYTES = 12

const envelopeSchema = z.object({
  format: z.literal('fintrack-backup'),
  version: z.literal(1),
  algorithm: z.literal('AES-GCM'),
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(10_000).max(1_000_000),
  salt: z.string().min(1),
  iv: z.string().min(1),
  data: z.string().min(1),
  createdAt: z.string(),
})

export type BackupEnvelope = z.infer<typeof envelopeSchema>

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  )

  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function encryptBackup(data: BackupData, passphrase: string): Promise<BackupEnvelope> {
  if (passphrase.length < 8) throw new Error('Passphrase must be at least 8 characters.')
  backupDataSchema.parse(data)

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const key = await deriveKey(passphrase, salt, ITERATIONS)

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(JSON.stringify(data))
  )

  return {
    format: 'fintrack-backup',
    version: 1,
    algorithm: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(ciphertext)),
    createdAt: new Date().toISOString(),
  }
}

export async function decryptBackup(
  envelope: unknown,
  passphrase: string
): Promise<BackupData> {
  const parsed = envelopeSchema.parse(envelope)
  const salt = fromBase64(parsed.salt)
  const iv = fromBase64(parsed.iv)
  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES) {
    throw new Error('Backup envelope is corrupted (invalid salt or IV length).')
  }
  const key = await deriveKey(passphrase, salt, parsed.iterations)

  let plaintext: ArrayBuffer
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      fromBase64(parsed.data) as BufferSource
    )
  } catch {
    throw new Error('Could not decrypt backup. Check the passphrase and file.')
  }

  const data: unknown = JSON.parse(new TextDecoder().decode(plaintext))
  return backupDataSchema.parse(data)
}

export function envelopeToJson(envelope: BackupEnvelope): string {
  return JSON.stringify(envelope, null, 2)
}
