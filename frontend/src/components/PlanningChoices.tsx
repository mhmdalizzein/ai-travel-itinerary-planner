import type { PlanningPreferences } from '../planner/curated';
export function PlanningChoices({
  prefs,
  setPrefs,
  category = 'all',
}: {
  category?: 'all' | 'style' | 'exclusions';
  prefs: PlanningPreferences;
  setPrefs: (next: PlanningPreferences) => void;
}) {
  return (
    <div className="inline-preferences">
      {category !== 'exclusions' ? (
        <>
          <fieldset>
            <legend>
              <span>02</span> How full should your days feel?
            </legend>
            <div className="choice-pair">
              {([2, 3] as const).map((n) => (
                <label key={n} className={prefs.pace === n ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="pace"
                    value={n}
                    checked={prefs.pace === n}
                    onChange={() => setPrefs({ ...prefs, pace: n })}
                  />
                  <strong>{n === 2 ? 'Take it slow' : 'See a little more'}</strong>
                  <span>{n} main activities, with a proper break.</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>
              <span>03</span> When do you like to start?
            </legend>
            <label className="field">
              <span>Earliest activity</span>
              <select
                value={prefs.start}
                onChange={(e) => setPrefs({ ...prefs, start: e.target.value })}
              >
                <option value="08:30">08:30 — early start</option>
                <option value="09:30">09:30 — no rushed mornings</option>
                <option value="10:30">10:30 — a slow morning</option>
              </select>
            </label>
          </fieldset>
          <fieldset>
            <legend>
              <span>04</span> How much walking suits you?
            </legend>
            <label className="field">
              <span>Walking preference</span>
              <select
                value={prefs.walking}
                onChange={(e) =>
                  setPrefs({ ...prefs, walking: e.target.value as PlanningPreferences['walking'] })
                }
              >
                <option value="walk">Happy to explore on foot</option>
                <option value="short">Shorter walks between stops</option>
              </select>
            </label>
            <p>
              We keep each day in one neighborhood. Shorter walks limit how far apart selected stops
              can be; step-free access still needs checking.
            </p>
          </fieldset>
        </>
      ) : null}
      {category !== 'style' ? (
        <fieldset>
          <legend>
            <span>05</span> What should we leave out?
          </legend>
          <div className="preference-chips">
            {['Museums', 'Shopping', 'Hills and stairs', 'Busy landmarks'].map((name) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={prefs.avoid.includes(name)}
                  onChange={(e) =>
                    setPrefs({
                      ...prefs,
                      avoid: e.target.checked
                        ? [...prefs.avoid, name]
                        : prefs.avoid.filter((i) => i !== name),
                    })
                  }
                />
                {name}
              </label>
            ))}
          </div>
          <label className="field">
            <span>Specific places or categories to skip (optional)</span>
            <input
              maxLength={300}
              placeholder="For example: Louvre, markets"
              value={prefs.exclude}
              onChange={(e) => setPrefs({ ...prefs, exclude: e.target.value })}
            />
          </label>
          <p>
            Separate names or categories with commas. These are matched to our catalog; unusual
            requests may need manual editing.
          </p>
        </fieldset>
      ) : null}
    </div>
  );
}
