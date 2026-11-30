import { expect, type Page } from '@playwright/test'

export const credentials = {
  username: 'example@example.test',
  password: 'example-password',
} as const

export async function mockAuthentication(
  page: Page,
  roles: readonly string[] = ['Admin', 'Client'],
): Promise<void> {
  const identity = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/'
  const role = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role'
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    [`${identity}nameidentifier`]: 'e2e-user',
    [`${identity}name`]: 'Example',
    [`${identity}surname`]: 'User',
    [`${identity}sid`]: '1',
    companyId: '1',
    [role]: roles,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.fixture-signature`
  await page.route('**/tokens/get-by-email/**', async route => {
    expect(route.request().postDataJSON()).toEqual({
      email: credentials.username,
      password: credentials.password,
    })
    expect(route.request().headers()['authorization']).toBeUndefined()
    expect(route.request().headers()['tenant']).toBe('example')
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        code: '2000',
        result: {
          token: accessToken,
          refreshToken: 'e2e-refresh-token',
          refreshTokenExpiryTime: new Date(Date.now() + 3600000).toISOString(),
        },
      }),
    })
  })
  await page.route('**/personal/logout', route => route.fulfill({ status: 204 }))
}
