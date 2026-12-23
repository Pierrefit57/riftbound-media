import type { APIRoute } from 'astro';
import { loadGameSets, saveGameSets } from '../../../lib/gameSets';

export const prerender = false;

export const GET: APIRoute = async () => {
  const sets = await loadGameSets(true);
  return new Response(JSON.stringify({ sets }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (locals.profile?.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Accès réservé aux administrateurs.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const incoming = Array.isArray(body) ? body : body?.sets;
    if (!Array.isArray(incoming) || incoming.length === 0) {
      return new Response(JSON.stringify({ error: 'Liste de sets invalide ou vide.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { sets, error } = await saveGameSets(incoming);
    if (error) {
      return new Response(JSON.stringify({ error }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true, sets }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Requête invalide.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
