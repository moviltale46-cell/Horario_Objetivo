import React, { useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  Power,
  Edit2,
  Save,
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  GitBranch,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Upload,
} from 'lucide-react';
import { ROLE_LABELS } from '../lib/api.ts';
import type {
  AppModuleId,
  DatabasePayload,
  HolidayRecord,
  PermissionsData,
  PlatformSettings,
  ProjectRecord,
  PublicUser,
  Role,
  RoleCapabilities,
  StorageStatus,
  TeamRecord,
} from '../types.ts';

interface AdminConsoleViewProps {
  section: 'team_admin' | 'holidays_admin' | 'permissions_admin' | 'platform_settings' | 'github_deploy';
  data: DatabasePayload;
  storageStatus: StorageStatus;
  onCreateUser: (body: Partial<PublicUser> & { password?: string }) => Promise<void>;
  onUpdateUser: (id: string, body: Partial<PublicUser> & { password?: string }) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
  onCreateTeam: (body: Partial<TeamRecord>) => Promise<void>;
  onUpdateTeam: (id: string, body: Partial<TeamRecord>) => Promise<void>;
  onDeleteTeam: (id: string) => Promise<void>;
  onCreateProject: (body: Partial<ProjectRecord>) => Promise<void>;
  onUpdateProject: (id: string, body: Partial<ProjectRecord>) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onCreateHoliday: (body: Partial<HolidayRecord>) => Promise<void>;
  onUpdateHoliday: (id: string, body: Partial<HolidayRecord>) => Promise<void>;
  onDeleteHoliday: (id: string) => Promise<void>;
  onUpdatePermissions: (body: PermissionsData) => Promise<void>;
  onUpdateSettings: (body: { title: string; logoUrl: string }) => Promise<void>;
  onSyncToGithub: () => Promise<{ syncedFiles: string[] }>;
}

const MODULE_LABELS: Record<AppModuleId, string> = {
  schedule: 'Horario Mensual y Turnos',
  goals: 'Objetivos por Proyecto y Asesor',
  rest_compliance: 'Descansos, Domingos y Feriados',
  team_admin: 'Equipos, Usuarios y Proyectos',
  holidays_admin: 'Gestión de Feriados',
  permissions_admin: 'Permisos por Perfil',
  platform_settings: 'Marca y Logo',
  github_deploy: 'GitHub API y Despliegue',
};

