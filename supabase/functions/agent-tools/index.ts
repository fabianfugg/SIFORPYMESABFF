// Herramientas (webhooks) que usa el agente de voz de ElevenLabs.
// URL: .../functions/v1/agent-tools?tool=get_customer|get_catalog|create_order|call_ended
// Header obligatorio: x-agent-secret = AGENT_TOOLS_SECRET
// Desplegar SIN verificación JWT (ver supabase/config.toml).
import { admin, corsHeaders, createPaymentLink, env, json, sendSms } from "../_shared/utils.ts";

type Item = { name: string; quantity: number; unit_price?: number };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.headers.get("x-agent-secret") !== env("AGENT_TOOLS_SECRET")) {
    return json({ error: "no autorizado" }, 401);
  }
  const tool = new URL(req.url).searchParams.get("tool");
  const body = await req.json().catch(() => ({}));
  const db = admin();

  try {
    switch (tool) {
      case "get_customer": {
        const { data: c } = await db.from("customers").select("*").eq("id", body.customer_id).single();
        if (!c) return json({ error: "cliente no encontrado" });
        const { data: orders } = await db.from("orders").select("items,total,created_at")
          .eq("customer_id", c.id).order("created_at", { ascending: false }).limit(5);
        return json({ name: c.name, last_purchase: c.last_purchase, notes: c.notes, previous_orders: orders ?? [] });
      }

      case "get_catalog": {
        const businessId = await businessOf(db, body.customer_id);
        const { data } = await db.from("products").select("name,price,description")
          .eq("business_id", businessId).eq("active", true);
        return json({ products: data ?? [] });
      }

      case "create_order": {
        const { customer_id, drop_id, delivery, notes } = body;
        const { data: c } = await db.from("customers").select("*").eq("id", customer_id).single();
        if (!c) return json({ ok: false, error: "cliente no encontrado" });

        // Completa precios desde el catálogo si el agente no los mandó
        const { data: catalog } = await db.from("products").select("name,price").eq("business_id", c.business_id);
        const { data: drop } = drop_id
          ? await db.from("drops").select("title,price").eq("id", drop_id).single()
          : { data: null };
        const items: Item[] = (body.items ?? []).map((i: Item) => {
          const qty = Number(i.quantity) || 1;
          let price = Number(i.unit_price);
          if (!price) {
            const p = catalog?.find((p) => p.name.toLowerCase().includes(String(i.name).toLowerCase()) ||
              String(i.name).toLowerCase().includes(p.name.toLowerCase()));
            price = p ? Number(p.price) : Number(drop?.price ?? 0);
          }
          return { name: i.name, quantity: qty, unit_price: price };
        });
        const total = items.reduce((s, i) => s + i.quantity * (i.unit_price ?? 0), 0);

        const { data: order, error } = await db.from("orders").insert({
          business_id: c.business_id,
          customer_id,
          drop_id: drop_id || null,
          items,
          total,
          delivery,
          notes,
          channel: "llamada",
        }).select().single();
        if (error) throw error;

        const link = await createPaymentLink(
          drop?.title ?? `Pedido de ${c.name}`,
          total,
          { order_id: order.id },
        );
        await db.from("orders").update({ payment_link: link }).eq("id", order.id);

        if (c.phone) {
          const resumen = items.map((i) => `${i.quantity} ${i.name}`).join(", ");
          try {
            await sendSms(c.phone, `¡Gracias ${c.name}! Tu pedido: ${resumen}. Total $${total} MXN.${link ? ` Paga aquí: ${link}` : ""}`);
          } catch (e) {
            console.error("SMS de pago falló", e);
          }
        }
        if (drop_id) {
          await db.from("drop_targets").update({ outcome: "vendido" })
            .eq("drop_id", drop_id).eq("customer_id", customer_id);
        }
        return json({ ok: true, total, message: "Pedido creado y link de pago enviado por mensaje" });
      }

      case "call_ended": {
        // Post-call webhook de ElevenLabs (o llamada manual del agente)
        const conversationId = body.conversation_id ?? body.data?.conversation_id;
        const outcome = body.outcome ?? body.data?.analysis?.call_successful ?? null;
        if (conversationId) {
          const { data: t } = await db.from("drop_targets").select("id,outcome")
            .eq("conversation_id", conversationId).maybeSingle();
          if (t) {
            const update: Record<string, unknown> = { call_status: "terminada" };
            if (t.outcome !== "vendido") {
              update.outcome = outcome && outcome !== "success" ? String(outcome) : (t.outcome ?? "sin_venta");
            }
            await db.from("drop_targets").update(update).eq("id", t.id);
          }
        }
        return json({ ok: true });
      }

      default:
        return json({ error: `herramienta desconocida: ${tool}` }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String(e) }, 500);
  }
});

async function businessOf(db: ReturnType<typeof admin>, customerId?: string) {
  if (customerId) {
    const { data } = await db.from("customers").select("business_id").eq("id", customerId).single();
    if (data) return data.business_id;
  }
  const { data } = await db.from("businesses").select("id").limit(1).single();
  return data?.id;
}
