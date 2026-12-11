# Charts

Money over time and by category, on the dashboard, budgets and reports.

## Composition
- shadcn `Chart` (`ChartContainer`, `ChartTooltip`, `ChartLegend`) on Recharts, colors only from `--chart-1` to `--chart-5`.
- Each chart sits in a `Card` with a title, a one-line description (period and context), and the chart.
- KPI tiles: `Card` with label, amount (`text-2xl font-heading tabular-nums`) and the change against the last period as text plus an arrow icon.

## Which chart
| Question | Chart |
|---|---|
| How did a balance or spending change over time? | Area or line |
| Where did money go? | Horizontal bar by category (sorted), not a pie for more than 4 slices |
| Income versus outcome per month | Grouped bar |
| Budget used | `Progress` per budget with the amount left as text |

## Rules
- Amounts formatted at the edge with `Intl.NumberFormat`, axis labels abbreviated (`R$ 1.2k`), tooltip with the full value.
- Every chart has a text alternative: the key numbers in the description or an accessible table.
- Empty: the empty-state pattern in the card; loading: a `Skeleton` with the chart's height.
