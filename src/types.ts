export type Role = 'admin' | 'jefe_ventas' | 'supervisor_ventas' | 'asesor_ventas';

export type AppModuleId =
  | 'schedule'
  | 'goals'
  | 'rest_compliance'
  | 'team_admin'
  | 'holidays_admin'
  | 'permissions_admin'
  | 'platform_settings'
  | 'github_deploy';

export interface UserRecord {
  id: string;
  username: string;
  name: string;
  shortName: string;
  role: Role;
  teamId: string | null;
  active: boolean;
  isSharedAccess?: boolean;
  passwordHash?: string;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<UserRecord, 'passwordHash'> & {
  hasPassword?: boolean;
};

export interface PlatformSettings {
  title: string;
  logoUrl: string;
  footerText: string;
  updatedAt: string;
  updatedBy: string;
}

export interface TeamRecord {
  id: string;
  name: string;
  managerUserId: string | null;
  supervisorUserId: string | null;
  active: boolean;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  teamId: string;
  code: string;
  active: boolean;
  createdAt: string;
}

export interface ShiftAssignment {
  id: string;
  date: string; // YYYY-MM-DD
  teamId: string;
  projectId: string;
  advisorIds: string[];
  notes?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AdvisorDayOverride {
  id: string;
  date: string; // YYYY-MM-DD
  teamId: string;
  advisorId: string;
  type: 'descanso' | 'compensatorio';
  holidayRefDate?: string;
  updatedAt: string;
}

export interface MonthScheduleBucket {
  shifts: ShiftAssignment[];
  restOverrides: AdvisorDayOverride[];
}

export interface SchedulesData {
  months: Record<string, MonthScheduleBucket>;
}

export interface ProjectGoalEntry {
  projectId: string;
  targetSales: number;
  actualSales: number;
}

export interface AdvisorActualSales {
  advisorId: string;
  projectId: string;
  actualSales: number;
}

export interface MonthTeamGoals {
  month: string; // YYYY-MM
  teamId: string;
  projectGoals: ProjectGoalEntry[];
  advisorActuals: AdvisorActualSales[];
  updatedAt: string;
  updatedBy: string;
}

export interface GoalsData {
  entries: MonthTeamGoals[];
}

export interface HolidayRecord {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  active: boolean;
  scopeTeamIds: string[]; // empty = all teams
}

export interface RoleCapabilities {
  canEditSchedule: boolean;
  canEditGoals: boolean;
  canEditActualSales: boolean;
  canManageCatalogs: boolean;
  canManagePermissions: boolean;
  allTeamsScope: boolean;
}

export interface RolePermissionConfig {
  modules: Record<AppModuleId, boolean>;
  capabilities: RoleCapabilities;
}

export type PermissionsData = Record<Role, RolePermissionConfig>;

export interface DatabasePayload {
  users: PublicUser[];
  teams: TeamRecord[];
  projects: ProjectRecord[];
  schedules: SchedulesData;
  goals: GoalsData;
  holidays: HolidayRecord[];
  permissions: PermissionsData;
  settings: PlatformSettings;
}

export interface StorageStatus {
  mode: 'github' | 'local';
  githubConfigured: boolean;
  owner: string | null;
  repo: string | null;
  branch: string;
  lastSyncedAt: string;
  fileShas: Record<string, string>;
  version: number;
}

export interface AuthSession {
  token: string;
  user: PublicUser;
}

export interface LoginUserOption {
  id: string;
  username: string;
  name: string;
  role: Role;
  teamId: string | null;
  requiresPassword: boolean;
  needsPasswordSetup: boolean;
  isSharedAccess: boolean;
}

export interface AuthStatusResponse {
  requiresAdminClaim: boolean;
  envAdminConfigured: boolean;
  storageMode: 'github' | 'local';
  platformTitle: string;
  logoUrl: string;
  footerText: string;
  loginUsers: LoginUserOption[];
}
