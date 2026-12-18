import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth';
import { TripDraftScope } from './trip-draft';
import { PlannerScope } from './planner/context';
import { UnsavedForms } from './components/UnsavedForms';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import './app.css';

const router = createBrowserRouter([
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
        <p>Saved trips stay in your account. Reload the page to try again.</p>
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

// Production only: keep the app itself so it opens without a connection (see public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch(() => undefined);
  });
}
