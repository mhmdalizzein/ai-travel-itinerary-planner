import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { request } from '../api';
import { usePlanner } from './context';
import { budgetChange, money, priciestDay, type Plan } from './model';
import { isPlan } from './storage';
import { runAIJob } from './ai-jobs';

type Change = { label: string; before: string; after: string };
type Proposal = {
  kind: 'proposal';
  plan: Plan;
  changes: Change[];
  message: string;
  mode: 'ai' | 'guided';
};
type Reply =
  | (Proposal & { day_number?: number })
  | { kind: 'clarification'; message: string; mode: 'ai' | 'guided' };

/** Same wording the server recognises for a new place to stay; those always use the checked path. */
const stayMessage =
  /^(?:(?:i['’]?m|i am|we['’]?re|we are) (?:now )?staying (?:at|in)|(?:my|our) (?:hotel|stay|place to stay) is|(?:change|switch|move) (?:my |our |the )?(?:hotel|stay|place to stay|accommodation) to|(?:i|we) moved to|new hotel:?|hotel:)\s+.{3,150}$/i;

/** Price questions ("a cheaper flight", "a hotel closer to the Louvre") use real Google prices. */
const priceMessage = {
  test: (text: string) =>
    !stayMessage.test(text) &&
    ((/\b(flights?|fly|flying|tickets?|fares?|airfares?|planes?|airlines?)\b/i.test(text) &&
      /\b(cheap\w*|less expensive|lower price|afford\w*|fast\w*|quick\w*|shortest|direct|non-?stop|under|below|less than|find|search|look(?:ing)? for|show me|any|better|another|other|different)\b/i.test(
        text,
      )) ||
      (/\b(cheap\w*|less expensive|better|closer|nearer|another|different|other|new|a)\s+(hotels?|hostels?|accommodation|place to stay|rooms?)\b|\b(hotels?|hostels?|accommodation|place to stay)\s+(?:that'?s\s+|which is\s+|that is\s+)?(cheap\w*|closer|nearer|near|next to|by|under|below|less|within walking|in walking)/i.test(
        text,
      ) &&
        /\b(cheap\w*|less expensive|lower price|budget|afford\w*|better|clos\w*|near\w*|next to|walking distance|under|below|less than|find|search|look(?:ing)? for|show me|any|is there|are there|want|need|switch|move)\b/i.test(
          text,
        ))),
};

function suggestions(day: number, stops: number) {
  return [
    `I’m tired: make day ${day} easier`,
    `It’s raining on day ${day}: swap outdoor stops for indoor ones nearby`,
    `Make day ${day} cheaper with free places`,
    ...(stops ? [`On day ${day}, remove stop ${stops}`] : []),
    `Start day ${day} at 10:30`,
    'Find a cheaper flight',
    'Find a cheaper hotel nearby',
    'I’m staying at ',
  ];
}

