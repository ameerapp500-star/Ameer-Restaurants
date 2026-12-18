import { createClient } from "npm:@supabase/supabase-js@2";
import { Image } from "npm:imagescript@4.0.1";

const configuredOrigins = (Deno.env.get("IMAGE_PROCESSOR_ALLOWED_ORIGIN") || "")
  .split(",").map(value => value.trim()).filter(Boolean);
const allowedOrigins = new Set([
  ...configuredOrigins,
  "https://storefront-olive-refresh.ameer-restaurants.pages.dev",
  "https://ameer-restaurants.pages.dev",
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;
const MAX_PIXELS = 2_600_000;
const MAX_EDGE = 3000;
const OUTPUT_EDGE = 1600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isAllowedOrigin(origin: string | null): origin is string {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" &&
      /^[a-z0-9-]+\.ameer-restaurants\.pages\.dev$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

function corsHeadersFor(origin: string | null) {
  const allowed = isAllowedOrigin(origin);
  return {
    ...(allowed ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
}

function reply(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: corsHeadersFor(origin) });
}

function dimensions(bytes: Uint8Array) {
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.subarray(start, start + length));

  if (bytes.length >= 24 &&
      bytes[0] === 0x89 && ascii(1, 3) === "PNG" &&
      ascii(12, 4) === "IHDR") {
    return {
      type: "image/png",
      width: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(16),
      height: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(20),
    };
  }

  if (bytes.length >= 20 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8X" && bytes.length >= 30) {
      const width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
      const height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
      return { type: "image/webp", width, height };
    }
    if (chunk === "VP8 " && bytes.length >= 30 &&
        bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return {
        type: "image/webp",
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    }
    if (chunk === "VP8L" && bytes.length >= 25 && bytes[20] === 0x2f) {
      const b1 = bytes[21], b2 = bytes[22], b3 = bytes[23], b4 = bytes[24];
      return {
        type: "image/webp",
        width: 1 + (((b2 & 0x3f) << 8) | b1),
        height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)),
      };
    }
    throw new Error("Unsupported WebP encoding");
  }

  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) { offset++; continue; }
      while (offset < bytes.length && bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const length = (bytes[offset] << 8) | bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length) break;
      const isStartOfFrame = [0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker);
      if (isStartOfFrame) {
        if (length < 7) break;
        return {
          type: "image/jpeg",
          height: (bytes[offset + 3] << 8) | bytes[offset + 4],
          width: (bytes[offset + 5] << 8) | bytes[offset + 6],
        };
      }
      offset += length;
    }
    throw new Error("Invalid or unsupported JPEG image");
  }

  throw new Error("Only JPEG, PNG, and WebP images are accepted");
}

