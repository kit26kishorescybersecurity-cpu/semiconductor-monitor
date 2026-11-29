import { useMemo } from 'react'
import { getWarningLines, METRICS } from '../data/simulator'
import type { HistoryPoint, MetricKey, TimeRange } from '../types'

interface TrendChartProps {
  history: HistoryPoint[]
  metricKey: MetricKey
  timeRange: TimeRange
  now: number
}

const CHART_WIDTH = 760
const CHART_HEIGHT = 248
const PADDING = { top: 16, right: 12, bottom: 34, left: 48 }

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function TrendChart({ history, metricKey, timeRange, now }: TrendChartProps) {
  const metric = METRICS.find((item) => item.key === metricKey)!
  const warningLines = getWarningLines(metricKey)
  const points = useMemo(() => {
    const cutoff = now - timeRange * 60 * 60 * 1000
    const visible = history.filter((point) => point.timestamp >= cutoff && point.timestamp <= now)
    return visible.length > 1 ? visible : history.slice(-2)
  }, [history, now, timeRange])

  const values = points.map((point) => point.values[metricKey])
  const minValue = Math.min(...values, ...warningLines)
  const maxValue = Math.max(...values, ...warningLines)
  const spread = Math.max(maxValue - minValue, 0.1)
  const lowerBound = minValue - spread * 0.14
  const upperBound = maxValue + spread * 0.14
  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom
  const x = (index: number) => PADDING.left + (index / Math.max(points.length - 1, 1)) * plotWidth
  const y = (value: number) => PADDING.top + ((upperBound - value) / (upperBound - lowerBound)) * plotHeight
  const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(1)} ${y(point.values[metricKey]).toFixed(1)}`).join(' ')
  const latest = points[points.length - 1]
  const gridValues = Array.from({ length: 4 }, (_, index) => upperBound - ((upperBound - lowerBound) * index) / 3)
  const xLabels = [0, Math.floor((points.length - 1) / 2), points.length - 1]

  return (
    <div className="trend-chart-wrap">
      <svg
        className="trend-chart"
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="img"
        aria-label={`${metric.label} trend for the last ${timeRange} hours, current value ${latest.values[metricKey].toFixed(metric.decimals)} ${metric.unit}`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={metric.color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={metric.color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {gridValues.map((value, index) => (
          <g key={`grid-${index}`}>
            <line
              x1={PADDING.left}
              y1={y(value)}
              x2={CHART_WIDTH - PADDING.right}
              y2={y(value)}
              className="chart-grid-line"
            />
            <text x={PADDING.left - 10} y={y(value) + 4} textAnchor="end" className="chart-axis-label">
              {value.toFixed(metric.decimals)}
            </text>
          </g>
        ))}
        {warningLines.map((value) => (
          <g key={`limit-${value}`}>
            <line
              x1={PADDING.left}
              y1={y(value)}
              x2={CHART_WIDTH - PADDING.right}
              y2={y(value)}
              className="chart-limit-line"
            />
            <text x={CHART_WIDTH - PADDING.right - 4} y={y(value) - 5} textAnchor="end" className="chart-limit-label">
              LIMIT {value}
            </text>
          </g>
        ))}
        <path
          d={`${linePath} L ${x(points.length - 1)} ${CHART_HEIGHT - PADDING.bottom} L ${x(0)} ${CHART_HEIGHT - PADDING.bottom} Z`}
          fill="url(#chartFill)"
        />
        <path d={linePath} fill="none" stroke={metric.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {latest && (
          <>
            <circle cx={x(points.length - 1)} cy={y(latest.values[metricKey])} r="6" fill={metric.color} opacity="0.18" />
            <circle cx={x(points.length - 1)} cy={y(latest.values[metricKey])} r="3.2" fill={metric.color} stroke="#fff" strokeWidth="1.5" />
          </>
        )}
        {xLabels.map((pointIndex, labelIndex) => (
          <text
            key={`time-${labelIndex}`}
            x={x(pointIndex)}
            y={CHART_HEIGHT - 8}
            textAnchor={labelIndex === 0 ? 'start' : labelIndex === xLabels.length - 1 ? 'end' : 'middle'}
            className="chart-axis-label"
          >
            {formatTime(points[pointIndex].timestamp)}
          </text>
        ))}
      </svg>
    </div>
  )
}
