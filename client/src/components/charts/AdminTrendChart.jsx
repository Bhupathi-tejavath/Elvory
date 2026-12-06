import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

function AdminChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-line rounded-xl px-3 py-2 shadow-lift text-xs">
      <p className="font-semibold text-ink mb-1">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="flex items-center justify-between gap-4 text-muted">
          <span className="capitalize">{entry.dataKey}</span>
          <strong className="text-ink tabular-nums">{entry.value}</strong>
        </p>
      ))}
    </div>
  );
}

export default function AdminTrendChart({
  data,
  gridColor,
  axisColor,
  createdColor,
  completedColor,
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis dataKey="_id" tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
        <Tooltip content={<AdminChartTooltip />} />
        <Area
          type="monotone"
          dataKey="created"
          stroke={createdColor}
          strokeWidth={2}
          fill={createdColor}
          fillOpacity={0.2}
        />
        <Area
          type="monotone"
          dataKey="completed"
          stroke={completedColor}
          strokeWidth={2}
          fill={completedColor}
          fillOpacity={0.22}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
