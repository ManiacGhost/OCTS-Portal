// Brevo email sending on Netlify: the API key is the site's BREVO_API_KEY environment variable (Netlify > Site
// configuration > Environment variables), never in the browser. Same proxy as server.ts uses locally (brevo/proxy.ts).
import { brevoProxy } from '../../brevo/proxy';

export default async (request: Request) => {
  const url = new URL(request.url);
  const out = await brevoProxy({
    method: request.method,
    path: url.pathname.slice('/api/brevo'.length),
    search: url.search,
    bodyText: request.method === 'GET' ? '' : await request.text(),
    apiKey: process.env.BREVO_API_KEY,
  });
  return new Response(JSON.stringify(out.body), { status: out.status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};

export const config = { path: '/api/brevo/*' };
