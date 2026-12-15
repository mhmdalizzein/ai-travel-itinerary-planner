/** Tap-to-add phrases for a free-text answer. The text box stays the single source of truth. */
export function IdeaChips({
  label,
  ideas,
  value,
  onAdd,
}: {
  label: string;
  ideas: string[];
  value: string;
  onAdd: (next: string) => void;
}) {
  const present = (idea: string) => value.toLowerCase().includes(idea.toLowerCase());
  const available = ideas.filter((idea) => !present(idea));
  if (!available.length) return null;
  return (
    <div className="idea-chips" role="group" aria-label={label}>
      {available.map((idea) => (
        <button
          key={idea}
          type="button"
          className="chip"
          onClick={() => {
            const base = value.trim().replace(/[,.;]\s*$/, '');
            onAdd(base ? `${base}, ${idea.toLowerCase()}` : idea);
          }}
        >
          + {idea}
        </button>
      ))}
    </div>
  );
}
