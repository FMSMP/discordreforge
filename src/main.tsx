import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { ContextMenuProvider, ToastHost } from './components/ui';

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
