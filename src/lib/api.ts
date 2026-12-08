import type {
  AuthSession,
  AuthStatusResponse,
  DatabasePayload,
  GoalsData,
  HolidayRecord,
  PermissionsData,
  PlatformSettings,
  ProjectRecord,
  PublicUser,
  Role,
  SchedulesData,
  StorageStatus,
  TeamRecord,
} from '../types.ts';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { error: text };
  }

  if (!res.ok) {
    const errMsg = (parsed as { error?: string }).error || `Error HTTP ${res.status}`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return parsed as T;
}

export const api = {
  getAuthStatus: () => apiRequest<AuthStatusResponse>('/api/auth/status'),
  claimAdmin: (username: string, name: string, password: string) =>
    apiRequest<AuthSession>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ username, name, password }),
    }),
  setupFirstPassword: (userId: string, password: string) =>
    apiRequest<AuthSession>('/api/auth/setup-first-password', {
      method: 'POST',
      body: JSON.stringify({ userId, password }),
    }),
  login: (userIdOrUsername: { userId?: string; username?: string }, password: string) =>
    apiRequest<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ ...userIdOrUsername, password }),
    }),
  advisorAccess: () =>
    apiRequest<AuthSession>('/api/auth/advisor-access', {
      method: 'POST',
    }),
  getBootstrap: (force = false) =>
    apiRequest<{ data: DatabasePayload; status: StorageStatus }>(`/api/bootstrap${force ? '?force=1' : ''}`),
  syncToGithub: () =>
    apiRequest<{ syncedFiles: string[]; status: StorageStatus }>('/api/storage/sync-github', {
      method: 'POST',
    }),
  upsertShift: (body: { date: string; teamId: string; projectId: string; advisorIds: string[]; notes?: string }) =>
    apiRequest<{ schedules: SchedulesData; status: StorageStatus }>('/api/schedules/shift', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  setRestOverride: (body: {
    date: string;
    teamId: string;
    advisorId: string;
    type: 'descanso' | 'compensatorio' | 'none';
    holidayRefDate?: string;
  }) =>
    apiRequest<{ schedules: SchedulesData; status: StorageStatus }>('/api/schedules/rest-override', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  saveGoals: (body: {
    month: string;
    teamId: string;
    projectGoals?: Array<{ projectId: string; targetSales: number; actualSales?: number }>;
    advisorActuals?: Array<{ advisorId: string; projectId: string; actualSales: number }>;
  }) =>
    apiRequest<{ goals: GoalsData; status: StorageStatus }>('/api/goals', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  createUser: (body: Partial<PublicUser> & { password?: string }) =>
    apiRequest<{ users: PublicUser[]; status: StorageStatus }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateUser: (id: string, body: Partial<PublicUser> & { password?: string }) =>
    apiRequest<{ users: PublicUser[]; status: StorageStatus }>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteUser: (id: string) =>
    apiRequest<{ users: PublicUser[]; status: StorageStatus }>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createTeam: (body: Partial<TeamRecord>) =>
    apiRequest<{ teams: TeamRecord[]; status: StorageStatus }>('/api/teams', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateTeam: (id: string, body: Partial<TeamRecord>) =>
    apiRequest<{ teams: TeamRecord[]; status: StorageStatus }>(`/api/teams/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteTeam: (id: string) =>
    apiRequest<{ teams: TeamRecord[]; status: StorageStatus }>(`/api/teams/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createProject: (body: Partial<ProjectRecord>) =>
    apiRequest<{ projects: ProjectRecord[]; status: StorageStatus }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateProject: (id: string, body: Partial<ProjectRecord>) =>
    apiRequest<{ projects: ProjectRecord[]; status: StorageStatus }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteProject: (id: string) =>
    apiRequest<{ projects: ProjectRecord[]; status: StorageStatus }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  createHoliday: (body: Partial<HolidayRecord>) =>
    apiRequest<{ holidays: HolidayRecord[]; status: StorageStatus }>('/api/holidays', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateHoliday: (id: string, body: Partial<HolidayRecord>) =>
    apiRequest<{ holidays: HolidayRecord[]; status: StorageStatus }>(`/api/holidays/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteHoliday: (id: string) =>
    apiRequest<{ holidays: HolidayRecord[]; status: StorageStatus }>(`/api/holidays/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  updatePermissions: (body: PermissionsData) =>
    apiRequest<{ permissions: PermissionsData; status: StorageStatus }>('/api/permissions', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  updateSettings: (body: { title: string; logoUrl: string }) =>
    apiRequest<{ settings: PlatformSettings; status: StorageStatus }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador',
  jefe_ventas: 'Jefe de Ventas',
  supervisor_ventas: 'Supervisor de Ventas',
  asesor_ventas: 'Asesor de Ventas',
};
