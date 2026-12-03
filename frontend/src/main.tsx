import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth';
import { TripDraftScope } from './trip-draft';
import { isDemo } from './config';
import { PlannerScope } from './planner/context';
import './styles.css';
import './trip-styles.css';
import './planner/styles.css';
import './guest-styles.css';

const Router = isDemo ? HashRouter : BrowserRouter;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <AuthProvider>
        <TripDraftScope>
          <PlannerScope>
            <App />
          </PlannerScope>
        </TripDraftScope>
      </AuthProvider>
    </Router>
  </StrictMode>,
);
