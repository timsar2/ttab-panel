import { computed, inject } from '@angular/core'
import { hasAnyRole, requireAnyRole, SessionStore, PreferencesStore } from '@org/platform'
import { createUserRoutes, provideUserFeature, UserFeatureConfig } from '@org/panel-users'
import { CompanyContextStore, CompanySearchStore } from '@org/transport-company-data-access'
import { panelConfig } from '../../panel.config'

const userManagementRoles = ['Admin', 'Manager'] as const

export function createPanelUserRoutes() {
  const config: UserFeatureConfig = {
    path: '',
    apiUrl: '/api',
    heading: 'Users',
    canActivate: requireAnyRole(userManagementRoles),
    companyId: () => {
      const context = inject(CompanyContextStore)
      return computed(() => (context.status() === 'ready' ? (context.company()?.id ?? null) : null))
    },
    canManage: () => {
      const session = inject(SessionStore)
      return computed(() => hasAnyRole(session.user()?.roles, userManagementRoles))
    },
    language: () => inject(PreferencesStore).language,
    neshanMapApiKey: panelConfig.neshanMapApiKey,
    neshanServiceApiKey: panelConfig.neshanServiceApiKey,
  }

  const base = createUserRoutes(config)

  const managementRoute = {
    path: 'management',
    providers: [provideUserFeature(config), CompanySearchStore],
    canActivate: [requireAnyRole(['Admin'])],
    data: { breadcrumb: 'User Management' },
    loadComponent: () => import('@org/panel-users').then(m => m.UserManagementPage),
  }

  return [managementRoute, ...base]
}
