import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import PDFViewer from './PDFViewer';

interface ErrataEntry {
    id: string;
    cardName: string;
    group?: string;
    newText: string;
    oldText: string;
    image?: string;
}

interface Article {
    id?: string;
    title: string;
    content: string; // PDF URL
    entries?: ErrataEntry[];
    date?: string;
    activeClass?: string;
    textClass?: string;
    visualLink?: string;
    visualTitle?: string;
    visualImage?: string;
    visualSummary?: string;
    visualDate?: string;
    visualTags?: string[];
}

interface FlatErrataEntry extends ErrataEntry {
    setTitle: string;
    setShort: string;
    setTextClass: string;
    setBadgeClass: string;
}

type DiffToken = { text: string; type: 'same' | 'added' | 'removed' };

/**
 * Computes a word-level diff between oldText and newText using LCS.
 */
function computeWordDiff(oldText: string, newText: string): { oldTokens: DiffToken[]; newTokens: DiffToken[] } {
    if (!oldText || !newText) {
        return {
            oldTokens: oldText ? [{ text: oldText, type: 'removed' }] : [],
            newTokens: newText ? [{ text: newText, type: 'added' }] : [],
        };
    }

    const tokenize = (s: string) => s.split(/(\s+)/).filter((t) => t.length > 0);
    const a = tokenize(oldText);
    const b = tokenize(newText);

    // Fallback if very long to keep render instant
    if (a.length * b.length > 18000) {
        return {
            oldTokens: [{ text: oldText, type: 'same' }],
            newTokens: [{ text: newText, type: 'same' }],
        };
    }

    const m = a.length;
    const n = b.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

    for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
            dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }

    const oldTokens: DiffToken[] = [];
    const newTokens: DiffToken[] = [];
    let i = 0;
    let j = 0;

    while (i < m && j < n) {
        if (a[i] === b[j]) {
            oldTokens.push({ text: a[i], type: 'same' });
            newTokens.push({ text: b[j], type: 'same' });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            oldTokens.push({ text: a[i], type: /^\s+$/.test(a[i]) ? 'same' : 'removed' });
            i++;
        } else {
            newTokens.push({ text: b[j], type: /^\s+$/.test(b[j]) ? 'same' : 'added' });
            j++;
        }
    }
    while (i < m) {
        oldTokens.push({ text: a[i], type: /^\s+$/.test(a[i]) ? 'same' : 'removed' });
        i++;
    }
    while (j < n) {
        newTokens.push({ text: b[j], type: /^\s+$/.test(b[j]) ? 'same' : 'added' });
        j++;
    }

    return { oldTokens, newTokens };
}

function highlightQuery(text: string, terms: string[]) {
    if (terms.length === 0) return text;
    const pattern = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const parts = text.split(new RegExp(`(${pattern})`, 'gi'));
    if (parts.length <= 1) return text;
    return parts.map((part, idx) =>
        idx % 2 === 1 ? (
            <mark key={idx} className="bg-accent-spirit/35 text-rift-50 rounded px-0.5 font-medium">
                {part}
            </mark>
        ) : (
            part
        )
    );
}

