import { signal } from '@angular/core'
import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { provideRouter } from '@angular/router'
import { provideTransportHttp } from '@org/transport-http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PASSENGER_CAN_VIEW_USERS,
  PASSENGER_COMPANY,
  PASSENGER_FEATURE,
  PASSENGER_LANGUAGE,
} from '../passengers.routes'
import { PassengerPage } from './passenger-page'

const envelope = (result: unknown) => ({ code: '2000', massage: 'OK', result })

const avaReed = {
  id: 45,
  fullName: 'Ava Reed',
  mobileNumber: '09120000000',
  nationalId: '101',
  profileImage: '',
}

function configurePassengerPage(canViewUsers = true) {
  TestBed.configureTestingModule({
    imports: [PassengerPage],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideTransportHttp({ apiUrl: '/api' }),
      {
        provide: PASSENGER_FEATURE,
        useValue: {
          apiUrl: '/api',
          endpoints: {
            search: 'v1/passengers/search',
            users: 'users/search',
            directions: 'v1/directions/search',
            shifts: 'v1/shifts/get-shift',
            stations: 'v1/stations/search',
            lines: 'v1/lines/search',
            assign: 'v1/companys/batch',
          },
        },
      },
      { provide: PASSENGER_COMPANY, useValue: signal(1) },
      { provide: PASSENGER_LANGUAGE, useValue: signal<'fa' | 'en'>('en') },
      { provide: PASSENGER_CAN_VIEW_USERS, useValue: signal(canViewUsers) },
    ],
  })
  const fixture = TestBed.createComponent(PassengerPage)
  const http = TestBed.inject(HttpTestingController)
  fixture.detectChanges()
  return { fixture, http }
}

function headerLabels(fixture: { nativeElement: HTMLElement }) {
  return Array.from(fixture.nativeElement.querySelectorAll('thead th')).map(cell =>
    cell.textContent?.trim(),
  )
}

function buttonByLabel(fixture: { nativeElement: HTMLElement }, label: string) {
  return Array.from(fixture.nativeElement.querySelectorAll('button[hlmBtn]')).find(button =>
    button.textContent?.includes(label),
  ) as HTMLButtonElement | undefined
}

