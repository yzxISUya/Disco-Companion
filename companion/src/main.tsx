import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { OrbView } from './components/OrbView';
import './index.css';

const isOrbMode = window.location.hash === '#orb';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{isOrbMode ? <OrbView /> : <App />}</React.StrictMode>,
);
