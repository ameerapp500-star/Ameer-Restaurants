import { createClient } from "npm:@supabase/supabase-js@2";

const configuredOrigin = Deno.env.get("PLATFORM_ADMIN_ALLOWED_ORIGIN") || "";
const allowedOrigins = new Set([configuredOrigin, "https://ameer-restaurants.pages.dev"].filter(Boolean));
function corsHeaders(request: Request) {
  const requestOrigin = request.headers.get("origin") || "";
  const previewOrigin = /^https:\/\/[a-z0-9-]+\.ameer-restaurants\.pages\.dev$/.test(requestOrigin);
  const allowed = allowedOrigins.has(requestOrigin) || previewOrigin;
  return {
    ...(allowed && requestOrigin ? { "Access-Control-Allow-Origin": requestOrigin } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8"
  };
}
function reply(status: number, body: Record<string, unknown>, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers });
}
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
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

Deno.serve(async (request: Request) => {
  const headers = corsHeaders(request);
  const origin = request.headers.get("origin") || "";
  const previewOrigin = /^https:\/\/[a-z0-9-]+\.ameer-restaurants\.pages\.dev$/.test(origin);
  const allowed = allowedOrigins.has(origin) || previewOrigin;
  if (request.method === "OPTIONS") return new Response(allowed ? "ok" : "forbidden", { status: allowed ? 200 : 403, headers });
  if (!allowed) return reply(403, { error: "Origin not allowed" }, headers);
  if (request.method !== "GET" && request.method !== "POST") return reply(405, { error: "Method not allowed" }, headers);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply(503, { error: "Platform admin service is not configured" }, headers);

  const authorization = request.headers.get("authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "Authentication required" }, headers);

  const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user) return reply(401, { error: "Session is invalid or expired" }, headers);
  const userId = userData.user.id;

  const checkClient = createClient(url, anonKey, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: isAdmin, error: adminCheckError } = await checkClient.rpc("is_current_platform_admin");
  if (adminCheckError) return reply(503, { error: "Could not verify platform permissions" }, headers);
  if (isAdmin !== true) return reply(403, { error: "Platform administrator access required" }, headers);

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  if (request.method === "GET") {
    const [restaurants, total, published, suspended, drafts, orders, audit, applications, usage] = await Promise.all([
      db.from("restaurants").select("id,name,slug,status,created_at,owner_user_id").order("created_at", { ascending: false }).limit(100),
      db.from("restaurants").select("id", { count: "exact", head: true }),
      db.from("restaurants").select("id", { count: "exact", head: true }).eq("status", "published"),
      db.from("restaurants").select("id", { count: "exact", head: true }).eq("status", "suspended"),
      db.from("restaurants").select("id", { count: "exact", head: true }).eq("status", "draft"),
      db.from("orders").select("id", { count: "exact", head: true }),
      db.rpc("platform_admin_recent_audit"),
      db.from("restaurant_applications").select("id,business_name,business_type,city,address,phone,evidence_url,proof_notes,created_at")
        .eq("status", "pending").order("created_at", { ascending: true }).limit(100),
      db.rpc("platform_admin_usage_snapshot")
    ]);
    if ([restaurants,total,published,suspended,drafts,orders,audit,applications].some(result => result.error)) {
      return reply(500, { error: "Could not load platform overview" }, headers);
    }
    return reply(200, {
      stats: { restaurants: total.count || 0, published: published.count || 0, suspended: suspended.count || 0, drafts: drafts.count || 0, orders: orders.count || 0 },
      restaurants: restaurants.data || [],
      audit: audit.data || [],
      applications: applications.data || [],
      usage: usage.error
        ? { status: "unavailable", reason: "Usage snapshot migration is not installed or the metrics query failed." }
        : { ...(usage.data || {}), status: "available",
            egress: { status: "unavailable", reason: "Provider bandwidth metrics require authorized provider analytics access." },
            quotas: { status: "unavailable", reason: "Provider plan quotas are not exposed through the connected project API." } }
    }, headers);
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (!Number.isFinite(declaredLength) || declaredLength < 0) return reply(400, { error: "Invalid content length" }, headers);
  if (declaredLength > 16384) return reply(413, { error: "Platform request is too large" }, headers);
  let body: any;
  try { body = JSON.parse(await readBoundedBody(request, 16384)); }
  catch (error) {
    if (error instanceof RangeError && error.message === "too_large") return reply(413, { error: "Platform request is too large" }, headers);
    return reply(400, { error: "Invalid request body" }, headers);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.action !== "string") {
    return reply(400, { error: "Invalid platform action" }, headers);
  }

  if (body.action === "approve_application" || body.action === "reject_application") {
    if (Object.keys(body).some(key => !["application_id", "action", "review_note"].includes(key)) ||
        typeof body.application_id !== "string" ||
        (body.review_note !== undefined && (typeof body.review_note !== "string" || body.review_note.length > 1000)) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.application_id)) {
      return reply(400, { error: "Invalid restaurant application review fields" }, headers);
    }
    const { data, error } = await db.rpc("platform_admin_review_restaurant_application", {
      p_application_id: body.application_id,
      p_action: body.action === "approve_application" ? "approve" : "reject",
      p_actor_user_id: userId,
      p_review_note: body.review_note || null
    });
    if (error) {
      const message = error.message || "Could not review restaurant application";
      if (message.includes("not found")) return reply(404, { error: "Application not found" }, headers);
      if (message.includes("Only pending")) return reply(409, { error: message }, headers);
      return reply(400, { error: message }, headers);
    }
    return reply(200, data || { ok: true }, headers);
  }

  if (body.action === "suspend" || body.action === "restore") {
    if (Object.keys(body).some(key => !["restaurant_id", "action"].includes(key)) ||
        typeof body.restaurant_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.restaurant_id)) {
      return reply(400, { error: "Invalid restaurant status fields" }, headers);
    }
    const { data, error } = await db.rpc("platform_admin_set_restaurant_status", {
      p_restaurant_id: body.restaurant_id,
      p_action: body.action,
      p_actor_user_id: userId
    });
    if (error) {
      const message = error.message || "Could not update restaurant status";
      if (message.includes("not found")) return reply(404, { error: "Restaurant not found" }, headers);
      if (message.includes("Only suspended")) return reply(409, { error: message }, headers);
      return reply(400, { error: message }, headers);
    }
    return reply(200, data || { ok: true }, headers);
  }
  return reply(400, { error: "Unsupported platform action" }, headers);
});
