# Backend de Lunes (Supabase)

## Funciones

| Función | Qué hace | Body |
|---|---|---|
| `generate-catalog` | Foto/URL del menú → productos (Claude) | `{ business_id, image_base64?, media_type?, url?, text? }` |
| `generate-drop` | Oferta semanal + SMS personalizado por cliente | `{ business_id }` |
| `launch-drop` | SMS (Twilio) + llamada saliente (ElevenLabs) a cada cliente | `{ drop_id, demo_phone?, demo_name? }` |
| `agent-tools` | Webhooks del agente de voz | `?tool=get_customer \| get_catalog \| create_order \| call_ended` |

Desde la app (Lovable): `supabase.functions.invoke("generate-drop", { body: { business_id } })`.

## Secrets (Supabase → Edge Functions → Secrets)

```
ANTHROPIC_API_KEY, ANTHROPIC_MODEL (opcional)
ELEVENLABS_API_KEY, ELEVENLABS_AGENT_ID, ELEVENLABS_PHONE_NUMBER_ID
TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER
STRIPE_SECRET_KEY (sk_test_...), PAYMENT_SUCCESS_URL (opcional)
AGENT_TOOLS_SECRET
```

## Configurar las herramientas del agente en ElevenLabs

Para cada tool (Webhook, método POST):
- URL: `https://<PROJECT>.supabase.co/functions/v1/agent-tools?tool=<nombre>`
- Header: `x-agent-secret: <AGENT_TOOLS_SECRET>`
- `agent-tools` va **sin verificación JWT** (`supabase/config.toml`).

Post-call webhook (opcional): `...agent-tools?tool=call_ended` (con el mismo header).

## Prueba rápida de las herramientas

```bash
curl -X POST "https://<PROJECT>.supabase.co/functions/v1/agent-tools?tool=get_catalog" \
  -H "x-agent-secret: $AGENT_TOOLS_SECRET" -H "Content-Type: application/json" -d '{}'
```
