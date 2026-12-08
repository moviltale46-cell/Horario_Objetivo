import React, { useMemo, useState } from 'react';
import { Edit3, Save, X, CheckCircle2 } from 'lucide-react';
import { GoalsProgressChart } from './GoalsProgressChart.tsx';
import type { TeamMonthAnalytics } from '../lib/calculations.ts';
import type { GoalsData, ProjectRecord, PublicUser, TeamRecord } from '../types.ts';

interface GoalsDashboardViewProps {
  analytics: TeamMonthAnalytics;
  team: TeamRecord | undefined;
  projects: ProjectRecord[];
  goals: GoalsData;
  selectedAdvisorFilter: string;
  selectedProjectFilter: string;
  canEditGoals: boolean;
  canEditActualSales: boolean;
  simpleView?: boolean;
  onSaveGoals: (payload: {
    month: string;
    teamId: string;
    projectGoals?: Array<{ projectId: string; targetSales: number; actualSales?: number }>;
    advisorActuals?: Array<{ advisorId: string; projectId: string; actualSales: number }>;
  }) => Promise<void>;
}

export const GoalsDashboardView: React.FC<GoalsDashboardViewProps> = ({
  analytics,
  team,
  projects,
  goals,
  selectedAdvisorFilter,
  selectedProjectFilter,
  canEditGoals,
  canEditActualSales,
  simpleView = false,
  onSaveGoals,
}) => {
  const [editingTargets, setEditingTargets] = useState(false);
  const [targetDraft, setTargetDraft] = useState<Record<string, string>>({});
  const [editingAdvisor, setEditingAdvisor] = useState<PublicUser | null>(null);
  const [advisorActualDraft, setAdvisorActualDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleProjects = useMemo(() => {
    if (selectedProjectFilter === 'all') return projects;
    return projects.filter((p) => p.id === selectedProjectFilter);
  }, [projects, selectedProjectFilter]);

  const visibleProjectSummaries = useMemo(
    () =>
      analytics.projectSummaries.filter(
        (ps) => selectedProjectFilter === 'all' || ps.project.id === selectedProjectFilter,
      ),
    [analytics.projectSummaries, selectedProjectFilter],
  );

  const visibleAdvisorRows = useMemo(() => {
    if (selectedAdvisorFilter === 'all') return analytics.advisorRows;
    return analytics.advisorRows.filter((r) => r.advisor.id === selectedAdvisorFilter);
  }, [analytics.advisorRows, selectedAdvisorFilter]);

  const openTargetEditor = () => {
    const draft: Record<string, string> = {};
    for (const ps of analytics.projectSummaries) {
      draft[ps.project.id] = String(ps.targetSales);
    }
    setTargetDraft(draft);
    setErrorMsg(null);
    setEditingTargets(true);
  };

  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const projectGoals = projects.map((p) => ({
        projectId: p.id,
        targetSales: Math.max(0, Number(targetDraft[p.id] ?? 0) || 0),
      }));
      await onSaveGoals({
        month: analytics.month,
        teamId: team.id,
        projectGoals,
      });
      setEditingTargets(false);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const openAdvisorActualEditor = (advisor: PublicUser) => {
    const row = analytics.advisorRows.find((r) => r.advisor.id === advisor.id);
    const draft: Record<string, string> = {};
    for (const p of projects) {
      draft[p.id] = String(row?.actualByProject[p.id] ?? 0);
    }
    setAdvisorActualDraft(draft);
    setErrorMsg(null);
    setEditingAdvisor(advisor);
  };

  const handleSaveAdvisorActuals = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !editingAdvisor) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const existingEntry = goals.entries.find(
        (entry) => entry.month === analytics.month && entry.teamId === team.id,
      );
      const otherActuals = (existingEntry?.advisorActuals ?? []).filter(
        (aa) => aa.advisorId !== editingAdvisor.id,
      );
      const updatedForAdvisor = projects.map((p) => ({
        advisorId: editingAdvisor.id,
        projectId: p.id,
        actualSales: Math.max(0, Number(advisorActualDraft[p.id] ?? 0) || 0),
      }));
      await onSaveGoals({
        month: analytics.month,
        teamId: team.id,
        advisorActuals: [...otherActuals, ...updatedForAdvisor],
      });
      setEditingAdvisor(null);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const progressBarTone = (pct: number) => {
    if (pct >= 100) return 'bg-emerald-600';
    if (pct >= 60) return 'bg-blue-700';
    if (pct > 0) return 'bg-amber-600';
    return 'bg-slate-300';
  };

  if (simpleView) {
    return (
      <div className="space-y-6">
        {/* Progress Chart */}
        <GoalsProgressChart
          projectSummaries={visibleProjectSummaries}
          advisorRows={visibleAdvisorRows}
          overallProgressPct={analytics.overallProgressPct}
          totalTargetExact={analytics.totalTargetExact}
          totalActualSales={analytics.totalActualSales}
        />

        {/* Tabla Sencilla 1: Objetivos por Proyecto */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              1. Objetivos por Proyecto
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Meta mensual asignada y avance actual de cada proyecto
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[600px]">
              <thead>
                <tr className="bg-slate-900 text-white text-xs font-semibold">
                  <th className="px-4 py-3 text-left">Proyecto</th>
                  <th className="px-4 py-3 text-right">Días Visita</th>
                  <th className="px-4 py-3 text-right">Objetivo</th>
                  <th className="px-4 py-3 text-right">Avance Actual</th>
                  <th className="px-4 py-3 text-right w-48">% Avance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {visibleProjectSummaries.map((ps) => (
                  <tr key={ps.project.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{ps.project.name}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {ps.totalVisits}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {ps.targetSales.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {ps.actualSales.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-2.5">
                        <div className="w-24 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full ${progressBarTone(ps.progressPct)}`}
                            style={{ width: `${Math.min(100, ps.progressPct)}%` }}
                          />
                        </div>
                        <span className="w-14 text-right font-mono tabular-nums text-xs font-semibold text-slate-900">
                          {ps.progressPct.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-bold text-slate-900">
                  <td className="px-4 py-3">Total Equipo</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {analytics.grandTotalVisits}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {analytics.totalTargetExact.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {analytics.totalActualSales.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {analytics.overallProgressPct.toFixed(1)}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Tabla Sencilla 2: Objetivos y Avance por Asesor */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              2. Objetivos y Avance por Asesor
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Objetivo proporcional por cada proyecto visitado, meta mensual asignada y porcentaje de avance alcanzado
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[960px]">
              <thead>
                <tr className="bg-slate-900 text-white text-xs font-semibold">
                  <th className="px-4 py-3 text-left">Asesor</th>
                  {visibleProjects.map((p) => (
                    <th key={p.id} className="px-3 py-3 text-right whitespace-nowrap">
                      Obj. {p.name}
                    </th>
                  ))}
                  <th className="px-3 py-3 text-right bg-slate-800 whitespace-nowrap">
                    Objetivo Total Mes (Exacto)
                  </th>
                  <th className="px-3 py-3 text-right bg-slate-800 whitespace-nowrap">
                    Objetivo Meta (Redondeado)
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    % Participación Equipo
                  </th>
                  <th className="px-3 py-3 text-right bg-blue-900 whitespace-nowrap">
                    Objetivo Actual
                  </th>
                  <th className="px-4 py-3 text-right bg-blue-900 whitespace-nowrap">
                    % Participación Alcanzado
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {visibleAdvisorRows.map((row) => (
                  <tr key={row.advisor.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                      {row.advisor.shortName}
                    </td>
                    {visibleProjects.map((p) => {
                      const val = row.goalByProject[p.id] ?? 0;
                      return (
                        <td
                          key={p.id}
                          className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                            val > 0 ? 'text-slate-900 font-medium' : 'text-slate-400'
                          }`}
                        >
                          {val.toFixed(2)}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 bg-amber-50/70">
                      {row.exactTotalGoal.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                      {row.roundedGoal}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {row.teamSharePct.toFixed(1)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 bg-amber-50/70">
                      {row.totalActualSales.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      <span
                        className={
                          row.progressPct >= 100
                            ? 'text-emerald-700'
                            : row.progressPct > 0
                              ? 'text-blue-700'
                              : 'text-slate-600'
                        }
                      >
                        {row.progressPct.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-bold text-slate-900">
                  <td className="px-4 py-3 uppercase tracking-wide whitespace-nowrap">
                    Total Objetivo Equipo
                  </td>
                  {visibleProjects.map((p) => {
                    const ps = analytics.projectSummaries.find((item) => item.project.id === p.id);
                    return (
                      <td key={p.id} className="px-3 py-3 text-right font-mono tabular-nums">
                        {(ps?.targetSales ?? 0).toFixed(2)}
                      </td>
                    );
                  })}
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {analytics.totalTargetExact.toFixed(2)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {analytics.totalTargetRounded}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">100.0%</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {analytics.totalActualSales.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {analytics.overallProgressPct.toFixed(1)}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Objetivo Total Mes (Exacto)</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {analytics.totalTargetExact.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Suma de metas por proyecto
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Objetivo Meta (Redondeado)</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {analytics.totalTargetRounded}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Suma de metas redondeadas
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Avance Actual Equipo</div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {analytics.totalActualSales.toFixed(2)}
            </span>
            <span className="text-sm font-semibold text-blue-700 font-mono tabular-nums">
              {analytics.overallProgressPct.toFixed(1)}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full transition-all ${progressBarTone(analytics.overallProgressPct)}`}
              style={{ width: `${Math.min(100, analytics.overallProgressPct)}%` }}
            />
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Días / Visitas</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {analytics.grandTotalVisits}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Turnos asignados en {analytics.month}
          </div>
        </div>
      </div>

      {/* Gráfica de Avances */}
      <GoalsProgressChart
        projectSummaries={visibleProjectSummaries}
        advisorRows={visibleAdvisorRows}
        overallProgressPct={analytics.overallProgressPct}
        totalTargetExact={analytics.totalTargetExact}
        totalActualSales={analytics.totalActualSales}
      />

      {/* Avance por Proyecto */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Objetivo de Ventas y Avance por Proyecto
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Metas mensuales configuradas para {team?.name ?? 'el equipo'} y avance consolidado según ventas registradas
            </p>
          </div>
          {canEditGoals && (
            <button
              type="button"
              onClick={openTargetEditor}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Editar objetivos por proyecto</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3 text-left">Proyecto</th>
                <th className="px-4 py-3 text-right">Días Visita</th>
                <th className="px-4 py-3 text-right">Objetivo Mes</th>
                <th className="px-4 py-3 text-right">Ventas Actuales</th>
                <th className="px-5 py-3 text-right w-56">% Avance Proyecto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {analytics.projectSummaries
                .filter((ps) => selectedProjectFilter === 'all' || ps.project.id === selectedProjectFilter)
                .map((ps) => (
                  <tr key={ps.project.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-slate-900">
                      {ps.project.name}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {ps.totalVisits}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {ps.targetSales.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {ps.actualSales.toFixed(2)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-3">
                        <div className="w-28 h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full ${progressBarTone(ps.progressPct)}`}
                            style={{ width: `${Math.min(100, ps.progressPct)}%` }}
                          />
                        </div>
                        <span className="w-14 text-right font-mono tabular-nums text-xs font-semibold text-slate-900">
                          {ps.progressPct.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabla 1: Cantidad de visitas por asesor */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">
            1. Cantidad de Visitas (Días en Proyecto) por Asesor
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Incluye turnos individuales y turnos compartidos registrados en el horario del mes
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[720px]">
            <thead>
              <tr className="bg-slate-900 text-white text-xs font-semibold">
                <th className="px-4 py-3 text-left">Asesor</th>
                {visibleProjects.map((p) => (
                  <th key={p.id} className="px-4 py-3 text-right whitespace-nowrap">
                    {p.name}
                  </th>
                ))}
                <th className="px-4 py-3 text-right bg-slate-800 whitespace-nowrap">
                  Total Días Visita
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {visibleAdvisorRows.map((row) => (
                <tr key={row.advisor.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                    {row.advisor.shortName}
                  </td>
                  {visibleProjects.map((p) => (
                    <td
                      key={p.id}
                      className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700"
                    >
                      {row.visitsByProject[p.id] ?? 0}
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 bg-slate-50/70">
                    {row.totalVisits}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-bold text-slate-900">
                <td className="px-4 py-3 uppercase tracking-wide">Total Visitas Asesores</td>
                {visibleProjects.map((p) => {
                  const ps = analytics.projectSummaries.find((item) => item.project.id === p.id);
                  return (
                    <td key={p.id} className="px-4 py-3 text-right font-mono tabular-nums">
                      {ps?.totalVisits ?? 0}
                    </td>
                  );
                })}
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {analytics.grandTotalVisits}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Tabla 2: Objetivo proporcional asignado por asesor */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">
            2. Objetivo Asignado por Asesor según Proporción de Visitas al Proyecto
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Recalculado automáticamente: (Días del asesor en proyecto ÷ Total visitas del proyecto) × Objetivo del proyecto
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[980px]">
            <thead>
              <tr className="bg-slate-900 text-white text-xs font-semibold">
                <th className="px-4 py-3 text-left">Asesor</th>
                {visibleProjects.map((p) => (
                  <th key={p.id} className="px-3 py-3 text-right whitespace-nowrap">
                    Obj. {p.name}
                  </th>
                ))}
                <th className="px-3 py-3 text-right bg-slate-800 whitespace-nowrap">
                  Objetivo Total (Exacto)
                </th>
                <th className="px-3 py-3 text-right bg-slate-800 whitespace-nowrap">
                  Meta (Redondeado)
                </th>
                <th className="px-3 py-3 text-right whitespace-nowrap">
                  % Part. Equipo
                </th>
                <th className="px-3 py-3 text-right bg-blue-900 whitespace-nowrap">
                  Objetivo Actual
                </th>
                <th className="px-4 py-3 text-right bg-blue-900 whitespace-nowrap">
                  % Alcanzado
                </th>
                {canEditActualSales && <th className="px-3 py-3 text-right">Ventas</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {visibleAdvisorRows.map((row) => (
                <tr key={row.advisor.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                    {row.advisor.shortName}
                  </td>
                  {visibleProjects.map((p) => (
                    <td
                      key={p.id}
                      className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700"
                    >
                      {(row.goalByProject[p.id] ?? 0).toFixed(2)}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 bg-amber-50/60">
                    {row.exactTotalGoal.toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                    {row.roundedGoal}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {row.teamSharePct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 bg-amber-50/60">
                    {row.totalActualSales.toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                    <span
                      className={
                        row.progressPct >= 100
                          ? 'text-emerald-700'
                          : row.progressPct > 0
                            ? 'text-blue-700'
                            : 'text-slate-500'
                      }
                    >
                      {row.progressPct.toFixed(1)}%
                    </span>
                  </td>
                  {canEditActualSales && (
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openAdvisorActualEditor(row.advisor)}
                        className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-4 cursor-pointer whitespace-nowrap"
                      >
                        Registrar
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 text-xs font-bold text-slate-900">
                <td className="px-4 py-3 uppercase tracking-wide">Total Objetivo Equipo</td>
                {visibleProjects.map((p) => {
                  const ps = analytics.projectSummaries.find((item) => item.project.id === p.id);
                  return (
                    <td key={p.id} className="px-3 py-3 text-right font-mono tabular-nums">
                      {(ps?.targetSales ?? 0).toFixed(2)}
                    </td>
                  );
                })}
                <td className="px-3 py-3 text-right font-mono tabular-nums">
                  {analytics.totalTargetExact.toFixed(2)}
                </td>
                <td className="px-3 py-3 text-right font-mono tabular-nums">
                  {analytics.totalTargetRounded}
                </td>
                <td className="px-3 py-3 text-right font-mono tabular-nums">100.0%</td>
                <td className="px-3 py-3 text-right font-mono tabular-nums">
                  {analytics.totalActualSales.toFixed(2)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {analytics.overallProgressPct.toFixed(1)}%
                </td>
                {canEditActualSales && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Modal: Editar objetivos por proyecto */}
      {editingTargets && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTargets}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Objetivos de Venta por Proyecto
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {team?.name} · {analytics.month}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTargets(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3.5 max-h-[65vh] overflow-y-auto">
              {projects.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-4">
                  <label htmlFor={`target-${p.id}`} className="text-sm font-medium text-slate-800">
                    {p.name}
                  </label>
                  <input
                    id={`target-${p.id}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={targetDraft[p.id] ?? '0'}
                    onChange={(e) => setTargetDraft({ ...targetDraft, [p.id]: e.target.value })}
                    className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-right font-mono tabular-nums text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              ))}
              {errorMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingTargets(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando...' : 'Guardar objetivos'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Registrar ventas actuales por asesor */}
      {editingAdvisor && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAdvisorActuals}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Ventas Alcanzadas · {editingAdvisor.shortName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Actualiza las ventas logradas por proyecto en {analytics.month}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAdvisor(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3.5 max-h-[65vh] overflow-y-auto">
              {projects.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-4">
                  <label htmlFor={`actual-${p.id}`} className="text-sm font-medium text-slate-800">
                    {p.name}
                  </label>
                  <input
                    id={`actual-${p.id}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={advisorActualDraft[p.id] ?? '0'}
                    onChange={(e) =>
                      setAdvisorActualDraft({ ...advisorActualDraft, [p.id]: e.target.value })
                    }
                    className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-right font-mono tabular-nums text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              ))}
              {errorMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingAdvisor(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando...' : 'Guardar ventas'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
