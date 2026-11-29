import { getCurrentUser } from './auth'

/** ایمیل ادمین — بدون محدودیت سهمیهٔ ابری */
export const ADMIN_EMAIL = 'omid.24om@gmail.com'

export function isAdminEmail(email?: string | null): boolean {
  return (email ?? '').trim().toLowerCase() === ADMIN_EMAIL
}

export function isAdmin(): boolean {
  return isAdminEmail(getCurrentUser()?.email)
}