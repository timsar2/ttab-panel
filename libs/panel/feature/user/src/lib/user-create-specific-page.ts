import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core'
import { FormField, form } from '@angular/forms/signals'
import { ActivatedRoute, Router, RouterLink } from '@angular/router'
import { firstValueFrom } from 'rxjs'
import { FileUploadControl, LocationFields, SignalInput, UploadSelection } from '@org/ui-forms'
import { HlmButton } from '@spartan-ng/helm/button'
import { HlmFieldImports } from '@spartan-ng/helm/field'
import { CompanySearchStore, type CompanyRow } from '@org/transport-company-data-access'
import {
  USER_CAN_MANAGE,
  USER_COMPANY_ID,
  USER_FEATURE,
  USER_LANGUAGE,
  USER_IMAGE_FILE_TYPES,
  CreateSpecificUserPayload,
  createSpecificUser,
  userHttp,
  userProfileImagePayload,
  userRoleList,
  Role,
} from './users.routes'

/**
 * Registration form for a *specific* (managed) user.
 *
 * Deliberately separate from `UserCreatePage`: a specific user is registered with an explicit role
 * and an explicit company, while the regular create page registers a user in the company that is
 * currently in context.
 */
interface SpecificUserDraft {
  firstName: string
  lastName: string
  email: string
  nationalId: string
  mobileNumber: string
  phoneNumber: string
  cityId: number
  address: string
  postalCode: string
  lat: number | null
  lng: number | null
  roleId: string
}

const emptyDraft: SpecificUserDraft = {
  firstName: '',
  lastName: '',
  email: '',
  nationalId: '',
  mobileNumber: '',
  phoneNumber: '',
  cityId: 0,
  address: '',
  postalCode: '',
  lat: null,
  lng: null,
  roleId: '',
}

