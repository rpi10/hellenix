import { 
  getAllBookMeta, getBookFileData, saveBookLocally, removeBookLocally, 
  updateBookLastReadAt, getProgress, saveProgress, toggleBookmarkDB,
  type BookMetaDB, type ReadingProgress 
} from './db';

const PALETTE = [
  'linear-gradient(135deg, #1e3a5f, #2d6a9f)', 'linear-gradient(135deg, #3d1c3e, #8b4596)',
  'linear-gradient(135deg, #1c3c1c, #3a7d44)', 'linear-gradient(135deg, #4a1c1c, #9e3a3a)',
  'linear-gradient(135deg, #1c2e4a, #2e6b8a)', 'linear-gradient(135deg, #3a2a0a, #8a6a2a)',
  'linear-gradient(135deg, #1a1a3a, #4a4aaa)', 'linear-gradient(135deg, #3a1a2a, #9a3a6a)',
];
function colorForTitle(t: string) { 
  let h=0; for(let i=0;i<t.length;i++) h=(h*31+t.charCodeAt(i))&0xfffffff; 
  return PALETTE[h%PALETTE.length]; 
}

export type BookMeta = BookMetaDB;

export async function getBooks(): Promise<BookMeta[]> {
  return getAllBookMeta();
}

export async function uploadBook(file: File): Promise<BookMeta> {
  const form = new FormData();
  form.append('epub', file);
  form.append('title', file.name.replace(/\.epub$/i, '').replace(/[-_]/g, ' '));
  
  // Hit stateless backend parsing
  const res = await fetch('/api/ai/parse-epub-upload', { method: 'POST', body: form });
  if (!res.ok) throw new Error('Parsing failed');
  const parsed = await res.json();
  
  const id = `book_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const meta: BookMeta = {
    id,
    title: parsed.title || file.name,
    author: parsed.author || 'Auteur inconnu',
    addedAt: Date.now(),
    size: file.size,
    coverColor: parsed.coverColor || colorForTitle(parsed.title || file.name),
    coverBase64: parsed.coverBase64
  };
  
  const buffer = await file.arrayBuffer();
  await saveBookLocally(meta, buffer);
  return meta;
}

export async function importBookFromUrl(url: string, title: string, author: string, isParallel?: boolean, source?: string): Promise<BookMeta> {
  const bookTitle  = (title  || 'Titre inconnu').trim();
  const bookAuthor = (author || 'Auteur inconnu').trim();

  // Prevent doublets locally
  const existing = await getAllBookMeta();
  const doublet = existing.find(b => b.title.toLowerCase() === bookTitle.toLowerCase() && (!isParallel || b.isParallel === true));
  if (doublet) return doublet;

  const res = await fetch('/api/proxy/fetch-epub', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, title, author, source }),
  });
  
  if (!res.ok) {
    let errMsg = 'Import failed';
    try { const errObj = await res.json(); errMsg = errObj.error || errMsg; } catch(e) {}
    throw new Error(errMsg);
  }
  const payload = await res.json();
  
  // Convert base64 file back to ArrayBuffer
  const binString = atob(payload.fileBase64);
  const bytes = new Uint8Array(binString.length);
  for (let i = 0; i < binString.length; i++) {
    bytes[i] = binString.charCodeAt(i);
  }
  
  const id = `book_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const meta: BookMeta = {
    id,
    title: bookTitle,
    author: bookAuthor,
    coverColor: colorForTitle(bookTitle),
    addedAt: Date.now(),
    size: bytes.byteLength,
    isParallel,
    coverBase64: payload.coverBase64
  };
  
  await saveBookLocally(meta, bytes.buffer);
  return meta;
}

export async function getBookData(id: string): Promise<ArrayBuffer> {
  const buf = await getBookFileData(id);
  if (!buf) throw new Error("Local book file missing");
  return buf;
}

export async function deleteBook(id: string): Promise<void> {
  await removeBookLocally(id);
}

// ── Public Library Search API ───────────────────────────────────────────
export interface PublicBook {
  source_id: string;
  title: string;
  author: string;
  language: string;
  language_label: string;
  description: string;
  epub_url: string;
  source: 'gutenberg' | 'wikisource';
}

