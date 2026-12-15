import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = Deno.env.get("RESTAURANT_DOMAINS_ALLOWED_ORIGIN") || "";
const headers = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8"
};
function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers });
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function readBoundedBody(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) throw new Error("empty");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("request body too large");
        throw new RangeError("too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}


Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (!allowedOrigin || request.headers.get("origin") !== allowedOrigin) return reply(403, { error: "Origin not allowed" });
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply(503, { error: "Domain verification service is not configured" });

  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "Authentication required" });
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await auth.auth.getUser(token);
  if (userError || !userData.user) return reply(401, { error: "Session is invalid or expired" });

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (!Number.isFinite(declaredLength) || declaredLength < 0) return reply(400, { error: "Invalid content length" });
  if (declaredLength > 4096) return reply(413, { error: "Domain request is too large" });
  let body: any;
  try {
    const rawBody = await readBoundedBody(request, 4096);
    body = JSON.parse(rawBody);
  } catch (error) {
    if (error instanceof RangeError && error.message === "too_large") return reply(413, { error: "Domain request is too large" });
    return reply(400, { error: "Invalid request body" });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => key !== "restaurant_id") ||
      typeof body.restaurant_id !== "string") {
    return reply(400, { error: "Domain request fields must use their expected data types" });
  }
  const restaurantId = body.restaurant_id;
  if (!uuid.test(restaurantId)) return reply(400, { error: "Invalid restaurant ID" });

  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const membership = await caller.from("restaurant_members").select("role")
    .eq("restaurant_id", restaurantId).eq("user_id", userData.user.id).maybeSingle();
  if (membership.error) return reply(503, { error: "Could not verify restaurant access" });
  if (membership.data?.role !== "owner") return reply(403, { error: "Restaurant owner access required" });

  const { data: domain, error: domainError } = await caller.from("restaurant_domains")
    .select("id,hostname,status,verification_token").eq("restaurant_id", restaurantId).maybeSingle();
  if (domainError) return reply(503, { error: "Could not load domain registration" });
  if (!domain) return reply(404, { error: "Register a domain before verifying it" });
  if (domain.status === "verified") return reply(200, { status: "verified", hostname: domain.hostname });

  const recordName = "_ameer-verify." + domain.hostname;
  let dns: any;
  try {
    const response = await fetch(
      "https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(recordName) + "&type=TXT",
      { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(8000) }
    );
    if (!response.ok) return reply(502, { error: "DNS verification provider is temporarily unavailable" });
    dns = await response.json();
  } catch {
    return reply(502, { error: "Could not query public DNS. Try again shortly." });
  }
  const found = (dns?.Answer || []).some((answer: any) => {
    if (Number(answer.type) !== 16 || typeof answer.data !== "string") return false;
    const value = answer.data.replace(/"/g, "").replace(/\s+/g, "");
    return value === domain.verification_token;
  });
  if (!found) return reply(409, {
    error: "TXT verification record was not found yet. Check the record name and value, wait for DNS propagation, then retry.",
    verification_name: recordName
  });

  const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const marked = await service.rpc("mark_restaurant_domain_verified", { p_restaurant_id: restaurantId, p_domain_id: domain.id, p_hostname: domain.hostname, p_verification_token: domain.verification_token });
  if (marked.error) return reply(409, { error: "Domain verification could not be finalized. Reload the domain settings and try again." });
  const row = Array.isArray(marked.data) ? marked.data[0] : marked.data;
  if (!row) return reply(409, { error: "Domain registration changed during verification. Reload and try again." });
  return reply(200, {
    status: "verified",
    hostname: row.hostname,
    verified_at: row.verified_at,
    note: "Ownership is verified. Hosting-provider routing and TLS activation are still required before the domain can serve the storefront."
  });
});
