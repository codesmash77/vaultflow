try {
        const stored = JSON.parse(localStorage.getItem('vaultflow-preferences:v1') || '{}');
        const theme = stored?.version === 1 && (stored.theme === 'light' || stored.theme === 'dark') ? stored.theme : localStorage.getItem('vaultflow-theme');
        if (theme === 'light') {
          document.documentElement.dataset.vfTheme = 'light';
          document.documentElement.classList.remove('dark');
          document.querySelector('meta[name="theme-color"]').setAttribute('content', '#e1ede6');
        }
      } catch { /* Dark still works when browser storage is unavailable. */ }
