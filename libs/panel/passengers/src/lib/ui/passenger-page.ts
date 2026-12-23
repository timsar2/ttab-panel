import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core'
import { FormsModule } from '@angular/forms'
import { ActivatedRoute } from '@angular/router'
import { TransportHttp, transportRecord, unwrapTransport } from '@org/transport-http'
import { AutocompleteSearch, JalaliDatePicker, type BilingualText } from '@org/ui-forms'
import { HlmButton } from '@spartan-ng/helm/button'
import { Subscription, finalize } from 'rxjs'
import {
  PassengerAssignment,
  PassengerOption,
  PassengerRow,
  UserListRow,
  passengerSearchPayload,
} from '../passengers.models'
import {
  PASSENGER_CAN_VIEW_USERS,
  PASSENGER_COMPANY,
  PASSENGER_FEATURE,
  PASSENGER_LANGUAGE,
} from '../passengers.routes'

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid server response.')
  return value as Record<string, unknown>
}

function list<T>(value: unknown, decode: (row: unknown) => T): readonly T[] {
  const envelope = Array.isArray(value) ? null : record(value)
  const result =
    envelope && typeof envelope['code'] === 'string'
      ? unwrapTransport(value, response => response)
      : envelope && Object.prototype.hasOwnProperty.call(envelope, 'result')
        ? envelope['result']
        : value
  const rows = Array.isArray(result) ? result : record(result)['list']
  if (!Array.isArray(rows)) throw new Error('Invalid list response.')
  return rows.map(decode)
}

function decodePassenger(value: unknown): PassengerRow {
  const row = record(value)
  if (typeof row['id'] !== 'number') throw new Error('Invalid passenger row.')
  return {
    id: row['id'],
    fullName: typeof row['fullName'] === 'string' ? row['fullName'] : '',
    mobileNumber: typeof row['mobileNumber'] === 'string' ? row['mobileNumber'] : '',
    nationalId: typeof row['nationalId'] === 'string' ? row['nationalId'] : '',
    profileImage: typeof row['profileImage'] === 'string' ? row['profileImage'] : '',
  }
}

function decodeOption(value: unknown): PassengerOption {
  const row = transportRecord(value)
  if (typeof row['id'] !== 'number' || typeof row['name'] !== 'string')
    throw new Error('Invalid lookup row.')
  return { id: row['id'], name: row['name'] }
}

function decodeUser(value: unknown): UserListRow {
  const row = record(value)
  const raw = row['id']
  const id =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d+$/.test(raw)
        ? Number(raw)
        : null
  if (id === null) throw new Error('Invalid user row.')
  return {
    id,
    fullName: typeof row['fullName'] === 'string' ? row['fullName'] : '',
    nationalId: typeof row['nationalId'] === 'string' ? row['nationalId'] : '',
    role: typeof row['role'] === 'string' ? row['role'] : '',
  }
}

type ListRow = PassengerRow | UserListRow

const copy = {
  fa: {
    title: 'مسافران',
    name: 'نام مسافر',
    mobileNumber: 'شماره همراه',
    date: 'تاریخ',
    direction: 'مسیر',
    shift: 'شیفت',
    station: 'نام ایستگاه',
    line: 'نام خط',
    register: 'ثبت',
    loading: 'در حال بارگذاری...',
    empty: 'مسافری یافت نشد',
    emptyUsers: 'کاربری یافت نشد',
    retry: 'بارگذاری مجدد',
    select: 'انتخاب',
    allPassengers: 'همه مسافران',
    allUsers: 'همه کاربران',
    filterGroup: 'فیلتر فهرست',
    userName: 'نام',
    nationalId: 'کد ملی',
    role: 'نقش',
    selectAllPassengers: 'انتخاب همه مسافران',
    selectAllUsers: 'انتخاب همه کاربران',
  },
  en: {
    title: 'Passengers',
    name: 'Passenger name',
    mobileNumber: 'Mobile number',
    date: 'Date',
    direction: 'Direction',
    shift: 'Shift',
    station: 'Station name',
    line: 'Line name',
    register: 'Register',
    loading: 'Loading...',
    empty: 'No passengers found',
    emptyUsers: 'No users found',
    retry: 'Retry',
    select: 'Select',
    allPassengers: 'All Passengers',
    allUsers: 'All Users',
    filterGroup: 'List filter',
    userName: 'Name',
    nationalId: 'National ID',
    role: 'Role',
    selectAllPassengers: 'Select all passengers',
    selectAllUsers: 'Select all users',
  },
} as const
const passengerSearchCopy = {
  label: { en: 'Passenger name', fa: 'نام مسافر' },
  placeholder: { en: 'Passenger name', fa: 'نام مسافر' },
  clear: { en: 'Clear', fa: 'پاک کردن' },
  loading: { en: 'Loading...', fa: 'در حال بارگذاری...' },
  minimum: { en: 'Enter at least two characters', fa: 'حداقل دو حرف وارد کنید' },
  empty: { en: 'No passengers found', fa: 'مسافری یافت نشد' },
} satisfies Record<string, BilingualText>
const userSearchCopy = {
  label: { en: 'Search users', fa: 'جستجوی کاربر' },
  placeholder: { en: 'Name or national ID', fa: 'نام یا کد ملی' },
  clear: { en: 'Clear', fa: 'پاک کردن' },
  loading: { en: 'Loading...', fa: 'در حال بارگذاری...' },
  minimum: { en: 'Enter at least two characters', fa: 'حداقل دو حرف وارد کنید' },
  empty: { en: 'No users found', fa: 'کاربری یافت نشد' },
} satisfies Record<string, BilingualText>

