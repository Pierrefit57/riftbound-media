import React, { useMemo, useState, useRef, useCallback, useEffect } from 'react';
import { geoNaturalEarth1, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import worldAtlas from 'world-atlas/countries-110m.json';
import {
  NUMERIC_TO_ISO2,
  COUNTRY_FOCUS_BBOX,
  MICROSTATE_CENTROIDS,
  CITY_COORDS,
  getCountryNameFr,
} from '../lib/worldGeo';

import type { GameSet } from '../lib/gameSets';

export interface MapEvent {
  id: string;
  title: string;
  description?: string | null;
  start_date: string;
  end_date?: string | null;
  location?: string | null;
  image_url?: string | null;
  url?: string | null;
  country?: string | null;
  all_day?: boolean | null;
  image_position?: string | null;
  type?: string | null;
  is_draft?: boolean | null;
}

interface Props {
  events: MapEvent[];
  gameSets?: GameSet[];
}

type RegionKey = 'world' | 'europe' | 'americas' | 'apac';
type TierKey = 'all' | 'major' | 'rr' | 'showdown' | 'other';

const REGION_VIEWS: Record<RegionKey, { label: string; bbox?: [number, number, number, number] }> = {
  world: { label: 'Monde' },
  americas: { label: 'Amériques', bbox: [-132, 10, -55, 64] },
  europe: { label: 'Europe', bbox: [-11, 34, 32, 62] },
  apac: { label: 'Asie-Pacifique', bbox: [72, -48, 179, 52] },
};

const MAP_WIDTH = 960;
const MAP_HEIGHT = 490;
const MAX_ZOOM = 9;

function normalizeCountryCode(raw?: string | null): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  if (!code || code === 'WORLD' || code === 'GLOBAL' || code === 'ONLINE' || code === 'EU') {
    return null;
  }
  if (code === 'UK') return 'GB';
  if (code === 'USA') return 'US';
  return code;
}

function getEventTier(event: MapEvent): Exclude<TierKey, 'all'> {
  const title = event.title.toLowerCase();
  if (title.includes('worlds') || /^rc\s*[:\-]/.test(title) || title.includes('regional championship')) {
    return 'major';
  }
  if (/^rbr\s*[:\-]/.test(title) || /^rr\s*[:\-]/.test(title) || /^rq\s*[:\-]/.test(title)) {
    return 'rr';
  }
  if (title.includes('showdown')) {
    return 'showdown';
  }
  return 'other';
}

function getTierShortBadge(event: MapEvent): { label: string; className: string } {
  const title = event.title.toLowerCase();
  if (title.includes('worlds')) {
    return { label: 'Worlds', className: 'bg-[#b8294a]/20 text-[#f27d96] border-[#c83254]/45' };
  }
  if (/^rc\s*[:\-]/.test(title)) {
    return { label: 'RC', className: 'bg-[#b8294a]/20 text-[#f27d96] border-[#c83254]/45' };
  }
  if (/^rbr\s*[:\-]/.test(title) || /^rr\s*[:\-]/.test(title) || /^rq\s*[:\-]/.test(title)) {
    return { label: 'RBR', className: 'bg-[#E9870F]/15 text-[#f3a43b] border-[#E9870F]/35' };
  }
  if (title.includes('showdown')) {
    return { label: 'Showdown', className: 'bg-[#7c8ce4]/15 text-[#a7b3f5] border-[#7c8ce4]/35' };
  }
  return { label: event.type || 'Événement', className: 'bg-rift-700/35 text-rift-300 border-rift-700/50' };
}

const TIER_RANK: Record<Exclude<TierKey, 'all'>, number> = {
  major: 3,
  rr: 2,
  showdown: 1,
  other: 0,
};

function getTierVisual(tier: Exclude<TierKey, 'all'>): {
  gradId: string;
  accentColor: string;
  dotClass: string;
  scaleMult: number;
} {
  switch (tier) {
    case 'major':
      return {
        gradId: 'url(#pin-major-grad)',
        accentColor: '#f27d96',
        dotClass: 'bg-[#c83254]',
        scaleMult: 1.08,
      };
    case 'rr':
      return {
        gradId: 'url(#pin-rr-grad)',
        accentColor: '#E9870F',
        dotClass: 'bg-[#E9870F]',
        scaleMult: 1.02,
      };
    default:
      return {
        gradId: 'url(#pin-showdown-grad)',
        accentColor: '#8d9cf0',
        dotClass: 'bg-[#7c8ce4]',
        scaleMult: 0.96,
      };
  }
}

function extractCityCandidate(event: MapEvent): string | null {
  // Common tournament title format: "RR : Lyon", "Showdown : Bordeaux", "RC : Tokyo"
  const colonMatch = event.title.match(/:\s*([^(\-–|]+)$/);
  if (colonMatch?.[1]) {
    const candidate = colonMatch[1].trim();
    if (candidate.length >= 2 && candidate.length <= 40) return candidate;
  }
  if (event.location) {
    const loc = event.location.trim();
    if (loc && !/^(a définir|à définir|tbd|en ligne|online|mondial|mondiale)$/i.test(loc)) {
      return loc;
    }
  }
  return null;
}

function matchKnownCity(event: MapEvent): { coords: [number, number]; cityLabel: string } | null {
  const haystack = `${event.title} ${event.location || ''}`.toLowerCase();
  for (const entry of CITY_COORDS) {
    if (entry.keywords.some((kw) => haystack.includes(kw))) {
      return { coords: entry.coords, cityLabel: entry.label };
    }
  }
  return null;
}

function formatCompactDate(startIso: string, endIso?: string | null): string {
  const start = new Date(startIso);
  if (isNaN(start.getTime())) return '';
  const fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', timeZone: 'Europe/Paris' });
  const fmtDayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });

  if (!endIso) return fmtDayMonth.format(start);
  const end = new Date(endIso);
  if (isNaN(end.getTime())) return fmtDayMonth.format(start);

  const sYmd = start.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const eYmd = end.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  if (sYmd === eYmd) return fmtDayMonth.format(start);

  if (sYmd.slice(0, 7) === eYmd.slice(0, 7)) {
    return `${fmtDay.format(start)}–${fmtDayMonth.format(end)}`;
  }
  return `${fmtDayMonth.format(start)} – ${fmtDayMonth.format(end)}`;
}

function formatDateRange(startIso: string, endIso?: string | null): string {
  const start = new Date(startIso);
  if (isNaN(start.getTime())) return '';
  const fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', timeZone: 'Europe/Paris' });
  const fmtDayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });
  const fmtFull = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  });

  if (!endIso) return fmtFull.format(start);
  const end = new Date(endIso);
  if (isNaN(end.getTime())) return fmtFull.format(start);

  const sYmd = start.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const eYmd = end.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  if (sYmd === eYmd) return fmtFull.format(start);

  const sameMonth = sYmd.slice(0, 7) === eYmd.slice(0, 7);
  if (sameMonth) {
    return `${fmtDay.format(start)}–${fmtFull.format(end)}`;
  }
  return `${fmtDayMonth.format(start)} – ${fmtFull.format(end)}`;
}

function formatLongDateRange(startIso: string, endIso?: string | null, allDay?: boolean | null): string {
  const start = new Date(startIso);
  if (isNaN(start.getTime())) return '';
  const fmtLong = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  });
  const fmtDayLong = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  });
  const fmtTime = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });

  const timeStr = fmtTime.format(start);
  const [h, m] = timeStr.split(':');
  const hasTime = !allDay && !(parseInt(h, 10) === 0 && m === '00');
  const timeSuffix = hasTime ? ` · ${parseInt(h, 10)}h${m === '00' ? '' : m}` : '';

  if (!endIso) {
    const s = fmtLong.format(start);
    return `${s.charAt(0).toUpperCase() + s.slice(1)}${timeSuffix}`;
  }
  const end = new Date(endIso);
  if (isNaN(end.getTime())) {
    const s = fmtLong.format(start);
    return `${s.charAt(0).toUpperCase() + s.slice(1)}${timeSuffix}`;
  }

  const sYmd = start.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const eYmd = end.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  if (sYmd === eYmd) {
    const s = fmtLong.format(start);
    return `${s.charAt(0).toUpperCase() + s.slice(1)}${timeSuffix}`;
  }

  return `Du ${fmtDayLong.format(start)} au ${fmtDayLong.format(end)}${timeSuffix}`;
}

function getFlagUrl(iso2: string): string {
  return `https://flagcdn.com/w40/${iso2.toLowerCase()}.png`;
}

function getSetForEvent(startDateIso: string, sets: GameSet[]): GameSet | null {
  if (!startDateIso || sets.length === 0) return null;
  const d = new Date(startDateIso);
  if (isNaN(d.getTime())) return null;
  const eventYMD = d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  let matched: GameSet | null = null;
  for (const s of sets) {
    if (s.release_date <= eventYMD) {
      matched = s;
    } else {
      break;
    }
  }
  return matched;
}