function renderDiffTokens(tokens: DiffToken[], mode: 'added' | 'removed', searchTerms: string[]) {
    return tokens.map((tok, idx) => {
        if (tok.type === 'added' && mode === 'added') {
            return (
                <span key={idx} className="bg-emerald-500/25 text-emerald-200 rounded px-1 py-0.5 font-medium">
                    {highlightQuery(tok.text, searchTerms)}
                </span>
            );
        }
        if (tok.type === 'removed' && mode === 'removed') {
            return (
                <span key={idx} className="bg-rose-500/25 text-rose-200 rounded px-1 py-0.5 font-medium">
                    {highlightQuery(tok.text, searchTerms)}
                </span>
            );
        }
        return <span key={idx}>{highlightQuery(tok.text, searchTerms)}</span>;
    });
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const SET_ORDER = ['Origins', 'Spiritforged', 'Unleashed', 'Vendetta', 'Radiance'];

const SET_BADGE_MAP: Record<string, string> = {
    Radiance: 'bg-[#7c8ce4]/15 text-[#9aa8f5] border-[#7c8ce4]/30',
    Vendetta: 'bg-[#a01c40]/15 text-[#f07596] border-[#a01c40]/30',
    Unleashed: 'bg-[#722d6c]/20 text-[#d882d0] border-[#722d6c]/35',
    Spiritforged: 'bg-[#A5A9B4]/15 text-[#c5c9d3] border-[#A5A9B4]/30',
    Origins: 'bg-[#C5A059]/15 text-[#dfc080] border-[#C5A059]/30',
};

export default function ErrataViewer({ articles }: { articles: Article[] }) {
    const [popupArticle, setPopupArticle] = useState<Article | null>(null);
    const [selectedSet, setSelectedSet] = useState<string>('all');
    const [selectedLetter, setSelectedLetter] = useState<string>('all');
    const [search, setSearch] = useState('');
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [showBackToTop, setShowBackToTop] = useState(false);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
        const onScroll = () => setShowBackToTop(window.scrollY > 300);
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // Flatten and sort all errata entries alphabetically (A -> Z)
    const allEntries = useMemo<FlatErrataEntry[]>(() => {
        const list: FlatErrataEntry[] = [];
        for (const art of articles) {
            const setShort = art.title.replace(/^Errata\s+/i, '').trim();
            for (const entry of art.entries || []) {
                list.push({
                    ...entry,
                    setTitle: art.title,
                    setShort,
                    setTextClass: art.textClass || 'text-accent-spirit',
                    setBadgeClass: SET_BADGE_MAP[setShort] || 'bg-rift-800 text-rift-200 border-rift-700',
                });
            }
        }
        return list.sort((a, b) => a.cardName.localeCompare(b.cardName, 'en', { sensitivity: 'base' }));
    }, [articles]);

    // Scroll to #id if present in URL on initial load
    useEffect(() => {
        const hash = window.location.hash.replace(/^#/, '');
        if (!hash) return;
        const target = document.getElementById(hash);
        if (target) {
            requestAnimationFrame(() => {
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        }
    }, []);

    if (!articles || articles.length === 0) {
        return (
            <div className="text-center py-12">
                <p className="text-rift-400 italic">Aucun document Errata ou FAQ disponible pour le moment.</p>
            </div>
        );
    }

    const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);

    const baseFilteredEntries = useMemo(() => {
        return allEntries.filter((e) => {
            if (selectedSet !== 'all' && e.setShort.toLowerCase() !== selectedSet) return false;
            if (terms.length === 0) return true;
            const haystack = `${e.cardName} ${e.newText} ${e.oldText} ${e.group || ''} ${e.setShort}`.toLowerCase();
            return terms.every((t) => haystack.includes(t));
        });
    }, [allEntries, selectedSet, terms]);

    const availableLetters = useMemo(() => {
        const set = new Set<string>();
        for (const e of baseFilteredEntries) {
            const first = e.cardName.charAt(0).toUpperCase();
            if (/[A-Z]/.test(first)) set.add(first);
        }
        return set;
    }, [baseFilteredEntries]);

    const filteredEntries = useMemo(() => {
        if (selectedLetter === 'all') return baseFilteredEntries;
        return baseFilteredEntries.filter((e) => e.cardName.charAt(0).toUpperCase() === selectedLetter);
    }, [baseFilteredEntries, selectedLetter]);

    // Group left sidebar list by set: Origins -> Spiritforged -> Unleashed -> Vendetta -> Radiance
    const sidebarGroups = useMemo(() => {
        const bySet = new Map<string, FlatErrataEntry[]>();
        for (const s of SET_ORDER) bySet.set(s, []);
        for (const e of filteredEntries) {
            const bucket = bySet.get(e.setShort);
            if (bucket) bucket.push(e);
            else bySet.set(e.setShort, [e]);
        }
        return Array.from(bySet.entries()).filter(([, items]) => items.length > 0);
    }, [filteredEntries]);

    const handleCopy = async (id: string) => {
        const url = `${window.location.origin}${window.location.pathname}#${id}`;
        try {
            await navigator.clipboard.writeText(url);
            setCopiedId(id);
            setTimeout(() => setCopiedId(null), 1400);
        } catch {
            // ignore clipboard errors
        }
    };

    const jumpToId = (id: string) => {
        const el = document.getElementById(id);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    return (
        <div className="flex flex-col gap-6">
            {/* 5 Orange Glowing Visual Buttons — one per Set */}
            <div className="flex flex-wrap justify-center gap-2.5 sm:gap-3">
                {articles.map((article, idx) => {
                    const setName = article.title.replace(/^Errata\s+/i, '').trim();
                    if (!article.visualLink) return null;
                    return (
                        <button
                            key={idx}
                            type="button"
                            onClick={() => setPopupArticle(article)}
                            className="group flex items-center gap-2 px-3 py-1.5 rounded-xl bg-accent-spirit/10 border border-accent-spirit/60 text-accent-spirit hover:bg-accent-spirit hover:text-white transition-all duration-300 shadow-[0_0_15px_rgba(255,102,51,0.22)] hover:shadow-[0_0_24px_rgba(255,102,51,0.45)]"
                        >
                            <div className="w-6 h-6 rounded-lg overflow-hidden border border-accent-spirit/40 group-hover:border-white/50 transition-colors bg-rift-800 flex items-center justify-center relative shrink-0">
                                {article.visualImage && (
                                    <img
                                        src={article.visualImage}
                                        alt=""
                                        className="w-full h-full object-cover"
                                        onError={(e) => {
                                            (e.target as HTMLImageElement).style.display = 'none';
                                        }}
                                    />
                                )}
                                <svg className="w-3 h-3 absolute pointer-events-none group-hover:scale-110 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                </svg>
                            </div>
                            <span className="text-xs font-display font-bold uppercase tracking-wider">
                                Visuels {setName}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Filter by Set + PDF downloads */}
            <div className="bg-rift-800/40 border border-rift-700/50 rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setSelectedSet('all')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold transition-all border ${
                            selectedSet === 'all'
                                ? 'bg-accent-spirit text-rift-950 border-accent-spirit shadow-sm'
                                : 'bg-rift-900/70 text-rift-300 border-rift-700/60 hover:text-rift-100'
                        }`}
                    >
                        Tous ({allEntries.length})
                    </button>
                    {articles.map((art) => {
                        const setShort = art.title.replace(/^Errata\s+/i, '').trim();
                        const key = setShort.toLowerCase();
                        const count = art.entries?.length || 0;
                        const isActive = selectedSet === key;
                        return (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setSelectedSet(key)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold transition-all border ${
                                    isActive
                                        ? art.activeClass || 'bg-accent-spirit text-rift-950 border-accent-spirit'
                                        : 'bg-rift-900/70 text-rift-300 border-rift-700/60 hover:text-rift-100'
                                }`}
                            >
                                {setShort} ({count})
                            </button>
                        );
                    })}
                </div>

                {/* Search + A-Z Jump Strip */}
                <div className="space-y-3">
                    <div className="relative">
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Rechercher une carte ou un texte (ex: Arise, Falling Star, Hidden...)"
                            className="w-full pl-10 pr-24 py-2.5 rounded-xl bg-rift-900/90 border border-rift-700/60 text-rift-100 placeholder-rift-500 focus:border-accent-spirit focus:ring-1 focus:ring-accent-spirit outline-none text-sm"
                        />
                        <svg className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-rift-500 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-accent-spirit font-medium">
                            {filteredEntries.length} carte{filteredEntries.length > 1 ? 's' : ''}
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[11px] font-display uppercase tracking-wider text-rift-500 mr-1.5">Filtre :</span>
                        <button
                            type="button"
                            onClick={() => setSelectedLetter('all')}
                            className={`px-2.5 h-7 rounded-lg text-xs font-bold transition-colors ${
                                selectedLetter === 'all'
                                    ? 'bg-accent-spirit text-rift-950 border border-accent-spirit'
                                    : 'bg-rift-900/80 border border-rift-700/60 text-rift-300 hover:border-accent-spirit hover:text-accent-spirit'
                            }`}
                        >
                            Tous
                        </button>
                        {ALPHABET.map((letter) => {
                            const hasMatch = availableLetters.has(letter);
                            const isActive = selectedLetter === letter;
                            return (
                                <button
                                    key={letter}
                                    type="button"
                                    disabled={!hasMatch}
                                    onClick={() => setSelectedLetter(isActive ? 'all' : letter)}
                                    className={`w-7 h-7 rounded-lg text-xs font-bold transition-colors ${
                                        isActive
                                            ? 'bg-accent-spirit text-rift-950 border border-accent-spirit'
                                            : hasMatch
                                                ? 'bg-rift-900/80 border border-rift-700/60 text-rift-200 hover:border-accent-spirit hover:text-accent-spirit cursor-pointer'
                                                : 'bg-rift-900/30 border border-rift-800/40 text-rift-600 cursor-default'
                                    }`}
                                >
                                    {letter}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Distinct 2-Column Layout: Left Sticky Card Index + Right Errata Cards */}
            {filteredEntries.length === 0 ? (
                <div className="text-center py-16 bg-rift-800/30 rounded-2xl border border-rift-700/40 text-rift-400 text-sm">
                    Aucune carte trouvée pour « {search} ».
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-6 items-start">
                    {/* Left Sticky Card Index grouped by Set */}
                    <aside className="hidden lg:block lg:sticky lg:top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pr-2 bg-rift-800/35 border border-rift-700/50 rounded-2xl p-3">
                        <p className="text-[11px] font-display font-bold uppercase tracking-widest text-rift-400 px-2 pb-2 mb-2 border-b border-rift-700/50">
                            Cartes ({filteredEntries.length})
                        </p>
                        <div className="space-y-3">
                            {sidebarGroups.map(([setName, items]) => (
                                <div key={setName} className="space-y-0.5">
                                    <div className="px-2.5 py-1 flex items-center justify-between">
                                        <span className="text-[10px] font-display font-bold uppercase tracking-wider text-accent-spirit">
                                            {setName}
                                        </span>
                                        <span className="text-[10px] text-rift-500">{items.length}</span>
                                    </div>
                                    {items.map((entry) => (
                                        <button
                                            key={entry.id}
                                            type="button"
                                            onClick={() => jumpToId(entry.id)}
                                            className="w-full text-left px-2.5 py-1 rounded-lg text-xs text-rift-300 hover:text-accent-spirit hover:bg-rift-900/70 transition-colors truncate block"
                                        >
                                            {entry.cardName}
                                        </button>
                                    ))}
                                </div>
                            ))}
                        </div>
                    </aside>

                    {/* Right Cards List (Text on Left, Card Artwork on Right) */}
                    <div className="space-y-4 min-w-0">
                        {filteredEntries.map((entry) => {
                            const { oldTokens, newTokens } = computeWordDiff(entry.oldText, entry.newText);

                            return (
                                <article
                                    key={entry.id}
                                    id={entry.id}
                                    className="scroll-mt-24 rounded-2xl bg-rift-800/40 border border-rift-700/50 p-4 sm:p-6 hover:border-rift-600/80 transition-colors text-left"
                                >
                                    {/* Card Header */}
                                    <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b border-rift-700/40">
                                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                                            <h3 className="text-lg sm:text-xl font-display font-bold text-rift-50 break-words">
                                                {highlightQuery(entry.cardName, terms)}
                                            </h3>
                                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${entry.setBadgeClass}`}>
                                                {entry.setShort}
                                            </span>
                                            {entry.group && entry.group.toLowerCase() !== entry.setShort.toLowerCase() && (
                                                <span className="px-2 py-0.5 rounded-md bg-rift-900/80 border border-rift-700/60 text-[11px] text-rift-400">
                                                    Carte {entry.group}
                                                </span>
                                            )}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => handleCopy(entry.id)}
                                            title="Copier le lien vers cet errata"
                                            className="shrink-0 px-2.5 py-1 rounded-lg text-xs font-medium text-rift-400 hover:text-accent-spirit hover:bg-rift-900/80 transition-colors flex items-center gap-1.5"
                                        >
                                            {copiedId === entry.id ? (
                                                <span className="text-emerald-400">Copié !</span>
                                            ) : (
                                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                </svg>
                                            )}
                                        </button>
                                    </div>

                                    {/* Card Body: Diff Text Left + Artwork Right */}
                                    <div className={entry.image ? 'grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px] gap-4 items-start' : ''}>
                                        <div className="space-y-3 min-w-0">
                                            {/* Current Text */}
                                            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5">
                                                <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-emerald-400 mb-1.5">
                                                    Texte actuel
                                                </span>
                                                <p className="text-xs sm:text-sm text-rift-100 whitespace-pre-line leading-relaxed break-words">
                                                    {renderDiffTokens(newTokens, 'added', terms)}
                                                </p>
                                            </div>

                                            {/* Printed Wording (always shown) */}
                                            {entry.oldText && (
                                                <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-3.5">
                                                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-rose-400 mb-1.5">
                                                        Texte original
                                                    </span>
                                                    <p className="text-xs sm:text-sm text-rift-300 whitespace-pre-line leading-relaxed break-words">
                                                        {renderDiffTokens(oldTokens, 'removed', terms)}
                                                    </p>
                                                </div>
                                            )}
                                        </div>

                                        {entry.image && (
                                            <div className="w-32 sm:w-full mx-auto sm:mx-0 shrink-0 rounded-xl overflow-hidden border border-rift-700/60 bg-rift-900/80 shadow-md">
                                                <img
                                                    src={entry.image}
                                                    alt={entry.cardName}
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="w-full h-auto object-cover block"
                                                />
                                            </div>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Visual Popup Modal */}
            {popupArticle?.visualLink && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-fade-in">
                    <div
                        className="absolute inset-0 bg-rift-950/90 backdrop-blur-sm"
                        onClick={() => setPopupArticle(null)}
                    ></div>

                    <div className="relative w-full max-w-sm transform transition-all animate-slide-up-delay-2">
                        <button
                            onClick={() => setPopupArticle(null)}
                            className="absolute -top-12 right-0 p-2 text-rift-400 hover:text-white transition-colors"
                        >
                            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>

                        <a
                            href={popupArticle.visualLink}
                            className="group block relative overflow-hidden rounded-2xl border border-rift-700/50 bg-rift-800 hover:border-accent-spirit/40 transition-all duration-300 shadow-2xl hover:shadow-card-hover hover:-translate-y-1 flex flex-col text-left"
                        >
                            <div className="relative h-56 overflow-hidden flex-shrink-0 bg-rift-900">
                                {popupArticle.visualImage ? (
                                    <img
                                        src={popupArticle.visualImage}
                                        alt={popupArticle.visualTitle}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                    />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center text-4xl bg-gradient-to-br from-rift-800 to-rift-900">
                                        ✨
                                    </div>
                                )}
                                <div className="absolute inset-0 bg-gradient-to-t from-rift-900/90 via-transparent to-transparent"></div>
                            </div>

                            <div className="p-6 flex-1 flex flex-col justify-between">
                                <div>
                                    {popupArticle.visualTags && popupArticle.visualTags.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 mb-3">
                                            {popupArticle.visualTags.map((tag, tIdx) => (
                                                <span
                                                    key={tIdx}
                                                    className="px-2.5 py-0.5 text-[10px] font-semibold rounded-full bg-accent-spirit/15 text-accent-spirit border border-accent-spirit/30"
                                                >
                                                    {tag}
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    <h3 className="text-lg font-display font-bold text-rift-100 group-hover:text-accent-spirit transition-colors duration-200 mb-2 leading-snug">
                                        {popupArticle.visualTitle}
                                    </h3>

                                    <p className="text-rift-400 text-sm line-clamp-3 leading-relaxed">
                                        {popupArticle.visualSummary}
                                    </p>
                                </div>

                                <div className="mt-5 pt-4 border-t border-rift-700/50 flex items-center justify-between text-xs text-rift-500">
                                    <span>{popupArticle.visualDate}</span>
                                    <span className="text-accent-spirit font-bold flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                                        Lire l'article
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                                        </svg>
                                    </span>
                                </div>
                            </div>
                        </a>
                    </div>
                </div>
            )}

            {/* Back to top button portaled to body */}
            {mounted &&
                createPortal(
                    <button
                        type="button"
                        aria-label="Back to top"
                        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                        className={`fixed bottom-6 right-6 z-[90] w-11 h-11 rounded-full bg-rift-800/95 hover:bg-accent-spirit text-accent-spirit hover:text-rift-950 border border-accent-spirit/40 shadow-lg flex items-center justify-center transition-all duration-200 ${
                            showBackToTop ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
                        }`}
                    >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 10l7-7m0 0l7 7m-7-7v18" />
                        </svg>
                    </button>,
                    document.body
                )}
        </div>
    );
}