export async function searchPublicLibraries(query: string, languages: string = 'grc'): Promise<PublicBook[]> {
  if (!query || query.trim().length === 0) return [];
  
  if (languages === 'grc') {
     let aiRes = null;
     try {
       const raw = await fetch('/api/ai/search', {
         method: 'POST', headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ query })
       });
       if (raw.ok) aiRes = await raw.json();
     } catch(e) {}
     
     const OFFLINE_GREEK_MAP: Record<string, string[]> = {
         'protagoras': ['Πρωταγόρας', 'Πλάτων/Πρωταγόρας', 'Πλάτωνος Πρωταγόρας'],
         'plato protagoras': ['Πρωταγόρας', 'Πλάτων/Πρωταγόρας'],
         'republic': ['Πολιτεία', 'Πλάτων/Πολιτεία'],
         'médée': ['Μήδεια', 'Ευριπίδης/Μήδεια'],
         'medee': ['Μήδεια', 'Ευριπίδης/Μήδεια'],
         'medea': ['Μήδεια', 'Ευριπίδης/Μήδεια'],
         'hippolyte': ['Ιππόλυτος'],
         'bible': ['Παλαιά Διαθήκη', 'Καινή Διαθήκη'],
         'la bible': ['Παλαιά Διαθήκη', 'Καινή Διαθήκη'],
         'politique de aristote': ['Αριστοτέλης/Πολιτικά', 'Πολιτικά'],
         'aristote politique': ['Αριστοτέλης/Πολιτικά', 'Πολιτικά'],
         'lucien de samosate': ['Λουκιανός'],
         'lucien': ['Λουκιανός'],
         'plato republic': ['Πολιτεία', 'Πλάτων/Πολιτεία'],
         'iliad': ['Ιλιάς', 'Ομήρου Ιλιάς', 'Ἰλιάς'],
         'homer iliad': ['Ιλιάς', 'Ομήρου Ιλιάς'],
         'odyssey': ['Οδύσσεια', 'Ομήρου Οδύσσεια', 'Ὀδύσσεια'],
         'symposium': ['Συμπόσιον', 'Πλάτων/Συμπόσιον'],
         'apology': ['Ἀπολογία Σωκράτους', 'Πλάτων/Ἀπολογία Σωκράτους'],
     };
     
     const defaultGt = [query];
     const lowerQ = query.toLowerCase().trim();
     let defaultWs = [query];
     for (const [key, vals] of Object.entries(OFFLINE_GREEK_MAP)) {
         if (lowerQ.includes(key)) { defaultWs = vals; break; }
     }
     
     const wsQueries = (aiRes && aiRes.wikisource_queries?.length > 0) ? aiRes.wikisource_queries : defaultWs;
     const gtQueries = (aiRes && aiRes.gutenberg_queries?.length > 0) ? aiRes.gutenberg_queries : defaultGt;
     
     const results: PublicBook[] = [];
     const seenTitles = new Set<string>();
     
     const promises = [];
     for (const q of wsQueries) {
        promises.push(fetch(`/api/proxy/wikisource?search=${encodeURIComponent(q)}`).then(r => r.ok ? r.json() : null));
     }
     for (const q of gtQueries) {
        promises.push(fetch(`/api/proxy/gutenberg?search=${encodeURIComponent(q)}&languages=grc`).then(r => r.ok ? r.json() : null));
     }
     const responses = await Promise.allSettled(promises);
     
     for (const res of responses) {
       if (res.status !== 'fulfilled' || !res.value) continue;
       const v = res.value;
       
       if (v.query && v.query.search) {
         for (const item of v.query.search) {
            const t = item.title.toLowerCase();
            if (!seenTitles.has(t)) {
              seenTitles.add(t);
              results.push({
                source_id: `ws-${item.pageid}`,
                title: item.title,
                author: 'Wikisource',
                language: 'grc',
                language_label: 'Wikisource',
                description: (item.snippet || '').replace(/<[^>]+>/g, '').slice(0, 80),
                epub_url: `https://ws-export.wmcloud.org/tool/book.php?lang=el&format=epub&page=${encodeURIComponent(item.title)}`,
                source: 'wikisource',
              });
            }
         }
       } else if (v.results) {
         for (const book of v.results) {
           const t = (book.title || '').toLowerCase();
           if (!seenTitles.has(t)) {
             seenTitles.add(t);
             const epubUrl = book.formats?.['application/epub+zip'] || `https://www.gutenberg.org/ebooks/${book.id}.epub3.images`;
             results.push({
               source_id: `gt-${book.id}`,
               title: book.title || 'Untitled',
               author: book.authors?.[0]?.name || 'Auteur Inconnu',
               language: book.languages?.[0] || 'grc',
               language_label: 'Gutenberg',
               description: book.subjects ? book.subjects.slice(0, 2).join(' \u2022 ') : '',
               epub_url: epubUrl,
               source: 'gutenberg',
             });
           }
         }
       }
     }
     
     return results;
  } else {
     const params = new URLSearchParams();
     params.append('search', query);
     if (languages !== 'all') params.append('languages', languages);

     const res = await fetch(`/api/proxy/gutenberg?${params.toString()}`);
     if (!res.ok) throw new Error('Failed to search Gutenberg');
     
     const data = await res.json();
     const results = data.results || [];
     
     return results.map((book: any) => {
       const epubUrl = book.formats?.['application/epub+zip'] || `https://www.gutenberg.org/ebooks/${book.id}.epub3.images`;
       return {
         source_id: `gt-${book.id}`,
         title: book.title || 'Untitled',
         author: book.authors?.[0]?.name || 'Auteur Inconnu',
         language: book.languages?.[0] || 'Unknown',
         language_label: 'Gutenberg',
         description: book.subjects ? book.subjects.slice(0, 2).join(' \u2022 ') : '',
         epub_url: epubUrl,
         source: 'gutenberg',
       };
     });
  }
}

