import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-agent-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Falta el secret ${name}`);
  return v;
}

export function admin() {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
}

/** Normaliza teléfonos a E.164. Si son 10 dígitos, asume México (+52). */
export function toE164(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.length === 10) return `+52${digits}`;
  if (digits.length === 12 && digits.startsWith("52")) return `+${digits}`;
  return `+${digits}`;
}

/** Llama a Claude y devuelve JSON parseado. Reintenta una vez si el JSON no es válido. */
export async function claudeJSON<T>(
  system: string,
  content: unknown[] | string,
  maxTokens = 2048,
): Promise<T> {
  const model = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5";
  const messages = [{ role: "user", content }];
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": env("ANTHROPIC_API_KEY"),
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages }),
    });
    if (!res.ok) throw new Error(`Claude ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const text: string = data.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "";
    const match = text.match(/\{[\s\S]*\}/);
    try {
      return JSON.parse(match ? match[0] : text) as T;
    } catch {
      if (attempt === 1) throw new Error(`JSON inválido de Claude: ${text.slice(0, 300)}`);
    }
  }
  throw new Error("Sin respuesta de Claude");
}

export const hasTwilio = () => !!Deno.env.get("TWILIO_ACCOUNT_SID");

export async function sendSms(to: string, body: string) {
  if (!hasTwilio()) return { skipped: true }; // sin Twilio: el link queda en el dashboard
  const sid = env("TWILIO_ACCOUNT_SID");
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: "Basic " + btoa(`${sid}:${env("TWILIO_AUTH_TOKEN")}`),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: toE164(to),
        From: env("TWILIO_PHONE_NUMBER"),
        Body: body,
      }),
    },
  );
  if (!res.ok) throw new Error(`Twilio ${res.status}: ${await res.text()}`);
  return await res.json();
}

/** Crea un Checkout de Stripe (modo prueba) y devuelve la URL de pago. */
export async function createPaymentLink(
  title: string,
  totalMxn: number,
  metadata: Record<string, string>,
): Promise<string | null> {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key) return null;
  const params = new URLSearchParams({
    mode: "payment",
    success_url: Deno.env.get("PAYMENT_SUCCESS_URL") ?? "https://example.com/gracias",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "mxn",
    "line_items[0][price_data][unit_amount]": String(Math.round(totalMxn * 100)),
    "line_items[0][price_data][product_data][name]": title,
  });
  for (const [k, v] of Object.entries(metadata)) params.set(`metadata[${k}]`, v);
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params,
  });
  if (!res.ok) {
    console.error("Stripe", res.status, await res.text());
    return null;
  }
  return (await res.json()).url as string;
}
