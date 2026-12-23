import { carCompanyId, type VehicleAccessRequest } from '@org/transport-vehicles-data-access'
import { canAccessVehicleRequest } from './vehicle.routes'

const companyId = carCompanyId(2)

function request(action: VehicleAccessRequest['action']): VehicleAccessRequest {
  return { action, companyId }
}

describe('panel vehicle access', () => {
  it('allows managers of the selected company to create, update and delete vehicles', () => {
    for (const action of ['create', 'update', 'delete', 'create-type'] as const)
      expect(canAccessVehicleRequest(request(action), 2, ['Manager'])).toBe(true)
  })

  it('allows managers of the selected company to read vehicles', () => {
    for (const action of ['search', 'detail', 'list-types'] as const)
      expect(canAccessVehicleRequest(request(action), 2, ['Admin'])).toBe(true)
  })

  it('denies every vehicle action outside the selected company', () => {
    expect(canAccessVehicleRequest(request('create'), 3, ['Manager'])).toBe(false)
    expect(canAccessVehicleRequest(request('search'), null, ['Manager'])).toBe(false)
  })

  it('denies every vehicle action without an approved role', () => {
    expect(canAccessVehicleRequest(request('create'), 2, ['Operator'])).toBe(false)
    expect(canAccessVehicleRequest(request('create'), 2, undefined)).toBe(false)
  })
})
