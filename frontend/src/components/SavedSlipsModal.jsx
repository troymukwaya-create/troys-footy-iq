import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { useStore } from '../store/useStore.js';
import { Dialog } from './ui/Dialog.jsx';

const note = { color: 'var(--text-secondary)', fontSize: 13.5, padding: '26px 0', textAlign: 'center', lineHeight: 1.5 };

export function SavedSlipsModal() {
  const { slipsOpen, user } = useAuth();
  return slipsOpen && user ? <Slips /> : null;
}

function Slips() {
  const { closeSlips, authedFetch } = useAuth();
  const { addParlaySelection, clearParlay } = useStore();
  const [slips, setSlips] = useState(null); // null while loading
  const [problem, setProblem] = useState(null);

  useEffect(() => {
    authedFetch('/slips')
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((d) => setSlips(d.slips || []))
      .catch(() => setProblem("We couldn't load your slips. Please close this and try again."));
  }, [authedFetch]);

  const load = (legs) => {
    clearParlay();
    (legs || []).forEach((leg) => addParlaySelection(leg));
    closeSlips();
  };
  const remove = async (id) => {
    const ok = await authedFetch(`/slips/${id}`, { method: 'DELETE' }).then((r) => r.ok, () => false);
    if (ok) setSlips((all) => all.filter((s) => s.id !== id));
    setProblem(ok ? null : "We couldn't delete that slip. Please try again.");
  };

  return (
    <Dialog title="Your saved slips" onClose={closeSlips}>
      {problem && <p role="alert" style={note}>{problem}</p>}
      {!slips && !problem && <p style={note}>Loading your slips</p>}
      {slips?.length === 0 && <p style={note}>Nothing saved yet. Build a slip, then choose "Save to my slips".</p>}
      <ul style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
        {(slips || []).map((s) => {
          const legs = s.legs || [];
          return (
            <li key={s.id} className="card-raised" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 8px 10px 13px' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label || legs.map((l) => l.outcome).join(', ') || 'Slip'}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {legs.length} {legs.length === 1 ? 'pick' : 'picks'}{s.combinedOdds ? `, odds ${Number(s.combinedOdds).toFixed(2)}` : ''}
                </span>
              </span>
              <button type="button" className="btn btn-ghost" onClick={() => load(legs)}>Load</button>
              <button type="button" className="icon-btn" onClick={() => remove(s.id)} aria-label={`Delete ${s.label || 'this slip'}`}><Trash2 size={15} /></button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
