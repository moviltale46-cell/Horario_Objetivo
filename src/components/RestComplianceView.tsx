import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarCheck, CheckCircle2, Clock, X } from 'lucide-react';
import type { AdvisorRestSummary, TeamMonthAnalytics } from '../lib/calculations.ts';
import type { TeamRecord } from '../types.ts';

interface RestComplianceViewProps {
  analytics: TeamMonthAnalytics;
  team: TeamRecord | undefined;
  selectedAdvisorFilter: string;
  canEdit: boolean;
  onSaveRestOverride: (payload: {
    date: string;
    teamId: string;
    advisorId: string;
    type: 'descanso' | 'compensatorio' | 'none';
    holidayRefDate?: string;
  }) => Promise<void>;
}

export const RestComplianceView: React.FC<RestComplianceViewProps> = ({
  analytics,
  team,
  selectedAdvisorFilter,
  canEdit,
  onSaveRestOverride,
}) => {
  const [assignModalAdvisor, setAssignModalAdvisor] = useState<AdvisorRestSummary | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedHolidayRef, setSelectedHolidayRef] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const visibleRestSummaries = useMemo(() => {
    if (selectedAdvisorFilter === 'all') return analytics.restSummaries;
    return analytics.restSummaries.filter((rs) => rs.advisor.id === selectedAdvisorFilter);
  }, [analytics.restSummaries, selectedAdvisorFilter]);

  const visibleAlerts = useMemo(() => {
    if (selectedAdvisorFilter === 'all') return analytics.alerts;
    return analytics.alerts.filter((a) => a.advisorId === selectedAdvisorFilter);
  }, [analytics.alerts, selectedAdvisorFilter]);

  // Available unscheduled dates in selected month for assigning a compensatory rest
  const availableDaysForAdvisor = (advisorId: string): string[] => {
    const worked = new Set<string>();
    for (const s of analytics.shifts) {
      if (s.advisorIds.includes(advisorId)) worked.add(s.date);
    }
    const alreadyComp = new Set<string>(
      analytics.restOverrides
        .filter((ro) => ro.advisorId === advisorId && ro.type === 'compensatorio')
        .map((ro) => ro.date),
    );
    return analytics.weeks
      .flatMap((w) => w.days)
      .filter((d) => d.inMonth && !worked.has(d.date) && !alreadyComp.has(d.date))
      .map((d) => d.date);
  };

  const openCompensatoryModal = (rs: AdvisorRestSummary) => {
    const available = availableDaysForAdvisor(rs.advisor.id);
    setAssignModalAdvisor(rs);
    setSelectedDate(available[0] ?? '');
    setSelectedHolidayRef(rs.holidaysWorked[0]?.date ?? '');
  };

  const handleAssignCompensatory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalAdvisor || !team || !selectedDate) return;
    setSaving(true);
    try {
      await onSaveRestOverride({
        date: selectedDate,
        teamId: team.id,
        advisorId: assignModalAdvisor.advisor.id,
        type: 'compensatorio',
        holidayRefDate: selectedHolidayRef || undefined,
      });
      setAssignModalAdvisor(null);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveCompensatory = async (advisorId: string, date: string) => {
    if (!team || !canEdit) return;
    await onSaveRestOverride({
      date,
      teamId: team.id,
      advisorId,
      type: 'none',
    });
  };

  return (
    <div className="space-y-8">
      {/* Alerts Banner */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            Alertas de Descansos y Compensación de Feriados
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {visibleAlerts.length} alerta(s) activa(s)
          </span>
        </div>

        {visibleAlerts.length === 0 ? (
          <div className="flex items-center gap-3 bg-white border border-emerald-200 rounded-xl px-5 py-4 text-sm text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              Todos los asesores cumplen con sus 2 descansos semanales y tienen sus feriados trabajados compensados.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 bg-white ${
                  alert.severity === 'error' ? 'border-red-200' : 'border-amber-200'
                }`}
              >
                {alert.severity === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div
                    className={`text-xs font-bold ${
                      alert.severity === 'error' ? 'text-red-800' : 'text-amber-900'
                    }`}
                  >
                    {alert.title}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{alert.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Main Compliance Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">
            Control Mensual de Descansos, Domingos y Feriados
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Regla: 2 descansos por semana · +1 compensatorio automático por cada feriado trabajado · Conteo de domingos de descanso
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[980px]">
            <thead>
              <tr className="bg-slate-900 text-white text-xs font-semibold">
                <th className="px-4 py-3 text-left">Asesor</th>
                {analytics.weeks.map((w) => (
                  <th key={w.weekNumber} className="px-3 py-3 text-center whitespace-nowrap">
                    Sem {w.weekNumber} (T / D)
                  </th>
                ))}
                <th className="px-4 py-3 text-center bg-slate-800 whitespace-nowrap">
                  Domingos Descanso
                </th>
                <th className="px-4 py-3 text-center whitespace-nowrap">
                  Feriados Trabajados
                </th>
                <th className="px-4 py-3 text-center whitespace-nowrap">
                  Comp. Asignados
                </th>
                <th className="px-4 py-3 text-center bg-slate-800 whitespace-nowrap">
                  Pendientes Comp.
                </th>
                {canEdit && <th className="px-4 py-3 text-right">Acción</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {visibleRestSummaries.map((rs) => (
                <tr key={rs.advisor.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                    {rs.advisor.shortName}
                  </td>
                  {rs.weeks.map((w) => (
                    <td
                      key={w.weekNumber}
                      className="px-3 py-3 text-center font-mono tabular-nums text-xs"
                    >
                      {w.missingRest ? (
                        <span className="font-bold text-red-700">
                          {w.workedDays}T / {w.restDays}D (Falta)
                        </span>
                      ) : (
                        <span className="text-slate-700">
                          {w.workedDays}T / {w.restDays}D
                        </span>
                      )}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-center bg-slate-50/70">
                    <div className="font-mono tabular-nums font-bold text-slate-900">
                      {rs.sundaysOff} / {rs.totalSundaysInMonth}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {rs.sundayDatesOff.length > 0
                        ? `Días: ${rs.sundayDatesOff.map((d) => d.slice(8)).join(', ')}`
                        : 'Ninguno libre'}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="font-mono tabular-nums font-semibold text-slate-900">
                      {rs.compensatoriosGenerados}
                    </div>
                    {rs.holidaysWorked.length > 0 && (
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {rs.holidaysWorked.map((h) => h.date.slice(5)).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="font-mono tabular-nums font-semibold text-blue-700">
                      {rs.compensatoriosAsignados}
                    </div>
                    {rs.compensatoryDates.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5 mt-0.5 text-[11px] text-slate-600 tabular-nums">
                        {rs.compensatoryDates.map((d) => (
                          <span key={d} className="inline-flex items-center gap-0.5">
                            {d.slice(5)}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleRemoveCompensatory(rs.advisor.id, d)}
                                title="Quitar compensatorio"
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center font-mono tabular-nums bg-slate-50/70">
                    {rs.compensatoriosPendientes > 0 ? (
                      <span className="font-bold text-amber-700">
                        {rs.compensatoriosPendientes} pendiente(s)
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-semibold">0 · Al día</span>
                    )}
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openCompensatoryModal(rs)}
                        className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-4 cursor-pointer whitespace-nowrap"
                      >
                        Asignar comp.
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal: Asignar día compensatorio */}
      {assignModalAdvisor && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleAssignCompensatory}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Asignar Descanso Compensatorio
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Asesor: {assignModalAdvisor.advisor.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalAdvisor(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label htmlFor="comp-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Día libre del mes a marcar como compensatorio
                </label>
                {availableDaysForAdvisor(assignModalAdvisor.advisor.id).length > 0 ? (
                  <select
                    id="comp-date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 font-mono tabular-nums focus:border-blue-600 focus:outline-none"
                  >
                    {availableDaysForAdvisor(assignModalAdvisor.advisor.id).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-red-700">
                    Este asesor no tiene días libres disponibles sin turno en {analytics.month}.
                  </p>
                )}
              </div>

              {assignModalAdvisor.holidaysWorked.length > 0 && (
                <div>
                  <label htmlFor="comp-hol" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Feriado compensado (opcional)
                  </label>
                  <select
                    id="comp-hol"
                    value={selectedHolidayRef}
                    onChange={(e) => setSelectedHolidayRef(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">Sin especificar</option>
                    {assignModalAdvisor.holidaysWorked.map((h) => (
                      <option key={h.id} value={h.date}>
                        {h.date} · {h.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setAssignModalAdvisor(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !selectedDate}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>{saving ? 'Guardando...' : 'Confirmar compensatorio'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
