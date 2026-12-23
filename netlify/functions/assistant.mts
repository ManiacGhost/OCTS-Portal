// The Tagging360 assistant on Netlify: ANTHROPIC_API_KEY is a site environment variable (Netlify > Site configuration >
// Environment variables), never in the browser. Same code as server.ts uses locally (ai/assistant.ts).
import { runAssistant } from '../../ai/assistant';

// context.ip is the caller's address (Netlify's function context)
export default async (request: Request, context: { ip?: string }) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const bodyText = await request.text();
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      await runAssistant(bodyText, context.ip || '', e => controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)));
      controller.close();
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' } });
};

export const config = { path: '/api/assistant' };
