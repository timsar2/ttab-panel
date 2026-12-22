import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core'
import { ActivatedRoute, Router, RouterLink } from '@angular/router'
import { firstValueFrom } from 'rxjs'
import { DataTable, DataTableColumn, DataTablePage } from '@org/ui-data-table'
import { AutocompleteSearch, type BilingualText } from '@org/ui-forms'
import { HlmButton } from '@spartan-ng/helm/button'
import { HlmSelectImports } from '@spartan-ng/helm/select'
import { CompanySearchStore, type CompanyRow } from '@org/transport-company-data-access'
import {
  USER_CAN_MANAGE,
  USER_FEATURE,
  USER_LANGUAGE,
  UserRow,
  userHttp,
  userSearchDirect,
  SearchUsersDirectRequest,
} from './users.routes'

const emptyRows: readonly UserRow[] = []

@Component({
  selector: 'lib-user-management-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataTable, AutocompleteSearch, RouterLink, HlmButton, HlmSelectImports],
  host: { class: 'block min-w-0 p-4 md:p-8' },
  template: `
    <main [attr.dir]="rtl() ? 'rtl' : 'ltr'">
      <header class="mb-6">
        <h1 class="text-2xl font-semibold">{{ heading() }}</h1>
        <p class="text-muted-foreground mt-1">
          {{
            rtl()
              ? 'مدیریت پیشرفته کاربران با فیلتر نقش'
              : 'Advanced user management with role filtering'
          }}
        </p>
      </header>
      <ng-template #userName let-cell>
        <div class="flex min-w-0 items-center gap-3">
          @if (cell.row.original.profileImage; as image) {
            <img
              class="h-10 w-10 shrink-0 rounded-full border object-cover"
              [src]="image"
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
            />
          } @else {
            <span
              class="bg-muted text-muted-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-sm font-semibold"
              aria-hidden="true"
              >{{ initials(cell.row.original.fullName) }}</span
            >
          }
          <span class="min-w-0 break-words">{{
            cell.row.original.fullName ?? rowLabel(cell.row.original)
          }}</span>
        </div>
      </ng-template>
      @if (!canManage()) {
        <p role="alert">
          {{ rtl() ? 'دسترسی مجاز نیست.' : 'You are not authorized to manage users.' }}
        </p>
      } @else {
        <div class="mb-6 flex flex-wrap items-end gap-3">
          <lib-autocomplete-search
            class="min-w-0 flex-1"
            id="user-search"
            [language]="rtl() ? 'fa' : 'en'"
            [label]="{ en: 'Search users', fa: 'جستجوی کاربر' }"
            [placeholder]="{ en: 'Name or national ID', fa: 'نام یا کد ملی' }"
            [clearLabel]="{ en: 'Clear search', fa: 'پاک کردن جستجو' }"
            [loadingLabel]="{ en: 'Searching...', fa: 'در حال جستجو...' }"
            [minimumQueryLabel]="{
              en: 'Enter at least two characters',
              fa: 'حداقل دو نویسه وارد کنید',
            }"
            [emptyLabel]="{ en: 'No matching users', fa: 'کاربری یافت نشد' }"
            [query]="searchText()"
            [options]="searchOptions()"
            [loading]="searching()"
            [optionId]="rowId"
            [optionLabel]="searchOptionLabel"
            [optionDescription]="searchDescription"
            (queryRequested)="searchUsers($event)"
            (optionSelected)="open($event)"
          />
          <div hlmField class="w-auto">
            <label hlmFieldLabel class="text-sm" for="role-filter">{{
              rtl() ? 'فیلتر بر اساس نقش' : 'Filter by role'
            }}</label>
            <select
              id="role-filter"
              hlmSelect
              class="min-w-[150px]"
              [value]="roleFilter()"
              (change)="onRoleChange($event)"
            >
              @for (option of roleOptions; track option.id) {
                <option [value]="option.id">{{ roleLabel(option.id) }}</option>
              }
            </select>
          </div>
          <div hlmField class="w-auto">
            <label hlmFieldLabel class="text-sm" for="company-filter">{{
              rtl() ? 'فیلتر بر اساس شرکت' : 'Filter by company'
            }}</label>
            <select
              id="company-filter"
              hlmSelect
              class="min-w-[180px]"
              [value]="companyFilter()"
              (change)="onCompanyChange($event)"
            >
              <option value="">{{ rtl() ? 'همه شرکت‌ها' : 'All companies' }}</option>
              @for (company of companySearch.page()?.items ?? []; track company.id) {
                <option [value]="company.id">{{ company.name }}</option>
              }
            </select>
          </div>
          @if (companyFilter()) {
            <button
              hlmBtn
              variant="ghost"
              size="sm"
              class="min-h-8"
              (click)="clearCompanyFilter()"
              [attr.aria-label]="rtl() ? 'حذف فیلتر شرکت' : 'Clear company filter'"
            >
              {{ rtl() ? 'حذف فیلتر' : 'Clear' }}
            </button>
          }
          <div class="flex items-center gap-2">
            <span class="text-muted-foreground text-sm">{{ rtl() ? 'مرتب‌سازی' : 'Sort by' }}</span>
            <button hlmBtn variant="outline" size="sm" class="min-h-8" (click)="onSort('fullName')">
              {{ rtl() ? 'نام' : 'Name' }}
            </button>
            <button
              hlmBtn
              variant="outline"
              size="sm"
              class="min-h-8"
              (click)="onSort('nationalId')"
            >
              {{ rtl() ? 'کد ملی' : 'National ID' }}
            </button>
            <button hlmBtn variant="outline" size="sm" class="min-h-8" (click)="onSort('role')">
              {{ rtl() ? 'نقش' : 'Role' }}
            </button>
            <button
              hlmBtn
              variant="outline"
              size="sm"
              class="min-h-8"
              (click)="onSort('tenantName')"
            >
              {{ rtl() ? 'مستأجر' : 'Tenant' }}
            </button>
          </div>
          <a hlmBtn class="min-h-11" [routerLink]="['../../add']">
            {{ rtl() ? 'ثبت کاربر جدید' : 'Register user' }}
          </a>
        </div>
        <lib-data-table
          [rows]="rows()"
          [columns]="columns()"
          [rowId]="rowId"
          [rowLabel]="rowLabel"
          [caption]="heading()"
          [loading]="loading()"
          [error]="error()"
          [page]="page()"
          [actionLabel]="rtl() ? 'نمایش' : 'View details'"
          (rowAction)="open($event)"
          (pageChange)="changePage($event)"
          (retry)="load()"
          [loadingLabel]="rtl() ? 'در حال بارگذاری...' : 'Loading users...'"
          [emptyLabel]="rtl() ? 'کاربری یافت نشد.' : 'No users found.'"
        />
      }
    </main>
  `,
})
export class UserManagementPage {
  protected readonly config = inject(USER_FEATURE)
  protected readonly canManage = inject(USER_CAN_MANAGE)
  private readonly language = inject(USER_LANGUAGE)
  private readonly http = userHttp()
  private readonly router = inject(Router)
  private readonly route = inject(ActivatedRoute)
  protected readonly companySearch = inject(CompanySearchStore)
  protected readonly searchText = signal('')
  protected readonly searchOptions = signal<readonly UserRow[]>([])
  protected readonly searching = signal(false)
  protected readonly rows = signal<readonly UserRow[]>(emptyRows)
  protected readonly loading = signal(false)
  protected readonly error = signal<string | null>(null)
  private readonly pageIndex = signal(0)
  private readonly pageSize = signal(10)
  private readonly totalPages = signal(0)
  private readonly hasPreviousPage = signal(false)
  private readonly hasNextPage = signal(false)
  private request = 0
  protected readonly rtl = computed(() => this.language() === 'fa')
  protected readonly heading = computed(() =>
    this.rtl() ? 'مدیریت کاربران (مستقیم)' : 'User Management (Direct)',
  )
  protected readonly roleOptions: readonly { readonly id: string; readonly label: string }[] = [
    { id: '', label: 'All roles' },
    { id: '1', label: 'Manager' },
    { id: '2', label: 'Inspector' },
    { id: '3', label: 'Operator' },
  ]
  protected readonly roleFilter = signal('')
  protected readonly companyFilter = signal<number | null>(null)
  protected readonly sortBy = signal<'fullName' | 'nationalId' | 'role' | 'tenantName' | null>(null)
  protected readonly sortDir = signal<'asc' | 'desc'>('asc')
  protected readonly columns = computed<readonly DataTableColumn<UserRow>[]>(() => [
    {
      accessorKey: 'fullName',
      header: this.rtl() ? 'نام' : 'Name',
      cell: () => this.nameCell(),
      sortable: this.sortBy() === 'fullName',
    },
    {
      accessorKey: 'nationalId',
      header: this.rtl() ? 'کد ملی' : 'National ID',
      cell: cell => cell.getValue() ?? '-',
      sortable: this.sortBy() === 'nationalId',
    },
    {
      accessorKey: 'role',
      header: this.rtl() ? 'نقش' : 'Role',
      cell: cell => cell.getValue() ?? '-',
      sortable: this.sortBy() === 'role',
    },
    {
      accessorKey: 'tenantName',
      header: this.rtl() ? 'مستأجر' : 'Tenant',
      cell: cell => cell.getValue() ?? '-',
      sortable: this.sortBy() === 'tenantName',
    },
  ])
  private readonly nameCell =
    viewChild.required<TemplateRef<{ $implicit: { row: { original: UserRow } } }>>('userName')
  protected readonly rowId = (row: UserRow) => String(row.id)
  protected readonly rowLabel = (row: UserRow) => row.fullName ?? `User ${row.id}`
  protected readonly searchDescription = (row: UserRow): BilingualText | null =>
    row.nationalId ? { en: row.nationalId, fa: row.nationalId } : null
  protected readonly searchOptionLabel = (row: UserRow): BilingualText => ({
    en: this.rowLabel(row),
    fa: this.rowLabel(row),
  })
  protected initials(fullName?: string | null) {
    const parts = fullName?.trim().split(/\s+/).filter(Boolean) ?? []
    return parts.length
      ? `${parts[0][0]}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`
      : '?'
  }
  protected readonly page = computed<DataTablePage>(() => ({
    pageIndex: this.pageIndex(),
    pageSize: this.pageSize(),
    totalPages: this.totalPages(),
    hasPreviousPage: this.hasPreviousPage(),
    hasNextPage: this.hasNextPage(),
  }))

