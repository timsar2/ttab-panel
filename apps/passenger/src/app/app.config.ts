import {
  ApplicationConfig,
  afterNextRender,
  inject,
  provideAppInitializer,
  isDevMode,
} from '@angular/core'
import { providePlatformApp, provideServiceWorkerUpdates } from '@org/platform'
import { PreferencesStore } from '@org/platform'
import { appRoutes } from './app.routes'
import { ShiftTimesStore } from '@org/transport-scheduling-data-access'
import { provideServiceWorker } from '@angular/service-worker'
import { environment } from '../environments/environment'

export const appConfig: ApplicationConfig = {
  providers: [
    ...providePlatformApp({
      id: 'passenger',
      brandName: 'Passenger',
      auth: {
        apiUrl: environment.apiUrl,
        afterLoginUrl: '/passenger/home',
        loginField: 'username',
        loginMethod: 'mobileOtp',
      },
      routes: appRoutes,
    }),
    provideAppInitializer(() => {
      inject(ShiftTimesStore)
    }),
    provideAppInitializer(() => {
      const preferences = inject(PreferencesStore)
      afterNextRender(() => {
        try {
          const language = localStorage.getItem('passenger.language.v1')
          if (language === 'fa' || language === 'en') preferences.setLanguage(language)
        } catch {
          /* Browser preferences are optional and stay at the shared default. */
        }
      })
    }),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerImmediately',
      updateViaCache: 'none',
    }),
    provideServiceWorkerUpdates(),
  ],
}
