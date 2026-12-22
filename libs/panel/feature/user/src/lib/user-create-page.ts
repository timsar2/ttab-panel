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
import { FileUploadControl, SignalInput, UploadSelection } from '@org/ui-forms'
import { LocationPickerComponent } from '@org/shared-maps'
import { HlmButton } from '@spartan-ng/helm/button'
import { HlmFieldImports } from '@spartan-ng/helm/field'
import {
  USER_CAN_MANAGE,
  USER_COMPANY_ID,
  USER_FEATURE,
  USER_LANGUAGE,
  USER_IMAGE_FILE_TYPES,
  SetUserPayload,
  createUser,
  userHttp,
  userProfileImagePayload,
  userProvinceList,
  userCityList,
  Choice,
  Role,
  userRoleList,
} from './users.routes'

interface UserDraft {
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

const emptyDraft: UserDraft = {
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
  selector: 'lib-user-create-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormField,
    SignalInput,
    FileUploadControl,
    HlmButton,
    HlmFieldImports,
    LocationPickerComponent,
    RouterLink,
  ],
  host: { class: 'block min-w-0 p-4 md:p-8' },
  template: `
    <main [attr.dir]="rtl() ? 'rtl' : 'ltr'">
      <header class="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-muted-foreground text-sm">{{ rtl() ? 'اطلاعات کاربر' : 'User record' }}</p>
          <h1 class="text-2xl font-semibold">{{ rtl() ? 'ثبت کاربر جدید' : 'Register user' }}</h1>
        </div>
        <a hlmBtn variant="outline" class="min-h-11" [routerLink]="['..']">
          {{ rtl() ? 'بازگشت' : 'Back to users' }}
        </a>
      </header>
      @if (!canManage()) {
        <p role="alert">
          {{ rtl() ? 'دسترسی مجاز نیست.' : 'You are not authorized to register users.' }}
        </p>
      } @else {
        <form class="grid min-w-0 gap-4 sm:grid-cols-2" (submit)="save($event)">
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
          <div hlmField>
            <label hlmFieldLabel for="user-province">{{ label('provinceId') }}</label>
            <select
              id="user-province"
              [value]="provinceId() ?? ''"
              (change)="selectProvince(+$any($event.target).value || 0)"
            >
              <option value="">{{ rtl() ? 'انتخاب استان' : 'Select province' }}</option>
              @for (item of provinces(); track item.id) {
                <option [value]="item.id">{{ item.name }}</option>
              }
            </select>
          </div>
          <div hlmField>
            <label hlmFieldLabel for="user-city">{{ label('cityId') }}</label>
            <select
              id="user-city"
              [value]="editor.cityId().value()"
              (change)="setCityId($any($event.target).value)"
              [disabled]="provinceId() === null"
            >
              <option value="">{{ rtl() ? 'انتخاب شهر' : 'Select city' }}</option>
              @for (item of cities(); track item.id) {
                <option [value]="item.id">{{ item.name }}</option>
              }
            </select>
          </div>
          <div hlmField>
            <label hlmFieldLabel for="user-role">{{ label('roleId') }}</label>
            <select
              id="user-role"
              [value]="draft().roleId"
              (change)="setRoleId($any($event.target).value)"
              [disabled]="saving() || !canManage() || roles().length === 0"
            >
              <option value="">{{ rtl() ? 'انتخاب نقش' : 'Select role' }}</option>
              @for (role of roles(); track role.id) {
                <option [value]="role.id">{{ role.name }}</option>
              }
            </select>
          </div>
          @for (field of numberFields; track field) {
            <div hlmField>
              <label hlmFieldLabel [for]="field">{{ label(field) }}</label>
              <input
                libSignalInput
                class="min-h-11"
                [id]="field"
                type="number"
                [formField]="editor[field]"
              />
            </div>
          }
          <div hlmField class="sm:col-span-2">
            <label hlmFieldLabel for="user-location">{{ label('location') }}</label>
            <lib-location-picker
              inputId="user-location"
              [apiKey]="config.neshanMapApiKey ?? null"
              [serviceApiKey]="config.neshanServiceApiKey ?? null"
              [language]="language()"
              [location]="coordinate()"
              [disabled]="saving() || !canManage()"
              (locationChange)="setCoordinate($event)"
            />
          </div>
          <lib-file-upload
            class="sm:col-span-2"
            id="user-profile-image"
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
                  ? 'ثبت کاربر'
                  : 'Register user'
            }}
          </button>
        </form>
      }
    </main>
  `,
})
export class UserCreatePage {
  private readonly config = inject(USER_FEATURE)
  private readonly companyId = inject(USER_COMPANY_ID)
  protected readonly canManage = inject(USER_CAN_MANAGE)
  private readonly language = inject(USER_LANGUAGE)
  private readonly http = userHttp()
  private readonly router = inject(Router)
  private readonly route = inject(ActivatedRoute)
  private readonly draft = signal<UserDraft>({ ...emptyDraft })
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
  protected readonly textFields: readonly Exclude<keyof UserDraft, 'cityId' | 'lat' | 'lng'>[] = [
    'firstName',
    'lastName',
    'email',
    'nationalId',
    'mobileNumber',
    'phoneNumber',
    'postalCode',
    'address',
  ]
  protected readonly numberFields: readonly never[] = []
  protected readonly provinces = signal<Choice[]>([])
  protected readonly cities = signal<Choice[]>([])
  protected readonly roles = signal<readonly Role[]>([])
  protected readonly provinceId = signal<number | null>(null)
  protected readonly locationError = signal<string | null>(null)
  protected readonly roleError = signal<string | null>(null)
  protected readonly coordinate = computed(() => {
    const { lat, lng } = this.draft()
    return lat === null || lng === null ? null : { lat, lng }
  })

