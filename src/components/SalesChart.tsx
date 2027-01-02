import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency, fromPaise } from '../utils/billing';

export interface ChartPoint {
  label: string;
  primary_paise: number;
  secondary_paise?: number;
}

interface SalesChartProps {
  data: ChartPoint[];
  currencySymbol: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  emptyMessage?: string;
}

export function SalesChart({
  data,
  currencySymbol,
  primaryLabel = 'Sales',
  secondaryLabel = 'Expenses',
  emptyMessage = 'No sales data for this period yet.',
}: SalesChartProps) {
  if (data.length === 0) {
    return (
      <div className="h-60 flex items-center justify-center text-sm text-[#78716C]">
        {emptyMessage}
      </div>
    );
  }

  const hasSecondary = data.some((d) => (d.secondary_paise ?? 0) > 0);
  const chartData = data.map((d) => ({
    name: d.label,
    primary: fromPaise(d.primary_paise),
    secondary: fromPaise(d.secondary_paise ?? 0),
    primaryPaise: d.primary_paise,
    secondaryPaise: d.secondary_paise ?? 0,
  }));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs text-[#78716C]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#C58D87]" aria-hidden="true" />
          {primaryLabel}
        </span>
        {hasSecondary && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#B58B62]" aria-hidden="true" />
            {secondaryLabel}
          </span>
        )}
      </div>

      <div className="w-full h-60">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EAE5E2" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: '#78716C', fontSize: 12 }}
              axisLine={{ stroke: '#EAE5E2' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: '#78716C', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(val: number) =>
                val >= 1000 ? `${currencySymbol}${Math.round(val / 1000)}k` : `${currencySymbol}${val}`
              }
            />
            <Tooltip
              cursor={{ fill: '#F9F7F6' }}
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #EAE5E2',
                borderRadius: '8px',
                fontSize: '12px',
                color: '#292524',
                boxShadow: '0 2px 8px rgba(41,37,36,0.06)',
              }}
              formatter={(value, name) => [
                formatCurrency(Math.round(Number(value) * 100), currencySymbol),
                name === 'primary' ? primaryLabel : secondaryLabel,
              ]}
            />
            <Bar dataKey="primary" fill="#C58D87" radius={[4, 4, 0, 0]} maxBarSize={36} />
            {hasSecondary && (
              <Bar dataKey="secondary" fill="#B58B62" radius={[4, 4, 0, 0]} maxBarSize={36} />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
