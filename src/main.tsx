import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

// Import fonts explicitly for Vite to bundle
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/literata/400.css';
import '@fontsource/literata/400-italic.css';
import '@fontsource/literata/600.css';
import '@fontsource/literata/700.css';
import '@fontsource/literata/900.css';
import '@fontsource/literata/900-italic.css';

import './index.css';

// Prevent Flash of Unstyled Text (FOUT) & Cold-Start Font Jumping:
// @fontsource splits each font weight by unicode-range (cyrillic, latin).
// Calling document.fonts.ready before React mounts resolves prematurely with 0 fonts,
// and calling document.fonts.load() without Cyrillic sample text only loads the Latin subset.
// Passing 'АБВГДабвгдBESbswy' forces parallel preload of both Cyrillic and Latin .woff2 subsets
// before revealing the UI on cold start.
document.body.style.opacity = '0';

let isBodyShown = false;
const showBody = () => {
  if (isBodyShown) return;
  isBodyShown = true;
  document.body.style.transition = 'opacity 0.14s ease-out';
  document.body.style.opacity = '1';
};

const FONT_SAMPLE_TEXT = 'АБВГДабвгдBESbswy0123';
const CRITICAL_FONT_SPECS = [
  '400 16px Inter',
  '500 16px Inter',
  '600 16px Inter',
  '700 16px Inter',
  '400 16px Literata',
  'italic 400 16px Literata',
  '600 16px Literata',
  '700 16px Literata',
];

if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.load === 'function') {
  Promise.all(
    CRITICAL_FONT_SPECS.map((spec) => document.fonts.load(spec, FONT_SAMPLE_TEXT))
  )
    .then(() => document.fonts.ready)
    .then(showBody)
    .catch(showBody);
} else {
  showBody();
}

// Guaranteed safety timeout so the app is never left invisible on slow/offline networks
setTimeout(showBody, 600);

// Suppress benign browser ResizeObserver loop notification error
window.addEventListener('error', (e) => {
  if (e.message && e.message.includes('ResizeObserver loop')) {
    e.stopImmediatePropagation();
    e.preventDefault();
  }
});

// Set history scrollRestoration to manual to prevent browsers from hijacking scroll position during navigation/popstate
if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual';
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

