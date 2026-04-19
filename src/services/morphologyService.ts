export interface MorphologyData {
  lemma: string;
  partOfSpeech: string;
  declension?: string;
  gender?: string;
  case?: string;
  number?: string;
  tense?: string;
  mood?: string;
  person?: string;
  stem?: string;
}

const morphCache = new Map<string, MorphologyData[]>();

export async function fetchMorphology(word: string): Promise<MorphologyData[]> {
  const cleanWord = word.replace(/[.,;!?'"()\[\]<>«»·\d\s]/g, '').trim();
  if (!cleanWord || cleanWord.length < 2) return [];

  if (morphCache.has(cleanWord)) return morphCache.get(cleanWord)!;

  try {
    // Route through our backend proxy — no CORS
    const res = await fetch(`/api/proxy/morphology?word=${encodeURIComponent(cleanWord)}`);
    if (!res.ok) return [];
    const data = await res.json();

    const body = data?.RDF?.Annotation?.Body;
    if (!body?.rest?.entry) return [];

    const entries = Array.isArray(body.rest.entry) ? body.rest.entry : [body.rest.entry];
    const results: MorphologyData[] = entries.map((entry: any) => {
      const dict = entry.dict ?? {};
      const infl = Array.isArray(entry.infl) ? entry.infl[0] : (entry.infl ?? {});
      return {
        lemma: dict?.hdwd?.['$'] ?? cleanWord,
        partOfSpeech: dict?.pofs?.['$'] ?? 'unknown',
        declension: dict?.decl?.['$'],
        gender: dict?.gend?.['$'],
        case: infl?.case?.['$'],
        number: infl?.num?.['$'],
        tense: infl?.tense?.['$'],
        mood: infl?.mood?.['$'],
        person: infl?.pers?.['$'],
        stem: infl?.term?.stem?.['$'],
      };
    });

    morphCache.set(cleanWord, results);
    return results;
  } catch {
    return [];
  }
}