  constructor() {
    void this.load()
  }

  protected async load() {
    const request = ++this.request
    if (!this.canManage()) {
      this.rows.set(emptyRows)
      this.error.set(this.rtl() ? 'دسترسی مجاز نیست.' : 'Not authorized.')
      return
    }
    this.loading.set(true)
    this.error.set(null)
    try {
      const query: SearchUsersDirectRequest = {
        companyId: this.companyFilter() ?? undefined,
        fullName: '',
        nationalId: '',
        role: this.roleFilter() || undefined,
        pageNumber: this.pageIndex() + 1,
        pageSize: this.pageSize(),
        excludeBasicDriver: false,
      }
      const response = await firstValueFrom(userSearchDirect(this.http, this.config, query))
      if (request !== this.request) return
      const result = response.result
      const sorted = [...result.list]
      if (this.sortBy() && this.sortDir()) {
        sorted.sort((a, b) => {
          const av = a[this.sortBy()!] ?? ''
          const bv = b[this.sortBy()!] ?? ''
          const cmp = String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' })
          return this.sortDir() === 'asc' ? cmp : -cmp
        })
      }
      this.rows.set(sorted)
      this.totalPages.set(result.pagination.totalPages)
      this.hasPreviousPage.set(result.pagination.hasPreviousPage)
      this.hasNextPage.set(result.pagination.hasNextPage)
    } catch {
      if (request === this.request)
        this.error.set(this.rtl() ? 'بارگذاری کاربران ناموفق بود.' : 'Unable to load users.')
    } finally {
      if (request === this.request) this.loading.set(false)
    }
  }

