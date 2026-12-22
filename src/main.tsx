import React from 'react';
import ReactDOM from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import App from './App';
import './styles/global.css';

const isLoopbackPreview = window.location.hostname === '127.0.0.1';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    {!isLoopbackPreview && <Analytics />}
  </React.StrictMode>
);
