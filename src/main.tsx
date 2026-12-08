import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { ContextMenuProvider, ToastHost } from './components/ui';

// Restore deep links that came through the GitHub Pages 404.html SPA fallback.
try {
  const redirect = sessionStorage.getItem('reforge_spa_redirect');
  if (redirect) {
    sessionStorage.removeItem('reforge_spa_redirect');
    history.replaceState(null, '', redirect);
  }
} catch { /* ignore */ }

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename={(import.meta as any).env?.BASE_URL || "/"}>
      <ContextMenuProvider>
        <ToastHost />
        <App />
      </ContextMenuProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
