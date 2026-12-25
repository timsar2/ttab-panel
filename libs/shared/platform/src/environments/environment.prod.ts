import { productionEnvironment, type ProductionEnvironment } from '../config'

export const environment = {
  ...productionEnvironment,
} as const satisfies Omit<ProductionEnvironment, 'publicOrigin'>
