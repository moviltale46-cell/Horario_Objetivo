import React, { useMemo, useState } from 'react';
import type { AdvisorGoalRow, ProjectSummary } from '../lib/calculations.ts';

interface GoalsProgressChartProps {
  projectSummaries: ProjectSummary[];
  advisorRows: AdvisorGoalRow[];
  overallProgressPct: number;
  totalTargetExact: number;
  totalActualSales: number;
}

interface ChartDatum {
  id: string;
  label: string;
  target: number;
  actual: number;
  pct: number;
  visits: number;
}

export const GoalsProgressChart: React.FC<GoalsProgressChartProps> = ({
  projectSummaries,
  advisorRows,
  overallProgressPct,
  totalTargetExact,
  totalActualSales,
}) => {
  const [dimension, setDimension] = useState<'project' | 'advisor'>('project');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const items: ChartDatum[] = useMemo(() => {
    if (dimension === 'project') {
      return projectSummaries.map((ps) => ({
        id: ps.project.id,
        label: ps.project.name,
        target: ps.targetSales,
        actual: ps.actualSales,
        pct: ps.progressPct,
        visits: ps.totalVisits,
      }));
    }
    return advisorRows.map((row) => ({
      id: row.advisor.id,
      label: row.advisor.shortName,
      target: row.exactTotalGoal,
      actual: row.totalActualSales,
      pct: row.progressPct,
      visits: row.totalVisits,
    }));
  }, [dimension, projectSummaries, advisorRows]);

  const maxValue = useMemo(() => {
    let max = 1;
    for (const item of items) {
      if (item.target > max) max = item.target;
      if (item.actual > max) max = item.actual;
    }
    return Math.ceil(max * 1.15);
  }, [items]);

  const activeDatum = useMemo(
    () => items.find((i) => i.id === hoveredId) ?? null,
    [items, hoveredId],
  );

  // SVG layout metrics
  const svgWidth = Math.max(540, items.length * 96 + 80);
  const svgHeight = 250;
  const margin = { top: 24, right: 20, bottom: 44, left: 44 };
  const plotWidth = svgWidth - margin.left - margin.right;
  const plotHeight = svgHeight - margin.top - margin.bottom;

  const yTicks = useMemo(() => {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const value = (maxValue / steps) * i;
      const y = margin.top + plotHeight - (value / maxValue) * plotHeight;
      return { value, y };
    });
  }, [maxValue, margin.top, plotHeight]);

  const barColor = (pct: number) => {
    if (pct >= 100) return '#16a34a';
    if (pct >= 60) return '#1d4ed8';
    if (pct > 0) return '#d97706';
    return '#94a3b8';
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Gráfica de Avances de Ventas
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Meta total: {totalTargetExact.toFixed(2)} · Avance acumulado: {totalActualSales.toFixed(2)} ({overallProgressPct.toFixed(1)}%)
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
              Meta
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
              Avance
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setDimension('project')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                dimension === 'project'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Por Proyecto
            </button>
            <button
              type="button"
              onClick={() => setDimension('advisor')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                dimension === 'advisor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Por Asesor
            </button>
          </div>
        </div>
      </div>

      <div className="p-5">
        {items.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No hay datos para graficar con los filtros actuales.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full h-auto min-w-[500px] max-h-[270px]"
                role="img"
                aria-label="Gráfica comparativa de meta y avance de ventas"
              >
                {/* Horizontal gridlines */}
                {yTicks.map((tick, idx) => (
                  <g key={idx}>
                    <line
                      x1={margin.left}
                      y1={tick.y}
                      x2={svgWidth - margin.right}
                      y2={tick.y}
                      stroke={idx === 0 ? '#cbd5e1' : '#f1f5f9'}
                      strokeWidth={1}
                    />
                    <text
                      x={margin.left - 8}
                      y={tick.y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono tabular-nums"
                    >
                      {Math.round(tick.value)}
                    </text>
                  </g>
                ))}

                {/* Grouped Bars: Target vs Actual */}
                {items.map((item, idx) => {
                  const slotWidth = plotWidth / items.length;
                  const centerX = margin.left + slotWidth * idx + slotWidth / 2;
                  const barWidth = Math.min(26, Math.max(14, slotWidth * 0.28));
                  const gap = 4;

                  const targetHeight = Math.max(2, (item.target / maxValue) * plotHeight);
                  const actualHeight = item.actual > 0 ? Math.max(3, (item.actual / maxValue) * plotHeight) : 0;

                  const targetY = margin.top + plotHeight - targetHeight;
                  const actualY = margin.top + plotHeight - actualHeight;
                  const isHovered = hoveredId === item.id;

                  return (
                    <g
                      key={item.id}
                      onMouseEnter={() => setHoveredId(item.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      className="cursor-pointer"
                    >
                      {isHovered && (
                        <rect
                          x={margin.left + slotWidth * idx + 4}
                          y={margin.top}
                          width={slotWidth - 8}
                          height={plotHeight}
                          rx={4}
                          fill="#f8fafc"
                        />
                      )}

                      {/* Target Bar */}
                      <rect
                        x={centerX - barWidth - gap / 2}
                        y={targetY}
                        width={barWidth}
                        height={targetHeight}
                        rx={3}
                        fill="#cbd5e1"
                      />

                      {/* Actual Sales Bar */}
                      <rect
                        x={centerX + gap / 2}
                        y={actualY}
                        width={barWidth}
                        height={actualHeight}
                        rx={3}
                        fill={barColor(item.pct)}
                      />

                      {/* Percentage badge above bars */}
                      <text
                        x={centerX}
                        y={Math.min(targetY, actualY) - 6}
                        textAnchor="middle"
                        className="fill-slate-700 text-[10px] font-mono font-semibold tabular-nums"
                      >
                        {item.pct.toFixed(0)}%
                      </text>

                      {/* X-axis label */}
                      <text
                        x={centerX}
                        y={svgHeight - 16}
                        textAnchor="middle"
                        className="fill-slate-700 text-[11px] font-medium"
                      >
                        {item.label.length > 13 ? `${item.label.slice(0, 12)}…` : item.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Detail bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs text-slate-600">
              {activeDatum ? (
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="font-semibold text-slate-900">{activeDatum.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>Meta: <strong className="font-mono text-slate-900">{activeDatum.target.toFixed(2)}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Avance: <strong className="font-mono text-blue-700">{activeDatum.actual.toFixed(2)}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Cumplimiento: <strong className="font-mono text-slate-900">{activeDatum.pct.toFixed(1)}%</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Visitas: <strong className="font-mono">{activeDatum.visits}</strong></span>
                </div>
              ) : (
                <span>Pasa el cursor sobre una barra para ver el detalle de meta, ventas y porcentaje de avance.</span>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
