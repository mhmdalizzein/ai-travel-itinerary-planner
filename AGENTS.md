# Project working instructions

Before changing itinerary generation, planning forms, place retrieval, routing, personalization or training, read [the required itinerary behavior](docs/itinerary-requirements.md). It records the project owner's confirmed requirements and acceptance examples.

The required order is: collect/reuse five clarifying answers -> retrieve source-backed places -> filter exclusions -> cluster geographically -> check travel legs -> let the LLM assemble using only supplied places -> validate on the server. Prompt instructions alone do not replace backend enforcement.

Use [README.md](README.md) and [the implementation notes](docs/itinerary-planning.md) to distinguish working features from proposed integrations. Do not claim that the static catalog is live data, that routing estimates are guaranteed arrival times, or that preference storage/retrieval trains model weights. Python is allowed; retain the working account/ownership/persistence behavior unless the owner changes that scope.

The owner wants a single coherent planning entry flow without duplicate inputs or fixed traveler-count filler. The latest usability update makes Home a discovery page and /plan a five-category Next/Back questionnaire followed by an automatic table preview. Read docs/guided-planning-and-edits.md before changing guided questions or conversational edits. Preserve that distinction and consult the requirements before changing it. New user instructions take precedence over this record.

Read [the next-functions backlog and latest checkpoint](docs/next-functions.md) before starting implementation. It records six accepted improvements, priorities and estimated work blocks. Update its checkpoint after a meaningful implementation block so work can resume efficiently across limited sessions. Backlog items remain pending until implemented and verified.

The owner updated the editing requirement on 14 December: itinerary editing must use text proposals only. Do not restore manual activity/day/title/budget forms or duplicate overview cards. Read docs/text-edits-and-flights.md for the current scope, supported operations and pending live connections. This overrides earlier instructions to preserve the manual editor. Flights means search/compare, not fabricated fares or ticket issuance.

The latest 14 December instruction requires free writing for destinations, interests, day style and exclusions, with no walking-preference selector or fixed destination list. Read docs/written-world-planning.md first. Ordinary builds use source-backed worldwide discovery; the Rome example remains explicit. Do not restore deleted manual intake pages or claim live LLM/training/hours from source retrieval. Preserve raw written preferences privately and keep ambiguous locations/failures recoverable.

Real AI build/edit orchestration is now implemented behind explicit private configuration. Read docs/real-ai-connection.md before changing it. Preserve source -> interpretation/filtering -> grouping -> checked foot legs -> bounded structured assembly -> validation, private asynchronous jobs, atomic text proposals and credential isolation. No real-account key/credits were configured or paid call made at this checkpoint. Do not claim activation/training from tests; do not make paid smoke calls without established provider access/spend.
