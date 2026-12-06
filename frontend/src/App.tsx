import { Link, Route, Routes } from 'react-router-dom';
import { Arrow } from './components/Arrow';
import { Header, RouteFocus, SessionGate } from './components/Layout';
import { Home } from './pages/Home';
import { AuthPage } from './pages/AuthPage';
import { Workspace } from './pages/Workspace';
import { TripDetails } from './pages/TripDetails';
import { TripReview } from './pages/TripReview';
import { GuestWorkspace } from './pages/GuestWorkspace';
import { GuestAccess } from './pages/GuestAccess';
import { GuestStart } from './pages/GuestStart';
import { PlannerEntry } from './pages/PlannerEntry';
import { Generating } from './pages/Generating';
import { Itinerary } from './pages/Itinerary';
import { DailyPlan } from './pages/DailyPlan';
import { EditDay } from './pages/EditDay';
import { Budget } from './pages/Budget';
import { MyTrips } from './pages/MyTrips';
import { BrowserStorage } from './pages/BrowserStorage';
import { Account } from './pages/Account';
import { Help } from './pages/Help';
import { isDemo } from './config';

export default function App() {
  return (
    <>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          if (isDemo) {
            event.preventDefault();
            document.getElementById('main-content')?.focus();
          }
        }}
      >
        Skip to content
      </a>
      <RouteFocus />
      <Header />
      <main id="main-content" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/help" element={<Help />} />
          {isDemo ? (
            <Route
              path="/guest"
              element={
                <SessionGate>
                  <GuestAccess />
                </SessionGate>
              }
            />
          ) : null}
          <Route
            path="/account"
            element={<SessionGate>{isDemo ? <BrowserStorage /> : <Account />}</SessionGate>}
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
            path="/trips/new"
            element={
              <SessionGate>
                <TripDetails />
              </SessionGate>
            }
          />
          <Route
            path="/trips/review"
            element={
              <SessionGate>
                <TripReview />
              </SessionGate>
            }
          />
          <Route
            path="/workspace"
            element={<SessionGate>{isDemo ? <GuestWorkspace /> : <Workspace />}</SessionGate>}
          />
          <Route
            path="*"
            element={
              <div className="page-message">
                <h1>Page not found</h1>
                <p>We couldn’t find that page.</p>
                <Link className="button" to="/">
                  Back to home <Arrow />
                </Link>
              </div>
            }
          />
          {isDemo ? (
            <>
              <Route
                path="/plan"
                element={
                  <SessionGate>
                    <PlannerEntry goal="details" />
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
                    <GuestStart />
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
                    <DailyPlan />
                  </SessionGate>
                }
              />
              <Route
                path="/itinerary/day/:dayNumber/edit"
                element={
                  <SessionGate>
                    <EditDay />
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
                path="/my-trips"
                element={
                  <SessionGate>
                    <MyTrips />
                  </SessionGate>
                }
              />
            </>
          ) : null}
        </Routes>
      </main>
      <footer className="site-footer">
        <Link to="/" className="footer-brand">
          Itinerary
        </Link>
        <nav aria-label="Footer">
          <Link to="/help">Help</Link>
          <Link to="/account">{isDemo ? 'Browser storage' : 'Account'}</Link>
          <a
            href="https://github.com/mhmdalizzein/ai-travel-itinerary-planner"
            target="_blank"
            rel="noopener noreferrer"
          >
            Source code ↗
          </a>
        </nav>
      </footer>
    </>
  );
}
