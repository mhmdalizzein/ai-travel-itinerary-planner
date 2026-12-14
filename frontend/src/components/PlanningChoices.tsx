import type { PlanningPreferences } from '../planner/curated';
const names = ['History', 'Art', 'Nature', 'Food', 'Walking', 'Architecture'];
export function PlanningChoices({
  prefs,
  setPrefs,
  category = 'all',
}: {
  prefs: PlanningPreferences;
  setPrefs: (p: PlanningPreferences) => void;
  category?: 'all' | 'style' | 'exclusions';
}) {
  return (
    <div className="inline-preferences written-preferences">
      {category === 'all' ? (
        <div className="field">
          <label htmlFor="preference-interests">Your interests</label>
          <textarea
            id="preference-interests"
            value={prefs.interests_text ?? prefs.focus.join(', ')}
            rows={3}
            maxLength={1000}
            placeholder="Tell us what you enjoy and anything you really want to see."
            onChange={(e) => setPrefs({ ...prefs, interests_text: e.target.value, focus: names })}
          />
        </div>
      ) : null}
      {category !== 'exclusions' ? (
        <>
          <div className="field">
            <label htmlFor="day-style">How would you like your days to feel?</label>
            <textarea
              id="day-style"
              value={prefs.day_style ?? ''}
              rows={3}
              maxLength={1000}
              placeholder="For example: relaxed mornings, two main sights, time for coffee and local streets."
              onChange={(e) =>
                setPrefs({
                  ...prefs,
                  day_style: e.target.value,
                  pace: /\b(3|three|busy|packed)\b/i.test(e.target.value) ? 3 : 2,
                  walking: 'walk',
                })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="day-start">Earliest activity</label>
            <input
              id="day-start"
              type="time"
              value={prefs.start}
              onChange={(e) => setPrefs({ ...prefs, start: e.target.value })}
            />
          </div>
        </>
      ) : null}
      {category !== 'style' ? (
        <div className="field">
          <label htmlFor="things-to-skip">What should we leave out?</label>
          <textarea
            id="things-to-skip"
            value={prefs.exclude || prefs.avoid.join(', ')}
            rows={3}
            maxLength={1000}
            placeholder="For example: shopping malls, nightlife, or particular places. Leave blank if there is nothing to avoid."
            onChange={(e) => setPrefs({ ...prefs, exclude: e.target.value, avoid: [] })}
          />
        </div>
      ) : null}
    </div>
  );
}
