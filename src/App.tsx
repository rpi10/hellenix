import { useState, useEffect } from 'react';
import { Library } from './components/Library';
import { Reader } from './components/Reader';
import { getBookData, updateLastRead } from './services/libraryService';
import { Globe, ChevronLeft } from 'lucide-react';
import { useI18n } from './services/i18n';
import './styles/theme.css';

type View = 'library' | 'reader';

function App() {
  const { t, lang, setLang } = useI18n();
  const [view, setView] = useState<View>('library');
  const [bookData, setBookData] = useState<ArrayBuffer | null>(null);
  const [bookTitle, setBookTitle] = useState('');
  const [bookAuthor, setBookAuthor] = useState('');
  const [bookId, setBookId] = useState('');
  const [libraryKey, setLibraryKey] = useState(0);
  const [theme] = useState<string>(() => localStorage.getItem('greek_theme') || 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('greek_theme', theme);
  }, [theme]);

  const goHome = () => {
    setView('library');
    setLibraryKey(prev => prev + 1); // Reset search state in Library
  };

  const openBook = async (id: string, title: string, author: string) => {
    const data = await getBookData(id);
    if (!data) return;
    await updateLastRead(id);
    setBookId(id);
    setBookData(data);
    setBookTitle(title);
    setBookAuthor(author);
    setView('reader');
  };

  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <header style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '0 20px', height: 'var(--header-h)', minHeight: 'var(--header-h)',
        background: 'var(--surface)', borderBottom: '1px solid var(--border)',
        zIndex: 100, flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {view === 'reader' ? (
            <>
              <button className="btn btn-ghost" onClick={goHome} style={{ padding: '5px 10px', gap: 3, fontSize: 13 }}>
                <ChevronLeft size={15} /> {t('nav.back')}
              </button>
              <span className="greek" style={{ fontSize: 14, color: 'var(--text-secondary)', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {bookTitle}
              </span>
            </>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '30px', padding: '2px 4px' }}>
             <Globe size={13} style={{ color: 'var(--text-muted)', marginLeft: 4 }} />
             <select 
               value={lang} onChange={e => setLang(e.target.value as any)}
               style={{ background: 'transparent', border: 'none', fontSize: 11, fontWeight: 600, color: 'var(--text-primary)', outline: 'none', cursor: 'pointer', paddingRight: 4, textTransform: 'uppercase', appearance: 'auto' }}>
               <option value="fr">FR</option>
               <option value="en">EN</option>
             </select>
          </div>
        </div>
      </header>

      <main style={{ flex: 1, minHeight: 0 }}>
        {view === 'library' ? (
          <Library key={libraryKey} onOpenBook={openBook} />
        ) : (
          bookData && <Reader id={bookId} data={bookData} theme={theme} title={bookTitle} author={bookAuthor} />
        )}
      </main>
    </div>
  );
}

export default App;