  constructor() {
    afterNextRender(() => {
      void this.loadProvinces()
      void this.loadRoles()
    })
  }

  protected async loadProvinces(): Promise<void> {
    this.locationError.set(null)
    try {
      const response = await firstValueFrom(userProvinceList(this.http, this.config))
      this.provinces.set([...response.result])
    } catch {
      this.locationError.set(
        this.rtl() ? 'بارگذاری استان‌ها ناموفق بود.' : 'Could not load provinces.',
      )
    }
  }

  protected async selectProvince(id: number): Promise<void> {
    this.provinceId.set(id > 0 ? id : null)
    this.editor.cityId().value.set(0)
    this.cities.set([])
    this.locationError.set(null)
    if (!id) return
    try {
      const response = await firstValueFrom(userCityList(this.http, this.config, id))
      this.cities.set([...response.result])
    } catch {
      this.locationError.set(
        this.rtl() ? 'بارگذاری شهرها ناموفق بود.' : 'Could not load cities for this province.',
      )
    }
  }

  protected setCityId(value: string): void {
    const id = Number(value)
    this.editor.cityId().value.set(Number.isFinite(id) ? id : 0)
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

  protected setRoleId(value: string): void {
    this.draft.update(draft => ({ ...draft, roleId: value }))
  }

  protected label(key: keyof UserDraft | 'location' | 'provinceId') {
    const labels = this.rtl()
      ? {
          firstName: 'نام',
          lastName: 'نام خانوادگی',
          email: 'ایمیل',
          nationalId: 'کد ملی',
          mobileNumber: 'تلفن همراه',
          phoneNumber: 'تلفن ثابت',
          cityId: 'شناسه شهر',
          provinceId: 'استان',
          address: 'نشانی',
          postalCode: 'کد پستی',
          roleId: 'نقش',
          location: 'موقعیت مکانی',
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
          provinceId: 'Province',
          address: 'Address',
          postalCode: 'Postal code',
          roleId: 'Role',
          location: 'Location',
          lat: 'Latitude',
          lng: 'Longitude',
        }
    return labels[key]
  }

  protected setCoordinate(location: { readonly lat: number; readonly lng: number }) {
    this.draft.update(draft => ({ ...draft, lat: location.lat, lng: location.lng }))
  }

  protected async save(event: Event) {
    event.preventDefault()
    const companyId = this.companyId()
    const draft = this.draft()
    if (!this.canManage() || companyId === null || this.saving()) return
    if (!draft.mobileNumber.trim() || !this.validCoordinates(draft.lat, draft.lng)) {
      this.error.set(
        this.rtl()
          ? 'شماره همراه الزامی است؛ مختصات باید خالی یا معتبر باشد.'
          : 'A mobile number is required; coordinates must be empty or a valid pair.',
      )
      return
    }
    this.saving.set(true)
    this.error.set(null)
    try {
      const profileImage = userProfileImagePayload(this.image())
      const payload: SetUserPayload = {
        companyId,
        roleId: draft.roleId || undefined,
        mobileNumber: draft.mobileNumber.trim(),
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
      const response = await firstValueFrom(createUser(this.http, this.config, payload))
      await this.router.navigate(['..', response.result.userId ?? String(response.result.id)], {
        relativeTo: this.route,
      })
    } catch {
      this.error.set(
        this.rtl()
          ? 'ثبت اطلاعات ناموفق بود؛ تغییرات فرم حفظ شده‌اند.'
          : 'Unable to register user; your draft has been retained.',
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
