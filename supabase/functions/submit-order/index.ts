import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = Deno.env.get("ORDER_ALLOWED_ORIGIN") || "";
function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin",
  };
}

function isAllowedOrigin(origin: string | null): origin is string {
  if (!origin) return false;
  if (origin === allowedOrigin || origin === "https://ameer-restaurants.vercel.app" || origin === "https://storefront-olive-refresh.ameer-restaurants.pages.dev") return true;
  return /^https:\/\/(?:[a-f0-9]{8}\.)?ameer-restaurants\.pages\.dev$/.test(origin) ||
    /^https:\/\/ameer-restaurants-[a-z0-9-]+-ameer-restaurants\.vercel\.app$/.test(origin);
}

function response(status: number, body: Record<string, unknown>, origin = allowedOrigin) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, "0")).join("");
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

Deno.serve(async (request: Request) => {
  if (!allowedOrigin) return response(503, { error: "Order service is not configured" });
  const requestOrigin = request.headers.get("origin");
  if (!isAllowedOrigin(requestOrigin)) return response(403, { error: "Origin not allowed" });
  const reply = (status: number, body: Record<string, unknown>) => response(status, body, requestOrigin);
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(requestOrigin) });
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const rateSalt = Deno.env.get("ORDER_RATE_LIMIT_SALT");
  if (!supabaseUrl || !serviceKey || !rateSalt) {
    return reply(503, { error: "Order service is not configured" });
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (!Number.isFinite(declaredLength) || declaredLength < 0) return reply(400, { error: "Invalid content length" });
  if (declaredLength > 64 * 1024) return reply(413, { error: "Order request is too large" });
  let body: any;
  try {
    const rawBody = await readBoundedBody(request, 64 * 1024);
    body = JSON.parse(rawBody);
  } catch (error) {
    if (error instanceof RangeError && error.message === "too_large") return reply(413, { error: "Order request is too large" });
    return reply(400, { error: "Invalid JSON body" });
  }

  // Accept only the documented request contract; ignore no client-supplied fields.
  const allowedOrderFields = new Set([
    "restaurant_slug", "customer_name", "customer_phone",
    "delivery_address", "notes", "items", "idempotency_key", "preview",
  ]);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !allowedOrderFields.has(key)) ||
      typeof body.restaurant_slug !== "string" ||
      typeof body.customer_name !== "string" ||
      typeof body.customer_phone !== "string" ||
      (body.delivery_address !== undefined && typeof body.delivery_address !== "string") ||
      (body.notes !== undefined && typeof body.notes !== "string") ||
      typeof body.idempotency_key !== "string" ||
      (body.preview !== undefined && typeof body.preview !== "boolean")) {
    return reply(400, { error: "Order fields must use valid text values" });
  }

  const slug = body.restaurant_slug.trim().toLowerCase();
  const name = body.customer_name.trim();
  const phone = body.customer_phone.trim();
  const address = (body.delivery_address || "").trim();
  const notes = (body.notes || "").trim();
  const items = body.items;
  const idempotencyKey = body.idempotency_key.trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return reply(400, { error: "Invalid restaurant link" });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) return reply(400, { error: "Invalid order request key" });
  const phoneDigits = phone.replace(/\D/g, "");
  if (name.length < 2 || name.length > 100 ||
      !/^[+0-9().\s-]+$/.test(phone) ||
      phoneDigits.length < 5 || phoneDigits.length > 20) {
    return reply(400, { error: "Customer details are invalid" });
  }
  if (address.length > 500 || notes.length > 1000 || !Array.isArray(items) || items.length < 1 || items.length > 50) return reply(400, { error: "Order details are invalid" });
  if (items.some((item: any) =>
    !item || typeof item !== "object" || Array.isArray(item) ||
    Object.keys(item).some(key => key !== "menu_item_id" && key !== "quantity") ||
    typeof item.menu_item_id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.menu_item_id) ||
    !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50
  )) {
    return reply(400, { error: "Order items are invalid" });
  }

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: restaurant, error: restaurantError } = await supabase
    .from("restaurants").select("id,owner_user_id,status").eq("slug", slug).maybeSingle();
  if (restaurantError) return reply(500, { error: "Could not verify restaurant" });
  if (!restaurant) return reply(404, { error: "Restaurant is not available" });

  let previewOwnerId: string | null = null;
  if (body.preview === true) {
    const authorization = request.headers.get("authorization") || "";
    const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer) return reply(401, { error: "Sign in as the restaurant owner to test preview orders" });
    const { data: authData, error: authError } = await supabase.auth.getUser(bearer);
    if (authError || !authData?.user) return reply(401, { error: "Your sign-in session is invalid or expired" });
    if (restaurant.status !== "draft" || restaurant.owner_user_id !== authData.user.id) {
      return reply(403, { error: "Only the owner can submit orders from a draft preview" });
    }
    previewOwnerId = authData.user.id;
  } else if (restaurant.status !== "published") {
    return reply(404, { error: "Restaurant is not available" });
  }

  const entitlement = await supabase.rpc("restaurant_has_current_subscription", { target_restaurant: restaurant.id });
  if (entitlement.error) return reply(503, { error: "Could not verify restaurant subscription" });
  if (entitlement.data !== true) return reply(404, { error: "Restaurant is not accepting orders" });

  // Hosted Supabase traffic exposes the client address through Cloudflare's edge header.
  // Never trust the first X-Forwarded-For value: callers can prepend a forged address.
  const clientIp = request.headers.get("cf-connecting-ip")?.trim();
  if (!clientIp) return reply(503, { error: "Order rate limiting is temporarily unavailable" });
  const ipHash = await sha256(rateSalt + ":" + clientIp);
  const { data, error } = await supabase.rpc("submit_restaurant_order", {
    p_restaurant_slug: slug,
    p_customer_name: name,
    p_customer_phone: phone,
    p_delivery_address: address,
    p_notes: notes,
    p_items: items,
    p_idempotency_key: idempotencyKey,
    p_ip_hash: ipHash,
    p_preview_owner_user_id: previewOwnerId,
  });
  if (error) {
    if (error.message?.includes("Order rate limit exceeded")) return reply(429, { error: "Too many orders. Please try again later." });
    return reply(400, { error: "Could not submit this order. Check the order details and try again." });
  }
  return reply(data?.idempotent_replay ? 200 : 201, { order: data });
});
