import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { Capacitor } from '@capacitor/core';
import { installNativeLinkHandling } from './lib/files';
import './index.css';

installNativeLinkHandling();
if (Capacitor.isNativePlatform()) {
  import('@capacitor/status-bar')
    .then(({ StatusBar, Style }) => Promise.all([StatusBar.setStyle({ style: Style.Dark }), StatusBar.setBackgroundColor({ color: '#050508' })]))
    .catch(() => undefined);
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
