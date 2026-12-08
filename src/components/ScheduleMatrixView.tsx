import React, { useMemo, useState } from 'react';
import { Calendar, Check, Users, X, AlertTriangle } from 'lucide-react';
import type { TeamMonthAnalytics } from '../lib/calculations.ts';
import type { ProjectRecord, PublicUser, ShiftAssignment, TeamRecord } from '../types.ts';

interface ScheduleMatrixViewProps {
  analytics: TeamMonthAnalytics;
  team: TeamRecord | undefined;
  projects: ProjectRecord[];
  advisors: PublicUser[];
  selectedAdvisorFilter: string;
  selectedProjectFilter: string;
  canEdit: boolean;
  simpleView?: boolean;
  onSaveShift: (payload: {
    date: string;
    teamId: string;
    projectId: string;
    advisorIds: string[];
    notes?: string;
  }) => Promise<void>;
  onSaveRestOverride: (payload: {
    date: string;
    teamId: string;
    advisorId: string;
    type: 'descanso' | 'compensatorio' | 'none';
  }) => Promise<void>;
}

interface EditingCell {
  date: string;
  projectId: string;
  projectName: string;
  dayLabel: string;
  holidayName: string | null;
  advisorIds: string[];
  notes: string;
}

export const ScheduleMatrixView: React.FC<ScheduleMatrixViewProps> = ({
  analytics,
  team,
  projects,
  advisors,
  selectedAdvisorFilter,
  selectedProjectFilter,
  canEdit,
  simpleView = false,
  onSaveShift,
  onSaveRestOverride,
}) => {
  const [subView, setSubView] = useState<'project_matrix' | 'advisor_matrix'>('project_matrix');
  const [selectedWeekFilter, setSelectedWeekFilter] = useState<number | 'all'>('all');
  const [editingCell, setEditingCell] = useState<EditingCell | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const advisorById = useMemo(() => {
    const map = new Map<string, PublicUser>();
    for (const a of advisors) map.set(a.id, a);
    return map;
  }, [advisors]);

  const projectById = useMemo(() => {
    const map = new Map<string, ProjectRecord>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const shiftLookup = useMemo(() => {
    const map = new Map<string, ShiftAssignment>();
    for (const s of analytics.shifts) {
      map.set(`${s.date}|${s.projectId}`, s);
    }
    return map;
  }, [analytics.shifts]);

  const advisorShiftsByDate = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of analytics.shifts) {
      const pName = projectById.get(s.projectId)?.name ?? s.projectId;
      for (const advId of s.advisorIds) {
        const key = `${s.date}|${advId}`;
        const list = map.get(key);
        if (list) {
          list.push(pName);
        } else {
          map.set(key, [pName]);
        }
      }
    }
    return map;
  }, [analytics.shifts, projectById]);

  const restLookup = useMemo(() => {
    const map = new Map<string, 'descanso' | 'compensatorio'>();
    for (const ro of analytics.restOverrides) {
      map.set(`${ro.date}|${ro.advisorId}`, ro.type);
    }
    return map;
  }, [analytics.restOverrides]);

  const visibleProjects = useMemo(() => {
    if (selectedProjectFilter === 'all') return projects;
    return projects.filter((p) => p.id === selectedProjectFilter);
  }, [projects, selectedProjectFilter]);

  const visibleAdvisors = useMemo(() => {
    if (selectedAdvisorFilter === 'all') return advisors;
    return advisors.filter((a) => a.id === selectedAdvisorFilter);
  }, [advisors, selectedAdvisorFilter]);

  const visibleWeeks = useMemo(() => {
    if (selectedWeekFilter === 'all') return analytics.weeks;
    return analytics.weeks.filter((w) => w.weekNumber === selectedWeekFilter);
  }, [analytics.weeks, selectedWeekFilter]);

  const filteredAdvisorRestSummary = useMemo(() => {
    if (selectedAdvisorFilter === 'all') return null;
    return analytics.restSummaries.find((rs) => rs.advisor.id === selectedAdvisorFilter) ?? null;
  }, [analytics.restSummaries, selectedAdvisorFilter]);

  const openCellEditor = (date: string, project: ProjectRecord, dayLabel: string, holidayName: string | null) => {
    if (!canEdit) return;
    const existing = shiftLookup.get(`${date}|${project.id}`);
    setSaveError(null);
    setEditingCell({
      date,
      projectId: project.id,
      projectName: project.name,
      dayLabel,
      holidayName,
      advisorIds: existing ? [...existing.advisorIds] : [],
      notes: existing?.notes ?? '',
    });
  };

  const toggleAdvisorInEditor = (advId: string) => {
    if (!editingCell) return;
    const exists = editingCell.advisorIds.includes(advId);
    setEditingCell({
      ...editingCell,
      advisorIds: exists
        ? editingCell.advisorIds.filter((id) => id !== advId)
        : [...editingCell.advisorIds, advId],
    });
  };

  const handleConfirmShift = async () => {
    if (!editingCell || !team) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveShift({
        date: editingCell.date,
        teamId: team.id,
        projectId: editingCell.projectId,
        advisorIds: editingCell.advisorIds,
        notes: editingCell.notes,
      });
      setEditingCell(null);
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // Helper to check advisor's other assignments on the editingCell date
  const otherProjectOnDate = (advId: string, date: string, currentProjectId: string): string[] => {
    const names: string[] = [];
    for (const s of analytics.shifts) {
      if (s.date === date && s.projectId !== currentProjectId && s.advisorIds.includes(advId)) {
        const proj = projects.find((p) => p.id === s.projectId);
        if (proj) names.push(proj.name);
      }
    }
    return names;
  };

  // Cycle advisor day override in advisor matrix: none -> descanso -> compensatorio -> none
  const handleCycleAdvisorRest = async (date: string, advisorId: string) => {
    if (!canEdit || !team) return;
    // Check if advisor has a project shift that day
    const hasShift = analytics.shifts.some((s) => s.date === date && s.advisorIds.includes(advisorId));
    if (hasShift) return;
    const current = restLookup.get(`${date}|${advisorId}`);
    const nextType: 'descanso' | 'compensatorio' | 'none' =
      current === undefined ? 'descanso' : current === 'descanso' ? 'compensatorio' : 'none';
    await onSaveRestOverride({
      date,
      teamId: team.id,
      advisorId,
      type: nextType,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {!simpleView && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setSubView('project_matrix')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subView === 'project_matrix'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Horario por Proyecto
              </button>
              <button
                type="button"
                onClick={() => setSubView('advisor_matrix')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subView === 'advisor_matrix'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Asistencia y Descansos por Asesor
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setSelectedWeekFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                selectedWeekFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todo el mes
            </button>
            {analytics.weeks.map((w) => (
              <button
                key={w.weekNumber}
                type="button"
                onClick={() => setSelectedWeekFilter(w.weekNumber)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  selectedWeekFilter === w.weekNumber
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sem {w.weekNumber}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          {canEdit && (
            <>
              <span>Haz clic en un día para asignar turnos simples o compartidos (A / B)</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="text-amber-700 font-medium">Feriado resaltado en ámbar</span>
        </div>
      </div>

      {filteredAdvisorRestSummary && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-800">
          <div className="font-semibold text-slate-900">
            Resumen de {filteredAdvisorRestSummary.advisor.name}
          </div>
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span>
              Domingos de descanso:{' '}
              <strong className="font-mono text-slate-900">
                {filteredAdvisorRestSummary.sundaysOff} / {filteredAdvisorRestSummary.totalSundaysInMonth}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Feriados trabajados:{' '}
              <strong className="font-mono text-slate-900">
                {filteredAdvisorRestSummary.compensatoriosGenerados}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Compensatorios asignados:{' '}
              <strong className="font-mono text-blue-700">
                {filteredAdvisorRestSummary.compensatoriosAsignados}
              </strong>
            </span>
          </div>
        </div>
      )}

      {simpleView || subView === 'project_matrix' ? (
        <div className="space-y-5">
          {visibleProjects.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No hay proyectos activos para los filtros seleccionados.
            </div>
          ) : (
            visibleWeeks.map((week) => (
              <div
                key={week.weekNumber}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse min-w-[820px]">
                    <thead>
                      <tr className="bg-blue-700 text-white">
                        <th className="w-40 px-4 py-2 text-left text-xs font-semibold tracking-wide bg-slate-800 border-r border-slate-700">
                          {week.weekNumber === 1 ? (team?.name ?? 'EQUIPO') : `SEMANA ${week.weekNumber}`}
                        </th>
                        {week.days.map((day) => (
                          <th
                            key={day.date}
                            className={`px-3 py-2 text-center text-xs font-semibold border-r border-blue-600/60 last:border-r-0 ${
                              !day.inMonth ? 'opacity-70 italic' : ''
                            } ${day.holiday ? 'bg-amber-600 text-white' : ''}`}
                          >
                            <div className="tabular-nums text-sm font-bold leading-tight">
                              {day.dayOfMonth}
                            </div>
                            <div className="text-[11px] font-medium opacity-95">
                              {day.label}
                            </div>
                            {day.holiday && (
                              <div className="text-[10px] font-normal truncate max-w-[110px] mx-auto mt-0.5">
                                {day.holiday.name}
                              </div>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {visibleProjects.map((project) => (
                        <tr key={project.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-4 py-2.5 text-sm font-semibold text-slate-900 bg-blue-50/60 border-r border-slate-200 whitespace-nowrap">
                            {project.name}
                          </td>
                          {week.days.map((day) => {
                            const shift = shiftLookup.get(`${day.date}|${project.id}`);
                            const assignedNames = (shift?.advisorIds ?? [])
                              .map((id) => advisorById.get(id))
                              .filter((u): u is PublicUser => Boolean(u));

                            const matchesAdvisorFilter =
                              selectedAdvisorFilter === 'all' ||
                              (shift?.advisorIds.includes(selectedAdvisorFilter) ?? false);

                            const isShared = assignedNames.length > 1;
                            const cellBg = !day.inMonth
                              ? 'bg-slate-50/80 text-slate-400'
                              : day.holiday
                                ? 'bg-amber-50/40'
                                : day.isSunday
                                  ? 'bg-slate-50/50'
                                  : 'bg-white';

                            return (
                              <td
                                key={day.date}
                                onClick={() =>
                                  openCellEditor(
                                    day.date,
                                    project,
                                    `${day.label} ${day.dayOfMonth}`,
                                    day.holiday?.name ?? null,
                                  )
                                }
                                className={`px-2.5 py-2.5 text-center text-xs border-r border-slate-200 last:border-r-0 align-middle transition-colors ${cellBg} ${
                                  canEdit ? 'cursor-pointer hover:bg-blue-50/70' : ''
                                } ${
                                  selectedAdvisorFilter !== 'all' && matchesAdvisorFilter
                                    ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/60 font-semibold text-blue-900'
                                    : ''
                                } ${
                                  selectedAdvisorFilter !== 'all' && !matchesAdvisorFilter
                                    ? 'opacity-45'
                                    : ''
                                }`}
                              >
                                {assignedNames.length > 0 ? (
                                  <span
                                    className={`inline-block leading-snug ${
                                      isShared ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'
                                    }`}
                                  >
                                    {assignedNames.map((a) => a.shortName).join(' / ')}
                                  </span>
                                ) : (
                                  <span className="text-slate-300 select-none">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {visibleWeeks.map((week) => (
            <div
              key={week.weekNumber}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse min-w-[820px]">
                  <thead>
                    <tr className="bg-slate-800 text-white">
                      <th className="w-40 px-4 py-2 text-left text-xs font-semibold border-r border-slate-700">
                        SEMANA {week.weekNumber} · ASESOR
                      </th>
                      {week.days.map((day) => (
                        <th
                          key={day.date}
                          className={`px-3 py-2 text-center text-xs font-semibold border-r border-slate-700 last:border-r-0 ${
                            day.holiday ? 'bg-amber-700' : ''
                          }`}
                        >
                          <div className="tabular-nums font-bold">{day.dayOfMonth}</div>
                          <div className="text-[11px] font-normal opacity-90">{day.label}</div>
                        </th>
                      ))}
                      <th className="w-28 px-3 py-2 text-center text-xs font-semibold bg-slate-900">
                        Descansos
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleAdvisors.map((adv) => {
                      let workedInWeek = 0;
                      const advSummary = analytics.restSummaries.find((rs) => rs.advisor.id === adv.id);
                      const weekStat = advSummary?.weeks.find((w) => w.weekNumber === week.weekNumber);

                      return (
                        <tr key={adv.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 text-sm font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                            {adv.shortName}
                          </td>
                          {week.days.map((day) => {
                            const dayProjects = advisorShiftsByDate.get(`${day.date}|${adv.id}`) ?? [];
                            const override = restLookup.get(`${day.date}|${adv.id}`);
                            const worked = dayProjects.length > 0;
                            if (worked) workedInWeek += 1;

                            return (
                              <td
                                key={day.date}
                                onClick={() => !worked && handleCycleAdvisorRest(day.date, adv.id)}
                                title={
                                  !worked && canEdit
                                    ? 'Clic para alternar Descanso / Compensatorio'
                                    : undefined
                                }
                                className={`px-2 py-2 text-center text-xs border-r border-slate-200 last:border-r-0 ${
                                  !worked && canEdit ? 'cursor-pointer hover:bg-slate-100' : ''
                                } ${day.holiday ? 'bg-amber-50/35' : ''}`}
                              >
                                {worked ? (
                                  <span className="font-medium text-slate-900">
                                    {dayProjects.join(' + ')}
                                  </span>
                                ) : override === 'compensatorio' ? (
                                  <span className="font-semibold text-blue-700">
                                    Compensatorio
                                  </span>
                                ) : (
                                  <span className="text-emerald-700 font-medium">
                                    Descanso
                                  </span>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 text-center text-xs tabular-nums font-semibold">
                            {weekStat?.missingRest ? (
                              <span className="text-red-700">
                                {7 - workedInWeek} / 2 (Alerta)
                              </span>
                            ) : (
                              <span className="text-emerald-700">
                                {7 - workedInWeek} / 2 OK
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {editingCell && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {editingCell.projectName} · {editingCell.dayLabel}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {editingCell.date}
                  {editingCell.holidayName ? ` · Feriado: ${editingCell.holidayName} (+1 compensatorio)` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {editingCell.holidayName && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <Calendar className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    Este día es feriado ({editingCell.holidayName}). Los asesores asignados generarán automáticamente 1 día de descanso compensatorio.
                  </span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Selecciona 1 o varios asesores (turno compartido)
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {editingCell.advisorIds.length} seleccionado(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto">
                  {advisors.map((adv) => {
                    const checked = editingCell.advisorIds.includes(adv.id);
                    const otherProjects = otherProjectOnDate(adv.id, editingCell.date, editingCell.projectId);
                    return (
                      <button
                        key={adv.id}
                        type="button"
                        onClick={() => toggleAdvisorInEditor(adv.id)}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                          checked
                            ? 'border-blue-600 bg-blue-50 text-blue-950 font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate">{adv.shortName}</div>
                          {otherProjects.length > 0 && (
                            <div className="text-[11px] text-amber-700 font-normal truncate">
                              También en: {otherProjects.join(', ')}
                            </div>
                          )}
                        </div>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-blue-700 border-blue-700 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="shift-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Observación (opcional)
                </label>
                <input
                  id="shift-notes"
                  type="text"
                  value={editingCell.notes}
                  onChange={(e) => setEditingCell({ ...editingCell, notes: e.target.value })}
                  placeholder="Ej. Cobertura medio día / evento"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {saveError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{saveError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingCell({ ...editingCell, advisorIds: [] })}
                disabled={saving}
                className="text-xs font-medium text-slate-600 hover:text-red-700 cursor-pointer whitespace-nowrap"
              >
                Dejar sin asignar
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingCell(null)}
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmShift}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{saving ? 'Guardando...' : 'Guardar turno'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
