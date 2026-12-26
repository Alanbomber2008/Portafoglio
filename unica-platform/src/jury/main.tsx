import './jury.css';
import './print.css';
import './copia.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

/** A preview may run the code before the rest of the page is there, or without it. */
function start() {
  const root = document.getElementById('root') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'root' })), copy = document.getElementById('copia');
  const fallen = (error: unknown) => { console.error(error); if (copy) { root.remove(); document.body.append(copy); } document.documentElement.classList.remove('js', 'dossier', 'presenting'); };
  document.documentElement.classList.add('js');
  createRoot(root, { onUncaughtError: fallen }).render(<StrictMode><App /></StrictMode>);
  // From here on the live page speaks; its written copy only comes back if everything stops.
  copy?.remove();
}
if (document.readyState === 'loading' && !document.getElementById('root')) document.addEventListener('DOMContentLoaded', start); else start();
