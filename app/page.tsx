'use client';

import { useEffect } from 'react';
import App from '../components/App';
import { ErrorBoundary } from '../components/ui';

export default function Page() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') return;
    const register = () => navigator.serviceWorker.register('/sw.js').catch(() => {
      /* offline support is optional; the app still works online */
    });
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }, []);

  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
