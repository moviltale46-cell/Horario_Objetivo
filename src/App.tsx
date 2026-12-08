import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Target,
  ShieldCheck,
  Users,
  CalendarHeart,
  Sliders,
  GitBranch,
  RefreshCw,
  LogOut,
  Menu,
  X,
  Palette,
} from 'lucide-react';
import { api, ROLE_LABELS, setAuthToken } from './lib/api.ts';
import { computeTeamMonthAnalytics } from './lib/calculations.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { ScheduleMatrixView } from './components/ScheduleMatrixView.tsx';
import { GoalsDashboardView } from './components/GoalsDashboardView.tsx';
import { RestComplianceView } from './components/RestComplianceView.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';
import type {
  AppModuleId,
  AuthSession,
  AuthStatusResponse,
  DatabasePayload,
  Role,
  StorageStatus,
} from './types.ts';

const NAV_ITEMS: Array<{ id: AppModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'schedule', label: 'Horario Mensual', icon: CalendarDays },
  { id: 'goals', label: 'Objetivos y Avance', icon: Target },
  { id: 'rest_compliance', label: 'Descansos y Feriados', icon: ShieldCheck },
  { id: 'team_admin', label: 'Teams y Usuarios', icon: Users },
  { id: 'holidays_admin', label: 'Feriados', icon: CalendarHeart },
  { id: 'permissions_admin', label: 'Permisos por Perfil', icon: Sliders },
  { id: 'platform_settings', label: 'Marca y Logo', icon: Palette },
  { id: 'github_deploy', label: 'GitHub y Despliegue', icon: GitBranch },
];

function getDefaultMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [db, setDb] = useState<DatabasePayload | null>(null);
  const [storageStatus, setStorageStatus] = useState<StorageStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [activeModule, setActiveModule] = useState<AppModuleId>('schedule');
  const [previewRole, setPreviewRole] = useState<Role | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>(getDefaultMonth());
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [selectedAdvisorId, setSelectedAdvisorId] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Check initial server auth status
  useEffect(() => {
    let active = true;
    api
      .getAuthStatus()
      .then((status) => {
        if (active) setAuthStatus(status);
      })
      .catch((err) => {
        if (active) setErrorBanner((err as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchBootstrap = useCallback(async (force = false) => {
    setSyncing(true);
    try {
      const res = await api.getBootstrap(force);
      setDb(res.data);
      setStorageStatus(res.status);
      setErrorBanner(null);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401) {
        setAuthToken(null);
        setSession(null);
      } else {
        setErrorBanner((err as Error).message);
      }
    } finally {
      setSyncing(false);
    }
  }, []);

  // Load initial workspace data upon authentication + automatic polling every 12s
  useEffect(() => {
    if (!session) return;
    fetchBootstrap(true);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchBootstrap(false);
      }
    }, 12000);
    return () => window.clearInterval(intervalId);
  }, [session, fetchBootstrap]);

  const effectiveRole: Role = useMemo(() => {
    if (!session) return 'asesor_ventas';
    if (session.user.role === 'admin' && previewRole) return previewRole;
    return session.user.role;
  }, [session, previewRole]);

  const effectivePerm = useMemo(() => {
    if (!db) return null;
    return db.permissions[effectiveRole];
  }, [db, effectiveRole]);

  const activeTeams = useMemo(() => {
    if (!db) return [];
    const teams = db.teams.filter((t) => t.active);
    if (!effectivePerm?.capabilities.allTeamsScope && session?.user.teamId) {
      return teams.filter((t) => t.id === session.user.teamId);
    }
    return teams;
  }, [db, effectivePerm, session]);

  // Keep selectedTeamId valid
  useEffect(() => {
    if (activeTeams.length === 0) return;
    if (!selectedTeamId || !activeTeams.some((t) => t.id === selectedTeamId)) {
      setSelectedTeamId(activeTeams[0].id);
    }
  }, [activeTeams, selectedTeamId]);

  // Keep activeModule valid under effective permissions
  const visibleNavItems = useMemo(() => {
    if (!effectivePerm) return [];
    return NAV_ITEMS.filter((item) => effectivePerm.modules[item.id]).map((item) => {
      if (effectiveRole === 'asesor_ventas') {
        if (item.id === 'schedule') return { ...item, label: 'Horario Sencillo' };
        if (item.id === 'goals') return { ...item, label: 'Objetivos y Gráfica' };
      }
      return item;
    });
  }, [effectivePerm, effectiveRole]);

  useEffect(() => {
    if (visibleNavItems.length > 0 && !visibleNavItems.some((item) => item.id === activeModule)) {
      setActiveModule(visibleNavItems[0].id);
    }
  }, [visibleNavItems, activeModule]);

  const currentTeam = useMemo(
    () => db?.teams.find((t) => t.id === selectedTeamId),
    [db, selectedTeamId],
  );

  const teamProjects = useMemo(
    () => (db?.projects ?? []).filter((p) => p.active && p.teamId === selectedTeamId),
    [db, selectedTeamId],
  );

  const teamAdvisors = useMemo(
    () =>
      (db?.users ?? []).filter(
        (u) => u.active && !u.isSharedAccess && u.role === 'asesor_ventas' && u.teamId === selectedTeamId,
      ),
    [db, selectedTeamId],
  );

  // Sync browser tab title with platform settings
  useEffect(() => {
    const activeTitle = db?.settings?.title || authStatus?.platformTitle;
    if (activeTitle) {
      document.title = activeTitle;
    }
  }, [db?.settings?.title, authStatus?.platformTitle]);

  const analytics = useMemo(() => {
    if (!db || !selectedTeamId) return null;
    return computeTeamMonthAnalytics({
      month: selectedMonth,
      teamId: selectedTeamId,
      advisors: teamAdvisors,
      projects: teamProjects,
      schedules: db.schedules,
      goals: db.goals,
      holidays: db.holidays,
    });
  }, [db, selectedMonth, selectedTeamId, teamAdvisors, teamProjects]);

  const handleLogout = () => {
    setAuthToken(null);
    setSession(null);
    setDb(null);
    setPreviewRole(null);
    api
      .getAuthStatus()
      .then((status) => setAuthStatus(status))
      .catch(() => {});
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Cargando configuración...</div>
      </div>
    );
  }

  if (!session && authStatus) {
    return (
      <AuthScreen
        authStatus={authStatus}
        onAuthenticated={(newSession) => {
          setSession(newSession);
          setSelectedTeamId(newSession.user.teamId ?? '');
        }}
      />
    );
  }

  if (!db || !storageStatus || !effectivePerm) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-700">
          {errorBanner ?? 'Cargando datos desde el repositorio...'}
        </div>
      </div>
    );
  }

  const canEditSchedule = effectiveRole === 'admin' || effectivePerm.capabilities.canEditSchedule;
  const canEditGoals = effectiveRole === 'admin' || effectivePerm.capabilities.canEditGoals;
  const canEditActualSales =
    effectiveRole === 'admin' ||
    effectivePerm.capabilities.canEditActualSales ||
    effectivePerm.capabilities.canEditGoals;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            aria-label="Abrir menú"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            {db.settings?.logoUrl && (
              <img
                src={db.settings.logoUrl}
                alt={db.settings.title}
                referrerPolicy="no-referrer"
                className="h-8 w-auto max-w-[110px] object-contain shrink-0"
              />
            )}
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              {db.settings?.title || 'TurnoMeta'}
            </span>
          </div>
        </div>

        <nav className="hidden xl:flex items-center gap-6 text-sm font-medium text-slate-600">
          {visibleNavItems.slice(0, 4).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveModule(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeModule === item.id
                  ? 'text-blue-700 font-semibold underline underline-offset-8 decoration-2'
                  : 'hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => fetchBootstrap(true)}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Sincronizando...' : 'Actualizar datos'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-w-0">
        {/* Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-14 left-0 z-40 block' : 'hidden'
          } lg:static lg:block w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between`}
        >
          <div className="p-4 space-y-6">
            <div>
              <div className="px-3 mb-2 text-xs font-semibold text-slate-500">
                Módulos disponibles
              </div>
              <div className="space-y-1">
                {visibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveModule(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-blue-50 text-blue-800 font-semibold'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Admin Role Preview Switcher */}
            {session?.user.role === 'admin' && (
              <div className="pt-4 border-t border-slate-200">
                <label
                  htmlFor="role-preview"
                  className="block px-1 mb-1.5 text-xs font-semibold text-slate-600"
                >
                  Previsualizar como perfil
                </label>
                <select
                  id="role-preview"
                  value={previewRole ?? 'admin'}
                  onChange={(e) => {
                    const val = e.target.value as Role;
                    setPreviewRole(val === 'admin' ? null : val);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  <option value="admin">Administrador (Real)</option>
                  <option value="jefe_ventas">Jefe de Ventas</option>
                  <option value="supervisor_ventas">Supervisor de Ventas</option>
                  <option value="asesor_ventas">Asesor de Ventas</option>
                </select>
              </div>
            )}
          </div>

          {/* Account & Storage Footer */}
          <div className="p-4 border-t border-slate-200 space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-900 truncate">
                {session?.user.name}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {ROLE_LABELS[effectiveRole]}
                {previewRole ? ' (Vista previa)' : ''}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {storageStatus.mode === 'github' ? 'GitHub API' : 'Local /data'} ·{' '}
                {new Date(storageStatus.lastSyncedAt).toLocaleTimeString('es-PE', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1440px]">
          {/* Workspace Toolbar & Filters */}
          <div className="mb-6 pb-5 border-b border-slate-200 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500">
                <span>{currentTeam?.name ?? 'Operación Comercial'}</span>
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">{selectedMonth}</span>
                {analytics && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">{analytics.grandTotalVisits} visitas</span>
                  </>
                )}
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
                {visibleNavItems.find((i) => i.id === activeModule)?.label ??
                  NAV_ITEMS.find((i) => i.id === activeModule)?.label}
              </h1>
            </div>

            {['schedule', 'goals', 'rest_compliance'].includes(activeModule) && (
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label htmlFor="filter-month" className="block text-[11px] font-medium text-slate-500 mb-1">
                    Mes
                  </label>
                  <input
                    id="filter-month"
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="filter-team" className="block text-[11px] font-medium text-slate-500 mb-1">
                    Team
                  </label>
                  <select
                    id="filter-team"
                    value={selectedTeamId}
                    onChange={(e) => {
                      setSelectedTeamId(e.target.value);
                      setSelectedProjectId('all');
                      setSelectedAdvisorId('all');
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {activeTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                {activeModule !== 'rest_compliance' && (
                  <div>
                    <label htmlFor="filter-project" className="block text-[11px] font-medium text-slate-500 mb-1">
                      Proyecto
                    </label>
                    <select
                      id="filter-project"
                      value={selectedProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="all">Todos los proyectos</option>
                      {teamProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="filter-advisor" className="block text-[11px] font-medium text-slate-500 mb-1">
                    Asesor
                  </label>
                  <select
                    id="filter-advisor"
                    value={selectedAdvisorId}
                    onChange={(e) => setSelectedAdvisorId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="all">Todos los asesores</option>
                    {teamAdvisors.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.shortName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {errorBanner && (
            <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{errorBanner}</span>
            </div>
          )}

          {/* Global Alert Summary Strip on operational tabs */}
          {analytics &&
            analytics.alerts.length > 0 &&
            (activeModule === 'schedule' || activeModule === 'goals') &&
            effectivePerm.modules.rest_compliance && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                <div className="flex items-center gap-2.5 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Hay <strong>{analytics.alerts.length} alerta(s)</strong> de descansos semanales o feriados pendientes de compensar en {selectedMonth}.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModule('rest_compliance')}
                  className="text-xs font-semibold text-amber-900 underline underline-offset-4 hover:text-amber-700 cursor-pointer whitespace-nowrap"
                >
                  Revisar descansos y compensaciones
                </button>
              </div>
            )}

          {activeModule === 'schedule' && analytics && (
            <ScheduleMatrixView
              analytics={analytics}
              team={currentTeam}
              projects={teamProjects}
              advisors={teamAdvisors}
              selectedAdvisorFilter={selectedAdvisorId}
              selectedProjectFilter={selectedProjectId}
              canEdit={canEditSchedule}
              simpleView={effectiveRole === 'asesor_ventas'}
              onSaveShift={async (payload) => {
                const res = await api.upsertShift(payload);
                setDb((prev) => (prev ? { ...prev, schedules: res.schedules } : prev));
                setStorageStatus(res.status);
              }}
              onSaveRestOverride={async (payload) => {
                const res = await api.setRestOverride(payload);
                setDb((prev) => (prev ? { ...prev, schedules: res.schedules } : prev));
                setStorageStatus(res.status);
              }}
            />
          )}

          {activeModule === 'goals' && analytics && (
            <GoalsDashboardView
              analytics={analytics}
              team={currentTeam}
              projects={teamProjects}
              goals={db.goals}
              selectedAdvisorFilter={selectedAdvisorId}
              selectedProjectFilter={selectedProjectId}
              canEditGoals={canEditGoals}
              canEditActualSales={canEditActualSales}
              simpleView={effectiveRole === 'asesor_ventas'}
              onSaveGoals={async (payload) => {
                const res = await api.saveGoals(payload);
                setDb((prev) => (prev ? { ...prev, goals: res.goals } : prev));
                setStorageStatus(res.status);
              }}
            />
          )}

          {activeModule === 'rest_compliance' && analytics && (
            <RestComplianceView
              analytics={analytics}
              team={currentTeam}
              selectedAdvisorFilter={selectedAdvisorId}
              canEdit={canEditSchedule}
              onSaveRestOverride={async (payload) => {
                const res = await api.setRestOverride(payload);
                setDb((prev) => (prev ? { ...prev, schedules: res.schedules } : prev));
                setStorageStatus(res.status);
              }}
            />
          )}

          {(activeModule === 'team_admin' ||
            activeModule === 'holidays_admin' ||
            activeModule === 'permissions_admin' ||
            activeModule === 'platform_settings' ||
            activeModule === 'github_deploy') && (
            <AdminConsoleView
              section={activeModule}
              data={db}
              storageStatus={storageStatus}
              onCreateUser={async (body) => {
                const res = await api.createUser(body);
                setDb((prev) => (prev ? { ...prev, users: res.users } : prev));
                setStorageStatus(res.status);
              }}
              onUpdateUser={async (id, body) => {
                const res = await api.updateUser(id, body);
                setDb((prev) => (prev ? { ...prev, users: res.users } : prev));
                setStorageStatus(res.status);
              }}
              onDeleteUser={async (id) => {
                const res = await api.deleteUser(id);
                setDb((prev) => (prev ? { ...prev, users: res.users } : prev));
                setStorageStatus(res.status);
              }}
              onCreateTeam={async (body) => {
                const res = await api.createTeam(body);
                setDb((prev) => (prev ? { ...prev, teams: res.teams } : prev));
                setStorageStatus(res.status);
              }}
              onUpdateTeam={async (id, body) => {
                const res = await api.updateTeam(id, body);
                setDb((prev) => (prev ? { ...prev, teams: res.teams } : prev));
                setStorageStatus(res.status);
              }}
              onDeleteTeam={async (id) => {
                const res = await api.deleteTeam(id);
                setDb((prev) => (prev ? { ...prev, teams: res.teams } : prev));
                setStorageStatus(res.status);
              }}
              onCreateProject={async (body) => {
                const res = await api.createProject(body);
                setDb((prev) => (prev ? { ...prev, projects: res.projects } : prev));
                setStorageStatus(res.status);
              }}
              onUpdateProject={async (id, body) => {
                const res = await api.updateProject(id, body);
                setDb((prev) => (prev ? { ...prev, projects: res.projects } : prev));
                setStorageStatus(res.status);
              }}
              onDeleteProject={async (id) => {
                const res = await api.deleteProject(id);
                setDb((prev) => (prev ? { ...prev, projects: res.projects } : prev));
                setStorageStatus(res.status);
              }}
              onCreateHoliday={async (body) => {
                const res = await api.createHoliday(body);
                setDb((prev) => (prev ? { ...prev, holidays: res.holidays } : prev));
                setStorageStatus(res.status);
              }}
              onUpdateHoliday={async (id, body) => {
                const res = await api.updateHoliday(id, body);
                setDb((prev) => (prev ? { ...prev, holidays: res.holidays } : prev));
                setStorageStatus(res.status);
              }}
              onDeleteHoliday={async (id) => {
                const res = await api.deleteHoliday(id);
                setDb((prev) => (prev ? { ...prev, holidays: res.holidays } : prev));
                setStorageStatus(res.status);
              }}
              onUpdatePermissions={async (body) => {
                const res = await api.updatePermissions(body);
                setDb((prev) => (prev ? { ...prev, permissions: res.permissions } : prev));
                setStorageStatus(res.status);
              }}
              onUpdateSettings={async (body) => {
                const res = await api.updateSettings(body);
                setDb((prev) => (prev ? { ...prev, settings: res.settings } : prev));
                setAuthStatus((prev) =>
                  prev
                    ? { ...prev, platformTitle: res.settings.title, logoUrl: res.settings.logoUrl }
                    : prev,
                );
                setStorageStatus(res.status);
              }}
              onSyncToGithub={async () => {
                const res = await api.syncToGithub();
                setStorageStatus(res.status);
                return { syncedFiles: res.syncedFiles };
              }}
            />
          )}

          <footer className="mt-10 pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
            {db.settings?.footerText || 'Desarrollado por G. I.'}
          </footer>
        </main>
      </div>
    </div>
  );
}
