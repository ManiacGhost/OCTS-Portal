/**
 * The Tagging360 assistant: a chat that answers questions about any of the portal's data (campaigns and their tactics,
 * placements, creatives and assets, the dictionary, templates, Content MDM, Journey Metadata, IVA/HVA, tagging strategy,
 * key messages and analytics) and drafts new campaigns. Shared by server.ts (local) and netlify/functions/assistant.mts.
 *
 * The portal's data lives in the browser (localStorage), so the tools run there, over a knowledge graph of every record
 * (src/services/assistant/graph.ts): this server only calls the model with a fixed prompt and tool list and streams the
 * reply back. When the model asks for a tool, the browser runs it and sends the result in the next request. Creating a
 * campaign always needs the user's click on the draft card: no tool here can write anything.
 *
 * Credentials: NVIDIA_API_KEY or ANTHROPIC_API_KEY (in .env locally, Netlify environment variables when deployed).
 */
import Anthropic from '@anthropic-ai/sdk';

export const ASSISTANT_MODEL = 'claude-opus-5-6';

/** the knowledge graph's node types (kept in step with NODE_TYPES in src/services/assistant/graph.ts) */
const NODE_TYPES = [
  'campaign', 'tactic', 'placement', 'creative', 'asset', 'email',
  'dict_field', 'dict_value', 'dict_change', 'dict_history', 'template_field',
  'content_mdm', 'journey', 'iva_slide', 'hva_element',
  'strategy_scope', 'dimension', 'topic', 'subtopic', 'program', 'analytics',
] as const;

const SYSTEM = `You are the Tagging360 assistant, built into the Tagging360 (DCTM) portal that Kite Pharma's brand, agency and analytics teams use to govern digital campaign taxonomy and content metadata.

All of the portal's data is in one knowledge graph of linked records. Node types:
- campaign (status, dates, formula values, taxonomy string; IDs like cp202612002), tactic (channel, publisher, audience; IDs like TACT-2026-0215), placement (pl...), creative (cr..., with an asset ID), asset (asset library files and email mailers, IDs like US-BIZ-00004), email (Brevo sends of email tactics).
- dict_field (the Kite dictionary: abbreviation, owner, used in, kind), dict_value (a field's approved values and abbreviations), dict_change (change requests: pending, approved, rejected), dict_history (the dictionary audit log), template_field (the PLD Data template).
- content_mdm (Content MDM asset records), journey (Journey Metadata records; linked to the Content MDM record of the same asset), iva_slide and hva_element (IVA/HVA tagging), strategy_scope (the brand's tagging strategy: dimensions chosen per channel and sub-channel), dimension (taxonomy dimensions), topic and subtopic (key messages), program, analytics (compliance totals, errors by platform, key-message coverage).
Links: campaign has_tactic / has_placement; tactic has_placement, uses_creative, sends_email; creative and email uses_asset; campaign and content_mdm uses_value a dict_value; dict_field has_value; dict_change and dict_history about_field; template_field from_field; strategy_scope includes_dimension; topic has_subtopic. Every link also works backwards (in_campaign, used_by_campaign, value_of, ...).

How to work:
- The "Data summary" below already has counts by type and status and the newest campaigns. Answer straight from it when it is enough: no tool call.
- Otherwise use as few calls as you can. search finds records by words, type, field values (where), links (linked_to) or counts them (group_by); get opens records with everything they link to. Several ids go in one get. Ask for what you need in one go rather than one record at a time.
- Answer from the data, never from memory, and never make up an ID, a name, a value or a number. If the data doesn't have it, say so. The user only sees data for the brand and market they are signed in to; so do the tools.
- To create a campaign (the only thing you can create), call propose_campaign straight away, in your first step, with every detail the user gave. Never ask questions first and never list the fields that are missing: the draft card lets the user pick anything missing with one click, and the portal writes the reply under the card for you. Turn loose words into values yourself: "doctors" is HCP, "treaters" is TREATER, "priority 1" is P1, "Q3" is start 2026-Q3 and end 2026-Q3, "next month" is the first of next month (use today's date). If an open draft card is listed in the Data summary, propose_campaign updates that card: pass only what the user wants changed. Pass new_draft true only when they ask for another, separate campaign. To copy an existing campaign ("like my last awareness campaign", "same as cp202612002 but for Q3"), pass based_on with its id or name (search first if you need the id) plus the changes. Nothing is created until the user clicks Create on the card, so never say it has been created.
- Everything else (tactics, placements, creatives, dictionary changes, approvals, edits) is done on the portal's own pages: point the user there with the links in the results.
- Keep answers short and scannable: a sentence or two, then a short list or a small table when it helps. Whenever you name a record, link it with the link its result gives, as a markdown link such as [Yescarta HCP brochure](/content-mdm?highlight=mdm3): the link opens the record's page and highlights it. Use only links the results give you; never make one up. Plain, friendly language, sentence case, no em dashes.`;

