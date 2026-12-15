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
