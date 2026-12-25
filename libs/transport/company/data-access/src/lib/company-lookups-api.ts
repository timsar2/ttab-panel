import { Injectable, inject, makeEnvironmentProviders } from '@angular/core'
import {
  TransportError,
  TransportHttp,
  transportInteger,
  transportRecord,
  unwrapTransport,
} from '@org/transport-http'

export interface CompanyLookup {
  readonly id: number
  readonly name: string
}

export function provideCompanyLookups() {
  return makeEnvironmentProviders([CompanyLookupsApi])
}

function decodeLookups(value: unknown, maximum = 32767): readonly CompanyLookup[] {
  if (!Array.isArray(value))
    throw new TransportError('contract', 0, 'The server returned an invalid lookup list.')
  const result = value.map(value => {
    const row = transportRecord(value)
    const name = row['name']
    if (typeof name !== 'string')
      throw new TransportError('contract', 0, 'The server returned an invalid lookup name.')
    return { id: transportInteger(row['id'], 1, maximum), name }
  })
  if (new Set(result.map(row => row.id)).size !== result.length) {
    throw new TransportError('contract', 0, 'The server returned duplicate lookup IDs.')
  }
  return result
}

@Injectable()
export class CompanyLookupsApi {
  private readonly http = inject(TransportHttp)

  types() {
    return this.http.request('GET', 'companys/types', value =>
      unwrapTransport(value, result => decodeLookups(result, 255)),
    )
  }
}
