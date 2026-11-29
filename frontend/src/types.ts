export type MetricKey = 'temperature' | 'vibration' | 'pressure' | 'rfPower'
export type TimeRange = 1 | 6 | 24
export type EquipmentStatus = 'healthy' | 'warning' | 'critical' | 'stale'

export interface MetricDefinition {
  key: MetricKey
  label: string
  shortLabel: string
  unit: string
  decimals: number
  color: string
  warningMin?: number
  warningMax?: number
  criticalMin?: number
  criticalMax?: number
}

export type SensorValues = Record<MetricKey, number>

export interface EquipmentDefinition {
  id: string
  name: string
  location: string
  icon: string
  simulatedStale?: boolean
}

export interface HistoryPoint {
  timestamp: number
  values: SensorValues
}

export interface EquipmentReading {
  definition: EquipmentDefinition
  values: SensorValues
  lastSeen: number
  history: HistoryPoint[]
}

export interface Alert {
  id: string
  equipmentId: string
  equipmentName: string
  title: string
  detail: string
  severity: 'warning' | 'critical'
  timestamp: number
}
