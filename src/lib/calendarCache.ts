import { supabase } from './supabase';

export interface CachedCalendarEvent {
  id: string;
  title: string;
  description: string | null;
  start_date: string;
  end_date: string | null;
  location: string | null;
  image_url: string | null;
  url: string | null;
  country: string | null;
  all_day: boolean | null;
  image_position: string | null;
  type: string | null;
  is_draft?: boolean | null;
}

export interface OngoingEventSummary {
  id: string;
  title: string;
  start_date: string;
  end_date: string | null;
  image_url: string | null;
  image_position: string | null;
}

const EVENTS_TTL_MS = 60_000; // 1 min
const ONGOING_TTL_MS = 120_000; // 2 min

let eventsCache: { data: CachedCalendarEvent[]; fetchedAt: number } | null = null;
let eventsInFlight: Promise<{ data: CachedCalendarEvent[]; error: { message: string } | null }> | null = null;

let ongoingCache: { dayKey: string; event: OngoingEventSummary | null; fetchedAt: number } | null = null;
let ongoingInFlight: Promise<OngoingEventSummary | null> | null = null;

export function invalidateCalendarCache() {
  eventsCache = null;
  ongoingCache = null;
}

/**
 * Returns all public calendar_events with a 60s server-side in-memory cache
 * and in-flight request deduplication (safe for all users, contains no user-specific data).
 */
export async function getCachedCalendarEvents(): Promise<{
  data: CachedCalendarEvent[];
  error: { message: string } | null;
}> {
  if (eventsCache && Date.now() - eventsCache.fetchedAt < EVENTS_TTL_MS) {
    return { data: eventsCache.data, error: null };
  }

  if (eventsInFlight) {
    return eventsInFlight;
  }

  eventsInFlight = (async () => {
    try {
      let { data, error } = await supabase
        .from('calendar_events')
        .select('id, title, description, start_date, end_date, location, image_url, url, country, all_day, image_position, type, is_draft')
        .order('start_date', { ascending: true });

      // Safe fallback if is_draft column migration hasn't been applied yet
      if (error && error.message?.includes('is_draft')) {
        const fallback = await supabase
          .from('calendar_events')
          .select('id, title, description, start_date, end_date, location, image_url, url, country, all_day, image_position, type')
          .order('start_date', { ascending: true });
        data = fallback.data as typeof data;
        error = fallback.error;
      }

      if (error) {
        return { data: eventsCache?.data || [], error: { message: error.message } };
      }

      const list = (data || []) as CachedCalendarEvent[];
      eventsCache = { data: list, fetchedAt: Date.now() };
      return { data: list, error: null };
    } catch (err) {
      return {
        data: eventsCache?.data || [],
        error: { message: err instanceof Error ? err.message : 'Erreur Supabase' },
      };
    } finally {
      eventsInFlight = null;
    }
  })();

  return eventsInFlight;
}

const toParisYMD = (dateStringOrDate: string | Date) => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(dateStringOrDate));
  } catch {
    return typeof dateStringOrDate === 'string' ? dateStringOrDate.split('T')[0] : '';
  }
};

/**
 * Returns the currently active ongoing event (Paris timezone) with a 2-minute
 * server-side in-memory cache so MainLayout doesn't query Supabase on every page view.
 */
export async function getCachedOngoingEvent(): Promise<OngoingEventSummary | null> {
  const now = new Date();
  const parisDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

  if (
    ongoingCache &&
    ongoingCache.dayKey === parisDateStr &&
    Date.now() - ongoingCache.fetchedAt < ONGOING_TTL_MS
  ) {
    return ongoingCache.event;
  }

  if (ongoingInFlight) {
    return ongoingInFlight;
  }

  ongoingInFlight = (async () => {
    try {
      const parisYesterdayStr = new Date(now.getTime() - 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Europe/Paris',
      });
      const parisTomorrowStr = new Date(now.getTime() + 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Europe/Paris',
      });

      const { data: activeEvents } = await supabase
        .from('calendar_events')
        .select('id, title, start_date, end_date, image_url, image_position')
        .lte('start_date', parisTomorrowStr + 'T23:59:59Z')
        .or(
          `end_date.gte.${parisYesterdayStr}T00:00:00Z,and(end_date.is.null,start_date.gte.${parisYesterdayStr}T00:00:00Z)`
        );

      const ongoingEvent =
        (activeEvents as OngoingEventSummary[] | null)
          ?.filter((event) => {
            if (!event.start_date) return false;
            const startDate = toParisYMD(event.start_date);
            const endDate = event.end_date ? toParisYMD(event.end_date) : startDate;
            return parisDateStr >= startDate && parisDateStr <= endDate;
          })
          .sort((a, b) => {
            const aStartsToday = toParisYMD(a.start_date) === parisDateStr ? 0 : 1;
            const bStartsToday = toParisYMD(b.start_date) === parisDateStr ? 0 : 1;
            return aStartsToday - bStartsToday;
          })[0] ?? null;

      ongoingCache = { dayKey: parisDateStr, event: ongoingEvent, fetchedAt: Date.now() };
      return ongoingEvent;
    } catch {
      return ongoingCache?.event ?? null;
    } finally {
      ongoingInFlight = null;
    }
  })();

  return ongoingInFlight;
}
