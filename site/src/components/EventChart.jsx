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

  const pointRadii = candles.map((c) => (c.t_open.slice(0, 13) === troughHour ? 6.5 : 2.5))
  const pointColors = candles.map((c) =>
    c.t_open.slice(0, 13) === troughHour ? '#c81e32' : '#111317'
  )

  const data = {
    labels,
    datasets: [
      {
        type: 'line',
        label: 'Hourly Close',
        data: candles.map((c) => c.close),
        borderColor: '#111317',
        backgroundColor: 'rgba(17, 19, 23, 0.05)',
        borderWidth: 2.2,
        tension: 0.2,
        pointRadius: pointRadii,
        pointBackgroundColor: pointColors,
        yAxisID: 'y',
      },
      {
        type: 'line',
        label: 'Intrabar Low (t_low Trough)',
        data: candles.map((c) => c.low),
        borderColor: '#c81e32',
        borderDash: [5, 4],
        borderWidth: 1.8,
        tension: 0.15,
        pointRadius: pointRadii,
        pointBackgroundColor: '#c81e32',
        yAxisID: 'y',
      },
      {
        type: 'bar',
        label: 'Rolling 24h Volume ($B)',
        data: candles.map((c) => Number((c.volume_24h / 1e9).toFixed(2))),
        backgroundColor: candles.map((c) =>
          c.t_open.slice(0, 13) === troughHour
            ? 'rgba(200, 30, 50, 0.28)'
            : 'rgba(17, 19, 23, 0.11)'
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
        labels: { color: '#2b303b', boxWidth: 12, font: { family: 'Plus Jakarta Sans, sans-serif', size: 12, weight: '600' } },
      },
      tooltip: {
        backgroundColor: '#111317',
        borderColor: '#111317',
        borderWidth: 1,
        titleColor: '#fcfaf6',
        bodyColor: '#e2e8f0',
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
            return `\nOpen: ${fmtPrice(c.open)} | High: ${fmtPrice(c.high)}\nt_high: ${c.t_high?.slice(11,16) || 'n/a'}Z | t_low: ${c.t_low?.slice(11,16) || 'n/a'}Z\nRolling 24h Vol: ${fmtUsd(c.volume_24h)}`
          },
        },
      },
    },
    scales: {
      x: {
        grid: { color: 'rgba(17, 19, 23, 0.07)' },
        ticks: { color: '#5d6472', font: { family: 'JetBrains Mono, monospace', size: 11 } },
      },
      y: {
        position: 'left',
        grid: { color: 'rgba(17, 19, 23, 0.07)' },
        ticks: {
          color: '#111317',
          font: { family: 'JetBrains Mono, monospace', size: 11 },
          callback: (v) => fmtPrice(Number(v)),
        },
      },
      y1: {
        position: 'right',
        grid: { drawOnChartArea: false },
        ticks: {
          color: '#5d6472',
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