async function readBoundedBody(request: Request, maximum: number) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximum) {
      await reader.cancel();
      throw new RangeError("Request body too large");
    }
    chunks.push(value);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function allowedPreviousPath(path: unknown, restaurantId: string, kind: string, menuItemId: string | null) {
  if (typeof path !== "string") return false;
  const objectId = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
  const file = objectId + "\\.(?:jpg|jpeg|png|webp)";
  if (kind === "logo") return new RegExp("^" + restaurantId + "/logo/" + file + "$", "i").test(path);
  if (kind === "cover") return new RegExp("^" + restaurantId + "/cover/" + file + "$", "i").test(path);
  return !!menuItemId && new RegExp("^" + restaurantId + "/items/" + menuItemId + "/" + file + "$", "i").test(path);
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin)) return reply(403, { error: "Origin not allowed" }, origin);
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(origin) });
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" }, origin);

  const authorization = request.headers.get("authorization") || "";
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return reply(401, { error: "Authentication required" }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return reply(503, { error: "Image processing service is not configured" }, origin);

  const declaredLengthHeader = request.headers.get("content-length");
  const declaredLength = declaredLengthHeader === null ? 0 : Number(declaredLengthHeader);
  if (!Number.isFinite(declaredLength) || declaredLength < 0) {
    return reply(400, { error: "Invalid content length" }, origin);
  }
  if (declaredLength > MAX_REQUEST_BYTES) return reply(413, { error: "Image request is too large" }, origin);

  let rawBody: Uint8Array;
  try {
    rawBody = await readBoundedBody(request, MAX_REQUEST_BYTES);
  } catch (error) {
    if (error instanceof RangeError) return reply(413, { error: "Image request is too large" }, origin);
    return reply(400, { error: "Invalid image request" }, origin);
  }
  if (rawBody.byteLength < 1) return reply(400, { error: "Empty image request" }, origin);

  let form: FormData;
  try {
    const bodyBuffer = new ArrayBuffer(rawBody.byteLength);
    new Uint8Array(bodyBuffer).set(rawBody);
    form = await new Response(bodyBuffer, {
      headers: { "Content-Type": request.headers.get("content-type") || "" },
    }).formData();
  } catch {
    return reply(400, { error: "Invalid image form" }, origin);
  }

  const allowedFormFields = new Set(["restaurant_id", "kind", "menu_item_id", "file"]);
  const entries = [...form.entries()];
  if (entries.some(([key]) => !allowedFormFields.has(key)) ||
      ["restaurant_id", "kind", "file"].some(key => form.getAll(key).length !== 1) ||
      form.getAll("menu_item_id").length > 1) {
    return reply(400, { error: "Invalid image form fields" }, origin);
  }
  const restaurantIdValue = form.get("restaurant_id");
  const kindValue = form.get("kind");
  const menuItemIdValue = form.get("menu_item_id");
  if (typeof restaurantIdValue !== "string" || typeof kindValue !== "string" ||
      (menuItemIdValue !== null && typeof menuItemIdValue !== "string")) {
    return reply(400, { error: "Image target fields must be text values" }, origin);
  }
  const restaurantId = restaurantIdValue;
  const kind = kindValue;
  const menuItemId = menuItemIdValue || null;
  const file = form.get("file");
  if (!UUID.test(restaurantId) || !["logo", "cover", "menu-item"].includes(kind)) {
    return reply(400, { error: "Invalid image target" }, origin);
  }
  if (kind === "menu-item" ? !menuItemId || !UUID.test(menuItemId) : !!menuItemId) {
    return reply(400, { error: "Invalid menu item target" }, origin);
  }
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_UPLOAD_BYTES) {
    return reply(413, { error: "Image must be between 1 byte and 5 MiB" }, origin);
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return reply(415, { error: "Only JPEG, PNG, and WebP images are accepted" }, origin);
  }

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await db.auth.getUser(tokenMatch[1]);
  if (authError || !authData.user) return reply(401, { error: "Session is invalid or expired" }, origin);

  const { data: membership, error: membershipError } = await db.from("restaurant_members")
    .select("role").eq("restaurant_id", restaurantId).eq("user_id", authData.user.id).maybeSingle();
  if (membershipError) return reply(500, { error: "Could not verify restaurant access" }, origin);
  const allowedRoles = kind === "menu-item" ? ["owner", "manager", "editor"] : ["owner", "manager"];
  if (!membership || !allowedRoles.includes(membership.role)) {
    return reply(403, { error: "You cannot upload this restaurant image" }, origin);
  }

  const table = kind === "menu-item" ? "menu_items" : "restaurants";
  const rowId = kind === "menu-item" ? menuItemId! : restaurantId;
  const column = kind === "logo" ? "logo_path" : kind === "cover" ? "cover_path" : "image_path";
  let rowQuery = db.from(table).select(column).eq("id", rowId);
  if (kind === "menu-item") rowQuery = rowQuery.eq("restaurant_id", restaurantId);
  const { data: row, error: rowError } = await rowQuery.maybeSingle();
  if (rowError) return reply(500, { error: "Could not verify image target" }, origin);
  if (!row) return reply(404, { error: "Image target was not found" }, origin);

  let imageBytes: Uint8Array;
  let uploadedPath: string | null = null;
  let pointerCommitted = false;
  try {
    imageBytes = new Uint8Array(await file.arrayBuffer());
    const header = dimensions(imageBytes);
    if (header.type !== file.type) return reply(415, { error: "Image content does not match its declared type" }, origin);
    if (!Number.isInteger(header.width) || !Number.isInteger(header.height) ||
        header.width < 1 || header.height < 1 ||
        header.width > MAX_EDGE || header.height > MAX_EDGE ||
        header.width * header.height > MAX_PIXELS) {
      return reply(413, { error: "Image dimensions exceed the allowed limit" }, origin);
    }

    const image = await Image.decode(imageBytes);
    if (image.width < 1 || image.height < 1 ||
        image.width > MAX_EDGE || image.height > MAX_EDGE ||
        image.width * image.height > MAX_PIXELS) {
      return reply(413, { error: "Decoded image dimensions exceed the allowed limit" }, origin);
    }
    const scale = Math.min(1, OUTPUT_EDGE / image.width, OUTPUT_EDGE / image.height);
    if (scale < 1) {
      image.resize({
        width: Math.max(1, Math.round(image.width * scale)),
        height: Math.max(1, Math.round(image.height * scale)),
      });
    }
    const normalized = await image.encodeWebP({ quality: 80, effort: 0, threads: 1 });
    if (normalized.byteLength < 1 || normalized.byteLength > MAX_UPLOAD_BYTES) {
      return reply(413, { error: "Processed image exceeds the allowed size" }, origin);
    }

    const folder = kind === "logo" ? "logo" : kind === "cover" ? "cover" : `items/${menuItemId}`;
    const path = `${restaurantId}/${folder}/${crypto.randomUUID()}.webp`;
    uploadedPath = path;
    const { error: uploadError } = await db.storage.from("restaurant-assets").upload(path, normalized, {
      contentType: "image/webp", cacheControl: "3600", upsert: false,
    });
    if (uploadError) {
      // Storage may report a transport failure after the object was persisted.
      // Remove the generated path defensively to avoid an orphaned WebP object.
      try { await db.storage.from("restaurant-assets").remove([path]); } catch { /* best-effort cleanup */ }
      return reply(500, { error: "Could not save processed image" }, origin);
    }

    // Compare-and-swap the image pointer so concurrent uploads cannot overwrite
    // a newer upload based on a stale read or delete another request's active file.
    const previousPath = (row as Record<string, string | null>)[column] ?? null;
    let updateQuery = db.from(table).update({ [column]: path }).eq("id", rowId);
    if (kind === "menu-item") updateQuery = updateQuery.eq("restaurant_id", restaurantId);
    updateQuery = previousPath === null
      ? updateQuery.is(column, null)
      : updateQuery.eq(column, previousPath);
    const { data: updated, error: updateError } = await updateQuery.select("id").maybeSingle();
    if (updateError || !updated) {
      await db.storage.from("restaurant-assets").remove([path]);
      if (updateError) return reply(500, { error: "Could not update image record" }, origin);
      return reply(409, { error: "Image was changed by another request. Please retry." }, origin);
    }

    pointerCommitted = true;
    if (previousPath !== null && allowedPreviousPath(previousPath, restaurantId, kind, menuItemId)) {
      await db.storage.from("restaurant-assets").remove([previousPath]);
    }
    return reply(200, { path, content_type: "image/webp", width: image.width, height: image.height }, origin);
  } catch {
    if (uploadedPath && !pointerCommitted) {
      try { await db.storage.from("restaurant-assets").remove([uploadedPath]); } catch { /* best-effort orphan cleanup */ }
    }
    return reply(415, { error: "Image could not be decoded or processed" }, origin);
  }
});