export async function matchParallelTranslation(title: string, author: string): Promise<PublicBook[]> {
  try {
     const aiRes = await fetch('/api/ai/match-translation', {
       method: 'POST', headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ title, author })
     });
     if (!aiRes.ok) return [];
     const data = await aiRes.json();
     const queries = data.queries || [];
     
     const results: PublicBook[] = [];
     const seen = new Set<string>();
     
     for (const q of queries) {
       const [en, fr] = await Promise.all([
         fetch(`/api/proxy/gutenberg?search=${encodeURIComponent(q)}&languages=en`).then(r => r.ok ? r.json() : null),
         fetch(`/api/proxy/gutenberg?search=${encodeURIComponent(q)}&languages=fr`).then(r => r.ok ? r.json() : null)
       ]);
       
       const process = (res: any) => {
         if (res && res.results) {
           for (const book of res.results) {
             if (!seen.has(book.id)) {
               seen.add(book.id);
               results.push({
                 source_id: `gt-${book.id}`,
                 title: book.title || 'Untitled',
                 author: book.authors?.[0]?.name || 'Auteur Inconnu',
                 language: book.languages?.[0] || 'en',
                 language_label: 'Traduction',
                 description: book.subjects ? book.subjects.slice(0, 2).join(' \u2022 ') : '',
                 epub_url: book.formats?.['application/epub+zip'] || `https://www.gutenberg.org/ebooks/${book.id}.epub3.images`,
                 source: 'gutenberg',
               });
             }
           }
         }
       };
       process(en);
       process(fr);
     }
     
     return results;
   } catch (e) {
      console.error(e);
      return [];
   }
}

export async function updateLastRead(id: string): Promise<void> {
  await updateBookLastReadAt(id);
}

export async function saveReadingProgress(bookId: string, location: string): Promise<void> {
  await saveProgress(bookId, location);
}

export async function getReadingProgress(bookId: string): Promise<ReadingProgress | undefined> {
  return getProgress(bookId);
}

export async function toggleBookmark(bookId: string): Promise<boolean> {
  return toggleBookmarkDB(bookId);
}