const CAPABILITY_LABELS: Record<keyof RoleCapabilities, string> = {
  canEditSchedule: 'Asignar / editar turnos y descansos',
  canEditGoals: 'Editar objetivo de ventas por proyecto',
  canEditActualSales: 'Registrar ventas logradas (avance)',
  canManageCatalogs: 'Administrar teams, usuarios, proyectos y feriados',
  canManagePermissions: 'Configurar permisos por perfil',
  allTeamsScope: 'Acceso a todos los teams (sin restricción)',
};

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  section,
  data,
  storageStatus,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onCreateTeam,
  onUpdateTeam,
  onDeleteTeam,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onCreateHoliday,
  onUpdateHoliday,
  onDeleteHoliday,
  onUpdatePermissions,
  onUpdateSettings,
  onSyncToGithub,
}) => {
  const [tab, setTab] = useState<'users' | 'teams' | 'projects'>('users');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [lastSavedCredential, setLastSavedCredential] = useState<{
    name: string;
    username: string;
    password: string;
  } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  // Platform settings draft
  const [settingsTitle, setSettingsTitle] = useState(data.settings?.title ?? 'TurnoMeta');
  const [settingsLogoUrl, setSettingsLogoUrl] = useState(data.settings?.logoUrl ?? '');

  // User modal state
  const [userModal, setUserModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    name: string;
    shortName: string;
    username: string;
    role: Role;
    teamId: string;
    active: boolean;
    password: string;
  } | null>(null);

  // Team modal state
  const [teamModal, setTeamModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    name: string;
    managerUserId: string;
    supervisorUserId: string;
    active: boolean;
  } | null>(null);

  // Project modal state
  const [projectModal, setProjectModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    name: string;
    teamId: string;
    code: string;
    active: boolean;
  } | null>(null);

  // Holiday form state
  const [holidayForm, setHolidayForm] = useState({ date: '', name: '' });
  const [saving, setSaving] = useState(false);

  // Permissions draft state
  const [permDraft, setPermDraft] = useState<PermissionsData>(data.permissions);

  useEffect(() => {
    setPermDraft(data.permissions);
  }, [data.permissions]);

  useEffect(() => {
    if (section === 'platform_settings') {
      setSettingsTitle(data.settings?.title ?? 'TurnoMeta');
      setSettingsLogoUrl(data.settings?.logoUrl ?? '');
    }
  }, [section, data.settings?.title, data.settings?.logoUrl]);

  const handleLogoFileUpload = (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setActionError('Selecciona una imagen PNG, JPG o WebP.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxH = 160;
        const scale = img.height > maxH ? maxH / img.height : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const outType = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        setSettingsLogoUrl(canvas.toDataURL(outType, 0.9));
        setActionError(null);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const runAction = async (fn: () => Promise<void>, successText?: string) => {
    setActionError(null);
    setActionSuccess(null);
    setSaving(true);
    try {
      await fn();
      if (successText) setActionSuccess(successText);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (section === 'team_admin') {
    const managers = data.users.filter((u) => u.role === 'jefe_ventas' || u.role === 'admin');
    const supervisors = data.users.filter((u) => u.role === 'supervisor_ventas' || u.role === 'admin');

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Usuarios y Asesores ({data.users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('teams')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'teams' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Teams ({data.teams.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('projects')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'projects' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Proyectos ({data.projects.length})
            </button>
          </div>

          {tab === 'users' && (
            <button
              type="button"
              onClick={() =>
                setUserModal({
                  mode: 'create',
                  name: '',
                  shortName: '',
                  username: '',
                  role: 'asesor_ventas',
                  teamId: data.teams[0]?.id ?? '',
                  active: true,
                  password: '',
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo usuario</span>
            </button>
          )}

          {tab === 'teams' && (
            <button
              type="button"
              onClick={() =>
                setTeamModal({
                  mode: 'create',
                  name: '',
                  managerUserId: '',
                  supervisorUserId: '',
                  active: true,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo team</span>
            </button>
          )}

          {tab === 'projects' && (
            <button
              type="button"
              onClick={() =>
                setProjectModal({
                  mode: 'create',
                  name: '',
                  teamId: data.teams[0]?.id ?? '',
                  code: '',
                  active: true,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo proyecto</span>
            </button>
          )}
        </div>

        {actionError && (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{actionError}</span>
          </div>
        )}
        {actionSuccess && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {lastSavedCredential && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-slate-900">
            <div className="space-y-0.5">
              <div className="font-semibold text-blue-950">
                Credencial asignada para {lastSavedCredential.name}
              </div>
              <div className="font-mono text-slate-700">
                Usuario: {lastSavedCredential.username} · Nombre: {lastSavedCredential.name} · Contraseña:{' '}
                <strong className="text-slate-950">{lastSavedCredential.password}</strong>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(
                    `Usuario: ${lastSavedCredential.username}\nNombre: ${lastSavedCredential.name}\nContraseña: ${lastSavedCredential.password}`,
                  );
                  setCopiedCred(true);
                  window.setTimeout(() => setCopiedCred(false), 2000);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-blue-300 bg-white text-xs font-medium text-blue-900 hover:bg-blue-100 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedCred ? 'Copiado' : 'Copiar'}</span>
              </button>
              <button
                type="button"
                onClick={() => setLastSavedCredential(null)}
                className="p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                aria-label="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[820px]">
                <thead>
                  <tr className="bg-slate-900 text-white text-xs font-semibold">
                    <th className="px-4 py-3 text-left">Usuario</th>
                    <th className="px-4 py-3 text-left">Nombre / Alias</th>
                    <th className="px-4 py-3 text-left">Perfil</th>
                    <th className="px-4 py-3 text-left">Team</th>
                    <th className="px-4 py-3 text-left">Acceso / Clave</th>
                    <th className="px-4 py-3 text-left">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {data.users.map((u) => {
                    const teamName = data.teams.find((t) => t.id === u.teamId)?.name ?? 'Global';
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-xs text-slate-700 font-mono">
                          {u.username || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{u.name}</div>
                          <div className="text-xs text-slate-500">Alias: {u.shortName}</div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800">
                          {ROLE_LABELS[u.role]}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">{teamName}</td>
                        <td className="px-4 py-3 text-xs">
                          {u.role === 'asesor_ventas' ? (
                            <span className="text-slate-600">Sin contraseña (acceso único)</span>
                          ) : u.hasPassword ? (
                            <span className="text-emerald-700 font-medium">Contraseña activa</span>
                          ) : (
                            <span className="text-amber-700 font-medium">Pendiente primer ingreso</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span className={u.active ? 'text-emerald-700' : 'text-slate-400'}>
                            {u.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowUserPassword(false);
                                setUserModal({
                                  mode: 'edit',
                                  id: u.id,
                                  name: u.name,
                                  shortName: u.shortName,
                                  username: u.username ?? '',
                                  role: u.role,
                                  teamId: u.teamId ?? '',
                                  active: u.active,
                                  password: '',
                                });
                              }}
                              title="Editar usuario y contraseña"
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () => onUpdateUser(u.id, { active: !u.active }),
                                  `Usuario ${u.active ? 'desactivado' : 'activado'} correctamente.`,
                                )
                              }
                              title={u.active ? 'Desactivar' : 'Activar'}
                              className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction(() => onDeleteUser(u.id), 'Usuario eliminado.')
                              }
                              title="Eliminar usuario"
                              className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'teams' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-slate-900 text-white text-xs font-semibold">
                    <th className="px-4 py-3 text-left">Nombre del Team</th>
                    <th className="px-4 py-3 text-left">Jefe de Ventas</th>
                    <th className="px-4 py-3 text-left">Supervisor</th>
                    <th className="px-4 py-3 text-left">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {data.teams.map((t) => {
                    const mgr = data.users.find((u) => u.id === t.managerUserId);
                    const sup = data.users.find((u) => u.id === t.supervisorUserId);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">{t.name}</td>
                        <td className="px-4 py-3 text-xs text-slate-700">{mgr?.name ?? 'Sin asignar'}</td>
                        <td className="px-4 py-3 text-xs text-slate-700">{sup?.name ?? 'Sin asignar'}</td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span className={t.active ? 'text-emerald-700' : 'text-slate-400'}>
                            {t.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setTeamModal({
                                  mode: 'edit',
                                  id: t.id,
                                  name: t.name,
                                  managerUserId: t.managerUserId ?? '',
                                  supervisorUserId: t.supervisorUserId ?? '',
                                  active: t.active,
                                })
                              }
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () => onUpdateTeam(t.id, { active: !t.active }),
                                  `Team ${t.active ? 'desactivado' : 'activado'}.`,
                                )
                              }
                              className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => runAction(() => onDeleteTeam(t.id), 'Team eliminado.')}
                              className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'projects' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[640px]">
                <thead>
                  <tr className="bg-slate-900 text-white text-xs font-semibold">
                    <th className="px-4 py-3 text-left">Proyecto</th>
                    <th className="px-4 py-3 text-left">Código</th>
                    <th className="px-4 py-3 text-left">Team Asignado</th>
                    <th className="px-4 py-3 text-left">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {data.projects.map((p) => {
                    const teamName = data.teams.find((t) => t.id === p.teamId)?.name ?? p.teamId;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">{p.name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.code}</td>
                        <td className="px-4 py-3 text-xs text-slate-700">{teamName}</td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span className={p.active ? 'text-emerald-700' : 'text-slate-400'}>
                            {p.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setProjectModal({
                                  mode: 'edit',
                                  id: p.id,
                                  name: p.name,
                                  teamId: p.teamId,
                                  code: p.code,
                                  active: p.active,
                                })
                              }
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () => onUpdateProject(p.id, { active: !p.active }),
                                  `Proyecto ${p.active ? 'desactivado' : 'activado'}.`,
                                )
                              }
                              className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction(() => onDeleteProject(p.id), 'Proyecto eliminado.')
                              }
                              className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* User Modal */}
        {userModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(async () => {
                  const requiresCredentials = userModal.role !== 'asesor_ventas';
                  const payload: Partial<PublicUser> & { password?: string } = {
                    name: userModal.name,
                    shortName: userModal.shortName,
                    username: requiresCredentials ? userModal.username.trim() : '',
                    role: userModal.role,
                    teamId: userModal.teamId || null,
                    active: userModal.active,
                  };
                  const enteredPassword = userModal.password;
                  if (requiresCredentials && enteredPassword.length > 0) {
                    payload.password = enteredPassword;
                  }
                  if (userModal.mode === 'create') {
                    await onCreateUser(payload);
                  } else if (userModal.id) {
                    await onUpdateUser(userModal.id, payload);
                  }
                  if (requiresCredentials && enteredPassword.length > 0) {
                    setLastSavedCredential({
                      name: userModal.name,
                      username: userModal.username.trim(),
                      password: enteredPassword,
                    });
                  }
                  setUserModal(null);
                }, 'Usuario guardado.');
              }}
              className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden"
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
                <h3 className="font-display text-base font-bold text-slate-900">
                  {userModal.mode === 'create' ? 'Crear Usuario' : 'Editar Usuario'}
                </h3>
                <button
                  type="button"
                  onClick={() => setUserModal(null)}
                  className="p-1.5 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nombre completo</label>
                  <input
                    required
                    value={userModal.name}
                    onChange={(e) => setUserModal({ ...userModal, name: e.target.value })}
                    placeholder="Ej. Pancho López"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Alias en horario</label>
                    <input
                      required
                      value={userModal.shortName}
                      onChange={(e) => setUserModal({ ...userModal, shortName: e.target.value })}
                      placeholder="Ej. Carlos C."
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Perfil</label>
                    <select
                      value={userModal.role}
                      onChange={(e) => setUserModal({ ...userModal, role: e.target.value as Role })}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {(['admin', 'jefe_ventas', 'supervisor_ventas', 'asesor_ventas'] as Role[]).map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Team asignado</label>
                  <select
                    value={userModal.teamId}
                    onChange={(e) => setUserModal({ ...userModal, teamId: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Global / Sin team</option>
                    {data.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                {userModal.role === 'asesor_ventas' ? (
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                    Los asesores de ventas no requieren usuario ni contraseña individual; consultan el horario y objetivos con el acceso único.
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Usuario</label>
                      <input
                        type="text"
                        required
                        value={userModal.username}
                        onChange={(e) => setUserModal({ ...userModal, username: e.target.value })}
                        placeholder="Ej. pancho, lucia, admin"
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                        <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                        <span>
                          {userModal.mode === 'create'
                            ? 'Contraseña inicial (opcional)'
                            : 'Nueva contraseña (opcional, cualquier dígito/longitud)'}
                        </span>
                      </label>
                      <div className="relative">
                        <input
                          type={showUserPassword ? 'text' : 'password'}
                          value={userModal.password}
                          onChange={(e) => setUserModal({ ...userModal, password: e.target.value })}
                          placeholder={
                            userModal.mode === 'edit'
                              ? 'Dejar vacío para conservar la actual'
                              : 'Vacío = el usuario la crea al ingresar por primera vez'
                          }
                          className="w-full rounded-md border border-slate-300 pl-3 pr-10 py-2 text-sm font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowUserPassword(!showUserPassword)}
                          aria-label={showUserPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                          className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showUserPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setUserModal(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar usuario'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Team Modal */}
        {teamModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(async () => {
                  const payload = {
                    name: teamModal.name,
                    managerUserId: teamModal.managerUserId || null,
                    supervisorUserId: teamModal.supervisorUserId || null,
                    active: teamModal.active,
                  };
                  if (teamModal.mode === 'create') {
                    await onCreateTeam(payload);
                  } else if (teamModal.id) {
                    await onUpdateTeam(teamModal.id, payload);
                  }
                  setTeamModal(null);
                }, 'Team guardado.');
              }}
              className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
                <h3 className="font-display text-base font-bold text-slate-900">
                  {teamModal.mode === 'create' ? 'Crear Team' : 'Editar Team'}
                </h3>
                <button
                  type="button"
                  onClick={() => setTeamModal(null)}
                  className="p-1.5 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nombre del Team</label>
                  <input
                    required
                    value={teamModal.name}
                    onChange={(e) => setTeamModal({ ...teamModal, name: e.target.value })}
                    placeholder="Ej. TEAM NORTE"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jefe de Ventas</label>
                  <select
                    value={teamModal.managerUserId}
                    onChange={(e) => setTeamModal({ ...teamModal, managerUserId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Sin asignar</option>
                    {managers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Supervisor de Ventas</label>
                  <select
                    value={teamModal.supervisorUserId}
                    onChange={(e) => setTeamModal({ ...teamModal, supervisorUserId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Sin asignar</option>
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setTeamModal(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar team'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Project Modal */}
        {projectModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(async () => {
                  const payload = {
                    name: projectModal.name,
                    teamId: projectModal.teamId,
                    code: projectModal.code,
                    active: projectModal.active,
                  };
                  if (projectModal.mode === 'create') {
                    await onCreateProject(payload);
                  } else if (projectModal.id) {
                    await onUpdateProject(projectModal.id, payload);
                  }
                  setProjectModal(null);
                }, 'Proyecto guardado.');
              }}
              className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
                <h3 className="font-display text-base font-bold text-slate-900">
                  {projectModal.mode === 'create' ? 'Crear Proyecto' : 'Editar Proyecto'}
                </h3>
                <button
                  type="button"
                  onClick={() => setProjectModal(null)}
                  className="p-1.5 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nombre del Proyecto</label>
                  <input
                    required
                    value={projectModal.name}
                    onChange={(e) => setProjectModal({ ...projectModal, name: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Código</label>
                    <input
                      value={projectModal.code}
                      onChange={(e) => setProjectModal({ ...projectModal, code: e.target.value })}
                      placeholder="LBQ"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Team</label>
                    <select
                      required
                      value={projectModal.teamId}
                      onChange={(e) => setProjectModal({ ...projectModal, teamId: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {data.teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setProjectModal(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar proyecto'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (section === 'holidays_admin') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(async () => {
              await onCreateHoliday({ date: holidayForm.date, name: holidayForm.name, active: true, scopeTeamIds: [] });
              setHolidayForm({ date: '', name: '' });
            }, 'Feriado agregado.');
          }}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end gap-4"
        >
          <div>
            <label htmlFor="hol-date" className="block text-xs font-medium text-slate-700 mb-1.5">
              Fecha del feriado
            </label>
            <input
              id="hol-date"
              type="date"
              required
              value={holidayForm.date}
              onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="hol-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Nombre del feriado
            </label>
            <input
              id="hol-name"
              type="text"
              required
              value={holidayForm.name}
              onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })}
              placeholder="Ej. Año Nuevo"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Agregar feriado</span>
          </button>
        </form>

        {actionError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            {actionError}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white text-xs font-semibold">
                <th className="px-4 py-3 text-left">Fecha</th>
                <th className="px-4 py-3 text-left">Nombre</th>
                <th className="px-4 py-3 text-left">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {data.holidays.map((h) => (
                <tr key={h.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono tabular-nums text-xs font-semibold text-slate-900">
                    {h.date}
                  </td>
                  <td className="px-4 py-3 text-slate-800">{h.name}</td>
                  <td className="px-4 py-3 text-xs font-semibold">
                    <span className={h.active ? 'text-emerald-700' : 'text-slate-400'}>
                      {h.active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => runAction(() => onUpdateHoliday(h.id, { active: !h.active }))}
                        className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => runAction(() => onDeleteHoliday(h.id))}
                        className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'permissions_admin') {
    const editableRoles: Role[] = ['jefe_ventas', 'supervisor_ventas', 'asesor_ventas'];

    const toggleModule = (role: Role, mod: AppModuleId) => {
      setPermDraft((prev) => ({
        ...prev,
        [role]: {
          ...prev[role],
          modules: {
            ...prev[role].modules,
            [mod]: !prev[role].modules[mod],
          },
        },
      }));
    };

    const toggleCap = (role: Role, cap: keyof RoleCapabilities) => {
      setPermDraft((prev) => ({
        ...prev,
        [role]: {
          ...prev[role],
          capabilities: {
            ...prev[role].capabilities,
            [cap]: !prev[role].capabilities[cap],
          },
        },
      }));
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Permisos y Vistas Configurables por Perfil
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Define qué módulos y acciones operativas tiene habilitado cada perfil en permissions.json
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              runAction(() => onUpdatePermissions(permDraft), 'Permisos actualizados en permissions.json.')
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Guardando...' : 'Guardar permisos'}</span>
          </button>
        </div>

        {actionSuccess && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            {actionSuccess}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-900 text-white text-xs font-semibold">
                  <th className="px-4 py-3 text-left">Módulo / Capacidad</th>
                  <th className="px-4 py-3 text-center">Administrador</th>
                  {editableRoles.map((r) => (
                    <th key={r} className="px-4 py-3 text-center">
                      {ROLE_LABELS[r]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {(Object.keys(MODULE_LABELS) as AppModuleId[]).map((mod) => (
                  <tr key={mod} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-800">
                      Vista: {MODULE_LABELS[mod]}
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-slate-500">Siempre activo</td>
                    {editableRoles.map((r) => (
                      <td key={r} className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={permDraft[r].modules[mod]}
                          onChange={() => toggleModule(r, mod)}
                          className="w-4 h-4 accent-blue-700 cursor-pointer"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                {(Object.keys(CAPABILITY_LABELS) as Array<keyof RoleCapabilities>).map((cap) => (
                  <tr key={cap} className="hover:bg-slate-50/70 bg-slate-50/40">
                    <td className="px-4 py-3 font-medium text-slate-800">
                      Acción: {CAPABILITY_LABELS[cap]}
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-slate-500">Siempre activo</td>
                    {editableRoles.map((r) => (
                      <td key={r} className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={permDraft[r].capabilities[cap]}
                          onChange={() => toggleCap(r, cap)}
                          className="w-4 h-4 accent-blue-700 cursor-pointer"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'platform_settings') {
    return (
      <div className="space-y-6 max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(
              () => onUpdateSettings({ title: settingsTitle.trim(), logoUrl: settingsLogoUrl.trim() }),
              'Título y logo actualizados en settings.json.',
            );
          }}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Identidad Visual de la Plataforma
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Personaliza el título mostrado en el encabezado y pestaña del navegador, además del logotipo corporativo.
            </p>
          </div>

          {actionError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {actionError}
            </div>
          )}
          {actionSuccess && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              {actionSuccess}
            </div>
          )}

          <div>
            <label htmlFor="platform-title" className="block text-xs font-medium text-slate-700 mb-1.5">
              Título de la plataforma
            </label>
            <input
              id="platform-title"
              type="text"
              required
              value={settingsTitle}
              onChange={(e) => setSettingsTitle(e.target.value)}
              placeholder="Ej. Gestión Comercial"
              className="w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-700">
              Logo corporativo (PNG, JPG o WebP)
            </label>

            <div className="flex flex-wrap items-center gap-4">
              <div className="h-14 w-36 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center px-2 overflow-hidden">
                {settingsLogoUrl ? (
                  <img
                    src={settingsLogoUrl}
                    alt="Vista previa de logo"
                    referrerPolicy="no-referrer"
                    className="max-h-11 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">Sin logo</span>
                )}
              </div>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Subir imagen</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleLogoFileUpload(e.target.files?.[0])}
                  className="hidden"
                />
              </label>

              {settingsLogoUrl && (
                <button
                  type="button"
                  onClick={() => setSettingsLogoUrl('')}
                  className="text-xs font-medium text-red-700 hover:text-red-900 underline underline-offset-4 cursor-pointer"
                >
                  Quitar logo
                </button>
              )}
            </div>

            <div>
              <label htmlFor="platform-logo-url" className="block text-[11px] text-slate-500 mb-1">
                O pega una URL directa (HTTPS)
              </label>
              <input
                id="platform-logo-url"
                type="text"
                value={settingsLogoUrl.startsWith('data:') ? '' : settingsLogoUrl}
                onChange={(e) => setSettingsLogoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono text-slate-800 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Guardando...' : 'Guardar configuración'}</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Section: github_deploy
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Conexión GitHub REST API y Control de SHA
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Modo actual:{' '}
              <span className="font-semibold text-slate-900">
                {storageStatus.mode === 'github'
                  ? `GitHub REST API (${storageStatus.owner}/${storageStatus.repo}@${storageStatus.branch})`
                  : 'Almacenamiento local /data/*.json (Modo Sandbox hasta configurar .env)'}
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={saving || !storageStatus.githubConfigured}
            onClick={() =>
              runAction(async () => {
                const res = await onSyncToGithub();
                setActionSuccess(`Sincronizados ${res.syncedFiles.length} archivos JSON en /data de GitHub.`);
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Inicializar / Sincronizar /data en GitHub</span>
          </button>
        </div>

        {actionError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            {actionSuccess}
          </div>
        )}

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="px-4 py-2.5 text-left">Archivo en /data</th>
                <th className="px-4 py-2.5 text-left">SHA vigente (concurrencia optimista)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono">
              {Object.entries(storageStatus.fileShas).map(([file, sha]) => (
                <tr key={file}>
                  <td className="px-4 py-2 text-slate-900 font-semibold">/data/{file}</td>
                  <td className="px-4 py-2 text-slate-600">{sha}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-slate-900 font-display font-bold text-sm">
            <GitBranch className="w-4 h-4 text-blue-700" />
            <span>Variables de entorno en el servidor (.env)</span>
          </div>
          <pre className="bg-slate-900 text-slate-100 rounded-lg p-4 text-xs font-mono overflow-x-auto leading-relaxed">
{`GITHUB_TOKEN=ghp_xxxxxxxxxxxxxxxxxxxx
GITHUB_OWNER=tu-usuario-o-organizacion
GITHUB_REPO=tu-repositorio-comercial
GITHUB_BRANCH=main
ADMIN_PASSCODE=opcional_clave_maestra`}
          </pre>
          <p className="text-xs text-slate-600 leading-relaxed">
            El token nunca viaja al navegador: todas las lecturas y escrituras se ejecutan en Express (/api/*) con reintentos automáticos ante conflictos SHA (HTTP 409/422).
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="font-display font-bold text-sm text-slate-900">
            Guía rápida de despliegue con GitHub
          </h3>
          <ol className="list-decimal list-inside space-y-2 text-xs text-slate-700 leading-relaxed">
            <li>Crea un repositorio privado en GitHub (ej. <span className="font-mono">comercial-db</span>) con rama <span className="font-mono">main</span> y una carpeta <span className="font-mono">/data</span>.</li>
            <li>Genera un Fine-grained Personal Access Token con permiso <span className="font-mono">Contents: Read and write</span> solo para ese repositorio.</li>
            <li>Configura <span className="font-mono">GITHUB_TOKEN</span>, <span className="font-mono">GITHUB_OWNER</span>, <span className="font-mono">GITHUB_REPO</span> y <span className="font-mono">GITHUB_BRANCH</span> en los Secrets de tu servidor.</li>
            <li>Presiona <strong>Inicializar / Sincronizar /data en GitHub</strong> para subir los 8 archivos JSON iniciales y comenzar a operar con refresco automático cada 12 segundos.</li>
          </ol>
        </div>
      </div>
    </div>
  );
};
