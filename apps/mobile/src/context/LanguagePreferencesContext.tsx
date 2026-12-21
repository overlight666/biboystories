import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { STORIES, type StoryLanguage } from '@/data/stories';

const ENABLED_LANGUAGES_KEY = 'biboystories.enabled_languages';

export const DEFAULT_LANGUAGES: StoryLanguage[] = ['English', 'Tagalog'];

export const LANGUAGE_LABELS: Record<StoryLanguage, string> = {
  English: 'English',
  Tagalog: 'Filipino (Tagalog)',
  Spanish: 'Spanish',
  Korean: 'Korean',
  Japanese: 'Japanese',
  Indonesian: 'Indonesian',
  Chinese: 'Chinese',
};

/** Languages that have at least one story, in catalog order. */
export const AVAILABLE_LANGUAGES: StoryLanguage[] = [...new Set(STORIES.map((story) => story.language))];

type LanguagePreferencesValue = {
  enabledLanguages: StoryLanguage[];
  toggleLanguage: (language: StoryLanguage) => void;
};

const LanguagePreferencesContext = createContext<LanguagePreferencesValue | null>(null);

export function LanguagePreferencesProvider({ children }: { children: ReactNode }) {
  const [enabledLanguages, setEnabledLanguages] = useState<StoryLanguage[]>(DEFAULT_LANGUAGES);

  useEffect(() => {
    void AsyncStorage.getItem(ENABLED_LANGUAGES_KEY).then((raw) => {
      if (!raw) {
        return;
      }
      try {
        const saved = (JSON.parse(raw) as string[]).filter((language): language is StoryLanguage =>
          AVAILABLE_LANGUAGES.includes(language as StoryLanguage),
        );
        if (saved.length > 0) {
          setEnabledLanguages(saved);
        }
      } catch {
        // Ignore corrupt preferences and keep the defaults.
      }
    });
  }, []);

  const toggleLanguage = useCallback((language: StoryLanguage) => {
    setEnabledLanguages((current) => {
      const enabled = current.includes(language);
      if (enabled && current.length === 1) {
        return current;
      }
      const next = enabled
        ? current.filter((item) => item !== language)
        : AVAILABLE_LANGUAGES.filter((item) => item === language || current.includes(item));
      void AsyncStorage.setItem(ENABLED_LANGUAGES_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const value = useMemo(() => ({ enabledLanguages, toggleLanguage }), [enabledLanguages, toggleLanguage]);

  return <LanguagePreferencesContext.Provider value={value}>{children}</LanguagePreferencesContext.Provider>;
}

export function useLanguagePreferences(): LanguagePreferencesValue {
  const value = useContext(LanguagePreferencesContext);
  if (!value) {
    throw new Error('useLanguagePreferences must be used within LanguagePreferencesProvider');
  }
  return value;
}
