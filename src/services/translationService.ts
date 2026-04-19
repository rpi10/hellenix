// Free translation service using our backend proxy

export async function translateText(text: string, lang = 'fr'): Promise<string> {
  if (!text || text.trim().length === 0) return '';
  try {
    const res = await fetch('/api/proxy/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, targetLang: lang }),
    });
    if (!res.ok) throw new Error('Translation API failed');
    const data = await res.json();
    return data.translatedText || '';
  } catch (err) {
    console.error(err);
    throw err;
  }
}
