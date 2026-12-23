/**
 * The assistant's conversation, kept in the browser: it calls /api/assistant (which relays Claude), shows the reply as
 * it streams in, runs the tools Claude asks for (tools.ts) and sends their results back, until Claude is done.
 *
 * Two lists are kept: `api` is the conversation exactly as Claude sees it (assistant content goes back unchanged,
 * thinking blocks included), `items` is what the chat shows. Every chat is kept in this browser per user and brand,
 * so "New chat" starts a fresh one and the earlier ones stay in the history sidebar.
 */
import { useEffect, useRef, useState } from 'react';
import type Anthropic from '@anthropic-ai/sdk';
import { runTool, ToolData, dataSummary } from './tools';
import { DraftFields, asDraftFields, blankDraft, describeDraft, parseCampaignRequest } from './campaignDraft';

type ApiMessage = Anthropic.Beta.BetaMessageParam;
type Block = Anthropic.Beta.BetaContentBlock;

export type ChatItem =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string }
  | { kind: 'activity'; label: string; error?: boolean }
  | { kind: 'draft'; draft: DraftFields; state: 'open' | 'created' | 'saved'; campaignId?: string; recordId?: string }
  | { kind: 'notice'; text: string; tone: 'error' | 'info' };

export interface AssistantContext {
  userName?: string;
  role?: string;
  organization?: string;
  brand?: string;
  market?: string;
  today?: string;
  canCreateCampaigns?: boolean;
  /** counts and the newest records, from the knowledge graph: simple questions need no lookup */
  dataSummary?: string;
}

interface Saved {
  api: ApiMessage[];
  items: ChatItem[];
  /** told to Claude with the next message (e.g. "the user created campaign cp...") */
  notes: string[];
}

const MAX_TOOL_ROUNDS = 10;
const EMPTY: Saved = { api: [], items: [], notes: [] };
/** the oldest chats are dropped past this, or when the browser's storage is full */
const MAX_CHATS = 40;

export interface StoredChat extends Saved {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}
interface History {
  /** the open chat; null is a fresh, empty one (saved once its first message is sent) */
  activeId: string | null;
  chats: StoredChat[];
}
export type ChatSummary = Pick<StoredChat, 'id' | 'title' | 'updatedAt'>;

type TurnResult = { content: Block[]; stop_reason: string | null; stop_details?: { category?: string | null; explanation?: string | null } | null };

/** One request to the assistant; text is passed to onText as it arrives. */
async function streamTurn(api: ApiMessage[], context: AssistantContext, onText: (t: string) => void, signal: AbortSignal): Promise<TurnResult> {
  const r = await fetch('/api/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: api, context }),
    signal,
  });
  if (!r.ok || !(r.headers.get('content-type') || '').includes('event-stream') || !r.body) {
    throw new Error('The assistant is not reachable. If you run the portal locally, restart npm run dev so the server picks up /api/assistant.');
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let done: TurnResult | null = null;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (!chunk.startsWith('data: ')) continue;
      const e = JSON.parse(chunk.slice(6));
      if (e.t === 'text') onText(e.v);
      else if (e.t === 'error') throw new Error(e.error);
      else if (e.t === 'done') done = e.message;
    }
  }
  if (!done) throw new Error('The reply was cut off. Try again.');
  return done;
}

