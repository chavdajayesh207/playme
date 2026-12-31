import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Capture native PWA install prompt so Settings -> Downloads can trigger 1-click install
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    (window as any).__playmeInstallPrompt = e;
    window.dispatchEvent(new CustomEvent('playme-install-available'));
  });

  window.addEventListener('appinstalled', () => {
    (window as any).__playmeInstallPrompt = null;
    window.dispatchEvent(new CustomEvent('playme-app-installed'));
  });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
