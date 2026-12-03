import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './app/App';
// 子ども向けの 丸い文字（Zen Maru Gothic, SIL OFL 1.1）。アプリの文字が入る ファイルだけ（scripts/fonts.mjs）。
import './app/fonts.css';
import './app/styles.css';
import './app/material.css';
import './app/layout.css';
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
