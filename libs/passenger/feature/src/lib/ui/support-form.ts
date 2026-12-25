import { CreateSupportRequest, SupportViolationType } from '../support.api'
import { jalaliDateTimeToGregorian } from './jalali-date'

export interface ReportTrip {
  readonly id: number
  readonly driverId: number
  readonly fullName?: string
  readonly passengers?: ReadonlyArray<{ readonly id: number; readonly fullName: string }>
}

export interface ReportContext {
  readonly tripId: number
  readonly reportedPersonId: number
  readonly reportedPersonName?: string
}

export function violationOptionLabel(violation: SupportViolationType): string {
  return violation.title
}

export function buildViolationReportFields(input: {
  tripId?: number
  reportedPersonId?: number
  violationIds: readonly number[]
  occurredDate: string
  occurredTime: string
}): Pick<CreateSupportRequest, 'TripId' | 'ReportedPersonId' | 'ViolationTypeIds' | 'OccureAt'> {
  return {
    ...(input.tripId !== undefined ? { TripId: input.tripId } : {}),
    ...(input.reportedPersonId !== undefined ? { ReportedPersonId: input.reportedPersonId } : {}),
    ViolationTypeIds: input.violationIds.join(','),
    OccureAt: jalaliDateTimeToGregorian(input.occurredDate, input.occurredTime),
  }
}

/**
 * A violation report may be filed without a trip. The trip and the reported person are only
 * attached when the report type matches the reporter role and the trip identifies one person:
 * type 3 reports a passenger violation and only a driver can file it, type 4 reports a driver
 * violation and only a passenger can file it.
 */
export function buildReportContext(input: {
  supportTypeId: number
  reporterRole: 'passenger' | 'driver'
  trip?: ReportTrip | null
}): ReportContext | undefined {
  const trip = input.trip
  if (!trip) return undefined
  const reporterIsDriver = input.reporterRole === 'driver'

  if (input.supportTypeId === 4 && !reporterIsDriver) {
    return {
      tripId: trip.id,
      reportedPersonId: trip.driverId,
      reportedPersonName: trip.fullName || undefined,
    }
  }

  if (input.supportTypeId === 3 && reporterIsDriver) {
    const passengers = trip.passengers ?? []
    const candidates = [
      ...new Map(passengers.map(passenger => [passenger.id, passenger])).values(),
    ].filter(passenger => Number.isSafeInteger(passenger.id) && passenger.id > 0)
    // A trip with several passengers cannot be attributed to a single reported person.
    if (candidates.length !== 1) return undefined
    return {
      tripId: trip.id,
      reportedPersonId: candidates[0].id,
      reportedPersonName: candidates[0].fullName || undefined,
    }
  }

  return undefined
}
