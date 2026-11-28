// Aprueba y lanza el drop: SMS + llamada saliente con ElevenLabs a cada cliente.
// Body: { drop_id, demo_phone?, demo_name?, call?: boolean (default true), sms?: boolean (default true) }
// demo_phone: número del juez para la demo en vivo; se crea como cliente y va primero.
import { admin, corsHeaders, env, hasTwilio, json, sendSms, toE164 } from "../_shared/utils.ts";

async function startCall(to: string, vars: Record<string, string>) {
  const res = await fetch("https://api.elevenlabs.io/v1/convai/twilio/outbound-call", {
    method: "POST",
    headers: { "xi-api-key": env("ELEVENLABS_API_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({
      agent_id: env("ELEVENLABS_AGENT_ID"),
      agent_phone_number_id: env("ELEVENLABS_PHONE_NUMBER_ID"),
      to_number: toE164(to),
      conversation_initiation_client_data: { dynamic_variables: vars },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${JSON.stringify(data)}`);
  return data as { conversation_id?: string; callSid?: string };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json();
    const { drop_id, demo_phone, demo_name } = body;
    const call = body.call ?? (hasTwilio() && !!Deno.env.get("ELEVENLABS_PHONE_NUMBER_ID"));
    const sms = body.sms ?? hasTwilio();
    if (!drop_id) return json({ error: "drop_id requerido" }, 400);
    const db = admin();

    const { data: drop, error } = await db.from("drops").select("*").eq("id", drop_id).single();
    if (error || !drop) return json({ error: "Drop no encontrado" }, 404);
    const { data: business } = await db.from("businesses").select("*").eq("id", drop.business_id).single();

    // Cliente de demo (juez) primero
    if (demo_phone) {
      const { data: c } = await db.from("customers").insert({
        business_id: drop.business_id,
        name: demo_name || "amigo",
        phone: demo_phone,
        last_purchase: "unos productos de la casa",
        notes: "demo en vivo",
      }).select().single();
      if (c) {
        await db.from("drop_targets").insert({
          drop_id,
          customer_id: c.id,
          message: `¡Hola ${c.name}! Esta semana en ${business?.name}: ${drop.title}. ${drop.offer_text} Solo $${drop.price}. Responde SÍ o espera nuestra llamada 📞`,
        });
      }
    }

    const { data: targets } = await db.from("drop_targets")
      .select("*, customers(*)")
      .eq("drop_id", drop_id)
      .order("created_at", { ascending: false }); // el de demo (más reciente) primero

    await db.from("drops").update({ status: "lanzado" }).eq("id", drop_id);

    const results: unknown[] = [];
    for (const t of targets ?? []) {
      const c = t.customers;
      if (!c?.phone && (call || sms)) continue;
      const r: Record<string, unknown> = { target_id: t.id, customer: c.name };

      if (sms && t.message) {
        try {
          const r0 = await sendSms(c.phone, t.message);
          await db.from("drop_targets").update({ sms_status: "skipped" in r0 ? "sin_twilio" : "enviado" }).eq("id", t.id);
          r.sms = "enviado";
        } catch (e) {
          await db.from("drop_targets").update({ sms_status: "error" }).eq("id", t.id);
          r.sms = String(e);
        }
      }

      if (call) {
        try {
          const callRes = await startCall(c.phone, {
            customer_name: c.name ?? "",
            last_purchase: c.last_purchase ?? "algo de la casa",
            business_name: business?.name ?? "",
            offer_title: drop.title ?? "",
            offer_text: drop.offer_text ?? "",
            offer_price: String(drop.price ?? ""),
            drop_id: drop.id,
            customer_id: c.id,
          });
          await db.from("drop_targets").update({
            call_status: "llamando",
            conversation_id: callRes.conversation_id ?? callRes.callSid ?? null,
          }).eq("id", t.id);
          r.call = "llamando";
        } catch (e) {
          await db.from("drop_targets").update({ call_status: "error" }).eq("id", t.id);
          r.call = String(e);
        }
      }
      results.push(r);
    }

    return json({ ok: true, launched: results.length, results });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
