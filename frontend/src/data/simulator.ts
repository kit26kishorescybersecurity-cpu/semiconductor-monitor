import type {
  EquipmentDefinition,
  EquipmentReading,
  EquipmentStatus,
  HistoryPoint,
  MetricDefinition,
  MetricKey,
  SensorValues,
} from '../types'

export const METRICS: MetricDefinition[] = [
  {
    key: 'temperature',
    label: 'Temperature',
    shortLabel: 'Temp',
    unit: '°C',
    decimals: 1,
    color: '#16b8a6',
    warningMin: 18,
    warningMax: 26,
    criticalMin: 15,
    criticalMax: 30,
  },
  {
    key: 'vibration',
    label: 'Vibration',
    shortLabel: 'Vib',
    unit: 'mm/s',
    decimals: 2,
    color: '#f1a94e',
    warningMax: 4.5,
    criticalMax: 6,
  },
  {
    key: 'pressure',
    label: 'Pressure',
    shortLabel: 'Press',
    unit: 'kPa',
    decimals: 1,
    color: '#7185eb',
    warningMin: 92,
    warningMax: 108,
    criticalMin: 85,
    criticalMax: 115,
  },
  {
    key: 'rfPower',
    label: 'RF power',
    shortLabel: 'RF',
    unit: '%',
    decimals: 1,
    color: '#b67be8',
    warningMin: 88,
    warningMax: 112,
    criticalMin: 75,
    criticalMax: 125,
  },
]

const STALE_AFTER_MS = 60_000
const HISTORY_INTERVAL_MS = 5 * 60_000
const HISTORY_POINTS = 289

const equipmentSeeds: {
  definition: EquipmentDefinition
  values: SensorValues
}[] = [
  {
    definition: { id: 'LITHO-01', name: 'Lithography scanner', location: 'Bay 03', icon: '◈' },
    values: { temperature: 22.8, vibration: 2.14, pressure: 101.2, rfPower: 98.4 },
  },
  {
    definition: { id: 'ETCH-02', name: 'Plasma etcher', location: 'Bay 07', icon: '▥' },
    values: { temperature: 24.1, vibration: 4.92, pressure: 99.3, rfPower: 104.8 },
  },
  {
    definition: { id: 'CVD-03', name: 'CVD deposition chamber', location: 'Bay 11', icon: '⌂' },
    values: { temperature: 23.3, vibration: 1.86, pressure: 110.6, rfPower: 96.2 },
  },
  {
    definition: {
      id: 'ETCH-04',
      name: 'Plasma etcher',
      location: 'Bay 08',
      icon: '▥',
      simulatedStale: true,
    },
    values: { temperature: 22.4, vibration: 2.48, pressure: 100.7, rfPower: 99.1 },
  },
]

const metricKeys: MetricKey[] = ['temperature', 'vibration', 'pressure', 'rfPower']

function roundValue(value: number, metricKey: MetricKey) {
  const decimals = METRICS.find((metric) => metric.key === metricKey)!.decimals
  return Number(value.toFixed(decimals))
}

function buildHistory(values: SensorValues, lastSeen: number, seed: number): HistoryPoint[] {
  return Array.from({ length: HISTORY_POINTS }, (_, index) => {
    const progress = index - (HISTORY_POINTS - 1)
    const pointValues = {} as SensorValues

    for (const [metricIndex, key] of metricKeys.entries()) {
      const amplitude = key === 'temperature' ? 0.65
        : key === 'vibration' ? 0.38
          : key === 'pressure' ? 1.7
            : 2.8
      const wave = Math.sin((index + seed) * 0.19 + metricIndex) * amplitude
      const slowWave = Math.sin((index + seed) * 0.043 + metricIndex * 1.8) * amplitude * 0.48
      pointValues[key] = roundValue(values[key] + wave + slowWave, key)
    }

    if (index === HISTORY_POINTS - 1) {
      Object.assign(pointValues, values)
    }

    return {
      timestamp: lastSeen + progress * HISTORY_INTERVAL_MS,
      values: pointValues,
    }
  })
}

export function createInitialEquipment(): EquipmentReading[] {
  const now = Date.now()
  return equipmentSeeds.map(({ definition, values }, index) => {
    const lastSeen = now - (definition.simulatedStale ? 7 * 60_000 : 0)
    return {
      definition,
      values,
      lastSeen,
      history: buildHistory(values, lastSeen, index * 17),
    }
  })
}

function drift(value: number, metricKey: MetricKey) {
  const step = metricKey === 'temperature' ? 0.18
    : metricKey === 'vibration' ? 0.12
      : metricKey === 'pressure' ? 0.55
        : 0.9
  return value + (Math.random() - 0.5) * step * 2
}

export function advanceEquipmentReadings(equipment: EquipmentReading[]): EquipmentReading[] {
  const timestamp = Date.now()
  return equipment.map((reading) => {
    if (reading.definition.simulatedStale) return reading

    const values = { ...reading.values }
    for (const key of metricKeys) values[key] = roundValue(drift(values[key], key), key)

    const history = [...reading.history, { timestamp, values }].slice(-HISTORY_POINTS)
    return { ...reading, values, lastSeen: timestamp, history }
  })
}

export function isReadingStale(lastSeen: number, now = Date.now()) {
  return now - lastSeen > STALE_AFTER_MS
}

function metricSeverity(metric: MetricDefinition, value: number): 'warning' | 'critical' | null {
  const outsideWarning =
    (metric.warningMin !== undefined && value < metric.warningMin)
    || (metric.warningMax !== undefined && value > metric.warningMax)
  if (!outsideWarning) return null

  const outsideCritical =
    (metric.criticalMin !== undefined && value < metric.criticalMin)
    || (metric.criticalMax !== undefined && value > metric.criticalMax)
  return outsideCritical ? 'critical' : 'warning'
}

export function getEquipmentStatus(reading: EquipmentReading, now = Date.now()): EquipmentStatus {
  if (isReadingStale(reading.lastSeen, now)) return 'stale'
  const severities = METRICS.map((metric) => metricSeverity(metric, reading.values[metric.key]))
  if (severities.includes('critical')) return 'critical'
  if (severities.includes('warning')) return 'warning'
  return 'healthy'
}

export function getHealthScore(reading: EquipmentReading, now = Date.now()): number | null {
  if (isReadingStale(reading.lastSeen, now)) return null
  const penalties = METRICS.reduce((total, metric) => {
    const severity = metricSeverity(metric, reading.values[metric.key])
    return total + (severity === 'critical' ? 28 : severity === 'warning' ? 12 : 0)
  }, 0)
  return Math.max(0, 100 - penalties)
}

export function getWarningLines(metricKey: MetricKey) {
  const metric = METRICS.find((item) => item.key === metricKey)!
  return [metric.warningMin, metric.warningMax].filter((value): value is number => value !== undefined)
}
