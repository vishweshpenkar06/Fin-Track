export function incomingWins(incomingUpdatedAt: number, existingUpdatedAt: number): boolean {
  return incomingUpdatedAt >= existingUpdatedAt
}

export function resolveLastWriteWins<T extends { updatedAt: number }>(
  local: T | undefined,
  remote: T
): T {
  if (!local) return remote
  return incomingWins(remote.updatedAt, local.updatedAt) ? remote : local
}

/**
 * Sprint 04 tombstone rule: an incoming write is blocked when it is not
 * newer than the row's deletion time. Newer writes resurrect the row.
 */
export function isBlockedByTombstone(
  incomingUpdatedAt: number,
  deletedAt: number | null | undefined
): boolean {
  return deletedAt !== null && deletedAt !== undefined && incomingUpdatedAt <= deletedAt
}
