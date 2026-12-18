import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = Deno.env.get("STOREFRONT_ALLOWED_ORIGIN") || "";
function isAllowedOrigin(origin: string | null): origin is string {
  if (!origin) return false;
  if (origin === allowedOrigin) return true;
  if (origin === "https://storefront-olive-refresh.ameer-restaurants.pages.dev") return true;
  if (origin === "https://ameer-restaurants.vercel.app") return true;
  return /^https:\/\/(?:[a-f0-9]{8}\.)?ameer-restaurants\.pages\.dev$/.test(origin) ||
    /^https:\/\/ameer-restaurants-[a-z0-9-]+-ameer-restaurants\.vercel\.app$/.test(origin);
}
function responseHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
}
function reply(status: number, body: Record<string, unknown>, origin: string) {
  return new Response(JSON.stringify(body), { status, headers: responseHeaders(origin) });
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
  const requestOrigin = request.headers.get("origin");
  if (!isAllowedOrigin(requestOrigin)) return new Response(JSON.stringify({ error: "Origin not allowed" }), { status: 403, headers: { "Content-Type": "application/json; charset=utf-8", "Vary": "Origin" } });
  if (request.method === "OPTIONS") return new Response("ok", { headers: responseHeaders(requestOrigin) });
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" }, requestOrigin);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return reply(503, { error: "Storefront service is not configured" }, requestOrigin);

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (!Number.isFinite(declaredLength) || declaredLength < 0) return reply(400, { error: "Invalid content length" }, requestOrigin);
  if (declaredLength > 4096) return reply(413, { error: "Storefront request is too large" }, requestOrigin);
  let body: any;
  try {
    const rawBody = await readBoundedBody(request, 4096);
    body = JSON.parse(rawBody);
  } catch (error) {
    if (error instanceof RangeError && error.message === "too_large") return reply(413, { error: "Storefront request is too large" }, requestOrigin);
    return reply(400, { error: "Invalid request" }, requestOrigin);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !["slug", "preview", "offset", "limit"].includes(key)) ||
      typeof body.slug !== "string" ||
      (body.preview !== undefined && typeof body.preview !== "boolean") ||
      (body.offset !== undefined && (!Number.isSafeInteger(body.offset) || body.offset < 0 || body.offset > 50000)) ||
      (body.limit !== undefined && (!Number.isSafeInteger(body.limit) || body.limit < 1 || body.limit > 48))) {
    return reply(400, { error: "Invalid storefront request" }, requestOrigin);
  }
  const slug = body.slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 60) {
    return reply(400, { error: "Invalid restaurant link" }, requestOrigin);
  }

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: restaurant, error: restaurantError } = await db.from("restaurants")
    .select("id,slug,name,description,logo_url,cover_url,logo_path,cover_path,template,brand_primary,brand_accent,currency,locale,phone,whatsapp,address,status")
    .eq("slug", slug).maybeSingle();
  if (restaurantError) return reply(500, { error: "Could not load restaurant" }, requestOrigin);
  if (!restaurant) return reply(200, { restaurant: null, categories: [], items: [] }, requestOrigin);

  if (restaurant.status !== "published") {
    if (restaurant.status !== "draft" || body.preview !== true) {
      return reply(200, { restaurant: null, categories: [], items: [] }, requestOrigin);
    }
    const authorization = request.headers.get("authorization") || "";
    const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer) return reply(200, { restaurant: null, categories: [], items: [] }, requestOrigin);
    const { data: authData, error: authError } = await db.auth.getUser(bearer);
    if (authError || !authData?.user) return reply(200, { restaurant: null, categories: [], items: [] }, requestOrigin);
    const { data: membership, error: membershipError } = await db.from("restaurant_members")
      .select("role").eq("restaurant_id", restaurant.id).eq("user_id", authData.user.id).maybeSingle();
    if (membershipError || !membership) return reply(200, { restaurant: null, categories: [], items: [] }, requestOrigin);
  }

  const entitlement = await db.rpc("restaurant_has_current_subscription", { target_restaurant: restaurant.id });
  if (entitlement.error) return reply(503, { error: "Could not verify restaurant subscription" }, requestOrigin);
  if (entitlement.data !== true) return reply(200, { restaurant: null, categories: [], items: [] }, requestOrigin);

  const offset = body.offset ?? 0;
  const limit = body.limit ?? 24;
  const [categoryResult, itemResult] = await Promise.all([
    db.from("menu_categories").select("id,name,description,sort_order")
      .eq("restaurant_id", restaurant.id).eq("is_visible", true).order("sort_order"),
    db.from("menu_items").select("id,category_id,name,description,image_url,image_path,price_minor,currency,status,sort_order")
      .eq("restaurant_id", restaurant.id).neq("status", "hidden").order("sort_order").order("id").range(offset, offset + limit)
  ]);
  if (categoryResult.error || itemResult.error) return reply(500, { error: "Could not load restaurant menu" }, requestOrigin);

  const categories = categoryResult.data || [];
  const categoryIds = new Set(categories.map((category: any) => category.id));
  const pageRows = itemResult.data || [];
  const hasMore = pageRows.length > limit;
  const items = pageRows.slice(0, limit).filter((item: any) => categoryIds.has(item.category_id));
  const paths = [restaurant.logo_path, restaurant.cover_path, ...items.map((item: any) => item.image_path)]
    .filter((path: unknown): path is string => typeof path === "string" && path.startsWith(restaurant.id + "/"));
  const uniquePaths = [...new Set(paths)];
  const signed = uniquePaths.length
    ? await db.storage.from("restaurant-assets").createSignedUrls(uniquePaths, 3600)
    : { data: [], error: null };
  if (signed.error) return reply(500, { error: "Could not prepare restaurant images" }, requestOrigin);
  const imageUrls = new Map((signed.data || []).map((entry: any) => [entry.path, entry.signedUrl]));

  const publicRestaurant = {
    ...restaurant,
    logo_url: restaurant.logo_path ? imageUrls.get(restaurant.logo_path) || null : restaurant.logo_url || null,
    cover_url: restaurant.cover_path ? imageUrls.get(restaurant.cover_path) || null : restaurant.cover_url || null
  };
  delete (publicRestaurant as any).logo_path;
  delete (publicRestaurant as any).cover_path;
  delete (publicRestaurant as any).status;
  const publicItems = items.map((item: any) => {
    const result = { ...item, image_url: item.image_path ? imageUrls.get(item.image_path) || null : item.image_url || null };
    delete (result as any).image_path;
    return result;
  });
  return reply(200, { restaurant: publicRestaurant, categories, items: publicItems, pagination: { offset, limit, has_more: hasMore, next_offset: hasMore ? offset + limit : null } }, requestOrigin);
});
