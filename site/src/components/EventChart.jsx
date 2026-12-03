import {
  BarController,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js'
import { Chart } from 'react-chartjs-2'
import { fmtHourLabel, fmtPrice, fmtUsd } from '../utils/format'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  LineController,
  BarController,
  Filler,
  Tooltip,
  Legend
)

export default function EventChart({ event }) {
  const candles = event?.candles || []
  if (!candles.length) {
    return <p className="muted">No hourly context candles recorded for this event.</p>
  }

  const troughHour = event.t_trough.slice(0, 13)
  const labels = candles.map((c) => fmtHourLabel(c.t_open))

  const pointRadii = candles.map((c) => (c.t_open.slice(0, 13) === troughHour ? 6 : 2.5))
  const pointColors = candles.map((c) =>
    c.t_open.slice(0, 13) === troughHour ? '#f43f5e' : '#38bdf8'
  )

  const data = {
    labels,
    datasets: [
      {
        type: 'line',
        label: 'Hourly Close',
        data: candles.map((c) => c.close),
        borderColor: '#38bdf8',
        backgroundColor: 'rgba(56, 189, 248, 0.08)',
        borderWidth: 2,
        tension: 0.2,
        pointRadius: pointRadii,
        pointBackgroundColor: pointColors,
        yAxisID: 'y',
      },
      {
        type: 'line',
        label: 'Intrabar Low (Trough)',
        data: candles.map((c) => c.low),
        borderColor: '#fb7185',
        borderDash: [4, 4],
        borderWidth: 1.5,
        tension: 0.15,
        pointRadius: pointRadii,
        pointBackgroundColor: candles.map((c) =>
          c.t_open.slice(0, 13) === troughHour ? '#f43f5e' : '#fb7185'
        ),
        yAxisID: 'y',
      },
      {
        type: 'bar',
        label: 'Rolling 24h Volume ($B)',
        data: candles.map((c) => Number((c.volume_24h / 1e9).toFixed(2))),
        backgroundColor: candles.map((c) =>
          c.t_open.slice(0, 13) === troughHour
            ? 'rgba(244, 63, 94, 0.35)'
            : 'rgba(148, 163, 184, 0.18)'
        ),
        borderRadius: 3,
        yAxisID: 'y1',
      },
    ],
  }

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        labels: { color: '#cbd5e1', boxWidth: 12, font: { family: 'Inter, sans-serif', size: 12 } },
      },
      tooltip: {
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        borderWidth: 1,
        titleColor: '#f8fafc',
        bodyColor: '#cbd5e1',
        callbacks: {
          label(ctx) {
            if (ctx.dataset.yAxisID === 'y1') {
              return ` ${ctx.dataset.label}: $${ctx.parsed.y.toFixed(2)}B`
            }
            return ` ${ctx.dataset.label}: ${fmtPrice(ctx.parsed.y)}`
          },
          afterBody(items) {
            const idx = items?.[0]?.dataIndex
            if (idx === undefined) return ''
            const c = candles[idx]
            return `\nOpen: ${fmtPrice(c.open)} | High: ${fmtPrice(c.high)}\n24h Vol: ${fmtUsd(c.volume_24h)}`
          },
        },
      },
    },
    scales: {
      x: {
        grid: { color: 'rgba(148, 163, 184, 0.08)' },
        ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono, monospace', size: 11 } },
      },
      y: {
        position: 'left',
        grid: { color: 'rgba(148, 163, 184, 0.08)' },
        ticks: {
          color: '#cbd5e1',
          font: { family: 'JetBrains Mono, monospace', size: 11 },
          callback: (v) => fmtPrice(Number(v)),
        },
      },
      y1: {
        position: 'right',
        grid: { drawOnChartArea: false },
        ticks: {
          color: '#94a3b8',
          font: { family: 'JetBrains Mono, monospace', size: 11 },
          callback: (v) => `$${v}B`,
        },
      },
    },
  }

  return (
    <div className="chart-box">
      <Chart type="bar" data={data} options={options} />
    </div>
  )
}
