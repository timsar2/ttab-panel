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
import {
  USER_CAN_MANAGE,
  USER_COMPANY_ID,
  USER_FEATURE,
  USER_LANGUAGE,
  UserRow,
  userHttp,
  userSearch,
} from './users.routes'

const emptyRows: readonly UserRow[] = []

@Component({
  selector: 'lib-users-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataTable, AutocompleteSearch, RouterLink, HlmButton],
  host: { class: 'block min-w-0 p-4 md:p-8' },
  template: `
    <main [attr.dir]="rtl() ? 'rtl' : 'ltr'">
      <header class="mb-6">
        <h1 class="text-2xl font-semibold">{{ heading() }}</h1>
        <p class="text-muted-foreground mt-1">
          {{
            rtl()
              ? 'مدیریت اطلاعات تماس کاربران شرکت'
              : 'Company-scoped personal and contact records'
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
          <a hlmBtn class="min-h-11" [routerLink]="['add']">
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
export class UsersPage {
  protected readonly config = inject(USER_FEATURE)
  private readonly companyId = inject(USER_COMPANY_ID)
  protected readonly canManage = inject(USER_CAN_MANAGE)
  private readonly language = inject(USER_LANGUAGE)
  private readonly http = userHttp()
  private readonly router = inject(Router)
  private readonly route = inject(ActivatedRoute)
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
    this.rtl() ? 'کاربران' : (this.config.heading ?? 'Users'),
  )
  protected readonly columns = computed<readonly DataTableColumn<UserRow>[]>(() => [
    {
      accessorKey: 'fullName',
      header: this.rtl() ? 'نام' : 'Name',
      cell: () => this.nameCell(),
    },
    {
      accessorKey: 'nationalId',
      header: this.rtl() ? 'کد ملی' : 'National ID',
      cell: cell => cell.getValue() ?? '-',
    },
    {
      accessorKey: 'role',
      header: this.rtl() ? 'نقش' : 'Role',
      cell: cell => cell.getValue() ?? '-',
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
    const companyId = this.companyId()
    const request = ++this.request
    if (!this.canManage() || companyId === null) {
      this.rows.set(emptyRows)
      this.error.set(this.rtl() ? 'دسترسی شرکت تأیید نشده است.' : 'Company access is unavailable.')
      return
    }
    this.loading.set(true)
    this.error.set(null)
    try {
      const response = await firstValueFrom(
        userSearch(this.http, this.config, {
          companyId,
          fullName: '',
          nationalId: '',
          pageNumber: this.pageIndex() + 1,
          pageSize: this.pageSize(),
        }),
      )
      if (request !== this.request) return
      const result = response.result
      const sorted = [...result.list]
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
    const companyId = this.companyId()
    if (!this.canManage() || companyId === null || query.trim().length < 2) {
      this.searchOptions.set(emptyRows)
      return
    }
    this.searching.set(true)
    try {
      const response = await firstValueFrom(
        userSearch(this.http, this.config, {
          companyId,
          fullName: /^\d+$/.test(query.trim()) ? '' : query.trim(),
          nationalId: /^\d+$/.test(query.trim()) ? query.trim() : '',
          pageNumber: 1,
          pageSize: 10,
        }),
      )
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

  protected open(user: UserRow) {
    void this.router.navigate([user.id], { relativeTo: this.route })
  }
}