@Component({
  selector: 'lib-passenger-page',
  imports: [FormsModule, AutocompleteSearch, HlmButton, JalaliDatePicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0 p-4 md:p-8' },
  template: `
    <h1 class="mb-6 text-2xl font-semibold">{{ text().title }}</h1>
    @if (canViewUsers()) {
      <div class="mb-5 flex flex-wrap gap-2" role="group" [attr.aria-label]="text().filterGroup">
        <button
          hlmBtn
          type="button"
          class="min-h-11"
          [variant]="view() === 'passengers' ? 'default' : 'outline'"
          [attr.aria-pressed]="view() === 'passengers'"
          (click)="setView('passengers')"
        >
          {{ text().allPassengers }}
        </button>
        <button
          hlmBtn
          type="button"
          class="min-h-11"
          [variant]="view() === 'users' ? 'default' : 'outline'"
          [attr.aria-pressed]="view() === 'users'"
          (click)="setView('users')"
        >
          {{ text().allUsers }}
        </button>
      </div>
    }
    <section
      class="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5"
      aria-label="{{ text().title }}"
    >
      <lib-autocomplete-search
        [id]="view() === 'users' ? 'user-search' : 'passenger-name'"
        [language]="language()"
        [label]="searchCopy().label"
        [placeholder]="searchCopy().placeholder"
        [clearLabel]="searchCopy().clear"
        [loadingLabel]="searchCopy().loading"
        [minimumQueryLabel]="searchCopy().minimum"
        [emptyLabel]="searchCopy().empty"
        [query]="query()"
        [options]="suggestions()"
        [loading]="loading()"
        [optionId]="optionId"
        [optionLabel]="optionLabel"
        [optionDescription]="optionDescription"
        (queryRequested)="search($event)"
        (optionSelected)="selectSuggestion($event)"
      />
      <div class="grid gap-1 text-sm">
        <label for="passenger-assignment-date">{{ text().date }}</label>
        <lib-jalali-date-picker
          inputId="passenger-assignment-date"
          [language]="language()"
          [value]="fromDate"
          (valueChange)="fromDate = $event ?? ''"
        />
      </div>
      <label class="grid gap-1 text-sm"
        >{{ text().direction
        }}<select
          class="bg-background min-h-11 rounded-md border px-3"
          [ngModel]="directionId()"
          (ngModelChange)="selectDirection($event)"
        >
          <option [ngValue]="null">{{ text().select }}</option>
          @for (item of directions(); track item.id) {
            <option [ngValue]="item.id">{{ item.name }}</option>
          }
        </select></label
      >
      <label class="grid gap-1 text-sm"
        >{{ text().shift
        }}<select class="bg-background min-h-11 rounded-md border px-3" [(ngModel)]="shiftId">
          <option [ngValue]="null">{{ text().select }}</option>
          @for (item of shifts(); track item.id) {
            <option [ngValue]="item.id">{{ item.name }}</option>
          }
        </select></label
      >
      <label class="grid gap-1 text-sm"
        >{{ text().station
        }}<select
          class="bg-background min-h-11 rounded-md border px-3"
          [(ngModel)]="stationId"
          [disabled]="!directionId()"
        >
          <option [ngValue]="null">{{ text().select }}</option>
          @for (item of stations(); track item.id) {
            <option [ngValue]="item.id">{{ item.name }}</option>
          }
        </select></label
      >
      <label class="grid gap-1 text-sm"
        >{{ text().line
        }}<select
          class="bg-background min-h-11 rounded-md border px-3"
          [(ngModel)]="lineId"
          [disabled]="!directionId()"
        >
          <option [ngValue]="null">{{ text().select }}</option>
          @for (item of lines(); track item.id) {
            <option [ngValue]="item.id">{{ item.name }}</option>
          }
        </select></label
      >
    </section>
    @if (error()) {
      <div role="alert" class="border-destructive mb-4 rounded border p-3">
        {{ error() }}
        <button type="button" class="underline" (click)="retry()">
          {{ text().retry }}
        </button>
      </div>
    }
    @if (loading() && !activeRows().length) {
      <p role="status">{{ text().loading }}</p>
    }
    @if (!loading() && !activeRows().length && !error()) {
      <p>{{ view() === 'users' ? text().emptyUsers : text().empty }}</p>
    }
    @if (activeRows().length) {
      <div class="overflow-x-auto rounded-md border">
        <table class="w-full table-fixed text-start text-sm">
          @if (view() === 'users') {
            <thead>
              <tr class="border-b">
                <th class="w-12 p-3 text-center align-middle">
                  <input
                    type="checkbox"
                    [attr.aria-label]="text().selectAllUsers"
                    [checked]="allSelected()"
                    (change)="selectAll($event)"
                  />
                </th>
                <th class="p-3 text-start align-middle">{{ text().userName }}</th>
                <th class="p-3 text-start align-middle">{{ text().nationalId }}</th>
                <th class="p-3 text-start align-middle">{{ text().role }}</th>
              </tr>
            </thead>
            <tbody>
              @for (row of userRows(); track row.id) {
                <tr class="border-b last:border-0">
                  <td class="p-3 text-center align-middle">
                    <input
                      type="checkbox"
                      [attr.aria-label]="row.fullName"
                      [checked]="selected().has(row.id)"
                      (change)="toggle(row.id, $event)"
                    />
                  </td>
                  <td class="p-3 text-start align-middle">{{ row.fullName }}</td>
                  <td class="p-3 text-start align-middle">{{ row.nationalId }}</td>
                  <td class="p-3 text-start align-middle">{{ row.role }}</td>
                </tr>
              }
            </tbody>
          } @else {
            <thead>
              <tr class="border-b">
                <th class="w-12 p-3 text-center align-middle">
                  <input
                    type="checkbox"
                    [attr.aria-label]="text().selectAllPassengers"
                    [checked]="allSelected()"
                    (change)="selectAll($event)"
                  />
                </th>
                <th class="p-3 text-start align-middle">{{ text().name }}</th>
                <th class="p-3 text-start align-middle">{{ text().mobileNumber }}</th>
              </tr>
            </thead>
            <tbody>
              @for (row of rows(); track row.id) {
                <tr class="border-b last:border-0">
                  <td class="p-3 text-center align-middle">
                    <input
                      type="checkbox"
                      [attr.aria-label]="row.fullName"
                      [checked]="selected().has(row.id)"
                      (change)="toggle(row.id, $event)"
                    />
                  </td>
                  <td class="p-3 text-start align-middle">{{ row.fullName }}</td>
                  <td class="p-3 text-start align-middle">{{ row.mobileNumber }}</td>
                </tr>
              }
            </tbody>
          }
        </table>
      </div>
    }
    <button
      hlmBtn
      type="button"
      class="mt-5 min-h-11"
      [disabled]="saving() || selected().size === 0 || !shiftId || !stationId || !fromDate"
      (click)="register()"
    >
      {{ text().register }}
    </button>
    @if (notice()) {
      <p role="status" class="mt-3">{{ notice() }}</p>
    }
  `,
})
export class PassengerPage {
  protected readonly config = inject(PASSENGER_FEATURE)
  private readonly companyId = inject(PASSENGER_COMPANY)
  protected readonly language = inject(PASSENGER_LANGUAGE)
  protected readonly canViewUsers = inject(PASSENGER_CAN_VIEW_USERS)
  private readonly route = inject(ActivatedRoute)
  protected readonly http = inject(TransportHttp)
  protected readonly text = computed(() => copy[this.language()])
  protected readonly view = signal<'passengers' | 'users'>('passengers')
  protected readonly searchCopy = computed(() =>
    this.view() === 'users' ? userSearchCopy : passengerSearchCopy,
  )
  protected readonly rows = signal<readonly PassengerRow[]>([])
  protected readonly userRows = signal<readonly UserListRow[]>([])
  protected readonly activeRows = computed<readonly ListRow[]>(() =>
    this.view() === 'users' ? this.userRows() : this.rows(),
  )
  protected readonly directions = signal<readonly PassengerOption[]>([])
  protected readonly shifts = signal<readonly PassengerOption[]>([])
  protected readonly stations = signal<readonly PassengerOption[]>([])
  protected readonly lines = signal<readonly PassengerOption[]>([])
  protected readonly selected = signal<ReadonlySet<number>>(new Set())
  protected readonly directionId = signal<number | null>(null)
  protected readonly query = signal('')
  protected readonly loading = signal(false)
  protected readonly saving = signal(false)
  protected readonly error = signal('')
  protected readonly notice = signal('')
  protected readonly suggestions = computed<readonly ListRow[]>(() => {
    const raw = this.query().trim()
    const query = raw.toLocaleLowerCase()
    if (this.view() === 'users') {
      const digitsOnly = /^\d+$/.test(raw)
      return this.userRows().filter(row =>
        digitsOnly
          ? row.nationalId.includes(raw)
          : row.fullName.toLocaleLowerCase().includes(query),
      )
    }
    return this.rows().filter(row => row.fullName.toLocaleLowerCase().includes(query))
  })
  protected readonly allSelected = computed(() => {
    const active = this.activeRows()
    return active.length > 0 && active.every(row => this.selected().has(row.id))
  })
  protected shiftId: number | null = null
  protected stationId: number | null = null
  protected lineId: number | null = null
  protected fromDate = new Date().toISOString().slice(0, 10)
  private readonly assignedOnly = this.route.snapshot.data['assignmentMode'] !== 'add'
  private searchRequest = 0
  protected readonly optionId = (row: ListRow) => String(row.id)
  protected readonly optionLabel = (row: ListRow): BilingualText => ({
    en: row.fullName,
    fa: row.fullName,
  })
  protected readonly optionDescription = (row: ListRow): BilingualText | null =>
    row.nationalId ? { en: row.nationalId, fa: row.nationalId } : null

  constructor() {
    effect(onCleanup => {
      const companyId = this.companyId()
      const subscriptions = new Subscription()
      this.rows.set([])
      this.userRows.set([])
      this.selected.set(new Set())
      this.directions.set([])
      this.shifts.set([])
      this.stations.set([])
      this.lines.set([])
      if (companyId !== null) {
        subscriptions.add(
          this.http
            .request('POST', this.config.endpoints.directions, value => list(value, decodeOption), {
              companyId,
            })
            .subscribe({
              next: value => {
                if (companyId === this.companyId()) this.directions.set(value)
              },
              error: error => {
                if (companyId === this.companyId()) this.fail(error)
              },
            }),
        )
        subscriptions.add(
          this.http
            .request('POST', this.config.endpoints.shifts, value => list(value, decodeOption), {
              companyId,
            })
            .subscribe({
              next: value => {
                if (companyId === this.companyId()) this.shifts.set(value)
              },
              error: error => {
                if (companyId === this.companyId()) this.fail(error)
              },
            }),
        )
        if (untracked(() => this.view()) === 'users') this.loadUsers('')
        else this.loadPassengers('')
      }
      onCleanup(() => {
        subscriptions.unsubscribe()
        this.searchRequest++
        this.loading.set(false)
      })
    })
  }

  protected setView(view: 'passengers' | 'users') {
    if (this.view() === view) return
    this.view.set(view)
    this.query.set('')
    this.selected.set(new Set())
    this.error.set('')
    this.notice.set('')
    this.rows.set([])
    this.userRows.set([])
    this.loadList('')
  }
  protected search(query: string) {
    this.query.set(query)
    this.loadList(query)
  }
  protected selectSuggestion(row: ListRow) {
    this.search(row.fullName)
  }
  protected retry() {
    this.loadList(this.query())
  }
  private loadList(query: string) {
    if (this.view() === 'users') this.loadUsers(query)
    else this.loadPassengers(query)
  }
  protected toggle(id: number, event: Event) {
    const selected = new Set(this.selected())
    if ((event.target as HTMLInputElement).checked) selected.add(id)
    else selected.delete(id)
    this.selected.set(selected)
  }
  protected selectAll(event: Event) {
    const checked = (event.target as HTMLInputElement).checked
    this.selected.set(checked ? new Set(this.activeRows().map(row => row.id)) : new Set())
  }
  private loadUsers(query: string) {
    const companyId = this.companyId()
    if (companyId === null) return
    const request = ++this.searchRequest
    this.loading.set(true)
    this.error.set('')
    const trimmed = query.trim()
    const digitsOnly = /^\d+$/.test(trimmed)
    this.http
      .request('POST', this.config.endpoints.users, value => list(value, decodeUser), {
        companyId,
        fullName: digitsOnly ? '' : trimmed,
        nationalId: digitsOnly ? trimmed : '',
        pageNumber: 1,
        pageSize: 100,
      })
      .pipe(
        finalize(() => {
          if (request === this.searchRequest) this.loading.set(false)
        }),
      )
      .subscribe({
        next: userRows => {
          if (request === this.searchRequest && companyId === this.companyId()) {
            this.userRows.set(userRows)
            this.selected.set(new Set())
          }
        },
        error: error => {
          if (request === this.searchRequest && companyId === this.companyId()) this.fail(error)
        },
      })
  }
  protected loadPassengers(fullName = this.query()) {
    const companyId = this.companyId()
    if (companyId === null) return
    const request = ++this.searchRequest
    this.loading.set(true)
    this.error.set('')
    this.http
      .request(
        'POST',
        this.config.endpoints.search,
        value => list(value, decodePassenger),
        passengerSearchPayload(companyId, this.assignedOnly, fullName),
      )
      .pipe(
        finalize(() => {
          if (request === this.searchRequest) this.loading.set(false)
        }),
      )
      .subscribe({
        next: rows => {
          if (request === this.searchRequest && companyId === this.companyId()) {
            this.rows.set(rows)
            this.selected.set(new Set())
          }
        },
        error: error => {
          if (request === this.searchRequest && companyId === this.companyId()) this.fail(error)
        },
      })
  }
  protected selectDirection(value: number | null) {
    this.directionId.set(value)
    this.stationId = null
    this.lineId = null
    this.stations.set([])
    this.lines.set([])
    if (value === null) return
    const companyId = this.companyId()
    if (companyId === null) return
    this.http
      .request('POST', this.config.endpoints.stations, value => list(value, decodeOption), {
        companyId,
        directionId: value,
        name: '',
      })
      .subscribe({
        next: result => {
          if (companyId === this.companyId() && value === this.directionId())
            this.stations.set(result)
        },
        error: error => this.fail(error),
      })
    this.http
      .request('POST', this.config.endpoints.lines, value => list(value, decodeOption), {
        directionId: value,
      })
      .subscribe({
        next: result => {
          if (companyId === this.companyId() && value === this.directionId()) this.lines.set(result)
        },
        error: error => this.fail(error),
      })
  }
  protected register() {
    const passengerIds = [...this.selected()]
    if (!passengerIds.length || !this.shiftId || !this.stationId || !this.fromDate || this.saving())
      return
    const payload: PassengerAssignment = {
      passengerIds,
      shiftId: this.shiftId,
      stationId: this.stationId,
      ...(this.lineId ? { lineId: this.lineId } : {}),
      fromDate: this.fromDate,
    }
    this.saving.set(true)
    this.http
      .request(
        'POST',
        this.config.endpoints.assign,
        value => unwrapTransport(value, result => result),
        payload,
      )
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.notice.set(
            this.language() === 'fa' ? 'ثبت با موفقیت انجام شد.' : 'Registration completed.',
          )
          this.selected.set(new Set())
          this.loadList(this.query())
        },
        error: error => this.fail(error),
      })
  }
  private fail(error: unknown) {
    this.error.set(
      error instanceof Error
        ? error.message
        : this.language() === 'fa'
          ? 'خطا در دریافت اطلاعات.'
          : 'Unable to load data.',
    )
  }
}
