// Final UI Sync - Vibrant Green Alerts & Twitch Logic
import React, { useState, useMemo } from 'react';
import type { GameSet } from '../lib/gameSets';

interface CalendarEvent {
    id: string;
    title: string;
    description: string;
    start_date: string;
    end_date?: string;
    type: string;
    url?: string;
    location?: string;
    image_url?: string;
    image_position?: string;
    image_size?: string;
    country?: string;
    all_day?: boolean;
    is_draft?: boolean | null;
}

interface Props {
    initialEvents: CalendarEvent[];
    currentUser?: { id: string; email?: string };
    gameSets?: GameSet[];
}

const CalendarView: React.FC<Props> = ({ initialEvents, currentUser, gameSets = [] }) => {
    const sortedSets = useMemo(
        () => [...gameSets].sort((a, b) => a.release_date.localeCompare(b.release_date)),
        [gameSets]
    );

    const getSetForEvent = (startDateIso: string): GameSet | null => {
        if (!startDateIso || sortedSets.length === 0) return null;
        const eventYMD = toParisYMD(startDateIso);
        if (!eventYMD) return null;
        let matched: GameSet | null = null;
        for (const s of sortedSets) {
            if (s.release_date <= eventYMD) {
                matched = s;
            } else {
                break;
            }
        }
        return matched;
    };
    const getParisDate = () => {
        const d = new Date();
        const parisString = d.toLocaleString('en-US', { timeZone: 'Europe/Paris' });
        return new Date(parisString);
    };

    const toParisYMD = (dateStringOrDate: string | Date) => {
        try {
            return new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Europe/Paris',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).format(new Date(dateStringOrDate));
        } catch {
            return '';
        }
    };

    const [currentDate, setCurrentDate] = useState(getParisDate);
    const [viewMode, setViewMode] = useState<'split' | 'grid'>('split');
    const [selectedDayYMD, setSelectedDayYMD] = useState<string | null>(null);
    const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
    const miniCalRef = React.useRef<HTMLDivElement | null>(null);
    const [followedEventIds, setFollowedEventIds] = useState<Set<string>>(new Set());
    const [isFollowLoading, setIsFollowLoading] = useState(false);
    const [followError, setFollowError] = useState<string | null>(null);
    const [copiedEventId, setCopiedEventId] = useState<string | null>(null);

    const todayParis = getParisDate();
    const todayDateStr = todayParis.toDateString();
    const todayYMD = toParisYMD(todayParis);

    // Read ?event= from URL and saved view cookie on first mount
    React.useEffect(() => {
        const cookieMatch = document.cookie.match(/(?:^|;\s*)calendar_view_mode=(split|grid)/);
        if (cookieMatch && window.innerWidth >= 640) {
            setViewMode(cookieMatch[1] as 'split' | 'grid');
        }
        const eventId = new URLSearchParams(window.location.search).get('event');
        if (eventId) {
            const found = initialEvents.find((e) => String(e.id) === eventId);
            if (found) {
                setSelectedEvent(found);
                const d = new Date(found.start_date);
                if (!isNaN(d.getTime())) {
                    setCurrentDate(new Date(d.getFullYear(), d.getMonth(), 1));
                }
            }
        }
    }, [initialEvents]);

    const handleSelectViewMode = (mode: 'split' | 'grid') => {
        setViewMode(mode);
        document.cookie = `calendar_view_mode=${mode}; path=/; max-age=31536000; SameSite=Lax`;
    };

    // Sync ?event= in URL and lock body scroll when modal is open
    React.useEffect(() => {
        const url = new URL(window.location.href);
        if (selectedEvent) {
            url.searchParams.set('event', String(selectedEvent.id));
            document.body.style.overflow = 'hidden';
        } else {
            url.searchParams.delete('event');
            document.body.style.overflow = '';
            setFollowError(null);
        }
        window.history.replaceState({}, '', url.toString());
        return () => {
            document.body.style.overflow = '';
        };
    }, [selectedEvent]);


    const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
    const firstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

    const monthNames = [
        "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
        "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"
    ];

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const prevMonth = () => {
        setSelectedDayYMD(null);
        setCurrentDate(new Date(year, month - 1, 1));
    };
    const nextMonth = () => {
        setSelectedDayYMD(null);
        setCurrentDate(new Date(year, month + 1, 1));
    };
    const goToday = () => {
        setSelectedDayYMD(null);
        setCurrentDate(getParisDate());
    };

    const monthEvents = useMemo(() => {
        const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
        return initialEvents.filter((e) => {
            const s = toParisYMD(e.start_date);
            const end = e.end_date ? toParisYMD(e.end_date) : s;
            return (s <= `${monthPrefix}-31` && end >= `${monthPrefix}-01`);
        });
    }, [initialEvents, year, month]);

    const displayedEvents = useMemo(() => {
        if (!selectedDayYMD) return monthEvents;
        return monthEvents.filter((e) => {
            const s = toParisYMD(e.start_date);
            const end = e.end_date ? toParisYMD(e.end_date) : s;
            return selectedDayYMD >= s && selectedDayYMD <= end;
        });
    }, [monthEvents, selectedDayYMD]);

    // Events strictly after the currently viewed month (and >= today)
    const nextUpcomingEvents = useMemo(() => {
        const monthEndPrefix = `${year}-${String(month + 1).padStart(2, '0')}-31`;
        const cutoff = monthEndPrefix > todayYMD ? monthEndPrefix : todayYMD;
        return initialEvents
            .filter((e) => toParisYMD(e.start_date) > cutoff)
            .slice(0, 6);
    }, [initialEvents, year, month, todayYMD]);

    const getCountryCode = (country: string | undefined) => {
        if (!country) return '';
        const c = country.toUpperCase();
        if (c === 'UK') return 'gb';
        if (c === 'USA' || c === 'US') return 'us';
        return country.toLowerCase();
    };

    const calendarDays = useMemo(() => {
        const days = [];
        const totalDays = daysInMonth(year, month);
        const startDay = (firstDayOfMonth(year, month) + 6) % 7; // Adjust to start on Monday

        for (let i = 0; i < startDay; i++) {
            days.push(null);
        }

        for (let i = 1; i <= totalDays; i++) {
            days.push(new Date(year, month, i));
        }

        return days;
    }, [year, month]);

    // Precompute startYMD / endYMD once per initialEvents to avoid Intl.DateTimeFormat on renders
    const eventYmdMap = useMemo(() => {
        const map = new Map<string, { startYMD: string; endYMD: string }>();
        for (const e of initialEvents) {
            const startYMD = toParisYMD(e.start_date);
            const endYMD = e.end_date ? toParisYMD(e.end_date) : startYMD;
            map.set(e.id, { startYMD, endYMD });
        }
        return map;
    }, [initialEvents]);

    const highlightCalendarRange = (startYMD: string | null, endYMD: string | null) => {
        const container = miniCalRef.current;
        if (!container) return;
        const buttons = container.querySelectorAll<HTMLButtonElement>('[data-day-ymd]');
        buttons.forEach((btn) => {
            const ymd = btn.dataset.dayYmd || '';
            const active = !!startYMD && !!endYMD && ymd >= startYMD && ymd <= endYMD;
            btn.classList.toggle('mini-day-hovered', active);
        });
    };

    const getEventsForDay = (date: Date) => {
        const checkYMD = toParisYMD(date);
        return initialEvents.filter(event => {
            const range = eventYmdMap.get(event.id);
            if (!range) return false;
            return checkYMD >= range.startYMD && checkYMD <= range.endYMD;
        });
    };

    const getEventClass = (onImage: boolean = false) => {
        if (onImage) {
            return 'bg-rift-900/80 text-white border-rift-700/50 backdrop-blur-sm';
        }
        return 'bg-rift-800/50 border-rift-700/50 text-rift-200 hover:bg-rift-700/50 hover:text-rift-50';
    };

    const formatCardSchedule = (event: CalendarEvent) => {
        const getParisTime = (d: Date) => {
            const timeStr = d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
            const [h, m] = timeStr.split(':');
            return m === '00' ? `${parseInt(h, 10)}h` : `${parseInt(h, 10)}h${m}`;
        };
        const start = new Date(event.start_date);
        const startYMD = toParisYMD(event.start_date);
        const endYMD = event.end_date ? toParisYMD(event.end_date) : startYMD;
        const startStr = start.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });
        const sTime = getParisTime(start);
        const hasTime = sTime !== '0h' && !event.all_day;

        if (endYMD !== startYMD) {
            const end = new Date(event.end_date!);
            const endStr = end.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });
            return `${startStr} → ${endStr}${hasTime ? ` • ${sTime}` : ''}`;
        }
        return hasTime ? `${startStr} • ${sTime}` : startStr;
    };

    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setSelectedEvent(null);
        };
        if (selectedEvent) window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [selectedEvent]);

    React.useEffect(() => {
        if (currentUser) {
            fetch('/api/calendar/follow')
                .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
                .then(data => {
                    if (data.followedIds) setFollowedEventIds(new Set(data.followedIds));
                })
                .catch(err => console.error('Error fetching follows:', err));
        }
    }, [currentUser]);

    const handleToggleFollow = async (eventId: string) => {
        if (!currentUser) {
            window.location.href = '/login';
            return;
        }

        setIsFollowLoading(true);
        setFollowError(null);
        const isFollowing = followedEventIds.has(eventId);

        try {
            const res = await fetch('/api/calendar/follow', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ eventId, action: isFollowing ? 'unfollow' : 'follow' })
            });

            if (res.ok) {
                setFollowedEventIds(prev => {
                    const next = new Set(prev);
                    if (isFollowing) next.delete(eventId);
                    else next.add(eventId);
                    return next;
                });
            } else {
                setFollowError("Impossible de mettre à jour l'alerte.");
            }
        } catch (err) {
            console.error('Error toggling follow:', err);
            setFollowError("Erreur réseau lors de la mise à jour.");
        } finally {
            setIsFollowLoading(false);
        }
    };

    const handleCopyEventLink = async (eventId: string) => {
        const url = `${window.location.origin}${window.location.pathname}?event=${eventId}`;
        try {
            await navigator.clipboard.writeText(url);
            setCopiedEventId(eventId);
            setTimeout(() => setCopiedEventId(null), 1500);
        } catch {
            // ignore clipboard errors
        }
    };

    return (
        <div className="w-full">
            {/* Animated Container for Calendar Content */}
            <div className="animate-fade-in-up" style={{ animationDelay: '200ms' }}>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                    <div className="flex items-center gap-4">
                        <div className="p-3 rounded-2xl bg-accent-spirit/10 border border-accent-spirit/20 text-accent-spirit shadow-spirit/20">
                            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                        </div>
                        <div>
                            <h2 className="text-2xl font-display font-bold text-rift-50 tracking-tight">
                                {monthNames[month]} <span className="text-rift-500 font-medium">{year}</span>
                            </h2>
                            <p className="text-xs text-rift-400 font-medium uppercase tracking-[0.2em] mt-0.5">Événements Riftbound</p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                        <div className="hidden sm:flex items-center bg-rift-800/50 p-1 rounded-xl border border-rift-700/50">
                            <button
                                type="button"
                                onClick={() => handleSelectViewMode('split')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${viewMode === 'split' ? 'bg-accent-spirit text-rift-950' : 'text-rift-300 hover:text-rift-100'}`}
                            >
                                Liste
                            </button>
                            <button
                                type="button"
                                onClick={() => handleSelectViewMode('grid')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${viewMode === 'grid' ? 'bg-accent-spirit text-rift-950' : 'text-rift-300 hover:text-rift-100'}`}
                            >
                                Grille
                            </button>
                        </div>

                        <div className="flex items-center gap-1 bg-rift-800/50 p-1 rounded-xl border border-rift-700/50 backdrop-blur-sm">
                            <button
                                type="button"
                                onClick={prevMonth}
                                className="p-2 rounded-lg hover:bg-rift-700 text-accent-spirit transition-colors"
                                aria-label="Mois précédent"
                            >
                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                                </svg>
                            </button>
                            <button
                                type="button"
                                onClick={goToday}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rift-200 hover:bg-rift-700 hover:text-accent-spirit transition-colors"
                            >
                                Aujourd'hui
                            </button>
                            <button
                                type="button"
                                onClick={nextMonth}
                                className="p-2 rounded-lg hover:bg-rift-700 text-accent-spirit transition-colors"
                                aria-label="Mois suivant"
                            >
                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                </svg>
                            </button>
                        </div>
                    </div>
                </div>

                {viewMode === 'grid' ? (
                    <>
                        <div className="grid grid-cols-7 mb-3">
                            {['LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM', 'DIM'].map(day => (
                                <div key={day} className="text-center text-[10px] font-bold uppercase tracking-widest text-rift-500">
                                    {day}
                                </div>
                            ))}
                        </div>

                        <div className="grid grid-cols-7 gap-2.5">
                            {calendarDays.map((date, i) => {
                                const isToday = date && date.toDateString() === todayDateStr;
                                const events = date ? getEventsForDay(date) : [];
                                const showBigCard = events.length === 1 && !!events[0].image_url;
                                const bigEvent = showBigCard ? events[0] : null;

                                const getDayBorderClass = () => {
                                    if (!date) return 'bg-transparent border-transparent';
                                    if (isToday) return 'bg-rift-900 border-accent-spirit shadow-[0_0_15px_-3px_rgba(233,135,15,0.3)]';
                                    if (events.length > 0) return 'bg-rift-900/60 border-rift-600/50 hover:border-rift-400';
                                    return 'bg-rift-900/40 border-rift-700/60 hover:border-rift-500';
                                };

                                return (
                                    <div
                                        key={i}
                                        onClick={() => { if (bigEvent) setSelectedEvent(bigEvent); }}
                                        className={`min-h-[88px] md:min-h-[100px] rounded-xl border transition-all relative overflow-hidden flex flex-col group
                                            ${getDayBorderClass()}
                                            ${bigEvent ? 'cursor-pointer p-0' : 'p-1'}
                                        `}
                                        style={bigEvent && bigEvent.image_url ? {
                                            backgroundImage: `linear-gradient(rgba(0,0,0,0.15), rgba(0,0,0,0.75)), url(${bigEvent.image_url})`,
                                            backgroundSize: 'cover',
                                            backgroundPosition: bigEvent.image_position || '50% 50%'
                                        } : {}}
                                    >
                                        {date && (
                                            <>
                                                <div className="absolute top-1.5 left-2 z-20 pointer-events-none">
                                                    <span className={`text-[11px] font-bold drop-shadow-md ${isToday ? 'text-accent-spirit' : (events.length > 0 ? 'text-white' : 'text-rift-400')}`}>
                                                        {date.getDate()}
                                                    </span>
                                                </div>

                                                <div className={`relative z-10 flex flex-col h-full w-full ${bigEvent ? 'p-2.5' : ''}`}>
                                                    {bigEvent && (
                                                        <div className="mt-auto">
                                                            {bigEvent.country && (
                                                                <div className="absolute top-1.5 right-1.5">
                                                                    {bigEvent.country.toUpperCase() === 'WORLD' ? (
                                                                        <div className="w-5 h-5 flex items-center justify-center bg-rift-900 rounded-full border border-rift-700">
                                                                            <img src="/assets/icons/864e0e4584241547.svg" className="w-3.5 h-3.5" alt="World" />
                                                                        </div>
                                                                    ) : (
                                                                        <img src={`https://flagcdn.com/w40/${getCountryCode(bigEvent.country)}.png`} width="18" alt={bigEvent.country} className="rounded-sm border border-white/10" />
                                                                    )}
                                                                </div>
                                                            )}
                                                            <p className="font-bold text-white text-xs line-clamp-2 drop-shadow-md">
                                                                {bigEvent.title}
                                                            </p>
                                                            {followedEventIds.has(bigEvent.id) && (
                                                                <div className="absolute bottom-1.5 right-1.5 w-2 h-2 bg-[#22ff88] rounded-full shadow-[0_0_10px_rgba(34,255,136,0.8)] border border-white/40 z-20" title="Suivi activé" />
                                                            )}
                                                        </div>
                                                    )}

                                                    {!bigEvent && (
                                                        <div className="flex flex-col gap-1 w-full h-full">
                                                            {events.map(event => (
                                                                <button
                                                                    key={event.id}
                                                                    onClick={(e) => { e.stopPropagation(); setSelectedEvent(event); }}
                                                                    className={`w-full text-left p-1.5 rounded-lg border text-[11px] font-bold truncate transition-all flex-1 min-h-0 flex flex-col justify-end items-start relative group/btn overflow-hidden ${getEventClass(!!event.image_url)}`}
                                                                    style={event.image_url ? {
                                                                        backgroundImage: `linear-gradient(rgba(0,0,0,0.1), rgba(0,0,0,0.8)), url(${event.image_url})`,
                                                                        backgroundSize: 'cover',
                                                                        backgroundPosition: event.image_position || '50% 50%',
                                                                        color: 'white',
                                                                        border: 'none'
                                                                    } : {}}
                                                                >
                                                                    {event.country && (
                                                                        <div className="absolute top-1 right-1 z-20">
                                                                            {event.country.toUpperCase() === 'WORLD' ? (
                                                                                <div className="w-4 h-4 flex items-center justify-center bg-rift-900 rounded-full border border-rift-700 shadow-sm">
                                                                                    <img src="/assets/icons/864e0e4584241547.svg" className="w-2.5 h-2.5" alt="World" />
                                                                                </div>
                                                                            ) : (
                                                                                <img src={`https://flagcdn.com/w40/${getCountryCode(event.country)}.png`} width="14" alt={event.country} className="rounded-sm border border-white/10 shadow-sm" />
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                    <span className="relative z-10 truncate w-full drop-shadow-md">{event.title}</span>
                                                                    {followedEventIds.has(event.id) && (
                                                                        <div className="absolute bottom-1 right-1 w-1.5 h-1.5 bg-[#22ff88] rounded-full shadow-[0_0_8px_rgba(34,255,136,0.8)] border border-white/40 z-20" title="Suivi activé" />
                                                                    )}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            </>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </>
                ) : (
                /* Split Layout: Compact Mini-Calendar (left) + Visual Event Cards (right) */
                <div className="grid grid-cols-1 md:grid-cols-[310px_minmax(0,1fr)] lg:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
                    {/* Left: Compact Mini-Calendar */}
                    <div ref={miniCalRef} className="w-full max-w-[380px] mx-auto md:max-w-none md:sticky md:top-24 rounded-2xl bg-rift-800/40 border border-rift-700/50 p-4 sm:p-5 backdrop-blur-sm">
                        <div className="grid grid-cols-7 gap-1 mb-2">
                            {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((day, idx) => (
                                <div key={idx} className="text-center text-[10px] font-bold uppercase tracking-widest text-rift-500 py-1">
                                    {day}
                                </div>
                            ))}
                        </div>

                        <div className="grid grid-cols-7 gap-1.5">
                            {calendarDays.map((date, i) => {
                                if (!date) {
                                    return <div key={i} className="aspect-square" />;
                                }
                                const dayYMD = toParisYMD(date);
                                const isToday = date.toDateString() === todayDateStr;
                                const dayEvents = getEventsForDay(date);
                                const hasEvents = dayEvents.length > 0;
                                const isSelected = selectedDayYMD === dayYMD;
                                const hasFollowed = dayEvents.some((e) => followedEventIds.has(e.id));

                                return (
                                    <button
                                        key={i}
                                        type="button"
                                        data-day-ymd={dayYMD}
                                        disabled={!hasEvents}
                                        onClick={() => setSelectedDayYMD(isSelected ? null : dayYMD)}
                                        className={`relative aspect-square rounded-xl text-xs font-bold flex flex-col items-center justify-center transition-colors duration-150 border group/day ${
                                            isSelected
                                                ? 'bg-accent-spirit text-rift-950 border-accent-spirit shadow-md'
                                                : isToday
                                                    ? 'bg-rift-900 text-accent-spirit border-accent-spirit/80 shadow-[0_0_12px_-3px_rgba(233,135,15,0.4)]'
                                                    : hasEvents
                                                        ? 'bg-accent-spirit/12 text-rift-50 border-accent-spirit/35 hover:bg-accent-spirit/25 cursor-pointer'
                                                        : 'bg-rift-900/35 text-rift-500 border-rift-800/40 cursor-default'
                                        }`}
                                    >
                                        <span>{date.getDate()}</span>
                                        {hasEvents && (
                                            <span className="flex items-center gap-0.5 mt-0.5">
                                                <span
                                                    className={`w-1.5 h-1.5 rounded-full ${
                                                        isSelected
                                                            ? 'bg-rift-950'
                                                            : hasFollowed
                                                                ? 'bg-[#22ff88]'
                                                                : 'bg-accent-spirit'
                                                    }`}
                                                />
                                                {dayEvents.length > 1 && (
                                                    <span className={`text-[9px] leading-none ${isSelected ? 'text-rift-950' : 'text-accent-spirit'}`}>
                                                        {dayEvents.length}
                                                    </span>
                                                )}
                                            </span>
                                        )}
                                        {hasEvents && (
                                            <span className="pointer-events-none hidden sm:block absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1 rounded-lg bg-rift-950/95 border border-rift-700 text-[11px] font-medium text-rift-100 whitespace-nowrap opacity-0 group-hover/day:opacity-100 transition-opacity shadow-xl z-30">
                                                {dayEvents.map((e) => e.title).join(' • ')}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="mt-4 pt-3 border-t border-rift-700/50 flex items-center justify-between text-xs text-rift-400">
                            <span>{monthEvents.length} événement{monthEvents.length > 1 ? 's' : ''} ce mois</span>
                            {selectedDayYMD && (
                                <button
                                    type="button"
                                    onClick={() => setSelectedDayYMD(null)}
                                    className="text-accent-spirit hover:underline font-semibold"
                                >
                                    Tout le mois
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Right: Visual Event Cards for Month / Selected Day */}
                    <div className="space-y-2.5 min-w-0">
                        {displayedEvents.length === 0 ? (
                            <div className="text-center py-14 px-6 rounded-2xl bg-rift-800/30 border border-rift-700/50">
                                <p className="text-rift-300 font-medium mb-2">Aucun événement prévu en {monthNames[month].toLowerCase()} {year}.</p>
                                <p className="text-xs text-rift-500">Utilisez les flèches ci-dessus pour parcourir les autres mois.</p>
                            </div>
                        ) : (
                            displayedEvents.map((event) => {
                                const startDate = new Date(event.start_date);
                                const dayNum = startDate.toLocaleDateString('fr-FR', { day: '2-digit', timeZone: 'Europe/Paris' });
                                const monthShort = startDate.toLocaleDateString('fr-FR', { month: 'short', timeZone: 'Europe/Paris' });
                                const isFollowed = followedEventIds.has(event.id);
                                const range = eventYmdMap.get(event.id);
                                const evSet = getSetForEvent(event.start_date);
                                return (
                                    <button
                                        key={event.id}
                                        type="button"
                                        onClick={() => setSelectedEvent(event)}
                                        onMouseEnter={() => range && highlightCalendarRange(range.startYMD, range.endYMD)}
                                        onMouseLeave={() => highlightCalendarRange(null, null)}
                                        className="w-full text-left flex items-stretch gap-3.5 p-3 rounded-2xl bg-rift-800/40 hover:bg-rift-800/75 border border-rift-700/50 hover:border-accent-spirit/40 transition-colors duration-150 group overflow-hidden"
                                    >
                                        <div className="w-14 h-14 self-center shrink-0 rounded-xl bg-rift-900/90 border border-rift-700/60 flex flex-col items-center justify-center">
                                            <span className="text-lg font-display font-bold text-accent-spirit leading-none">{dayNum}</span>
                                            <span className="text-[10px] uppercase tracking-wider text-rift-400 mt-1">{monthShort}</span>
                                        </div>

                                        <div className="min-w-0 flex-1 flex flex-col justify-center gap-1">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0 flex flex-col gap-1">
                                                    <p className="text-[11px] font-semibold text-accent-spirit">
                                                        {formatCardSchedule(event)}
                                                    </p>
                                                    <div className="flex items-center gap-2">
                                                        <h3 className="font-display font-bold text-base sm:text-lg text-rift-50 group-hover:text-accent-spirit transition-colors leading-snug">
                                                            {event.title}
                                                        </h3>
                                                        {event.country && (
                                                            <span className="shrink-0">
                                                                {event.country.toUpperCase() === 'WORLD' ? (
                                                                    <img src="/assets/icons/864e0e4584241547.svg" className="w-4 h-4" alt="World" />
                                                                ) : (
                                                                    <img src={`https://flagcdn.com/w40/${getCountryCode(event.country)}.png`} width="18" alt={event.country} className="rounded-sm border border-white/10" />
                                                                )}
                                                            </span>
                                                        )}
                                                        {isFollowed && (
                                                            <span className="w-2 h-2 rounded-full bg-[#22ff88] shrink-0" title="Alerte active" />
                                                        )}
                                                    </div>
                                                </div>
                                                {(evSet || event.is_draft) && (
                                                    <div className="flex flex-col items-end gap-1 shrink-0">
                                                        {evSet && (
                                                            <span
                                                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-rift-900/80 text-rift-300 border border-rift-700/60"
                                                                title={`${evSet.code} — ${evSet.name}`}
                                                            >
                                                                {evSet.name}
                                                            </span>
                                                        )}
                                                        {event.is_draft && (
                                                            <span
                                                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-950/60 text-teal-300/90 border border-teal-700/45"
                                                                title="Format Draft / Scellé"
                                                            >
                                                                Draft
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            {event.location && (
                                                <p className="text-xs text-rift-300">📍 {event.location}</p>
                                            )}
                                            {event.description && (
                                                <p className="text-xs text-rift-400 whitespace-pre-line leading-relaxed">{event.description}</p>
                                            )}
                                        </div>

                                        {event.image_url && (
                                            <div className="hidden sm:block w-28 shrink-0 rounded-xl overflow-hidden border border-rift-700/50 bg-rift-900">
                                                <img
                                                    src={event.image_url}
                                                    alt={event.title}
                                                    loading="lazy"
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                    style={{ objectPosition: event.image_position || '50% 50%' }}
                                                />
                                            </div>
                                        )}
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
                )}

                {/* Dynamic Upcoming Events (strictly after viewed month) */}
                {nextUpcomingEvents.length > 0 && (
                    <section className="mt-12">
                        <div className="flex items-center gap-3 mb-5">
                            <div className="w-1 h-5 rounded-full bg-gradient-to-b from-accent-spirit to-[#7c8ce4]"></div>
                            <h2 className="text-lg font-display font-bold text-rift-100">Prochains rendez-vous</h2>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {nextUpcomingEvents.map((ev) => (
                                <button
                                    key={ev.id}
                                    type="button"
                                    onClick={() => setSelectedEvent(ev)}
                                    className="text-left group rounded-2xl bg-rift-800/35 border border-rift-700/50 hover:border-accent-spirit/40 p-4 transition-colors duration-150 flex items-stretch justify-between gap-3 overflow-hidden"
                                >
                                    <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                                        <div>
                                            <p className="text-xs font-semibold text-accent-spirit mb-1">
                                                {new Date(ev.start_date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })}
                                            </p>
                                            <h3 className="font-display font-bold text-rift-100 group-hover:text-accent-spirit transition-colors line-clamp-2">
                                                {ev.title}
                                            </h3>
                                        </div>
                                        {(ev.location || ev.country) && (
                                            <p className="text-xs text-rift-400 truncate">
                                                {ev.location ? `📍 ${ev.location}` : ev.country}
                                            </p>
                                        )}
                                    </div>
                                    {ev.image_url && (
                                        <div className="w-20 sm:w-24 shrink-0 rounded-xl overflow-hidden border border-rift-700/50 bg-rift-900">
                                            <img
                                                src={ev.image_url}
                                                alt={ev.title}
                                                loading="lazy"
                                                decoding="async"
                                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                style={{ objectPosition: ev.image_position || '50% 50%' }}
                                            />
                                        </div>
                                    )}
                                </button>
                            ))}
                        </div>
                    </section>
                )}
            </div>

            {/* Modal - Siblings to the animated content to avoid containment issues */}
            {selectedEvent && (
                <div role="dialog" aria-modal="true" aria-label={selectedEvent.title} className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-rift-950/80 backdrop-blur-md animate-in fade-in duration-300"
                        onClick={() => setSelectedEvent(null)}
                    ></div>

                    <div className="relative w-full max-w-lg bg-rift-900 border border-rift-700 rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300">
                        <button
                            onClick={() => setSelectedEvent(null)}
                            className="absolute top-4 right-4 z-50 p-2 rounded-full text-white/70 hover:text-white bg-black/30 hover:bg-black/50 backdrop-blur-md transition-all border border-white/10"
                        >
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>

                        <div className="p-0">
                            {selectedEvent.image_url && (
                                <div className="h-48 w-full relative">
                                    <div className="absolute inset-0 bg-gradient-to-t from-rift-900 to-transparent z-10" />
                                    <img src={selectedEvent.image_url} alt={selectedEvent.title} className="w-full h-full object-cover" loading="lazy" style={{ objectPosition: selectedEvent.image_position || '50% 50%' }} />
                                    <div className="absolute bottom-0 left-0 w-full h-1 bg-accent-spirit/50 z-20" />
                                </div>
                            )}
                            {!selectedEvent.image_url && <div className="h-4 bg-rift-800" />}

                            <div className="p-8 pt-6">
                                {(() => {
                                    const isFollowed = followedEventIds.has(selectedEvent.id);
                                    return (
                                        <>
                                            <div className="flex items-center gap-3 mb-6">
                                                <h3 className="text-2xl font-display font-bold text-rift-50">{selectedEvent.title}</h3>
                                                {selectedEvent.country && (
                                                    <div className="flex-shrink-0">
                                                        {(() => {
                                                            const isWorld = selectedEvent.country?.toUpperCase() === 'WORLD';
                                                            return isWorld ? (
                                                                <div className="w-7 h-7 flex items-center justify-center bg-rift-800 rounded-full border border-rift-700">
                                                                    <img src="/assets/icons/864e0e4584241547.svg" className="w-4 h-4" alt="World" />
                                                                </div>
                                                            ) : (
                                                                <img src={`https://flagcdn.com/w40/${getCountryCode(selectedEvent.country)}.png`} width="24" alt={selectedEvent.country} className="rounded-sm border border-white/10" />
                                                            );
                                                        })()}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-2 mb-6">
                                                <button
                                                    onClick={() => handleToggleFollow(selectedEvent.id)}
                                                    disabled={isFollowLoading}
                                                    className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all duration-300 hover:scale-105
                                                        ${isFollowed
                                                            ? 'bg-[#4a9e6d] text-white shadow-[0_0_15px_rgba(74,158,109,0.4)] border-transparent'
                                                            : 'bg-accent-spirit/5 text-accent-spirit border border-accent-spirit/30 hover:bg-accent-spirit/15'}
                                                        ${isFollowLoading ? 'opacity-50 cursor-wait' : ''}
                                                    `}
                                                >
                                                    <svg className="w-3.5 h-3.5" fill={isFollowed ? "currentColor" : "none"} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
                                                    </svg>
                                                    {isFollowed ? 'Alerte active' : 'Alerte e-mail'}
                                                </button>
                                                <a
                                                    href={`/api/calendar/ics/${selectedEvent.id}`}
                                                    download
                                                    title="Ajouter au calendrier (.ics)"
                                                    className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-accent-spirit/5 border border-accent-spirit/30 text-accent-spirit hover:bg-accent-spirit/15 transition-all duration-300 hover:scale-105"
                                                >
                                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 11v5m0 0l-2-2m2 2l2-2" />
                                                    </svg>
                                                </a>
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopyEventLink(selectedEvent.id)}
                                                    title="Copier le lien de l'événement"
                                                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full bg-rift-800/80 border border-rift-700/60 text-xs text-rift-300 hover:text-accent-spirit hover:border-accent-spirit/40 transition-colors"
                                                >
                                                    {copiedEventId === selectedEvent.id ? (
                                                        <span className="text-emerald-400 font-semibold">Lien copié !</span>
                                                    ) : (
                                                        <>
                                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                                                            </svg>
                                                            Partager
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                            {followError && (
                                                <p className="text-xs text-rose-400 -mt-3 mb-4">{followError}</p>
                                            )}
                                        </>
                                    );
                                })()}

                                <div className="space-y-6">
                                    <div className="flex flex-col gap-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-xl bg-rift-800 flex items-center justify-center text-accent-spirit">
                                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                </svg>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold text-rift-500 uppercase tracking-widest leading-none mb-1">Date et Heure</p>
                                                <p className="font-semibold">
                                                    {(() => {
                                                        const getParisTime = (d: Date) => {
                                                            const timeStr = d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
                                                            const [h, m] = timeStr.split(':');
                                                            return m === '00' ? `${parseInt(h, 10)}h` : `${parseInt(h, 10)}h${m}`;
                                                        };

                                                        const optionsDate: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' };
                                                        const startDate = new Date(selectedEvent.start_date);
                                                        const startDateStr = startDate.toLocaleDateString('fr-FR', optionsDate);
                                                        const sHours = getParisTime(startDate);
                                                        
                                                        const startHasTime = sHours !== '0h' && !selectedEvent.all_day;
                                                        
                                                        if (selectedEvent.end_date && selectedEvent.end_date !== selectedEvent.start_date) {
                                                            const endDate = new Date(selectedEvent.end_date);
                                                            const endDateStr = endDate.toLocaleDateString('fr-FR', optionsDate);
                                                            const eHours = getParisTime(endDate);
                                                            
                                                            if (startDateStr === endDateStr) {
                                                                if (selectedEvent.all_day) {
                                                                    return sHours !== '0h' ? `${startDateStr} (Dès ${sHours})` : startDateStr;
                                                                }
                                                                return `${startDateStr} de ${sHours} à ${eHours}`;
                                                            } else {
                                                                if (selectedEvent.all_day) {
                                                                    return sHours !== '0h' ? `Du ${startDateStr} au ${endDateStr} (Dès ${sHours})` : `Du ${startDateStr} au ${endDateStr}`;
                                                                }
                                                                return `Du ${startDateStr} à ${sHours} au ${endDateStr} à ${eHours}`;
                                                            }
                                                        }

                                                        if (selectedEvent.all_day) {
                                                            return sHours !== '0h' ? `${startDateStr} (Dès ${sHours})` : startDateStr;
                                                        }
                                                        return startHasTime ? `${startDateStr} à ${sHours}` : startDateStr;
                                                    })()}
                                                </p>
                                            </div>
                                        </div>

                                        {selectedEvent.location && (
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-xl bg-rift-800 flex items-center justify-center text-accent-spirit">
                                                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                                    </svg>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-bold text-rift-500 uppercase tracking-widest leading-none mb-1">Lieu</p>
                                                    <p className="font-semibold text-rift-100">{selectedEvent.location}</p>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                    <div className="h-px bg-rift-800/60" />
                                    <div>
                                        <p className="text-[10px] font-bold text-rift-500 uppercase tracking-widest mb-3">Détails</p>
                                        <p className="text-rift-300 text-sm whitespace-pre-wrap leading-relaxed">{selectedEvent.description || "Aucune description fournie."}</p>
                                    </div>
                                    {selectedEvent.url && (
                                        <a
                                            href={selectedEvent.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={`flex items-center justify-center gap-2 w-full py-4 rounded-2xl font-bold uppercase tracking-widest text-xs transition-all hover:scale-[1.02] ${selectedEvent.url.includes('twitch.tv')
                                                ? 'bg-[#9146FF] text-white shadow-[0_0_20px_rgba(145,70,255,0.4)]'
                                                : 'bg-accent-spirit text-rift-950'
                                                }`}
                                        >
                                            Voir les détails
                                        </a>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            <style>{`
                .mini-day-hovered {
                    background-color: rgba(233, 135, 15, 0.30) !important;
                    border-color: #E9870F !important;
                    color: #ffffff !important;
                    box-shadow: 0 0 0 1px rgba(233, 135, 15, 0.6);
                }
            `}</style>
        </div>
    );
};

export default CalendarView;
