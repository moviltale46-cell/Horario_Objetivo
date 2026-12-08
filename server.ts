import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  hasAnyAdminPassword,
  hashPassword,
  signSessionToken,
  toPublicUser,
  verifyEnvAdminPasscode,
  verifyPassword,
  verifySessionToken,
} from './server/auth.ts';
import {
  getStorageStatus,
  mutateDataFile,
  readAllDatabase,
  readDataFile,
  syncLocalSeedToGithub,
} from './server/githubStore.ts';
import type {
  AppModuleId,
  GoalsData,
  HolidayRecord,
  PermissionsData,
  PlatformSettings,
  ProjectRecord,
  PublicUser,
  Role,
  SchedulesData,
  TeamRecord,
  UserRecord,
} from './src/types.ts';

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
  authPermissions?: PermissionsData[Role];
}

const VALID_ROLES: Role[] = ['admin', 'jefe_ventas', 'supervisor_ventas', 'asesor_ventas'];
const VALID_MODULES: AppModuleId[] = [
  'schedule',
  'goals',
  'rest_compliance',
  'team_admin',
  'holidays_admin',
  'permissions_admin',
  'platform_settings',
  'github_deploy',
];

function isSafeLogoUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('https://') || url.startsWith('http://')) {
    return true;
  }
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(url);
}

function isIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isYearMonth(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}$/.test(val);
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Sesión no válida o expirada. Inicia sesión nuevamente.' });
      return;
    }

    const [{ data: users }, { data: permissions }] = await Promise.all([
      readDataFile<UserRecord[]>('users.json'),
      readDataFile<PermissionsData>('permissions.json'),
    ]);

    const found = users.find((u) => u.id === session.userId && u.active);
    if (!found) {
      res.status(401).json({ error: 'Usuario inactivo o no encontrado.' });
      return;
    }

    req.authUser = toPublicUser(found);
    req.authPermissions = permissions[found.role];
    next();
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Solo el Administrador puede realizar esta acción.' });
    return;
  }
  next();
}

