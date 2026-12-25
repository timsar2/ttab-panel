import { signal } from '@angular/core'
import { ComponentFixture, TestBed } from '@angular/core/testing'
import { DriverApi } from '../driver-pwa-feature/driver.api'
import { DRIVER_FEATURE_CONFIG } from '../driver-pwa-feature/driver.config'
import { DriverProfilePage } from './profile.page'

describe('DriverProfilePage', () => {
  let fixture: ComponentFixture<DriverProfilePage>
  let api: {
    profile: ReturnType<typeof vi.fn>
    provinces: ReturnType<typeof vi.fn>
    cities: ReturnType<typeof vi.fn>
    updateProfile: ReturnType<typeof vi.fn>
  }

  beforeEach(async () => {
    api = {
      profile: vi.fn().mockResolvedValue({
        id: 3,
        firstName: 'محمدرضا',
        lastName: 'گلاب',
        mobileNumber: '09123630940',
        provinceName: 'خوزستان',
        cityName: ' دزفول',
        cityId: 183,
      }),
      provinces: vi.fn().mockResolvedValue([
        { id: 4, name: 'ایلام' },
        { id: 5, name: 'خوزستان' },
      ]),
      cities: vi.fn().mockResolvedValue([
        { id: 182, name: 'دشت ازدگان' },
        { id: 183, name: ' دزفول' },
      ]),
      updateProfile: vi.fn().mockResolvedValue(undefined),
    }
    await TestBed.configureTestingModule({
      imports: [DriverProfilePage],
      providers: [
        { provide: DriverApi, useValue: api },
        {
          provide: DRIVER_FEATURE_CONFIG,
          useValue: { identity: () => ({}), language: signal<'fa' | 'en'>('en') },
        },
      ],
    }).compileComponents()
    fixture = TestBed.createComponent(DriverProfilePage)
  })

  it('selects the province and city returned by the profile response', async () => {
    fixture.detectChanges()
    await vi.waitFor(() => {
      fixture.detectChanges()
      expect(api.cities).toHaveBeenCalledWith(5)
    })
    await fixture.whenStable()
    fixture.detectChanges()

    const selects = fixture.nativeElement.querySelectorAll(
      'select',
    ) as NodeListOf<HTMLSelectElement>
    const [province, city] = Array.from(selects)

    expect(province.value).toBe('5')
    expect(city.value).toBe('183')
  })
})
