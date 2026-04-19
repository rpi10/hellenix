import React, { useEffect, useRef, useState, useCallback } from 'react';
import ePub, { Rendition } from 'epubjs';
import { fetchMorphology } from '../services/morphologyService';
import { fetchPerseusDefs } from '../services/dictionaryService';
import { 
  getBookData, matchParallelTranslation, importBookFromUrl, 
  getReadingProgress, saveReadingProgress, toggleBookmark,
  type PublicBook 
} from '../services/libraryService';
import type { MorphologyData } from '../services/morphologyService';
import type { PerseusDef } from '../services/dictionaryService';
import { DictionaryPopup } from './DictionaryPopup';
import { 
  ChevronLeft, ChevronRight, Minus, Plus, Columns2, X, Sparkles, Loader2, Bookmark 
} from 'lucide-react';
import { useI18n } from '../services/i18n';

interface ReaderProps { data: ArrayBuffer; theme: string; title: string; author: string; id: string; }

export const Reader: React.FC<ReaderProps> = ({ data, title, author, id }) => {
  const { t, lang } = useI18n();
  const viewerRef = useRef<HTMLDivElement>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const bookRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dual reader
  const viewer2Ref = useRef<HTMLDivElement>(null);
  const rendition2Ref = useRef<Rendition | null>(null);
  const book2Ref = useRef<any>(null);
  const [dualData, setDualData] = useState<ArrayBuffer | null>(null);
  const [dualLoading, setDualLoading] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  const [fontSize, setFontSize] = useState(1.2);
  const [selectedWord, setSelectedWord] = useState('');
  const [isDictOpen, setIsDictOpen] = useState(false);
  const [morphology, setMorphology] = useState<MorphologyData[]>([]);
  const [perseusDefs, setPerseusDefs] = useState<PerseusDef[]>([]);
  const [isBookmarked, setIsBookmarked] = useState(false);

  const lookup = useCallback(async (word: string) => {
    const cleaned = word.replace(/[.,;·!?'"()\[\]<>«»\d\s\-—]/g, '').trim();
    if (cleaned.length < 2) return;
    const [m, d] = await Promise.all([fetchMorphology(cleaned), fetchPerseusDefs(cleaned)]);
    if (m.length === 0 && d.length === 0) return;
    setSelectedWord(cleaned); setMorphology(m); setPerseusDefs(d); setIsDictOpen(true);
  }, []);

  const mount = (buf: ArrayBuffer, container: HTMLDivElement, secondary: boolean) => {
    const book = ePub(buf);
    const rend = book.renderTo(container, {
      width: '100%', height: '100%', spread: 'none', flow: 'paginated', manager: 'continuous',
    });
    rend.hooks.content.register((c: any) => {
      c.addStylesheet('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap');
      
      let touchStartX = 0;
      let touchEndX = 0;
      c.document.addEventListener('touchstart', (e: TouchEvent) => { touchStartX = e.changedTouches[0].screenX; }, {passive: true});
      c.document.addEventListener('touchend', (e: TouchEvent) => {
        touchEndX = e.changedTouches[0].screenX;
        if (touchStartX - touchEndX > 50) rend.next();
        if (touchEndX - touchStartX > 50) rend.prev();
      }, {passive: true});
      
      c.document.addEventListener('contextmenu', (e: Event) => e.preventDefault());
    });
    
    rend.on('click', () => setIsDictOpen(false));
    rend.on('touchstart', () => setIsDictOpen(false));

    if (!secondary) {
      rend.on('selected', (cfi: string) => {
        rend.book.getRange(cfi).then((range: Range | undefined) => {
          const t = range?.toString() || '';
          if (t) {
             lookup(t);
             const contents = rend.getContents() as any;
             if (contents && contents.length > 0) {
               const win = contents[0].window || contents[0].document?.defaultView;
               win?.getSelection()?.removeAllRanges();
             }
          }
        });
      });
    }
    return { book, rend };
  };

  useEffect(() => {
    let timeout: any;
    const makeObserver = (ref: React.RefObject<HTMLDivElement | null>, rendRef: React.MutableRefObject<Rendition | null>) => {
      if (!ref.current) return null;
      const obs = new ResizeObserver((entries) => {
         clearTimeout(timeout);
         timeout = setTimeout(() => {
           if (rendRef.current && entries[0]) {
             const { width, height } = entries[0].contentRect;
             if (width > 0 && height > 0) rendRef.current.resize(width, height);
           }
         }, 100);
      });
      obs.observe(ref.current);
      return obs;
    };
    
    const obs1 = makeObserver(viewerRef, renditionRef);
    const obs2 = makeObserver(viewer2Ref, rendition2Ref);
    return () => { obs1?.disconnect(); obs2?.disconnect(); clearTimeout(timeout); };
  }, [dualData]);

  // Primary mount
  useEffect(() => {
    if (!viewerRef.current) return;
    setLoading(true); setError(null);
    const { book, rend } = mount(data, viewerRef.current, false);
    bookRef.current = book; renditionRef.current = rend;

    const initProgress = async () => {
      const prog = await getReadingProgress(id);
      if (prog) {
        setIsBookmarked(prog.isBookmarked);
        return prog.location;
      }
      return undefined;
    };

    initProgress().then((loc) => {
      rend.display(loc)
        .then(() => { setLoading(false); applyTheme(rend, fontSize); })
        .catch((e: Error) => { setLoading(false); setError(e.message); });
    });

    rend.on('relocated', (location: any) => {
      saveReadingProgress(id, location.start.cfi);
    });

    return () => { renditionRef.current = null; rend.destroy(); book.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, id]);

  // Secondary mount
  useEffect(() => {
    if (!dualData || !viewer2Ref.current) return;
    setDualLoading(true);
    const { book, rend } = mount(dualData, viewer2Ref.current, true);
    book2Ref.current = book; rendition2Ref.current = rend;
    rend.display()
      .then(() => { setDualLoading(false); applyTheme(rend, fontSize); })
      .catch(() => setDualLoading(false));
    return () => { rendition2Ref.current = null; rend.destroy(); book.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dualData]);

  useEffect(() => {
    if (renditionRef.current) applyTheme(renditionRef.current, fontSize);
    if (rendition2Ref.current) applyTheme(rendition2Ref.current, fontSize);
  }, [fontSize]);

  const applyTheme = (r: Rendition, sz: number) => {
    r.themes.register('rd', {
      body: {
        background: '#fff', color: '#000',
        'font-family': '"Cormorant Garamond", "GFS Didot", Georgia, serif',
        'font-size': `${sz}rem`, 'line-height': '1.85',
        '-webkit-user-select': 'text', 'user-select': 'text',
        '-webkit-touch-callout': 'none',
      },
      p: { 'margin-bottom': '0.75em' },
      '::selection': { background: '#000', color: '#fff' },
    });
    r.themes.select('rd');
    r.themes.fontSize(`${sz}rem`);
  };

  const zoomIn = () => setFontSize(f => Math.min(2.4, +(f + 0.1).toFixed(1)));
  const zoomOut = () => setFontSize(f => Math.max(0.7, +(f - 0.1).toFixed(1)));

  const [aiTranslations, setAiTranslations] = useState<PublicBook[]>([]);
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);
  const [aiMatching, setAiMatching] = useState(false);

  const openPicker = async () => {
    setAiMatching(true);
    // Show picker immediately so user sees the "Searching" state
    setShowPicker(true);
    setAiTranslations([]);
    
    try { 
       const results = await matchParallelTranslation(title, author);
       setAiTranslations(results);
       
       if (results.length > 0) {
         // Auto-load if we are in "auto" mode or if it's a very clear single match
         // For now, let's auto-load the best language match
         const targetLang = lang === 'fr' ? 'fr' : 'en';
         const best = results.find(r => r.language === targetLang) || results[0];
         
         // Only automatically import if we aren't already dual-reading
         if (!isDual) {
            await loadDualFromUrl(best);
         }
       }
    } catch (err) { 
       console.error("Match failed:", err);
    } 
    finally { setAiMatching(false); }
  };

  const loadDual = async (id: string) => {
    setShowPicker(false); setDualLoading(true);
    try { setDualData(await getBookData(id)); } catch { setDualLoading(false); }
  };

  const loadDualFromUrl = async (tx: PublicBook) => {
    setDownloadingUrl(tx.source_id);
    try {
      const imported = await importBookFromUrl(tx.epub_url, tx.title, tx.author, true, tx.source);
      await loadDual(imported.id);
    } catch (e) {
      alert("Erreur lors de l'import : " + e);
    } finally {
      setDownloadingUrl(null);
    }
  };

  const closeDual = () => setDualData(null);
  const isDual = !!dualData;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        renditionRef.current?.prev();
        if (isDual) rendition2Ref.current?.prev();
      } else if (e.key === 'ArrowRight') {
        renditionRef.current?.next();
        if (isDual) rendition2Ref.current?.next();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDual]);

  const isMobile = window.innerWidth < 768;

  const NavArrows = ({ onPrev, onNext, label }: { onPrev: () => void; onNext: () => void; label?: string }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      {label && <span style={{ fontSize: 10, color: 'var(--text-muted)', marginRight: 6, fontWeight: 500 }}>{label}</span>}
      <button className="btn-icon" onClick={onPrev} style={{ width: 30, height: 30 }}><ChevronLeft size={16} /></button>
      <button className="btn-icon" onClick={onNext} style={{ width: 30, height: 30 }}><ChevronRight size={16} /></button>
    </div>
  );

  const handleToggleBookmark = async () => {
    const newVal = await toggleBookmark(id);
    setIsBookmarked(newVal);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg)', position: 'relative' }} onClick={() => setIsDictOpen(false)}>

      {/* Bookmark Ribbon */}
      <div 
        onClick={(e) => { e.stopPropagation(); handleToggleBookmark(); }}
        style={{ 
          position: 'absolute', top: 0, right: 30, zIndex: 100, cursor: 'pointer',
          padding: '10px 6px 14px', background: isBookmarked ? '#ef4444' : 'rgba(0,0,0,0.05)',
          borderRadius: '0 0 2px 2px', transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          boxShadow: isBookmarked ? '0 3px 6px rgba(0,0,0,0.25)' : 'none',
          clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 50% 85%, 0% 100%)' // Ribbon shape
        }}
      >
        <Bookmark size={14} color={isBookmarked ? '#fff' : 'var(--text-muted)'} fill={isBookmarked ? '#fff' : 'transparent'} />
      </div>

      {loading && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Chargement...</p>
        </div>
      )}
      {error && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
          <p style={{ color: '#ef4444', fontSize: 14 }}>{error}</p>
        </div>
      )}

      <div style={{ flex: 1, display: 'flex', justifyContent: 'center', overflow: 'hidden', minHeight: 0, position: 'relative' }}>
        <div style={{
          display: 'flex', width: '100%',
          maxWidth: isDual ? 1400 : 720, margin: '0 auto',
          transition: 'max-width 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
        }}>
          <div 
             style={{
               flex: isDual ? '1 1 50%' : '1 1 100%',
               position: 'relative', background: 'var(--surface)',
               borderLeft: '1px solid var(--border)', borderRight: isDual ? 'none' : '1px solid var(--border)',
             }}
          >
            <div ref={viewerRef} style={{ position: 'absolute', inset: 0, overflow: 'hidden', cursor: 'text' }} />
          </div>

          {isDual && <div style={{ width: 1, background: 'var(--border-strong)', flexShrink: 0 }} />}

          {isDual && (
            <div 
              style={{ flex: '1 1 50%', position: 'relative', background: 'var(--surface)', borderRight: '1px solid var(--border)' }}
            >
              {dualLoading && (
                <div style={{ position: 'absolute', inset: 0, zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Chargement...</p>
                </div>
              )}
              <div ref={viewer2Ref} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} />
              <button className="btn-icon" onClick={closeDual} style={{
                position: 'absolute', top: 8, right: 8, zIndex: 3,
                background: 'var(--surface)', border: '1px solid var(--border)',
                borderRadius: '50%', width: 26, height: 26,
              }}>
                <X size={13} />
              </button>
            </div>
          )}
        </div>

        {showPicker && (
          <>
            <div onClick={() => setShowPicker(false)} style={{ position: 'absolute', inset: 0, zIndex: 19, background: 'rgba(0,0,0,0.15)' }} />
            <div style={{
              position: 'absolute', top: 0, right: 0, bottom: 0, width: 300, zIndex: 20,
              background: 'var(--surface)', borderLeft: '1px solid var(--border)',
              boxShadow: 'var(--shadow-xl)', display: 'flex', flexDirection: 'column',
              animation: 'slideRight 0.2s ease-out',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>{t('reader.parallel')}</span>
                <button className="btn-icon" onClick={() => setShowPicker(false)} style={{ width: 28, height: 28 }}><X size={15} /></button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: 10 }}>
                {aiMatching && aiTranslations.length === 0 && (
                   <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                     <Loader2 size={18} style={{ animation: 'spin 1s linear infinite', margin: '0 auto 8px' }} />
                     <div style={{ fontSize: 12 }}>{t('home.searching')}</div>
                   </div>
                )}
                
                {aiTranslations.map(tx => (
                  <div key={tx.source_id} onClick={() => loadDualFromUrl(tx)}
                    style={{
                      padding: '12px 14px', borderRadius: 'var(--radius-sm)', cursor: 'pointer',
                      marginBottom: 6, border: '1px solid var(--border)', background: 'var(--surface)',
                      transition: 'border-color 0.2s', position: 'relative'
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--accent)'; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--border)'; }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                       <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.3 }}>{tx.title}</div>
                       <Sparkles size={13} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>{tx.author || tx.language_label}</div>
                    
                    {downloadingUrl === tx.source_id && (
                       <div style={{ position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                         <Loader2 size={16} style={{ animation: 'spin 1s linear infinite', color: 'var(--accent)' }} />
                       </div>
                    )}
                  </div>
                ))}
                
                {aiTranslations.length === 0 && !aiMatching && (
                  <p style={{ color: 'var(--text-muted)', fontSize: 12, textAlign: 'center', padding: 20 }}>
                    Aucune traduction trouvée.
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <DictionaryPopup
        word={selectedWord} morphology={morphology} perseusDefs={perseusDefs}
        isOpen={isDictOpen} onClose={() => setIsDictOpen(false)}
      />

      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '0 16px', height: 48, minHeight: 48, flexShrink: 0,
        background: 'var(--surface)', borderTop: '1px solid var(--border)', zIndex: 10,
      }}>
        <NavArrows
          label={isDual ? 'Original' : undefined}
          onPrev={() => renditionRef.current?.prev()}
          onNext={() => renditionRef.current?.next()}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            display: 'flex', alignItems: 'center',
            border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)',
            overflow: 'hidden',
          }}>
            <button className="btn-icon" onClick={zoomOut} style={{ width: 28, height: 28, borderRadius: 0 }}><Minus size={13} /></button>
            <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', width: 34, textAlign: 'center', borderLeft: '1px solid var(--border)', borderRight: '1px solid var(--border)', height: 28, lineHeight: '28px' }}>
              {Math.round(fontSize * 100 / 1.2)}%
            </span>
            <button className="btn-icon" onClick={zoomIn} style={{ width: 28, height: 28, borderRadius: 0 }}><Plus size={13} /></button>
          </div>

          {!isMobile && (
             <button
               className={isDual || showPicker ? 'btn btn-accent' : 'btn btn-ghost'}
               onClick={() => { if (isDual) closeDual(); else openPicker(); }}
               style={{ padding: '5px 12px', fontSize: 12, gap: 5 }}
             >
               {aiMatching ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Columns2 size={14} />}
               {isDual ? t('reader.close') : t('reader.parallel')}
             </button>
          )}
        </div>

        {isDual ? (
          <NavArrows
            label="Traduction"
            onPrev={() => rendition2Ref.current?.prev()}
            onNext={() => rendition2Ref.current?.next()}
          />
        ) : (
          <div style={{ width: 80 }} />
        )}
      </div>
    </div>
  );
};