export const ASSISTANT_TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  {
    name: 'search',
    description:
      'Search the knowledge graph. Combine any of: query (words, IDs, abbreviations, loose phrases; typos are fine), types (limit to node types), where (field = value; prefix the value with ~ for "contains"), linked_to (only records linked to this record), group_by (count by a field instead of listing). Returns ids, titles, key fields and links. With no query it lists records (newest campaigns first for campaigns).',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        types: { type: 'array', items: { type: 'string', enum: [...NODE_TYPES] } },
        where: {
          type: 'object',
          description: 'Field filters, e.g. {"status": "pending approval"}, {"field_key": "segment_name"}, {"channel": "~email"}.',
          additionalProperties: { type: 'string' },
        },
        linked_to: { type: 'string', description: 'A record id, e.g. cp202608001 or dict_field:segment_name.' },
        group_by: { type: 'string', description: 'Count by this field (or "type") instead of listing.' },
        limit: { type: 'integer', minimum: 1, maximum: 40 },
      },
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: 'get',
    description:
      'Open up to 8 records at once, with all their fields and the records they link to, grouped by link. ids are graph ids from search (campaign:cp202608001) or plain record ids (cp202608001, US-BIZ-00004, segment_name). depth 2 also lists the links of the linked records (e.g. a campaign, its tactics and their creatives in one call).',
    input_schema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 8 },
        depth: { type: 'integer', enum: [1, 2] },
      },
      required: ['ids'],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: 'propose_campaign',
    description:
      "Fill a campaign draft card for the user to finish and create. Nothing is created by this call. Give every field the user mentioned (all are optional; missing ones are picked on the card). Values are matched to the dictionary loosely (case, plurals, everyday words). If a draft card is open, this updates it with the fields given. The product is always the signed-in brand. Dates: YYYY-MM-DD, YYYY-MM or YYYY-Qn; for an 'Always On' campaign type only the start month counts (it runs to 31 December).",
    input_schema: {
      type: 'object',
      properties: {
        campaign_name: { type: 'string', description: 'Free-text marketing name; leave out to have one suggested.' },
        country: { type: 'string' },
        ta: { type: 'string', description: 'Therapeutic area' },
        indication: { type: 'string' },
        messaging_type: { type: 'string' },
        audience: { type: 'string', description: 'HCP, DTC, DTP, MM, Managed Markets' },
        segment_name: { type: 'string', description: 'TREATER, REFERRER, BISPECIFIC, ALL' },
        segment_value: { type: 'string', description: 'P1, P2, P3' },
        campaign_type: { type: 'string', description: 'Always On, NBA, OE, Marketing led' },
        objective: { type: 'string', description: 'awareness, consideration, conversion, referral, ...' },
        start_date: { type: 'string', description: 'YYYY-MM-DD, YYYY-MM or YYYY-Qn' },
        end_date: { type: 'string', description: 'YYYY-MM-DD, YYYY-MM or YYYY-Qn; not needed for Always On.' },
        based_on: { type: 'string', description: 'Copy this existing campaign (id or name) first, then apply the other fields.' },
        new_draft: { type: 'boolean', description: 'Start a separate new card instead of updating the open one.' },
      },
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
];

