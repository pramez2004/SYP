import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  THEME_IS_DARK,
  THEMES,
  ThemeColors,
  ThemeId,
} from '../constants/theme';

const THEME_STORAGE_KEY = '@chaadbaad_theme_id';

interface ThemeContextType {
  themeId: ThemeId;
  colors: ThemeColors;
  isDark: boolean;
  setThemeId: (themeId: ThemeId) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function isValidThemeId(value: string | null): value is ThemeId {
  return Boolean(value && value in THEMES);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeIdState] = useState<ThemeId>('crimson');

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((stored) => {
        if (mounted && isValidThemeId(stored)) {
          setThemeIdState(stored);
        }
      })
      .catch(() => {
        // Ignore storage read failure and keep default theme
      });
    return () => {
      mounted = false;
    };
  }, []);

  const setThemeId = useCallback((nextId: ThemeId) => {
    setThemeIdState(nextId);
    AsyncStorage.setItem(THEME_STORAGE_KEY, nextId).catch(() => {
      // Ignore storage write failure
    });
  }, []);

  const value = useMemo<ThemeContextType>(
    () => ({
      themeId,
      colors: THEMES[themeId],
      isDark: THEME_IS_DARK[themeId],
      setThemeId,
    }),
    [setThemeId, themeId],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
