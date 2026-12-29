import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingStudyView } from './components/FloatingStudyView';
import './index.css';
import App from './App.tsx';

const isFloatingStudy =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('floating') === 'study';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {isFloatingStudy ? <FloatingStudyView /> : <App />}
    </ErrorBoundary>
  </StrictMode>
);
