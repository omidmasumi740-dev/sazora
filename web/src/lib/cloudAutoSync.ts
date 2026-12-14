/* همگام‌سازی خودکار ابری: ادغام نسخهٔ ابری در باز شدن برنامه + آپلود تغییرات */
import { AUTH_CHANGED, isLoggedIn } from './auth'
import { CloudError, cloudBackup } from './cloudBackup'
import { db } from '../db/schema'
import { useSettings } from '../store/settings'
import { clearSyncDirty, isSyncDirty, markSyncDirty, readSyncDirtyKeys, setSeenCloudStamp } from './syncState'

export const SYNC_OFFLINE = 'sazora:sync-offline'
export const SYNC_NEED_KEY = 'sazora:sync-needkey'
export const SYNC_DONE = 'sazora:sync-done'

export type SyncResult = 'ok' | 'offline' | 'skipped' | 'needkey' | 'error'

const INTERVAL_MS = 10 * 60 * 1000
const MIN_GAP_MS = 60 * 1000
const CHANGE_DEBOUNCE_MS = 30 * 1000

let running = false
let lastRun = 0
let suppressUntil = 0
let debounceTimer = 0
let tracked = false

function fire(name: string): void {
  try {
    window.dispatchEvent(new CustomEvent(name))
  } catch {
    /* ignore */
  }
}

function notifyOffline(): void {
  fire(SYNC_OFFLINE)
}

/** ثبت هر تغییر دیتابیس به‌عنوان «نیاز به آپلود» (به‌جز تغییرات ناشی از ادغام ابری) */
export function trackSyncChanges(): void {
  if (tracked) return
  tracked = true
  try {
    const observable = db as unknown as {
      on?: (
        event: string,
        cb: (changes: Array<{ table?: { name?: string }; key?: number | string }>) => void,
      ) => void
    }
    observable.on?.('changes', (changes) => {
      if (Date.now() < suppressUntil) return
      const relevant = changes.filter((c) => c.table?.name && c.table.name !== 'autoBackups')
      if (!relevant.length) return
      markSyncDirty(
        relevant.map((c) => ({ table: String(c.table?.name), key: c.key })),
      )
      clearTimeout(debounceTimer)
      debounceTimer = window.setTimeout(() => void syncNow(), CHANGE_DEBOUNCE_MS)
    })
  } catch {
    /* Dexie قدیمی — فقط زمان‌بند دوره‌ای */
  }
}

async function uploadLocal(attempt = 0): Promise<'ok' | 'offline' | 'needkey' | 'error'> {
  try {
    const item = await cloudBackup.backup_now()
    setSeenCloudStamp(item.stamp)
    clearSyncDirty()
    await cloudBackup.prune_backups(40)
    return 'ok'
  } catch (err) {
    if (err instanceof CloudError) {
      if (err.code === 'offline' || err.code === 'timeout') {
        notifyOffline()
        return 'offline'
      }
      if (err.code === 'storage_full' && attempt === 0) {
        await cloudBackup.prune_backups(8)
        return uploadLocal(1)
      }
      if (err.code === 'need_passphrase' || err.code === 'wrong_passphrase') {
        fire(SYNC_NEED_KEY)
        return 'needkey'
      }
    }
    return 'error'
  }
}

/**
 * یک چرخهٔ همگام‌سازی.
 * ترتیب مهم است: اگر تغییر محلی آپلودنشده داریم، اول آپلود می‌کنیم و بعد نسخهٔ ابری را ادغام
 * می‌کنیم؛ ادغام قبل از آپلود، رکوردهای هم‌شناسهٔ محلی را با نسخهٔ قبلی ابری بازنویسی می‌کرد.
 */
export async function syncNow(opts: { force?: boolean } = {}): Promise<SyncResult> {
  if (running) return 'skipped'
  if (!isLoggedIn()) return 'skipped'
  if (!useSettings.getState().autoCloudBackup) return 'skipped'
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    notifyOffline()
    return 'offline'
  }
  if (!opts.force && Date.now() - lastRun < MIN_GAP_MS) return 'skipped'

  running = true
  lastRun = Date.now()
  try {
    const dirtyBefore = isSyncDirty()
    const preserveKeys = dirtyBefore ? readSyncDirtyKeys() : undefined
    let cloudEmpty = false
    suppressUntil = Date.now() + 5000

    /* همیشه اول نسخهٔ ابری خوانده و در دادهٔ محلی اعمال می‌شود؛
       اگر تغییر محلی ارسال‌نشده باشد، همان رکوردها محافظت می‌شوند
       تا تغییرات هم‌زمان دستگاه دیگر (ویندوز/موبایل) گم نشود. */
    try {
      await cloudBackup.merge_latest(undefined, { preserveKeys })
    } catch (err) {
      if (err instanceof CloudError) {
        if (err.code === 'offline' || err.code === 'timeout') {
          notifyOffline()
          return 'offline'
        }
        if (err.code === 'need_passphrase' || err.code === 'wrong_passphrase') {
          fire(SYNC_NEED_KEY)
          return 'needkey'
        }
        if (err.code === 'no_backup') {
          cloudEmpty = true
        } else if (
          err.code === 'session_expired' ||
          err.code === 'rate_limit' ||
          err.code === 'invalid_file' ||
          err.code === 'schema_newer'
        ) {
          return 'skipped'
        } else {
          return 'error'
        }
      } else {
        return 'error'
      }
    }

    /* تغییرات محلی (یا اولین‌بار با ابر خالی) بالا می‌رود */
    if (dirtyBefore || cloudEmpty) {
      const up = await uploadLocal()
      if (up !== 'ok') return up
    }
    /* تغییرات ادغام‌شده از ابر نباید آپلود دوباره ایجاد کنند */
    if (!dirtyBefore) clearSyncDirty()

    fire(SYNC_DONE)
    return 'ok'
  } finally {
    running = false
  }
}

/** شروع زمان‌بند: بعد از باز شدن برنامه، هر ۱۰ دقیقه، بازگشت اینترنت و ورود حساب */
export function startCloudAutoSync(): () => void {
  trackSyncChanges()
  const run = (force = false) => {
    void syncNow({ force })
  }
  const first = window.setTimeout(() => run(true), 3000)
  /* اگر نشست هنوز در حال بازیابی بود، یک‌بار دیگر بعد از ورود کامل تلاش شود */
  const second = window.setTimeout(() => {
    if (isLoggedIn()) run(false)
  }, 20000)
  const timer = window.setInterval(() => run(), INTERVAL_MS)
  const onOnline = () => run(true)
  const onVisible = () => {
    if (document.visibilityState === 'visible') run()
  }
  const onAuth = () => run(true)
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener(AUTH_CHANGED, onAuth)
  return () => {
    window.clearTimeout(first)
    window.clearTimeout(second)
    window.clearInterval(timer)
    window.clearTimeout(debounceTimer)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener(AUTH_CHANGED, onAuth)
  }
}