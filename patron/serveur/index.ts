// Atelier patron : relais vers Gemini. La clé reste ici, le navigateur ne la voit jamais.
// Secrets attendus : GEMINI_API_KEY, CODE_ACCES (8 caractères minimum). CODE_ACCESS et ACCESS_CODE sont acceptés, quelle que soit la casse.
const ORIGINES = ["https://chariftribak.github.io"];
const MODELES = { analyse: Deno.env.get("MODELE_ANALYSE") ?? "gemini-3.8-flash", image: Deno.env.get("MODELE_IMAGE") ?? "gemini-nano-banana-3" };
const QUOTA = { analyse: 300, image: 40 }; // par jour, pour tout le site
const URL_BASE = Deno.env.get("SUPABASE_URL")!;

function codeAcces(): string {
  const exact = Deno.env.get("CODE_ACCES"); if (exact?.trim()) return exact.trim();
  const k = Object.keys(Deno.env.toObject()).find((n) => /^(code_?acc?ess?|acc?ess?_?code)$/i.test(n.trim()));
  return k ? (Deno.env.get(k) ?? "").trim() : "";
}
function cleService(): string {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"); if (k) return k;
  try { return Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"))[0] as string ?? ""; } catch { return ""; }
}
async function consomme(genre: string, max: number): Promise<boolean> {
  const k = cleService(), h: Record<string, string> = { apikey: k, "Content-Type": "application/json" }; if (k.startsWith("ey")) h.Authorization = "Bearer " + k;
  const r = await fetch(URL_BASE + "/rest/v1/rpc/consomme", { method: "POST", headers: h, body: JSON.stringify({ p_genre: genre, p_max: max }) });
  if (!r.ok) { console.error("quota", r.status, await r.text()); throw new Error("quota"); }
  return await r.json() === true;
}
async function pareil(a: string, b: string): Promise<boolean> {
  const e = new TextEncoder(), [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", e.encode(s)))));
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]; return d === 0;
}

Deno.serve(async (req) => {
  const o = req.headers.get("origin") ?? "", cors = { "Access-Control-Allow-Origin": ORIGINES.includes(o) ? o : ORIGINES[0], "Access-Control-Allow-Headers": "content-type, x-code", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
  const dit = (status: number, code: string) => new Response(JSON.stringify({ code }), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return dit(405, "methode");
  const cle = (Deno.env.get("GEMINI_API_KEY") ?? "").trim(), acces = codeAcces();
  // Dit quel secret manque, jamais sa valeur.
  const etat = !cle && !acces ? "manque_deux" : !cle ? "manque_cle" : !acces ? "manque_code" : acces.length < 8 ? "code_court" : "";
  if (etat) { console.warn("configuration", etat); return dit(503, etat); }
  if (!await pareil((req.headers.get("x-code") ?? "").trim(), acces)) { await new Promise((r) => setTimeout(r, 1200)); return dit(401, "code_acces"); }
  if (Number(req.headers.get("content-length") ?? 0) > 9_000_000) return dit(413, "trop_lourd");
  let c; try { c = await req.json(); } catch { return dit(400, "requete"); }
  const genre: "analyse" | "image" | "test" = c?.genre;
  if (genre === "test") return dit(200, "ok");
  if ((genre !== "analyse" && genre !== "image") || typeof c.prompt !== "string" || !c.prompt || c.prompt.length > 20_000) return dit(400, "requete");
  const images = (Array.isArray(c.images) ? c.images : []).slice(0, 6);
  if (images.some((i: { mime?: string; data?: string }) => !/^image\/(png|jpeg|webp)$/.test(i?.mime ?? "") || typeof i?.data !== "string")) return dit(400, "requete");
  try { if (!await consomme(genre, QUOTA[genre])) return dit(429, "quota_jour"); } catch { return dit(500, "serveur"); }
  const corps = {
    contents: [{ role: "user", parts: [...images.map((i: { mime: string; data: string }) => ({ inlineData: { mimeType: i.mime, data: i.data } })), { text: c.prompt }] }],
    generationConfig: genre === "image" ? { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "4:5", imageSize: "1K" } } : { responseMimeType: "application/json" },
  };
  let r; try { r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELES[genre]}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": cle }, body: JSON.stringify(corps), signal: AbortSignal.timeout(140_000) }); }
  catch (e) { console.error("gemini", String(e)); return dit(504, "delai"); }
  if (!r.ok) { const t = (await r.text()).slice(0, 600); console.error("gemini", r.status, t); return dit(502, /API key|API_KEY|PERMISSION_DENIED/i.test(t) ? "cle_refusee" : r.status === 429 ? "quota_google" : r.status === 404 ? "modele_absent" : "gemini"); }
  return new Response(r.body, { headers: { ...cors, "Content-Type": "application/json" } });
});
