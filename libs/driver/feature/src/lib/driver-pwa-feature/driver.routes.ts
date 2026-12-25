import { inject, InjectionToken, Signal } from '@angular/core'
import { CanActivateFn, Router, Routes } from '@angular/router'
import { SessionStore } from '@org/platform'
import { DriverApi, DRIVER_IDENTITY, DriverIdentity } from './driver.api'
import { DRIVER_LOGIN_LANGUAGE, DRIVER_SET_LANGUAGE } from './driver.login-config'
// Support UI is intentionally shared to keep Driver and Passenger workflows visually identical.
// eslint-disable-next-line @softarc/sheriff/dependency-rule, @nx/enforce-module-boundaries
import {
  PassengerApi,
  PassengerSupportApi,
  PASSENGER_FEATURE_CONFIG,
  PASSENGER_IDENTITY,
} from '@org/passenger-pwa-feature'

export interface DriverFeatureConfig {
  readonly identity: () => DriverIdentity
  readonly language: Signal<'fa' | 'en'>
}

export const DRIVER_FEATURE_CONFIG = new InjectionToken<DriverFeatureConfig>(
  'DRIVER_FEATURE_CONFIG',
)

export function hasDriverAccess(roles: readonly string[]): boolean {
  return roles.includes('Driver')
}

export const driverRoleGuard: CanActivateFn = () => {
  const session = inject(SessionStore)
  const router = inject(Router)
  const roles = session.user()?.roles ?? []
  return hasDriverAccess(roles) || router.parseUrl('/login?access=role')
}

const driverLoginGuard: CanActivateFn = () => {
  const session = inject(SessionStore)
  const router = inject(Router)
  const destination = () => {
    const roles = session.user()?.roles ?? []
    return hasDriverAccess(roles) ? router.parseUrl('/driver/route-selection') : true
  }
  if (session.isAuthenticated()) return destination()
  return true
}

export function createDriverLoginRoutes(
  config: () => { language: Signal<'fa' | 'en'>; setLanguage: (language: 'fa' | 'en') => void },
): Routes {
  return [
    {
      path: 'login',
      canActivate: [driverLoginGuard],
      providers: [
        DriverApi,
        { provide: DRIVER_LOGIN_LANGUAGE, useFactory: () => config().language },
        { provide: DRIVER_SET_LANGUAGE, useFactory: () => config().setLanguage },
      ],
      loadComponent: () => import('../ui/login.page').then(m => m.DriverLoginPage),
      title: 'Driver | Sign in',
    },
  ]
}

export function createDriverRoutes(config: () => DriverFeatureConfig): Routes {
  return [
    {
      path: 'driver',
      canActivate: [driverRoleGuard],
      providers: [
        DriverApi,
        { provide: DRIVER_FEATURE_CONFIG, useFactory: config },
        {
          provide: DRIVER_IDENTITY,
          useFactory: () => inject(DRIVER_FEATURE_CONFIG).identity,
        },
      ],
      loadComponent: () => import('../ui/driver-shell').then(m => m.DriverShell),
      children: [
        { path: '', pathMatch: 'full', redirectTo: 'route-selection' },
        {
          path: 'route-selection',
          loadComponent: () => import('../ui/route-selection.page').then(m => m.RouteSelectionPage),
          title: 'Driver | Route Selection',
        },
        {
          path: 'route-management',
          loadComponent: () =>
            import('../ui/route-management.page').then(m => m.RouteManagementPage),
          title: 'Driver | Route Management',
        },
        {
          path: 'live-map',
          loadComponent: () => import('../ui/live-trip-map.page').then(m => m.LiveTripMapPage),
          title: 'Driver | Live Trip Map',
        },
        {
          path: 'station-operations/:stationId',
          loadComponent: () =>
            import('../ui/station-operations.page').then(m => m.StationOperationsPage),
          title: 'Driver | Station Operations',
        },
        {
          path: 'profile',
          loadComponent: () => import('../ui/profile.page').then(m => m.DriverProfilePage),
          title: 'Driver | Profile',
        },
        {
          path: 'vehicle-profile',
          loadComponent: () => import('../ui/vehicle-profile.page').then(m => m.VehicleProfilePage),
          title: 'Driver | Vehicle Profile',
        },
        {
          path: 'documents',
          loadComponent: () => import('../ui/document-upload.page').then(m => m.DocumentUploadPage),
          title: 'Driver | Documents',
        },
        {
          path: 'support',
          providers: [
            PassengerSupportApi,
            {
              provide: PASSENGER_IDENTITY,
              useFactory: () => {
                const { driverId, companyId, userId } = inject(DRIVER_IDENTITY)()
                return () => ({ passengerId: driverId, companyId, userId })
              },
            },
            {
              provide: PassengerApi,
              useFactory: () => {
                const driverApi = inject(DriverApi)
                const driverId = inject(DRIVER_IDENTITY)().driverId ?? 0
                return {
                  activeTrip: async () => {
                    const trip = await driverApi.activeTrip()
                    if (!trip) return null
                    const passengers = trip.stations.flatMap(station => station.passengers ?? [])
                    return {
                      id: trip.id,
                      driverId,
                      passengers: passengers.map(passenger => ({
                        id: passenger.id,
                        fullName: passenger.fullName,
                      })),
                    } as never
                  },
                }
              },
            },
            {
              provide: PASSENGER_FEATURE_CONFIG,
              useFactory: () => {
                const config = inject(DRIVER_FEATURE_CONFIG)
                return {
                  identity: () => ({
                    passengerId: config.identity().driverId,
                    companyId: config.identity().companyId,
                    userId: config.identity().userId,
                  }),
                  language: config.language,
                  supportRoleLabel: 'DRIVER CARE' as const,
                  supportHomeLink: '/driver/route-selection' as const,
                  supportReporterRole: 'driver' as const,
                }
              },
            },
          ],
          loadComponent: () => import('../ui/support.page').then(m => m.SupportPage),
          title: 'Driver | Support',
        },
        { path: '**', redirectTo: 'route-selection' },
      ],
    },
  ]
}