@Component({
  selector: 'lib-user-create-specific-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormField,
    SignalInput,
    FileUploadControl,
    HlmButton,
    HlmFieldImports,
    LocationFields,
    RouterLink,
  ],
  host: { class: 'block min-w-0 p-4 md:p-8' },
  template: `
    <main [attr.dir]="rtl() ? 'rtl' : 'ltr'">
      <header class="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-muted-foreground text-sm">
            {{ rtl() ? 'کاربر خاص' : 'Specific user' }}
          </p>
          <h1 class="text-2xl font-semibold">
            {{ rtl() ? 'ثبت کاربر خاص جدید' : 'Register specific user' }}
          </h1>
        </div>
        <a hlmBtn variant="outline" class="min-h-11" [routerLink]="['..']">
          {{ rtl() ? 'بازگشت به مدیریت کاربران' : 'Back to user management' }}
        </a>
      </header>
      @if (!canManage()) {
        <p role="alert">
          {{ rtl() ? 'دسترسی مجاز نیست.' : 'You are not authorized to register specific users.' }}
        </p>
      } @else {
        <form class="grid min-w-0 gap-4 sm:grid-cols-2" (submit)="save($event)">
          <div hlmField>
            <label hlmFieldLabel for="specific-user-role">{{ label('roleId') }}</label>
            <select
              id="specific-user-role"
              [value]="draft().roleId"
              (change)="setRoleId($any($event.target).value)"
              [disabled]="saving() || roles().length === 0"
            >
              <option value="">{{ rtl() ? 'انتخاب نقش' : 'Select role' }}</option>
              @for (role of roles(); track role.id) {
                <option [value]="role.id">{{ role.name }}</option>
              }
            </select>
            @if (roleError()) {
              <p role="alert">{{ roleError() }}</p>
            }
          </div>
          <div hlmField>
            <label hlmFieldLabel for="specific-user-company">{{ label('companyId') }}</label>
            <select
              id="specific-user-company"
              [value]="companyId() ?? ''"
              (change)="setCompanyId($any($event.target).value)"
              [disabled]="saving() || companies().length === 0"
            >
              <option value="">
                {{ rtl() ? 'شرکت جاری' : 'Current company' }}
              </option>
              @for (company of companies(); track company.id) {
                <option [value]="company.id">{{ company.name }}</option>
              }
            </select>
          </div>
          <div hlmField>
            <label hlmFieldLabel for="specific-user-password">{{
              rtl() ? 'رمز عبور' : 'Password'
            }}</label>
            <input
              class="min-h-11"
              id="specific-user-password"
              type="password"
              autocomplete="new-password"
              [value]="passwordDraft().password"
              (input)="
                passwordDraft.update(d => ({
                  ...d,
                  password: $any($event.target).value,
                }))
              "
            />
          </div>
          <div hlmField>
            <label hlmFieldLabel for="specific-user-confirm-password">{{
              rtl() ? 'تایید رمز عبور' : 'Confirm password'
            }}</label>
            <input
              class="min-h-11"
              id="specific-user-confirm-password"
              type="password"
              autocomplete="new-password"
              [value]="passwordDraft().confirmPassword"
              (input)="
                passwordDraft.update(d => ({
                  ...d,
                  confirmPassword: $any($event.target).value,
                }))
              "
            />
          </div>
          @for (field of textFields; track field) {
            <div hlmField [class]="field === 'address' ? 'sm:col-span-2' : ''">
              <label hlmFieldLabel [for]="field">{{ label(field) }}</label>
              <input
                libSignalInput
                class="min-h-11"
                [id]="field"
                [type]="field === 'email' ? 'email' : 'text'"
                [formField]="editor[field]"
              />
            </div>
          }
          <lib-location-fields
            class="sm:col-span-2"
            idPrefix="specific-user"
            [apiUrl]="config.apiUrl"
            [language]="language()"
            [cityId]="draft().cityId"
            [coordinate]="coordinate()"
            [disabled]="saving()"
            [mapApiKey]="config.neshanMapApiKey ?? null"
            [mapServiceApiKey]="config.neshanServiceApiKey ?? null"
            (cityIdChange)="setCityId($event)"
            (coordinateChange)="setCoordinate($event)"
          />
          <lib-file-upload
            class="sm:col-span-2"
            id="specific-user-profile-image"
            [language]="rtl() ? 'fa' : 'en'"
            [label]="imageLabel"
            [allowedTypes]="imageTypes"
            [maxBytes]="163840"
            [policyDescription]="imagePolicy"
            [disabled]="saving()"
            [(value)]="image"
          />
          @if (error()) {
            <p class="sm:col-span-2" role="alert">{{ error() }}</p>
          }
          <button
            hlmBtn
            class="min-h-11 sm:col-span-2 sm:justify-self-start"
            type="submit"
            [disabled]="saving()"
          >
            {{
              saving()
                ? rtl()
                  ? 'در حال ذخیره...'
                  : 'Saving...'
                : rtl()
                  ? 'ثبت کاربر خاص'
                  : 'Register specific user'
            }}
          </button>
        </form>
      }
    </main>
  `,
})
export class UserCreateSpecificPage {
  private readonly config = inject(USER_FEATURE)
  private readonly contextCompanyId = inject(USER_COMPANY_ID)
  protected readonly canManage = inject(USER_CAN_MANAGE)
  private readonly language = inject(USER_LANGUAGE)
  private readonly http = userHttp()
  private readonly router = inject(Router)
  private readonly route = inject(ActivatedRoute)
  private readonly companySearch = inject(CompanySearchStore)
  private readonly draft = signal<SpecificUserDraft>({ ...emptyDraft })
  protected readonly editor = form(this.draft)
  protected readonly image = signal<UploadSelection>({ kind: 'keep' })
  protected readonly saving = signal(false)
  protected readonly error = signal<string | null>(null)
  protected readonly imageTypes = USER_IMAGE_FILE_TYPES
  protected readonly imageLabel = { en: 'Profile image', fa: 'تصویر پروفایل' }
  protected readonly imagePolicy = {
    en: 'JPEG, PNG, or WebP. Maximum size 160 KiB.',
    fa: 'فرمت JPEG، PNG یا WebP. حداکثر اندازه ۱۶۰ کیلوبایت.',
  }
  protected readonly rtl = computed(() => this.language() === 'fa')
  protected readonly textFields: readonly Exclude<
    keyof SpecificUserDraft,
    'cityId' | 'lat' | 'lng' | 'roleId'
  >[] = [
    'firstName',
    'lastName',
    'email',
    'nationalId',
    'mobileNumber',
    'phoneNumber',
    'postalCode',
    'address',
  ]
  protected readonly roles = signal<readonly Role[]>([])
  protected readonly roleError = signal<string | null>(null)
  protected readonly companies = signal<readonly CompanyRow[]>([])
  protected readonly companyId = signal<number | null>(null)
  /**
   * The company of the surrounding shell route (`client/:companyId`), read from the URL when the
   * page is opened without an explicit company selection.
   */
  private readonly routeCompanyId = computed(() => {
    let route: ActivatedRoute | null = this.route
    while (route) {
      const raw = route.snapshot.paramMap.get('companyId')
      if (raw !== null) {
        const id = Number(raw)
        return Number.isSafeInteger(id) && id > 0 ? id : null
      }
      route = route.parent
    }
    return null
  })
  /**
   * The company the new specific user belongs to: the explicitly selected one, otherwise the
   * company of the current URL, otherwise the company held by the application state.
   */
  private readonly selectedCompanyId = computed(
    () => this.companyId() ?? this.routeCompanyId() ?? this.contextCompanyId(),
  )
  protected readonly passwordDraft = signal({ password: '', confirmPassword: '' })
  /**
   * Whether the location field has been interacted with. An untouched location is pristine: it is
   * reported as empty and is never validated.
   */
  protected readonly locationTouched = signal(false)
  protected readonly coordinate = computed(() => {
    if (!this.locationTouched()) return null
    const { lat, lng } = this.draft()
    return lat === null || lng === null ? null : { lat, lng }
  })

