import { createServiceClient } from './supabase';

export interface GameSet {
  id: string;
  code: string;
  name: string;
  release_date: string; // YYYY-MM-DD (Europe/Paris)
}

export const DEFAULT_GAME_SETS: GameSet[] = [
  { id: 'set-5', code: 'Set 5', name: 'Radiance', release_date: '2026-10-23' },
  { id: 'set-6', code: 'Set 6', name: 'Legacy', release_date: '2027-01-29' },
  { id: 'set-7', code: 'Set 7', name: 'The Reckoning', release_date: '2027-04-30' },
  { id: 'set-8', code: 'Set 8', name: 'Set 8', release_date: '2027-07-01' },
  { id: 'set-9', code: 'Set 9', name: 'Set 9', release_date: '2027-10-01' },
];

const STORAGE_BUCKET = 'article-images';
const STORAGE_PATH = 'config/game-sets.json';

let memoryCache: { sets: GameSet[]; fetchedAt: number } | null = null;
const CACHE_TTL_MS = 30_000;

export function sortGameSets(sets: GameSet[]): GameSet[] {
  return [...sets].sort((a, b) => a.release_date.localeCompare(b.release_date));
}

export function sanitizeGameSets(raw: unknown): GameSet[] {
  if (!Array.isArray(raw)) return DEFAULT_GAME_SETS;
  const cleaned: GameSet[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const code = typeof obj.code === 'string' ? obj.code.trim() : name;
    const release_date = typeof obj.release_date === 'string' ? obj.release_date.trim() : '';
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `set-${cleaned.length + 1}-${Date.now()}`;
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(release_date)) continue;
    cleaned.push({ id, code: code || name, name, release_date });
  }
  return cleaned.length > 0 ? sortGameSets(cleaned) : DEFAULT_GAME_SETS;
}

/**
 * Loads the active Riftbound set schedule from Supabase Storage (`config/game-sets.json`),
 * falling back cleanly to `DEFAULT_GAME_SETS` if not yet customized.
 */
export async function loadGameSets(bypassCache = false): Promise<GameSet[]> {
  if (!bypassCache && memoryCache && Date.now() - memoryCache.fetchedAt < CACHE_TTL_MS) {
    return memoryCache.sets;
  }

  try {
    const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) return DEFAULT_GAME_SETS;

    const publicUrl = `${supabaseUrl}/storage/v1/object/public/${STORAGE_BUCKET}/${STORAGE_PATH}?t=${Math.floor(
      Date.now() / 30_000
    )}`;
    const res = await fetch(publicUrl, { cache: 'no-store' });
    if (!res.ok) {
      memoryCache = { sets: DEFAULT_GAME_SETS, fetchedAt: Date.now() };
      return DEFAULT_GAME_SETS;
    }
    const json = await res.json();
    const sets = sanitizeGameSets(json);
    memoryCache = { sets, fetchedAt: Date.now() };
    return sets;
  } catch {
    return memoryCache?.sets || DEFAULT_GAME_SETS;
  }
}

/**
 * Persists the updated set schedule to Supabase Storage (admin-only).
 */
export async function saveGameSets(sets: GameSet[]): Promise<{ sets: GameSet[]; error?: string }> {
  const cleaned = sanitizeGameSets(sets);
  try {
    const serviceClient = createServiceClient();
    const payload = JSON.stringify(cleaned, null, 2);
    const { error } = await serviceClient.storage
      .from(STORAGE_BUCKET)
      .upload(STORAGE_PATH, new Blob([payload], { type: 'application/json' }), {
        contentType: 'application/json',
        cacheControl: '30',
        upsert: true,
      });

    if (error) {
      return { sets: cleaned, error: error.message };
    }

    memoryCache = { sets: cleaned, fetchedAt: Date.now() };
    return { sets: cleaned };
  } catch (err) {
    return {
      sets: cleaned,
      error: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde des sets.',
    };
  }
}

/**
 * Resolves the active GameSet for a given event ISO start_date (evaluated in Europe/Paris).
 */
export function resolveEventSet(startDateIso: string, sets: GameSet[]): GameSet | null {
  if (!startDateIso || sets.length === 0) return null;
  const d = new Date(startDateIso);
  if (isNaN(d.getTime())) return null;
  const eventYMD = d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const sorted = sortGameSets(sets);
  let matched: GameSet | null = null;
  for (const s of sorted) {
    if (s.release_date <= eventYMD) {
      matched = s;
    } else {
      break;
    }
  }
  return matched;
}
