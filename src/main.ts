import './ui/styles.css';
import { mountAlekseevskayaFishing } from './embed';

const root = document.getElementById('app');
if (root) {
  mountAlekseevskayaFishing(root);
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore SW registration failures on non-HTTPS LAN origins
    });
  });
}