  constructor() {
    afterNextRender(() => {
      void this.loadRoles()
      void this.loadCompanies()
    })
  }

  protected async loadRoles(): Promise<void> {
    this.roleError.set(null)
    try {
      const response = await firstValueFrom(userRoleList(this.http, this.config))
      this.roles.set([...response])
    } catch {
      this.roleError.set(this.rtl() ? 'بارگذاری نقش‌ها ناموفق بود.' : 'Could not load roles.')
    }
  }

  protected loadCompanies(): void {
    this.companySearch.load({ name: '', pageIndex: 0, pageSize: 50 })
    this.companies.set(this.companySearch.page()?.items ?? [])
  }

  protected setRoleId(value: string): void {
    this.draft.update(draft => ({ ...draft, roleId: value }))
  }

  protected setCompanyId(value: string): void {
    const id = Number(value)
    this.companyId.set(Number.isSafeInteger(id) && id > 0 ? id : null)
  }

  protected label(key: keyof SpecificUserDraft | 'companyId') {
    const labels: Record<keyof SpecificUserDraft | 'companyId', string> = this.rtl()
      ? {
          firstName: 'نام',
          lastName: 'نام خانوادگی',
          email: 'ایمیل',
          nationalId: 'کد ملی',
          mobileNumber: 'تلفن همراه',
          phoneNumber: 'تلفن ثابت',
          cityId: 'شناسه شهر',
          address: 'نشانی',
          postalCode: 'کد پستی',
          roleId: 'نقش',
          companyId: 'شرکت',
          lat: 'عرض جغرافیایی',
          lng: 'طول جغرافیایی',
        }
      : {
          firstName: 'First name',
          lastName: 'Last name',
          email: 'Email',
          nationalId: 'National ID',
          mobileNumber: 'Mobile number',
          phoneNumber: 'Phone number',
          cityId: 'City ID',
          address: 'Address',
          postalCode: 'Postal code',
          roleId: 'Role',
          companyId: 'Company',
          lat: 'Latitude',
          lng: 'Longitude',
        }
    return labels[key]
  }