export function TripChat({
  dayNumber,
  onApplied,
}: {
  dayNumber: number;
  onApplied: (day?: number) => void;
}) {
  const { plan, setPlan, revision } = usePlanner();
  const { post, user } = useAuth();
  const [provider, setProvider] = useState('');
  const [mode, setMode] = useState<'ai' | 'guided' | 'unavailable'>('unavailable');
  const location = useLocation();
  const draft = (location.state as { chatDraft?: unknown } | null)?.chatDraft;
  const [message, setMessage] = useState(() =>
    typeof draft === 'string' ? draft.slice(0, 500) : '',
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [conversation, setConversation] = useState<{ role: 'you' | 'editor'; text: string }[]>([]);
  const [pending, setPending] = useState<{
    original: Plan;
    reply: Proposal;
    targetDay: number;
    revision: number;
  } | null>(null);
  const [undo, setUndo] = useState<{ before: Plan; after: Plan; revision: number } | null>(null);
  // Over budget after an applied change: offer to make up for it on another day.
  const [offer, setOffer] = useState<{ over: number; currency: string; day: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const latest = useRef(plan);
  latest.current = plan;
  const sending = useRef(false);
  const submittedText = useRef('');
  const activeRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // The quick changes at the top of the trip fill this box and bring it into view.
  useEffect(() => {
    const prefill = (event: Event) => {
      const text = (event as CustomEvent<string>).detail;
      if (text) setMessage(text);
      document.getElementById('trip-chat')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    };
    window.addEventListener('trip-chat-prefill', prefill);
    return () => window.removeEventListener('trip-chat-prefill', prefill);
  }, []);
  // Arriving with a drafted request (a hotel picked on the Hotels tab, a fix offered on a
  // stop): write it in and bring it into view, once for each link followed.
  const arrived = useRef<string | null>(null);
  useEffect(() => {
    if (typeof draft !== 'string' || arrived.current === location.key) return;
    arrived.current = location.key;
    setMessage(draft.slice(0, 500));
    input.current?.scrollIntoView({ block: 'center' });
    input.current?.focus({ preventScroll: true });
  }, [draft, location.key]);
  const proposalTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!pending) return;
    const frame = requestAnimationFrame(() => {
      proposalTitle.current?.focus({ preventScroll: true });
      proposalTitle.current?.closest('.edit-proposal')?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [pending]);
  useEffect(() => {
    const controller = new AbortController();
    request<{ mode: 'ai' | 'guided'; provider?: string }>('/planning/edit-status', {
      signal: controller.signal,
    })
      .then((r) => {
        if (!controller.signal.aborted) {
          setMode(r.mode === 'ai' ? 'ai' : 'guided');
          setProvider(r.provider ?? '');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMode('unavailable');
      });
    return () => {
      controller.abort();
      abort.current?.abort();
    };
  }, []);
  useEffect(() => {
    abort.current?.abort();
    abort.current = null;
    sending.current = false;
    setBusy(false);
    setPending(null);
    setStatus('');
  }, [dayNumber]);
  if (!plan) return null;
  async function send(request?: string) {
    const text = (request ?? message).trim();
    if (!text || sending.current || !plan) return;
    sending.current = true;
    setBusy(true);
    setPending(null);
    setOffer(null);
    setStatus('');
    const current = plan;
    const startRevision = revision();
    const mentionedDay = text.match(/\bday\s+(\d+)\b/i);
    const targetDay = mentionedDay ? Number(mentionedDay[1]) : dayNumber;
    if (!Number.isInteger(targetDay) || targetDay < 1 || targetDay > plan.days.length) {
      setStatus('Choose a day in this trip.');
      sending.current = false;
      setBusy(false);
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    // The AI reads a message as a reply to the last few turns of this chat.
    const history = conversation
      .slice(-6)
      .map((turn) => ({ role: turn.role === 'you' ? 'you' : 'planner', text: turn.text }));
    setConversation((previous) => [...previous.slice(-7), { role: 'you', text }]);
    submittedText.current = text;
    setMessage('');
    try {
      const payload = { plan: current, day_number: targetDay, message: text };
      const fingerprint = JSON.stringify(payload);
      if (!activeRequest.current || activeRequest.current.fingerprint !== fingerprint)
        activeRequest.current = { fingerprint, id: crypto.randomUUID() };
      const reply =
        mode === 'ai' && !stayMessage.test(text) && !priceMessage.test(text)
          ? await runAIJob<Reply>(
              post,
              { kind: 'edit', ...payload, history },
              activeRequest.current.id,
              controller.signal,
              setStatus,
              () => {
                activeRequest.current = null;
              },
            )
          : await post<Reply>('/planning/edit', payload, controller.signal);
      if (controller.signal.aborted) return;
      // A save in the meantime only stamps a version; an edit means the reply is out of date.
      if (revision() !== startRevision || latest.current?.id !== current.id)
        throw new Error(
          'Your trip changed while this request was being checked. Send the request again for the current version.',
        );
      if (
        !reply ||
        !['proposal', 'clarification'].includes(reply.kind) ||
        typeof reply.message !== 'string' ||
        !['ai', 'guided'].includes(reply.mode)
      )
        throw new Error('The edit response could not be read. Your trip is unchanged.');
      setMode(reply.mode);
      if (reply.kind === 'proposal') {
        if (
          !isPlan(reply.plan) ||
          !Array.isArray(reply.changes) ||
          !reply.changes.length ||
          reply.changes.length > 100 ||
          reply.changes.some(
            (c) =>
              !c ||
              typeof c.label !== 'string' ||
              typeof c.before !== 'string' ||
              typeof c.after !== 'string',
          ) ||
          reply.plan.id !== current.id
        )
          throw new Error('The proposed change could not be validated. Your trip is unchanged.');
        const resolvedDay = reply.day_number ?? targetDay;
        if (!Number.isInteger(resolvedDay) || resolvedDay < 1 || resolvedDay > current.days.length)
          throw new Error('The proposed day could not be validated.');
        setStatus('');
        setPending({ original: current, reply, targetDay: resolvedDay, revision: startRevision });
      }
      setConversation((previous) => [
        ...previous.slice(-7),
        { role: 'editor', text: reply.message },
      ]);
    } catch (error) {
      if (!controller.signal.aborted) {
        const text =
          error instanceof Error ? error.message : 'The request failed. Your trip is unchanged.';
        setStatus(text);
        setMessage(submittedText.current);
      }
    } finally {
      if (abort.current === controller) {
        sending.current = false;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }
  function apply() {
    if (!pending) return;
    const current = latest.current;
    // Saving while the proposal was made only stamps a new version; any edit counts as a change.
    if (revision() !== pending.revision || current?.id !== pending.original.id) {
      setPending(null);
      setStatus('Your itinerary changed. Request a new proposal before applying.');
      return;
    }
    const next = current
      ? { ...pending.reply.plan, version: current.version, saved_at: current.saved_at }
      : pending.reply.plan;
    setPlan(next);
    setUndo({ before: current ?? pending.original, after: next, revision: revision() });
    const change = budgetChange(pending.original, pending.reply.plan);
    const other = priciestDay(pending.reply.plan, pending.targetDay);
    setOffer(
      change.over > 0 && change.delta > 0 && other
        ? { over: change.over, currency: change.currency, day: other }
        : null,
    );
    setPending(null);
    setStatus(
      user
        ? 'Changes applied. They save to your account automatically.'
        : 'Changes applied. Sign in to keep this trip in your account.',
    );
    onApplied(pending.targetDay);
  }
  return (
    <section className="trip-chat" id="trip-chat" aria-labelledby="trip-chat-title">
      <div className="chat-heading">
        <div>
          <h2 id="trip-chat-title" tabIndex={-1}>
            Ask for a change
          </h2>
          <p>Describe it in your own words. You’ll see a preview before anything changes.</p>
        </div>
        <span className="editor-mode">
          {mode === 'ai' ? 'AI editor' : mode === 'guided' ? 'Smart edits' : 'Connecting…'}
        </span>
      </div>
      {mode === 'ai' && provider === 'gemini' ? (
        <p className="chat-note">Please keep personal or sensitive details out of your message.</p>
      ) : null}
      {!conversation.length && !busy ? (
        <div className="chat-suggestions" role="group" aria-label="Example requests">
          {suggestions(
            dayNumber,
            plan.days[dayNumber - 1]?.activities.filter((a) => !a.activity_id.startsWith('frame-'))
              .length ?? 0,
          ).map((text) => (
            <button
              key={text}
              type="button"
              className="chip"
              onClick={() => {
                setMessage(text);
                input.current?.focus();
              }}
            >
              {text.endsWith(' ') ? `${text.trim()} …` : text}
            </button>
          ))}
        </div>
      ) : null}
      {conversation.length ? (
        <div
          className="chat-messages"
          role="log"
          aria-label="Change conversation"
          aria-live="polite"
        >
          {conversation.map((item, index) => (
            <div className={`chat-bubble ${item.role}`} key={index}>
              <strong>{item.role === 'you' ? 'You' : 'Planner'}</strong>
              <p className="chat-text">{item.text}</p>
            </div>
          ))}
        </div>
      ) : null}
      <form
        className="chat-compose"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label htmlFor="trip-edit-request">What would you like to change?</label>
        <textarea
          id="trip-edit-request"
          ref={input}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={500}
          rows={3}
          placeholder={`e.g. On day ${dayNumber}, remove stop 1 and start after 10:00`}
          disabled={busy}
        />
        <div className="chat-send-row">
          <span>{message.length}/500</span>
          <button className="button" disabled={busy || !message.trim()}>
            {busy ? 'Checking your request…' : 'Preview change'}
          </button>
        </div>
      </form>
      {busy ? (
        <button
          className="text-button"
          onClick={() => {
            abort.current?.abort();
            setBusy(false);
            setStatus('Change request cancelled. Your trip is unchanged.');
            setMessage(submittedText.current);
          }}
        >
          Cancel request
        </button>
      ) : null}
      {pending ? (
        <div className="edit-proposal" aria-label="Proposed itinerary changes">
          <h3 ref={proposalTitle} tabIndex={-1}>
            Review changes for day {pending.targetDay}
          </h3>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Before and after comparison"
          >
            <table>
              <caption className="visually-hidden">Before and after your edit</caption>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Before</th>
                  <th scope="col">After</th>
                </tr>
              </thead>
              <tbody>
                {pending.reply.changes.map((change, index) => (
                  <tr key={index}>
                    <th scope="row">{change.label}</th>
                    <td>{change.before}</td>
                    <td>{change.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <BudgetLine before={pending.original} after={pending.reply.plan} />
          <div className="action-row">
            <button className="button" onClick={apply}>
              Apply changes
            </button>
            <button
              className="button secondary"
              onClick={() => {
                setPending(null);
                setStatus('Proposal discarded. Your itinerary is unchanged.');
              }}
            >
              Keep original
            </button>
          </div>
        </div>
      ) : null}
      {status ? (
        <p className="chat-status" role="status">
          {status}
        </p>
      ) : null}
      {offer && !pending && !busy ? (
        <p className="budget-impact over">
          The trip is now about {money(offer.over, offer.currency)} over your budget.{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => void send(`Make day ${offer.day} cheaper with free places`)}
          >
            Make day {offer.day} cheaper to make up for it
          </button>
        </p>
      ) : null}
      {undo ? (
        <button
          className="text-button"
          onClick={() => {
            const now = latest.current;
            // Saving in between only stamps a version; any other edit blocks the undo.
            if (revision() !== undo.revision) {
              setStatus(
                'Other changes were made after this edit. Undo is unavailable to protect them.',
              );
              return;
            }
            setPlan(
              now ? { ...undo.before, version: now.version, saved_at: now.saved_at } : undo.before,
            );
            setUndo(null);
            setOffer(null);
            setStatus('The last chat edit was undone.');
            onApplied();
          }}
        >
          Undo last chat edit
        </button>
      ) : null}
    </section>
  );
}

/** What the proposed change does to the known costs and the budget. */
function BudgetLine({ before, after }: { before: Plan; after: Plan }) {
  const change = budgetChange(before, after);
  const amount = (value: number) => money(Math.abs(value), change.currency);
  const unknown = change.newUnknown
    ? ` ${change.newUnknown} new ${change.newUnknown === 1 ? 'price is' : 'prices are'} not known yet and not counted.`
    : '';
  if (!change.delta && !unknown) return null;
  let text: string;
  if (change.delta > 0 && change.over > 0)
    text = `This adds about ${amount(change.delta)} and puts the trip about ${amount(change.over)} over your ${amount(change.budget)} budget.`;
  else if (change.delta > 0)
    text = `This adds about ${amount(change.delta)}. The trip stays within budget, with about ${amount(change.left)} left.`;
  else if (change.delta < 0)
    text = `This saves about ${amount(change.delta)}${change.over > 0 ? `; the trip is still about ${amount(change.over)} over budget` : ''}.`;
  else text = 'Known costs stay the same.';
  return (
    <p className={`budget-impact ${change.delta > 0 && change.over > 0 ? 'over' : ''}`}>
      {text}
      {unknown}
    </p>
  );
}
