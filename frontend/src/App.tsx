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
import { Generating } from './pages/Generating';
import { Itinerary } from './pages/Itinerary';
import { DailyPlan } from './pages/DailyPlan';
import { EditDay } from './pages/EditDay';
import { Budget } from './pages/Budget';
import { MyTrips } from './pages/MyTrips';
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
          <Route
            path="/login"
            element={
              <SessionGate>
                {isDemo ? <GuestAccess /> : <AuthPage key="login" mode="login" />}
              </SessionGate>
            }
          />
          <Route
            path="/register"
            element={
              <SessionGate>
                {isDemo ? <GuestAccess /> : <AuthPage key="register" mode="register" />}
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
                <h1>Looks like a wrong turn.</h1>
                <p>We couldn’t find that page.</p>
                <Link className="button" to="/">
                  Back to the start <Arrow />
                </Link>
              </div>
            }
          />
          {isDemo ? (
            <>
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
        <span>Itinerary</span>
        <p>A little planning. A little possibility.</p>
        <span>Made for the days ahead.</span>
      </footer>
    </>
  );
}
