import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  DatabasePayload,
  GoalsData,
  HolidayRecord,
  PermissionsData,
  PlatformSettings,
  ProjectRecord,
  PublicUser,
  SchedulesData,
  StorageStatus,
  TeamRecord,
  UserRecord,
} from '../src/types.ts';

export const DATA_FILES = [
  'users.json',
  'teams.json',
  'projects.json',
  'schedules.json',
  'goals.json',
  'holidays.json',
  'permissions.json',
  'settings.json',
] as const;

export type DataFileName = (typeof DATA_FILES)[number];

const DATA_DIR = path.resolve(process.cwd(), 'data');

interface CachedEntry<T> {
  data: T;
  sha: string;
  fetchedAt: number;
}

const cache = new Map<DataFileName, CachedEntry<unknown>>();
const fileLocks = new Map<DataFileName, Promise<unknown>>();
let globalVersion = 1;
let lastSyncedAt = new Date().toISOString();

function getGithubConfig() {
  const token = process.env.GITHUB_TOKEN?.trim() || '';
  const owner = process.env.GITHUB_OWNER?.trim() || '';
  const repo = process.env.GITHUB_REPO?.trim() || '';
  const branch = process.env.GITHUB_BRANCH?.trim() || 'main';
  const configured = Boolean(token && owner && repo);
  return { token, owner, repo, branch, configured };
}

function assertSafeFilename(filename: string): DataFileName {
  if (!(DATA_FILES as readonly string[]).includes(filename)) {
    throw new Error(`Invalid data file requested: ${filename}`);
  }
  return filename as DataFileName;
}

function getLocalFilePath(filename: DataFileName): string {
  const resolved = path.resolve(DATA_DIR, filename);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  return resolved;
}

function computeContentSha(content: string): string {
  return crypto.createHash('sha1').update(`blob ${Buffer.byteLength(content)}\0${content}`).digest('hex');
}

async function runWithFileLock<T>(filename: DataFileName, fn: () => Promise<T>): Promise<T> {
  const prev = fileLocks.get(filename) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  fileLocks.set(filename, prev.then(() => current));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function readLocalFile<T>(filename: DataFileName): Promise<{ data: T; sha: string }> {
  const filePath = getLocalFilePath(filename);
  const raw = await fs.readFile(filePath, 'utf-8');
  return {
    data: JSON.parse(raw) as T,
    sha: computeContentSha(raw),
  };
}

async function writeLocalFile<T>(filename: DataFileName, data: T): Promise<{ data: T; sha: string }> {
  const filePath = getLocalFilePath(filename);
  const serialized = JSON.stringify(data, null, 2) + '\n';
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, serialized, 'utf-8');
  await fs.rename(tmpPath, filePath);
  return {
    data,
    sha: computeContentSha(serialized),
  };
}

async function githubFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'TurnoMeta-GitHub-DB',
      ...(init?.headers ?? {}),
    },
  });
}

