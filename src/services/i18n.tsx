import React, { createContext, useContext, useState, useEffect } from 'react';

type Lang = 'fr' | 'en';

type Dictionaries = {
  [key in Lang]: {
    [key: string]: string;
  };
};

const dicts: Dictionaries = {
  fr: {
    'nav.back': 'Retour',
    'nav.open_epub': 'Ouvrir EPUB',
    'home.slogan': 'La première librairie bilingue en ligne',
    'home.subtitle': 'Recherchez, lisez et apprenez grâce à notre outil intelligent.',
    'home.search_placeholder': 'Platon, Homère, Iliade...',
    'home.ancient_greek': 'Grec ancien',
    'home.all_languages': 'Toutes langues',
    'home.my_collection': 'Ma collection',
    'home.recommendations': 'Recommandations pour vous',
    'home.search_results': 'Résultats pour',
    'home.searching': 'Recherche avec IA...',
    'home.empty': 'Bibliothèque vide',
    'home.empty_desc': 'Utilisez la barre de recherche pour trouver des textes grecs anciens.',
    'action.read': 'Lire',
    'action.compile': 'Télécharger',
    'action.add': 'Ajouter',
    'action.delete': 'Supprimer',
    'action.import': 'Import...',
    'reader.parallel': 'Texte parallèle',
    'reader.close': 'Fermer',
    'reader.loading': 'Chargement...',
    'reader.ai_match': 'Trouver avec l\'IA',
  },
  en: {
    'nav.back': 'Back',
    'nav.open_epub': 'Open EPUB',
    'home.slogan': 'The premier bilingual online library',
    'home.subtitle': 'Search, read, and learn with our smart platform.',
    'home.search_placeholder': 'Plato, Homer, Iliad...',
    'home.ancient_greek': 'Ancient Greek',
    'home.all_languages': 'All languages',
    'home.my_collection': 'My Collection',
    'home.recommendations': 'Recommended for you',
    'home.search_results': 'Results for',
    'home.searching': 'AI Searching...',
    'home.empty': 'Library is empty',
    'home.empty_desc': 'Use the search bar to find ancient Greek texts.',
    'action.read': 'Read',
    'action.compile': 'Download',
    'action.add': 'Add',
    'action.delete': 'Delete',
    'action.import': 'Importing...',
    'reader.parallel': 'Parallel Text',
    'reader.close': 'Close',
    'reader.loading': 'Loading...',
    'reader.ai_match': 'Find via AI',
  }
};

interface I18nContextProps {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextProps>({
  lang: 'fr',
  setLang: () => {},
  t: (k: string) => k,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('greek_lang') as Lang) || 'fr');

  useEffect(() => {
    localStorage.setItem('greek_lang', lang);
  }, [lang]);

  const t = (key: string) => dicts[lang][key] || key;

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export const useI18n = () => useContext(I18nContext);
