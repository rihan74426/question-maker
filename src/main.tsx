import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { AdminSessionProvider } from './support/AdminSessionContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AdminSessionProvider>
      <App />
    </AdminSessionProvider>
  </StrictMode>
);
