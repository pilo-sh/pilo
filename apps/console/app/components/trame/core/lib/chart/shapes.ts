export interface ChartSeries {
  id: string
  label: string
  points: { x: string; y: number | null }[]
}

export interface ChartOptions {
  yFormat?: 'number' | 'money' | 'percent'
  currency?: string
  showTable?: 'visible' | 'screen-reader'
  empty?: string
}

export interface ChartHeadline {
  label: string
  value: string
  delta?: string
  deltaLabel?: string
  tone?: 'neutral' | 'success' | 'warning' | 'danger'
}
