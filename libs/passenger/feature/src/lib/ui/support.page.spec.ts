import {
  buildReportContext,
  buildViolationReportFields,
  violationOptionLabel,
} from './support-form'

describe('Passenger support form mapping', () => {
  it('displays only the violation title', () => {
    expect(violationOptionLabel({ id: 8, code: 'INTERNAL-CODE', title: 'Unsafe driving' })).toBe(
      'Unsafe driving',
    )
  })

  it('maps selected numeric IDs, Gregorian occurrence time, and trip context', () => {
    const fields = buildViolationReportFields({
      tripId: 72,
      reportedPersonId: 91,
      violationIds: [8, 9],
      occurredDate: '۱۴۰۳/۰۱/۰۱',
      occurredTime: '08:30',
    })
    expect(fields).toEqual({
      TripId: 72,
      ReportedPersonId: 91,
      ViolationTypeIds: '8,9',
      OccureAt: '2024-03-20T08:30:00',
    })
    expect(fields).not.toHaveProperty('Code')
  })

  it('omits the trip context when no active trip is available', () => {
    const fields = buildViolationReportFields({
      violationIds: [8],
      occurredDate: '۱۴۰۳/۰۱/۰۱',
      occurredTime: '08:30',
    })
    expect(fields).toEqual({
      ViolationTypeIds: '8',
      OccureAt: '2024-03-20T08:30:00',
    })
    expect(fields).not.toHaveProperty('TripId')
    expect(fields).not.toHaveProperty('ReportedPersonId')
  })
})

describe('Passenger support report context', () => {
  const trip = {
    id: 72,
    driverId: 91,
    fullName: 'Sara Ahmadi',
    passengers: [{ id: 31, fullName: 'Reza Karimi' }],
  }

  it('has no context without an active trip', () => {
    expect(
      buildReportContext({ supportTypeId: 4, reporterRole: 'passenger', trip: null }),
    ).toBeUndefined()
  })

  it('reports the driver of the active trip for a passenger reporter', () => {
    expect(buildReportContext({ supportTypeId: 4, reporterRole: 'passenger', trip })).toEqual({
      tripId: 72,
      reportedPersonId: 91,
      reportedPersonName: 'Sara Ahmadi',
    })
  })

  it('reports the single passenger of the active trip for a driver reporter', () => {
    expect(buildReportContext({ supportTypeId: 3, reporterRole: 'driver', trip })).toEqual({
      tripId: 72,
      reportedPersonId: 31,
      reportedPersonName: 'Reza Karimi',
    })
  })

  it('has no context when the report type does not match the reporter role', () => {
    expect(
      buildReportContext({ supportTypeId: 3, reporterRole: 'passenger', trip }),
    ).toBeUndefined()
    expect(buildReportContext({ supportTypeId: 4, reporterRole: 'driver', trip })).toBeUndefined()
  })

  it('has no context when the trip carries several passengers', () => {
    expect(
      buildReportContext({
        supportTypeId: 3,
        reporterRole: 'driver',
        trip: {
          ...trip,
          passengers: [
            { id: 31, fullName: 'Reza Karimi' },
            { id: 32, fullName: 'Ali Saidi' },
          ],
        },
      }),
    ).toBeUndefined()
  })
})
