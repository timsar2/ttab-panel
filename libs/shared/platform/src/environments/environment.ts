import { developmentEnvironment, type DevelopmentEnvironment } from '../config'

export const environment = {
  ...developmentEnvironment,
} as const satisfies DevelopmentEnvironment
