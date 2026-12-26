export { AUTH_CONFIG, provideAuth, safeReturnUrl } from './lib/auth.config'
export type { AuthConfig, NormalizedAuthConfig } from './lib/auth.config'
export {
  AUTH_BYPASS,
  AuthBackend,
  createDefaultAuthBackend,
  parseAuthTokens,
} from './lib/auth.backend'
export type { AuthCredentials, AuthTokens } from './lib/auth.backend'
export type { AuthUser } from './claims'
export { SessionStore } from './lib/session.store'
export type { AuthStatus, AuthErrorCode } from './lib/session.store'
export {
  SESSION_PERSISTENCE,
  createCookieSessionPersistence,
  sessionCookieAttributes,
} from './lib/session.persistence'
export type { SessionPersistence } from './lib/session.persistence'
export { authInterceptor } from './lib/auth.interceptor'
export {
  authGuard,
  guestGuard,
  hasAllRoles,
  hasAnyRole,
  requireAnyRole,
  requireRoles,
} from './lib/auth.guards'
