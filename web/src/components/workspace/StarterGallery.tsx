import { STARTER_PROMPTS } from "./prompts";

/** Empty-thread gallery. Clicking a card sends its prompt as the first question. */
export function StarterGallery({ onPick }: { onPick: (prompt: string) => void }) {
  return (
    <section aria-labelledby="starter-heading" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-brass">
          Research desk
        </p>
        <h2
          id="starter-heading"
          className="font-serif text-3xl font-semibold leading-tight tracking-tight text-foreground"
        >
          Where should we start?
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Answers come only from the course material. The slides, lectures and excerpts behind
          each answer appear in the evidence drawer.
        </p>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {STARTER_PROMPTS.map((starter) => (
          <li key={starter.id} className="min-w-0">
            <button
              type="button"
              onClick={() => onPick(starter.prompt)}
              className="flex h-full w-full min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-4 text-left transition-colors hover:border-accent"
            >
              <span className="text-xs font-medium uppercase tracking-[0.14em] text-accent">
                {starter.topic}
              </span>
              <span className="font-serif text-lg font-semibold leading-snug text-foreground">
                {starter.title}
              </span>
              <span className="break-words text-sm leading-relaxed text-muted-foreground">
                {starter.prompt}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
