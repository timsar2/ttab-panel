import { TestBed } from '@angular/core/testing'
import { SwUpdate, VersionEvent } from '@angular/service-worker'
import { Subject } from 'rxjs'
import {
  SERVICE_WORKER_CONTAINER,
  SERVICE_WORKER_RELOAD,
  provideServiceWorkerUpdates,
} from './service-worker'

interface SwUpdateStub {
  readonly isEnabled: boolean
  readonly versionUpdates: Subject<VersionEvent>
  readonly checkForUpdate: ReturnType<typeof vi.fn>
  readonly activateUpdate: ReturnType<typeof vi.fn>
}

function createSwUpdateStub(isEnabled = true): SwUpdateStub {
  return {
    isEnabled,
    versionUpdates: new Subject<VersionEvent>(),
    checkForUpdate: vi.fn().mockResolvedValue(true),
    activateUpdate: vi.fn().mockResolvedValue(true),
  }
}

function createServiceWorkerContainer(): ServiceWorkerContainer {
  return {
    controller: {} as ServiceWorker,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as ServiceWorkerContainer
}

const versionReadyEvent: VersionEvent = {
  type: 'VERSION_READY',
  currentVersion: { hash: 'current' },
  latestVersion: { hash: 'latest' },
}

async function configure(swUpdate: SwUpdateStub, reload: () => void): Promise<void> {
  await TestBed.configureTestingModule({
    providers: [
      provideServiceWorkerUpdates(),
      { provide: SwUpdate, useValue: swUpdate },
      { provide: SERVICE_WORKER_CONTAINER, useValue: createServiceWorkerContainer() },
      { provide: SERVICE_WORKER_RELOAD, useValue: reload },
    ],
  }).compileComponents()

  TestBed.inject(SwUpdate)
}

describe('provideServiceWorkerUpdates', () => {
  it('checks the deployed manifest as soon as the app starts', async () => {
    const swUpdate = createSwUpdateStub()

    await configure(swUpdate, vi.fn())

    expect(swUpdate.checkForUpdate).toHaveBeenCalled()
  })

  it('activates the new worker version and reloads the page', async () => {
    const swUpdate = createSwUpdateStub()
    const reload = vi.fn()

    await configure(swUpdate, reload)

    swUpdate.versionUpdates.next(versionReadyEvent)
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(swUpdate.activateUpdate).toHaveBeenCalled()
    expect(reload).toHaveBeenCalled()
  })

  it('keeps the current page when the reload is disabled', async () => {
    const swUpdate = createSwUpdateStub()
    const reload = vi.fn()

    await TestBed.configureTestingModule({
      providers: [
        provideServiceWorkerUpdates({ reloadOnUpdate: false }),
        { provide: SwUpdate, useValue: swUpdate },
        { provide: SERVICE_WORKER_CONTAINER, useValue: createServiceWorkerContainer() },
        { provide: SERVICE_WORKER_RELOAD, useValue: reload },
      ],
    }).compileComponents()

    TestBed.inject(SwUpdate)
    swUpdate.versionUpdates.next(versionReadyEvent)
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(swUpdate.activateUpdate).toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })

  it('does nothing when the service worker is disabled', async () => {
    const swUpdate = createSwUpdateStub(false)

    await configure(swUpdate, vi.fn())

    expect(swUpdate.checkForUpdate).not.toHaveBeenCalled()
  })
})
