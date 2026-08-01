"use client";

import React, { createContext, useContext, useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  textScale: number;
  setTextScale: (scale: number) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<Theme>('light');
  const [textScale, setTextScaleState] = useState<number>(1);

  // Load from localStorage on mount
  useEffect(() => {
    const savedTheme = localStorage.getItem('radflow-theme') as Theme;
    const savedScale = localStorage.getItem('radflow-scale');
    
    if (savedTheme) setThemeState(savedTheme);
    if (savedScale) setTextScaleState(parseFloat(savedScale));
  }, []);

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
    localStorage.setItem('radflow-theme', newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
  };

  const setTextScale = (newScale: number) => {
    setTextScaleState(newScale);
    localStorage.setItem('radflow-scale', newScale.toString());
    document.documentElement.style.setProperty('--text-scale', newScale.toString());
  };

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  // Sync with DOM on first client render
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.setProperty('--text-scale', textScale.toString());
  }, [theme, textScale]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme, textScale, setTextScale }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
