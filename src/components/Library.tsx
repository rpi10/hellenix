import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  getBooks, uploadBook, deleteBook, importBookFromUrl,
  searchPublicLibraries,
  type BookMeta, type PublicBook,
} from '../services/libraryService';
import {
  Search, Trash2, BookOpen, Download, ChevronRight, ArrowUpFromLine, Loader2,
} from 'lucide-react';
import { useI18n } from '../services/i18n';

interface LibraryProps { onOpenBook: (id: string, title: string, author: string) => void; }

export const Library: React.FC<LibraryProps> = ({ onOpenBook }) => {
  const { t } = useI18n();
  const [books, setBooks] = useState<BookMeta[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchLang, setSearchLang] = useState('grc');
  const [searchResults, setSearchResults] = useState<PublicBook[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const refreshBooks = async () => {
    setLoadingBooks(true);
    try { 
      const allBooks = await getBooks();
      setBooks(allBooks.filter(b => !b.isParallel)); 
    } catch { setBooks([]); }
    finally { setLoadingBooks(false); }
  };

  useEffect(() => {
    refreshBooks();
  }, []);

  // AI Recommendations were removed from home per user request


  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try { 
      await uploadBook(file); 
      setSearchQuery('');
      setSearchResults(null);
      await refreshBooks(); 
    }
    finally { setUploading(false); e.target.value = ''; }
  };

  const handleDelete = async (id: string, ev: React.MouseEvent) => {
    ev.stopPropagation();
    if (!confirm('Supprimer ce livre ?')) return;
    await deleteBook(id); await refreshBooks();
  };

  const handleDownload = async (text: PublicBook) => {
    setDownloading(text.source_id);
    try { 
      await importBookFromUrl(text.epub_url, text.title, text.author, false, text.source); 
      setSearchQuery('');
      setSearchResults(null);
      await refreshBooks(); 
    }
    catch (err) { alert(`Erreur: ${err}`); }
    finally { setDownloading(null); }
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) { setSearchResults(null); return; }
    localStorage.setItem('greek_last_query', searchQuery.trim());
    setIsSearching(true);
    try { setSearchResults(await searchPublicLibraries(searchQuery, searchLang)); }
    catch { setSearchResults([]); }
    finally { setIsSearching(false); }
  };

  useEffect(() => {
    if (searchQuery.trim()) handleSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchLang]);

  const getOwnedId = (title: string) => {
    const b = books.find(b => b.title === title || b.title.includes(title) || title.includes(b.title));
    return b?.id || null;
  };

  const isHome = searchResults === null && !searchQuery.trim();

  const localFiltered = useMemo(() => {
    if (!searchQuery.trim()) return books;
    const q = searchQuery.toLowerCase();
    return books.filter(b => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q));
  }, [books, searchQuery]);

  const LANGS = [
    { value: 'grc', label: t('home.ancient_greek') },
    { value: 'en',  label: 'English' },
    { value: 'fr',  label: 'Français' },
    { value: 'all', label: t('home.all_languages') },
  ];

  return (
    <div style={{ height: '100%', overflowY: 'auto', background: 'var(--bg)' }}>
      <input type="file" accept=".epub" ref={fileInputRef} onChange={handleUpload} style={{ display: 'none' }} />
      {/* Hero Banner */}
      <div style={{
        padding: '60px 32px 40px',
        background: 'var(--surface)',
        borderBottom: '1px solid var(--border)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center'
      }}>
        <img 
          src="/logo.png?v=3" 
          alt="Hellenix Logo" 
          onClick={() => { setSearchQuery(''); setSearchResults(null); }}
          style={{ width: '100%', maxWidth: 350, height: 'auto', objectFit: 'contain', marginBottom: 24, cursor: 'pointer' }} 
        />

        <form action="." onSubmit={handleSearch} style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 640 }}>
          <div style={{ flex: 1, position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="search"
              enterKeyHint="search"
              placeholder={t('home.search_placeholder')}
              value={searchQuery}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleSearch(e); } }}
              onChange={e => { setSearchQuery(e.target.value); if (!e.target.value) setSearchResults(null); }}
              style={{
                width: '100%', padding: '12px 16px 12px 42px',
                border: '1px solid var(--border)', borderRadius: '30px',
                background: 'var(--bg)', color: 'var(--text-primary)',
                fontSize: 15, outline: 'none'
              }}
            />
          </div>
          <select
            value={searchLang} onChange={e => setSearchLang(e.target.value)}
            style={{
              padding: '0 32px 0 16px', border: '1px solid var(--border)', borderRadius: '30px',
              background: 'var(--bg)', color: 'var(--text-primary)',
              fontSize: 14, fontWeight: 500, cursor: 'pointer', outline: 'none', appearance: 'auto',
            }}
          >
            {LANGS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
        </form>
      </div>

      <div style={{ maxWidth: 880, margin: '0 auto', padding: '28px 32px 80px' }}>

        {/* Search results */}
        {searchQuery.trim() && (
          <section style={{ marginBottom: 40 }}>
            <Label>{isSearching ? t('home.searching') : `${t('home.search_results')} \u00ab ${searchQuery} \u00bb`}</Label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {localFiltered.map(b => (
                <ResultRow key={`l-${b.id}`} title={b.title} author={b.author} owned
                  onAction={() => onOpenBook(b.id, b.title, b.author)} onDelete={e => handleDelete(b.id, e)} t={t} />
              ))}
              {searchResults?.filter(tx => !getOwnedId(tx.title)).map(tx => (
                <ResultRow key={`r-${tx.source_id}`} title={tx.title} author={tx.author}
                  badge={tx.language_label} subtitle={tx.description}
                  loading={downloading === tx.source_id}
                  actionLabel={tx.source === 'wikisource' ? t('action.compile') : t('action.add')}
                  onAction={() => handleDownload(tx)} t={t} />
              ))}
              {!isSearching && localFiltered.length === 0 && searchResults?.length === 0 && (
                <p style={{ color: 'var(--text-muted)', fontSize: 13, padding: '16px 0' }}>Aucun résultat.</p>
              )}
            </div>
          </section>
        )}

        {/* My Books */}
        {isHome && books.length > 0 && (
          <section style={{ marginBottom: 40 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Label style={{ margin: 0 }}>{t('home.my_collection')}</Label>
              <button className="btn btn-primary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                <ArrowUpFromLine size={13} /> {uploading ? t('action.import') : t('nav.open_epub')}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 16 }}>
              {books.map(b => (
                <BookCard key={b.id} book={b}
                  onClick={() => onOpenBook(b.id, b.title, b.author)}
                  onDelete={e => handleDelete(b.id, e)} />
              ))}
            </div>
          </section>
        )}



        {/* Empty */}
        {isHome && books.length === 0 && !loadingBooks && (
          <div style={{ textAlign: 'center', padding: '80px 20px' }}>
            <BookOpen size={40} style={{ color: 'var(--text-muted)', marginBottom: 12 }} />
            <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>{t('home.empty')}</p>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 320, margin: '0 auto', marginBottom: 24 }}>
              {t('home.empty_desc')}
            </p>
            <button className="btn btn-primary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              <ArrowUpFromLine size={14} /> {uploading ? t('action.import') : t('nav.open_epub')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ─── Helpers ──────────────────────────────────────────────────── */

function Label({ children, style }: { children: React.ReactNode, style?: React.CSSProperties }) {
  return (
    <h2 style={{
      fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em',
      color: 'var(--text-muted)', margin: '0 0 12px', ...style
    }}>{children}</h2>
  );
}

function BookCard({ book, onClick, onDelete }: { book: BookMeta; onClick: () => void; onDelete: (e: React.MouseEvent) => void }) {
  const [hover, setHover] = useState(false);
  const hasCover = !!book.coverBase64;

  return (
    <div
      onClick={onClick} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{
        cursor: 'pointer', borderRadius: 'var(--radius)', overflow: 'hidden',
        background: 'var(--surface)', border: '1px solid var(--border)',
        boxShadow: hover ? 'var(--shadow-md)' : 'var(--shadow-sm)',
        transform: hover ? 'translateY(-2px)' : 'none',
        transition: 'all var(--transition)',
        position: 'relative',
      }}
    >
      <div style={{
        aspectRatio: '3/4',
        background: hasCover ? '#000' : book.coverColor,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        textAlign: 'center', position: 'relative', overflow: 'hidden',
      }}>
        {hasCover ? (
          <img
            src={book.coverBase64}
            alt={book.title}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <>
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 30%, rgba(0,0,0,0.35) 100%)' }} />
            <span className="greek" style={{
              color: '#fff', fontSize: 14, fontWeight: 600, lineHeight: 1.35,
              position: 'relative', zIndex: 1, textShadow: '0 1px 3px rgba(0,0,0,0.5)',
              padding: '0 16px',
              display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden',
            }}>
              {book.title}
            </span>
          </>
        )}
        {hover && (
          <button
            onClick={onDelete} title="Supprimer"
            style={{
              position: 'absolute', top: 6, right: 6, zIndex: 2,
              width: 26, height: 26, borderRadius: '50%',
              background: 'rgba(0,0,0,0.6)', color: '#fff',
            }}
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
      <div style={{ padding: '8px 10px' }}>
        <div style={{
          fontSize: 12, fontWeight: 600, color: 'var(--text-primary)',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: 1,
        }}>
          {book.title}
        </div>
        <div style={{
          fontSize: 11, color: 'var(--text-muted)',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}>
          {book.author}
        </div>
      </div>
    </div>
  );
}

function ResultRow({ title, author, badge, subtitle, owned, loading, actionLabel, onAction, onDelete, t }: {
  title: string; author: string; badge?: string; subtitle?: string;
  owned?: boolean; loading?: boolean; actionLabel?: string;
  onAction: () => void; onDelete?: (e: React.MouseEvent) => void;
  t: (k: string) => string;
}) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
      background: 'var(--surface)', border: '1px solid var(--border)',
      borderRadius: 'var(--radius-sm)',
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 1 }}>
          <span style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={title}>
            {title}
          </span>
          {badge && (
            <span style={{
              fontSize: 9, fontWeight: 600, letterSpacing: '0.04em', padding: '1px 6px',
              borderRadius: 3, background: 'var(--accent-soft)', color: 'var(--accent)',
              whiteSpace: 'nowrap', flexShrink: 0,
            }}>{badge}</span>
          )}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {author}{subtitle ? ` \u2014 ${subtitle}` : ''}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
        {owned ? (
          <>
            <button className="btn btn-accent" onClick={onAction} style={{ padding: '5px 14px', fontSize: 12 }}>
              {t('action.read')} <ChevronRight size={13} />
            </button>
            {onDelete && (
              <button className="btn-icon" onClick={onDelete} style={{ color: '#ef4444', width: 30, height: 30 }}><Trash2 size={13} /></button>
            )}
          </>
        ) : (
          <button className="btn btn-primary" onClick={onAction} disabled={!!loading} style={{ padding: '5px 14px', fontSize: 12, opacity: loading ? 0.6 : 1 }}>
            {loading ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Download size={13} />}
            {loading ? t('action.import') : (actionLabel || t('action.add'))}
          </button>
        )}
      </div>
    </div>
  );
}
