import { expect, test } from '@playwright/test'
import { credentials, mockAuthentication } from './support/auth-fixture'

const success = (result: unknown) => ({ code: '2000', massage: 'Success', result })

const pageOf = (list: unknown[]) =>
  success({
    list,
    pagination: {
      currentPage: 1,
      totalPages: 1,
      pageSize: 100,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  })

test('passenger route toggles to All Users and routes search by the active view', async ({
  page,
}) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await mockAuthentication(page)

  const passengerBodies: unknown[] = []
  const userBodies: unknown[] = []
  const directionBodies: unknown[] = []
  const shiftBodies: unknown[] = []
  const assignmentBodies: unknown[] = []

  await page.route('**/api/v1/companys/1', route =>
    route.fulfill({
      json: success({
        id: 1,
        name: 'Passenger test company',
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
      }),
    }),
  )
  await page.route('**/api/v1/passengers/search', route => {
    passengerBodies.push(route.request().postDataJSON())
    return route.fulfill({
      json: pageOf([
        {
          id: 45,
          fullName: 'Ava Reed',
          mobileNumber: '09120000000',
          nationalId: '101',
          profileImage: '',
        },
      ]),
    })
  })
  await page.route('**/api/v1/directions/search', route => {
    directionBodies.push(route.request().postDataJSON())
    return route.fulfill({ json: success([{ id: 12, name: 'North Route' }]) })
  })
  await page.route('**/api/v1/shifts/get-shift', route => {
    shiftBodies.push(route.request().postDataJSON())
    return route.fulfill({ json: success([{ id: 7, name: 'Morning' }]) })
  })
  await page.route('**/api/v1/stations/search', route =>
    route.fulfill({ json: success([{ id: 31, name: 'Central Stop', directionId: 12 }]) }),
  )
  await page.route('**/api/v1/lines/search', route =>
    route.fulfill({ json: success([{ id: 41, name: 'Blue Line', directionId: 12 }]) }),
  )
  await page.route('**/api/v1/companys/batch', route => {
    assignmentBodies.push(route.request().postDataJSON())
    return route.fulfill({ json: success(true) })
  })
  await page.route('**/api/users/search', route => {
    userBodies.push(route.request().postDataJSON())
    return route.fulfill({
      json: pageOf([
        { id: 7, fullName: 'Bob Lane', nationalId: '0012345678', role: 'Manager' },
        { id: 8, fullName: 'Ada Rose', nationalId: '0098765432', role: 'Operator' },
      ]),
    })
  })

  await page.goto('/client/1/passengers')
  await expect(page).toHaveURL(/\/login/)
  await page.locator('#username').fill(credentials.username)
  await page.locator('#password').fill(credentials.password)
  await page.locator('button[type=submit]').click()
  await expect(page).toHaveURL(/\/client\/1\/passengers$/)

  await expect(page.getByRole('heading', { name: /Passengers|مسافران/ })).toBeVisible()
  await expect(page.getByRole('cell', { name: '09120000000', exact: true })).toBeVisible()
  expect(passengerBodies).toEqual([
    { companyId: 1, hasShift: true, hasStation: true, pageNumber: 1, pageSize: 100 },
  ])
  expect(directionBodies).toEqual([{ companyId: 1 }])
  expect(shiftBodies).toEqual([{ companyId: 1 }])
  await expect(page.locator('#passenger-name')).toBeVisible()
  await expect(page.locator('#passenger-assignment-date')).toBeVisible()

  await page.locator('#passenger-name').fill('Ava')
  await expect.poll(() => passengerBodies.length).toBe(2)
  expect(passengerBodies[1]).toEqual({
    companyId: 1,
    hasShift: true,
    hasStation: true,
    fullName: 'Ava',
    pageNumber: 1,
    pageSize: 100,
  })

  await page.getByRole('button', { name: /^(All Users|همه کاربران)$/ }).click()
  await expect(page.getByRole('cell', { name: '0012345678', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: /^(National ID|کد ملی)$/ })).toBeVisible()
  await expect(page.locator('#user-search')).toBeVisible()
  await expect(page.getByRole('combobox', { name: /^(Search users|جستجوی کاربر)$/ })).toBeVisible()
  await expect(page.locator('#passenger-name')).toHaveCount(0)
  await expect(page.locator('#passenger-assignment-date')).toBeVisible()
  await expect(page.locator('tbody input[type="checkbox"]')).toHaveCount(2)
  await expect(page.getByRole('button', { name: /^(Register|ثبت)$/ })).toBeVisible()
  expect(userBodies).toEqual([
    { companyId: 1, fullName: '', nationalId: '', pageNumber: 1, pageSize: 100 },
  ])

  await page.locator('#user-search').fill('0012345678')
  await expect.poll(() => userBodies.length).toBe(2)
  expect(userBodies[1]).toEqual({
    companyId: 1,
    fullName: '',
    nationalId: '0012345678',
    pageNumber: 1,
    pageSize: 100,
  })

  await page.locator('#user-search').fill('Ada')
  await expect.poll(() => userBodies.length).toBe(3)
  expect(userBodies[2]).toEqual({
    companyId: 1,
    fullName: 'Ada',
    nationalId: '',
    pageNumber: 1,
    pageSize: 100,
  })
  await expect(page.getByRole('cell', { name: '0098765432', exact: true })).toBeVisible()

  // assignment controls and registration stay available in the users view
  await page.keyboard.press('Escape')
  const filters = page.getByRole('region', { name: /Passengers|مسافران/ })
  const selects = filters.locator('select')
  await expect(selects).toHaveCount(4)
  await selects.nth(0).selectOption({ label: 'North Route' })
  await expect(selects.nth(2).locator('option')).toHaveCount(2)
  await expect(selects.nth(3).locator('option')).toHaveCount(2)
  await selects.nth(1).selectOption({ label: 'Morning' })
  await selects.nth(2).selectOption({ label: 'Central Stop' })
  await selects.nth(3).selectOption({ label: 'Blue Line' })
  await page.locator('tbody input[type="checkbox"]').first().check()
  const registerButton = page.getByRole('button', { name: /^(Register|ثبت)$/ })
  await expect(registerButton).toBeEnabled()
  await registerButton.click()

  await expect.poll(() => assignmentBodies.length).toBe(1)
  expect(assignmentBodies[0]).toMatchObject({
    passengerIds: [7],
    shiftId: 7,
    stationId: 31,
    lineId: 41,
  })
  expect((assignmentBodies[0] as { fromDate: string }).fromDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  await expect(page.getByText(/Registration completed|ثبت با موفقیت انجام شد/)).toBeVisible()

  await page.getByRole('button', { name: /^(All Passengers|همه مسافران)$/ }).click()
  await expect(page.getByRole('cell', { name: '09120000000', exact: true })).toBeVisible()
  await expect(page.locator('#passenger-name')).toBeVisible()
  await expect(page.locator('#passenger-assignment-date')).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Register|ثبت)$/ })).toBeVisible()
  expect(passengerBodies.length).toBe(3)
  expect(passengerBodies[2]).toEqual({
    companyId: 1,
    hasShift: true,
    hasStation: true,
    pageNumber: 1,
    pageSize: 100,
  })
  expect(pageErrors).toEqual([])
})
