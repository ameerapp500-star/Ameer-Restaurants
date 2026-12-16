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

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const codePattern = /^[a-z0-9][a-z0-9_-]{1,39}$/;
const currencies = new Set(["IQD", "USD", "SAR", "AED", "KWD", "EUR"]);
function validLimit(value: unknown): value is number | null {
  return value === null || (Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 1000000);
}
function validFeatures(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 40 &&
    value.every(item => typeof item === "string" && item.trim().length > 0 && item.length <= 80);
}

Deno.serve(async (request: Request) => {
  const headers = corsHeaders(request);
  const respond = (status: number, payload: Record<string, unknown>) => respond(status, payload, headers);
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  const requestOrigin = request.headers.get("origin") || "";
  const previewOrigin = /^https:\/\/[a-z0-9-]+\.ameer-restaurants\.pages\.dev$/.test(requestOrigin);
  if (!allowedOrigins.has(requestOrigin) && !previewOrigin) return respond(403, { error: "Origin not allowed" });
  if (request.method !== "GET" && request.method !== "POST") return respond(405, { error: "Method not allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return respond(503, { error: "Subscription service is not configured" });

  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return respond(401, { error: "Authentication required" });
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return respond(401, { error: "Session is invalid or expired" });
  const userId = authData.user.id;
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: admin, error: adminError } = await caller.rpc("is_current_platform_admin");
  if (adminError) return respond(503, { error: "Could not verify platform permissions" });
  if (admin !== true) return respond(403, { error: "Platform administrator access required" });

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  if (request.method === "GET") {
    const expiry = await db.rpc("platform_expire_ended_subscriptions");
    if (expiry.error) return respond(500, { error: "Could not refresh expired subscriptions" });
    const [plans, subscriptions, events, payments] = await Promise.all([
      db.from("subscription_plans").select("*").order("sort_order").order("created_at", { ascending: false }),
      db.rpc("platform_list_subscription_overview"),
      db.rpc("platform_list_subscription_events"),
      db.rpc("platform_list_subscription_payments")
    ]);
    if (plans.error || subscriptions.error || events.error || payments.error) {
      return respond(500, { error: "Could not load subscription data" });
    }
    return respond(200, {
      plans: plans.data || [],
      subscriptions: subscriptions.data || [],
      events: events.data || [],
      payments: payments.data || []
    });
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (!Number.isFinite(declaredLength) || declaredLength < 0) return respond(400, { error: "Invalid content length" });
  if (declaredLength > 16384) return respond(413, { error: "Subscription request is too large" });
  let body: any;
  try {
    const rawBody = await readBoundedBody(request, 16384);
    body = JSON.parse(rawBody);
  } catch (error) {
    if (error instanceof RangeError && error.message === "too_large") return respond(413, { error: "Subscription request is too large" });
    return respond(400, { error: "Invalid request body" });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.action !== "string") {
    return respond(400, { error: "Invalid subscription action request" });
  }

  if (body.action === "save_plan") {
    const allowedKeys = new Set(["action","id","name","code","description","billing_interval","currency","price_minor","max_menu_items","max_staff","custom_domain_enabled","features","is_active","sort_order"]);
    if (Object.keys(body).some(key => !allowedKeys.has(key)) ||
        (body.id !== undefined && body.id !== null && typeof body.id !== "string") ||
        typeof body.name !== "string" || typeof body.code !== "string" ||
        typeof body.description !== "string" || typeof body.billing_interval !== "string" ||
        typeof body.currency !== "string" || typeof body.custom_domain_enabled !== "boolean" ||
        typeof body.is_active !== "boolean" ||
        (body.sort_order !== undefined && typeof body.sort_order !== "number") ||
        (body.max_menu_items !== undefined && body.max_menu_items !== null && typeof body.max_menu_items !== "number") ||
        (body.max_staff !== undefined && body.max_staff !== null && typeof body.max_staff !== "number") ||
        (body.features !== undefined && !Array.isArray(body.features))) {
      return respond(400, { error: "Plan fields must use their expected data types." });
    }
    const id = body.id ?? null;
    const name = body.name.trim();
    const code = body.code.trim().toLowerCase();
    const description = body.description.trim();
    const interval = body.billing_interval;
    const currency = body.currency.toUpperCase();
    const price = body.price_minor;
    const maxItems = body.max_menu_items ?? null;
    const maxStaff = body.max_staff ?? null;
    const features = body.features ?? [];
    if ((id && !uuid.test(id)) || name.length < 2 || name.length > 80 || !codePattern.test(code) ||
        description.length > 500 || !["month", "year"].includes(interval) || !currencies.has(currency) ||
        !Number.isSafeInteger(price) || price < 0 || price > 100000000000 ||
        !validLimit(maxItems) || !validLimit(maxStaff) || !validFeatures(features) ||
        !Number.isInteger(body.sort_order ?? 0) || Math.abs(body.sort_order ?? 0) > 100000) {
      return respond(400, { error: "Plan data is invalid. Check name, code, interval, currency, price and limits." });
    }
    const payload = {
      ...(id ? { id } : {}), name, code, description, billing_interval: interval, currency,
      price_minor: price, max_menu_items: maxItems, max_staff: maxStaff,
      custom_domain_enabled: body.custom_domain_enabled, features,
      is_active: body.is_active, sort_order: body.sort_order ?? 0, updated_at: new Date().toISOString()
    };
    const saved = await db.from("subscription_plans").upsert(payload, { onConflict: "id" }).select("*").single();
    if (saved.error) return respond(400, { error: saved.error.message || "Could not save plan" });
    return respond(200, { plan: saved.data });
  }

  if (body.action === "schedule_cancellation") {
    if (Object.keys(body).some(key => !["action","subscription_id"].includes(key)) ||
        typeof body.subscription_id !== "string") {
      return respond(400, { error: "Subscription cancellation fields are invalid" });
    }
    const subscriptionId = body.subscription_id;
    if (!uuid.test(subscriptionId)) return respond(400, { error: "Subscription identifier is invalid" });
    const cancelled = await db.rpc("platform_schedule_subscription_cancellation", {
      p_subscription_id: subscriptionId, p_actor_user_id: userId
    });
    if (cancelled.error) return respond(409, { error: cancelled.error.message || "Could not schedule cancellation" });
    return respond(200, { cancel_at_period_end: true, effective_at: cancelled.data });
  }

  if (body.action === "assign_trial") {
    if (Object.keys(body).some(key => !["action","restaurant_id","plan_id","days"].includes(key)) ||
        typeof body.restaurant_id !== "string" || typeof body.plan_id !== "string") {
      return respond(400, { error: "Trial assignment fields are invalid" });
    }
    const restaurantId = body.restaurant_id;
    const planId = body.plan_id;
    const days = body.days;
    if (!uuid.test(restaurantId) || !uuid.test(planId) || !Number.isInteger(days) || days < 1 || days > 90) {
      return respond(400, { error: "Trial assignment data is invalid" });
    }
    const [restaurant, plan] = await Promise.all([
      db.from("restaurants").select("id").eq("id", restaurantId).maybeSingle(),
      db.from("subscription_plans").select("id").eq("id", planId).eq("is_active", true).maybeSingle()
    ]);
    if (restaurant.error || plan.error) return respond(500, { error: "Could not validate restaurant or plan" });
    if (!restaurant.data) return respond(404, { error: "Restaurant not found" });
    if (!plan.data) return respond(404, { error: "Active plan not found" });
    const assigned = await db.rpc("platform_assign_restaurant_trial", {
      p_restaurant_id: restaurantId,
      p_plan_id: planId,
      p_trial_days: days,
      p_actor_user_id: userId
    });
    if (assigned.error) return respond(409, { error: assigned.error.message || "Could not assign trial" });
    const row = Array.isArray(assigned.data) ? assigned.data[0] : assigned.data;
    if (!row?.subscription_id) return respond(500, { error: "Trial assignment did not return a subscription" });
    return respond(200, {
      subscription_id: row.subscription_id,
      status: row.status,
      current_period_start: row.current_period_start,
      current_period_end: row.current_period_end
    });
  }

  if (body.action === "record_payment") {
    const allowedKeys = new Set([
      "action", "subscription_id", "idempotency_key", "amount_minor", "currency",
      "payment_method", "reference", "notes"
    ]);
    if (Object.keys(body).some(key => !allowedKeys.has(key)) ||
        typeof body.subscription_id !== "string" ||
        !uuid.test(body.subscription_id) ||
        typeof body.idempotency_key !== "string" ||
        !uuid.test(body.idempotency_key) ||
        !Number.isSafeInteger(body.amount_minor) ||
        body.amount_minor <= 0 ||
        typeof body.currency !== "string" ||
        !currencies.has(body.currency) ||
        typeof body.payment_method !== "string" ||
        !["cash", "bank_transfer", "zaincash", "other"].includes(body.payment_method) ||
        (body.reference !== undefined && body.reference !== null && typeof body.reference !== "string") ||
        (body.notes !== undefined && body.notes !== null && typeof body.notes !== "string")) {
      return respond(400, { error: "Payment fields must use their expected data types." });
    }
    const reference = (body.reference || "").trim();
    const notes = (body.notes || "").trim();
    if (reference.length > 120 || notes.length > 500) {
      return respond(400, { error: "Payment reference or notes are too long." });
    }
    const recorded = await db.rpc("platform_record_subscription_payment", {
      p_subscription_id: body.subscription_id,
      p_idempotency_key: body.idempotency_key,
      p_amount_minor: body.amount_minor,
      p_currency: body.currency,
      p_payment_method: body.payment_method,
      p_reference: reference || null,
      p_notes: notes || null,
      p_actor_user_id: userId
    });
    if (recorded.error) {
      return respond(409, { error: recorded.error.message || "Could not record subscription payment" });
    }
    const row = Array.isArray(recorded.data) ? recorded.data[0] : recorded.data;
    if (!row?.payment_id) {
      return respond(500, { error: "Payment was not confirmed by the subscription service" });
    }
    return respond(200, { payment: row });
  }

  return respond(400, { error: "Unsupported subscription action" });
});
