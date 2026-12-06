import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, createHashRouter, RouterProvider } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth';
import { TripDraftScope } from './trip-draft';
import { isDemo } from './config';
import { PlannerScope } from './planner/context';
import { UnsavedForms } from './components/UnsavedForms';
import './styles.css';
import './trip-styles.css';
import './planner/styles.css';
import './guest-styles.css';

const createRouter = isDemo ? createHashRouter : createBrowserRouter;
const router = createRouter([
  {
    path: '*',
    element: (
      <AuthProvider>
        <TripDraftScope>
          <PlannerScope>
            <UnsavedForms>
              <App />
            </UnsavedForms>
          </PlannerScope>
        </TripDraftScope>
      </AuthProvider>
    ),
    errorElement: (
      <main className="page-message">
        <h1>This page couldn’t open</h1>
        <p>Your saved trips are still in this browser. Reload the page to try again.</p>
        <button className="button" onClick={() => location.reload()}>
          Reload page
        </button>
      </main>
    ),
  },
]);
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
