import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import { ContextMenuProvider } from './components/ui';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ContextMenuProvider>
        <App />
      </ContextMenuProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