const storeKey = (scope: string) => `tagging360.assistant.v2.${scope}`;
const newId = () => `chat_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const titleFrom = (t: string) => {
  const one = t.replace(/\s+/g, ' ').trim();
  return one.length > 60 ? `${one.slice(0, 57).trimEnd()}...` : one || 'New chat';
};

const load = (scope: string): History => {
  try {
    const h = JSON.parse(localStorage.getItem(storeKey(scope)) || 'null');
    if (h && Array.isArray(h.chats)) {
      const chats = h.chats.filter((c: StoredChat) => c && c.id && Array.isArray(c.api) && Array.isArray(c.items)).map((c: StoredChat) => ({ notes: [], ...c }));
      return { activeId: chats.some((c: StoredChat) => c.id === h.activeId) ? h.activeId : null, chats };
    }
    // the chat kept for the browser session before history existed becomes the first saved chat
    const old = JSON.parse(sessionStorage.getItem(`tagging360.assistant.v1.${scope}`) || 'null');
    if (old && Array.isArray(old.items) && old.items.length) {
      const first = old.items.find((i: ChatItem) => i.kind === 'user') as { text: string } | undefined;
      const now = new Date().toISOString();
      const c: StoredChat = { id: newId(), title: titleFrom(first?.text || ''), createdAt: now, updatedAt: now, api: old.api || [], items: old.items, notes: old.notes || [] };
      return { activeId: c.id, chats: [c] };
    }
  } catch {
    /* unreadable: start clean */
  }
  return { activeId: null, chats: [] };
};

const save = (scope: string, h: History) => {
  let chats = [...h.chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_CHATS);
  // storage full: let the oldest chats go (never the open one) until it fits
  for (;;) {
    try {
      localStorage.setItem(storeKey(scope), JSON.stringify({ activeId: h.activeId, chats }));
      return;
    } catch {
      const drop = [...chats].reverse().findIndex(c => c.id !== h.activeId);
      if (drop < 0) return;
      chats = chats.filter((_, i) => i !== chats.length - 1 - drop);
    }
  }
};

const current = (h: History): Saved => h.chats.find(c => c.id === h.activeId) || EMPTY;

/** the newest draft card still open in a chat, and where it is */
const openDraftOf = (items: ChatItem[]): { index: number; draft: DraftFields } | null => {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === 'draft' && it.state === 'open') return { index: i, draft: asDraftFields(it.draft) };
  }
  return null;
};

/**
 * The chat for one user and brand. `data` is read fresh each time a tool runs, so answers follow the portal's data.
 */
export function useAssistant(scope: string, context: AssistantContext, data: () => ToolData) {
  const [history, setHistory] = useState<History>(() => load(scope));
  const [busy, setBusy] = useState(false);
  // a conversation loaded from earlier (not one being had right now)
  const [restored, setRestored] = useState(() => current(load(scope)).items.length > 0);
  const abort = useRef<AbortController | null>(null);
  const live = useRef(history);
  live.current = history;
  const state = current(history);

  // a different user or brand gets its own history
  useEffect(() => {
    abort.current?.abort();
    const h = load(scope);
    setHistory(h);
    setRestored(current(h).items.length > 0);
  }, [scope]);

  useEffect(() => {
    save(scope, history);
  }, [scope, history]);

  const commit = (h: History) => {
    live.current = h;
    setHistory(h);
  };
  /** change the open chat; a fresh chat is saved to the history on its first change */
  const update = (fn: (s: Saved) => Saved) => {
    const h = live.current;
    const now = new Date().toISOString();
    const open = h.chats.find(c => c.id === h.activeId);
    if (open) {
      commit({ ...h, chats: h.chats.map(c => (c.id === open.id ? { ...c, ...fn(c), updatedAt: now } : c)) });
    } else {
      const next = fn(EMPTY);
      const first = next.items.find(i => i.kind === 'user') as { text: string } | undefined;
      const c: StoredChat = { ...next, id: newId(), title: titleFrom(first?.text || ''), createdAt: now, updatedAt: now };
      commit({ activeId: c.id, chats: [c, ...h.chats] });
    }
  };
  /** change one saved chat, whether or not it is the open one */
  const updateChat = (id: string, fn: (s: Saved) => Saved) => {
    const h = live.current;
    const now = new Date().toISOString();
    commit({ ...h, chats: h.chats.map(c => (c.id === id ? { ...c, ...fn(c), updatedAt: now } : c)) });
  };

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setRestored(false);
    const notes = current(live.current).notes;
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...notes.map(n => ({ type: 'text' as const, text: `[Portal update: ${n}]` })),
      { type: 'text', text: t },
    ];
    update(s => ({ api: [...s.api, { role: 'user', content }], items: [...s.items, { kind: 'user', text: t }], notes: [] }));
    // the reply belongs to this chat, even if another one is opened while it comes in
    const chatId = live.current.activeId as string;
    const upd = (fn: (s: Saved) => Saved) => updateChat(chatId, fn);
    const say = (...items: ChatItem[]) => upd(s => ({ ...s, items: [...s.items, ...items] }));
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;

    // a plain "create a campaign ..." is drafted here at once, with no round trip to the model
    try {
      const snap = data();
      const quick = snap.canCreate && snap.brand ? parseCampaignRequest(t) : null;
      if (quick) {
        const out = runTool('propose_campaign', { ...quick, new_draft: true }, { ...snap, openDraft: null });
        if (out.draft && out.reply) {
          const reply = out.reply;
          upd(s => ({
            ...s,
            api: [...s.api, { role: 'assistant', content: [{ type: 'text', text: `${reply}\n[Draft card values: ${describeDraft(out.draft!, snap.brand)}]` }] }],
            items: [...s.items, { kind: 'activity', label: out.label }, { kind: 'draft', draft: out.draft, state: 'open' }, { kind: 'assistant', text: reply }],
          }));
          setBusy(false);
          abort.current = null;
          return;
        }
      }
    } catch {
      /* fall back to the model */
    }

    // the data summary is worked out once per question, from the data as it is now
    let summary = '';
    try {
      summary = dataSummary(data());
    } catch {
      /* the questions still work, with lookups */
    }
    const draftNow = openDraftOf(current(live.current).items);
    // first, so the summary's length cap never cuts it
    if (draftNow) summary = `Open campaign draft card in this chat (propose_campaign updates it): ${describeDraft(draftNow.draft, data().brand)}\n\n${summary}`;
    const ctx = { ...context, dataSummary: summary };

    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        // the reply streams into a new assistant item, created on the first text
        let idx = -1;
        const res = await streamTurn(
          (live.current.chats.find(c => c.id === chatId) || EMPTY).api,
          ctx,
          delta =>
            upd(s => {
              const items = [...s.items];
              if (idx < 0) {
                items.push({ kind: 'assistant', text: '' });
                idx = items.length - 1;
              }
              const cur = items[idx] as { kind: 'assistant'; text: string };
              items[idx] = { ...cur, text: cur.text + delta };
              return { ...s, items };
            }),
          ctrl.signal
        );
        upd(s => ({ ...s, api: [...s.api, { role: 'assistant', content: res.content as Anthropic.Beta.BetaContentBlockParam[] }] }));

        if (res.stop_reason === 'tool_use') {
          const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
          const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
          const replies: string[] = [];
          for (const u of uses) {
            const chatNow = live.current.chats.find(c => c.id === chatId) || EMPTY;
            const open = openDraftOf(chatNow.items);
            const out = runTool(u.name, u.input, { ...data(), openDraft: open?.draft || null });
            if (out.reply) replies.push(out.reply);
            if (out.draft && out.replaceOpen && open) {
              const draft = out.draft;
              upd(s => ({ ...s, items: s.items.map((it, k) => (k === open.index && it.kind === 'draft' ? { ...it, draft } : it)) }));
              say({ kind: 'activity', label: out.label, error: out.isError });
            } else {
              say({ kind: 'activity', label: out.label, error: out.isError });
              if (out.draft) say({ kind: 'draft', draft: out.draft, state: 'open' });
            }
            results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out.result), is_error: out.isError || undefined });
          }
          // all results go back in one message
          upd(s => ({ ...s, api: [...s.api, { role: 'user', content: results }] }));
          // a drafted campaign speaks for itself: finish the turn here instead of asking the model for a reply
          if (replies.length === uses.length) {
            const reply = replies.join('\n\n');
            upd(s => ({
              ...s,
              api: [...s.api, { role: 'assistant', content: [{ type: 'text', text: reply }] }],
              items: [...s.items, { kind: 'assistant', text: reply }],
            }));
            return;
          }
          continue;
        }
        if (res.stop_reason === 'refusal') say({ kind: 'notice', tone: 'info', text: 'Claude declined to answer that. Try asking in a different way.' });
        if (res.stop_reason === 'max_tokens') say({ kind: 'notice', tone: 'info', text: 'The answer was too long and was cut off. Ask for a shorter answer.' });
        return;
      }
      say({ kind: 'notice', tone: 'info', text: 'That took too many steps. Try a more specific question.' });
    } catch (e: any) {
      if (e?.name === 'AbortError') {
        say({ kind: 'notice', tone: 'info', text: 'Stopped.' });
      } else {
        say({ kind: 'notice', tone: 'error', text: e?.message || 'Something went wrong.' });
      }
      // the conversation must end on a complete exchange: drop a turn that never finished
      upd(s => ({ ...s, api: trimToComplete(s.api) }));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  /** Mark a draft card as created or saved, and tell Claude with the next message. */
  const settleDraft = (index: number, outcome: 'created' | 'saved', campaignId: string, recordId?: string) => {
    update(s => {
      const items = [...s.items];
      const it = items[index];
      if (it?.kind === 'draft') items[index] = { ...it, state: outcome, campaignId, recordId };
      const note =
        outcome === 'created' ? `the user created campaign ${campaignId} from the draft card` : `the user saved the draft card as draft campaign ${campaignId}`;
      return { ...s, items, notes: [...s.notes, note] };
    });
  };

  /** The user changed a field on a draft card. */
  const editDraft = (index: number, draft: DraftFields) => {
    update(s => ({ ...s, items: s.items.map((it, k) => (k === index && it.kind === 'draft' && it.state === 'open' ? { ...it, draft } : it)) }));
  };

  /** A blank draft card, at once and without the model: the user fills it on the card or by describing the campaign. */
  const startDraft = () => {
    if (busy) return;
    setRestored(false);
    update(s => ({
      ...s,
      items: [
        ...s.items,
        { kind: 'user', text: 'New campaign' },
        { kind: 'assistant', text: "Here's a new campaign with the usual defaults. Click to fill it in, or just describe it (for example \"HCP treaters P1, awareness, Q3\") and I'll fill it for you." },
        { kind: 'draft', draft: blankDraft(), state: 'open' },
      ],
    }));
  };

  /** start a fresh chat; the current one stays in the history */
  const reset = () => {
    abort.current?.abort();
    setRestored(false);
    commit({ ...live.current, activeId: null });
  };

  const open = (id: string) => {
    if (id === live.current.activeId) return setRestored(false);
    abort.current?.abort();
    setRestored(false);
    commit({ ...live.current, activeId: id });
  };

  const remove = (id: string) => {
    if (id === live.current.activeId) abort.current?.abort();
    const h = live.current;
    commit({ activeId: h.activeId === id ? null : h.activeId, chats: h.chats.filter(c => c.id !== id) });
  };

  const chats: ChatSummary[] = [...history.chats]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }));

  return {
    items: state.items,
    busy,
    send,
    stop: () => abort.current?.abort(),
    reset,
    settleDraft,
    editDraft,
    startDraft,
    restored,
    resume: () => setRestored(false),
    chats,
    activeId: history.activeId,
    open,
    remove,
  };
}

/**
 * After an error the conversation may end with a user message whose answer never came, or with tool calls whose results
 * were never sent. Claude needs whole exchanges: cut back to the last finished assistant reply.
 */
function trimToComplete(api: ApiMessage[]): ApiMessage[] {
  let end = api.length;
  while (end > 0) {
    const m = api[end - 1];
    const hasToolUse = m.role === 'assistant' && Array.isArray(m.content) && m.content.some(b => (b as { type: string }).type === 'tool_use');
    if (m.role === 'assistant' && !hasToolUse) break;
    end--;
  }
  return api.slice(0, end);
}
