import { ApplicationConfig, isDevMode } from '@angular/core'
import { providePlatformApp, provideServiceWorkerUpdates } from '@org/platform'
import { appRoutes } from './app.routes'
import { provideServiceWorker } from '@angular/service-worker'
import { environment } from '../environments/environment'

export const appConfig: ApplicationConfig = {
  providers: [
    ...providePlatformApp({
      id: 'inspection',
      brandName: 'Inspection',
      auth: { apiUrl: environment.apiUrl, afterLoginUrl: '/inspections', loginField: 'email' },
      routes: appRoutes,
    }),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerImmediately',
      updateViaCache: 'none',
    }),
    provideServiceWorkerUpdates(),
  ],
}
