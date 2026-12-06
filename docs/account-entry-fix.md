# Account-entry correction

7 December 2026.

The public login and registration routes had been replaced by a guest information screen. This hid the account forms and made guest entry automatic. The routes now display the existing sign-in and registration forms, and the header includes Sign in and Create account. Each form includes an explicit Continue as guest choice.

Start planning, the Rome example and anonymous saved-trip access carry the chosen task through the account screens. Guest entry continues to that task. Opening sign-in while already a guest keeps the open itinerary and trip details. The destination is checked against known local routes.

The static GitHub Pages release cannot authenticate an online account. It explains this before submission, reports service availability honestly and never creates a fake login or stores a password in browser storage. The same forms retain their working PHP transport in the local full project.

The current frontend is also available in the clearly named local folder `ai-travel-itinerary-planner`. Open that folder in VS Code and run:

```bash
npm run dev
```

The script opens the browser at `http://127.0.0.1:5180/`. All source, tests, documentation and its Git history are in the folder; the frontend source is under `frontend/src/`. Backend work can be added to this same repository later.

All 56 standalone checks passed, including phone and desktop accessibility scans. TypeScript, formatting and the production build passed. Coverage includes visible account choices, registration validation, password visibility, no credential persistence, explicit guest selection, destination preservation, returning to guest drafts, phone/desktop accessibility and the existing planning/editing/save flows.

Screenshots: [Sign in](images/sign-in.png) · [Create account](images/registration.png) · [Sign in on a phone](images/sign-in-mobile.png)

Homepage planning and example links wait for the session to be restored before selecting a destination. This prevents a fast click after refresh from sending a returning guest to sign-in. A delayed-session browser check covers this behavior.