interface PinCluster {
  key: string;
  iso2: string;
  cityLabel: string;
  x: number;
  y: number;
  events: MapEvent[];
  tier: Exclude<TierKey, 'all'>;
}

const WorldEventsMap: React.FC<Props> = ({ events, gameSets = [] }) => {
  const sortedSets = useMemo(
    () => [...gameSets].sort((a, b) => a.release_date.localeCompare(b.release_date)),
    [gameSets]
  );
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const [modalEvents, setModalEvents] = useState<MapEvent[]>([]);
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null);
  const [hoveredPinKey, setHoveredPinKey] = useState<string | null>(null);
  const [geocodedCities, setGeocodedCities] = useState<Record<string, [number, number]>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('rb_map_geocache_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [activeRegion, setActiveRegion] = useState<RegionKey | null>('world');
  const [activeTier, setActiveTier] = useState<TierKey>('all');
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);

  // Interactive pan & zoom state
  const [transform, setTransform] = useState({ zoom: 1, tx: 0, ty: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isInstantTransform, setIsInstantTransform] = useState(false);
  const [calloutsVisible, setCalloutsVisible] = useState(true);
  const wheelTimerRef = useRef<number | null>(null);
  const calloutRevealTimerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number; tx: number; ty: number; midX: number; midY: number } | null>(null);
  const suppressClickRef = useRef(false);
  const preferredSideRef = useRef<Map<string, boolean>>(new Map());
  const mapStageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState<number>(MAP_WIDTH);
  const isCompactStage = stageWidth < 480;

  // Measure rendered map stage width so callout pill layout uses true CSS pixels on every viewport
  useEffect(() => {
    const stage = mapStageRef.current;
    if (!stage) return;

    const initialWidth = Math.round(stage.getBoundingClientRect().width);
    if (initialWidth > 0) {
      setStageWidth(initialWidth);
    }

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const next = Math.round(entry.contentRect.width);
      if (next > 0) {
        setStageWidth((prev) => (prev === next ? prev : next));
      }
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  // Auto-deselect country when zooming back out toward world view
  useEffect(() => {
    if (selectedCountry && transform.zoom < 1.5) {
      setSelectedCountry(null);
    }
    if (transform.zoom <= 1.02 && !selectedCountry && activeRegion === null) {
      setActiveRegion('world');
    }
  }, [transform.zoom, selectedCountry, activeRegion]);

  // Reset remembered pill sides whenever the selected country or layout density changes
  useEffect(() => {
    preferredSideRef.current.clear();
  }, [selectedCountry, isCompactStage]);

  useEffect(() => {
    return () => {
      if (calloutRevealTimerRef.current !== null) {
        window.clearTimeout(calloutRevealTimerRef.current);
      }
    };
  }, []);

  const scheduleCalloutReveal = useCallback(() => {
    setCalloutsVisible(false);
    if (calloutRevealTimerRef.current !== null) {
      window.clearTimeout(calloutRevealTimerRef.current);
    }
    calloutRevealTimerRef.current = window.setTimeout(() => {
      setCalloutsVisible(true);
    }, 210);
  }, []);

  // Ensure drag state never gets stuck if pointer is released outside the SVG
  useEffect(() => {
    const onGlobalPointerEnd = () => {
      if (!dragStartRef.current) return;
      if (dragStartRef.current.moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      setIsDragging(false);
      dragStartRef.current = null;
    };
    window.addEventListener('pointerup', onGlobalPointerEnd);
    window.addEventListener('pointercancel', onGlobalPointerEnd);
    return () => {
      window.removeEventListener('pointerup', onGlobalPointerEnd);
      window.removeEventListener('pointercancel', onGlobalPointerEnd);
    };
  }, []);

  // Close event detail modal with Escape
  useEffect(() => {
    if (modalEvents.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalEvents([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalEvents.length]);

  // Separate country-localized events vs global/online events
  const { localizedEvents, globalEvents } = useMemo(() => {
    const localized: Array<MapEvent & { iso2: string }> = [];
    const global: MapEvent[] = [];
    for (const ev of events) {
      const iso2 = normalizeCountryCode(ev.country);
      if (iso2) {
        localized.push({ ...ev, iso2 });
      } else {
        global.push(ev);
      }
    }
    return { localizedEvents: localized, globalEvents: global };
  }, [events]);

  // Apply tier filter to localized events
  const filteredLocalized = useMemo(() => {
    if (activeTier === 'all') return localizedEvents;
    return localizedEvents.filter((ev) => getEventTier(ev) === activeTier);
  }, [localizedEvents, activeTier]);

  // Group by country
  const eventsByCountry = useMemo(() => {
    const map = new Map<string, Array<MapEvent & { iso2: string }>>();
    for (const ev of filteredLocalized) {
      const list = map.get(ev.iso2) || [];
      list.push(ev);
      map.set(ev.iso2, list);
    }
    return map;
  }, [filteredLocalized]);

  // Build sorted list of active countries
  const activeCountries = useMemo(() => {
    return Array.from(eventsByCountry.entries())
      .map(([iso2, list]) => ({
        iso2,
        nameFr: getCountryNameFr(iso2),
        count: list.length,
        nextDate: list[0]?.start_date || '',
      }))
      .sort((a, b) => b.count - a.count || a.nameFr.localeCompare(b.nameFr, 'fr'));
  }, [eventsByCountry]);

  // Build TopoJSON features + precomputed SVG path strings once (avoids re-projecting 176 polygons on hover/drag/zoom)
  const { countryPaths, featureByIso2, graticulePath, pathGenerator, projection } = useMemo(() => {
    const topology = worldAtlas as unknown as Topology<{ countries: GeometryCollection }>;
    const collection = feature(topology, topology.objects.countries) as FeatureCollection<Geometry>;
    const filteredFeatures: Feature<Geometry>[] = collection.features.filter(
      (f) => String(f.id).padStart(3, '0') !== '010'
    );
    const filteredCollection: FeatureCollection<Geometry> = {
      type: 'FeatureCollection',
      features: filteredFeatures,
    };

    const proj = geoNaturalEarth1().fitExtent(
      [
        [16, 16],
        [MAP_WIDTH - 16, MAP_HEIGHT - 16],
      ],
      filteredCollection
    );
    const generator = geoPath(proj);
    const graticule = generator(geoGraticule10()) || '';

    const byIso2 = new Map<string, Feature<Geometry>>();
    const precomputedPaths: Array<{ key: string; iso2?: string; d: string }> = [];

    filteredFeatures.forEach((f, idx) => {
      const numId = String(f.id ?? idx).padStart(3, '0');
      const iso2 = NUMERIC_TO_ISO2[numId];
      if (iso2) byIso2.set(iso2, f);
      const d = generator(f);
      if (d) {
        precomputedPaths.push({ key: `${numId}-${idx}`, iso2, d });
      }
    });

    return {
      countryPaths: precomputedPaths,
      featureByIso2: byIso2,
      graticulePath: graticule,
      pathGenerator: generator,
      projection: proj,
    };
  }, []);

  // Safely geocode any future unknown city in the background (cached in localStorage, silent fallback to country centroid)
  useEffect(() => {
    const missing: Array<{ cacheKey: string; query: string; iso2: string }> = [];
    for (const ev of localizedEvents) {
      if (matchKnownCity(ev)) continue;
      const city = extractCityCandidate(ev);
      if (!city) continue;
      const cacheKey = `${ev.iso2}:${city.toLowerCase()}`;
      if (geocodedCities[cacheKey]) continue;
      if (!missing.some((m) => m.cacheKey === cacheKey)) {
        missing.push({ cacheKey, query: city, iso2: ev.iso2 });
      }
    }
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      const updates: Record<string, [number, number]> = {};
      for (const item of missing.slice(0, 6)) {
        if (cancelled) break;
        try {
          const controller = new AbortController();
          const timer = window.setTimeout(() => controller.abort(), 2500);
          const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=${encodeURIComponent(
            item.iso2.toLowerCase()
          )}&q=${encodeURIComponent(item.query)}`;
          const res = await fetch(url, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          });
          window.clearTimeout(timer);
          if (!res.ok) continue;
          const data = (await res.json()) as Array<{ lon?: string; lat?: string }>;
          const lon = Number(data?.[0]?.lon);
          const lat = Number(data?.[0]?.lat);
          if (Number.isFinite(lon) && Number.isFinite(lat)) {
            updates[item.cacheKey] = [lon, lat];
          }
        } catch {
          // Silently fall back to country centroid
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setGeocodedCities((prev) => {
          const next = { ...prev, ...updates };
          try {
            window.localStorage.setItem('rb_map_geocache_v1', JSON.stringify(next));
          } catch {
            // ignore quota errors
          }
          return next;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [localizedEvents, geocodedCities]);

  // Resolve projected [x, y] and pin key for any localized event (known city -> geocache -> country polygon centroid)
  const resolveEventPin = useCallback(
    (ev: MapEvent, iso2: string): { x: number; y: number; cityLabel: string; pinKey: string } | null => {
      const known = matchKnownCity(ev);
      if (known) {
        const pt = projection(known.coords);
        if (pt) {
          return {
            x: pt[0],
            y: pt[1],
            cityLabel: known.cityLabel,
            pinKey: `${iso2}:${known.cityLabel.toLowerCase()}`,
          };
        }
      }

      const candidate = extractCityCandidate(ev);
      if (candidate) {
        const cacheKey = `${iso2}:${candidate.toLowerCase()}`;
        const cached = geocodedCities[cacheKey];
        if (cached) {
          const pt = projection(cached);
          if (pt) {
            return {
              x: pt[0],
              y: pt[1],
              cityLabel: candidate,
              pinKey: cacheKey,
            };
          }
        }
      }

      const fallbackLabel = candidate || getCountryNameFr(iso2);
      const micro = MICROSTATE_CENTROIDS[iso2];
      if (micro) {
        const pt = projection(micro);
        if (pt) {
          return {
            x: pt[0],
            y: pt[1],
            cityLabel: fallbackLabel,
            pinKey: `${iso2}:${fallbackLabel.toLowerCase()}`,
          };
        }
      }

      const focus = COUNTRY_FOCUS_BBOX[iso2];
      if (focus) {
        const pt = projection([(focus[0] + focus[2]) / 2, (focus[1] + focus[3]) / 2]);
        if (pt) {
          return {
            x: pt[0],
            y: pt[1],
            cityLabel: fallbackLabel,
            pinKey: `${iso2}:${fallbackLabel.toLowerCase()}`,
          };
        }
      }

      const feat = featureByIso2.get(iso2);
      if (feat) {
        const [cx, cy] = pathGenerator.centroid(feat);
        if (Number.isFinite(cx) && Number.isFinite(cy)) {
          return {
            x: cx,
            y: cy,
            cityLabel: fallbackLabel,
            pinKey: `${iso2}:${fallbackLabel.toLowerCase()}`,
          };
        }
      }

      return null;
    },
    [projection, geocodedCities, featureByIso2, pathGenerator]
  );

  // Build city pins (grouped when events share the same city), sorted north-to-south so overlap has natural depth
  const { pins, eventPinKeyMap } = useMemo(() => {
    const byCity = new Map<string, PinCluster>();
    const keyByEventId = new Map<string, string>();
    for (const ev of filteredLocalized) {
      const resolved = resolveEventPin(ev, ev.iso2);
      if (!resolved) continue;
      keyByEventId.set(ev.id, resolved.pinKey);
      const existing = byCity.get(resolved.pinKey);
      const evTier = getEventTier(ev);
      if (existing) {
        existing.events.push(ev);
        if (TIER_RANK[evTier] > TIER_RANK[existing.tier]) {
          existing.tier = evTier;
        }
      } else {
        byCity.set(resolved.pinKey, {
          key: resolved.pinKey,
          iso2: ev.iso2,
          cityLabel: resolved.cityLabel,
          x: resolved.x,
          y: resolved.y,
          events: [ev],
          tier: evTier,
        });
      }
    }
    return {
      pins: Array.from(byCity.values()).sort((a, b) => a.y - b.y),
      eventPinKeyMap: keyByEventId,
    };
  }, [filteredLocalized, resolveEventPin]);

  const clampTransform = useCallback((zoom: number, tx: number, ty: number) => {
    const clampedZoom = Math.min(MAX_ZOOM, Math.max(1, zoom));
    if (clampedZoom <= 1.01) {
      return { zoom: 1, tx: 0, ty: 0 };
    }
    const minTx = MAP_WIDTH - MAP_WIDTH * clampedZoom;
    const minTy = MAP_HEIGHT - MAP_HEIGHT * clampedZoom;
    return {
      zoom: clampedZoom,
      tx: Math.min(0, Math.max(minTx, tx)),
      ty: Math.min(0, Math.max(minTy, ty)),
    };
  }, []);

  // Mouse-wheel / trackpad zoom centered on cursor (non-passive so page doesn't scroll)
  useEffect(() => {
    const stage = mapStageRef.current;
    if (!stage) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const mx = ((e.clientX - rect.left) / rect.width) * MAP_WIDTH;
      const my = ((e.clientY - rect.top) / rect.height) * MAP_HEIGHT;
      const factor = Math.min(1.35, Math.max(0.75, Math.exp(-e.deltaY * 0.0018)));

      setActiveRegion(null);
      setIsInstantTransform(true);
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
      }
      wheelTimerRef.current = window.setTimeout(() => {
        setIsInstantTransform(false);
      }, 120);

      setTransform((prev) => {
        const nextZoom = Math.min(MAX_ZOOM, Math.max(1, prev.zoom * factor));
        if (nextZoom <= 1.02 && factor < 1) {
          return { zoom: 1, tx: 0, ty: 0 };
        }
        const ratio = nextZoom / prev.zoom;
        const nextTx = mx - (mx - prev.tx) * ratio;
        const nextTy = my - (my - prev.ty) * ratio;
        return clampTransform(nextZoom, nextTx, nextTy);
      });
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      stage.removeEventListener('wheel', onWheel);
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
      }
    };
  }, [clampTransform]);

  // Two-finger pinch-to-zoom on touch devices (leaves 1-finger page scroll untouched at zoom 1)
  const transformRef = useRef(transform);
  transformRef.current = transform;

  useEffect(() => {
    const stage = mapStageRef.current;
    if (!stage) return;

    const getTouchMetrics = (t1: Touch, t2: Touch, rect: DOMRect) => {
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      const dist = Math.hypot(dx, dy);
      const midX = (((t1.clientX + t2.clientX) / 2 - rect.left) / rect.width) * MAP_WIDTH;
      const midY = (((t1.clientY + t2.clientY) / 2 - rect.top) / rect.height) * MAP_HEIGHT;
      return { dist, midX, midY };
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const { dist, midX, midY } = getTouchMetrics(e.touches[0], e.touches[1], rect);
      if (dist < 10) return;
      dragStartRef.current = null;
      setIsDragging(false);
      setIsInstantTransform(true);
      setActiveRegion(null);
      pinchStartRef.current = {
        dist,
        zoom: transformRef.current.zoom,
        tx: transformRef.current.tx,
        ty: transformRef.current.ty,
        midX,
        midY,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinchStartRef.current) return;
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const { dist, midX, midY } = getTouchMetrics(e.touches[0], e.touches[1], rect);
      const start = pinchStartRef.current;
      const factor = dist / start.dist;
      const nextZoom = Math.min(MAX_ZOOM, Math.max(1, start.zoom * factor));
      const ratio = nextZoom / start.zoom;
      const nextTx = midX - (start.midX - start.tx) * ratio;
      const nextTy = midY - (start.midY - start.ty) * ratio;
      setTransform(clampTransform(nextZoom, nextTx, nextTy));
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchStartRef.current) {
        pinchStartRef.current = null;
        setIsInstantTransform(false);
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 50);
      }
    };

    stage.addEventListener('touchstart', onTouchStart, { passive: false });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd);
    stage.addEventListener('touchcancel', onTouchEnd);
    return () => {
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
      stage.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [clampTransform]);

  // Fit a geographic [minLon, minLat, maxLon, maxLat] bounding box into the map viewport
  const zoomToBbox = useCallback(
    (bbox: [number, number, number, number], fillRatio = 0.84, minZoom = 1.2) => {
      const [minLon, minLat, maxLon, maxLat] = bbox;
      const sampleLons = [minLon, (minLon + maxLon) / 2, maxLon];
      const sampleLats = [minLat, (minLat + maxLat) / 2, maxLat];
      const pts: Array<[number, number]> = [];
      for (const lon of sampleLons) {
        for (const lat of sampleLats) {
          const p = projection([lon, lat]);
          if (p) pts.push(p);
        }
      }
      if (pts.length < 2) return;

      const x0 = Math.min(...pts.map((p) => p[0]));
      const x1 = Math.max(...pts.map((p) => p[0]));
      const y0 = Math.min(...pts.map((p) => p[1]));
      const y1 = Math.max(...pts.map((p) => p[1]));
      const bw = Math.max(24, x1 - x0);
      const bh = Math.max(24, y1 - y0);
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;

      const targetZoom = Math.min(
        MAX_ZOOM,
        Math.max(minZoom, Math.min((MAP_WIDTH * fillRatio) / bw, (MAP_HEIGHT * fillRatio) / bh))
      );
      const tx = MAP_WIDTH / 2 - cx * targetZoom;
      const ty = MAP_HEIGHT / 2 - cy * targetZoom;

      setTransform(clampTransform(targetZoom, tx, ty));
    },
    [projection, clampTransform]
  );

  // Compute an optimal zoom/pan transform so the selected country fills the map nicely
  const zoomToCountry = useCallback(
    (iso2: string) => {
      scheduleCalloutReveal();
      const focusBbox = COUNTRY_FOCUS_BBOX[iso2];
      if (focusBbox) {
        setActiveRegion(null);
        zoomToBbox(focusBbox, 0.74, 1.6);
        return;
      }

      const feat = featureByIso2.get(iso2);
      if (!feat) return;
      const [[bx0, by0], [bx1, by1]] = pathGenerator.bounds(feat);
      if (!isFinite(bx0) || !isFinite(bx1) || !isFinite(by0) || !isFinite(by1)) return;

      const bw = Math.max(24, bx1 - bx0);
      const bh = Math.max(24, by1 - by0);
      const cx = (bx0 + bx1) / 2;
      const cy = (by0 + by1) / 2;

      const targetZoom = Math.min(
        MAX_ZOOM,
        Math.max(1.8, Math.min((MAP_WIDTH * 0.74) / bw, (MAP_HEIGHT * 0.74) / bh))
      );
      const tx = MAP_WIDTH / 2 - cx * targetZoom;
      const ty = MAP_HEIGHT / 2 - cy * targetZoom;

      setActiveRegion(null);
      setTransform(clampTransform(targetZoom, tx, ty));
    },
    [featureByIso2, pathGenerator, clampTransform, zoomToBbox, scheduleCalloutReveal]
  );

  const applyRegion = (region: RegionKey) => {
    setActiveRegion(region);
    setSelectedCountry(null);
    const preset = REGION_VIEWS[region];
    if (!preset.bbox) {
      setTransform({ zoom: 1, tx: 0, ty: 0 });
    } else {
      zoomToBbox(preset.bbox, 0.86);
    }
  };

  const resetToWorld = () => {
    setSelectedCountry(null);
    setActiveRegion('world');
    setTransform({ zoom: 1, tx: 0, ty: 0 });
  };

  const handleZoomStep = (factor: number) => {
    setActiveRegion(null);
    setTransform((prev) => {
      const nextZoom = Math.min(MAX_ZOOM, Math.max(1, prev.zoom * factor));
      if (nextZoom <= 1.02 && factor < 1) {
        return { zoom: 1, tx: 0, ty: 0 };
      }
      const cx = MAP_WIDTH / 2;
      const cy = MAP_HEIGHT / 2;
      const ratio = nextZoom / prev.zoom;
      const nextTx = cx - (cx - prev.tx) * ratio;
      const nextTy = cy - (cy - prev.ty) * ratio;
      return clampTransform(nextZoom, nextTx, nextTy);
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (transform.zoom <= 1 || pinchStartRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      tx: transform.tx,
      ty: transform.ty,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const stage = mapStageRef.current;
    if (stage && e.pointerType === 'mouse' && (hoveredCountry || hoveredPinKey)) {
      const rect = stage.getBoundingClientRect();
      setTooltipPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    const drag = dragStartRef.current;
    if (!drag || !stage) return;
    const rawDx = e.clientX - drag.x;
    const rawDy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(rawDx, rawDy) < 5) return;
      drag.moved = true;
      setIsDragging(true);
    }
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = MAP_WIDTH / rect.width;
    const scaleY = MAP_HEIGHT / rect.height;
    const nextTx = drag.tx + rawDx * scaleX;
    const nextTy = drag.ty + rawDy * scaleY;
    setTransform((prev) => clampTransform(prev.zoom, nextTx, nextTy));
  };

  const handlePointerUp = () => {
    if (dragStartRef.current?.moved) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleCountryClick = (iso2: string) => {
    if (suppressClickRef.current) return;
    if (!eventsByCountry.has(iso2)) return;
    if (selectedCountry === iso2) {
      resetToWorld();
    } else {
      setSelectedCountry(iso2);
      zoomToCountry(iso2);
    }
  };

  const handlePinClick = (pin: PinCluster) => {
    if (suppressClickRef.current) return;
    if (selectedCountry !== pin.iso2) {
      setSelectedCountry(pin.iso2);
      zoomToCountry(pin.iso2);
      return;
    }
    setModalEvents(pin.events);
  };

  const handleEventCardClick = (ev: MapEvent, iso2?: string) => {
    if (iso2 && eventsByCountry.has(iso2)) {
      setSelectedCountry(iso2);
      zoomToCountry(iso2);
    }
    setModalEvents([ev]);
  };

  const panelEvents = useMemo(() => {
    if (selectedCountry) {
      return eventsByCountry.get(selectedCountry) || [];
    }
    return filteredLocalized;
  }, [selectedCountry, eventsByCountry, filteredLocalized]);

  const hoveredPin = useMemo(
    () => (hoveredPinKey ? pins.find((p) => p.key === hoveredPinKey) || null : null),
    [hoveredPinKey, pins]
  );

  const hoveredCountryInfo = useMemo(() => {
    if (!hoveredCountry) return null;
    const list = eventsByCountry.get(hoveredCountry);
    if (!list || list.length === 0) return null;
    return {
      iso2: hoveredCountry,
      nameFr: getCountryNameFr(hoveredCountry),
      count: list.length,
      nextEvent: list[0],
    };
  }, [hoveredCountry, eventsByCountry]);

  const selectedCountryName = selectedCountry ? getCountryNameFr(selectedCountry) : null;

  // Compute sleek compact callout pills for the selected country with real 2D anti-overlap placement in CSS pixels
  const countryCallouts = useMemo(() => {
    if (!selectedCountry || transform.zoom < 1.5) return [];
    const countryPins = pins.filter((p) => p.iso2 === selectedCountry);

    const stageW = stageWidth > 0 ? stageWidth : MAP_WIDTH;
    const scale = stageW / MAP_WIDTH;
    const stageH = stageW * (MAP_HEIGHT / MAP_WIDTH);

    const PILL_H = isCompactStage ? 18 : 22;
    const GAP_X = isCompactStage ? 6 : 11;
    const PAD_X = isCompactStage ? 4 : 6;
    const PAD_Y = isCompactStage ? 3 : 5;
    const EDGE_X = isCompactStage ? 6 : 10;
    const EDGE_Y_TOP = isCompactStage ? 12 : 44;
    const EDGE_Y_BOTTOM = isCompactStage ? 12 : 44;

    const items = countryPins.map((pin) => {
      const px = (pin.x * transform.zoom + transform.tx) * scale;
      const py = (pin.y * transform.zoom + transform.ty) * scale;
      const firstEv = pin.events[0];
      const dateText =
        pin.events.length === 1
          ? formatCompactDate(firstEv.start_date, firstEv.end_date)
          : `${formatCompactDate(firstEv.start_date, firstEv.end_date)} (+${pin.events.length - 1})`;
      const estW = isCompactStage
        ? Math.min(126, Math.max(40, Math.round(pin.cityLabel.length * 5.4 + 20)))
        : Math.max(76, Math.round(`${pin.cityLabel} · ${dateText}`.length * 5.6 + 24));
      const remembered = preferredSideRef.current.get(pin.key);
      let flipLeft = remembered !== undefined ? remembered : px + GAP_X + estW > stageW - EDGE_X;
      // Still respect map edges if the remembered side would clip
      if (flipLeft && px - GAP_X - estW < EDGE_X && px + GAP_X + estW <= stageW - EDGE_X) {
        flipLeft = false;
      } else if (!flipLeft && px + GAP_X + estW > stageW - EDGE_X && px - GAP_X - estW >= EDGE_X) {
        flipLeft = true;
      }

      return {
        pin,
        px,
        py,
        dateText,
        estW,
        flipLeft,
        // Center-y of the pill in rendered CSS pixels (starts aligned with scaled pin head)
        cy: py - Math.round(11 * scale),
      };
    });

    const getBox = (it: (typeof items)[number]) => {
      const x0 = it.flipLeft ? it.px - GAP_X - it.estW : it.px + GAP_X;
      const x1 = x0 + it.estW;
      const y0 = it.cy - PILL_H / 2;
      const y1 = it.cy + PILL_H / 2;
      return { x0, x1, y0, y1 };
    };

    // Pass 1: if two pins are close horizontally, flip the western one to the left so they fan out naturally
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const ba = getBox(a);
        const bb = getBox(b);
        const overlapX = ba.x0 < bb.x1 + PAD_X && ba.x1 + PAD_X > bb.x0;
        const overlapY = ba.y0 < bb.y1 + PAD_Y && ba.y1 + PAD_Y > bb.y0;
        if (overlapX && overlapY) {
          const leftMost = a.px <= b.px ? a : b;
          const rightMost = a.px <= b.px ? b : a;
          if (!leftMost.flipLeft && leftMost.px - GAP_X - leftMost.estW > EDGE_X) {
            leftMost.flipLeft = true;
          } else if (rightMost.flipLeft && rightMost.px + GAP_X + rightMost.estW < stageW - EDGE_X) {
            rightMost.flipLeft = false;
          }
        }
      }
    }

    // Pass 2: iterative vertical relaxation so zero pills ever overlap, including near top/bottom borders
    const minCy = EDGE_Y_TOP;
    const maxCy = Math.max(minCy, stageH - EDGE_Y_BOTTOM);
    for (let iter = 0; iter < 14; iter++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          const ba = getBox(a);
          const bb = getBox(b);
          const overlapX = ba.x0 < bb.x1 + PAD_X && ba.x1 + PAD_X > bb.x0;
          const overlapY = ba.y0 < bb.y1 + PAD_Y && ba.y1 + PAD_Y > bb.y0;
          if (overlapX && overlapY) {
            const needed = PILL_H + PAD_Y - Math.abs(a.cy - b.cy);
            const push = Math.max(2, needed / 2 + 0.5);
            const upper = a.cy <= b.cy ? a : b;
            const lower = a.cy <= b.cy ? b : a;
            upper.cy -= push;
            lower.cy += push;

            if (upper.cy < minCy) {
              const overflow = minCy - upper.cy;
              upper.cy = minCy;
              lower.cy = Math.min(maxCy, lower.cy + overflow);
            }
            if (lower.cy > maxCy) {
              const overflow = lower.cy - maxCy;
              lower.cy = maxCy;
              upper.cy = Math.max(minCy, upper.cy - overflow);
            }
            moved = true;
          }
        }
      }
      if (!moved) break;
    }

    // Remember resolved sides for this country so zooming in doesn't make pills jump sides
    for (const it of items) {
      preferredSideRef.current.set(it.pin.key, it.flipLeft);
    }

    // Clamp inside visible frame
    return items
      .map((it) => {
        const clampedCy = Math.min(maxCy, Math.max(minCy, it.cy));
        const leftPct = (it.px / stageW) * 100;
        const topPct = (clampedCy / stageH) * 100;
        return { ...it, cy: clampedCy, leftPct, topPct, gapPx: GAP_X };
      })
      .filter((it) => it.leftPct >= -4 && it.leftPct <= 104 && it.topPct >= -4 && it.topPct <= 104);
  }, [selectedCountry, pins, transform, stageWidth, isCompactStage]);

  const handleToggleTier = (tier: Exclude<TierKey, 'all'>) => {
    const nextTier: TierKey = activeTier === tier ? 'all' : tier;
    setActiveTier(nextTier);
    if (selectedCountry && nextTier !== 'all') {
      const remaining = localizedEvents.filter(
        (ev) => ev.iso2 === selectedCountry && getEventTier(ev) === nextTier
      );
      if (remaining.length === 0) resetToWorld();
    }
  };

  return (
    <div className="space-y-8">
      {/* Main 2-column workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-stretch">
        {/* Map stage */}
        <div className="min-w-0">
          <div className="relative rounded-2xl bg-[#070d1f] border border-rift-700/45 overflow-hidden select-none">
            {/* Top-left control: stacked header bar on mobile so map stays 100% unobstructed, floating overlay on sm+ */}
            <div className="px-2.5 py-2 border-b border-rift-700/35 bg-rift-950/60 flex items-center justify-center sm:block sm:p-0 sm:border-0 sm:bg-transparent sm:absolute sm:top-3 sm:left-3 sm:z-20">
              {selectedCountry ? (
                <div
                  key="selected-country"
                  className="inline-flex items-center gap-2 px-3 py-1 sm:py-1.5 rounded-lg bg-rift-950/90 border border-rift-700/60 backdrop-blur-sm"
                >
                  <img
                    src={getFlagUrl(selectedCountry)}
                    alt={selectedCountry}
                    className="w-4 h-3 rounded-[2px] object-cover"
                  />
                  <span className="text-xs font-medium text-rift-50">
                    {selectedCountryName || selectedCountry}
                  </span>
                  <button
                    type="button"
                    onClick={resetToWorld}
                    className="ml-1 pl-2 border-l border-rift-700/60 text-[11px] text-rift-400 hover:text-rift-100 transition-colors"
                  >
                    <span>Vue monde</span>
                  </button>
                </div>
              ) : (
                <div
                  key="region-views"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-rift-950/85 border border-rift-700/45 backdrop-blur-sm"
                  role="group"
                  aria-label="Zoom par région"
                >
                  {(Object.keys(REGION_VIEWS) as RegionKey[]).map((key) => {
                    const active = activeRegion === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyRegion(key)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-spirit/70 ${
                          active
                            ? 'bg-rift-800/95 text-rift-50 shadow-sm'
                            : 'text-rift-400 hover:text-rift-100'
                        }`}
                      >
                        {key === 'apac' ? (
                          <>
                            <span className="sm:hidden">Asie</span>
                            <span className="hidden sm:inline">Asie-Pacifique</span>
                          </>
                        ) : (
                          <span>{REGION_VIEWS[key].label}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div
              ref={mapStageRef}
              onMouseLeave={() => {
                setHoveredCountry(null);
                setHoveredPinKey(null);
                setTooltipPos(null);
              }}
              className="relative"
            >

            <svg
              viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
              translate="no"
              className={`notranslate w-full h-auto block ${
                transform.zoom > 1
                  ? isDragging
                    ? 'cursor-grabbing touch-none'
                    : 'cursor-grab touch-none'
                  : 'cursor-default'
              }`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onClick={() => {
                if (suppressClickRef.current) return;
                if (selectedCountry) resetToWorld();
              }}
              role="img"
              aria-label="Carte du monde des futurs événements Riftbound"
            >
              <defs>
                <linearGradient id="pin-major-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#e35674" />
                  <stop offset="52%" stopColor="#a82443" />
                  <stop offset="100%" stopColor="#6b1026" />
                </linearGradient>
                <linearGradient id="pin-rr-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#ffad42" />
                  <stop offset="55%" stopColor="#E9870F" />
                  <stop offset="100%" stopColor="#b55d06" />
                </linearGradient>
                <linearGradient id="pin-showdown-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#b2bdf7" />
                  <stop offset="55%" stopColor="#7c8ce4" />
                  <stop offset="100%" stopColor="#4f5eb0" />
                </linearGradient>
                <filter id="pin-shadow" x="-40%" y="-30%" width="180%" height="180%">
                  <feDropShadow dx="0" dy="1.5" stdDeviation="1.4" floodColor="#02050c" floodOpacity="0.65" />
                </filter>
              </defs>

              <g
                style={{
                  transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.zoom})`,
                  transformOrigin: '0 0',
                  willChange: 'transform',
                  transition:
                    isDragging || isInstantTransform
                      ? 'none'
                      : 'transform 280ms cubic-bezier(0.2, 0.85, 0.25, 1)',
                }}
              >
                {/* Subtle latitude/longitude graticule */}
                <path
                  d={graticulePath}
                  fill="none"
                  stroke="rgba(159, 179, 200, 0.055)"
                  strokeWidth={0.55 / Math.sqrt(transform.zoom)}
                />

                {/* Country polygons (precomputed SVG paths) */}
                {countryPaths.map(({ key, iso2, d }) => {
                  const hasEvents = Boolean(iso2 && eventsByCountry.has(iso2));
                  const isSelected = Boolean(iso2 && selectedCountry === iso2);
                  const isHovered = Boolean(iso2 && hoveredCountry === iso2);
                  const isDimmed = selectedCountry !== null && !isSelected;

                  let fill = isDimmed ? '#0b1226' : '#0f1830';
                  let stroke = isDimmed ? '#15203b' : '#1c2b4d';
                  let strokeWidth = 0.55 / Math.sqrt(transform.zoom);

                  if (hasEvents) {
                    fill = isSelected
                      ? 'rgba(233, 135, 15, 0.22)'
                      : isHovered
                        ? '#23345c'
                        : isDimmed
                          ? '#131d38'
                          : '#192647';
                    stroke = isSelected
                      ? '#E9870F'
                      : isHovered
                        ? 'rgba(233, 135, 15, 0.7)'
                        : isDimmed
                          ? 'rgba(233, 135, 15, 0.16)'
                          : 'rgba(233, 135, 15, 0.32)';
                    strokeWidth = (isSelected ? 1.2 : 0.75) / Math.sqrt(transform.zoom);
                  }

                  return (
                    <path
                      key={key}
                      d={d}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      className={hasEvents ? 'cursor-pointer transition-colors duration-200' : ''}
                      onMouseEnter={() => {
                        if (iso2 && hasEvents) setHoveredCountry(iso2);
                      }}
                      onMouseLeave={() => {
                        if (iso2 && hoveredCountry === iso2) setHoveredCountry(null);
                      }}
                      onClick={(e) => {
                        if (iso2 && hasEvents) {
                          e.stopPropagation();
                          handleCountryClick(iso2);
                        }
                      }}
                    />
                  );
                })}

                {/* Sculpted city event pins */}
                {pins.map((pin) => {
                  const isSelectedCountry = selectedCountry === pin.iso2;
                  const isDimmed = selectedCountry !== null && !isSelectedCountry;
                  const isHovered = hoveredPinKey === pin.key;
                  const invZoom = 1 / transform.zoom;
                  const visual = getTierVisual(pin.tier);
                  // Keep pins crisp in world view and slightly larger when zoomed into a country
                  const pinScale = (isSelectedCountry ? 1.18 : 0.92) * invZoom * visual.scaleMult;
                  const gradId = visual.gradId;
                  const accentColor = visual.accentColor;

                  return (
                    <g
                      key={pin.key}
                      transform={`translate(${pin.x}, ${pin.y})`}
                      className="cursor-pointer"
                      style={{ opacity: isDimmed ? 0.2 : 1, transition: 'opacity 220ms ease' }}
                      onMouseEnter={() => {
                        setHoveredPinKey(pin.key);
                        setHoveredCountry(pin.iso2);
                      }}
                      onMouseLeave={() => {
                        setHoveredPinKey(null);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePinClick(pin);
                      }}
                    >
                      {/* Invisible hit target anchored over pin body */}
                      <circle
                        cy={-11 * pinScale}
                        r={(isSelectedCountry ? 14 : 9) * pinScale}
                        fill="transparent"
                      />

                      {/* Ground anchor shadow */}
                      <ellipse
                        cx={0}
                        cy={0.4 * pinScale}
                        rx={(isHovered ? 4.8 : 4.1) * pinScale}
                        ry={1.5 * pinScale}
                        fill="#020612"
                        fillOpacity={isHovered ? 0.5 : 0.72}
                      />

                      {/* Sculpted teardrop pin body with subtle lift on hover */}
                      <g
                        transform={`scale(${pinScale}) translate(0, ${isHovered ? -2.2 : 0})`}
                        style={{ transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                        filter="url(#pin-shadow)"
                      >
                        {/* Outer dark silhouette + gradient fill */}
                        <path
                          d="M 0 0 C -1.8 -3.4 -6.8 -7.8 -6.8 -12.6 A 6.8 6.8 0 1 1 6.8 -12.6 C 6.8 -7.8 1.8 -3.4 0 0 Z"
                          fill={gradId}
                          stroke={isHovered || isSelectedCountry ? '#ffffff' : '#060b1a'}
                          strokeWidth={isHovered ? 1.15 : 0.9}
                          strokeLinejoin="round"
                        />

                        {/* Inner top specular arc */}
                        <path
                          d="M -4.4 -14.2 A 4.8 4.8 0 0 1 4.4 -14.2"
                          fill="none"
                          stroke="rgba(255,255,255,0.42)"
                          strokeWidth={0.85}
                          strokeLinecap="round"
                        />

                        {/* Pin center emblem: count badge, diamond crest for RC/Worlds, or clean recessed dot */}
                        {pin.events.length > 1 ? (
                          <>
                            <circle cx={0} cy={-12.6} r={4.2} fill="#070d1f" />
                            <text
                              x={0}
                              y={-12.5}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill={accentColor}
                              fontSize={5.8}
                              fontWeight={700}
                              style={{ pointerEvents: 'none', fontFamily: 'Inter, system-ui, sans-serif' }}
                            >
                              {pin.events.length}
                            </text>
                          </>
                        ) : pin.tier === 'major' ? (
                          <>
                            <circle cx={0} cy={-12.6} r={3.6} fill="#070d1f" />
                            <path
                              d="M 0 -15.1 L 1.1 -13.2 L 2.5 -12.6 L 1.1 -12 L 0 -10.1 L -1.1 -12 L -2.5 -12.6 L -1.1 -13.2 Z"
                              fill="#ffccd7"
                            />
                          </>
                        ) : pin.tier === 'rr' ? (
                          <>
                            <circle cx={0} cy={-12.6} r={3.0} fill="#070d1f" />
                            <circle cx={0} cy={-12.6} r={1.15} fill="#ffad42" />
                          </>
                        ) : (
                          <circle cx={0} cy={-12.6} r={2.3} fill="#070d1f" />
                        )}
                      </g>
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Sleek single-line callout pills when zoomed into a country (city-only on compact mobile screens) */}
            {countryCallouts.length > 0 && (
              <div
                className={`pointer-events-none absolute inset-0 z-10 overflow-hidden transition-opacity duration-150 ease-out ${
                  calloutsVisible ? 'opacity-100' : 'opacity-0'
                }`}
              >
                {countryCallouts.map(({ pin, leftPct, topPct, flipLeft, dateText, gapPx }) => {
                  const isHovered = hoveredPinKey === pin.key;
                  const dotColor = getTierVisual(pin.tier).dotClass;

                  return (
                    <button
                      key={`callout-${pin.key}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePinClick(pin);
                      }}
                      onMouseEnter={() => {
                        setHoveredPinKey(pin.key);
                        setHoveredCountry(pin.iso2);
                      }}
                      onMouseLeave={() => setHoveredPinKey(null)}
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        transform: flipLeft
                          ? `translate(calc(-100% - ${gapPx}px), -50%)`
                          : `translate(${gapPx}px, -50%)`,
                        transition:
                          isDragging || isInstantTransform
                            ? 'none'
                            : 'left 280ms cubic-bezier(0.2, 0.85, 0.25, 1), top 280ms cubic-bezier(0.2, 0.85, 0.25, 1), border-color 150ms ease, background-color 150ms ease',
                      }}
                      className={`pointer-events-auto absolute inline-flex items-center rounded-full border backdrop-blur-md shadow-sm whitespace-nowrap focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-spirit/70 ${
                        isCompactStage ? 'h-[18px] gap-1 px-1.5' : 'h-[22px] gap-1.5 px-2'
                      } ${
                        flipLeft ? 'flex-row-reverse' : 'flex-row'
                      } ${
                        isHovered
                          ? 'bg-rift-900/95 border-accent-spirit/70'
                          : 'bg-[#070d1f]/88 border-rift-700/65 hover:border-accent-spirit/55'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                      <span
                        className={
                          isCompactStage
                            ? 'text-[10px] font-medium text-rift-50 leading-none max-w-[110px] truncate'
                            : 'text-[11px] font-medium text-rift-50 leading-normal'
                        }
                      >
                        {pin.cityLabel}
                      </span>
                      {!isCompactStage && (
                        <>
                          <span className="text-rift-500 text-[10px] leading-normal">·</span>
                          <span className="text-[10px] text-rift-300 tabular-nums leading-normal">
                            {dateText}
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Restrained floating tooltip */}
            {tooltipPos && (hoveredPin || hoveredCountryInfo) && !isDragging && modalEvents.length === 0 && (
              <div
                className="pointer-events-none absolute z-20 px-3 py-2 rounded-lg bg-rift-950/95 border border-rift-700/70 shadow-lg max-w-[240px]"
                style={{
                  left: Math.min(
                    tooltipPos.x + 14,
                    (mapStageRef.current?.clientWidth || 600) - 230
                  ),
                  top: Math.max(10, tooltipPos.y - 58),
                }}
              >
                {hoveredPin ? (
                  <div key="tooltip-pin" className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <img
                        src={getFlagUrl(hoveredPin.iso2)}
                        alt={hoveredPin.iso2}
                        className="w-4 h-3 rounded-[2px] object-cover shrink-0"
                      />
                      <span className="text-xs font-semibold text-rift-50 truncate">
                        {hoveredPin.cityLabel}
                      </span>
                      <span className="text-[11px] text-rift-400 tabular-nums ml-auto">
                        {`${hoveredPin.events.length} ${hoveredPin.events.length > 1 ? 'events' : 'event'}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-rift-300 truncate">
                      <span>{hoveredPin.events[0].title}</span>
                    </p>
                    <p className="text-[10px] text-rift-400 tabular-nums">
                      <span>{formatDateRange(hoveredPin.events[0].start_date, hoveredPin.events[0].end_date)}</span>
                      <span>{' · '}</span>
                      <span>{selectedCountry === hoveredPin.iso2 ? 'Cliquer pour voir' : 'Cliquer pour zoomer'}</span>
                    </p>
                  </div>
                ) : hoveredCountryInfo ? (
                  <div key="tooltip-country" className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <img
                        src={getFlagUrl(hoveredCountryInfo.iso2)}
                        alt={hoveredCountryInfo.iso2}
                        className="w-4 h-3 rounded-[2px] object-cover shrink-0"
                      />
                      <span className="text-xs font-semibold text-rift-50">
                        {hoveredCountryInfo.nameFr}
                      </span>
                    </div>
                    <p className="text-[11px] text-rift-300 tabular-nums">
                      <span>
                        {`${hoveredCountryInfo.count} ${hoveredCountryInfo.count > 1 ? 'événements à venir' : 'événement à venir'}`}
                      </span>
                    </p>
                  </div>
                ) : null}
              </div>
            )}

            {/* Top-right zoom controls (desktop/tablet only; mobile uses pinch-to-zoom) */}
            <div className="hidden sm:flex absolute top-3 right-3 z-20 items-center gap-1 bg-rift-950/85 border border-rift-700/40 rounded-lg p-1">
              {transform.zoom > 1.05 && (
                <button
                  type="button"
                  onClick={resetToWorld}
                  className="px-2 h-7 flex items-center justify-center rounded text-[11px] text-rift-300 hover:text-rift-50 hover:bg-rift-800/70 transition-colors"
                  aria-label="Réinitialiser la vue"
                  title="Réinitialiser la vue"
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => handleZoomStep(1.45)}
                translate="no"
                className="notranslate w-7 h-7 flex items-center justify-center rounded text-rift-300 hover:text-rift-50 hover:bg-rift-800/70 transition-colors text-sm font-medium"
                aria-label="Zoomer"
                title="Zoomer"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => handleZoomStep(1 / 1.45)}
                disabled={transform.zoom <= 1.01}
                translate="no"
                className="notranslate w-7 h-7 flex items-center justify-center rounded text-rift-300 hover:text-rift-50 hover:bg-rift-800/70 disabled:opacity-35 disabled:pointer-events-none transition-colors text-sm font-medium"
                aria-label="Dézoomer"
                title="Dézoomer"
              >
                −
              </button>
            </div>
            </div>

            {/* Interactive legend / tier filter: docked footer on mobile, floating bottom-left overlay on sm+ */}
            <div className="px-2.5 py-2 border-t border-rift-700/35 bg-rift-950/60 flex items-center justify-center sm:block sm:p-0 sm:border-0 sm:bg-transparent sm:absolute sm:bottom-3 sm:left-3 sm:z-20">
              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-rift-950/85 border border-rift-700/45 backdrop-blur-sm"
                role="group"
                aria-label="Filtrer par catégorie d'événement"
              >
              {(
                [
                  {
                    key: 'major' as const,
                    label: 'RC / Worlds',
                    activeClass: 'bg-[#b8294a]/25 text-[#ffd0db] border-[#c83254]/55',
                    icon: (
                      <svg className="w-3 h-3.5 shrink-0" viewBox="-8 -20 16 21" aria-hidden="true">
                        <path
                          d="M 0 0 C -1.8 -3.4 -6.8 -7.8 -6.8 -12.6 A 6.8 6.8 0 1 1 6.8 -12.6 C 6.8 -7.8 1.8 -3.4 0 0 Z"
                          fill="#b8294a"
                        />
                        <circle cx={0} cy={-12.6} r={3.2} fill="#070d1f" />
                      </svg>
                    ),
                  },
                  {
                    key: 'rr' as const,
                    label: 'RBR',
                    activeClass: 'bg-[#E9870F]/20 text-[#ffd299] border-[#E9870F]/50',
                    icon: (
                      <svg className="w-3 h-3.5 shrink-0" viewBox="-8 -20 16 21" aria-hidden="true">
                        <path
                          d="M 0 0 C -1.8 -3.4 -6.8 -7.8 -6.8 -12.6 A 6.8 6.8 0 1 1 6.8 -12.6 C 6.8 -7.8 1.8 -3.4 0 0 Z"
                          fill="#E9870F"
                        />
                        <circle cx={0} cy={-12.6} r={2.8} fill="#070d1f" />
                        <circle cx={0} cy={-12.6} r={1.1} fill="#ffad42" />
                      </svg>
                    ),
                  },
                  {
                    key: 'showdown' as const,
                    label: 'Showdown',
                    activeClass: 'bg-[#7c8ce4]/20 text-[#d1d8ff] border-[#7c8ce4]/50',
                    icon: (
                      <svg className="w-3 h-3.5 shrink-0" viewBox="-8 -20 16 21" aria-hidden="true">
                        <path
                          d="M 0 0 C -1.8 -3.4 -6.8 -7.8 -6.8 -12.6 A 6.8 6.8 0 1 1 6.8 -12.6 C 6.8 -7.8 1.8 -3.4 0 0 Z"
                          fill="#7c8ce4"
                        />
                        <circle cx={0} cy={-12.6} r={2.3} fill="#070d1f" />
                      </svg>
                    ),
                  },
                ] as const
              ).map(({ key, label, activeClass, icon }) => {
                const isSelected = activeTier === key;
                const isDimmed = activeTier !== 'all' && !isSelected;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleToggleTier(key)}
                    aria-pressed={isSelected}
                    title={isSelected ? 'Afficher toutes les catégories' : `Filtrer : ${label}`}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-spirit/70 ${
                      isSelected
                        ? activeClass
                        : isDimmed
                          ? 'border-transparent text-rift-400 opacity-45 hover:opacity-85 hover:bg-rift-800/50'
                          : 'border-transparent text-rift-200 hover:bg-rift-800/60 hover:text-rift-50'
                    }`}
                  >
                    {icon}
                    <span>{label}</span>
                  </button>
                );
              })}

              {activeTier !== 'all' && (
                <button
                  type="button"
                  onClick={() => setActiveTier('all')}
                  aria-label="Réinitialiser le filtre"
                  title="Tout afficher"
                  className="ml-0.5 w-6 h-6 inline-flex items-center justify-center rounded-md text-accent-spirit hover:text-[#ffad42] hover:bg-accent-spirit/15 transition-colors"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
              </div>
            </div>
          </div>
        </div>

        {/* Right editorial panel */}
        <div className="lg:relative min-w-0">
          <aside className="rounded-2xl bg-rift-900/60 border border-rift-700/45 overflow-hidden flex flex-col lg:absolute lg:inset-0">
          {/* Panel header */}
          <div className="px-5 py-4 border-b border-rift-700/40 flex items-center justify-between gap-3">
            {selectedCountry ? (
              <div key="panel-country" className="flex items-center gap-2.5 min-w-0">
                <img
                  src={getFlagUrl(selectedCountry)}
                  alt={selectedCountry}
                  className="w-5 h-3.5 rounded-[2px] object-cover shrink-0"
                />
                <div className="min-w-0">
                  <h2 className="text-sm font-display font-semibold text-rift-50 truncate">
                    <span>{selectedCountryName || selectedCountry}</span>
                  </h2>
                  <p className="text-xs text-rift-400 tabular-nums">
                    <span>
                      {`${panelEvents.length} ${panelEvents.length > 1 ? 'événements à venir' : 'événement à venir'}`}
                    </span>
                  </p>
                </div>
              </div>
            ) : (
              <div key="panel-all">
                <h2 className="text-sm font-display font-semibold text-rift-50">
                  <span>Prochains rendez-vous</span>
                </h2>
                <p className="text-xs text-rift-400 tabular-nums">
                  <span>{`${panelEvents.length} événements · ${activeCountries.length} pays`}</span>
                </p>
              </div>
            )}

            {selectedCountry && (
              <button
                type="button"
                onClick={resetToWorld}
                className="text-xs text-rift-400 hover:text-rift-100 transition-colors shrink-0"
              >
                <span>Tout voir</span>
              </button>
            )}
          </div>

          {/* Scrollable event list */}
          <div
            className="divide-y divide-rift-700/30 overflow-y-auto flex-1 map-panel-scroll"
            style={{ scrollbarWidth: 'thin', scrollbarColor: '#334e68 transparent' }}
          >
            {panelEvents.length === 0 ? (
              <div className="p-8 text-center text-sm text-rift-400">
                Aucun événement pour ce filtre.
              </div>
            ) : (
              panelEvents.map((ev) => {
                const badge = getTierShortBadge(ev);
                const countryName = getCountryNameFr(ev.iso2);
                const evSet = getSetForEvent(ev.start_date, sortedSets);
                const pinKey = eventPinKeyMap.get(ev.id) || null;
                const isSelectedEv = modalEvents.some((m) => m.id === ev.id);
                const isPinHovered = pinKey !== null && hoveredPinKey === pinKey;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => handleEventCardClick(ev, ev.iso2)}
                    onMouseEnter={() => {
                      setHoveredCountry(ev.iso2);
                      if (pinKey) setHoveredPinKey(pinKey);
                    }}
                    onMouseLeave={() => {
                      setHoveredCountry(null);
                      setHoveredPinKey(null);
                    }}
                    className={`w-full text-left flex gap-3.5 p-4 transition-colors group focus:outline-none ${
                      isSelectedEv || isPinHovered ? 'bg-rift-800/65' : 'hover:bg-rift-800/45'
                    }`}
                  >
                    {/* Thumbnail */}
                    <div className="w-16 h-12 rounded-lg overflow-hidden bg-rift-800 border border-rift-700/40 shrink-0">
                      {ev.image_url ? (
                        <img
                          src={ev.image_url}
                          alt={ev.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-rift-500 text-xs font-display">
                          {ev.iso2}
                        </div>
                      )}
                    </div>

                    {/* Details */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border shrink-0 ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            <span className="text-[11px] text-rift-400 tabular-nums truncate">
                              {formatDateRange(ev.start_date, ev.end_date)}
                            </span>
                          </div>

                          <h3 className="text-sm font-medium text-rift-50 group-hover:text-accent-spirit transition-colors truncate">
                            {ev.title}
                          </h3>
                        </div>

                        {(evSet || ev.is_draft) && (
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            {evSet && (
                              <span
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-rift-800/80 text-rift-300 border border-rift-700/60"
                                title={`${evSet.code} — ${evSet.name}`}
                              >
                                {evSet.name}
                              </span>
                            )}
                            {ev.is_draft && (
                              <span
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-950/60 text-teal-300/90 border border-teal-700/45"
                                title="Format Scellé"
                              >
                                Scellé
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-rift-400 truncate">
                        {selectedCountry ? (
                          <span aria-hidden="true" className="shrink-0 leading-none">
                            📍
                          </span>
                        ) : (
                          <img
                            src={getFlagUrl(ev.iso2)}
                            alt={ev.iso2}
                            className="w-3.5 h-2.5 rounded-[2px] object-cover shrink-0"
                            loading="lazy"
                          />
                        )}
                        <span className="truncate">
                          {ev.location || countryName}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
          </aside>
        </div>
      </div>

      {/* Quiet section for worldwide / online releases */}
      {globalEvents.length > 0 && (
        <section className="pt-6 border-t border-rift-700/35">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h2 className="text-sm font-display font-semibold text-rift-200">
              Sorties mondiales & événements en ligne
            </h2>
            <span className="text-xs text-rift-400 tabular-nums">
              {`${globalEvents.length} ${globalEvents.length > 1 ? 'dates' : 'date'}`}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {globalEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => handleEventCardClick(ev)}
                className="text-left flex items-center gap-3.5 p-3.5 rounded-xl bg-rift-900/50 border border-rift-700/40 hover:border-rift-600/60 hover:bg-rift-800/40 transition-colors group"
              >
                <div className="w-14 h-11 rounded-lg overflow-hidden bg-rift-800 border border-rift-700/40 shrink-0">
                  {ev.image_url ? (
                    <img
                      src={ev.image_url}
                      alt={ev.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-rift-500 text-[10px]">
                      MONDE
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-rift-400 tabular-nums">
                    {formatDateRange(ev.start_date, ev.end_date)}
                  </p>
                  <h3 className="text-sm font-medium text-rift-100 group-hover:text-accent-spirit transition-colors truncate">
                    {ev.title}
                  </h3>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Editorial Event Detail Modal (single card or side-by-side cards for multi-event cities) */}
      {modalEvents.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-rift-950/75 backdrop-blur-[2px] overflow-y-auto"
          onClick={() => setModalEvents([])}
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-detail-title"
        >
          <div
            className={`relative w-full my-auto ${
              modalEvents.length > 1 ? 'max-w-4xl' : 'max-w-lg'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header bar when showing multiple side-by-side events */}
            {modalEvents.length > 1 && (
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2 text-xs text-rift-200">
                  <span className="font-display font-semibold text-sm text-rift-50">
                    {`${modalEvents.length} événements dans cette ville`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setModalEvents([])}
                  aria-label="Fermer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rift-900/90 border border-rift-700/60 text-xs text-rift-200 hover:text-rift-50 hover:bg-rift-800 transition-colors"
                >
                  <span>Fermer</span>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )}

            <div
              className={`grid gap-4 max-h-[86vh] overflow-y-auto map-panel-scroll ${
                modalEvents.length > 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {modalEvents.map((ev, idx) => {
                const evIso2 = normalizeCountryCode(ev.country);
                const evCountryName = evIso2 ? getCountryNameFr(evIso2) : null;
                const evSet = getSetForEvent(ev.start_date, sortedSets);
                const badge = getTierShortBadge(ev);

                return (
                  <article
                    key={ev.id}
                    className="relative flex flex-col rounded-2xl bg-[#0c142b] border border-rift-700/60 shadow-2xl overflow-hidden"
                  >
                    {/* Cover image */}
                    <div className="relative h-44 sm:h-48 bg-rift-900 overflow-hidden shrink-0">
                      {ev.image_url ? (
                        <img
                          src={ev.image_url}
                          alt={ev.title}
                          className="w-full h-full object-cover"
                          style={{
                            objectPosition: ev.image_position || 'center',
                          }}
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-rift-800 to-rift-950" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0c142b] via-[#0c142b]/35 to-transparent" />

                      {/* Close button on single card */}
                      {modalEvents.length === 1 && (
                        <button
                          type="button"
                          onClick={() => setModalEvents([])}
                          aria-label="Fermer"
                          className="absolute top-3 right-3 w-8 h-8 rounded-lg bg-rift-950/80 border border-rift-700/60 text-rift-200 hover:text-rift-50 hover:bg-rift-900 flex items-center justify-center transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      )}

                      {/* Badges anchored bottom-left of cover */}
                      <div className="absolute bottom-3 left-5 right-5 flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {evIso2 && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-rift-950/80 text-rift-200 border border-rift-700/60">
                            <img
                              src={getFlagUrl(evIso2)}
                              alt={evIso2}
                              className="w-3.5 h-2.5 rounded-[2px] object-cover"
                            />
                            <span>{evCountryName || evIso2}</span>
                          </span>
                        )}
                        {evSet && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-rift-950/80 text-rift-200 border border-rift-700/60">
                            {evSet.code !== evSet.name ? `${evSet.code} · ${evSet.name}` : evSet.name}
                          </span>
                        )}
                        {ev.is_draft && (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-teal-950/85 text-teal-300/95 border border-teal-700/50"
                            title="Format Scellé"
                          >
                            Scellé
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Body */}
                    <div className="px-5 pt-4 pb-5 flex flex-col flex-1 gap-4">
                      <h2
                        id={idx === 0 ? 'event-detail-title' : undefined}
                        className="text-lg sm:text-xl font-display font-bold text-rift-50 tracking-tight"
                      >
                        {ev.title}
                      </h2>

                      {/* Date & Venue metadata */}
                      <div className="space-y-2 text-sm text-rift-200 border-y border-rift-700/35 py-3.5">
                        <div className="flex items-start gap-2.5">
                          <svg
                            className="w-4 h-4 text-rift-400 shrink-0 mt-0.5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={1.8}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                            />
                          </svg>
                          <span className="tabular-nums">
                            {formatLongDateRange(ev.start_date, ev.end_date, ev.all_day)}
                          </span>
                        </div>

                        {(ev.location || evCountryName) && (
                          <div className="flex items-start gap-2.5">
                            <svg
                              className="w-4 h-4 text-rift-400 shrink-0 mt-0.5"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth={1.8}
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                              />
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                              />
                            </svg>
                            <span>
                              {ev.location
                                ? evCountryName &&
                                  !ev.location.toLowerCase().includes(evCountryName.toLowerCase())
                                  ? `${ev.location}, ${evCountryName}`
                                  : ev.location
                                : evCountryName}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Description */}
                      {ev.description && (
                        <p className="text-sm text-rift-300 leading-relaxed whitespace-pre-line">
                          {ev.description.trim()}
                        </p>
                      )}

                      {/* Actions pinned to bottom */}
                      <div className="flex items-center justify-end gap-2.5 pt-2 mt-auto">
                        {ev.url && (
                          <a
                            href={ev.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rift-700/70 bg-rift-900 text-xs font-medium text-rift-100 hover:border-rift-500 transition-colors"
                          >
                            <span>Lien officiel</span>
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                              />
                            </svg>
                          </a>
                        )}
                        <a
                          href={`/calendar?event=${ev.id}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent-spirit text-rift-950 text-xs font-semibold hover:bg-accent-spirit/90 transition-colors"
                        >
                          <span>Ouvrir dans le calendrier</span>
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                          </svg>
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

class MapErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; retryCount: number }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, retryCount: 0 };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[WorldEventsMap] Render error caught:', error);
    // Auto-recover once if a browser translator mutated DOM nodes mid-render
    if (this.state.retryCount < 2) {
      this.setState((prev) => ({ hasError: false, retryCount: prev.retryCount + 1 }));
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl bg-[#070d1f] border border-rift-700/45 p-8 text-center space-y-3">
          <p className="text-sm text-rift-200">
            La carte a rencontré une erreur d&apos;affichage (souvent liée à la traduction automatique du navigateur).
          </p>
          <button
            type="button"
            onClick={() => this.setState((prev) => ({ hasError: false, retryCount: prev.retryCount + 1 }))}
            className="inline-flex items-center px-4 py-2 rounded-lg bg-accent-spirit text-rift-950 text-xs font-semibold hover:bg-accent-spirit/90 transition-colors"
          >
            Recharger la carte
          </button>
        </div>
      );
    }
    return <React.Fragment key={this.state.retryCount}>{this.props.children}</React.Fragment>;
  }
}

const WorldEventsMapWithBoundary: React.FC<Props> = (props) => (
  <MapErrorBoundary>
    <WorldEventsMap {...props} />
  </MapErrorBoundary>
);

export default WorldEventsMapWithBoundary;
