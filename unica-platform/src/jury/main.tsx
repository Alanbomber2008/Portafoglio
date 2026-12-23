import '@fontsource-variable/public-sans/wght.css';
import '@fontsource/spectral/latin-500.css';
import '../styles/index.css';
import './jury.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