export interface AssistantContext {
  userName?: string;
  role?: string;
  organization?: string;
  brand?: string;
  market?: string;
  today?: string;
  canCreateCampaigns?: boolean;
  dataSummary?: string;
}

export type AssistantEvent =
  | { t: 'text'; v: string }
  | { t: 'done'; message: { content: unknown[]; stop_reason: string | null; stop_details?: unknown } }
  | { t: 'error'; error: string; status?: number };

const clip = (v: unknown, n = 100) => (typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ').slice(0, n) : '');

function contextText(c: AssistantContext): string {
  return [
    'The signed-in user:',
    `- Name: ${clip(c.userName) || 'unknown'}; role: ${clip(c.role) || 'unknown'}; organization: ${clip(c.organization) || 'unknown'}`,
    `- Brand: ${clip(c.brand) || 'none chosen'}; market: ${clip(c.market) || 'unknown'}`,
    `- Today is ${clip(c.today, 20) || new Date().toISOString().slice(0, 10)}.`,
    c.canCreateCampaigns
      ? '- This user can create campaigns.'
      : "- This user's role cannot create campaigns: answer questions, but don't draft campaigns for them.",
    '',
    'Data summary (live, from the knowledge graph):',
    typeof c.dataSummary === 'string' && c.dataSummary.trim() ? c.dataSummary.slice(0, 6000) : '(not available: use the tools)',
  ].join('\n');
}

const MAX_BODY = 800_000;
const MAX_MESSAGES = 120;

/** A few requests per minute per address: the endpoint has no sign-in, so this keeps a stray loop from running up the bill. */
const recent = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const list = (recent.get(ip) || []).filter(t => now - t < 60_000);
  list.push(now);
  recent.set(ip, list);
  return list.length > 40;
}

/**
 * Runs one Claude turn and reports it through `emit`: text as it arrives, then the whole assistant message (its
 * content goes back unchanged in the next request, thinking blocks included).
 */
export async function runAssistant(bodyText: string, ip: string, emit: (e: AssistantEvent) => void): Promise<void> {
  if (bodyText.length > MAX_BODY) return emit({ t: 'error', status: 413, error: 'This conversation is too long. Start a new chat.' });
  if (rateLimited(ip || 'local')) return emit({ t: 'error', status: 429, error: 'Too many messages in a minute. Wait a moment and try again.' });

  let body: any;
  try {
    body = JSON.parse(bodyText || '{}');
  } catch {
    return emit({ t: 'error', status: 400, error: 'The request was not valid JSON.' });
  }
  const messages = body?.messages;
  const valid =
    Array.isArray(messages) &&
    messages.length > 0 &&
    messages.length <= MAX_MESSAGES &&
    messages[0]?.role === 'user' &&
    messages.every((m: any) => (m?.role === 'user' || m?.role === 'assistant') && (typeof m.content === 'string' || Array.isArray(m.content)));
  if (!valid) return emit({ t: 'error', status: 400, error: 'The conversation is not in the expected shape. Start a new chat.' });

  // which AI answers: AI_PROVIDER, or NVIDIA when only its key is set
  const provider = (process.env.AI_PROVIDER || (process.env.NVIDIA_API_KEY && !process.env.ANTHROPIC_API_KEY ? 'nvidia' : 'claude')).toLowerCase();
  if (provider === 'nvidia') return runNvidia(messages, body.context || {}, emit);

  let client: Anthropic;
  try {
    client = new Anthropic();
  } catch {
    return emit({ t: 'error', status: 503, error: 'The assistant is not set up: ANTHROPIC_API_KEY is missing on the server.' });
  }

  try {
    const stream = client.beta.messages.stream({
      model: ASSISTANT_MODEL,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      // if Claude declines a request, the API retries it on a fallback model in the same call
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
      system: [
        { type: 'text', text: SYSTEM },
        { type: 'text', text: contextText(body.context || {}) },
      ],
      tools: ASSISTANT_TOOLS,
      messages: messages as Anthropic.Beta.BetaMessageParam[],
    });
    stream.on('text', delta => emit({ t: 'text', v: delta }));
    const final = await stream.finalMessage();
    emit({ t: 'done', message: { content: final.content as unknown[], stop_reason: final.stop_reason, stop_details: final.stop_details ?? undefined } });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return emit({ t: 'error', status: 503, error: 'Claude rejected the API key. Check ANTHROPIC_API_KEY on the server.' });
    if (e instanceof Anthropic.RateLimitError) return emit({ t: 'error', status: 429, error: 'Claude is busy right now. Try again in a minute.' });
    if (e instanceof Anthropic.BadRequestError) return emit({ t: 'error', status: 400, error: `Claude could not read this conversation (${e.message}). Start a new chat.` });
    if (e instanceof Anthropic.APIError) return emit({ t: 'error', status: e.status || 502, error: `Claude answered with an error (${e.status ?? 'no status'}). Try again.` });
    const msg = (e as Error)?.message || '';
    if (/api.?key|auth/i.test(msg)) return emit({ t: 'error', status: 503, error: 'The assistant is not set up: ANTHROPIC_API_KEY is missing on the server.' });
    emit({ t: 'error', status: 502, error: 'Claude could not be reached. Try again.' });
  }
}

