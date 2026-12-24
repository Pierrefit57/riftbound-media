import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

export interface BanWave {
  id: string;
  label: string;
  effectiveDate: string;
  articleUrl: string;
  articleTitle: string;
}

export interface BanEntry {
  id: string;
  name: string;
  category: 'card' | 'battlefield' | 'legend';
  formats: Array<'Standard' | '2v2'>;
  waveId: string;
  effectiveDate: string;
  articleUrl: string;
  image: string;
  reason: string;
}

interface Props {
  updatedAt: string;
  waves: BanWave[];
  entries: BanEntry[];
}

const CATEGORY_LABELS: Record<BanEntry['category'], string> = {
  card: 'Carte',
  battlefield: 'Battlefield',
  legend: 'Légende',
};

function normalizeSearch(str: string): string {
  return str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export default function BanlistViewer({ updatedAt, waves, entries }: Props) {
  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'Standard' | '2v2'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'card' | 'battlefield' | 'legend'>('all');
  const [selectedCard, setSelectedCard] = useState<BanEntry | null>(null);

  useEffect(() => {
    if (!selectedCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCard(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedCard]);

  const standardCount = useMemo(
    () => entries.filter((e) => e.formats.includes('Standard')).length,
    [entries]
  );
  const twoVTwoCount = useMemo(
    () => entries.filter((e) => e.formats.includes('2v2')).length,
    [entries]
  );

  const filteredEntries = useMemo(() => {
    const q = normalizeSearch(search.trim());
    return entries.filter((entry) => {
      if (formatFilter !== 'all' && !entry.formats.includes(formatFilter)) return false;
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
      if (q) {
        const haystack = normalizeSearch(`${entry.name} ${entry.reason} ${entry.effectiveDate}`);
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [entries, search, formatFilter, categoryFilter]);

  const cardsList = useMemo(
    () => filteredEntries.filter((e) => e.category === 'card'),
    [filteredEntries]
  );
  const battlefieldsList = useMemo(
    () => filteredEntries.filter((e) => e.category === 'battlefield'),
    [filteredEntries]
  );
  const legendsList = useMemo(
    () => filteredEntries.filter((e) => e.category === 'legend'),
    [filteredEntries]
  );

  const renderCardTile = (entry: BanEntry) => {
    const is2v2Only = entry.formats.length === 1 && entry.formats[0] === '2v2';
    const isBattlefield = entry.category === 'battlefield';
    const bannedLabel = isBattlefield ? 'Banni' : 'Bannie';

    return (
      <button
        key={entry.id}
        type="button"
        onClick={() => setSelectedCard(entry)}
        className="group text-left rounded-2xl bg-rift-800/45 border border-rift-700/50 hover:border-red-500/40 overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/30 flex flex-col"
      >
        <div
          className={`relative w-full bg-rift-950/70 overflow-hidden flex items-center justify-center p-2.5 ${
            isBattlefield ? 'aspect-[16/10]' : 'aspect-[5/7]'
          }`}
        >
          <img
            src={entry.image}
            alt={`Carte bannie Riftbound : ${entry.name}`}
            loading="lazy"
            className="w-full h-full object-contain rounded-lg group-hover:scale-[1.03] transition-transform duration-300"
          />
          <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1">
            {is2v2Only ? (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-display font-bold uppercase tracking-wider bg-amber-500/90 text-rift-950 shadow">
                2v2 uniquement
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-display font-bold uppercase tracking-wider bg-red-500/90 text-white shadow">
                {bannedLabel}
              </span>
            )}
          </div>
        </div>

        <div className="p-3.5 flex flex-col flex-1 gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <h4 className="font-display font-bold text-sm text-rift-50 group-hover:text-accent-spirit transition-colors leading-snug">
              {entry.name}
            </h4>
          </div>
          <p className="text-[11px] text-rift-400">
            Depuis le <span className="text-rift-200 font-medium">{entry.effectiveDate}</span>
          </p>
          <p className="text-xs text-rift-300 line-clamp-2 leading-relaxed mt-0.5">
            {entry.reason}
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-8">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-rift-700/50 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-display tracking-[0.2em] uppercase text-red-400 mb-1.5">
            <span>{standardCount} en Standard · {twoVTwoCount} en 2v2 Construit</span>
          </div>
          <h2 className="text-2xl md:text-3xl font-display font-bold text-rift-50">
            Cartes bannies en Construit
          </h2>
          <p className="text-sm text-rift-400 mt-1">
            Dernière mise à jour : <span className="text-emerald-400 font-medium">{updatedAt}</span>
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-rift-800/50 border border-rift-700/60 text-xs text-rift-300 max-w-md leading-relaxed">
          <strong className="text-rift-100">Règle préconstruits (Casual) :</strong> les listes exactes des decks préconstruits officiels restent autorisées en événement <em>Casual</em> même si elles contiennent une carte bannie (règle 601.2.d.2).
        </div>
      </div>

      {/* Search + Filters */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une carte bannie..."
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-rift-800/90 border border-rift-700/60 text-rift-100 placeholder-rift-500 focus:border-accent-spirit focus:ring-1 focus:ring-accent-spirit outline-none text-sm"
          />
          <svg className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-rift-500 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-rift-400 hover:text-rift-100"
              aria-label="Effacer"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Format Filter */}
          <div className="inline-flex rounded-xl bg-rift-800/80 border border-rift-700/60 p-1 text-xs">
            {(
              [
                { id: 'all', label: 'Tous formats' },
                { id: 'Standard', label: 'Standard (1v1)' },
                { id: '2v2', label: '2v2 Construit' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormatFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  formatFilter === opt.id
                    ? 'bg-accent-spirit text-rift-950 font-bold'
                    : 'text-rift-300 hover:text-rift-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Category Filter */}
          <div className="inline-flex rounded-xl bg-rift-800/80 border border-rift-700/60 p-1 text-xs">
            {(
              [
                { id: 'all', label: 'Tout' },
                { id: 'card', label: 'Cartes' },
                { id: 'battlefield', label: 'Battlefields' },
                { id: 'legend', label: 'Légendes' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategoryFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
                  categoryFilter === opt.id
                    ? 'bg-[#7c8ce4]/25 text-[#a5b2f3] border border-[#7c8ce4]/40 font-semibold'
                    : 'text-rift-300 hover:text-rift-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results */}
      {filteredEntries.length === 0 ? (
        <div className="text-center py-14 rounded-2xl bg-rift-800/30 border border-rift-700/40">
          <p className="text-rift-400 text-sm">Aucune carte bannie ne correspond à ta recherche.</p>
        </div>
      ) : (
        <div className="space-y-10">
          {formatFilter === '2v2' && legendsList.length > 0 && (
            <section>
              <div className="flex items-center gap-3 mb-5">
                <div className="w-1 h-5 rounded-full bg-gradient-to-b from-amber-400 to-accent-spirit"></div>
                <h3 className="text-lg font-display font-bold text-rift-100">
                  Légendes — 2v2 Construit uniquement{' '}
                  <span className="text-rift-400 font-normal text-sm">({legendsList.length})</span>
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {legendsList.map(renderCardTile)}
              </div>
            </section>
          )}

          {cardsList.length > 0 && (
            <section>
              <div className="flex items-center gap-3 mb-5">
                <div className="w-1 h-5 rounded-full bg-gradient-to-b from-red-500 to-accent-spirit"></div>
                <h3 className="text-lg font-display font-bold text-rift-100">
                  Cartes <span className="text-rift-400 font-normal text-sm">({cardsList.length})</span>
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {cardsList.map(renderCardTile)}
              </div>
            </section>
          )}

          {battlefieldsList.length > 0 && (
            <section>
              <div className="flex items-center gap-3 mb-5">
                <div className="w-1 h-5 rounded-full bg-gradient-to-b from-[#7c8ce4] to-red-400"></div>
                <h3 className="text-lg font-display font-bold text-rift-100">
                  Battlefields <span className="text-rift-400 font-normal text-sm">({battlefieldsList.length})</span>
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {battlefieldsList.map(renderCardTile)}
              </div>
            </section>
          )}

          {formatFilter !== '2v2' && legendsList.length > 0 && (
            <section>
              <div className="flex items-center gap-3 mb-5">
                <div className="w-1 h-5 rounded-full bg-gradient-to-b from-amber-400 to-accent-spirit"></div>
                <h3 className="text-lg font-display font-bold text-rift-100">
                  Légendes — 2v2 Construit uniquement{' '}
                  <span className="text-rift-400 font-normal text-sm">({legendsList.length})</span>
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {legendsList.map(renderCardTile)}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Official Banlist Announcements History */}
      <section className="pt-6 border-t border-rift-700/50">
        <h3 className="text-xs font-display font-bold uppercase tracking-[0.2em] text-rift-400 mb-4">
          Historique des annonces de banlist
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {waves.map((wave) => (
            <a
              key={wave.id}
              href={wave.articleUrl}
              className="group p-4 rounded-xl bg-rift-800/40 border border-rift-700/50 hover:border-accent-spirit/40 transition-all flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-display font-bold text-rift-100 group-hover:text-accent-spirit transition-colors">
                  {wave.label}
                </p>
                <p className="text-xs text-rift-400 mt-0.5">Effective le {wave.effectiveDate}</p>
              </div>
              <span className="text-accent-spirit text-sm group-hover:translate-x-0.5 transition-transform">→</span>
            </a>
          ))}
        </div>
      </section>

      {/* Lightbox Modal */}
      {selectedCard &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={() => setSelectedCard(null)}
          >
            <div
              className="relative w-full max-w-2xl rounded-3xl bg-rift-900 border border-rift-700/70 shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-[260px_1fr]"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setSelectedCard(null)}
                aria-label="Fermer"
                className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 text-white/80 hover:text-white flex items-center justify-center transition-colors"
              >
                ✕
              </button>

              <div className="bg-rift-950/90 p-5 flex items-center justify-center">
                <img
                  src={selectedCard.image}
                  alt={`Carte bannie Riftbound : ${selectedCard.name}`}
                  className="max-h-[380px] w-auto object-contain rounded-xl shadow-lg"
                />
              </div>

              <div className="p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md text-[11px] font-display font-bold uppercase tracking-wider bg-red-500/20 text-red-300 border border-red-500/30">
                      {CATEGORY_LABELS[selectedCard.category]}
                    </span>
                    {selectedCard.formats.map((fmt) => (
                      <span
                        key={fmt}
                        className="px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-rift-800 text-rift-200 border border-rift-700"
                      >
                        {fmt === 'Standard' ? 'Standard (1v1)' : '2v2 Construit'}
                      </span>
                    ))}
                  </div>

                  <h3 className="text-2xl font-display font-bold text-rift-50">{selectedCard.name}</h3>
                  <p className="text-xs text-rift-400">
                    {selectedCard.category === 'battlefield' ? 'Banni' : 'Bannie'} depuis le <span className="text-rift-200 font-medium">{selectedCard.effectiveDate}</span>
                  </p>
                  <p className="text-sm text-rift-200 leading-relaxed pt-1">{selectedCard.reason}</p>
                </div>

                <a
                  href={selectedCard.articleUrl}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent-spirit hover:bg-accent-spirit/90 text-rift-950 font-display font-bold text-xs uppercase tracking-wider transition-colors"
                >
                  Lire l'annonce complète →
                </a>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
