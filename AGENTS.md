# Project working instructions

Before changing itinerary generation, planning forms, place retrieval, routing, personalization or training, read [the required itinerary behavior](docs/itinerary-requirements.md). It records the project owner's confirmed requirements and acceptance examples.

The required order is: collect/reuse five clarifying answers -> retrieve source-backed places -> filter exclusions -> cluster geographically -> check travel legs -> let the LLM assemble using only supplied places -> validate on the server. Prompt instructions alone do not replace backend enforcement.

Use [README.md](README.md) and [the implementation notes](docs/itinerary-planning.md) to distinguish working features from proposed integrations. Do not claim that the static catalog is live data, that routing estimates are guaranteed arrival times, or that preference storage/retrieval trains model weights. Python is allowed; retain the working account/ownership/persistence behavior unless the owner changes that scope.

The owner wants a single coherent planning entry flow without duplicate inputs or fixed traveler-count filler. The latest usability update makes Home a discovery page and /plan a five-category Next/Back questionnaire followed by an automatic table preview. Read docs/guided-planning-and-edits.md before changing guided questions or conversational edits. Preserve that distinction and consult the requirements before changing it. New user instructions take precedence over this record.

Read [the next-functions backlog and latest checkpoint](docs/next-functions.md) before starting implementation. It records six accepted improvements, priorities and estimated work blocks. Update its checkpoint after a meaningful implementation block so work can resume efficiently across limited sessions. Backlog items remain pending until implemented and verified.