  protected setCityId(value: number | null): void {
    this.locationTouched.set(true)
    this.draft.update(draft => ({ ...draft, cityId: value ?? 0 }))
  }

  protected setCoordinate(location: { readonly lat: number; readonly lng: number }) {
    this.locationTouched.set(true)
    this.draft.update(draft => ({ ...draft, lat: location.lat, lng: location.lng }))
  }

  protected async save(event: Event) {
    event.preventDefault()
    const draft = this.draft()
    const companyId = this.selectedCompanyId()
    const { password, confirmPassword } = this.passwordDraft()
    if (!this.canManage() || this.saving()) return
    if (!draft.roleId.trim()) {
      this.error.set(this.rtl() ? 'انتخاب نقش الزامی است.' : 'A role must be selected.')
      return
    }
    if (!password || password !== confirmPassword) {
      this.error.set(
        this.rtl()
          ? 'رمز عبور و تایید آن باید یکسان و غیرخالی باشند.'
          : 'The password and its confirmation must match and be non-empty.',
      )
      return
    }
    // A specific user is reachable by mobile number or email; at least one of them is required.
    const hasContact = !!draft.mobileNumber.trim() || !!draft.email.trim()
    if (!hasContact) {
      this.error.set(
        this.rtl()
          ? 'شماره همراه یا ایمیل الزامی است.'
          : 'Either a mobile number or an email address is required.',
      )
      return
    }
    // The location is optional: an untouched location stays pristine and is never validated.
    if (this.locationTouched() && !this.validCoordinates(draft.lat, draft.lng)) {
      this.error.set(
        this.rtl() ? 'مختصات انتخاب شده معتبر نیست.' : 'The selected coordinates are not valid.',
      )
      return
    }
    if (companyId === null) {
      this.error.set(
        this.rtl() ? 'شرکت کاربر در دسترس نیست.' : 'The company for the new user is unavailable.',
      )
      return
    }
    this.saving.set(true)
    this.error.set(null)
    try {
      const profileImage = userProfileImagePayload(this.image())
      const payload: CreateSpecificUserPayload = {
        companyId,
        roleId: draft.roleId.trim(),
        password,
        confirmPassword,
        mobileNumber: draft.mobileNumber.trim() || null,
        phoneNumber: draft.phoneNumber.trim() || null,
        firstName: draft.firstName.trim() || null,
        lastName: draft.lastName.trim() || null,
        email: draft.email.trim() || null,
        cityId: Number.isSafeInteger(draft.cityId) && draft.cityId > 0 ? draft.cityId : null,
        nationalId: draft.nationalId.trim() || null,
        address: draft.address.trim(),
        postalCode: draft.postalCode.trim() || null,
        coordinate:
          draft.lat === null && draft.lng === null ? null : { lat: draft.lat!, lng: draft.lng! },
        ...(profileImage ? { profileImage } : {}),
      }
      const response = await firstValueFrom(createSpecificUser(this.http, this.config, payload))
      await this.router.navigate(['..', response.result.userId ?? String(response.result.id)], {
        relativeTo: this.route,
      })
    } catch {
      this.error.set(
        this.rtl()
          ? 'ثبت اطلاعات ناموفق بود؛ تغییرات فرم حفظ شده‌اند.'
          : 'Unable to register the specific user; your draft has been retained.',
      )
    } finally {
      this.saving.set(false)
    }
  }

  private validCoordinates(lat: number | null, lng: number | null) {
    if (lat === null && lng === null) return true
    return (
      lat !== null &&
      lng !== null &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    )
  }
}
