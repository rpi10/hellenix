import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface BookMetaDB {
  id: string;
  title: string;
  author: string;
  coverColor: string;
  addedAt: number;
  lastReadAt?: number;
  size: number;
  isParallel?: boolean;
  coverBase64?: string;
}

export interface ReadingProgress {
  bookId: string;
  location: string;
  isBookmarked: boolean;
  updatedAt: number;
}

export interface HellenixDB extends DBSchema {
  books_meta: {
    key: string;
    value: BookMetaDB;
    indexes: { 'by-added': number, 'by-last-read': number };
  };
  books_files: {
    key: string;
    value: ArrayBuffer;
  };
  reading_progress: {
    key: string;
    value: ReadingProgress;
  };
}

let dbPromise: Promise<IDBPDatabase<HellenixDB>> | null = null;

export function getHellenixDB() {
  if (!dbPromise) {
    dbPromise = openDB<HellenixDB>('hellenix_db', 2, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        if (oldVersion < 1) {
          const metaStore = db.createObjectStore('books_meta', { keyPath: 'id' });
          metaStore.createIndex('by-added', 'addedAt');
          db.createObjectStore('books_files');
        }
        if (oldVersion < 2) {
          const metaStore = transaction.objectStore('books_meta');
          if (!metaStore.indexNames.contains('by-last-read')) {
            metaStore.createIndex('by-last-read', 'lastReadAt');
          }
          if (!db.objectStoreNames.contains('reading_progress')) {
            db.createObjectStore('reading_progress', { keyPath: 'bookId' });
          }
        }
      },
    });
  }
  return dbPromise;
}

export async function saveBookLocally(meta: BookMetaDB, fileData: ArrayBuffer) {
  const db = await getHellenixDB();
  const tx = db.transaction(['books_meta', 'books_files'], 'readwrite');
  await tx.objectStore('books_meta').put(meta);
  await tx.objectStore('books_files').put(fileData, meta.id);
  await tx.done;
}

export async function getBookFileData(id: string): Promise<ArrayBuffer | undefined> {
  const db = await getHellenixDB();
  return db.get('books_files', id);
}

export async function getAllBookMeta(): Promise<BookMetaDB[]> {
  const db = await getHellenixDB();
  const books = await db.getAll('books_meta');
  // Sort manually by lastReadAt (desc) or addedAt (desc)
  return books.sort((a, b) => {
    const timeA = a.lastReadAt || a.addedAt;
    const timeB = b.lastReadAt || b.addedAt;
    return timeB - timeA;
  });
}

export async function updateBookLastReadAt(id: string) {
  const db = await getHellenixDB();
  const book = await db.get('books_meta', id);
  if (book) {
    book.lastReadAt = Date.now();
    await db.put('books_meta', book);
  }
}

export async function getProgress(bookId: string): Promise<ReadingProgress | undefined> {
  const db = await getHellenixDB();
  return db.get('reading_progress', bookId);
}

export async function saveProgress(bookId: string, location: string) {
  const db = await getHellenixDB();
  const existing = await db.get('reading_progress', bookId);
  const progress: ReadingProgress = {
    bookId,
    location,
    isBookmarked: existing?.isBookmarked || false,
    updatedAt: Date.now()
  };
  await db.put('reading_progress', progress);
}

export async function toggleBookmarkDB(bookId: string) {
  const db = await getHellenixDB();
  const existing = await db.get('reading_progress', bookId);
  const isBookmarked = !existing?.isBookmarked;
  const progress: ReadingProgress = {
    bookId,
    location: existing?.location || '',
    isBookmarked,
    updatedAt: Date.now()
  };
  await db.put('reading_progress', progress);
  return isBookmarked;
}

export async function removeBookLocally(id: string) {
  const db = await getHellenixDB();
  const tx = db.transaction(['books_meta', 'books_files', 'reading_progress'], 'readwrite');
  await tx.objectStore('books_meta').delete(id);
  await tx.objectStore('books_files').delete(id);
  await tx.objectStore('reading_progress').delete(id);
  await tx.done;
}