  protected async searchUsers(query: string) {
    this.searchText.set(query)
    if (!this.canManage() || query.trim().length < 2) {
      this.searchOptions.set(emptyRows)
      return
    }
    this.searching.set(true)
    try {
      const searchQuery: SearchUsersDirectRequest = {
        companyId: this.companyFilter() ?? undefined,
        fullName: /^\d+$/.test(query.trim()) ? '' : query.trim(),
        nationalId: /^\d+$/.test(query.trim()) ? query.trim() : '',
        role: undefined,
        pageNumber: 1,
        pageSize: 10,
      }
      const response = await firstValueFrom(userSearchDirect(this.http, this.config, searchQuery))
      this.searchOptions.set(response.result.list)
    } catch {
      this.searchOptions.set(emptyRows)
    } finally {
      this.searching.set(false)
    }
  }

  protected changePage(page: { pageIndex: number; pageSize: number }) {
    this.pageIndex.set(page.pageIndex)
    this.pageSize.set(page.pageSize)
    void this.load()
  }

  protected onRoleChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value
    this.roleFilter.set(value)
    this.pageIndex.set(0)
    void this.load()
  }

  protected onCompanyChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value
    this.companyFilter.set(value ? Number(value) : null)
    this.pageIndex.set(0)
    void this.load()
  }

  protected clearCompanyFilter(): void {
    this.companyFilter.set(null)
    this.pageIndex.set(0)
    void this.load()
  }

  protected onSort(key: 'fullName' | 'nationalId' | 'role' | 'tenantName'): void {
    if (this.sortBy() === key) {
      this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc')
    } else {
      this.sortBy.set(key)
      this.sortDir.set('asc')
    }
    void this.load()
  }

  protected roleLabel(roleId: string): string {
    if (!roleId) return this.rtl() ? 'همه نقش‌ها' : 'All roles'
    const labels: Record<string, string> = this.rtl()
      ? { '1': 'مدیران', '2': 'بازرسان', '3': 'اپراتورها' }
      : { '1': 'Manager', '2': 'Inspector', '3': 'Operator' }
    return labels[roleId] ?? roleId
  }

  protected open(user: UserRow) {
    void this.router.navigate(['./', user.id], { relativeTo: this.route })
  }
}
