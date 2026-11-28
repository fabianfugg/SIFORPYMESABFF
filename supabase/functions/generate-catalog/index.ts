// Foto del menú (base64) o URL → catálogo de productos con Claude.
// Body: { business_id, image_base64?, media_type?, url?, text? }
import { admin, claudeJSON, corsHeaders, json } from "../_shared/utils.ts";

type Catalog = {
  business_name?: string;
  business_description: string;
  tone: string;
  products: { name: string; price: number; description: string }[];
};

const SYSTEM = `Extraes el catálogo de un negocio pequeño en México a partir de una foto de su menú, su página o un texto.
Responde SOLO JSON válido, sin texto extra, con este esquema:
{"business_name": string, "business_description": string (1 frase), "tone": string (cómo habla el negocio, 3-5 palabras), "products": [{"name": string, "price": number (MXN, sin símbolo), "description": string (máx 12 palabras)}]}
Si un precio no se ve, estima uno razonable para México. Máximo 20 productos. Nunca uses las palabras "IA", "AI" ni "inteligencia artificial".`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { business_id, image_base64, media_type, url, text } = await req.json();
    if (!business_id) return json({ error: "business_id requerido" }, 400);

    const content: unknown[] = [];
    if (image_base64) {
      content.push({
        type: "image",
        source: {
          type: "base64",
          media_type: media_type ?? "image/jpeg",
          data: image_base64.replace(/^data:[^,]+,/, ""),
        },
      });
    }
    let pageText = text ?? "";
    if (url) {
      try {
        const html = await (await fetch(url)).text();
        pageText += "\n" + html.replace(/<script[\s\S]*?<\/script>/g, "")
          .replace(/<style[\s\S]*?<\/style>/g, "")
          .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 15000);
      } catch (e) {
        console.error("No se pudo leer la URL", e);
      }
    }
    content.push({ type: "text", text: `Extrae el catálogo.\n${pageText}`.trim() });

    const catalog = await claudeJSON<Catalog>(SYSTEM, content, 3000);
    const db = admin();

    await db.from("businesses").update({
      ...(catalog.business_name ? { name: catalog.business_name } : {}),
      description: catalog.business_description,
      tone: catalog.tone,
    }).eq("id", business_id);

    const rows = catalog.products.map((p) => ({
      business_id,
      name: p.name,
      price: Number(p.price) || 0,
      description: p.description,
    }));
    const { data, error } = await db.from("products").insert(rows).select();
    if (error) throw error;

    return json({ ok: true, business: catalog, products: data });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
