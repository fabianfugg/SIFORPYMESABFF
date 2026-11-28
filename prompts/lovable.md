# Prompts para Lovable

Pega el **Prompt 1** al crear el proyecto. Después pega los siguientes uno por uno, verificando cada uno antes de seguir. Conecta Supabase desde el inicio (integración nativa de Lovable).

---

## Prompt 1 — Base, diseño y base de datos

```
Construye "Lunes", una app web para que una pequeña tienda (PyME) venda cada semana sin equipo de ventas. Lunes es "tu vendedor de super intelligence".

REGLA DE TEXTO OBLIGATORIA: en toda la interfaz, textos, metadatos y código visible NUNCA uses "AI", "IA", "inteligencia artificial" ni "artificial intelligence". Usa siempre "super intelligence".

Idioma de la interfaz: español (México). Moneda: MXN.

DISEÑO: moderno, cálido y premium. Fondo crema claro, acentos naranja intenso (#FF5A1F) y negro. Tipografía grande y gruesa para títulos. Tarjetas con bordes redondeados y sombras suaves. Micro-animaciones con framer-motion. Debe verse increíble proyectado en una pantalla grande.

Conecta Supabase y crea estas tablas con RLS permisivo para el demo (un solo negocio):
- businesses (id uuid pk, name text, tone text, description text, phone text, created_at timestamptz)
- products (id uuid pk, business_id uuid fk, name text, price numeric, description text, active bool default true)
- customers (id uuid pk, business_id uuid fk, name text, phone text, email text, last_purchase text, last_purchase_at timestamptz, notes text)
- drops (id uuid pk, business_id uuid fk, week_of date, title text, offer_text text, price numeric, product_ids uuid[], status text default 'draft', insight text, created_at timestamptz)
- drop_targets (id uuid pk, drop_id uuid fk, customer_id uuid fk, message text, sms_status text, call_status text, conversation_id text, outcome text)
- orders (id uuid pk, business_id uuid fk, customer_id uuid fk, drop_id uuid fk nullable, items jsonb, total numeric, status text default 'pendiente', payment_link text, channel text, created_at timestamptz default now())
Activa Realtime en orders y drop_targets.

PÁGINAS (sidebar a la izquierda):
1. "Mi negocio" — onboarding: nombre, descripción, tono; zona para subir foto del menú o pegar un link; lista editable de productos (nombre, precio, descripción, activo).
2. "Clientes" — tabla con nombre, teléfono, última compra; botón agregar e importar CSV (columnas: nombre, telefono, ultima_compra).
3. "Drop de la semana" — botón grande "Generar drop"; muestra la oferta (título, texto, precio) y una lista de tarjetas con el mensaje personalizado de cada cliente; botón enorme naranja "Aprobar y lanzar 🚀".
4. "Dashboard" — KPIs grandes: ventas de la semana (MXN), pedidos, clientes que recompraron, llamadas hechas; feed en vivo de pedidos y del estado de cada llamada/SMS.

Por ahora deja los botones de generar y lanzar conectados a funciones vacías; las implementamos después.
```

---

## Prompt 2 — Catálogo desde foto o link

```
Crea una Supabase Edge Function "generate-catalog" que reciba una imagen (base64) o una URL y llame a la API de Anthropic (modelo claude-sonnet-4-5 o el más reciente disponible, usando el secret ANTHROPIC_API_KEY) para extraer productos.
Pide a Claude que responda SOLO JSON con este esquema: {"business_description": string, "tone": string, "products": [{"name": string, "price": number, "description": string}]}. Valida el JSON; si falla, reintenta una vez.
Inserta los productos en la tabla products y actualiza el negocio. En la página "Mi negocio", al subir la foto o pegar el link, muestra un estado de carga animado ("Lunes está aprendiendo tu negocio…") y luego los productos aparecen uno por uno con animación.
```

---

## Prompt 3 — Generar el drop

