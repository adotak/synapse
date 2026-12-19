// ============================================
// main.jsx — Application Entry Point
// ============================================
// This is the very first file that runs.
// It renders the root <App /> component into the DOM,
// wrapped with AuthProvider (global auth state) and
// BrowserRouter (client-side routing).

import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './App.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
