import { useLayoutEffect, useState } from 'react';

import { readVaultPreferences, writeVaultPreferences, type VaultTheme } from '@/lib/preferences';

export function useVaultTheme() {
  const [theme, setTheme] = useState<VaultTheme>(() => readVaultPreferences().theme);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.vfTheme = theme;
    root.classList.toggle('dark', theme === 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content', theme === 'light' ? '#e1ede6' : '#142621'
    );
  }, [theme]);

  const chooseTheme = (choice: VaultTheme) => {
    setTheme(choice);
    writeVaultPreferences({ theme: choice });
  };

  return { theme, chooseTheme };
}
