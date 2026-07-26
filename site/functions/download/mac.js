// Cloudflare Pages Function: streams the DMG from a private R2 bucket so visitors
// only ever see https://wisprvibe.com/download/mac in the URL bar.
//
// Required setup (do once):
//   Pages project -> Settings -> Functions -> Bindings -> R2 bucket binding
//     Variable name: DOWNLOADS
//     R2 bucket:     wisprvibe
//   Then redeploy.

const FILENAME = 'WisprVibe-0.3.0-arm64.dmg';
const CONTENT_TYPE = 'application/x-apple-diskimage';

function baseHeaders(obj) {
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('content-type', CONTENT_TYPE);
  headers.set('content-disposition', `attachment; filename="${FILENAME}"`);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'public, max-age=3600');
  return headers;
}

// Parse a single-range HTTP "Range" header into the shape R2.get() expects.
// Accepts "bytes=0-", "bytes=0-100", "bytes=-500".
function parseRange(rangeHeader) {
  if (!rangeHeader) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return 'invalid';
  const [, startStr, endStr] = match;
  if (startStr === '' && endStr === '') return 'invalid';
  if (startStr === '') {
    // "-N" -> last N bytes
    return { suffix: parseInt(endStr, 10) };
  }
  const offset = parseInt(startStr, 10);
  if (endStr === '') return { offset };
  const end = parseInt(endStr, 10);
  if (end < offset) return 'invalid';
  return { offset, length: end - offset + 1 };
}

export async function onRequestGet({ env, request }) {
  if (!env || !env.DOWNLOADS) {
    return new Response('Download unavailable', { status: 500 });
  }

  const range = parseRange(request.headers.get('range'));
  if (range === 'invalid') {
    return new Response('Invalid Range header', { status: 416 });
  }

  const obj = range
    ? await env.DOWNLOADS.get(FILENAME, { range })
    : await env.DOWNLOADS.get(FILENAME);

  if (!obj) {
    return new Response('Not found', { status: 404 });
  }

  const headers = baseHeaders(obj);

  if (range) {
    const offset = (obj.range && obj.range.offset) || 0;
    const length =
      (obj.range && obj.range.length != null && obj.range.length) ||
      (obj.range && obj.range.suffix != null && obj.range.suffix) ||
      obj.size - offset;
    headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    headers.set('content-length', String(length));
    return new Response(obj.body, { status: 206, headers });
  }

  headers.set('content-length', String(obj.size));
  return new Response(obj.body, { status: 200, headers });
}

export async function onRequestHead({ env }) {
  if (!env || !env.DOWNLOADS) {
    return new Response(null, { status: 500 });
  }
  const obj = await env.DOWNLOADS.head(FILENAME);
  if (!obj) {
    return new Response(null, { status: 404 });
  }
  const headers = baseHeaders(obj);
  headers.set('content-length', String(obj.size));
  return new Response(null, { status: 200, headers });
}
