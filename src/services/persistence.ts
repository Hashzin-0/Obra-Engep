import {
  AutomotiveProductItem,
  CalculationHistoryItem,
  FavoriteItem,
  FloorPlanProject,
  NotebookNote,
  ProjectDeadline,
} from '../types';

export const STORAGE_KEYS = {
  theme: 'obra_engep_theme',
  fontScale: 'obra_engep_font_scale',
  onboarded: 'obra_engep_onboarded',
  username: 'obra_engep_username',
  favoriteModules: 'obra_engep_favorite_modules',
  deadlines: 'obra_engep_deadlines',
  history: 'obra_engep_history',
  favorites: 'obra_engep_favorites',
  notebook: 'obra_engep_notebook',
  products: 'obra_engep_products',
  nrChecks: 'obra_engep_nr_checks',
  activeProject: 'obra_engep_active_project',
  projects: 'obra_engep_projects',
} as const;

export const projectStorageKeys = (userId: string) => ({
  legacy: `${STORAGE_KEYS.projects}:${userId}`,
  snapshot: `${STORAGE_KEYS.projects}:synced:${userId}`,
  drafts: `${STORAGE_KEYS.projects}:drafts:${userId}`,
});

export function projectSnapshotKeys(prefix: string): string[] {
  const scope = `${prefix}:`;
  return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
    .filter((key): key is string => key !== null && key.startsWith(scope));
}

export function patchProjectSnapshot(prefix: string, id: string, row: FloorPlanProject | null) {
  const key = `${prefix}:${id}`;
  if (row) writeStored(key, row);
  else removeStored(key);
}

export function pruneProjectSnapshots(prefix: string, ids: Set<string>) {
  for (const key of projectSnapshotKeys(prefix)) {
    if (!ids.has(key.slice(prefix.length + 1))) removeStored(key);
  }
}

function backupProjects(userId?: string, cloud?: FloorPlanProject[]) {
  if (!userId) return readStored<FloorPlanProject[]>(STORAGE_KEYS.projects, []);
  const { legacy, snapshot, drafts } = projectStorageKeys(userId);
  const rows = new Map<string, FloorPlanProject>();
  for (const row of cloud ?? []) rows.set(row.id, row);
  if (!cloud) {
    for (const key of projectSnapshotKeys(snapshot)) {
      const row = readStored<FloorPlanProject | null>(key, null);
      if (row) rows.set(row.id, row);
    }
  }
  for (const key of [legacy, drafts]) {
    for (const row of readStored<FloorPlanProject[]>(key, [])) {
      if (cloud && rows.has(row.id)) {
        const copyId = crypto.randomUUID();
        rows.set(copyId, { ...row, id: copyId, name: `${row.name} (cópia local)` });
      } else rows.set(row.id, row);
    }
  }
  return [...rows.values()];
}

export interface BackupFile {
  app: 'OBra ENGEP';
  version: 2;
  exportedAt: string;
  data: {
    deadlines: ProjectDeadline[];
    history: CalculationHistoryItem[];
    favorites: FavoriteItem[];
    notes: NotebookNote[];
    products: AutomotiveProductItem[];
    checklists: Record<string, Record<string, boolean>>;
    projects: FloorPlanProject[];
    theme?: string;
    fontScale?: number;
    username?: string;
  };
}

export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStored<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export function readText(key: string, fallback = ''): string {
  return localStorage.getItem(key) ?? fallback;
}

export function writeText(key: string, value: string): void {
  localStorage.setItem(key, value);
}

export function removeStored(key: string): void {
  localStorage.removeItem(key);
}

export function buildBackup(userId?: string, cloudProjects?: FloorPlanProject[]): BackupFile {
  return {
    app: 'OBra ENGEP',
    version: 2,
    exportedAt: new Date().toISOString(),
    data: {
      deadlines: readStored(STORAGE_KEYS.deadlines, []),
      history: readStored(STORAGE_KEYS.history, []),
      favorites: readStored(STORAGE_KEYS.favorites, []),
      notes: readStored(STORAGE_KEYS.notebook, []),
      products: readStored(STORAGE_KEYS.products, []),
      checklists: readStored(STORAGE_KEYS.nrChecks, {}),
      projects: backupProjects(userId, cloudProjects),
      theme: readText(STORAGE_KEYS.theme),
      fontScale: Number(readText(STORAGE_KEYS.fontScale, '100')),
      username: readText(STORAGE_KEYS.username),
    },
  };
}

export function restoreBackup(raw: string, userId?: string): {
  ok: boolean;
  message: string;
  data?: BackupFile['data'];
} {
  try {
    const parsed = JSON.parse(raw) as Partial<BackupFile>;
    if (parsed.app !== 'OBra ENGEP' || !parsed.data) {
      return { ok: false, message: 'Arquivo não é um backup válido do OBra ENGEP.' };
    }

    const data = parsed.data;
    if (data.deadlines) writeStored(STORAGE_KEYS.deadlines, data.deadlines);
    if (data.history) writeStored(STORAGE_KEYS.history, data.history);
    if (data.favorites) writeStored(STORAGE_KEYS.favorites, data.favorites);
    if (data.notes) writeStored(STORAGE_KEYS.notebook, data.notes);
    if (data.products) writeStored(STORAGE_KEYS.products, data.products);
    if (data.checklists) writeStored(STORAGE_KEYS.nrChecks, data.checklists);
    if (data.projects) {
      if (userId) {
        const { drafts } = projectStorageKeys(userId);
        const rows = new Map(readStored<FloorPlanProject[]>(drafts, []).map(row => [row.id, row]));
        for (const row of data.projects) rows.set(row.id, row);
        writeStored(drafts, [...rows.values()]);
      } else writeStored(STORAGE_KEYS.projects, data.projects);
    }
    if (data.theme) writeText(STORAGE_KEYS.theme, data.theme);
    if (data.fontScale) writeText(STORAGE_KEYS.fontScale, String(data.fontScale));
    if (data.username) writeText(STORAGE_KEYS.username, data.username);

    return { ok: true, message: 'Backup restaurado. Recarregue o app para aplicar todos os dados.', data };
  } catch {
    return { ok: false, message: 'Não foi possível ler o arquivo JSON de backup.' };
  }
}
