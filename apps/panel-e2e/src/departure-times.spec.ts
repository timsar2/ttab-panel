import { expect, test, type Page } from '@playwright/test'
import { credentials, mockAuthentication } from './support/auth-fixture'

async function signIn(page: Page) {
  await page.locator('#username').fill(credentials.username)
  await page.locator('#password').fill(credentials.password)
  await page.locator('button[type=submit]').click()
}

async function openProtected(page: Page, path: string, expected?: RegExp) {
  const target = expected ?? new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  await page.goto(path)
  const loginShown = page
    .locator('#username')
    .waitFor({ state: 'visible', timeout: 15000 })
    .then(
      () => 'login' as const,
      () => null,
    )
  const targetReached = page.waitForURL(target).then(
    () => 'authenticated' as const,
    () => null,
  )
  const outcome = await Promise.race([loginShown, targetReached])
  if (outcome === 'login') {
    await signIn(page)
    await page.waitForURL(target)
  } else if (outcome === null) {
    throw new Error(`Navigation to ${path} reached neither the login form nor the target URL`)
  }
}

test('departure-time company routes preserve the permission gate and truthful bounded-list controls', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (
      message.type() === 'error' &&
      !/^Failed to load resource: the server responded with a status of (401|503) /.test(
        message.text(),
      )
    )
      errors.push(message.text())
  })
  await mockAuthentication(page)
  await page.route('**/api/v1/companys/search', route =>
    route.fulfill({
      json: {
        code: '2000',
        massage: null,
        result: {
          list: [],
          pagination: {
            currentPage: 1,
            totalPages: 0,
            totalCount: 0,
            pageSize: 10,
            hasPreviousPage: false,
            hasNextPage: false,
          },
        },
      },
    }),
  )
  let requests = 0
  const listBodies: unknown[] = []
  const detailUrls: string[] = []
  const saveBodies: unknown[] = []
  const deleteBodies: unknown[] = []
  const deleteUrls: string[] = []
  await page.route('**/api/v1/shiftTimes**', route => {
    requests++
    const url = new URL(route.request().url())
    if (route.request().method() === 'GET') {
      detailUrls.push(route.request().url())
      return route.fulfill({
        json: {
          code: '2000',
          massage: 'Success',
          result: {
            companyId: 2,
            name: 'سرویس بعد ازظهر',
            shiftTime: '16:30:00',
            id: 3,
          },
        },
      })
    }
    if (route.request().method() === 'DELETE') {
      deleteUrls.push(url.pathname)
      deleteBodies.push(route.request().postDataJSON())
      return route.fulfill({
        json: { code: '2000', massage: 'Success', result: 1 },
      })
    }
    if (url.pathname.endsWith('/set-shift-time')) {
      const body = route.request().postDataJSON()
      saveBodies.push(body)
      return route.fulfill({
        json: {
          code: '2000',
          massage: 'Success',
          result: { ...(body as object), shiftTime: '16:30:00' },
        },
      })
    }
    listBodies.push(route.request().postDataJSON())
    return route.fulfill({
      json: {
        code: '2000',
        massage: null,
        result: [{ id: 3, companyId: 2, name: 'Morning service', shiftTime: '07:30:00' }],
      },
    })
  })
  await page.route('**/api/v1/companys/2', route =>
    route.fulfill({
      json: {
        code: '2000',
        massage: null,
        result: {
          id: 2,
          name: 'Private departure company',
          companyTypeId: null,
          companyTypeName: null,
          cityId: null,
          provinceId: null,
          address: null,
          postalCode: null,
          lat: 0,
          lng: 0,
          mobileNumber: null,
          phoneNumber: null,
          faxNumber: null,
          description: null,
          companyLogo: null,
        },
      },
    }),
  )
  await page.goto('/login')
  await signIn(page)
  await expect(page).toHaveURL(/\/companies$/)
  await openProtected(page, '/client/2/shift-time')
  await expect(page).toHaveURL(/\/client\/2\/shift-time$/)
  await expect(page.getByRole('heading', { level: 1, name: /حرکت/ })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Morning service' })).toBeVisible()
  await expect.poll(() => requests).toBe(1)
  expect(listBodies[0]).toEqual({ companyId: 2, name: null })
  await expect(page.getByText('سرور حداکثر', { exact: false })).toBeVisible()
  await expect(page.getByRole('navigation', { name: /صفحه‌های جدول/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'ایجاد زمان حرکت', exact: true })).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'نام زمان حرکت', exact: true }).fill('Morning')
  await page.getByRole('button', { name: 'جستجو', exact: true }).click()
  await expect(page).toHaveURL(/name=Morning/)
  await expect.poll(() => requests).toBe(2)
  expect(listBodies[1]).toEqual({ companyId: 2, name: 'Morning' })
  for (const dir of ['rtl', 'ltr']) {
    await page.evaluate(direction => document.documentElement.setAttribute('dir', direction), dir)
    await page.setViewportSize({ width: 375, height: 812 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(
      (await page.getByRole('button', { name: 'جستجو', exact: true }).boundingBox())?.height,
    ).toBeGreaterThanOrEqual(44)
  }
  const reload = await page.reload()
  if (!reload) throw new Error('Reload returned no document')
  expect(await reload.text()).not.toContain('Private departure company')
  await expect(page).toHaveURL(/\/client\/2\/shift-time/)
  await expect(page.getByRole('heading', { level: 1, name: /حرکت/ })).toBeVisible()
  await expect.poll(() => requests).toBe(3)
  await page.getByRole('button', { name: 'حذف زمان حرکت: Morning service', exact: true }).click()
  await page.getByRole('button', { name: 'حذف زمان حرکت', exact: true }).click()
  await expect(page.getByText('زمان حرکت حذف شد.', { exact: true })).toBeVisible()
  expect(deleteUrls).toEqual(['/api/v1/shiftTimes/3'])
  expect(deleteBodies).toEqual([{ id: 3 }])
  await expect.poll(() => requests).toBe(5)
  for (const path of ['new', '3/edit']) {
    await openProtected(page, '/client/2/departure-times/' + path)
    await expect(page.getByRole('alert')).toContainText(/مجوز ویرایش/)
    await expect(page.locator('lib-departure-time-editor form')).toHaveCount(0)
  }
  await openProtected(page, '/client/2/shift-time/detail/3', /\/client\/2\/shift-time\/3\/edit$/)
  await expect(page).toHaveURL(/\/client\/2\/shift-time\/3\/edit$/)
  await expect(page.locator('#departure-name')).toHaveValue('سرویس بعد ازظهر')
  await expect(page.locator('#departure-time')).toHaveValue('16:30:00')
  expect(new URL(detailUrls[0]).pathname).toBe('/api/v1/shiftTimes/3')
  await page.locator('#departure-name').fill('Edited afternoon service')
  await page.getByRole('button', { name: 'ذخیره زمان حرکت', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('زمان حرکت ذخیره شد.')
  expect(saveBodies).toEqual([
    {
      id: 3,
      companyId: 2,
      name: 'Edited afternoon service',
      shiftTime: '16:30:00',
    },
  ])
  await page.getByRole('button', { name: /Sign out|خروج/ }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/client/2/departure-times/3/edit')
  await expect(page).toHaveURL(/\/login/)
  expect(requests).toBe(7)
  expect(errors).toEqual([])
})