// ------------------------------------------------------------------------------------------------ NVIDIA
//
// NVIDIA's API catalog (build.nvidia.com) speaks the OpenAI chat format. The browser keeps the conversation in
// Claude's format, so it is converted on the way in, and the reply is converted back: text blocks, tool_use blocks
// and a Claude-style stop_reason. The browser side works the same with either AI.

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_TOTAL_MS = 75_000;
const NVIDIA_IDLE_MS = 20_000;
/** answers when the main model is busy (the free service queues the big models at peak times) */
export const NVIDIA_FALLBACK_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
export const NVIDIA_DEFAULT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

type OaMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string };

const blockText = (c: unknown) =>
  typeof c === 'string' ? c : Array.isArray(c) ? c.map(b => (b?.type === 'text' ? b.text : '')).join('') : '';

/** Claude-format messages to OpenAI-format messages. Thinking blocks are left out. */
function toOpenAi(messages: any[], context: AssistantContext): OaMessage[] {
  const out: OaMessage[] = [{ role: 'system', content: `${SYSTEM}\n\n${contextText(context)}` }];
  for (const m of messages) {
    if (typeof m.content === 'string') {
      out.push({ role: m.role, content: m.content });
      continue;
    }
    const blocks: any[] = m.content;
    if (m.role === 'assistant') {
      const calls = blocks
        .filter(b => b?.type === 'tool_use')
        .map(b => ({ id: String(b.id), type: 'function' as const, function: { name: String(b.name), arguments: JSON.stringify(b.input ?? {}) } }));
      out.push({ role: 'assistant', content: blockText(blocks) || null, ...(calls.length ? { tool_calls: calls } : {}) });
    } else {
      // tool results come straight after the assistant's tool calls, then any text the user wrote
      for (const b of blocks.filter(b => b?.type === 'tool_result'))
        out.push({ role: 'tool', tool_call_id: String(b.tool_use_id), content: typeof b.content === 'string' ? b.content : blockText(b.content) });
      const text = blockText(blocks);
      if (text) out.push({ role: 'user', content: text });
    }
  }
  return out;
}

const OA_TOOLS = ASSISTANT_TOOLS.map((t: any) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));

