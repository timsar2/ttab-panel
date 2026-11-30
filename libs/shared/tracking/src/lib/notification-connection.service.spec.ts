import { HubConnectionState } from '@microsoft/signalr'
import { TestBed } from '@angular/core/testing'
import { NotificationConnectionService } from './notification-connection.service'
import { TrackingConnectionService } from './tracking-connection.service'
import { LOCATION_NOTIFICATION, PASSENGER_NOTIFICATION } from './tracking.models'

const connection = {
  state: HubConnectionState.Disconnected,
  on: vi.fn(),
  onreconnecting: vi.fn(),
  onreconnected: vi.fn(),
  onclose: vi.fn(),
  off: vi.fn(),
  start: vi.fn(async () => {
    connection.state = HubConnectionState.Connected
  }),
  stop: vi.fn(async () => {
    connection.state = HubConnectionState.Disconnected
  }),
  invoke: vi.fn(async () => undefined),
}

const builder = {
  withUrl: vi.fn(() => builder),
  withAutomaticReconnect: vi.fn(() => builder),
  configureLogging: vi.fn(() => builder),
  build: vi.fn(() => connection),
}

vi.mock('@microsoft/signalr', async importOriginal => {
  const actual = await importOriginal<typeof import('@microsoft/signalr')>()
  return {
    ...actual,
    HubConnectionBuilder: class {
      withUrl = builder.withUrl
      withAutomaticReconnect = builder.withAutomaticReconnect
      configureLogging = builder.configureLogging
      build = builder.build
    },
  }
})

describe('NotificationConnectionService', () => {
  let notifications: NotificationConnectionService

  beforeEach(() => {
    vi.clearAllMocks()
    connection.state = HubConnectionState.Disconnected
    TestBed.configureTestingModule({ providers: [NotificationConnectionService] })
    notifications = TestBed.inject(NotificationConnectionService)
  })

  afterEach(() => notifications.ngOnDestroy())

  it('connects directly to SignalR with a bearer-token factory and tenant header', async () => {
    const tokenFactory = vi.fn(() => 'access-token')
    await notifications.configure({
      hubUrl: 'https://api.example.test/notifications',
      accessTokenFactory: tokenFactory,
      headers: { tenant: 'root' },
      withCredentials: false,
    })
    expect(builder.withUrl).toHaveBeenCalledWith('https://api.example.test/notifications', {
      withCredentials: false,
      headers: { tenant: 'root' },
      transport: expect.any(Number),
      accessTokenFactory: expect.any(Function),
    })
    const options = builder.withUrl.mock.calls[0]?.[1]
    await options?.accessTokenFactory()
    expect(tokenFactory).toHaveBeenCalledOnce()
    await notifications.connect()
    expect(notifications.connected()).toBe(true)
    await notifications.invoke('SelectActiveTrip', 1, 2, 3)
    expect(connection.invoke).toHaveBeenCalledWith('SelectActiveTrip', 1, 2, 3)
  })

  it('dispatches backend notification envelopes to the matching listener', async () => {
    const listener = vi.fn()
    notifications.on(LOCATION_NOTIFICATION, listener)
    await notifications.configure({ hubUrl: 'https://api.example.test/notifications' })
    const received = connection.on.mock.calls.find(
      ([name]) => name === 'NotificationFromServer',
    )?.[1]
    received?.('FSH.WebApi.Shared.Notifications.LocationNotification', { lat: 1, lng: 2 })
    expect(listener).toHaveBeenCalledWith({ lat: 1, lng: 2 })
  })

  it('exposes normalized tracking notifications through signal-backed state', async () => {
    const tracking = TestBed.inject(TrackingConnectionService)
    await notifications.configure({ hubUrl: 'https://api.example.test/notifications' })
    const locationListener = connection.on.mock.calls.find(
      ([name]) => name === 'NotificationFromServer',
    )?.[1]
    locationListener?.('LocationNotification', {
      tripId: 1526,
      driverId: 315,
      lat: 35.7,
      lng: 51.3,
    })
    expect(tracking.lastLocation()).toMatchObject({ tripId: 1526, driverId: 315, lat: 35.7 })
    const passengerListener = notifications.on(PASSENGER_NOTIFICATION, vi.fn())
    passengerListener()
  })
})
