import { useEffect, useMemo, useState } from 'react'
import { TrendChart } from './components/TrendChart'
import {
  METRICS,
  advanceEquipmentReadings,
  createInitialEquipment,
  getEquipmentStatus,
  getHealthScore,
  isReadingStale,
} from './data/simulator'
import type { Alert, EquipmentReading, MetricKey, TimeRange } from './types'
import './App.css'

const TIME_RANGES: { label: string; value: TimeRange }[] = [
  { label: '1 hour', value: 1 },
  { label: '6 hours', value: 6 },
  { label: '24 hours', value: 24 },
]

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatRelativeTime(timestamp: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  return `${Math.floor(minutes / 60)}h ago`
}

function getAlerts(equipment: EquipmentReading[], now: number): Alert[] {
  const alerts: Alert[] = equipment.flatMap((reading): Alert[] => {
    if (isReadingStale(reading.lastSeen, now)) {
      return [{
        id: `${reading.definition.id}-stale`,
        equipmentId: reading.definition.id,
        equipmentName: reading.definition.name,
        title: 'Telemetry is stale',
        detail: `No new readings received for ${formatRelativeTime(reading.lastSeen, now)}.`,
        severity: 'warning',
        timestamp: reading.lastSeen,
      }]
    }

    return METRICS.flatMap((metric) => {
      const value = reading.values[metric.key]
      const aboveWarning = metric.warningMax !== undefined && value > metric.warningMax
      const belowWarning = metric.warningMin !== undefined && value < metric.warningMin
      if (!aboveWarning && !belowWarning) return []

      const aboveCritical = metric.criticalMax !== undefined && value > metric.criticalMax
      const belowCritical = metric.criticalMin !== undefined && value < metric.criticalMin
      const severity: Alert['severity'] = aboveCritical || belowCritical ? 'critical' : 'warning'
      const direction = aboveWarning ? 'above' : 'below'
      return [{
        id: `${reading.definition.id}-${metric.key}`,
        equipmentId: reading.definition.id,
        equipmentName: reading.definition.name,
        title: `${metric.label} ${direction} operating range`,
        detail: `${value.toFixed(metric.decimals)} ${metric.unit} · limit ${aboveWarning ? metric.warningMax : metric.warningMin} ${metric.unit}`,
        severity,
        timestamp: reading.lastSeen,
      }]
    })
  })
  const severityOrder: Record<Alert['severity'], number> = { critical: 0, warning: 1 }
  return alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || b.timestamp - a.timestamp)
}

function StatusBadge({ status }: { status: ReturnType<typeof getEquipmentStatus> }) {
  const labels = {
    healthy: 'Nominal',
    warning: 'Attention',
    critical: 'Critical',
    stale: 'Stale data',
  }
  return (
    <span className={`status-badge status-${status}`}>
      <span className="status-dot" />
      {labels[status]}
    </span>
  )
}

function MetricValue({ reading, metricKey }: { reading: EquipmentReading; metricKey: MetricKey }) {
  const metric = METRICS.find((item) => item.key === metricKey)!
  return (
    <div className="mini-metric">
      <span className="mini-metric-label">{metric.shortLabel}</span>
      <strong>{reading.values[metricKey].toFixed(metric.decimals)}</strong>
      <span className="mini-metric-unit">{metric.unit}</span>
    </div>
  )
}

