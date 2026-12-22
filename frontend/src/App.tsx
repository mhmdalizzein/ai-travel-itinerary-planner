import { useTripDraft } from './trip-draft';
import { type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { accountLink } from './account-entry';
import { Header, LogoMark, RouteFocus, SessionGate } from './components/Layout';
import { HeaderEdge, Reveal } from './components/Reveal';
import { useAuth } from './auth';
import { Home } from './pages/Home';
import { AuthPage } from './pages/AuthPage';
import { Account } from './pages/Account';
import { AccountSettings } from './pages/AccountSettings';
import { GuidedPlanner } from './pages/GuidedPlanner';
import { StartTrip } from './pages/StartTrip';
import { PlannerEntry } from './pages/PlannerEntry';
import { Generating } from './pages/Generating';
import { Itinerary } from './pages/Itinerary';
import { Flights } from './pages/Flights';
import { Hotels } from './pages/Hotels';
import { PackingPage } from './pages/Packing';
import { TodayPage } from './pages/Today';
import { LegacyDayRedirect } from './pages/LegacyDayRedirect';

import { Budget } from './pages/Budget';
import { MyTrips } from './pages/MyTrips';
import { SharedTrip } from './pages/SharedTrip';
import { Guides } from './pages/Guides';
import { Guide } from './pages/Guide';
import { ForgotPassword, ResetPassword } from './pages/PasswordReset';
import { VerifyEmail } from './pages/VerifyEmail';
import { VerifyBanner } from './components/VerifyBanner';
import { OfflineTrip } from './pages/OfflineTrip';
import { offlineCopy } from './planner/offline';

function AccountGate({ children, next = 'trips' }: { children: ReactNode; next?: string }) {
  const { user } = useAuth();
  return (
    <SessionGate>{user ? children : <Navigate to={`/login?next=${next}`} replace />}</SessionGate>
  );
}
export default function App() {
  const { input } = useTripDraft();
  const keepPlanner = !!(
    input.destination_id ||
    input.start_date ||
    input.end_date ||
    input.budget_amount ||
    input.interest_ids.length
  );
  const { user, error } = useAuth();
  const location = useLocation();
  // No connection: open the trip kept on this device instead of an error.
  const copy = error ? offlineCopy() : null;
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <RouteFocus />
      <Reveal />
      <HeaderEdge />
      <Header />
      <VerifyBanner />
      <main id="main-content" tabIndex={-1}>
        {copy ? (
          <OfflineTrip copy={copy} />
        ) : (
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/help" element={<Navigate to="/#questions" replace />} />
            <Route path="/shared/:token" element={<SharedTrip />} />
            <Route path="/guides" element={<Guides />} />
            <Route
              path="/verify-email"
              element={
                <SessionGate>
                  <VerifyEmail />
                </SessionGate>
              }
            />
            <Route
              path="/guides/:slug"
              element={
                <SessionGate>
                  <Guide />
                </SessionGate>
              }
            />
            <Route
              path="/forgot-password"
              element={
                <SessionGate>
                  <ForgotPassword />
                </SessionGate>
              }
            />
            <Route
              path="/reset-password"
              element={
                <SessionGate>
                  <ResetPassword />
                </SessionGate>
              }
            />
            <Route
              path="/trips/preferences"
              element={
                <SessionGate>
                  <Navigate to="/plan" replace />
                </SessionGate>
              }
            />
            <Route
              path="/login"
              element={
                <SessionGate>
                  <AuthPage key="login" mode="login" />
                </SessionGate>
              }
            />
            <Route
              path="/register"
              element={
                <SessionGate>
                  <AuthPage key="register" mode="register" />
                </SessionGate>
              }
            />
            <Route
              path="/account"
              element={
                <AccountGate next="account">
                  <Account />
                </AccountGate>
              }
            />
            <Route
              path="/account/settings"
              element={
                <AccountGate next="account">
                  <AccountSettings />
                </AccountGate>
              }
            />
            <Route
              path="/my-trips"
              element={
                <AccountGate>
                  <MyTrips />
                </AccountGate>
              }
            />
            <Route
              path="/plan"
              element={
                <SessionGate>
                  <GuidedPlanner />
                </SessionGate>
              }
            />
            <Route
              path="/example"
              element={
                <SessionGate>
                  <PlannerEntry goal="example" />
                </SessionGate>
              }
            />
            <Route
              path="/start"
              element={
                <SessionGate>
                  <StartTrip />
                </SessionGate>
              }
            />
            <Route
              path="/trips/new"
              element={
                <SessionGate>
                  <Navigate to="/plan" replace />
                </SessionGate>
              }
            />
            <Route
              path="/trips/review"
              element={
                <SessionGate>
                  <Navigate to="/plan" replace />
                </SessionGate>
              }
            />
            <Route
              path="/generating"
              element={
                <SessionGate>
                  <Generating />
                </SessionGate>
              }
            />
            <Route
              path="/itinerary"
              element={
                <SessionGate>
                  <Itinerary />
                </SessionGate>
              }
            />
            <Route
              path="/itinerary/day/:dayNumber"
              element={
                <SessionGate>
                  <LegacyDayRedirect />
                </SessionGate>
              }
            />
            <Route
              path="/itinerary/day/:dayNumber/edit"
              element={
                <SessionGate>
                  <LegacyDayRedirect chat />
                </SessionGate>
              }
            />
            <Route
              path="/budget"
              element={
                <SessionGate>
                  <Budget />
                </SessionGate>
              }
            />
            <Route
              path="/flights"
              element={
                <SessionGate>
                  <Flights />
                </SessionGate>
              }
            />
            <Route
              path="/hotels"
              element={
                <SessionGate>
                  <Hotels />
                </SessionGate>
              }
            />
            <Route
              path="/packing"
              element={
                <SessionGate>
                  <PackingPage />
                </SessionGate>
              }
            />
            <Route
              path="/today"
              element={
                <SessionGate>
                  <TodayPage />
                </SessionGate>
              }
            />
            <Route path="/workspace" element={<Navigate to="/my-trips" replace />} />
            <Route path="/guest" element={<Navigate to="/" replace />} />
            <Route
              path="*"
              element={
                <div className="page-message not-found">
                  <LogoMark size={56} />
                  <p className="not-found-code">404</p>
                  <h1>This page took a wrong turn</h1>
                  <p>The address may be mistyped, or the page has moved.</p>
                  <div className="action-row centered">
                    <Link className="button" to="/">
                      Back to Home
                    </Link>
                    <Link className="button secondary" to="/plan">
                      Plan a trip
                    </Link>
                  </div>
                </div>
              }
            />
          </Routes>
        )}
      </main>
      <footer className="site-footer">
        <Link to="/" className="footer-brand" aria-label="Itinerary, back to the home page">
          <LogoMark size={24} />
          <span>itinerary</span>
          <small>Plan the whole trip, then change it by writing.</small>
        </Link>
        <nav aria-label="Footer">
          <Link to="/">Home</Link>
          <Link to="/#questions">Questions</Link>
          <Link {...(user ? { to: '/account' } : accountLink(location, '/login', keepPlanner))}>
            {user ? 'Account' : 'Sign in'}
          </Link>
        </nav>
      </footer>
    </>
  );
}
