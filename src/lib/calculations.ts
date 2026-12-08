import type {
  AdvisorDayOverride,
  GoalsData,
  HolidayRecord,
  ProjectRecord,
  PublicUser,
  SchedulesData,
  ShiftAssignment,
} from '../types.ts';

export interface CalendarDay {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  dayOfWeek: number; // 1=Mon .. 7=Sun
  label: string; // Lunes, Martes...
  inMonth: boolean;
  isSunday: boolean;
  holiday: HolidayRecord | null;
}

export interface CalendarWeek {
  weekNumber: number;
  days: CalendarDay[];
}

const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getMonthWeeks(month: string, holidays: HolidayRecord[], teamId: string): CalendarWeek[] {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;

  const firstDay = new Date(year, monthIdx, 1);
  const lastDay = new Date(year, monthIdx + 1, 0);

  // Convert JS getDay() (0=Sun..6=Sat) to ISO (0=Mon..6=Sun)
  const firstIsoOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIdx, 1 - firstIsoOffset);

  const lastIsoOffset = (lastDay.getDay() + 6) % 7;
  const gridEnd = new Date(year, monthIdx, lastDay.getDate() + (6 - lastIsoOffset));

  const holidayByDate = new Map<string, HolidayRecord>();
  for (const h of holidays) {
    if (!h.active) continue;
    if (h.scopeTeamIds.length === 0 || h.scopeTeamIds.includes(teamId)) {
      holidayByDate.set(h.date, h);
    }
  }

  const weeks: CalendarWeek[] = [];
  let cursor = new Date(gridStart);
  let weekNum = 1;

  while (cursor <= gridEnd) {
    const days: CalendarDay[] = [];
    for (let i = 0; i < 7; i += 1) {
      const iso = formatIsoDate(cursor);
      const dayOfWeek = i + 1;
      days.push({
        date: iso,
        dayOfMonth: cursor.getDate(),
        dayOfWeek,
        label: DAY_NAMES[i],
        inMonth: cursor.getMonth() === monthIdx && cursor.getFullYear() === year,
        isSunday: dayOfWeek === 7,
        holiday: holidayByDate.get(iso) ?? null,
      });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
    }
    weeks.push({ weekNumber: weekNum, days });
    weekNum += 1;
  }

  return weeks;
}

export interface WeekCompliance {
  weekNumber: number;
  startDate: string;
  endDate: string;
  workedDays: number;
  restDays: number;
  missingRest: boolean; // workedDays > 5 => restDays < 2
  compensatoryDays: number;
}

export interface AdvisorRestSummary {
  advisor: PublicUser;
  weeks: WeekCompliance[];
  weeksWithMissingRest: number;
  holidaysWorked: HolidayRecord[];
  holidaysRested: HolidayRecord[];
  compensatoriosGenerados: number;
  compensatoriosAsignados: number;
  compensatoriosPendientes: number;
  compensatoryDates: string[];
  explicitRestDates: string[];
  totalSundaysInMonth: number;
  sundaysWorked: number;
  sundaysOff: number;
  sundayDatesOff: string[];
}

export interface ProjectSummary {
  project: ProjectRecord;
  totalVisits: number;
  targetSales: number;
  actualSales: number;
  progressPct: number;
}

export interface AdvisorGoalRow {
  advisor: PublicUser;
  visitsByProject: Record<string, number>;
  totalVisits: number;
  goalByProject: Record<string, number>;
  exactTotalGoal: number;
  roundedGoal: number;
  teamSharePct: number;
  actualByProject: Record<string, number>;
  totalActualSales: number;
  progressPct: number;
}

export interface TeamMonthAnalytics {
  month: string;
  teamId: string;
  weeks: CalendarWeek[];
  shifts: ShiftAssignment[];
  restOverrides: AdvisorDayOverride[];
  projectSummaries: ProjectSummary[];
  advisorRows: AdvisorGoalRow[];
  totalTargetExact: number;
  totalTargetRounded: number;
  totalActualSales: number;
  overallProgressPct: number;
  grandTotalVisits: number;
  restSummaries: AdvisorRestSummary[];
  alerts: Array<{
    id: string;
    severity: 'error' | 'warning';
    advisorId: string;
    advisorName: string;
    title: string;
    detail: string;
  }>;
}