describe('PassengerPage route entry', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        unobserve = vi.fn()
        disconnect = vi.fn()
      },
    )
  })

  afterEach(() => {
    TestBed.resetTestingModule()
    vi.unstubAllGlobals()
  })

  it('loads legacy lookups on entry, dependent lookups by direction, and submits the legacy payload', () => {
    const { fixture, http } = configurePassengerPage()

    const passengers = http.expectOne('/api/v1/passengers/search')
    const directions = http.expectOne('/api/v1/directions/search')
    const shifts = http.expectOne('/api/v1/shifts/get-shift')
    expect(passengers.request.method).toBe('POST')
    expect(passengers.request.body).toMatchObject({
      companyId: 1,
      hasShift: true,
      hasStation: true,
    })
    expect(directions.request.method).toBe('POST')
    expect(directions.request.body).toEqual({ companyId: 1 })
    expect(shifts.request.method).toBe('POST')
    expect(shifts.request.body).toEqual({ companyId: 1 })

    passengers.flush(envelope({ list: [avaReed] }))
    directions.flush(envelope([{ id: 12, name: 'North Route', departureTime: '08:00' }]))
    shifts.flush(
      envelope([
        {
          id: 7,
          name: 'Morning',
          shiftGroupName: 'Day',
          startTime: '08:00',
          endTime: '16:00',
          orderNo: 1,
        },
      ]),
    )
    fixture.detectChanges()

    let selects = fixture.nativeElement.querySelectorAll('select') as NodeListOf<HTMLSelectElement>
    expect(selects[0].options[1].textContent).toContain('North Route')
    expect(selects[1].options[1].textContent).toContain('Morning')
    expect(fixture.nativeElement.textContent).toContain('Ava Reed')
    expect(fixture.nativeElement.textContent).toContain('09120000000')
    expect(headerLabels(fixture)).toEqual(['', 'Passenger name', 'Mobile number'])
    expect(buttonByLabel(fixture, 'All Passengers')).toBeTruthy()
    expect(buttonByLabel(fixture, 'All Users')).toBeTruthy()

    selects[0].selectedIndex = 1
    selects[0].dispatchEvent(new Event('change', { bubbles: true }))
    fixture.detectChanges()
    const stations = http.expectOne('/api/v1/stations/search')
    const lines = http.expectOne('/api/v1/lines/search')
    expect(stations.request.method).toBe('POST')
    expect(stations.request.body).toEqual({ companyId: 1, directionId: 12, name: '' })
    expect(lines.request.method).toBe('POST')
    expect(lines.request.body).toEqual({ directionId: 12 })
    stations.flush(envelope([{ id: 31, name: 'Central Stop' }]))
    lines.flush(envelope([{ id: 41, name: 'Blue Line' }]))
    fixture.detectChanges()

    selects = fixture.nativeElement.querySelectorAll('select') as NodeListOf<HTMLSelectElement>
    for (const select of [selects[1], selects[2], selects[3]]) {
      select.selectedIndex = 1
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const passengerCheckbox = fixture.nativeElement.querySelector(
      'tbody input[type="checkbox"]',
    ) as HTMLInputElement
    passengerCheckbox.checked = true
    passengerCheckbox.dispatchEvent(new Event('change', { bubbles: true }))
    fixture.detectChanges()
    const submit = buttonByLabel(fixture, 'Register') as HTMLButtonElement
    submit.click()
    const assignment = http.expectOne('/api/v1/companys/batch')
    expect(assignment.request.method).toBe('POST')
    expect(assignment.request.body).toMatchObject({
      passengerIds: [45],
      shiftId: 7,
      stationId: 31,
      lineId: 41,
    })
    expect(assignment.request.body.fromDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    assignment.flush(envelope(true))
    http.expectOne('/api/v1/passengers/search').flush(envelope({ list: [avaReed] }))
    http.verify()
  })

  it('toggles to All Users, loads users, and routes search by the users list page logic', () => {
    const { fixture, http } = configurePassengerPage()

    http.expectOne('/api/v1/passengers/search').flush(envelope({ list: [avaReed] }))
    http.expectOne('/api/v1/directions/search').flush(envelope([]))
    http.expectOne('/api/v1/shifts/get-shift').flush(envelope([]))
    fixture.detectChanges()

    const usersToggle = buttonByLabel(fixture, 'All Users') as HTMLButtonElement
    const passengersToggle = buttonByLabel(fixture, 'All Passengers') as HTMLButtonElement
    expect(passengersToggle.getAttribute('aria-pressed')).toBe('true')
    expect(usersToggle.getAttribute('aria-pressed')).toBe('false')

    usersToggle.click()
    fixture.detectChanges()

    const initialUsers = http.expectOne('/api/users/search')
    expect(initialUsers.request.method).toBe('POST')
    expect(initialUsers.request.body).toEqual({
      companyId: 1,
      fullName: '',
      nationalId: '',
      pageNumber: 1,
      pageSize: 100,
    })
    initialUsers.flush(
      envelope({
        list: [
          { id: 7, fullName: 'Bob Lane', nationalId: '0012345678', role: 'Manager' },
          { id: 8, fullName: 'Ada Rose', nationalId: '0098765432', role: 'Operator' },
        ],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          pageSize: 100,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      }),
    )
    fixture.detectChanges()

    expect(buttonByLabel(fixture, 'All Users')?.getAttribute('aria-pressed')).toBe('true')
    expect(fixture.nativeElement.textContent).toContain('Bob Lane')
    expect(fixture.nativeElement.textContent).toContain('0012345678')
    expect(headerLabels(fixture)).toEqual(['', 'Name', 'National ID', 'Role'])
    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(4)
    expect(fixture.nativeElement.querySelectorAll('tbody input[type="checkbox"]').length).toBe(2)
    expect(buttonByLabel(fixture, 'Register')).toBeTruthy()
    expect(fixture.nativeElement.querySelector('#passenger-assignment-date')).toBeTruthy()

    const page = fixture.componentInstance as unknown as { search(query: string): void }

    page.search('0012345678')
    const digitSearch = http.expectOne('/api/users/search')
    expect(digitSearch.request.body).toMatchObject({
      companyId: 1,
      fullName: '',
      nationalId: '0012345678',
    })
    digitSearch.flush(
      envelope({
        list: [{ id: 7, fullName: 'Bob Lane', nationalId: '0012345678', role: 'Manager' }],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          pageSize: 100,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      }),
    )
    fixture.detectChanges()

    page.search('Ada')
    const nameSearch = http.expectOne('/api/users/search')
    expect(nameSearch.request.body).toMatchObject({
      companyId: 1,
      fullName: 'Ada',
      nationalId: '',
    })
    nameSearch.flush(
      envelope({
        list: [{ id: 8, fullName: 'Ada Rose', nationalId: '0098765432', role: 'Operator' }],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          pageSize: 100,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      }),
    )
    fixture.detectChanges()
    expect(fixture.nativeElement.textContent).toContain('Ada Rose')

    const passengersReturn = buttonByLabel(fixture, 'All Passengers') as HTMLButtonElement
    passengersReturn.click()
    fixture.detectChanges()

    const passengersAgain = http.expectOne('/api/v1/passengers/search')
    expect(passengersAgain.request.body).toMatchObject({
      companyId: 1,
      hasShift: true,
      hasStation: true,
    })
    expect(passengersAgain.request.body.fullName).toBeUndefined()
    passengersAgain.flush(envelope({ list: [avaReed] }))
    fixture.detectChanges()
    expect(headerLabels(fixture)).toEqual(['', 'Passenger name', 'Mobile number'])
    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(4)
    expect(fixture.nativeElement.textContent).toContain('Ava Reed')
    http.verify()
  })

  it('registers selected users with the assignment form in the users view', () => {
    const { fixture, http } = configurePassengerPage()

    http.expectOne('/api/v1/passengers/search').flush(envelope({ list: [avaReed] }))
    http.expectOne('/api/v1/directions/search').flush(envelope([{ id: 12, name: 'North Route' }]))
    http.expectOne('/api/v1/shifts/get-shift').flush(envelope([{ id: 7, name: 'Morning' }]))
    fixture.detectChanges()

    const usersToggle = buttonByLabel(fixture, 'All Users') as HTMLButtonElement
    usersToggle.click()
    fixture.detectChanges()

    const users = envelope({
      list: [
        { id: 7, fullName: 'Bob Lane', nationalId: '0012345678', role: 'Manager' },
        { id: 8, fullName: 'Ada Rose', nationalId: '0098765432', role: 'Operator' },
      ],
      pagination: {
        currentPage: 1,
        totalPages: 1,
        pageSize: 100,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    })
    http.expectOne('/api/users/search').flush(users)
    fixture.detectChanges()

    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(4)
    expect(buttonByLabel(fixture, 'Register')).toBeTruthy()

    const headerCheckbox = fixture.nativeElement.querySelector(
      'thead input[type="checkbox"]',
    ) as HTMLInputElement
    headerCheckbox.checked = true
    headerCheckbox.dispatchEvent(new Event('change', { bubbles: true }))
    fixture.detectChanges()
    let rowCheckboxes = fixture.nativeElement.querySelectorAll(
      'tbody input[type="checkbox"]',
    ) as NodeListOf<HTMLInputElement>
    expect(rowCheckboxes[0].checked).toBe(true)
    expect(rowCheckboxes[1].checked).toBe(true)

    rowCheckboxes[1].checked = false
    rowCheckboxes[1].dispatchEvent(new Event('change', { bubbles: true }))
    fixture.detectChanges()

    let selects = fixture.nativeElement.querySelectorAll('select') as NodeListOf<HTMLSelectElement>
    selects[0].selectedIndex = 1
    selects[0].dispatchEvent(new Event('change', { bubbles: true }))
    fixture.detectChanges()
    const stations = http.expectOne('/api/v1/stations/search')
    const lines = http.expectOne('/api/v1/lines/search')
    expect(stations.request.body).toEqual({ companyId: 1, directionId: 12, name: '' })
    expect(lines.request.body).toEqual({ directionId: 12 })
    stations.flush(envelope([{ id: 31, name: 'Central Stop' }]))
    lines.flush(envelope([{ id: 41, name: 'Blue Line' }]))
    fixture.detectChanges()

    selects = fixture.nativeElement.querySelectorAll('select') as NodeListOf<HTMLSelectElement>
    for (const select of [selects[1], selects[2], selects[3]]) {
      select.selectedIndex = 1
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    fixture.detectChanges()

    const submit = buttonByLabel(fixture, 'Register') as HTMLButtonElement
    expect(submit.disabled).toBe(false)
    submit.click()
    const assignment = http.expectOne('/api/v1/companys/batch')
    expect(assignment.request.body).toMatchObject({
      passengerIds: [7],
      shiftId: 7,
      stationId: 31,
      lineId: 41,
    })
    expect(assignment.request.body.fromDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    assignment.flush(envelope(true))
    http.expectOne('/api/users/search').flush(users)
    fixture.detectChanges()

    expect(fixture.nativeElement.textContent).toContain('Registration completed.')
    rowCheckboxes = fixture.nativeElement.querySelectorAll(
      'tbody input[type="checkbox"]',
    ) as NodeListOf<HTMLInputElement>
    expect(rowCheckboxes[0].checked).toBe(false)
    expect(rowCheckboxes[1].checked).toBe(false)
    http.verify()
  })

  it('keeps the user view toggle hidden without session permission', () => {
    const { fixture, http } = configurePassengerPage(false)

    http.expectOne('/api/v1/passengers/search').flush(envelope({ list: [avaReed] }))
    http.expectOne('/api/v1/directions/search').flush(envelope([]))
    http.expectOne('/api/v1/shifts/get-shift').flush(envelope([]))
    fixture.detectChanges()

    expect(buttonByLabel(fixture, 'All Passengers')).toBeUndefined()
    expect(buttonByLabel(fixture, 'All Users')).toBeUndefined()
    expect(fixture.nativeElement.textContent).toContain('Ava Reed')
    http.expectNone('/api/users/search')
    http.verify()
  })
})
