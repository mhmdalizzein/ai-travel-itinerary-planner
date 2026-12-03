import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { Arrow } from '../components/Arrow';
import { isDemo } from '../config';
import { GuestHome } from './GuestHome';

function TravelSketch() {
  return (
    <div className="travel-sketch" aria-hidden="true">
      <div className="sketch-top">
        <span>THE PLEASURE OF A PLAN</span>
        <span>01 / 03</span>
      </div>
      <svg className="sketch-map" viewBox="0 0 480 350" fill="none">
        <path
          d="M-20 115C80 180 70 275 185 280s70-86 185-80 105 85 140 75"
          stroke="#d9ded4"
          strokeWidth="53"
        />
        <g stroke="#c5cbbb" strokeWidth="1">
          <path d="m25 15 340 310M-20 45l345 310M125-20l340 310M205-20l310 280M-10 245 350-15M55 365 485 45M165 365l340-250" />
          <path d="m10 25 20 300M310 0l-25 340M430 0l-20 340" />
        </g>
        <path
          d="M110 101c70-48 112 7 102 61s101-15 115 71"
          stroke="#52664f"
          strokeWidth="2"
          strokeDasharray="5 7"
          strokeLinecap="round"
        />
        <g fill="#f9f9f4" stroke="#43583f" strokeWidth="2">
          <circle cx="110" cy="101" r="8" />
          <circle cx="212" cy="162" r="8" />
          <circle cx="327" cy="233" r="8" />
        </g>
        <g fill="#43583f">
          <circle cx="110" cy="101" r="2" />
          <circle cx="212" cy="162" r="2" />
          <circle cx="327" cy="233" r="2" />
        </g>
        <g fill="#4c5747" fontSize="12" fontFamily="system-ui">
          <text x="126" y="84">
            A slow morning
          </text>
          <text x="229" y="154">
            Something new
          </text>
          <text x="343" y="255">
            A good place to stop
          </text>
        </g>
      </svg>
      <div className="sketch-bottom">
        <span>
          Leave a little space
          <br />
          <em>for the unexpected.</em>
        </span>
        <span className="sketch-compass">
          N<br />↑
        </span>
      </div>
    </div>
  );
}

export function Home() {
  return isDemo ? <GuestHome /> : <AccountHome />;
}

function AccountHome() {
  const { user } = useAuth();
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">YOUR TIME. YOUR KIND OF TRIP.</p>
          <h1>
            A good trip starts
            <br />
            with a little space.
          </h1>
          <p className="intro">
            For the places you’ve been meaning to see.
            <br className="desktop-break" /> For a long lunch. For taking the scenic way.
          </p>
          <p className="hero-detail">
            Put your days in order, with a plan shaped around your interests, your time, and your
            budget.
          </p>
          <Link className="button" to={user ? '/workspace' : '/login'}>
            Start planning <Arrow />
          </Link>
          <p className="quiet-note">One city. A few days. A plan that feels like you.</p>
        </div>
        <TravelSketch />
      </section>
      <section className="approach" aria-labelledby="approach-title">
        <div>
          <p className="eyebrow">A LITTLE STRUCTURE GOES A LONG WAY</p>
          <h2 id="approach-title">
            Less searching. <br />
            More looking forward.
          </h2>
        </div>
        <ol>
          <li>
            <span>01</span>
            <div>
              <h3>Start with what matters to you</h3>
              <p>A city, your dates, and the things you enjoy.</p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <h3>Give each day a shape</h3>
              <p>Keep your stops, time, and estimated costs together.</p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <h3>Make room for changes</h3>
              <p>A travel plan should leave space for your own ideas.</p>
            </div>
          </li>
        </ol>
      </section>
    </>
  );
}
