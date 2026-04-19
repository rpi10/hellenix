// Greek Reader — Express backend
// Serves EPUBs from disk and proxies dictionary APIs via Perseus (Tufts)

import express from 'express';
import multer from 'multer';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import Groq from 'groq-sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;

const ai = new Groq({ apiKey: process.env.GROQ_API_KEY || '' });

// ── Storage ────────────────────────────────────────────────────────────────
const CACHE_FILE = path.join(__dirname, 'def-cache.json');   // persistent definition cache

if (!fs.existsSync(CACHE_FILE)) fs.writeFileSync(CACHE_FILE, '{}',  'utf8');

let defCache = {};
try { defCache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch {}
function saveDefCache() { fs.writeFileSync(CACHE_FILE, JSON.stringify(defCache), 'utf8'); }

// ── Middleware ─────────────────────────────────────────────────────────────
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '200mb' }));

const PALETTE = [
  'linear-gradient(135deg, #1e3a5f, #2d6a9f)',
  'linear-gradient(135deg, #3d1c3e, #8b4596)',
  'linear-gradient(135deg, #1c3c1c, #3a7d44)',
  'linear-gradient(135deg, #4a1c1c, #9e3a3a)',
  'linear-gradient(135deg, #1c2e4a, #2e6b8a)',
  'linear-gradient(135deg, #3a2a0a, #8a6a2a)',
  'linear-gradient(135deg, #1a1a3a, #4a4aaa)',
  'linear-gradient(135deg, #3a1a2a, #9a3a6a)',
];
function colorForTitle(t) { let h=0; for(let i=0;i<t.length;i++) h=(h*31+t.charCodeAt(i))&0xfffffff; return PALETTE[h%PALETTE.length]; }

// ── Cover extraction from EPUB (RAM Buffer) ──────────────────────────────────────
function extractCoverBase64(zip) {
  try {
    const entries = zip.getEntries();
    const coverPatterns = [/cover/i, /poster/i, /title/i, /front/i];
    const imageExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    
    let coverEntry = null;
    for (const pattern of coverPatterns) {
      coverEntry = entries.find(e => 
        pattern.test(e.entryName) && imageExts.some(ext => e.entryName.toLowerCase().endsWith(ext))
      );
      if (coverEntry) break;
    }
    
    if (!coverEntry) {
      const opfEntry = entries.find(e => e.entryName.endsWith('.opf'));
      if (opfEntry) {
        const opfText = opfEntry.getData().toString('utf8');
        const coverIdMatch = opfText.match(/name="cover"\s+content="([^"]+)"/i);
        if (coverIdMatch) {
           const coverId = coverIdMatch[1];
           const hrefMatch = opfText.match(new RegExp(`id="${coverId}"[^>]*href="([^"]+)"`, 'i'))
             || opfText.match(new RegExp(`href="([^"]+)"[^>]*id="${coverId}"`, 'i'));
           if (hrefMatch) {
             const coverHref = hrefMatch[1];
             const opfDir = path.dirname(opfEntry.entryName);
             const fullPath = opfDir ? `${opfDir}/${coverHref}` : coverHref;
             const candidate = entries.find(e => e.entryName === fullPath || e.entryName.endsWith(coverHref));
             if (candidate && imageExts.some(ext => candidate.entryName.toLowerCase().endsWith(ext))) {
                coverEntry = candidate;
             }
           }
        }
      }
    }
    
    if (!coverEntry) {
      coverEntry = entries.find(e => imageExts.some(ext => e.entryName.toLowerCase().endsWith(ext)));
    }
    
    if (coverEntry) {
      const ext = path.extname(coverEntry.entryName).toLowerCase() || '.jpg';
      const mimeMap = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };
      const mime = mimeMap[ext] || 'image/jpeg';
      const buf = coverEntry.getData();
      return `data:${mime};base64,${buf.toString('base64')}`;
    }
  } catch (err) {}
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
});

