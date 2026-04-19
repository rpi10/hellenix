export interface PerseusDef {
  lemmaId: string;
  shortDef: string;
  lsjDoc: string | null;
  mlDoc: string | null;
}

/**
 * Fetch definitions and document keys from Perseus morphology page via proxy
 */
export async function fetchPerseusDefs(word: string): Promise<PerseusDef[]> {
  if (!word || word.length < 2) return [];
  try {
    const res = await fetch(`/api/proxy/perseus-morph?word=${encodeURIComponent(word)}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.definitions || [];
  } catch {
    return [];
  }
}

/**
 * Fetch the full HTML entry from Perseus using the docKey extracted from fetchPerseusDefs
 */
export async function fetchPerseusEntry(docKey: string): Promise<string | null> {
  if (!docKey) return null;
  try {
    const res = await fetch(`/api/proxy/perseus-lexicon?doc=${encodeURIComponent(docKey)}`);
    if (!res.ok) return null;
    const html = await res.text();
    return html && html.length > 20 ? html : null;
  } catch {
    return null;
  }
}

export function logeionUrl(lemma: string): string {
  return `https://logeion.uchicago.edu/${encodeURIComponent(lemma)}`;
}

export function perseusUrl(lemma: string): string {
  return `https://www.perseus.tufts.edu/hopper/morph?l=${encodeURIComponent(lemma)}&la=greek`;
}
