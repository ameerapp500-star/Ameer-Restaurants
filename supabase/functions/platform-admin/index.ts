import { createClient } from "npm:@supabase/supabase-js@2";

const origin = Deno.env.get("PLATFORM_ADMIN_ALLOWED_ORIGIN") || "";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Vary": "Origin",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8"
};
function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (!origin || request.headers.get("origin") !== origin) return reply(403, { error: "Origin not allowed" });
  if (request.method !== "GET" && request.method !== "POST") return reply(405, { error: "Method not allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply(503, { error: "Platform admin service is not configured" });

  const authorization = request.headers.get("authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(401, { error: "Authentication required" });

  const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user) return reply(401, { error: "Session is invalid or expired" });
  const userId = userData.user.id;

  const checkClient = createClient(url, anonKey, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: isAdmin, error: adminCheckError } = await checkClient.rpc("is_current_platform_admin");
  if (adminCheckError) return reply(503, { error: "Could not verify platform permissions" });
  if (isAdmin !== true) return reply(403, { error: "Platform administrator access required" });

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  if (request.method === "GET") {
    const [restaurants, total, published, suspended, drafts, orders] = await Promise.all([
      db.from("restaurants").select("id,name,slug,status,created_at,owner_user_id").order("created_at", { ascending: false }).limit(100),
      db.from("restaurants").select("id", { count: "exact", head: true }),
      db.from("restaurants").select("id", { count: "exact", head: true }).eq("status", "published"),
      db.from("restaurants").select("id", { count: "exact", head: true }).eq("status", "suspended"),
      db.from("restaurants").select("id", { count: "exact", head: true }).eq("status", "draft"),
      db.from("orders").select("id", { count: "exact", head: true })
    ]);
    if (restaurants.error || total.error || published.error || suspended.error || drafts.error || orders.error) {
      return reply(500, { error: "Could not load platform overview" });
    }
    return reply(200, {
      stats: { restaurants: total.count || 0, published: published.count || 0, suspended: suspended.count || 0, drafts: drafts.count || 0, orders: orders.count || 0 },
      restaurants: restaurants.data || []
    });
  }

  let body: any;
  try { body = await request.json(); } catch { return reply(400, { error: "Invalid request body" }); }
  const restaurantId = String(body?.restaurant_id || "");
  const action = body?.action;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(restaurantId)) {
    return reply(400, { error: "Invalid restaurant ID" });
  }
  if (action !== "suspend" && action !== "restore") return reply(400, { error: "Unsupported action" });

  const { data: restaurant, error: loadError } = await db.from("restaurants")
    .select("id,status").eq("id", restaurantId).maybeSingle();
  if (loadError) return reply(500, { error: "Could not load restaurant" });
  if (!restaurant) return reply(404, { error: "Restaurant not found" });
  if (action === "suspend" && restaurant.status === "suspended") return reply(200, { ok: true, unchanged: true });
  if (action === "restore" && restaurant.status !== "suspended") return reply(409, { error: "Only suspended restaurants can be restored" });

  const nextStatus = action === "suspend" ? "suspended" : "draft";
  const { data: updated, error: updateError } = await db.from("restaurants")
    .update({ status: nextStatus }).eq("id", restaurantId).eq("status", restaurant.status)
    .select("id,status").maybeSingle();
  if (updateError || !updated) return reply(409, { error: "Restaurant status changed; refresh and try again" });

  const { error: auditError } = await db.schema("private").from("platform_admin_audit").insert({
    actor_user_id: userId,
    action: action === "suspend" ? "restaurant_suspended" : "restaurant_restored",
    restaurant_id: restaurantId,
    previous_status: restaurant.status,
    new_status: nextStatus
  });
  if (auditError) return reply(500, { error: "Status changed but audit logging failed; contact support" });
  return reply(200, { ok: true, restaurant: updated });
});