// ── Parse Upload (Client provides file, we parse and return meta instantly) ──
app.post('/api/ai/parse-epub-upload', upload.single('epub'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file' });
  let title  = (req.body.title  || req.file.originalname.replace(/\.epub$/i,'').replace(/[-_]/g,' ')).trim();
  let author = (req.body.author || 'Auteur inconnu').trim();
  
  let coverBase64 = null;
  
  try {
    const zip = new AdmZip(req.file.buffer);
    coverBase64 = extractCoverBase64(zip);
    
    const entries = zip.getEntries();
    let sampleText = "";
    const opf = entries.find(e => e.entryName.endsWith('.opf'));
    let contentBasePath = '';
    if (opf) {
       contentBasePath = path.dirname(opf.entryName);
       if (contentBasePath === '.') contentBasePath = '';
       else contentBasePath += '/';
       const opfText = opf.getData().toString('utf8');
       const spineMatch = opfText.match(/<spine[^>]*>([\s\S]*?)<\/spine>/);
       // Try finding the first readable content
       if (spineMatch) {
         let idrefs = [];
         let m;
         const idrefRe = /<itemref[^>]+idref="([^"]+)"/g;
         while ((m = idrefRe.exec(spineMatch[1])) !== null) { idrefs.push(m[1]); }
         for (let idref of idrefs.slice(0, 3)) {
            const manifestMatch = opfText.match(new RegExp(`<item[^>]+id="${idref}"[^>]*href="([^"]+)"`));
            if (manifestMatch) {
               const href = manifestMatch[1];
               const entry = entries.find(e => e.entryName === contentBasePath + href || e.entryName.endsWith(href));
               if (entry) sampleText += entry.getData().toString('utf8').substring(0, 2000) + "\n\n";
            }
         }
       }
    }
    
    if (!sampleText) {
      const xhtmls = entries.filter(e => e.entryName.endsWith('.xhtml') || e.entryName.endsWith('.html'));
      if (xhtmls.length > 0) sampleText += xhtmls[0].getData().toString('utf8').substring(0, 1500);
    }
    
    if (sampleText) {
      const prompt = `Extract the title and author from the following EPUB internal file snippet. 
The text might be messy HTML or XML.
Return a valid JSON object strictly with {"title": "string", "author": "string"}. Be as clean and formatting-free as possible.
If it's a Greek text, output the original Greek name if evident. 
Snippet:
${sampleText.slice(0, 4000)}`;
      const response = await ai.chat.completions.create({
        messages: [{ role: 'user', content: prompt }],
        model: 'llama-3.3-70b-versatile',
        response_format: { type: "json_object" }
      });
      const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
      if (parsed.title) title = parsed.title;
      if (parsed.author) author = parsed.author;
    }
  } catch (err) {
    console.error("AI Upload Parse failed:", err.message);
  }

  res.json({ title, author, coverBase64, coverColor: colorForTitle(title) });
});