function EquipmentCard({
  reading,
  selected,
  onSelect,
  now,
}: {
  reading: EquipmentReading
  selected: boolean
  onSelect: () => void
  now: number
}) {
  const stale = isReadingStale(reading.lastSeen, now)
  const status = getEquipmentStatus(reading, now)
  const score = getHealthScore(reading, now)

  return (
    <button
      className={`equipment-card${selected ? ' equipment-card-selected' : ''}${stale ? ' equipment-card-stale' : ''}`}
      onClick={onSelect}
      type="button"
      aria-pressed={selected}
    >
      <span className="equipment-card-top">
        <span className="equipment-icon" aria-hidden="true">
          {reading.definition.icon}
        </span>
        <StatusBadge status={status} />
      </span>
      <span className="equipment-name">{reading.definition.name}</span>
      <span className="equipment-meta">
        <span>{reading.definition.id}</span>
        <span className="meta-divider" />
        <span>{reading.definition.location}</span>
      </span>
      <span className="card-metrics">
        <MetricValue reading={reading} metricKey="temperature" />
        <MetricValue reading={reading} metricKey="vibration" />
        <MetricValue reading={reading} metricKey="pressure" />
        <MetricValue reading={reading} metricKey="rfPower" />
      </span>
      <span className="equipment-card-footer">
        <span className="health-score">
          <span className="health-track">
            {score !== null && <span style={{ width: `${score}%` }} />}
          </span>
          <span>{score === null ? 'Health unavailable' : `Health ${score}%`}</span>
        </span>
        <span className={`last-seen${stale ? ' last-seen-stale' : ''}`}>
          {stale && <span className="stale-indicator" />}
          {stale ? 'Stale' : 'Updated'} {formatRelativeTime(reading.lastSeen, now)}
        </span>
      </span>
    </button>
  )
}

