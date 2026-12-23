/**
 * The Tagging360 assistant: a chat that answers questions about campaigns, tactics, placements and creatives, and
 * drafts new campaigns. Shared by server.ts (local) and netlify/functions/assistant.mts (deployed).
 *
 * The portal's data lives in the browser (localStorage), so the tools run there: this server only calls Claude with a
 * fixed prompt and tool list, and streams the reply back. When Claude asks for a tool, the browser runs it and sends
 * the result in the next request. Creating a campaign always needs the user's click on the draft card: no tool here
 * can write anything.
 *
 * Credentials: ANTHROPIC_API_KEY (in .env locally, a Netlify environment variable when deployed). Never in the browser.
 */
import Anthropic from '@anthropic-ai/sdk';

export const ASSISTANT_MODEL = 'claude-opus-5-6';

const SYSTEM = `You are the Tagging360 assistant, built into the Tagging360 (DCTM) portal that Kite Pharma's brand, agency and analytics teams use to govern digital campaign taxonomy.

How the portal's data fits together:
- A campaign is named by the approved campaign taxonomy formula (country, therapeutic area, product, indication, messaging type, audience, segment name and value, campaign type, objective, dates). Each campaign has a system ID such as cp202612002. A marketer approves campaigns; a campaign an agency creates waits for that approval ("submitted"). A marketer's own campaigns are approved straight away.
- A tactic belongs to one approved campaign and says where it runs: channel, sub-channel, publisher, audience, landing page, dates. Tactic IDs look like TACT-2026-0215. Tactics need no approval.
- A placement belongs to one campaign and is linked to one or more of its tactics (IDs such as pl202612001).
- A creative is created on its own and can be added to any tactic; it carries the asset ID of the banner, file or email it uses (IDs such as cr202612003, asset IDs such as US-BIZ-00004).
- Email tactics can be sent through Brevo; the tool results show their send status when there is one.

How to work:
- Answer from the tools, never from memory. Look records up before you describe them, and never make up an ID, a name, a value or a number. If the tools don't have it, say so.
- The user only sees the portal's data for the brand and market they are signed in to (given below); that is all the tools can see too.
- To create a campaign, call propose_campaign straight away with what the user gave, leaving out fields they did not mention: it fills the form defaults and, for any value that does not match, lists the allowed ones. Use get_field_values only when the user asks what the options are, and then for all the fields you need in one call. It shows the user a draft card with Create and Save draft buttons. The campaign exists only after they click Create, so never say it has been created; say the draft is ready for them to check. If propose_campaign returns problems, fix them (ask the user when a choice is theirs) and call it again.
- Ask for what is missing in one short message, offering the allowed values when there are only a few. Don't ask for anything you can sensibly default; say which defaults you used.
- Creating tactics, placements and creatives, approving, editing and deleting are done on the portal's own pages; point the user there with the links the tools return.
- Keep answers short and scannable: a sentence or two, then a short list or a small table when it helps. Use only the links that tool results give you, as markdown links. Use plain, friendly language, sentence case, and no em dashes.`;

/** Fields propose_campaign takes, in the order the campaign form asks for them. */
const FORMULA_FIELDS = ['country', 'ta', 'indication', 'messaging_type', 'audience', 'segment_name', 'segment_value', 'campaign_type', 'objective'] as const;

export const ASSISTANT_TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  {
    name: 'portal_overview',
    description:
      'Counts for the signed-in brand and market: campaigns by status, tactics, placements, creatives, emails sent, and how many campaigns wait for approval. Use it for "how many", "what is pending" and general questions.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
    eager_input_streaming: true,
  },
  {
    name: 'find_records',
    description:
      'Search campaigns, tactics, placements or creatives by any words in their ID, name, taxonomy string, channel, publisher or asset ID. Returns short summaries with IDs and links, newest first. Leave query empty to list the latest.',
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['campaign', 'tactic', 'placement', 'creative'] },
        query: { type: 'string', description: 'Words to match; empty lists the latest records.' },
        status: {
          type: 'string',
          enum: ['any', 'draft', 'submitted', 'approved', 'rejected'],
          description: 'Campaigns only: filter by approval status. "submitted" means waiting for approval.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 25 },
      },
      required: ['type'],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: 'get_campaign',
    description:
      "Everything about one campaign: its formula values, taxonomy string, dates, status and review notes, and its tactics with their placements, creatives (with asset IDs) and email send status. Takes a campaign ID (cp...) or a tactic ID (the tactic's campaign is returned).",
    input_schema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Campaign ID such as cp202612002, or a tactic ID.' } },
      required: ['id'],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: 'get_field_values',
    description: "The allowed dictionary values for one or more campaign formula fields, in one call. Values must be used exactly as returned.",
    input_schema: {
      type: 'object',
      properties: { fields: { type: 'array', items: { type: 'string', enum: [...FORMULA_FIELDS] }, minItems: 1 } },
      required: ['fields'],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: 'propose_campaign',
    description:
      "Check a new campaign and show it to the user as a draft card they can create or save as a draft. Nothing is created by this call. The product is always the signed-in brand. Returns the taxonomy string, or the problems to fix (unknown values, missing fields, a duplicate campaign). Dates are YYYY-MM-DD; for an 'Always On' campaign type give the start date only (it runs to 31 December of that year).",
    input_schema: {
      type: 'object',
      properties: {
        campaign_name: { type: 'string', description: 'Free-text marketing name, not part of the formula.' },
        country: { type: 'string' },
        ta: { type: 'string', description: 'Therapeutic area' },
        indication: { type: 'string' },
        messaging_type: { type: 'string' },
        audience: { type: 'string' },
        segment_name: { type: 'string' },
        segment_value: { type: 'string' },
        campaign_type: { type: 'string' },
        objective: { type: 'string' },
        start_date: { type: 'string', description: 'YYYY-MM-DD' },
        end_date: { type: 'string', description: 'YYYY-MM-DD; leave out for Always On.' },
      },
      required: ['campaign_name', 'segment_name', 'segment_value', 'objective', 'start_date'],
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
export const NVIDIA_DEFAULT_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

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

async function runNvidia(messages: any[], context: AssistantContext, emit: (e: AssistantEvent) => void): Promise<void> {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) return emit({ t: 'error', status: 503, error: 'The assistant is not set up: NVIDIA_API_KEY is missing on the server.' });

  let r: Response;
  try {
    r = await fetch(NVIDIA_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL || NVIDIA_DEFAULT_MODEL,
        messages: toOpenAi(messages, context),
        tools: OA_TOOLS,
        tool_choice: 'auto',
        temperature: 0.2,
        max_tokens: 4096,
        stream: true,
      }),
    });
  } catch {
    return emit({ t: 'error', status: 502, error: 'NVIDIA could not be reached. Try again.' });
  }
  if (!r.ok || !r.body) {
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
    const { value, done } = await reader.read();
    if (done) break;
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
