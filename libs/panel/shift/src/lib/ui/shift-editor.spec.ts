import { signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router'
import {
  ShiftGroup,
  ShiftTime,
  ShiftType,
  SchedulingApi,
} from '@org/transport-scheduling-data-access'
import { BehaviorSubject, of } from 'rxjs'
import { ShiftEditor } from './shift-editor'
import { SHIFT_FEATURE, SHIFT_LANGUAGE, SHIFT_MANAGE } from '../shift.routes'

describe('ShiftEditor', () => {
  it('opens the group form and renders Shift Type options fetched from the API', async () => {
    const groups: readonly ShiftGroup[] = []
    const types: readonly ShiftType[] = [{ id: 3, name: 'Production' }]
    const times: readonly ShiftTime[] = [{ id: 5, name: 'Morning', shiftTime: '07:00:00' }]
    const language = signal<'en' | 'fa'>('en')
    const api = {
      companyId: signal<number | null>(12),
      listGroups: vi.fn(() => of(groups)),
      listTypes: vi.fn(() => of(types)),
      listShiftTimes: vi.fn(() => of(times)),
      detail: vi.fn(() => of(null)),
      saveGroup: vi.fn(),
      saveShift: vi.fn(),
    }
    TestBed.configureTestingModule({
      imports: [ShiftEditor],
      providers: [
        provideRouter([]),
        { provide: SchedulingApi, useValue: api },
        { provide: SHIFT_FEATURE, useValue: { deniedMessage: 'Denied' } },
        { provide: SHIFT_MANAGE, useValue: signal(true) },
        { provide: SHIFT_LANGUAGE, useValue: language },
      ],
    })
    const fixture = TestBed.createComponent(ShiftEditor)
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()

    const addGroup = fixture.nativeElement.querySelector(
      '[aria-label="Create shift group"]',
    ) as HTMLButtonElement
    expect(addGroup).toBeTruthy()
    addGroup.click()
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()

    expect(api.listTypes).toHaveBeenCalledOnce()
    expect(document.body.textContent).toContain('Create shift group')
    expect(document.body.querySelector('#group-type option[value="3"]')?.textContent).toContain(
      'Production',
    )

    language.set('fa')
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    expect(document.body.textContent).toContain('ایجاد گروه شیفت')
    expect(document.body.textContent).toContain('نوع شیفت')
  })

  it('preselects the shift group and shift times of the shift being edited', async () => {
    const groups: readonly ShiftGroup[] = [
      { id: 5, name: 'Group A' },
      { id: 6, name: 'Group B' },
    ]
    const types: readonly ShiftType[] = []
    const times: readonly ShiftTime[] = [
      { id: 7, companyId: 12, name: 'Morning', shiftTime: '07:00:00' },
      { id: 8, companyId: 12, name: 'Evening', shiftTime: '19:00:00' },
    ]
    const routeParams = new BehaviorSubject(convertToParamMap({ id: '2' }))
    const api = {
      companyId: signal<number | null>(12),
      listGroups: vi.fn(() => of(groups)),
      listTypes: vi.fn(() => of(types)),
      listShiftTimes: vi.fn(() => of(times)),
      detail: vi.fn(() =>
        of({
          id: 2,
          shiftGroupName: 'Group A',
          name: 'Morning shift',
          shiftGroupId: 5,
          entranceShiftTimeId: 7,
          returnShiftTimeId: 8,
          orderNo: 1,
        }),
      ),
      saveGroup: vi.fn(),
      saveShift: vi.fn(),
    }
    TestBed.configureTestingModule({
      imports: [ShiftEditor],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: routeParams.asObservable(),
            snapshot: { paramMap: routeParams.value },
          },
        },
        { provide: SchedulingApi, useValue: api },
        { provide: SHIFT_FEATURE, useValue: { deniedMessage: 'Denied' } },
        { provide: SHIFT_MANAGE, useValue: signal(true) },
        { provide: SHIFT_LANGUAGE, useValue: signal<'en' | 'fa'>('en') },
      ],
    })
    const fixture = TestBed.createComponent(ShiftEditor)
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()

    const group = fixture.nativeElement.querySelector('#shift-group') as HTMLSelectElement
    expect(group.value).toBe('5')
    expect(group.selectedOptions[0]?.textContent?.trim()).toBe('Group A')
    const outbound = fixture.nativeElement.querySelector('#shift-outbound') as HTMLSelectElement
    expect(outbound.value).toBe('7')
    const returned = fixture.nativeElement.querySelector('#shift-return') as HTMLSelectElement
    expect(returned.value).toBe('8')
  })

  it('loads the edit form for a shift whose outbound and return services are not set', async () => {
    const groups: readonly ShiftGroup[] = [{ id: 5, name: 'Group A' }]
    const types: readonly ShiftType[] = []
    const times: readonly ShiftTime[] = [
      { id: 7, companyId: 12, name: 'Morning', shiftTime: '07:00:00' },
    ]
    const routeParams = new BehaviorSubject(convertToParamMap({ id: '2' }))
    const api = {
      companyId: signal<number | null>(12),
      listGroups: vi.fn(() => of(groups)),
      listTypes: vi.fn(() => of(types)),
      listShiftTimes: vi.fn(() => of(times)),
      detail: vi.fn(() =>
        of({
          id: 2,
          shiftGroupName: 'Group A',
          name: 'Morning shift',
          shiftGroupId: 5,
          entranceShiftTimeId: null,
          returnShiftTimeId: null,
          orderNo: 1,
        }),
      ),
      saveGroup: vi.fn(),
      saveShift: vi.fn(),
    }
    TestBed.configureTestingModule({
      imports: [ShiftEditor],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: routeParams.asObservable(),
            snapshot: { paramMap: routeParams.value },
          },
        },
        { provide: SchedulingApi, useValue: api },
        { provide: SHIFT_FEATURE, useValue: { deniedMessage: 'Denied' } },
        { provide: SHIFT_MANAGE, useValue: signal(true) },
        { provide: SHIFT_LANGUAGE, useValue: signal<'en' | 'fa'>('en') },
      ],
    })
    const fixture = TestBed.createComponent(ShiftEditor)
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()

    expect(document.body.textContent).not.toContain('Unable to load shift data.')
    const group = fixture.nativeElement.querySelector('#shift-group') as HTMLSelectElement
    expect(group.value).toBe('5')
    const outbound = fixture.nativeElement.querySelector('#shift-outbound') as HTMLSelectElement
    expect(outbound.value).toBe('')
    const returned = fixture.nativeElement.querySelector('#shift-return') as HTMLSelectElement
    expect(returned.value).toBe('')
  })
})
