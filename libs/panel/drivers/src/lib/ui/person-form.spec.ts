import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { By } from '@angular/platform-browser'
import { personId, type PersonDetail } from '@org/transport-people-data-access'
import { LocationPickerComponent } from '@org/shared-maps'
import { FileUploadControl } from '@org/ui-forms'
import type { DriverFeatureConfig } from '../driver.routes'
import { DRIVER_FEATURE } from '../driver.routes'
import { DriverPersonForm, DriverPersonSubmission } from './person-form'

const envelope = (result: unknown) => ({ code: '2000', massage: null, result })

function personDetail(): PersonDetail {
  return {
    id: personId(12),
    firstName: 'Sam',
    lastName: 'Driver',
    email: 'sam@example.test',
    nationalId: '0012345678',
    provinceName: 'Province',
    cityName: 'Approved city',
    cityId: 11,
    address: 'Main Street',
    postalCode: '0012345678',
    lat: 35.7,
    lng: 51.4,
    mobileNumber: '09123456789',
    phoneNumber: null,
    profileImage: null,
  }
}

async function flushStates() {
  const http = TestBed.inject(HttpTestingController)
  await Promise.resolve()
  http.expectOne('/api/states').flush(envelope([]))
}

describe('reusable driver Person Signal Form', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DRIVER_FEATURE, useValue: { apiUrl: '/api' } as DriverFeatureConfig },
      ],
    })
  })
  afterEach(() => {
    const http = TestBed.inject(HttpTestingController)
    http.match('/api/states').forEach(request => request.flush(envelope([])))
    http.verify()
    TestBed.resetTestingModule()
  })
  it('gates untouched errors and emits only a valid typed draft', async () => {
    const fixture = TestBed.createComponent(DriverPersonForm)
    fixture.componentRef.setInput('allowed', true)
    const saved: DriverPersonSubmission[] = []
    fixture.componentInstance.submitted.subscribe(value => saved.push(value))
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    await flushStates()
    const root = fixture.nativeElement as HTMLElement
    expect(root.querySelector('hlm-field-error')).toBeNull()
    root
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await fixture.whenStable()
    fixture.detectChanges()
    expect(saved).toEqual([])
    expect(root.textContent).toContain('Enter a mobile number.')
    const input = root.querySelector<HTMLInputElement>('#person-mobileNumber')
    if (!input) throw new Error('Missing mobile input')
    input.value = '09123456789'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const national = root.querySelector<HTMLInputElement>('#person-nationalId')
    if (!national) throw new Error('Missing national ID input')
    national.value = '0012345678'
    national.dispatchEvent(new Event('input', { bubbles: true }))
    fixture.detectChanges()
    root
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await fixture.whenStable()
    expect(saved[0]?.draft.mobileNumber).toBe('09123456789')
    expect(saved[0]?.draft.nationalId).toBe('0012345678')
    expect(saved[0]?.image).toBeNull()
  })
  it('defaults to denied and does not submit side-effectful creation', async () => {
    const fixture = TestBed.createComponent(DriverPersonForm)
    const output = vi.fn()
    fixture.componentInstance.submitted.subscribe(output)
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    await flushStates()
    expect(
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input')?.disabled,
    ).toBe(true)
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'))
    expect(output).not.toHaveBeenCalled()
  })
  it('cascades province and city lookups and keeps stored coordinates', async () => {
    const fixture = TestBed.createComponent(DriverPersonForm)
    fixture.componentRef.setInput('allowed', true)
    fixture.componentRef.setInput('original', personDetail())
    const saved: DriverPersonSubmission[] = []
    fixture.componentInstance.submitted.subscribe(value => saved.push(value))
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    const http = TestBed.inject(HttpTestingController)
    http.expectOne('/api/states').flush(
      envelope([
        { id: 3, name: 'Province' },
        { id: 4, name: 'Other province' },
      ]),
    )
    await fixture.whenStable()
    fixture.detectChanges()
    const root = fixture.nativeElement as HTMLElement
    const province = root.querySelector<HTMLSelectElement>('#person-province')
    if (!province) throw new Error('Missing province lookup')
    expect(province.value).toBe('3')
    const cities = http.expectOne(request => request.url === '/api/states/cities')
    expect(cities.request.body).toEqual({ provinceId: 3 })
    cities.flush(envelope([{ id: 11, name: 'Approved city' }]))
    await fixture.whenStable()
    fixture.detectChanges()
    const city = root.querySelector<HTMLSelectElement>('#person-city')
    if (!city) throw new Error('Missing city lookup')
    expect(city.value).toBe('11')
    expect(city.options[1].textContent).toBe('Approved city')
    const picker = fixture.debugElement.query(By.directive(LocationPickerComponent))
      .componentInstance as LocationPickerComponent
    expect((root.querySelector('#person-location') as HTMLInputElement | null)?.value).toBe(
      '35.7, 51.4',
    )
    picker.locationChange.emit({ lat: 36.1, lng: 52.2 })
    fixture.detectChanges()
    province.value = '4'
    province.dispatchEvent(new Event('change', { bubbles: true }))
    await fixture.whenStable()
    fixture.detectChanges()
    expect(city.value).toBe('')
    http
      .expectOne(request => request.url === '/api/states/cities')
      .flush(envelope([{ id: 22, name: 'Other city' }]))
    await fixture.whenStable()
    fixture.detectChanges()
    expect(city.value).toBe('')
    root
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await fixture.whenStable()
    expect(saved).toHaveLength(1)
    expect(saved[0]?.draft).toMatchObject({
      cityId: '',
      latitude: '36.1',
      longitude: '52.2',
    })
    expect(saved[0]?.image).toBeNull()
  })
})
