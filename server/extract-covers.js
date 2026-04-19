import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BOOKS_DIR = path.join(__dirname, 'books');
const META_FILE = path.join(__dirname, 'books-meta.json');

const meta = JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
const imageExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
let extracted = 0;

for (const book of meta) {
  const epubPath = path.join(BOOKS_DIR, `${book.id}.epub`);
  if (!fs.existsSync(epubPath)) continue;
  try {
    const zip = new AdmZip(epubPath);
    const entries = zip.getEntries();
    let coverEntry = null;

    // Try name-based
    for (const pat of [/cover/i, /poster/i, /front/i]) {
      coverEntry = entries.find(e => pat.test(e.entryName) && imageExts.some(ext => e.entryName.toLowerCase().endsWith(ext)));
      if (coverEntry) break;
    }

    // Try OPF-based
    if (!coverEntry) {
      const opf = entries.find(e => e.entryName.endsWith('.opf'));
      if (opf) {
        const text = opf.getData().toString('utf8');
        const cm = text.match(/name="cover"\s+content="([^"]+)"/i);
        if (cm) {
          const cid = cm[1];
          const hr = text.match(new RegExp(`id="${cid}"[^>]*href="([^"]+)"`, 'i'))
                  || text.match(new RegExp(`href="([^"]+)"[^>]*id="${cid}"`, 'i'));
          if (hr) {
            coverEntry = entries.find(e => e.entryName.endsWith(hr[1]));
          }
        }
      }
    }

    // Fallback: first image
    if (!coverEntry) {
      coverEntry = entries.find(e => imageExts.some(ext => e.entryName.toLowerCase().endsWith(ext)));
    }

    if (coverEntry) {
      const ext = path.extname(coverEntry.entryName).toLowerCase() || '.jpg';
      fs.writeFileSync(path.join(BOOKS_DIR, `${book.id}.cover${ext}`), coverEntry.getData());
      book.hasCover = true;
      book.coverExt = ext;
      extracted++;
      console.log(`  OK: ${book.title}`);
    }
  } catch (err) {
    console.error(`  FAIL: ${book.id}`, err.message);
  }
}

fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2));
console.log(`\nExtracted ${extracted}/${meta.length} covers.`);
