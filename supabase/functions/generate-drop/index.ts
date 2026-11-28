// Genera el "drop de la semana": oferta + mensaje personalizado por cliente.
// Body: { business_id }
import { admin, claudeJSON, corsHeaders, json } from "../_shared/utils.ts";

type Drop = {
  title: string;
  offer_text: string;
  price: number;
  product_names: string[];
  insight: string;
  messages: { customer_id: string; message: string }[];
};

const SYSTEM = `Eres el vendedor de super intelligence de una PyME mexicana. Cada semana creas una oferta que haga que los clientes que ya compraron vuelvan a comprar.
Responde SOLO JSON válido con este esquema:
{"title": string (máx 6 palabras), "offer_text": string (1-2 frases, concreta, con urgencia "solo esta semana"), "price": number (MXN), "product_names": string[], "insight": string (1 frase: por qué esta oferta funcionará con estos clientes), "messages": [{"customer_id": string, "message": string}]}
Reglas para cada mensaje SMS:
- Máximo 300 caracteres, español mexicano, cálido, como el dueño del negocio.
- Usa el nombre del cliente y menciona lo que compró antes.
- Firma con el nombre del negocio.
- Termina con: "Responde SÍ o espera nuestra llamada 📞"
- Un mensaje por cada cliente recibido, con su customer_id exacto.
Usa solo productos y precios del catálogo; el precio de la oferta debe ser atractivo pero realista.
Nunca uses las palabras "IA", "AI" ni "inteligencia artificial".`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { business_id } = await req.json();
    if (!business_id) return json({ error: "business_id requerido" }, 400);
    const db = admin();

    const [{ data: business }, { data: products }, { data: customers }] = await Promise.all([
      db.from("businesses").select("*").eq("id", business_id).single(),
      db.from("products").select("id,name,price,description").eq("business_id", business_id).eq("active", true),
      db.from("customers").select("id,name,last_purchase,last_purchase_at,notes").eq("business_id", business_id),
    ]);
    if (!products?.length) return json({ error: "Agrega productos primero" }, 400);
    if (!customers?.length) return json({ error: "Agrega clientes primero" }, 400);

    const input = {
      negocio: { nombre: business?.name, descripcion: business?.description, tono: business?.tone },
      catalogo: products.map((p) => ({ nombre: p.name, precio: p.price, descripcion: p.description })),
      clientes: customers.map((c) => ({
        customer_id: c.id, nombre: c.name, ultima_compra: c.last_purchase, fecha: c.last_purchase_at, notas: c.notes,
      })),
    };

    const drop = await claudeJSON<Drop>(SYSTEM, `Crea el drop de esta semana:\n${JSON.stringify(input)}`, 4000);

    const productIds = products
      .filter((p) => drop.product_names?.some((n) => n.toLowerCase().trim() === p.name.toLowerCase().trim()))
      .map((p) => p.id);

    const { data: dropRow, error } = await db.from("drops").insert({
      business_id,
      title: drop.title,
      offer_text: drop.offer_text,
      price: drop.price,
      product_ids: productIds,
      insight: drop.insight,
      status: "draft",
    }).select().single();
    if (error) throw error;

    const validIds = new Set(customers.map((c) => c.id));
    const targets = drop.messages
      .filter((m) => validIds.has(m.customer_id))
      .map((m) => ({ drop_id: dropRow.id, customer_id: m.customer_id, message: m.message }));
    const { data: targetRows, error: tErr } = await db.from("drop_targets").insert(targets).select();
    if (tErr) throw tErr;

    return json({ ok: true, drop: dropRow, targets: targetRows });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
