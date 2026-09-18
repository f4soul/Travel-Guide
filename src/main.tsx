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

// Prevent Flash of Unstyled Text (FOUT) by hiding body until fonts are loaded
document.body.style.opacity = '0';
document.body.style.transition = 'opacity 0.2s ease-in-out';

const showBody = () => {
  document.body.style.opacity = '1';
};

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(showBody).catch(showBody);
} else {
  showBody();
}
// Guaranteed fallback timeout so body is never left invisible
setTimeout(showBody, 150);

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

