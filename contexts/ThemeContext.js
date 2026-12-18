'use client';

import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

// Preset accent colors
export const accentColors = {
    gold: '#C9A24A', // default: emas, sama dengan aplikasi
    blue: '#3B82F6',
    purple: '#A855F7',
    green: '#10B981',
    orange: '#F97316',
    pink: '#EC4899',
    cyan: '#06B6D4'
};

// Hue OKLCH per pilihan warna. Seluruh palet (globals.css) diturunkan dari --brand-h,
// jadi memilih warna di Pengaturan mengubah warna seluruh aplikasi secara konsisten.
export const accentHues = {
    gold: null, // palet emas tetap (hex), bukan hasil hitungan hue — lihat globals.css
    blue: 258,
    purple: 295,
    green: 160,
    orange: 50,
    pink: 350,
    cyan: 215
};

// Dipertahankan untuk kompatibilitas komponen lama yang mengimpor accentGradients
export const accentGradients = Object.fromEntries(
    Object.keys(accentHues).map(k => [k, 'linear-gradient(135deg, var(--brand-600) 0%, var(--brand-500) 100%)'])
);

export function ThemeProvider({ children }) {
    const [theme, setTheme] = useState({
        mode: 'system', // Default to system
        glass: false,   // Glassmorphism effect
        accentColor: accentColors.gold,
        accentName: 'gold',
        version: 2
    });

    const [systemPreference, setSystemPreference] = useState('light');

    // Detect system preference
    useEffect(() => {
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

        const updateSystemPreference = (e) => {
            setSystemPreference(e.matches ? 'dark' : 'light');
        };

        // Set initial value
        setSystemPreference(mediaQuery.matches ? 'dark' : 'light');

        // Listen for changes
        mediaQuery.addEventListener('change', updateSystemPreference);

        return () => mediaQuery.removeEventListener('change', updateSystemPreference);
    }, []);

    useEffect(() => {
        // Load saved theme from localStorage
        const savedTheme = localStorage.getItem('theme_preference');
        if (savedTheme) {
            try {
                const parsed = JSON.parse(savedTheme);
                // Pengaturan lama (sebelum tema emas): pindahkan otomatis ke emas
                if (!parsed.version || parsed.version < 2) {
                    parsed.accentName = 'gold';
                    parsed.accentColor = accentColors.gold;
                    parsed.version = 2;
                }
                setTheme(parsed);
            } catch (e) {
                console.error('Failed to parse theme preference', e);
            }
        }
    }, []);

    useEffect(() => {
        const root = window.document.documentElement;
        root.classList.remove('light', 'dark', 'glass-mode');

        // Determine effective mode
        const effectiveMode = theme.mode === 'system' ? systemPreference : theme.mode;

        // Apply mode
        root.classList.add(effectiveMode);



        // Terapkan warna utama: cukup set hue, seluruh palet mengikuti (lihat globals.css)
        const hue = accentHues[theme.accentName];
        if (hue === null || hue === undefined) {
            // Emas: palet hex tetap dari globals.css
            root.removeAttribute('data-accent');
            root.style.removeProperty('--brand-h');
        } else {
            root.setAttribute('data-accent', 'hue');
            root.style.setProperty('--brand-h', String(hue));
        }
        root.style.removeProperty('--accent-color');
        root.style.removeProperty('--accent-gradient');

        // Save to localStorage
        localStorage.setItem('theme_preference', JSON.stringify(theme));
    }, [theme, systemPreference]);

    const updateTheme = (updates) => {
        setTheme(prev => ({ ...prev, ...updates }));
    };

    const setAccentColor = (colorName) => {
        updateTheme({
            accentColor: accentColors[colorName],
            accentName: colorName
        });
    };

    return (
        <ThemeContext.Provider value={{
            theme,
            updateTheme,
            setAccentColor,
            systemPreference,
            effectiveMode: theme.mode === 'system' ? systemPreference : theme.mode
        }}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    return useContext(ThemeContext);
}
