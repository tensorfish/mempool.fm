// Stateless Cloudflare Worker for mempool.fm (Free Tier, zero Durable Objects).
// Serves edge-cached PBS CORS proxy endpoints (/api/pbs/slot/:slot, /api/pbs/delivered),
// /api/health, and falls through to static assets via env.ASSETS.

const PBS_SHOW_BASE = 'https://pbs.show';
const DIRECT_RELAYS = [
  { id: 'ultrasound', url: 'https://relay.ultrasound.money' },
  { id: 'titan', url: 'https://titanrelay.xyz' },
  { id: 'flashbots', url: 'https://boost-relay.flashbots.net' },
];

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'Content-Type',
};

async function fetchJsonWithTimeout(url, timeoutMs = 5000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function jsonResponse(body, { status = 200, cacheControl = 'no-store' } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': cacheControl,
      ...CORS_HEADERS,
    },
  });
}

async function fetchSlotFromDirectRelays(slot) {
  const [delivResults, bidResults] = await Promise.all([
    Promise.allSettled(
      DIRECT_RELAYS.map((r) =>
        fetchJsonWithTimeout(
          `${r.url}/relay/v1/data/bidtraces/proposer_payload_delivered?slot=${slot}`,
          5000
        ).then((rows) => ({ relayId: r.id, rows: Array.isArray(rows) ? rows : [] }))
      )
    ),
    Promise.allSettled(
      DIRECT_RELAYS.map((r) =>
        fetchJsonWithTimeout(
          `${r.url}/relay/v1/data/bidtraces/builder_blocks_received?slot=${slot}&limit=400`,
          5000
        ).then((rows) => ({ relayId: r.id, rows: Array.isArray(rows) ? rows : [] }))
      )
    ),
  ]);

  let delivered = null;
  const deliveredRelays = [];
  for (const res of delivResults) {
    if (res.status !== 'fulfilled') continue;
    const match = res.value.rows.find((row) => Number(row.slot) === slot);
    if (match) {
      deliveredRelays.push(res.value.relayId);
      if (!delivered) delivered = { ...match };
    }
  }
  if (delivered) {
    delivered.relays = deliveredRelays;
  }

  const bids = [];
  for (const res of bidResults) {
    if (res.status !== 'fulfilled') continue;
    for (const bid of res.value.rows) {
      bids.push({ ...bid, _relay: res.value.relayId });
    }
  }

  return { delivered, bids };
}

async function handlePbsSlot(request, slotStr, ctx) {
  const slot = Number(slotStr);
  if (!/^\d+$/.test(slotStr) || !Number.isSafeInteger(slot) || slot <= 0) {
    return jsonResponse({ error: 'Invalid slot number' }, { status: 400 });
  }

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(new URL(`/api/pbs/slot/${slot}`, request.url).toString(), {
    method: 'GET',
  });

  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  // 1. Try pbs.show first (5s timeout)
  try {
    const raw = await fetchJsonWithTimeout(`${PBS_SHOW_BASE}/api/slot/${slot}`, 5000);
    const hasData = Boolean(raw && (raw.delivered || (raw.cols?.v && raw.cols.v.length > 0)));
    if (hasData) {
      const resp = jsonResponse(
        {
          source: 'pbs.show',
          slot,
          raw,
          delivered: raw.delivered || null,
          bids: null,
        },
        {
          status: 200,
          cacheControl: raw.delivered ? 'public, max-age=3600' : 'public, max-age=5',
        }
      );
      if (cache && raw.delivered && ctx?.waitUntil) {
        ctx.waitUntil(cache.put(cacheKey, resp.clone()));
      }
      return resp;
    }
  } catch {
    // Fall through to direct MEV-Boost relays
  }

  // 2. Fallback to direct MEV-Boost relays
  const { delivered, bids } = await fetchSlotFromDirectRelays(slot);
  const hasRelayData = Boolean(delivered || bids.length > 0);
  const resp = jsonResponse(
    {
      source: 'direct-relays',
      slot,
      raw: null,
      delivered,
      bids,
    },
    {
      status: 200,
      cacheControl: hasRelayData ? 'public, max-age=3600' : 'public, max-age=5',
    }
  );
  if (cache && hasRelayData && ctx?.waitUntil) {
    ctx.waitUntil(cache.put(cacheKey, resp.clone()));
  }
  return resp;
}

async function handlePbsDelivered(request, url, ctx) {
  const rawLimit = Number(url.searchParams.get('limit') || 12);
  const limit = Math.max(1, Math.min(25, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 12));

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(
    new URL(`/api/pbs/delivered?limit=${limit}`, request.url).toString(),
    { method: 'GET' }
  );

  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  for (const relay of DIRECT_RELAYS) {
    try {
      const items = await fetchJsonWithTimeout(
        `${relay.url}/relay/v1/data/bidtraces/proposer_payload_delivered?limit=${limit}`,
        5000
      );
      if (Array.isArray(items) && items.length > 0) {
        const resp = jsonResponse(
          {
            source: 'direct-relays',
            relay: relay.id,
            items,
          },
          { status: 200, cacheControl: 'public, max-age=6' }
        );
        if (cache && ctx?.waitUntil) {
          ctx.waitUntil(cache.put(cacheKey, resp.clone()));
        }
        return resp;
      }
    } catch {
      // Try next relay
    }
  }

  return jsonResponse(
    { source: 'direct-relays', relay: null, items: [] },
    { status: 200, cacheControl: 'public, max-age=5' }
  );
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/health') {
      return jsonResponse({
        ok: true,
        runtime: 'cloudflare-worker',
        syncMode: 'serverless-1-block-lag',
      });
    }

    if (pathname === '/api/pbs/delivered') {
      return handlePbsDelivered(request, url, ctx);
    }

    if (pathname.startsWith('/api/pbs/slot/')) {
      const slotStr = pathname.slice('/api/pbs/slot/'.length).split('/')[0];
      return handlePbsSlot(request, slotStr, ctx);
    }

    // Fall through to Cloudflare static assets binding
    if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