// ── Proxy URL Import ───────────────────────────────────────────────────────
// Given a URL, fethes the EPUB stream to bypass CORS, unzips in RAM, gets cover/meta, returns full object array buffer base64
app.post('/api/proxy/fetch-epub', async (req, res) => {
  const { url, source, author } = req.body;
  if (!url) return res.status(400).json({ error: 'url required' });
  
  const bookAuthor = (author || 'Auteur inconnu').trim();

  try {
    const response = await fetch(url, { headers: { 'User-Agent': 'GreekReader/1.0' }, redirect: 'follow' });
    if (!response.ok) return res.status(502).json({ error: `Remote returned ${response.status}` });
    
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    
    let coverBase64 = null;
    try {
      const zip = new AdmZip(buffer);
      coverBase64 = extractCoverBase64(zip);
    } catch(err) { console.error("Zip parse fail:", err.message) }
    
    // Wikipedia fallback cover for wikisource
    if (!coverBase64 && source === 'wikisource' && bookAuthor && bookAuthor !== 'Wikisource' && bookAuthor !== 'Auteur Inconnu') {
      try {
         const wikiUrl = `https://el.wikipedia.org/w/api.php?action=query&prop=pageimages&titles=${encodeURIComponent(bookAuthor)}&pithumbsize=600&format=json&origin=*`;
         const wRes = await fetch(wikiUrl);
         const wData = await wRes.json();
         const pages = Object.values(wData.query?.pages || {});
         if (pages[0] && pages[0].thumbnail) {
             const imgUrl = pages[0].thumbnail.source;
             const imgRes = await fetch(imgUrl);
             if (imgRes.ok) {
                 const bb = Buffer.from(await imgRes.arrayBuffer());
                 coverBase64 = `data:image/jpeg;base64,${bb.toString('base64')}`;
             }
         }
      } catch(e) { }
    }

    res.json({
      coverBase64,
      fileBase64: buffer.toString('base64')
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// ── Dictionary proxies — Perseus Tufts (server-side fetch, no CORS) ────────

// Helper: convert Unicode Greek to Perseus beta-code-ish query
// Perseus morph endpoint accepts Unicode directly when passed as-is in the URL
// We use the word as-is and let Perseus handle Unicode.

const PERSEUS_BASE = 'https://www.perseus.tufts.edu/hopper';
const FETCH_HEADERS = { 'User-Agent': 'GreekReader/1.0 (educational)', 'Accept-Language': 'en-US,en' };

// GET /api/proxy/morphology?word=X
// Forward to Perseids morpheus (still working)
app.get('/api/proxy/morphology', async (req, res) => {
  const { word } = req.query;
  if (!word) return res.status(400).json({ error: 'word required' });
  const cacheKey = `morph:${word}`;
  if (defCache[cacheKey]) return res.json(defCache[cacheKey]);
  try {
    const url = `https://morph.perseids.org/analysis/word?lang=grc&engine=morpheusgrc&word=${encodeURIComponent(word)}`;
    const r = await fetch(url, { headers: { ...FETCH_HEADERS, Accept: 'application/json' } });
    const data = await r.json();
    defCache[cacheKey] = data;
    saveDefCache();
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
});

// GET /api/proxy/perseus-morph?word=X
// Parses the Perseus morph HTML page — extracts short definition AND lexicon entry keys
app.get('/api/proxy/perseus-morph', async (req, res) => {
  const { word } = req.query;
  if (!word) return res.status(400).json({ error: 'word required' });

  const cacheKey = `perseus-morph:${word}`;
  if (defCache[cacheKey]) return res.json(defCache[cacheKey]);

  try {
    const url = `${PERSEUS_BASE}/morph?l=${encodeURIComponent(word)}&la=greek`;
    const r = await fetch(url, { headers: FETCH_HEADERS });
    if (!r.ok) return res.json({ definitions: [] });
    const html = await r.text();

    // Extract all lemma blocks. Each has: lemma id, short definition, form table
    const results = [];

    // Match lemma blocks
    const lemmaRe = /<div class="lemma" id="([^"]+)">([\s\S]*?)<\/div>\s*(?=<div class="lemma"|<p class="word_freq"|<\/div>\s*<br)/g;
    let lm;
    while ((lm = lemmaRe.exec(html)) !== null) {
      const lemmaId = lm[1]; // e.g. "lo/gos"
      const block   = lm[2];

      // Short def
      const defMatch = block.match(/<span class="lemma_definition">\s*([\s\S]*?)\s*<\/span>/);
      const shortDef = defMatch ? defMatch[1].replace(/\s+/g, ' ').trim() : '';

      // Lexicon entry doc keys
      const lsjMatch = block.match(/'doc':'(Perseus:text:1999\.04\.0057:entry=[^']+)'/);
      const mlMatch  = block.match(/'doc':'(Perseus:text:1999\.04\.0058:entry=[^']+)'/);

      results.push({ lemmaId, shortDef, lsjDoc: lsjMatch?.[1] || null, mlDoc: mlMatch?.[1] || null });
    }

    const payload = { definitions: results };
    defCache[cacheKey] = payload;
    saveDefCache();
    res.json(payload);
  } catch (err) {
    res.status(502).json({ error: String(err) });
  }
});

// GET /api/proxy/perseus-lexicon?doc=Perseus:text:1999.04.0057:entry=lo/gos
// Fetches the full lexicon HTML entry from Perseus (async lexicon text endpoint)
app.get('/api/proxy/perseus-lexicon', async (req, res) => {
  const { doc } = req.query;
  if (!doc) return res.status(400).json({ error: 'doc required' });

  const cacheKey = `lex:${doc}`;
  if (defCache[cacheKey]) { res.setHeader('Content-Type','text/html'); return res.send(defCache[cacheKey]); }

  try {
    // Perseus serves lexicon entries at /hopper/text?doc=...
    const url = `${PERSEUS_BASE}/text?doc=${encodeURIComponent(doc)}`;
    const r = await fetch(url, { headers: FETCH_HEADERS });
    if (!r.ok) return res.status(502).send('');
    const html = await r.text();

    // Extract just the entry content (inside #text or .entry_body or .text_container)
    let content = '';
    const bodyMatch = html.match(/<div[^>]+id="text"[^>]*>([\s\S]*?)<\/div>\s*(?=<div|<\/div>)/);
    if (bodyMatch) {
      content = bodyMatch[1];
    } else {
      // Broader fallback: grab <div class="entry_body"> or similar
      const fallback = html.match(/<div class="[^"]*text[^"]*">([\s\S]*?)<\/div>/);
      content = fallback ? fallback[1] : '<p style="opacity:0.5">Entrée non disponible.</p>';
    }

    // Fix relative links so they don't break in our popup
    content = content.replace(/href="\/hopper\//g, `href="${PERSEUS_BASE}/`);

    defCache[cacheKey] = content;
    saveDefCache();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(content);
  } catch (err) {
    res.status(502).send('');
  }
});

// POST /api/proxy/translate
// Free Google translate proxy
app.post('/api/proxy/translate', async (req, res) => {
  const { text, targetLang = 'fr' } = req.body;
  if (!text) return res.status(400).json({ error: 'text required' });

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=el&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json'
      }
    });
    
    if (!r.ok) {
        throw new Error(`Google Translate blocked the request or failed with status ${r.status}`);
    }
    const raw = await r.text();
    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        throw new Error("Translation failed: received an HTML captcha or ban from Google instead of JSON.");
    }
    
    // Google translate returns an array of arrays representing sentence fragments.
    let translatedText = '';
    if (data && data[0]) {
      data[0].forEach(fragment => {
        if (fragment[0]) translatedText += fragment[0];
      });
    }
    
    res.json({ translatedText });
  } catch (err) {
    console.error("Translation ERROR proxy:", err);
    res.status(502).json({ error: String(err) });
  }
});

// GET /api/proxy/gutenberg
app.get('/api/proxy/gutenberg', async (req, res) => {
  const { search, languages, topic } = req.query;
  
  if (!search && !topic) return res.status(400).json({ error: 'search or topic required' });

  try {
    let url = 'https://gutendex.com/books?';
    const params = new URLSearchParams();
    if (search) params.append('search', String(search));
    if (topic) params.append('topic', String(topic));
    if (languages) params.append('languages', String(languages));

    const response = await fetch(url + params.toString(), {
      headers: { 'Content-Type': 'application/json' }
    });

    if (!response.ok) {
      return res.status(response.status).json({ error: `Gutenberg API error: ${response.statusText}` });
    }

    const data = await response.json();
    res.json(data);
  } catch (err) {
    console.error("Gutenberg Proxy ERROR:", err);
    res.status(502).json({ error: String(err) });
  }
});

// GET /api/proxy/wikisource
app.get('/api/proxy/wikisource', async (req, res) => {
  const { search } = req.query;
  if (!search) return res.status(400).json({ error: 'search required' });

  try {
    const url = `https://el.wikisource.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(search)}&utf8=&format=json&origin=*`;
    const response = await fetch(url);

    if (!response.ok) {
      return res.status(response.status).json({ error: `Wikisource API error: ${response.statusText}` });
    }

    const data = await response.json();
    res.json(data);
  } catch (err) {
    console.error("Wikisource Proxy ERROR:", err);
    res.status(502).json({ error: String(err) });
  }
});

// ── AI Endpoints ──────────────────────────────────────────────────────────

app.post('/api/ai/search', async (req, res) => {
  const { query } = req.body;
  if (!query) return res.status(400).json({ error: 'query required' });
  try {
    const prompt = `You are an expert Hellenist. The user is searching for a classical text.
User query: "${query}"

Return a valid JSON object strictly adhering to this structure:
{
  "wikisource_queries": ["Original Greek Title (Greek letters)"],
  "gutenberg_queries": ["English Author Name + English Title"]
}

IMPORTANT HINTS for specific queries to use in wikisource_queries:
- "protagoras" MUST map to "Πρωταγόρας" and "Πλάτων/Πρωταγόρας"
- "médée" or "medea" MUST map to "Μήδεια" and "Ευριπίδης/Μήδεια"
- "hippolyte" MUST map to "Ιππόλυτος"
- "la bible" or "bible" MUST map to "Παλαιά Διαθήκη" and "Καινή Διαθήκη"
- "la politique de aristote" MUST map to "Αριστοτέλης/Πολιτικά"
- "lucien de samosate" MUST map to "Λουκιανός"

Example for "platons republic":
{
  "wikisource_queries": ["Πολιτεία", "Πλάτων/Πολιτεία"],
  "gutenberg_queries": ["Plato Republic"]
}
Do not include any other markdown or text.`;
    
    const response = await ai.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      model: 'llama-3.3-70b-versatile',
      response_format: { type: "json_object" }
    });
    
    const text = response.choices[0]?.message?.content || "{}";
    const parsed = JSON.parse(text);
    res.json({ 
       wikisource_queries: Array.isArray(parsed.wikisource_queries) ? parsed.wikisource_queries : [query],
       gutenberg_queries: Array.isArray(parsed.gutenberg_queries) ? parsed.gutenberg_queries : [query]
    });
  } catch (err) {
    console.error("AI Search Error:", err);
    res.status(500).json({ error: String(err) });
  }
});



app.post('/api/ai/match-translation', async (req, res) => {
  const { title, author } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  try {
    const prompt = `I am building an automatic parallel-text reader for ancient Greek classics.
The user is currently reading the original text of:
Title: "${title}"
Author: "${author}"

What are highly effective search keywords I can immediately feed into the Project Gutenberg API (Gutendex) search endpoint to find the best ENGLISH or FRENCH translation of this exact work? 
Provide 1 to 3 search strings (strings can include author and title translated).
Return ONLY a JSON array of strings. Do not include markdown.
Example output: ["Plato Republic", "Platon République", "Republic Jowett"]`;

    const response = await ai.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      model: 'llama-3.3-70b-versatile',
    });
    
    // Attempt parsing array from plaintext
    const text = response.choices[0]?.message?.content || "[]";
    const start = text.indexOf('['); const end = text.lastIndexOf(']');
    const rawArr = start !== -1 ? text.substring(start, end+1) : "[]";
    res.json({ queries: JSON.parse(rawArr) });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/ai/recommend', async (req, res) => {
  const { history } = req.body; // e.g. ["Homer Iliad", "Plato Republic"]
  try {
    const prompt = `You are a recommendation engine for a prestigious Hellenistic library.
The user has recently interacted with these Ancient Greek works: ${JSON.stringify(history || [])}.
If empty, provide top foundational Greek works.
Suggest 5 classical Ancient Greek texts for them to read next. Provide their ORIGINAL Ancient Greek titles. 
Return ONLY a JSON array of objects with the schema:
{"title": "Greek Title", "author": "Greek/English Author", "reason": "Short 1-sentence reason why"}
Do not include markdown blocks.`;

    const response = await ai.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      model: 'llama-3.3-70b-versatile',
    });
    
    const text = response.choices[0]?.message?.content || "[]";
    const start = text.indexOf('['); const end = text.lastIndexOf(']');
    const rawArr = start !== -1 ? text.substring(start, end+1) : "[]";
    res.json({ recommendations: JSON.parse(rawArr) });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// ── Frontend Serve (Deployment) ──────────────────────────────────────────
const DIST_DIR = path.join(__dirname, '../dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.use((req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// ── Start ──────────────────────────────────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Hellenix API on http://0.0.0.0:${PORT}`);
  console.log(`   ${Object.keys(defCache).length} cached definitions loaded`);
});
