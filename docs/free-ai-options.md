# Free AI provider and current setup

Owner decision, 14 December 2026: no paid AI keys or billing setup. This supersedes the earlier OpenAI activation instructions. The running launcher enforces free-only mode and removes OpenAI credentials from its service environment.

## Choice and research

Gemini is the selected free provider for this capstone. The default is `gemini-3.1-flash-lite`, a stable model documented for lightweight agent workflows/translation and structured output. Google currently lists its text input/output as free on the Free tier. `gemini-3-flash-preview` is an explicitly selectable alternative currently listed with free text input/output; preview availability can change. Other models are blocked by the app's free-only guard. [Model/pricing](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite), [pricing table](https://aistudio.google.com/docs/pricing).

Groq also offers a free plan and strict structured output on selected models. Its published free token-rate limits can constrain this multi-step pipeline; it is an alternative, not an automatic fallback. Ordinary ChatGPT access does not supply this app's API credentials. OpenAI documents promotional API credits for eligible Pro/Business subscriptions; buying or upgrading a subscription is outside the owner's chosen free approach. [Groq limits](https://console.groq.com/docs/rate-limits), [Groq structured output](https://console.groq.com/docs/structured-outputs), [OpenAI credit eligibility](https://developers.openai.com/api/docs/guides/chatgpt-api-credits).

## Owner setup — no payment required for the Free tier

1. Open [Google AI Studio API keys](https://aistudio.google.com/api-keys) with your own Google account. Create/use a project marked **Free**, with no linked billing account. Do not choose Set up billing or an upgrade.
2. If Google asks for free project/device verification, complete that verification; do not enable billing as a workaround. Lebanon is listed as supported. [Verification](https://aistudio.google.com/docs/verification), [supported regions](https://aistudio.google.com/docs/available-regions).
3. In the project folder run:

```sh
npm run setup:gemini
npm run verify:gemini
```

The setup asks you to confirm the project's free/billing-disabled status and non-sensitive demo use, then accepts the key through a hidden prompt. Press Enter for the default model. It stores `.env.ai.local`, excluded from Git and outside the public web root. It preserves existing flight settings and does not carry over OpenAI keys. Setup makes no API requests or billing changes. Never paste a key into chat.

Verification asks before one small free-quota request with no trip/account data. Restart the running app after setup (or tell the assistant that setup is complete so it can restart the already-running local services). The private verification record stores only provider/model/time/success. No real Gemini key or account call was configured/performed during implementation.

An API key alone does **not** reveal whether its Google project is billable. The app cannot certify account billing from that key. The no-charge condition depends on keeping the project on Free with billing disabled. The app never configures billing, enables paid tools, upgrades the account or silently changes provider/model. [Google billing tiers](https://aistudio.google.com/docs/billing).

## Limits and data

Free quotas vary by project/model; inspect your account's [actual limits](https://aistudio.google.com/rate-limit). They are not unlimited or a production SLA. A short occupied itinerary generally needs two model calls; long occupied chunks and text edits need more. The service spaces Gemini calls to conserve quota and checks cancellation before requests. A quota failure preserves answers and the last trip, and tells the user to wait or use the explicit example rather than pay. [Rate-limit policy](https://aistudio.google.com/docs/rate-limits).

Google says unpaid content/responses may be used for product improvement and human review; do not send sensitive/personal/confidential information. Use non-sensitive example trips for this free capstone setup. Account IDs, emails, passwords and sessions are excluded from model payloads. The app also blocks obvious email/contact/identity/credential text before Gemini requests; this is a limited guard, **not** complete anonymization. The review/chat screens identify free Gemini processing. `store:false` does not override Google's unpaid-service terms. [Data terms](https://aistudio.google.com/docs/terms#data-use-unpaid).

## Delivered integration

The existing pipeline remains: written answers -> fresh source-listed places -> AI interpretation/selection -> backend exclusions/geographic groups -> checked OSRM foot legs -> structured AI schedule -> backend validation -> automatic table/map preview. Text changes remain bounded atomic proposals with Apply/discard/Undo, affected-day route checks and private versioned saves. Free Gemini uses native generateContent JSON output and the same Python validation/business rules.

Keys go only to Python, not PHP or Vite. A saved confirmed free profile takes precedence over unrelated global provider/key/model settings. The launcher always sets `AI_FREE_ONLY=1` and strips OpenAI keys. Missing free-project confirmation, an unapproved model, billing-required response, incomplete output or quota failure cannot trigger a paid fallback. Earlier paid setup/verification commands stop by default. Google Search/Maps grounding, paid caching, paid tools and fare providers are not activated by this AI setup.

Source coverage remains the existing Wikipedia/GeoNames discovery; real opening hours/admission, restaurant completeness and evaluated learning remain unfinished. Connecting Gemini is inference through an existing model, not training model weights. Details of jobs, ownership and schedule validation remain in [the AI pipeline guide](real-ai-connection.md).

## Verification and continuation

Local checks pass 216 Python cases and five private-configuration cases, including native Gemini headers/schema, failure/refusal/quota handling, no paid fallback, free-profile precedence, full generation and Arabic compound edits. Twelve focused browser cases pass, including mobile readability/accessibility, quota failure recovery, private saves, cancellation and the original planning boundary. The hidden Gemini setup prompt passed an isolated Windows terminal test with a fake key. Production/CI results are recorded in the delivery checkpoint.

Next required user action: create the private **free** Gemini key and run the setup/verification commands. Then verify one short actual Gemini build and edit without enabling billing. No live account success may be claimed from controlled-provider tests.

## Prices and opening hours found on the web (free)

Gemini's own Google Search grounding was tested on 17 December with this project's free key. Plain calls work, but search is refused with "quota exceeded" on gemini-3.1-flash-lite and gemini-3.5-flash-lite, so the free project gets no search allowance. The planner uses a separate free search service instead:

- **Tavily, free plan:** 1,000 searches a month, no credit card. Requests stop when the month's allowance is used, until it resets. **Do not turn on pay-as-you-go or auto top-up.**
- **Setup:**
  1. Create a free account at tavily.com and copy the API key.
  2. Add one line to `.env.ai.local` (git-ignored; never in Git, PHP or the browser): `TAVILY_API_KEY=...`.
  3. Restart with `npm run dev`.
- **How it works:**
  - When a trip is built, up to 6 paid-looking sights are searched, each once.
  - Free Gemini reads only those pages in one call and returns the adult ticket price, the hours and which page said so.
  - The link shown is the search result's own URL. The stop then shows e.g. "EUR 18 · found online", with "Found on coopculture.it (17 Dec); check before you go" on hover and the link in its notes.
- **Cache:** results are kept in `backend/storage/price-cache.json` for 30 days, or 7 days when nothing was found.
- **Fallbacks:** no key, the allowance used up, no free AI, or nothing found all keep the labelled estimate. Nothing is invented. Only place names and the city are sent, never traveller details. Tests never use the key.
