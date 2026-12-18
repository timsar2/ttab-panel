import { TestBed } from '@angular/core/testing'
import { LocationPickerComponent } from './location-picker.component'

describe('LocationPickerComponent', () => {
  it('shows coordinates as disabled and opens the shared map dialog', async () => {
    await TestBed.configureTestingModule({ imports: [LocationPickerComponent] }).compileComponents()
    const fixture = TestBed.createComponent(LocationPickerComponent)
    fixture.componentRef.setInput('inputId', 'location')
    fixture.componentRef.setInput('location', { lat: 35.7, lng: 51.4 })
    fixture.componentRef.setInput('language', 'fa')
    fixture.detectChanges()

    const coordinate = fixture.nativeElement.querySelector('#location') as HTMLInputElement
    expect(coordinate.disabled).toBe(true)
    expect(coordinate.value).toBe('35.7, 51.4')
    expect(fixture.nativeElement.querySelector('input[type="number"]')).toBeNull()

    ;(
      fixture.nativeElement.querySelector(
        'button[aria-label="انتخاب موقعیت روی نقشه"]',
      ) as HTMLButtonElement
    ).click()
    fixture.detectChanges()

    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeTruthy()
  })
})
