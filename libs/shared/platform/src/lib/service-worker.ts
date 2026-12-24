import { DOCUMENT } from '@angular/common'
import {
  ApplicationRef,
  EnvironmentProviders,
  InjectionToken,
  inject,
  provideAppInitializer,
} from '@angular/core'
import { SwUpdate, VersionEvent } from '@angular/service-worker'
import { filter } from 'rxjs'

export const SERVICE_WORKER_CONTAINER = new InjectionToken<ServiceWorkerContainer | null>(
  'SERVICE_WORKER_CONTAINER',
  {
    providedIn: 'root',
    factory: () => inject(DOCUMENT).defaultView?.navigator.serviceWorker ?? null,
  },
)

export const SERVICE_WORKER_RELOAD = new InjectionToken<() => void>('SERVICE_WORKER_RELOAD', {
  providedIn: 'root',
  factory: () => {
    const window = inject(DOCUMENT).defaultView
    return () => window?.location.reload()
  },
})

export interface ServiceWorkerUpdateOptions {
  readonly reloadOnUpdate?: boolean
  readonly checkOnVisibility?: boolean
}

/**
 * Keeps a deployed production build visible to clients that already installed the worker.
 *
 * The worker compares the deployed `ngsw.json` manifest with the cached one and the page is
 * reloaded as soon as a new version is fully installed, so a deployment is picked up without
 * asking the user to clear caches or to reload the page by hand.
 */
export function provideServiceWorkerUpdates(
  options: ServiceWorkerUpdateOptions = {},
): EnvironmentProviders {
  const reloadOnUpdate = options.reloadOnUpdate ?? true
  const checkOnVisibility = options.checkOnVisibility ?? true

  return provideAppInitializer(() => {
    const swUpdate = inject(SwUpdate)
    if (!swUpdate.isEnabled) {
      return
    }

    const serviceWorker = inject(SERVICE_WORKER_CONTAINER)
    if (!serviceWorker) {
      return
    }

    const document = inject(DOCUMENT)
    const reload = inject(SERVICE_WORKER_RELOAD)
    const appRef = inject(ApplicationRef)

    const checkForUpdate = (): void => {
      if (!serviceWorker.controller) {
        return
      }
      void swUpdate.checkForUpdate().catch(() => undefined)
    }

    const subscription = swUpdate.versionUpdates
      .pipe(filter((event: VersionEvent) => event.type === 'VERSION_READY'))
      .subscribe(() => {
        void swUpdate
          .activateUpdate()
          .then(() => {
            if (reloadOnUpdate) {
              reload()
            }
          })
          .catch(() => undefined)
      })

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        checkForUpdate()
      }
    }

    if (checkOnVisibility) {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }
    serviceWorker.addEventListener('controllerchange', checkForUpdate)

    appRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      serviceWorker.removeEventListener('controllerchange', checkForUpdate)
      subscription.unsubscribe()
    })

    checkForUpdate()
  })
}