function canAccessTeam(user: PublicUser, perm: PermissionsData[Role], teamId: string): boolean {
  if (user.role === 'admin' || perm.capabilities.allTeamsScope) {
    return true;
  }
  return user.teamId === teamId;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Auth status (safe public info + active selectable login accounts)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const [{ data: users }, { data: settings }, status] = await Promise.all([
        readDataFile<UserRecord[]>('users.json'),
        readDataFile<PlatformSettings>('settings.json'),
        getStorageStatus(),
      ]);
      const envAdminConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
      const adminClaimed = hasAnyAdminPassword(users);
      const loginUsers = users
        .filter((u) => u.active && (u.role !== 'asesor_ventas' || u.isSharedAccess))
        .map((u) => {
          const requiresPassword = u.role !== 'asesor_ventas';
          const needsPasswordSetup =
            requiresPassword && !u.passwordHash && !(u.role === 'admin' && envAdminConfigured);
          return {
            id: u.id,
            username: u.username,
            name: u.name,
            role: u.role,
            teamId: u.teamId,
            requiresPassword,
            needsPasswordSetup,
            isSharedAccess: Boolean(u.isSharedAccess),
          };
        });

      res.json({
        requiresAdminClaim: !envAdminConfigured && !adminClaimed,
        envAdminConfigured,
        storageMode: status.mode,
        platformTitle: settings.title || 'TurnoMeta',
        logoUrl: settings.logoUrl || '',
        footerText: settings.footerText || 'Desarrollado por G. I.',
        loginUsers,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // One-time first-run password setup for any newly created user without passwordHash yet
  app.post('/api/auth/setup-first-password', async (req, res) => {
    try {
      const { userId, username, password } = req.body as {
        userId?: string;
        username?: string;
        password?: string;
      };
      if (typeof password !== 'string' || password.length === 0) {
        res.status(400).json({ error: 'Ingresa una contraseña para activar tu usuario.' });
        return;
      }
      if (!userId && !username?.trim()) {
        res.status(400).json({ error: 'Selecciona tu usuario de la lista.' });
        return;
      }

      const envAdminConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
      let activatedUser: PublicUser | null = null;

      await mutateDataFile<UserRecord[]>(
        'users.json',
        (users) => {
          const normUser = username?.trim().toLowerCase();
          const idx = users.findIndex(
            (u) =>
              u.active &&
              (userId ? u.id === userId : Boolean(u.username && u.username.toLowerCase() === normUser)),
          );
          if (idx === -1) {
            const err = new Error('Usuario no encontrado o desactivado.') as Error & { status?: number };
            err.status = 404;
            throw err;
          }
          const target = users[idx];
          if (target.role === 'asesor_ventas') {
            const err = new Error('El perfil Asesor de Ventas no requiere contraseña.') as Error & { status?: number };
            err.status = 400;
            throw err;
          }
          if (target.role === 'admin' && envAdminConfigured) {
            const err = new Error('ADMIN_PASSCODE ya está configurado en el servidor.') as Error & { status?: number };
            err.status = 409;
            throw err;
          }
          if (target.passwordHash) {
            const err = new Error('Este usuario ya tiene contraseña configurada. Inicia sesión con tu clave.') as Error & {
              status?: number;
            };
            err.status = 409;
            throw err;
          }

          const updated: UserRecord = {
            ...target,
            passwordHash: hashPassword(password),
            updatedAt: new Date().toISOString(),
          };
          users[idx] = updated;
          activatedUser = toPublicUser(updated);
          return users;
        },
        'security(auth): crear contraseña de primer ingreso',
      );

      if (!activatedUser) {
        res.status(500).json({ error: 'No se pudo configurar la contraseña.' });
        return;
      }

      const token = signSessionToken(activatedUser);
      res.json({ token, user: activatedUser });
    } catch (err) {
      res.status((err as { status?: number }).status ?? 500).json({ error: (err as Error).message });
    }
  });

  // One-time first-run Admin password claim
  app.post('/api/auth/claim-admin', async (req, res) => {
    try {
      const { password, username, name } = req.body as {
        password?: string;
        username?: string;
        name?: string;
      };
      if (process.env.ADMIN_PASSCODE?.trim()) {
        res.status(409).json({ error: 'ADMIN_PASSCODE ya está configurado en el servidor.' });
        return;
      }
      if (typeof password !== 'string' || password.length === 0) {
        res.status(400).json({ error: 'Ingresa una contraseña para el administrador.' });
        return;
      }

      let claimedUser: PublicUser | null = null;
      await mutateDataFile<UserRecord[]>(
        'users.json',
        (users) => {
          if (hasAnyAdminPassword(users)) {
            const err = new Error('La contraseña inicial del administrador ya fue reclamada.') as Error & { status?: number };
            err.status = 409;
            throw err;
          }
          const adminIdx = users.findIndex((u) => u.role === 'admin' && u.active);
          if (adminIdx === -1) {
            const err = new Error('No existe un usuario administrador activo en users.json.') as Error & { status?: number };
            err.status = 404;
            throw err;
          }
          const nextUsername =
            typeof username === 'string' && username.trim()
              ? username.trim().toLowerCase()
              : users[adminIdx].username || 'admin';
          const updated: UserRecord = {
            ...users[adminIdx],
            username: nextUsername,
            name: typeof name === 'string' && name.trim() ? name.trim() : users[adminIdx].name,
            passwordHash: hashPassword(password),
            updatedAt: new Date().toISOString(),
          };
          users[adminIdx] = updated;
          claimedUser = toPublicUser(updated);
          return users;
        },
        'security(auth): configurar credencial inicial de administrador',
      );

      if (!claimedUser) {
        res.status(500).json({ error: 'No se pudo inicializar el administrador.' });
        return;
      }

      const token = signSessionToken(claimedUser);
      res.json({ token, user: claimedUser });
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  // Standard user selection/username + password login
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { userId, username, password } = req.body as {
        userId?: string;
        username?: string;
        password?: string;
      };
      if (typeof password !== 'string' || !password || (!userId && (!username || !username.trim()))) {
        res.status(400).json({ error: 'Selecciona tu usuario e ingresa tu contraseña.' });
        return;
      }

      const normalizedUsername = (username ?? '').trim().toLowerCase();
      const { data: users } = await readDataFile<UserRecord[]>('users.json');
      const user = users.find(
        (u) =>
          u.active &&
          (userId
            ? u.id === userId
            : Boolean(u.username && u.username.toLowerCase() === normalizedUsername)),
      );
      if (!user) {
        res.status(401).json({ error: 'Usuario no encontrado o desactivado.' });
        return;
      }

      const isValidEnvAdmin = user.role === 'admin' && verifyEnvAdminPasscode(password);
      if (!user.passwordHash && !isValidEnvAdmin) {
        res.status(409).json({ error: 'Este usuario aún no tiene contraseña. Créala en primer ingreso.' });
        return;
      }
      const isValidUserHash = verifyPassword(password, user.passwordHash);

      if (!isValidEnvAdmin && !isValidUserHash) {
        res.status(401).json({ error: 'Contraseña incorrecta.' });
        return;
      }

      const publicUser = toPublicUser(user);
      const token = signSessionToken(publicUser);
      res.json({ token, user: publicUser });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Passwordless shared consultation access for Asesor de Ventas (read-only)
  app.post('/api/auth/advisor-access', async (_req, res) => {
    try {
      const { data: users } = await readDataFile<UserRecord[]>('users.json');
      const sharedUser =
        users.find((u) => u.active && u.role === 'asesor_ventas' && u.isSharedAccess) ??
        users.find((u) => u.active && u.role === 'asesor_ventas');

      if (!sharedUser) {
        res.status(403).json({ error: 'No hay acceso habilitado para Asesor de Ventas.' });
        return;
      }

      const publicUser = toPublicUser(sharedUser);
      const token = signSessionToken(publicUser);
      res.json({ token, user: publicUser });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // Bootstrap all data (for polling + initial load)
  app.get('/api/bootstrap', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const force = req.query.force === '1';
      const { payload, status } = await readAllDatabase(force);
      res.json({ data: payload, status });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/storage/status', requireAuth, async (_req, res) => {
    try {
      const status = await getStorageStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/storage/sync-github', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const result = await syncLocalSeedToGithub();
      const status = await getStorageStatus();
      res.json({ ...result, status });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Schedule: assign or update shift (supports shared shifts via advisorIds[])
  app.put('/api/schedules/shift', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const perm = req.authPermissions!;
      if (!perm.capabilities.canEditSchedule && user.role !== 'admin') {
        res.status(403).json({ error: 'Tu perfil no tiene permisos para editar horarios.' });
        return;
      }

      const { date, teamId, projectId, advisorIds, notes } = req.body as {
        date?: string;
        teamId?: string;
        projectId?: string;
        advisorIds?: string[];
        notes?: string;
      };

      if (!isIsoDate(date) || typeof teamId !== 'string' || typeof projectId !== 'string' || !Array.isArray(advisorIds)) {
        res.status(400).json({ error: 'Datos de turno inválidos.' });
        return;
      }
      if (!canAccessTeam(user, perm, teamId)) {
        res.status(403).json({ error: 'Solo puedes modificar turnos de tu propio team.' });
        return;
      }

      const month = date.slice(0, 7);
      const uniqueAdvisors = Array.from(new Set(advisorIds.filter((id) => typeof id === 'string' && id.trim())));

      const saved = await mutateDataFile<SchedulesData>(
        'schedules.json',
        (schedules) => {
          if (!schedules.months[month]) {
            schedules.months[month] = { shifts: [], restOverrides: [] };
          }
          const bucket = schedules.months[month];
          const existingIdx = bucket.shifts.findIndex(
            (s) => s.date === date && s.teamId === teamId && s.projectId === projectId,
          );

          if (uniqueAdvisors.length === 0) {
            if (existingIdx !== -1) {
              bucket.shifts.splice(existingIdx, 1);
            }
          } else {
            const nextShift = {
              id: existingIdx !== -1 ? bucket.shifts[existingIdx].id : makeId('shift'),
              date,
              teamId,
              projectId,
              advisorIds: uniqueAdvisors,
              notes: typeof notes === 'string' ? notes.trim() : undefined,
              updatedAt: new Date().toISOString(),
              updatedBy: user.id,
            };
            if (existingIdx !== -1) {
              bucket.shifts[existingIdx] = nextShift;
            } else {
              bucket.shifts.push(nextShift);
            }
          }

          // Remove any rest override on that date for newly scheduled advisors
          if (uniqueAdvisors.length > 0) {
            bucket.restOverrides = bucket.restOverrides.filter(
              (ro) => !(ro.date === date && ro.teamId === teamId && uniqueAdvisors.includes(ro.advisorId)),
            );
          }

          return schedules;
        },
        `feat(schedule): actualizar turno ${date} (${projectId})`,
      );

      res.json({ schedules: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Schedule: toggle or set explicit rest/compensatory override
  app.put('/api/schedules/rest-override', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const perm = req.authPermissions!;
      if (!perm.capabilities.canEditSchedule && user.role !== 'admin') {
        res.status(403).json({ error: 'Tu perfil no tiene permisos para editar descansos.' });
        return;
      }

      const { date, teamId, advisorId, type, holidayRefDate } = req.body as {
        date?: string;
        teamId?: string;
        advisorId?: string;
        type?: 'descanso' | 'compensatorio' | 'none';
        holidayRefDate?: string;
      };

      if (!isIsoDate(date) || typeof teamId !== 'string' || typeof advisorId !== 'string') {
        res.status(400).json({ error: 'Datos de descanso inválidos.' });
        return;
      }
      if (!canAccessTeam(user, perm, teamId)) {
        res.status(403).json({ error: 'Solo puedes modificar descansos de tu propio team.' });
        return;
      }

      const month = date.slice(0, 7);
      const saved = await mutateDataFile<SchedulesData>(
        'schedules.json',
        (schedules) => {
          if (!schedules.months[month]) {
            schedules.months[month] = { shifts: [], restOverrides: [] };
          }
          const bucket = schedules.months[month];
          bucket.restOverrides = bucket.restOverrides.filter(
            (ro) => !(ro.date === date && ro.teamId === teamId && ro.advisorId === advisorId),
          );

          if (type === 'descanso' || type === 'compensatorio') {
            bucket.restOverrides.push({
              id: makeId('ro'),
              date,
              teamId,
              advisorId,
              type,
              holidayRefDate: isIsoDate(holidayRefDate) ? holidayRefDate : undefined,
              updatedAt: new Date().toISOString(),
            });
          }
          return schedules;
        },
        `feat(rest): actualizar descanso ${type ?? 'none'} para ${advisorId} el ${date}`,
      );

      res.json({ schedules: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Goals: update monthly project targets and/or advisor actual sales
  app.put('/api/goals', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const perm = req.authPermissions!;
      const { month, teamId, projectGoals, advisorActuals } = req.body as {
        month?: string;
        teamId?: string;
        projectGoals?: Array<{ projectId: string; targetSales: number; actualSales?: number }>;
        advisorActuals?: Array<{ advisorId: string; projectId: string; actualSales: number }>;
      };

      if (!isYearMonth(month) || typeof teamId !== 'string') {
        res.status(400).json({ error: 'Mes o team inválido.' });
        return;
      }
      if (!canAccessTeam(user, perm, teamId)) {
        res.status(403).json({ error: 'Solo puedes modificar objetivos de tu propio team.' });
        return;
      }

      const canTargets = user.role === 'admin' || perm.capabilities.canEditGoals;
      const canActuals = user.role === 'admin' || perm.capabilities.canEditActualSales || perm.capabilities.canEditGoals;
      if (!canTargets && !canActuals) {
        res.status(403).json({ error: 'Tu perfil no tiene permisos para editar objetivos.' });
        return;
      }

      const saved = await mutateDataFile<GoalsData>(
        'goals.json',
        (goals) => {
          const idx = goals.entries.findIndex((e) => e.month === month && e.teamId === teamId);
          const current =
            idx !== -1
              ? goals.entries[idx]
              : {
                  month,
                  teamId,
                  projectGoals: [],
                  advisorActuals: [],
                  updatedAt: new Date().toISOString(),
                  updatedBy: user.id,
                };

          if (Array.isArray(projectGoals) && canTargets) {
            current.projectGoals = projectGoals.map((pg) => {
              const prev = current.projectGoals.find((p) => p.projectId === pg.projectId);
              return {
                projectId: pg.projectId,
                targetSales: Math.max(0, Number(pg.targetSales) || 0),
                actualSales:
                  typeof pg.actualSales === 'number' && canActuals
                    ? Math.max(0, Number(pg.actualSales) || 0)
                    : prev?.actualSales ?? 0,
              };
            });
          }

          if (Array.isArray(advisorActuals) && canActuals) {
            current.advisorActuals = advisorActuals
              .filter((aa) => typeof aa.advisorId === 'string' && typeof aa.projectId === 'string')
              .map((aa) => ({
                advisorId: aa.advisorId,
                projectId: aa.projectId,
                actualSales: Math.max(0, Number(aa.actualSales) || 0),
              }));
          }

          current.updatedAt = new Date().toISOString();
          current.updatedBy = user.id;

          if (idx !== -1) {
            goals.entries[idx] = current;
          } else {
            goals.entries.push(current);
          }
          return goals;
        },
        `feat(goals): actualizar objetivos ${month} (${teamId})`,
      );

      res.json({ goals: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Admin: Users CRUD
  app.post('/api/users', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const { name, shortName, username, role, teamId, active, password } = req.body as {
        name?: string;
        shortName?: string;
        username?: string;
        role?: Role;
        teamId?: string | null;
        active?: boolean;
        password?: string;
      };

      if (!name?.trim() || !role || !VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'Nombre y perfil válido son obligatorios.' });
        return;
      }

      const normalizedUsername = (username ?? '').trim().toLowerCase();
      if (role !== 'asesor_ventas' && !normalizedUsername) {
        res.status(400).json({ error: 'El nombre de usuario es obligatorio para este perfil.' });
        return;
      }

      const saved = await mutateDataFile<UserRecord[]>(
        'users.json',
        (users) => {
          if (
            normalizedUsername &&
            users.some((u) => u.username && u.username.toLowerCase() === normalizedUsername)
          ) {
            const err = new Error('Ya existe un registro con ese usuario.') as Error & { status?: number };
            err.status = 409;
            throw err;
          }
          const now = new Date().toISOString();
          const newUser: UserRecord = {
            id: makeId('u'),
            username: normalizedUsername,
            name: name.trim(),
            shortName: shortName?.trim() || name.trim().split(' ')[0],
            role,
            teamId: teamId || null,
            active: active !== false,
            passwordHash:
              role !== 'asesor_ventas' && typeof password === 'string' && password.length > 0
                ? hashPassword(password)
                : undefined,
            createdAt: now,
            updatedAt: now,
          };
          users.push(newUser);
          return users;
        },
        `feat(users): crear usuario ${normalizedUsername || name.trim()}`,
      );

      res.json({ users: saved.data.map(toPublicUser), status: await getStorageStatus() });
    } catch (err) {
      res.status((err as { status?: number }).status ?? 500).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/users/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const { name, shortName, username, role, teamId, active, password } = req.body as {
        name?: string;
        shortName?: string;
        username?: string;
        role?: Role;
        teamId?: string | null;
        active?: boolean;
        password?: string;
      };

      const saved = await mutateDataFile<UserRecord[]>(
        'users.json',
        (users) => {
          const idx = users.findIndex((u) => u.id === id);
          if (idx === -1) {
            const err = new Error('Usuario no encontrado.') as Error & { status?: number };
            err.status = 404;
            throw err;
          }
          const current = users[idx];
          if (role && !VALID_ROLES.includes(role)) {
            const err = new Error('Perfil inválido.') as Error & { status?: number };
            err.status = 400;
            throw err;
          }
          if (username !== undefined) {
            const norm = username.trim().toLowerCase();
            if ((role ?? current.role) !== 'asesor_ventas' && !norm) {
              const err = new Error('El usuario es obligatorio para este perfil.') as Error & { status?: number };
              err.status = 400;
              throw err;
            }
            if (norm && users.some((u) => u.id !== id && u.username && u.username.toLowerCase() === norm)) {
              const err = new Error('Ese usuario ya está en uso.') as Error & { status?: number };
              err.status = 409;
              throw err;
            }
            current.username = norm;
          }
          if (name?.trim()) current.name = name.trim();
          if (shortName?.trim()) current.shortName = shortName.trim();
          if (role) current.role = role;
          if (teamId !== undefined) current.teamId = teamId || null;
          if (typeof active === 'boolean') {
            if (current.id === req.authUser!.id && !active) {
              const err = new Error('No puedes desactivar tu propio usuario administrador.') as Error & { status?: number };
              err.status = 400;
              throw err;
            }
            current.active = active;
          }
          if (current.role !== 'asesor_ventas' && typeof password === 'string' && password.length > 0) {
            current.passwordHash = hashPassword(password);
          }
          current.updatedAt = new Date().toISOString();
          users[idx] = current;
          return users;
        },
        `feat(users): actualizar usuario ${id}`,
      );

      res.json({ users: saved.data.map(toPublicUser), status: await getStorageStatus() });
    } catch (err) {
      res.status((err as { status?: number }).status ?? 500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      if (id === req.authUser!.id) {
        res.status(400).json({ error: 'No puedes eliminar tu propio usuario activo.' });
        return;
      }

      const saved = await mutateDataFile<UserRecord[]>(
        'users.json',
        (users) => users.filter((u) => u.id !== id),
        `feat(users): eliminar usuario ${id}`,
      );
      res.json({ users: saved.data.map(toPublicUser), status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Admin: Teams CRUD
  app.post('/api/teams', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { name, managerUserId, supervisorUserId, active } = req.body as Partial<TeamRecord>;
      if (!name?.trim()) {
        res.status(400).json({ error: 'El nombre del team es obligatorio.' });
        return;
      }
      const saved = await mutateDataFile<TeamRecord[]>(
        'teams.json',
        (teams) => {
          teams.push({
            id: makeId('team'),
            name: name.trim(),
            managerUserId: managerUserId || null,
            supervisorUserId: supervisorUserId || null,
            active: active !== false,
            createdAt: new Date().toISOString(),
          });
          return teams;
        },
        `feat(teams): crear team ${name.trim()}`,
      );
      res.json({ teams: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/teams/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { name, managerUserId, supervisorUserId, active } = req.body as Partial<TeamRecord>;
      const saved = await mutateDataFile<TeamRecord[]>(
        'teams.json',
        (teams) => {
          const idx = teams.findIndex((t) => t.id === id);
          if (idx === -1) {
            const err = new Error('Team no encontrado.') as Error & { status?: number };
            err.status = 404;
            throw err;
          }
          if (name?.trim()) teams[idx].name = name.trim();
          if (managerUserId !== undefined) teams[idx].managerUserId = managerUserId || null;
          if (supervisorUserId !== undefined) teams[idx].supervisorUserId = supervisorUserId || null;
          if (typeof active === 'boolean') teams[idx].active = active;
          return teams;
        },
        `feat(teams): actualizar team ${id}`,
      );
      res.json({ teams: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status((err as { status?: number }).status ?? 500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/teams/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const saved = await mutateDataFile<TeamRecord[]>(
        'teams.json',
        (teams) => teams.filter((t) => t.id !== id),
        `feat(teams): eliminar team ${id}`,
      );
      res.json({ teams: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Admin: Projects CRUD
  app.post('/api/projects', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { name, teamId, code, active } = req.body as Partial<ProjectRecord>;
      if (!name?.trim() || !teamId?.trim()) {
        res.status(400).json({ error: 'Nombre del proyecto y team son obligatorios.' });
        return;
      }
      const saved = await mutateDataFile<ProjectRecord[]>(
        'projects.json',
        (projects) => {
          projects.push({
            id: makeId('proj'),
            name: name.trim(),
            teamId: teamId.trim(),
            code: (code?.trim() || name.trim().slice(0, 3)).toUpperCase(),
            active: active !== false,
            createdAt: new Date().toISOString(),
          });
          return projects;
        },
        `feat(projects): crear proyecto ${name.trim()}`,
      );
      res.json({ projects: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/projects/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { name, teamId, code, active } = req.body as Partial<ProjectRecord>;
      const saved = await mutateDataFile<ProjectRecord[]>(
        'projects.json',
        (projects) => {
          const idx = projects.findIndex((p) => p.id === id);
          if (idx === -1) {
            const err = new Error('Proyecto no encontrado.') as Error & { status?: number };
            err.status = 404;
            throw err;
          }
          if (name?.trim()) projects[idx].name = name.trim();
          if (teamId?.trim()) projects[idx].teamId = teamId.trim();
          if (code?.trim()) projects[idx].code = code.trim().toUpperCase();
          if (typeof active === 'boolean') projects[idx].active = active;
          return projects;
        },
        `feat(projects): actualizar proyecto ${id}`,
      );
      res.json({ projects: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status((err as { status?: number }).status ?? 500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/projects/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const saved = await mutateDataFile<ProjectRecord[]>(
        'projects.json',
        (projects) => projects.filter((p) => p.id !== id),
        `feat(projects): eliminar proyecto ${id}`,
      );
      res.json({ projects: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Admin: Holidays CRUD
  app.post('/api/holidays', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { date, name, active, scopeTeamIds } = req.body as Partial<HolidayRecord>;
      if (!isIsoDate(date) || !name?.trim()) {
        res.status(400).json({ error: 'Fecha (YYYY-MM-DD) y nombre de feriado son obligatorios.' });
        return;
      }
      const saved = await mutateDataFile<HolidayRecord[]>(
        'holidays.json',
        (holidays) => {
          holidays.push({
            id: makeId('hol'),
            date,
            name: name.trim(),
            active: active !== false,
            scopeTeamIds: Array.isArray(scopeTeamIds) ? scopeTeamIds : [],
          });
          return holidays.sort((a, b) => a.date.localeCompare(b.date));
        },
        `feat(holidays): agregar feriado ${date}`,
      );
      res.json({ holidays: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/holidays/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { date, name, active, scopeTeamIds } = req.body as Partial<HolidayRecord>;
      const saved = await mutateDataFile<HolidayRecord[]>(
        'holidays.json',
        (holidays) => {
          const idx = holidays.findIndex((h) => h.id === id);
          if (idx === -1) {
            const err = new Error('Feriado no encontrado.') as Error & { status?: number };
            err.status = 404;
            throw err;
          }
          if (isIsoDate(date)) holidays[idx].date = date;
          if (name?.trim()) holidays[idx].name = name.trim();
          if (typeof active === 'boolean') holidays[idx].active = active;
          if (Array.isArray(scopeTeamIds)) holidays[idx].scopeTeamIds = scopeTeamIds;
          return holidays.sort((a, b) => a.date.localeCompare(b.date));
        },
        `feat(holidays): actualizar feriado ${id}`,
      );
      res.json({ holidays: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status((err as { status?: number }).status ?? 500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/holidays/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const saved = await mutateDataFile<HolidayRecord[]>(
        'holidays.json',
        (holidays) => holidays.filter((h) => h.id !== id),
        `feat(holidays): eliminar feriado ${id}`,
      );
      res.json({ holidays: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Admin: Permissions matrix
  app.put('/api/permissions', requireAuth, requireAdmin, async (req, res) => {
    try {
      const incoming = req.body as PermissionsData;
      if (!incoming || typeof incoming !== 'object') {
        res.status(400).json({ error: 'Formato de permisos inválido.' });
        return;
      }

      const saved = await mutateDataFile<PermissionsData>(
        'permissions.json',
        (current) => {
          const next = { ...current };
          for (const role of VALID_ROLES) {
            if (!incoming[role]) continue;
            // Admin always retains access to permissions & team admin to avoid lockout
            if (role === 'admin') {
              next.admin = {
                modules: {
                  ...current.admin.modules,
                  ...incoming.admin.modules,
                  permissions_admin: true,
                  team_admin: true,
                },
                capabilities: {
                  ...current.admin.capabilities,
                  ...incoming.admin.capabilities,
                  canManagePermissions: true,
                  canManageCatalogs: true,
                  allTeamsScope: true,
                },
              };
            } else {
              const filteredModules = { ...current[role].modules };
              for (const mod of VALID_MODULES) {
                if (typeof incoming[role].modules?.[mod] === 'boolean') {
                  filteredModules[mod] = incoming[role].modules[mod];
                }
              }
              next[role] = {
                modules: filteredModules,
                capabilities: {
                  ...current[role].capabilities,
                  ...(incoming[role].capabilities ?? {}),
                },
              };
            }
          }
          return next;
        },
        'feat(permissions): actualizar matriz de permisos por perfil',
      );
      res.json({ permissions: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Admin: Platform Settings (title & logo)
  app.put('/api/settings', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const { title, logoUrl } = req.body as { title?: string; logoUrl?: string };
      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'El título de la plataforma es obligatorio.' });
        return;
      }
      const cleanLogo = typeof logoUrl === 'string' ? logoUrl.trim() : '';
      if (!isSafeLogoUrl(cleanLogo)) {
        res.status(400).json({ error: 'Formato de logo inválido. Usa una imagen PNG, JPG, WebP o URL HTTPS.' });
        return;
      }

      const saved = await mutateDataFile<PlatformSettings>(
        'settings.json',
        (current) => ({
          ...current,
          title: title.trim(),
          logoUrl: cleanLogo,
          footerText: current.footerText || 'Desarrollado por G. I.',
          updatedAt: new Date().toISOString(),
          updatedBy: req.authUser!.id,
        }),
        'feat(settings): actualizar título y logo de plataforma',
      );
      res.json({ settings: saved.data, status: await getStorageStatus() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`TurnoMeta server running on http://0.0.0.0:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
