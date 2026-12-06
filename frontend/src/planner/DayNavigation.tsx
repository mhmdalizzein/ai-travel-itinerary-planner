import { NavLink } from 'react-router-dom';
import type { Plan } from './model';
import { dateLabel } from '../trips';
export function DayNavigation({ plan, editing = false }: { plan: Plan; editing?: boolean }) {
  return (
    <nav className="day-switcher" aria-label="Choose a day">
      {plan.days.map((day, index) => (
        <NavLink key={day.day_date} to={`/itinerary/day/${index + 1}${editing ? '/edit' : ''}`}>
          <span>Day {index + 1}</span>
          <small>{dateLabel(day.day_date)}</small>
        </NavLink>
      ))}
    </nav>
  );
}
