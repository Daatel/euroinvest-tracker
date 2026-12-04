/**
 * Serverless Function (Vercel) — Persistência em Nuvem via Upstash Redis / Vercel KV REST API
 * Zero dependências externas (usa fetch nativo do Node 18+).
 */

const REDIS_KEY = 'euroinvest:avaliacao:v1';

function getRedisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  return {
    url: url.replace(/\/+$/, ''),
    token,
    configured: Boolean(url && token)
  };
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const { url, token, configured } = getRedisConfig();
  if (!configured) {
    return res.status(200).json({
      ok: false,
      configured: false,
      error: 'Banco em nuvem não configurado (variáveis KV_REST_API_URL / UPSTASH_REDIS_REST_URL ausentes).'
    });
  }

  try {
    if (req.method === 'GET') {
      const resp = await fetch(`${url}/get/${encodeURIComponent(REDIS_KEY)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(502).json({ ok: false, configured: true, error: `Erro Upstash GET (${resp.status}): ${errText}` });
      }

      const json = await resp.json();
      let data = null;
      if (typeof json.result === 'string' && json.result.length > 0) {
        data = JSON.parse(json.result);
      } else if (json.result && typeof json.result === 'object') {
        data = json.result;
      }

      return res.status(200).json({ ok: true, configured: true, data });
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') {
        body = JSON.parse(body);
      }

      if (!body || !Array.isArray(body.pregoes)) {
        return res.status(400).json({ ok: false, configured: true, error: 'Payload inválido: campo pregoes[] obrigatório.' });
      }

      const payloadToStore = {
        ...body,
        updatedAt: new Date().toISOString()
      };

      const resp = await fetch(`${url}/set/${encodeURIComponent(REDIS_KEY)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain; charset=utf-8'
        },
        body: JSON.stringify(payloadToStore)
      });

      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(502).json({ ok: false, configured: true, error: `Erro Upstash SET (${resp.status}): ${errText}` });
      }

      return res.status(200).json({ ok: true, configured: true, updatedAt: payloadToStore.updatedAt });
    }

    return res.status(405).json({ ok: false, configured: true, error: 'Método não permitido.' });
  } catch (err) {
    return res.status(500).json({ ok: false, configured: true, error: err?.message || 'Erro interno ao acessar banco em nuvem.' });
  }
}
