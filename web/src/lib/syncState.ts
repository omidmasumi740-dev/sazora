/* وضعیت همگام‌سازی خودکار — مشترک بین سرویس ابری و زمان‌بند */

const DIRTY_KEY = 'sazora-sync-dirty'
const DIRTY_KEYS_KEY = 'sazora-sync-dirty-keys'
const SEEN_KEY = 'sazora-sync-seen'

/** تغییر محلی که هنوز آپلود نشده */
export interface SyncDirtyChange {
  table: string
  key?: number | string
}

/** رکوردهایی که هنگام ادغام نسخهٔ ابری نباید بازنویسی شوند */
export interface PreserveKeys {
  all: boolean
  keys: (number | string)[]
}

export type DirtyKeyMap = Record<string, PreserveKeys>

function readKeys(): DirtyKeyMap {
  try {
    const raw = localStorage.getItem(DIRTY_KEYS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as DirtyKeyMap
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeKeys(map: DirtyKeyMap): void {
  try {
    localStorage.setItem(DIRTY_KEYS_KEY, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

/**
 * ثبت تغییرات محلی برای آپلود. اگر تغییرها با کلید مشخص باشند، هنگام ادغام ابری
 * همان رکوردها محافظت می‌شوند تا تغییرات هم‌زمان دستگاه دیگر گم نشود.
 */
export function markSyncDirty(changes?: SyncDirtyChange[]): void {
  try {
    localStorage.setItem(DIRTY_KEY, '1')
    if (!changes || changes.length === 0) return
    const map = readKeys()
    for (const ch of changes) {
      if (!ch.table || ch.table === 'autoBackups') continue
      const entry = map[ch.table] ?? { all: false, keys: [] }
      if (ch.key === undefined) entry.all = true
      else if (!entry.keys.includes(ch.key)) entry.keys.push(ch.key)
      map[ch.table] = entry
    }
    writeKeys(map)
  } catch {
    /* ignore */
  }
}

export function readSyncDirtyKeys(): DirtyKeyMap | undefined {
  const map = readKeys()
  return Object.keys(map).length ? map : undefined
}

export function clearSyncDirty(): void {
  try {
    localStorage.removeItem(DIRTY_KEY)
    localStorage.removeItem(DIRTY_KEYS_KEY)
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
