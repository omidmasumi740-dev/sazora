/* وضعیت همگام‌سازی خودکار — مشترک بین سرویس ابری و زمان‌بند */

const DIRTY_KEY = 'sazora-sync-dirty'
const SEEN_KEY = 'sazora-sync-seen'

export function markSyncDirty(): void {
  try {
    localStorage.setItem(DIRTY_KEY, '1')
  } catch {
    /* ignore */
  }
}

export function clearSyncDirty(): void {
  try {
    localStorage.removeItem(DIRTY_KEY)
  } catch {
    /* ignore */
  }
}

export function isSyncDirty(): boolean {
  try {
    return localStorage.getItem(DIRTY_KEY) === '1'
  } catch {
    return false
  }
}

export function seenCloudStamp(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY)
  } catch {
    return null
  }
}

export function setSeenCloudStamp(stamp: string): void {
  try {
    localStorage.setItem(SEEN_KEY, stamp)
  } catch {
    /* ignore */
  }
}