export function computeTeamMonthAnalytics(params: {
  month: string;
  teamId: string;
  advisors: PublicUser[];
  projects: ProjectRecord[];
  schedules: SchedulesData;
  goals: GoalsData;
  holidays: HolidayRecord[];
}): TeamMonthAnalytics {
  const { month, teamId, advisors, projects, schedules, goals, holidays } = params;
  const weeks = getMonthWeeks(month, holidays, teamId);

  const monthBucket = schedules.months[month] ?? { shifts: [], restOverrides: [] };
  const shifts = monthBucket.shifts.filter((s) => s.teamId === teamId);
  const restOverrides = monthBucket.restOverrides.filter((ro) => ro.teamId === teamId);

  const monthPrefix = `${month}-`;
  const monthShifts = shifts.filter((s) => s.date.startsWith(monthPrefix));

  // Build quick lookup: advisorId -> Set<date> worked across all grid weeks and in month
  const workedDatesByAdvisor = new Map<string, Set<string>>();
  for (const adv of advisors) {
    workedDatesByAdvisor.set(adv.id, new Set());
  }
  for (const s of shifts) {
    for (const advId of s.advisorIds) {
      if (!workedDatesByAdvisor.has(advId)) {
        workedDatesByAdvisor.set(advId, new Set());
      }
      workedDatesByAdvisor.get(advId)!.add(s.date);
    }
  }

  // Project visit matrix (strictly dates inside selected month)
  const visitsMatrix = new Map<string, Record<string, number>>();
  for (const adv of advisors) {
    const row: Record<string, number> = {};
    for (const p of projects) row[p.id] = 0;
    visitsMatrix.set(adv.id, row);
  }

  const projectTotalVisits: Record<string, number> = {};
  for (const p of projects) projectTotalVisits[p.id] = 0;

  // Deduplicate advisor+project+date just in case
  const countedVisits = new Set<string>();
  for (const s of monthShifts) {
    for (const advId of s.advisorIds) {
      const key = `${advId}|${s.projectId}|${s.date}`;
      if (countedVisits.has(key)) continue;
      countedVisits.add(key);
      if (visitsMatrix.has(advId)) {
        visitsMatrix.get(advId)![s.projectId] = (visitsMatrix.get(advId)![s.projectId] ?? 0) + 1;
      }
      if (projectTotalVisits[s.projectId] !== undefined) {
        projectTotalVisits[s.projectId] += 1;
      }
    }
  }

  // Goals & actual sales
  const teamGoals = goals.entries.find((e) => e.month === month && e.teamId === teamId);
  const targetByProject: Record<string, number> = {};
  const fallbackActualByProject: Record<string, number> = {};
  for (const p of projects) {
    const entry = teamGoals?.projectGoals.find((pg) => pg.projectId === p.id);
    targetByProject[p.id] = entry?.targetSales ?? 0;
    fallbackActualByProject[p.id] = entry?.actualSales ?? 0;
  }

  // Advisor actuals map
  const advisorActualMap = new Map<string, Record<string, number>>();
  for (const adv of advisors) {
    const rec: Record<string, number> = {};
    for (const p of projects) rec[p.id] = 0;
    advisorActualMap.set(adv.id, rec);
  }
  for (const aa of teamGoals?.advisorActuals ?? []) {
    if (advisorActualMap.has(aa.advisorId)) {
      advisorActualMap.get(aa.advisorId)![aa.projectId] = aa.actualSales;
    }
  }

  const projectSummaries: ProjectSummary[] = projects.map((p) => {
    const targetSales = targetByProject[p.id] ?? 0;
    let sumAdvisorActuals = 0;
    for (const adv of advisors) {
      sumAdvisorActuals += advisorActualMap.get(adv.id)?.[p.id] ?? 0;
    }
    const actualSales = sumAdvisorActuals > 0 ? sumAdvisorActuals : fallbackActualByProject[p.id] ?? 0;
    return {
      project: p,
      totalVisits: projectTotalVisits[p.id] ?? 0,
      targetSales,
      actualSales,
      progressPct: targetSales > 0 ? (actualSales / targetSales) * 100 : 0,
    };
  });

  const totalTargetExact = projectSummaries.reduce((acc, ps) => acc + ps.targetSales, 0);

  const advisorRows: AdvisorGoalRow[] = advisors.map((adv) => {
    const visitsByProject = visitsMatrix.get(adv.id) ?? {};
    const totalVisits = Object.values(visitsByProject).reduce((a, b) => a + b, 0);
    const goalByProject: Record<string, number> = {};
    let exactTotalGoal = 0;

    for (const p of projects) {
      const pVisits = visitsByProject[p.id] ?? 0;
      const pTotal = projectTotalVisits[p.id] ?? 0;
      const pTarget = targetByProject[p.id] ?? 0;
      const exact = pTotal > 0 ? (pVisits / pTotal) * pTarget : 0;
      goalByProject[p.id] = exact;
      exactTotalGoal += exact;
    }

    const actualByProject = advisorActualMap.get(adv.id) ?? {};
    const totalActualSales = Object.values(actualByProject).reduce((a, b) => a + b, 0);
    const roundedGoal = Math.round(exactTotalGoal);
    const teamSharePct = totalTargetExact > 0 ? (exactTotalGoal / totalTargetExact) * 100 : 0;
    const progressPct = exactTotalGoal > 0 ? (totalActualSales / exactTotalGoal) * 100 : 0;

    return {
      advisor: adv,
      visitsByProject,
      totalVisits,
      goalByProject,
      exactTotalGoal,
      roundedGoal,
      teamSharePct,
      actualByProject,
      totalActualSales,
      progressPct,
    };
  });

  const totalTargetRounded = advisorRows.reduce((acc, r) => acc + r.roundedGoal, 0);
  const totalActualSales = projectSummaries.reduce((acc, ps) => acc + ps.actualSales, 0);
  const overallProgressPct = totalTargetExact > 0 ? (totalActualSales / totalTargetExact) * 100 : 0;
  const grandTotalVisits = projectSummaries.reduce((acc, ps) => acc + ps.totalVisits, 0);

  // Rest, Sundays off, and holiday compensation analysis
  const monthHolidays = holidays
    .filter((h) => h.active && h.date.startsWith(monthPrefix))
    .filter((h) => h.scopeTeamIds.length === 0 || h.scopeTeamIds.includes(teamId));

  const monthSundays = weeks
    .flatMap((w) => w.days)
    .filter((d) => d.inMonth && d.isSunday);

  const restSummaries: AdvisorRestSummary[] = advisors.map((adv) => {
    const workedSet = workedDatesByAdvisor.get(adv.id) ?? new Set<string>();
    const advOverrides = restOverrides.filter((ro) => ro.advisorId === adv.id);
    const compensatoryDates = advOverrides.filter((ro) => ro.type === 'compensatorio').map((ro) => ro.date);
    const explicitRestDates = advOverrides.filter((ro) => ro.type === 'descanso').map((ro) => ro.date);

    const weekCompliance: WeekCompliance[] = weeks.map((w) => {
      const workedInWeek = w.days.filter((d) => workedSet.has(d.date)).length;
      const restInWeek = 7 - workedInWeek;
      const compInWeek = w.days.filter((d) => compensatoryDates.includes(d.date)).length;
      return {
        weekNumber: w.weekNumber,
        startDate: w.days[0].date,
        endDate: w.days[6].date,
        workedDays: workedInWeek,
        restDays: restInWeek,
        missingRest: workedInWeek > 5,
        compensatoryDays: compInWeek,
      };
    });

    const holidaysWorked = monthHolidays.filter((h) => workedSet.has(h.date));
    const holidaysRested = monthHolidays.filter((h) => !workedSet.has(h.date));
    const compensatoriosGenerados = holidaysWorked.length;
    const compensatoriosAsignados = compensatoryDates.filter((d) => d.startsWith(monthPrefix)).length;
    const compensatoriosPendientes = Math.max(0, compensatoriosGenerados - compensatoriosAsignados);

    const sundayDatesOff = monthSundays.filter((d) => !workedSet.has(d.date)).map((d) => d.date);
    const sundaysOff = sundayDatesOff.length;
    const sundaysWorked = monthSundays.length - sundaysOff;

    return {
      advisor: adv,
      weeks: weekCompliance,
      weeksWithMissingRest: weekCompliance.filter((wc) => wc.missingRest).length,
      holidaysWorked,
      holidaysRested,
      compensatoriosGenerados,
      compensatoriosAsignados,
      compensatoriosPendientes,
      compensatoryDates,
      explicitRestDates,
      totalSundaysInMonth: monthSundays.length,
      sundaysWorked,
      sundaysOff,
      sundayDatesOff,
    };
  });

  const alerts: TeamMonthAnalytics['alerts'] = [];
  for (const rs of restSummaries) {
    for (const w of rs.weeks) {
      if (w.missingRest) {
        alerts.push({
          id: `rest-${rs.advisor.id}-w${w.weekNumber}`,
          severity: 'error',
          advisorId: rs.advisor.id,
          advisorName: rs.advisor.shortName,
          title: `Falta descanso semanal (Semana ${w.weekNumber})`,
          detail: `${rs.advisor.shortName} tiene ${w.workedDays} días asignados (${w.restDays} descanso${w.restDays === 1 ? '' : 's'}). Mínimo requerido: 2 descansos por semana.`,
        });
      }
    }
    if (rs.compensatoriosPendientes > 0) {
      alerts.push({
        id: `comp-${rs.advisor.id}`,
        severity: 'warning',
        advisorId: rs.advisor.id,
        advisorName: rs.advisor.shortName,
        title: `Feriado pendiente de compensar (${rs.compensatoriosPendientes})`,
        detail: `${rs.advisor.shortName} trabajó ${rs.compensatoriosGenerados} feriado(s) (${rs.holidaysWorked.map((h) => h.date.slice(8)).join(', ')}) y tiene ${rs.compensatoriosAsignados} compensatorio(s) asignado(s).`,
      });
    }
  }

  return {
    month,
    teamId,
    weeks,
    shifts,
    restOverrides,
    projectSummaries,
    advisorRows,
    totalTargetExact,
    totalTargetRounded,
    totalActualSales,
    overallProgressPct,
    grandTotalVisits,
    restSummaries,
    alerts,
  };
}
