import { TestBed } from '@angular/core/testing'
import { ActivatedRoute, Router } from '@angular/router'
import { convertToParamMap, ParamMap } from '@angular/router'
import { signal } from '@angular/core'
import { of } from 'rxjs'
import { SessionStore } from '@org/auth-data-access'
import { DriversApi } from '@org/transport-drivers-data-access'
import { VehiclesApi } from '@org/transport-vehicles-data-access'
import { VehiclesStore } from '@org/transport-vehicles-data-access'
import { VEHICLE_LANGUAGE, VEHICLE_MANAGE } from '../vehicle.routes'
import { VehicleEditor } from './vehicle-editor'
import type { UploadSelection } from '@org/ui-forms'

function selection(name: string): UploadSelection {
  return {
    kind: 'replace',
    file: {
      name,
      mime: 'image/jpeg',
      size: 1024,
      extension: '.jpg',
      dataUrl: `data:image/jpeg;base64,${name}`,
    },
  }
}

function storeMock() {
  return {
    mutating: signal(false),
    mutationError: signal(null),
    detail: signal(null),
    types: signal([]),
    typesLoading: signal(false),
    typesError: signal(null),
    loadTypes: () => undefined,
    save: () => true,
    remove: () => undefined,
  }
}

describe('vehicle editor image workflow', () => {
  let editor: VehicleEditor & {
    selectImage: (field: 'carImage' | 'carSmartCardImage', selection: UploadSelection) => void
    applyCrop: (selection: {
      source: string
      crop: { left: number; top: number; width: number; height: number }
    }) => void
    cropOpen: () => boolean
    cropState: () => { field: string; source: string; name: string } | null
    imageSelection: (field: 'carImage' | 'carSmartCardImage') => UploadSelection
    imagePending: () => boolean
    imageSlots: () => Record<string, { processing: boolean; error: boolean; taskId: number }>
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: VehiclesStore, useValue: storeMock() },
        { provide: VehiclesApi, useValue: { companyId: () => 1 } },
        { provide: DriversApi, useValue: { companyId: () => 1 } },
        { provide: SessionStore, useValue: { user: signal(null), version: signal(1) } },
        { provide: VEHICLE_LANGUAGE, useValue: signal('en') },
        { provide: VEHICLE_MANAGE, useValue: signal(true) },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({})),
            snapshot: { paramMap: convertToParamMap({}) },
          },
        },
        { provide: Router, useValue: { navigate: () => undefined } },
      ],
    })
    editor = TestBed.runInInjectionContext(() => new VehicleEditor()) as typeof editor
  })

  afterEach(() => TestBed.resetTestingModule())

  it('opens the cropper for the field that received the image', () => {
    editor.selectImage('carImage', selection('photo.jpg'))

    expect(editor.cropOpen()).toBe(true)
    expect(editor.cropState()?.field).toBe('carImage')
  })

  it('keeps other fields usable while an image is processed', () => {
    editor.selectImage('carImage', selection('photo.jpg'))
    editor.applyCrop({
      source: 'data:image/jpeg;base64,photo',
      crop: { left: 0, top: 0, width: 10, height: 10 },
    })

    expect(editor.imageSlots()['carImage'].processing).toBe(true)
    expect(editor.imageSlots()['carSmartCardImage'].processing).toBe(false)

    editor.selectImage('carSmartCardImage', selection('insurance.jpg'))

    expect(editor.cropState()?.field).toBe('carSmartCardImage')
    expect(editor.cropOpen()).toBe(true)
  })

  it('blocks the submit while a field is still processing', () => {
    editor.selectImage('carImage', selection('photo.jpg'))
    editor.applyCrop({
      source: 'data:image/jpeg;base64,photo',
      crop: { left: 0, top: 0, width: 10, height: 10 },
    })

    expect(editor.imagePending()).toBe(true)
  })
})
