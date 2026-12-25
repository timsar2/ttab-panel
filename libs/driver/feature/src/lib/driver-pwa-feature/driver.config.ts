import { InjectionToken, Signal } from '@angular/core'
import { DriverIdentity } from './driver.api'

export interface DriverFeatureConfig {
  readonly identity: () => DriverIdentity
  readonly language: Signal<'fa' | 'en'>
}

export const DRIVER_FEATURE_CONFIG = new InjectionToken<DriverFeatureConfig>(
  'DRIVER_FEATURE_CONFIG',
)
