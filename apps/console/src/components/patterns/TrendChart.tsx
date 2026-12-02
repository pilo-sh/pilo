import { useId } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TREND_CHART_HEIGHT, TREND_CHART_TICKS } from './patterns.constants';
import type { TrendKind, TrendPoint } from './patterns.types';

// A KPI's trend over its period, in the accent: a line for a stock, bars for a flow. The value
// axis on the right carries a few ticks, the time axis its first and last dates, and hovering
// a point names its date and value. No drawing animation: a refetch would replay it, and a
// figure should read at once.
export function TrendChart({
  points,
  kind,
  formatValue,
  formatTick,
  formatDay,
  label,
}: {
  points: readonly TrendPoint[];
  kind: TrendKind;
  formatValue: (value: number) => string;
  // Shorter labels for the axis (compact money, no decimals).
  formatTick: (value: number) => string;
  formatDay: (at: string) => string;
  label: string;
}) {
  const gradient = useId();
  const first = points[0]?.at;
  const last = points.at(-1)?.at;
  const ticks = [first, last].filter((at): at is string => at !== undefined);
  const data = points.map((point) => ({ ...point }));
  const axisStyle = { fontSize: 12, fill: 'var(--foreground-secondary)' };

  const common = {
    data,
    margin: { top: 6, right: 0, bottom: 0, left: 0 },
  };
  const grid = <CartesianGrid vertical={false} stroke="var(--border-soft)" strokeDasharray="3 3" />;
  const xAxis = (
    <XAxis
      dataKey="at"
      ticks={ticks}
      tickFormatter={formatDay}
      tick={axisStyle}
      tickLine={false}
      axisLine={{ stroke: 'var(--border)' }}
      interval="preserveStartEnd"
      minTickGap={0}
    />
  );
  const yAxis = (
    <YAxis
      orientation="right"
      tickCount={TREND_CHART_TICKS}
      tickFormatter={formatTick}
      tick={axisStyle}
      tickLine={false}
      axisLine={false}
      width={52}
      allowDecimals={false}
    />
  );
  const tooltip = (
    <Tooltip
      cursor={kind === 'bar' ? { fill: 'var(--muted)' } : { stroke: 'var(--border-strong)' }}
      content={({ active, payload }) => {
        const point = payload?.[0]?.payload as TrendPoint | undefined;
        if (!active || !point) return null;
        return (
          <div className="rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
            <p className="text-muted-foreground">{formatDay(point.at)}</p>
            <p className="font-medium text-foreground tabular-nums">{formatValue(point.value)}</p>
          </div>
        );
      }}
    />
  );

  return (
    <div role="img" aria-label={label} style={{ height: TREND_CHART_HEIGHT }}>
      <ResponsiveContainer width="100%" height="100%">
        {kind === 'bar' ? (
          <BarChart {...common} barCategoryGap="20%">
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Bar
              dataKey="value"
              fill="var(--chart-1)"
              radius={[3, 3, 0, 0]}
              maxBarSize={18}
              isAnimationActive={false}
            />
          </BarChart>
        ) : (
          <AreaChart {...common}>
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.16} />
                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            <Area
              type="monotone"
              dataKey="value"
              stroke="var(--chart-1)"
              strokeWidth={1.75}
              fill={`url(#${gradient})`}
              dot={false}
              isAnimationActive={false}
              activeDot={{ r: 3.5, strokeWidth: 0, fill: 'var(--chart-1)' }}
            />
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
