# Lunes — Tu vendedor de super intelligence

> Categoría: **SI for PYMES** · Hackathon Super Intelligence · Tiempo total: **5 horas**

## 1. Problema

Muchos negocios chicos tienen un producto que gusta, pero no tienen vendedor ni tiempo, y viven de pedidos sueltos. La mayoría de sus clientes compran una sola vez porque **nadie les vuelve a escribir**.

## 2. Solución

**Lunes** es un vendedor de super intelligence que trabaja solo cada semana:

1. **Aprende el negocio** con una foto del menú o un link (catálogo en 60 s).
2. **Cada lunes arma "el drop de la semana"**: una oferta concreta + un mensaje personalizado por cliente según lo que compró antes.
3. **El dueño aprueba con un botón** (30 segundos a la semana).
4. **Vende solo**: manda SMS y **llama por voz** (ElevenLabs) a los clientes, maneja objeciones, toma el pedido y manda el link de pago.
5. **Reporta** en un dashboard en tiempo real: ventas, recompras, qué funcionó.

**Insight clave:** la venta semanal no sale de clientes nuevos, sale de la **recompra**. Convertimos clientes de una sola compra en clientes semanales.

## 3. Reglas del hackathon (no negociables)

- ❌ No se entrega artefacto de Claude, HTML estático ni landing de Canva.
- ❌ Nada en localhost: **todo desplegado** con URL pública.
- ❌ Nunca escribir "artificial intelligence" (ni "AI"/"IA" en la UI). Solo **"super intelligence"**.

## 4. Scope

### ✅ Dentro (MVP)
| # | Función | Criterio de terminado |
|---|---|---|
| 1 | Onboarding: foto/link → catálogo | Subo foto del menú y aparecen productos con precio, editables |
| 2 | Clientes | Importar CSV o agregar a mano (nombre, teléfono, última compra) |
| 3 | Drop de la semana | Botón "Generar drop" → oferta + mensaje por cliente |
| 4 | Aprobar y lanzar | Un botón manda SMS y dispara llamadas |
| 5 | Agente de voz vendedor | Llama, usa historial, maneja 2 objeciones, crea pedido |
| 6 | Pedido + pago | Pedido en DB + link de pago (modo prueba) por SMS |
| 7 | Dashboard en vivo | Pedido entra en tiempo real con animación y sonido |

### ❌ Fuera (slide de "siguientes pasos")
- Prospección de clientes nuevos (negocios/oficinas cercanas)
- WhatsApp Business API
- Aprendizaje automático de ofertas semana a semana (se muestra un "insight" generado)
- Multi-negocio y autenticación compleja

## 5. Arquitectura

```
[Lovable app (React) — desplegada]
        │
        ▼
[Supabase] DB + Realtime + Edge Functions
   ├─ fn generate-catalog  → Claude API (visión) → products
   ├─ fn generate-drop     → Claude API → drops + drop_targets
   ├─ fn launch-drop       → Twilio SMS + ElevenLabs outbound call
   ├─ fn agent-tools       → webhooks que usa el agente de voz:
   │      get_customer, get_catalog, create_order
   └─ fn create_order      → Stripe/Mercado Pago link (test) + SMS
        │
        ▼
[ElevenLabs Conversational Agent] ⇄ [Twilio número real]
```

**Llamada saliente:** `POST https://api.elevenlabs.io/v1/convai/twilio/outbound-call` con `agent_id`, `agent_phone_number_id`, `to_number` y `conversation_initiation_client_data.dynamic_variables` (nombre del cliente, última compra, oferta).

## 6. Base de datos (Supabase)

```sql
businesses (id, name, tone, description, phone, created_at)
products   (id, business_id, name, price, description, active)
customers  (id, business_id, name, phone, email, last_purchase, last_purchase_at, notes)
drops      (id, business_id, week_of, title, offer_text, price, product_ids, status, insight, created_at)
drop_targets (id, drop_id, customer_id, message, sms_status, call_status, conversation_id, outcome)
orders     (id, business_id, customer_id, drop_id, items jsonb, total, status, payment_link, channel, created_at)
```
Realtime activado en `orders` y `drop_targets`.

## 7. Plan de 5 horas

| Hora | Tarea | Responsable |
|---|---|---|
| 0:00–0:30 | Conseguir PyME real + productos + 10–15 contactos con permiso. Cuentas: Twilio (upgrade), ElevenLabs, Stripe test, Anthropic API key | A: negocio · B: cuentas |
| 0:30–2:00 | Lovable + Supabase: pantallas, DB, edge functions. **Deploy desde el minuto 1** | Front |
| 0:30–2:00 | Agente ElevenLabs: prompt, voz, herramientas webhook, número Twilio | Voz |
| 2:00–3:00 | Integración punta a punta: generar → aprobar → SMS + llamada → pedido → dashboard | Todos |
| 3:00–3:45 | **Venta real**: lanzar drop a los clientes de la PyME, anotar resultados | A |
| 3:00–4:00 | Pulir el wow: latencia, objeciones, animación + sonido. Probar la llamada 10 veces | Resto |
| 4:00–4:30 | Pitch 3 min, 5 slides, **video de respaldo** de la demo | Todos |
| 4:30–5:00 | Ensayar 3 veces. **Code freeze a las 4:30** | Todos |

## 8. Guion de demo (90 segundos dentro del pitch)

1. "Esta es Doña Lupe. Subió una foto de su menú…" → catálogo aparece.
2. "Es lunes. Lunes le propone este drop." → mostrar oferta + mensajes personalizados.
3. "Ella solo aprueba." → pedirle el número a un juez → **Lanzar drop**.
4. Suena el teléfono del juez. El agente ofrece, el juez pone una objeción, el agente la maneja, toma el pedido.
5. Llega el SMS con link de pago. 💰 El pedido entra al dashboard con sonido.
6. "Mientras construíamos, vendimos **$X** reales para Doña Lupe."

## 9. Pitch (3 min)

1. **Problema** (20 s): producto bueno, sin vendedor, pedidos sueltos.
2. **Insight** (15 s): la venta está en la recompra.
3. **Demo en vivo** (90 s).
4. **Tracción real** (20 s): ventas reales durante el hackathon.
5. **Modelo de negocio** (20 s): $499 MXN/mes o % de ventas recuperadas.
6. **Siguientes pasos** (15 s): WhatsApp, prospección automática, multi-negocio.

## 10. Riesgos y mitigación

| Riesgo | Mitigación |
|---|---|
| Twilio trial solo llama a números verificados | Upgrade (~$20 USD) en la primera media hora |
| Latencia de voz | Modelo LLM rápido en el agente, prompt corto, primer mensaje pre-generado |
| Internet del venue falla | Video de respaldo grabado + hotspot |
| Claude devuelve formato raro | Pedir JSON con esquema estricto y validar |
| SMS a México bloqueado/lento | Probar temprano; fallback: email o mostrar link en pantalla |

## 11. Variables de entorno

```
ANTHROPIC_API_KEY=
ELEVENLABS_API_KEY=
ELEVENLABS_AGENT_ID=
ELEVENLABS_PHONE_NUMBER_ID=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=
STRIPE_SECRET_KEY=   # sk_test_...
AGENT_TOOLS_SECRET=  # para validar webhooks del agente
```
Van como **secrets de Supabase**, nunca en el repo.
