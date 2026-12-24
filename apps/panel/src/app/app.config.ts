import { ApplicationConfig, isDevMode } from '@angular/core'
import { providePlatformApp, provideServiceWorkerUpdates } from '@org/platform'
import { appRoutes } from './app.routes'
import { panelConfig } from './panel.config'
import { provideServiceWorker } from '@angular/service-worker'
import { environment } from '../environments/environment'

export const appConfig: ApplicationConfig = {
  providers: [
    ...providePlatformApp({
      id: 'panel',
      brandName: panelConfig.brandName,
      auth: {
        apiUrl: environment.apiUrl,
        afterLoginUrl: panelConfig.afterLoginUrl,
        loginField: 'email',
      },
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