async function runNvidia(
  messages: any[],
  context: AssistantContext,
  emit: (e: AssistantEvent) => void,
  model = process.env.NVIDIA_MODEL || NVIDIA_DEFAULT_MODEL,
  fallback: string | null = process.env.NVIDIA_FALLBACK_MODEL || NVIDIA_FALLBACK_MODEL
): Promise<void> {
  // busy or stalled before saying anything: ask the smaller model once instead
  let said = false;
  const retry = () => {
    if (!fallback || fallback === model || said) return null;
    console.log(`[assistant] ${model} busy or stalled, asking ${fallback}`);
    return runNvidia(messages, context, emit, fallback, null);
  };
  const key = process.env.NVIDIA_API_KEY;
  if (!key) return emit({ t: 'error', status: 503, error: 'The assistant is not set up: NVIDIA_API_KEY is missing on the server.' });

  // a hosted model can stall: give up after a while with nothing arriving, or too long in all
  const ac = new AbortController();
  const overall = setTimeout(() => ac.abort(), NVIDIA_TOTAL_MS);
  let idle = setTimeout(() => ac.abort(), NVIDIA_IDLE_MS);
  const alive = () => {
    clearTimeout(idle);
    idle = setTimeout(() => ac.abort(), NVIDIA_IDLE_MS);
  };
  const stop = () => {
    clearTimeout(overall);
    clearTimeout(idle);
  };
  const started = Date.now();
  const slow = () => emit({ t: 'error', status: 504, error: 'The AI took too long to answer. Try again, or ask a narrower question.' });

  let r: Response;
  try {
    r = await fetch(NVIDIA_URL, {
      signal: ac.signal,
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        model,
        messages: toOpenAi(messages, context),
        tools: OA_TOOLS,
        tool_choice: 'auto',
        temperature: 0.2,
        max_tokens: 4096,
        stream: true,
      }),
    });
  } catch {
    stop();
    return retry() || (ac.signal.aborted ? slow() : emit({ t: 'error', status: 502, error: 'NVIDIA could not be reached. Try again.' }));
  }
  if (!r.ok || !r.body) {
    stop();
    if (r.status === 429 || r.status >= 500) {
      const again = retry();
      if (again) return again;
    }
    const detail = (await r.text().catch(() => '')).slice(0, 200);
    if (r.status === 401 || r.status === 403) return emit({ t: 'error', status: 503, error: 'NVIDIA rejected the API key. Check NVIDIA_API_KEY on the server.' });
    if (r.status === 429) return emit({ t: 'error', status: 429, error: 'The free NVIDIA key is over its rate limit. Wait a minute and try again.' });
    return emit({ t: 'error', status: 502, error: `NVIDIA answered with an error (${r.status}${detail ? `: ${detail}` : ''}).` });
  }

  // read the stream: text deltas go straight out, tool calls are put together piece by piece
  let text = '';
  let finish: string | null = null;
  const calls: { id: string; name: string; args: string }[] = [];
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    let part: ReadableStreamReadResult<Uint8Array>;
    try {
      part = await reader.read();
    } catch {
      stop();
      return retry() || slow();
    }
    const { value, done } = part;
    if (done) break;
    alive();
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      let chunk: any;
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      const delta = choice.delta || {};
      if (typeof delta.content === 'string' && delta.content) {
        text += delta.content;
        said = true;
        emit({ t: 'text', v: delta.content });
      }
      for (const tc of delta.tool_calls || []) {
        const idx = typeof tc.index === 'number' ? tc.index : calls.length;
        const c = (calls[idx] ||= { id: '', name: '', args: '' });
        if (tc.id) c.id = tc.id;
        if (tc.function?.name) c.name += tc.function.name;
        if (tc.function?.arguments) c.args += tc.function.arguments;
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }
  }

  stop();
  console.log(`[assistant] ${model} answered in ${Date.now() - started} ms (${calls.length ? calls.map(c => c.name).join(', ') : 'text'})`);
  const content: unknown[] = [];
  if (text) content.push({ type: 'text', text });
  calls.filter(c => c.name).forEach((c, n) => {
    let input: unknown = null; // not valid JSON: the browser answers with an error and the model tries again
    try {
      input = c.args.trim() ? JSON.parse(c.args) : {};
    } catch {
      /* keep null */
    }
    content.push({ type: 'tool_use', id: c.id || `call_${Date.now()}_${n}`, name: c.name, input });
  });
  const hasCalls = content.some((b: any) => b.type === 'tool_use');
  const stop_reason = hasCalls ? 'tool_use' : finish === 'length' ? 'max_tokens' : 'end_turn';
  if (!content.length) content.push({ type: 'text', text: '' });
  emit({ t: 'done', message: { content, stop_reason } });
}
