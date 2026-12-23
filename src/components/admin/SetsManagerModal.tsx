import React, { useState } from 'react';
import type { GameSet } from '../../lib/gameSets';

interface Props {
  initialSets: GameSet[];
}

const SetsManagerModal: React.FC<Props> = ({ initialSets }) => {
  const [open, setOpen] = useState(false);
  const [sets, setSets] = useState<GameSet[]>(initialSets);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const handleFieldChange = (idx: number, field: keyof GameSet, value: string) => {
    setSets((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s)));
    setStatus(null);
  };

  const handleAddSet = () => {
    const nextNum = sets.length + 5;
    setSets((prev) => [
      ...prev,
      {
        id: `set-${Date.now()}`,
        code: `Set ${nextNum}`,
        name: `Set ${nextNum}`,
        release_date: new Date().toISOString().slice(0, 10),
      },
    ]);
    setStatus(null);
  };

  const handleRemove = (idx: number) => {
    setSets((prev) => prev.filter((_, i) => i !== idx));
    setStatus(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch('/api/admin/sets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sets }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus({ type: 'err', msg: data?.error || 'Erreur lors de la sauvegarde.' });
      } else {
        if (Array.isArray(data.sets)) setSets(data.sets);
        setStatus({
          type: 'ok',
          msg: 'Sets enregistrés ! Tous les événements sur la carte sont à jour.',
        });
      }
    } catch {
      setStatus({ type: 'err', msg: 'Impossible de joindre le serveur.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setStatus(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-lg bg-rift-900 border border-rift-700/70 text-rift-200 hover:text-rift-50 hover:border-rift-500 text-xs sm:text-sm font-semibold transition-colors flex-shrink-0"
        title="Gérer les sets et leurs dates de sortie"
      >
        <svg className="w-3.5 h-3.5 text-accent-spirit" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
        </svg>
        <span>Sets</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-rift-950/80 backdrop-blur-sm"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-[#0c142b] border border-rift-700/70 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-rift-700/45 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-display font-bold text-rift-50">
                  Gérer les sets Riftbound
                </h2>
                <p className="text-xs text-rift-400 mt-0.5">
                  Chaque événement sur la carte prend automatiquement le set actif à sa date de sortie.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-lg bg-rift-900 border border-rift-700/60 text-rift-300 hover:text-rift-50 flex items-center justify-center"
                aria-label="Fermer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* List */}
            <div className="p-6 space-y-3 overflow-y-auto flex-1">
              <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-medium text-rift-400 uppercase tracking-wider">
                <span className="col-span-3">Code</span>
                <span className="col-span-4">Nom affiché</span>
                <span className="col-span-4">Date de sortie</span>
                <span className="col-span-1" />
              </div>

              {sets.map((s, idx) => (
                <div key={s.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={s.code}
                    onChange={(e) => handleFieldChange(idx, 'code', e.target.value)}
                    placeholder="Set 8"
                    className="col-span-3 px-3 py-2 rounded-lg bg-rift-950 border border-rift-700/60 text-xs text-rift-100 focus:outline-none focus:border-accent-spirit/60"
                  />
                  <input
                    type="text"
                    value={s.name}
                    onChange={(e) => handleFieldChange(idx, 'name', e.target.value)}
                    placeholder="Nom du set"
                    className="col-span-4 px-3 py-2 rounded-lg bg-rift-950 border border-rift-700/60 text-xs text-rift-100 focus:outline-none focus:border-accent-spirit/60"
                  />
                  <input
                    type="date"
                    value={s.release_date}
                    onChange={(e) => handleFieldChange(idx, 'release_date', e.target.value)}
                    className="col-span-4 px-3 py-2 rounded-lg bg-rift-950 border border-rift-700/60 text-xs text-rift-100 tabular-nums focus:outline-none focus:border-accent-spirit/60"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    disabled={sets.length <= 1}
                    title="Supprimer ce set"
                    className="col-span-1 h-8 rounded-lg text-rift-400 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-30 flex items-center justify-center transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={handleAddSet}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-rift-700 text-xs text-rift-300 hover:text-rift-50 hover:border-rift-500 transition-colors mt-2"
              >
                <span>+ Ajouter un set</span>
              </button>

              {status && (
                <div
                  className={`p-3 rounded-lg text-xs border ${
                    status.type === 'ok'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/10 border-red-500/30 text-red-300'
                  }`}
                >
                  {status.msg}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-rift-700/45 flex items-center justify-end gap-3 bg-rift-950/40">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-lg bg-rift-800 text-rift-200 text-xs font-medium hover:bg-rift-700 transition-colors"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-accent-spirit text-rift-950 text-xs font-bold hover:bg-accent-spirit/90 disabled:opacity-50 transition-colors"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default SetsManagerModal;
