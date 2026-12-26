import { DOCUMENT, isPlatformBrowser } from '@angular/common'
import { InjectionToken, PLATFORM_ID, inject } from '@angular/core'
import type { AuthTokens } from './auth.backend'
import type { NormalizedAuthConfig } from './auth.config'

export interface SessionPersistence {
  read(): AuthTokens | null
  write(tokens: AuthTokens): void
  clear(): void
}

export const SESSION_PERSISTENCE = new InjectionToken<SessionPersistence>('SESSION_PERSISTENCE')

const RECORD_VERSION = 1
const TENANT_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export function sessionCookieAttributes(secure: boolean, maxAge: number): string {
  return `Path=/; Max-Age=${maxAge}; SameSite=Strict${secure ? '; Secure' : ''}`
}

interface PersistedSession {
  readonly v: number
  readonly tokens: AuthTokens
}

export function createCookieSessionPersistence(config: NormalizedAuthConfig): SessionPersistence {
  const browser = isPlatformBrowser(inject(PLATFORM_ID))
  const doc = inject(DOCUMENT)
  const secure = doc.defaultView?.location?.protocol === 'https:'
  const name = `${secure ? '__Host-' : ''}${config.sessionKey}`

  const stored = (): string | null => {
    if (!browser) return null
    const prefix = `${name}=`
    for (const entry of doc.cookie.split(';')) {
      const pair = entry.trim()
      if (pair.startsWith(prefix)) return pair.slice(prefix.length)
    }
    return null
  }

  const remove = (): void => {
    if (!browser) return
    doc.cookie = `${name}=; ${sessionCookieAttributes(secure, 0)}`
  }

  return {
    read(): AuthTokens | null {
      const value = stored()
      if (value === null) return null
      try {
        const record = JSON.parse(decodeURIComponent(value)) as Partial<PersistedSession> | null
        if (record?.v !== RECORD_VERSION) throw new Error('Invalid session record.')
        const tokens = record.tokens
        const expiry =
          typeof tokens?.refreshTokenExpiryTime === 'string'
            ? Date.parse(tokens.refreshTokenExpiryTime)
            : Number.NaN
        if (
          !tokens ||
          typeof tokens.token !== 'string' ||
          !tokens.token ||
          typeof tokens.refreshToken !== 'string' ||
          !tokens.refreshToken ||
          !Number.isFinite(expiry) ||
          expiry <= Date.now() ||
          (tokens.tenant !== undefined &&
            (typeof tokens.tenant !== 'string' || !TENANT_PATTERN.test(tokens.tenant)))
        )
          throw new Error('Invalid session record.')
        return {
          token: tokens.token,
          refreshToken: tokens.refreshToken,
          refreshTokenExpiryTime: tokens.refreshTokenExpiryTime,
          ...(tokens.tenant ? { tenant: tokens.tenant } : {}),
        }
      } catch {
        remove()
        return null
      }
    },
    write(tokens: AuthTokens): void {
      if (!browser) return
      const maxAge = Math.floor((Date.parse(tokens.refreshTokenExpiryTime) - Date.now()) / 1000)
      if (!Number.isFinite(maxAge) || maxAge <= 0) {
        remove()
        return
      }
      const record: PersistedSession = { v: RECORD_VERSION, tokens }
      doc.cookie = `${name}=${encodeURIComponent(JSON.stringify(record))}; ${sessionCookieAttributes(secure, maxAge)}`
    },
    clear(): void {
      remove()
    },
  }
}