```
Crea una Edge Function "generate-drop" que lea el negocio, productos activos y clientes, y llame a la API de Anthropic para crear la oferta de la semana.
Pide SOLO JSON: {"title": string, "offer_text": string, "price": number, "product_names": string[], "insight": string, "messages": [{"customer_id": string, "message": string}]}.
Instrucciones para Claude: oferta concreta, con urgencia ("solo esta semana"), precio atractivo basado en el catálogo; un mensaje SMS por cliente de máximo 300 caracteres, cálido, en español mexicano, mencionando lo que compró antes, firmado por el nombre del negocio, terminando con "Responde SÍ o espera nuestra llamada". Nunca uses "IA", "AI" ni "inteligencia artificial".
Guarda en drops (status 'draft') y drop_targets. Muestra el resultado en "Drop de la semana" con animación de escritura en la oferta.
```

---

## Prompt 4 — Lanzar el drop (SMS + llamadas)

```
Crea una Edge Function "launch-drop" que reciba drop_id y, para cada drop_target:
1. Mande el SMS con Twilio (secrets TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER) y actualice sms_status.
2. Inicie una llamada saliente con ElevenLabs: POST https://api.elevenlabs.io/v1/convai/twilio/outbound-call con header xi-api-key (secret ELEVENLABS_API_KEY) y body:
{"agent_id": ELEVENLABS_AGENT_ID, "agent_phone_number_id": ELEVENLABS_PHONE_NUMBER_ID, "to_number": telefono_del_cliente, "conversation_initiation_client_data": {"dynamic_variables": {"customer_name", "last_purchase", "business_name", "offer_title", "offer_text", "offer_price", "drop_id", "customer_id"}}}
Guarda conversation_id y call_status = 'llamando'.
Cambia el drop a status 'lanzado'.
En la UI, al presionar "Aprobar y lanzar", agrega un campo opcional "Número para demo en vivo" que, si se llena, crea un cliente temporal con ese número y lo incluye primero. Después redirige al Dashboard.
```

---

## Prompt 5 — Herramientas del agente y pedidos

```
Crea una Edge Function "agent-tools" (sin verificación JWT, pero que valide el header x-agent-secret contra el secret AGENT_TOOLS_SECRET) con el query param tool:
- get_customer: devuelve nombre, última compra y pedidos anteriores.
- get_catalog: devuelve productos activos con precio.
- create_order: recibe customer_id, drop_id, items [{name, quantity, unit_price}], delivery, notes. Calcula el total, crea un Payment Link de Stripe en modo prueba (secret STRIPE_SECRET_KEY) por ese total, guarda el pedido en orders con channel 'llamada', manda el link por SMS con Twilio, actualiza drop_targets.outcome = 'vendido'. Responde {"ok": true, "total": number, "message": "Link enviado"}.
- call_ended: guarda outcome y call_status = 'terminada' por conversation_id.
Todas responden JSON rápido (menos de 1 segundo si es posible).
```

---

## Prompt 6 — El momento wow del dashboard

```
En el Dashboard, suscríbete con Supabase Realtime a orders y drop_targets.
Cuando entre un pedido nuevo: reproduce un sonido de caja registradora, muestra confeti, una tarjeta grande que entra con animación ("💰 Nuevo pedido de Carlos — $250") y los KPIs suben con animación de conteo.
Cuando cambie el estado de una llamada, muestra en el feed: "📞 Llamando a Carlos…", "✅ Carlos compró", "📅 Ana: llamar el viernes".
Agrega un modo "Presentación" (botón arriba a la derecha) que pone el dashboard en pantalla completa con números enormes.
Agrega también una tarjeta "Insight de la semana" con el campo insight del drop.
```

---

## Prompt 7 — Pulido final (si sobra tiempo)

```
Revisa toda la app: estados vacíos bonitos, estados de carga, manejo de errores con toasts amables, responsive. Agrega una pantalla de inicio con el hero "Lunes — Tu vendedor de super intelligence. Tu PyME vende cada semana, sin equipo de ventas." y un botón "Entrar". Verifica que en ningún lugar aparezca "AI", "IA" ni "inteligencia artificial".
```