function App() {
  const [equipment, setEquipment] = useState<EquipmentReading[]>(createInitialEquipment)
  const [selectedEquipmentId, setSelectedEquipmentId] = useState('ETCH-02')
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('vibration')
  const [timeRange, setTimeRange] = useState<TimeRange>(6)
  const [now, setNow] = useState(0)
  const [acknowledgedAlerts, setAcknowledgedAlerts] = useState<string[]>([])

  useEffect(() => {
    const syncClock = () => setNow(Date.now())
    syncClock()
    const readingTimer = window.setInterval(() => {
      setEquipment((current) => advanceEquipmentReadings(current))
    }, 4000)
    const clockTimer = window.setInterval(syncClock, 1000)
    return () => {
      window.clearInterval(readingTimer)
      window.clearInterval(clockTimer)
    }
  }, [])

  const alerts = useMemo(() => getAlerts(equipment, now), [equipment, now])
  const visibleAlerts = alerts.filter((alert) => !acknowledgedAlerts.includes(alert.id))
  const selectedEquipment = equipment.find((item) => item.definition.id === selectedEquipmentId) ?? equipment[0]
  const staleCount = equipment.filter((item) => isReadingStale(item.lastSeen, now)).length
  const attentionCount = equipment.filter((item) => {
    const status = getEquipmentStatus(item, now)
    return status === 'warning' || status === 'critical'
  }).length
  const healthyCount = equipment.length - staleCount - attentionCount

  const acknowledgeAlert = (alert: Alert) => {
    setAcknowledgedAlerts((current) => [...current, alert.id])
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" aria-label="FabPulse overview">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-name">fab<span>pulse</span></span>
        </a>

        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace-picker">
          <span className="workspace-avatar">N</span>
          <span className="workspace-copy">
            <strong>Northstar Fab</strong>
            <small>Production line 01</small>
          </span>
          <span className="chevron" aria-hidden="true">⌄</span>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <a className="nav-link nav-link-active" href="#overview">
            <span className="nav-icon" aria-hidden="true">◫</span> Overview
          </a>
          <a className="nav-link" href="#equipment">
            <span className="nav-icon" aria-hidden="true">▦</span> Equipment
            <span className="nav-count">{equipment.length}</span>
          </a>
          <a className="nav-link" href="#alerts">
            <span className="nav-icon" aria-hidden="true">◉</span> Alerts
            {visibleAlerts.length > 0 && <span className="nav-count nav-count-alert">{visibleAlerts.length}</span>}
          </a>
          <a className="nav-link" href="#trends">
            <span className="nav-icon" aria-hidden="true">⌁</span> Trends
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="simulation-note">
            <span className="simulation-pulse" />
            <div>
              <strong>Simulation mode</strong>
              <small>Data is illustrative</small>
            </div>
          </div>
          <div className="profile">
            <div className="profile-avatar">AM</div>
            <div className="profile-copy">
              <strong>Alex Morgan</strong>
              <small>Process engineer</small>
            </div>
            <button type="button" className="profile-menu" aria-label="Profile options">•••</button>
          </div>
        </div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Northstar Fab</span><span className="breadcrumb-separator">/</span><strong>Health overview</strong>
          </div>
          <div className="topbar-actions">
            <span className="demo-badge"><span /> SIMULATED LIVE</span>
            <span className="topbar-time">{formatTime(now)}</span>
            <button className="icon-button notification-button" type="button" aria-label={`${visibleAlerts.length} active alerts`}>
              ♧
              {visibleAlerts.length > 0 && <span className="notification-dot" />}
            </button>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> OPERATIONS MONITOR</div>
              <h1>Equipment health</h1>
              <p className="page-description">A live view of process equipment condition across your fab.</p>
            </div>
            <div className="updated-note">
              <span className="live-dot" />
              <span>Last sync <strong>{formatTime(now)}</strong></span>
            </div>
          </section>

          <section className="summary-grid" aria-label="Fab health summary">
            <article className="summary-card">
              <div className="summary-top"><span>Equipment monitored</span><span className="summary-icon icon-blue">▦</span></div>
              <div className="summary-value">{String(equipment.length).padStart(2, '0')}<span className="summary-unit"> tools</span></div>
              <div className="summary-foot"><span className="summary-foot-dot dot-blue" /> Across 3 process areas</div>
            </article>
            <article className="summary-card">
              <div className="summary-top"><span>Nominal condition</span><span className="summary-icon icon-green">✓</span></div>
              <div className="summary-value">{String(healthyCount).padStart(2, '0')}<span className="summary-unit"> tools</span></div>
              <div className="summary-foot"><span className="summary-foot-dot dot-green" /> Operating within thresholds</div>
            </article>
            <article className="summary-card">
              <div className="summary-top"><span>Needs attention</span><span className="summary-icon icon-amber">!</span></div>
              <div className="summary-value">{String(attentionCount).padStart(2, '0')}<span className="summary-unit"> tools</span></div>
              <div className="summary-foot"><span className="summary-foot-dot dot-amber" /> Review active warnings</div>
            </article>
            <article className={`summary-card${staleCount ? ' summary-card-warning' : ''}`}>
              <div className="summary-top"><span>Stale data</span><span className="summary-icon icon-red">⌁</span></div>
              <div className="summary-value">{String(staleCount).padStart(2, '0')}<span className="summary-unit"> tools</span></div>
              <div className="summary-foot"><span className={`summary-foot-dot ${staleCount ? 'dot-red' : 'dot-green'}`} /> {staleCount ? 'Telemetry connection check' : 'All feeds connected'}</div>
            </article>
          </section>

          <section className="section-block" id="equipment">
            <div className="section-heading">
              <div>
                <div className="section-title-row"><h2>Equipment status</h2><span className="section-count">{equipment.length}</span></div>
                <p>Click a tool to inspect its sensor trends.</p>
              </div>
              <button type="button" className="text-button" onClick={() => setSelectedEquipmentId(equipment[0].definition.id)}>
                View all equipment <span aria-hidden="true">↗</span>
              </button>
            </div>
            <div className="equipment-grid">
              {equipment.map((reading) => (
                <EquipmentCard
                  key={reading.definition.id}
                  reading={reading}
                  selected={reading.definition.id === selectedEquipmentId}
                  onSelect={() => setSelectedEquipmentId(reading.definition.id)}
                  now={now}
                />
              ))}
            </div>
          </section>

          <div className="dashboard-lower">
            <section className="panel trend-panel" id="trends">
              <div className="panel-heading">
                <div>
                  <div className="panel-title-row"><h2>Sensor trends</h2><span className="live-label"><span /> LIVE</span></div>
                  <p>{selectedEquipment.definition.name}<span className="panel-subtle"> · {selectedEquipment.definition.id}</span></p>
                </div>
                <div className="range-selector" aria-label="Chart time range">
                  {TIME_RANGES.map((range) => (
                    <button
                      key={range.value}
                      type="button"
                      className={timeRange === range.value ? 'range-active' : ''}
                      aria-pressed={timeRange === range.value}
                      onClick={() => setTimeRange(range.value)}
                    >
                      {range.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="metric-tabs" role="tablist" aria-label="Sensor metric">
                {METRICS.map((metric) => (
                  <button
                    key={metric.key}
                    type="button"
                    role="tab"
                    aria-selected={selectedMetric === metric.key}
                    className={`metric-tab${selectedMetric === metric.key ? ' metric-tab-active' : ''}`}
                    onClick={() => setSelectedMetric(metric.key)}
                  >
                    <span className="metric-tab-dot" style={{ backgroundColor: metric.color }} />
                    {metric.label}
                  </button>
                ))}
              </div>

              <div className="chart-summary">
                <div>
                  <strong>{selectedEquipment.values[selectedMetric].toFixed(METRICS.find((metric) => metric.key === selectedMetric)!.decimals)}</strong>
                  <span>{METRICS.find((metric) => metric.key === selectedMetric)!.unit}</span>
                </div>
                <span className="chart-summary-label">Current reading</span>
              </div>
              <TrendChart
                history={selectedEquipment.history}
                metricKey={selectedMetric}
                timeRange={timeRange}
                now={now}
              />
              {isReadingStale(selectedEquipment.lastSeen, now) && (
                <div className="chart-stale-banner">
                  <span className="stale-indicator" />
                  Chart is showing the last available sample. This equipment has stopped reporting.
                </div>
              )}
            </section>

            <section className="panel alerts-panel" id="alerts">
              <div className="panel-heading alerts-heading">
                <div>
                  <div className="panel-title-row"><h2>Advisory alerts</h2><span className="alert-count">{visibleAlerts.length}</span></div>
                  <p>Review conditions requiring operator attention.</p>
                </div>
                <button
                  className="more-button"
                  type="button"
                  aria-label="Clear acknowledged alerts"
                  onClick={() => setAcknowledgedAlerts(alerts.map((alert) => alert.id))}
                >
                  •••
                </button>
              </div>
              <div className="alert-list">
                {visibleAlerts.length === 0 ? (
                  <div className="empty-alerts">
                    <span className="empty-alert-icon">✓</span>
                    <strong>All clear</strong>
                    <span>No active advisory alerts.</span>
                  </div>
                ) : visibleAlerts.map((alert) => (
                  <article className={`alert-item alert-${alert.severity}`} key={alert.id}>
                    <span className="alert-symbol" aria-hidden="true">{alert.severity === 'critical' ? '!' : '↗'}</span>
                    <div className="alert-content">
                      <div className="alert-title-row">
                        <strong>{alert.title}</strong>
                        <span className={`alert-severity alert-severity-${alert.severity}`}>{alert.severity}</span>
                      </div>
                      <span className="alert-tool">{alert.equipmentName} <span>· {alert.equipmentId}</span></span>
                      <span className="alert-detail">{alert.detail}</span>
                      <span className="alert-time">{formatRelativeTime(alert.timestamp, now)}</span>
                    </div>
                    <button
                      className="acknowledge-button"
                      type="button"
                      onClick={() => acknowledgeAlert(alert)}
                      aria-label={`Acknowledge ${alert.title} for ${alert.equipmentId}`}
                    >
                      ✓
                    </button>
                  </article>
                ))}
              </div>
              <p className="advisory-footnote">Advisory only · Verify conditions with approved fab procedures.</p>
            </section>
          </div>

          <footer className="page-footer">
            <span><span className="footer-status-dot" /> Monitor online</span>
            <span>FabPulse demo · Sensor data is simulated and for illustration only</span>
          </footer>
        </div>
      </main>
    </div>
  )
}

export default App
