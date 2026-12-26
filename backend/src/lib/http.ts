const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

export function reply(body: object, status = 200): Response {
  return Response.json(body, { status, headers: HEADERS });
}

export function replyToPreflight(): Response {
  return new Response(null, { status: 204, headers: HEADERS });
}

/** Compares secrets in constant time, so timing gives nothing away. */
export function isSameSecret(given: string, expected: string): boolean {
  const encoder = new TextEncoder();
  const [first, second] = [encoder.encode(given), encoder.encode(expected)];
  let difference = first.length ^ second.length;
  for (let index = 0; index < second.length; index += 1) {
    difference |= (first[index] ?? 0) ^ second[index];
  }
  return expected.length > 0 && difference === 0;
}