async function readGithubFile<T>(filename: DataFileName): Promise<{ data: T; sha: string }> {
  const { token, owner, repo, branch } = getGithubConfig();
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/data/${filename}?ref=${encodeURIComponent(branch)}`;
  const res = await githubFetch(url, token);

  if (res.status === 404) {
    // Bootstrap from local seed file if missing in target GitHub repository
    const seed = await readLocalFile<T>(filename);
    const created = await writeGithubFile(filename, seed.data, undefined, `chore(data): inicializar ${filename}`);
    return created;
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub GET ${filename} failed (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as { content?: string; sha: string; encoding?: string };
  if (!json.content) {
    throw new Error(`GitHub GET ${filename} returned empty content`);
  }
  const decoded = Buffer.from(json.content.replace(/\n/g, ''), 'base64').toString('utf-8');
  return {
    data: JSON.parse(decoded) as T,
    sha: json.sha,
  };
}

async function writeGithubFile<T>(
  filename: DataFileName,
  data: T,
  sha: string | undefined,
  commitMessage: string,
): Promise<{ data: T; sha: string }> {
  const { token, owner, repo, branch } = getGithubConfig();
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/data/${filename}`;
  const serialized = JSON.stringify(data, null, 2) + '\n';
  const payload: Record<string, string> = {
    message: commitMessage,
    content: Buffer.from(serialized, 'utf-8').toString('base64'),
    branch,
  };
  if (sha) {
    payload.sha = sha;
  }

  const res = await githubFetch(url, token, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (res.status === 409 || res.status === 422) {
    const conflictErr = new Error(`GitHub SHA conflict (${res.status}) for ${filename}`) as Error & { status?: number };
    conflictErr.status = res.status;
    throw conflictErr;
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub PUT ${filename} failed (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as { content: { sha: string } };
  return {
    data,
    sha: json.content.sha,
  };
}

const CACHE_TTL_MS = 4000;

export async function readDataFile<T>(filenameInput: DataFileName, forceFresh = false): Promise<{ data: T; sha: string }> {
  const filename = assertSafeFilename(filenameInput);
  const now = Date.now();
  const cached = cache.get(filename);
  if (!forceFresh && cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return { data: structuredClone(cached.data) as T, sha: cached.sha };
  }

  const { configured } = getGithubConfig();
  const result = configured
    ? await readGithubFile<T>(filename)
    : await readLocalFile<T>(filename);

  cache.set(filename, { data: structuredClone(result.data), sha: result.sha, fetchedAt: now });
  lastSyncedAt = new Date().toISOString();
  return result;
}

export async function mutateDataFile<T>(
  filenameInput: DataFileName,
  mutator: (current: T) => T | Promise<T>,
  commitMessage: string,
  maxRetries = 4,
): Promise<{ data: T; sha: string }> {
  const filename = assertSafeFilename(filenameInput);

  return runWithFileLock(filename, async () => {
    const { configured } = getGithubConfig();
    let attempt = 0;

    while (attempt <= maxRetries) {
      attempt += 1;
      const current = configured
        ? await readGithubFile<T>(filename)
        : await readLocalFile<T>(filename);

      const nextData = await mutator(structuredClone(current.data));

      try {
        const saved = configured
          ? await writeGithubFile<T>(filename, nextData, current.sha, commitMessage)
          : await writeLocalFile<T>(filename, nextData);

        cache.set(filename, {
          data: structuredClone(saved.data),
          sha: saved.sha,
          fetchedAt: Date.now(),
        });
        globalVersion += 1;
        lastSyncedAt = new Date().toISOString();
        return saved;
      } catch (err) {
        const status = (err as { status?: number }).status;
        if ((status === 409 || status === 422) && attempt <= maxRetries) {
          const jitter = Math.floor(Math.random() * 120);
          await new Promise((r) => setTimeout(r, 120 * attempt + jitter));
          continue;
        }
        throw err;
      }
    }

    throw new Error(`Failed to update ${filename} after ${maxRetries} retries due to concurrent edits`);
  });
}

export function stripUserSecrets(users: UserRecord[]): PublicUser[] {
  return users.map(({ passwordHash, ...rest }) => ({
    ...rest,
    hasPassword: Boolean(passwordHash),
  }));
}

export async function readAllDatabase(forceFresh = false): Promise<{ payload: DatabasePayload; status: StorageStatus }> {
  const [usersRes, teamsRes, projectsRes, schedulesRes, goalsRes, holidaysRes, permissionsRes, settingsRes] =
    await Promise.all([
      readDataFile<UserRecord[]>('users.json', forceFresh),
      readDataFile<TeamRecord[]>('teams.json', forceFresh),
      readDataFile<ProjectRecord[]>('projects.json', forceFresh),
      readDataFile<SchedulesData>('schedules.json', forceFresh),
      readDataFile<GoalsData>('goals.json', forceFresh),
      readDataFile<HolidayRecord[]>('holidays.json', forceFresh),
      readDataFile<PermissionsData>('permissions.json', forceFresh),
      readDataFile<PlatformSettings>('settings.json', forceFresh),
    ]);

  const cfg = getGithubConfig();
  return {
    payload: {
      users: stripUserSecrets(usersRes.data),
      teams: teamsRes.data,
      projects: projectsRes.data,
      schedules: schedulesRes.data,
      goals: goalsRes.data,
      holidays: holidaysRes.data,
      permissions: permissionsRes.data,
      settings: settingsRes.data,
    },
    status: {
      mode: cfg.configured ? 'github' : 'local',
      githubConfigured: cfg.configured,
      owner: cfg.owner || null,
      repo: cfg.repo || null,
      branch: cfg.branch,
      lastSyncedAt,
      version: globalVersion,
      fileShas: {
        'users.json': usersRes.sha,
        'teams.json': teamsRes.sha,
        'projects.json': projectsRes.sha,
        'schedules.json': schedulesRes.sha,
        'goals.json': goalsRes.sha,
        'holidays.json': holidaysRes.sha,
        'permissions.json': permissionsRes.sha,
        'settings.json': settingsRes.sha,
      },
    },
  };
}

export async function getStorageStatus(): Promise<StorageStatus> {
  const cfg = getGithubConfig();
  const fileShas: Record<string, string> = {};
  for (const file of DATA_FILES) {
    const cached = cache.get(file);
    if (cached) {
      fileShas[file] = cached.sha;
    }
  }
  return {
    mode: cfg.configured ? 'github' : 'local',
    githubConfigured: cfg.configured,
    owner: cfg.owner || null,
    repo: cfg.repo || null,
    branch: cfg.branch,
    lastSyncedAt,
    version: globalVersion,
    fileShas,
  };
}

export async function syncLocalSeedToGithub(): Promise<{ syncedFiles: string[] }> {
  const cfg = getGithubConfig();
  if (!cfg.configured) {
    throw new Error('Configura GITHUB_TOKEN, GITHUB_OWNER y GITHUB_REPO en las variables de entorno del servidor.');
  }

  const syncedFiles: string[] = [];
  for (const filename of DATA_FILES) {
    await runWithFileLock(filename, async () => {
      const local = await readLocalFile<unknown>(filename);
      const { token, owner, repo, branch } = cfg;
      const getUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/data/${filename}?ref=${encodeURIComponent(branch)}`;
      const existingRes = await githubFetch(getUrl, token);
      let existingSha: string | undefined;
      if (existingRes.ok) {
        const json = (await existingRes.json()) as { sha: string };
        existingSha = json.sha;
      } else if (existingRes.status !== 404) {
        const text = await existingRes.text();
        throw new Error(`Error verificando ${filename} en GitHub (${existingRes.status}): ${text}`);
      }
      const saved = await writeGithubFile(
        filename,
        local.data,
        existingSha,
        `chore(data): sincronizar ${filename} desde TurnoMeta`,
      );
      cache.set(filename, { data: structuredClone(saved.data), sha: saved.sha, fetchedAt: Date.now() });
      syncedFiles.push(filename);
    });
  }
  globalVersion += 1;
  lastSyncedAt = new Date().toISOString();
  return { syncedFiles };
}
