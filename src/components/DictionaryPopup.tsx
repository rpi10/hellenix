import React, { useEffect, useState } from 'react';
import type { MorphologyData } from '../services/morphologyService';
import { fetchPerseusEntry, logeionUrl, perseusUrl } from '../services/dictionaryService';
import type { PerseusDef } from '../services/dictionaryService';
import { X, ExternalLink } from 'lucide-react';

interface Props {
  word: string;
  morphology: MorphologyData[];
  perseusDefs: PerseusDef[];
  onClose: () => void;
  isOpen: boolean;
}

type Tab = 'morph' | 'lsj' | 'ml';

export const DictionaryPopup: React.FC<Props> = ({ word, morphology, perseusDefs, onClose, isOpen }) => {
  const [tab, setTab] = useState<Tab>('morph');
  const [lsjHtml, setLsjHtml] = useState<string | null>(null);
  const [mlHtml, setMlHtml] = useState<string | null>(null);
  const [lsjLoading, setLsjLoading] = useState(false);
  const [mlLoading, setMlLoading] = useState(false);
  const [prevWord, setPrevWord] = useState('');

  useEffect(() => {
    if (word && word !== prevWord) {
      setPrevWord(word); setTab('morph'); setLsjHtml(null); setMlHtml(null);
    }
  }, [word, prevWord]);

  const def0 = perseusDefs[0];
  const lemma = def0?.lemmaId || morphology[0]?.lemma || word;
  const shortDef = def0?.shortDef || '';

  // Lazy-load LSJ
  useEffect(() => {
    if (tab !== 'lsj' || lsjHtml !== null || !isOpen) return;
    if (!def0?.lsjDoc) { setLsjHtml('<p style="opacity:0.5">Aucune entrée LSJ.</p>'); return; }
    setLsjLoading(true);
    fetchPerseusEntry(def0.lsjDoc).then(h => { setLsjHtml(h ?? '<p style="opacity:0.5">Erreur.</p>'); setLsjLoading(false); });
  }, [tab, def0, lsjHtml, isOpen]);

  // Lazy-load ML
  useEffect(() => {
    if (tab !== 'ml' || mlHtml !== null || !isOpen) return;
    if (!def0?.mlDoc) { setMlHtml('<p style="opacity:0.5">Aucune entrée Middle Liddell.</p>'); return; }
    setMlLoading(true);
    fetchPerseusEntry(def0.mlDoc).then(h => { setMlHtml(h ?? '<p style="opacity:0.5">Erreur.</p>'); setMlLoading(false); });
  }, [tab, def0, mlHtml, isOpen]);

  if (!isOpen || !word) return null;

  const tabs: { key: Tab; label: string }[] = [
    { key: 'morph', label: 'Morphologie' },
    { key: 'lsj', label: 'LSJ' },
    { key: 'ml', label: 'Mid. Liddell' },
  ];

  const isWide = typeof window !== 'undefined' && window.innerWidth > 768;

  const panel: React.CSSProperties = isWide
    ? { position: 'absolute', top: 12, right: 12, bottom: 64, width: 380, borderRadius: 'var(--radius-lg)' }
    : { position: 'fixed', left: 0, right: 0, bottom: 0, height: '48vh', borderRadius: '16px 16px 0 0' };

  return (
    <div onClick={e => e.stopPropagation()} style={{
      ...panel, zIndex: 9999,
      background: 'var(--surface)', border: '1px solid var(--border)',
      boxShadow: 'var(--shadow-xl)',
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
      animation: isWide ? 'fadeIn 0.2s ease-out' : 'slideUp 0.25s ease-out',
    }}>
      {/* Header */}
      <div style={{ padding: '20px 20px 14px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ minWidth: 0 }}>
            <div className="greek" style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, color: 'var(--text-primary)' }}>
              {word}
            </div>
            {lemma !== word && (
              <div className="greek" style={{ fontSize: 15, color: 'var(--text-secondary)', marginTop: 3 }}>
                {'\u2192'} {lemma}
              </div>
            )}
            {shortDef && (
              <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 6, fontStyle: 'italic', lineHeight: 1.5 }}>
                {shortDef}
              </div>
            )}
          </div>
          <button className="btn-icon" onClick={onClose} style={{ flexShrink: 0, marginLeft: 8 }}>
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', flexShrink: 0, padding: '0 8px' }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            flex: 1, padding: '10px 0', fontSize: 13, fontWeight: tab === t.key ? 600 : 400,
            color: tab === t.key ? 'var(--accent)' : 'var(--text-muted)',
            borderBottom: tab === t.key ? '2px solid var(--accent)' : '2px solid transparent',
            transition: 'all 0.15s', textAlign: 'center',
          }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        {tab === 'morph' && (
          morphology.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
              {perseusDefs.length > 0 ? 'Définition ci-dessus. Pas de données morphologiques.' : ''}
            </p>
          ) : morphology.map((m, i) => (
            <div key={i} style={{ marginBottom: 16, paddingBottom: 12, borderBottom: i < morphology.length - 1 ? '1px solid var(--border)' : 'none' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {[
                  { l: 'Forme', v: m.partOfSpeech }, { l: 'Genre', v: m.gender },
                  { l: 'Cas', v: m.case }, { l: 'Nombre', v: m.number },
                  { l: 'Déclin.', v: m.declension }, { l: 'Temps', v: m.tense },
                  { l: 'Mode', v: m.mood }, { l: 'Pers.', v: m.person },
                ].filter(f => f.v).map(f => (
                  <span key={f.l} style={{
                    fontSize: 12, padding: '4px 10px', borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontWeight: 500,
                  }}>
                    <span style={{ color: 'var(--text-muted)' }}>{f.l}:</span> {f.v}
                  </span>
                ))}
              </div>
            </div>
          ))
        )}

        {tab === 'lsj' && (
          lsjLoading
            ? <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Chargement...</p>
            : <div style={{ fontSize: 14, lineHeight: 1.7 }} dangerouslySetInnerHTML={{ __html: lsjHtml ?? '' }} />
        )}

        {tab === 'ml' && (
          mlLoading
            ? <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Chargement...</p>
            : <div style={{ fontSize: 14, lineHeight: 1.7 }} dangerouslySetInnerHTML={{ __html: mlHtml ?? '' }} />
        )}
      </div>

      {/* Footer links */}
      <div style={{
        borderTop: '1px solid var(--border)', padding: '10px 20px',
        display: 'flex', gap: 20, flexShrink: 0,
      }}>
        <a href={logeionUrl(lemma)} target="_blank" rel="noreferrer"
          style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 500 }}>
          Logeion <ExternalLink size={11} />
        </a>
        <a href={perseusUrl(lemma)} target="_blank" rel="noreferrer"
          style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 500 }}>
          Perseus <ExternalLink size={11} />
        </a>
      </div>
    </div>
  );
};
