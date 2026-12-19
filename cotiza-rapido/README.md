# Cotiza Rápido

Cotizaciones, boletas y facturas electrónicas en un minuto, listas para enviar por WhatsApp. Pensada para técnicos, freelancers y pequeños negocios de Perú.

## Qué incluye esta versión (demo)

- **Web en HTML, CSS y JS puros** (`web/`), sin frameworks ni compilación.
- **Dos modos:**
  - *Demo sin cuenta*: todo se guarda en el navegador, con datos de ejemplo y emisión simulada.
  - *Con cuenta*: login con correo y contraseña, datos en Supabase protegidos por usuario (RLS).
- Cotización → boleta o factura con un toque. Totales con IGV 18 % (precios con o sin IGV, ventas exoneradas), descuento, monto en letras.
- **Emisión a SUNAT** mediante la función `emitir-comprobante`:
  - `simulado` (por defecto): no envía nada; genera hash y QR de prueba y el PDF dice "DEMO SIN VALIDEZ".
  - `pruebas` / `produccion`: envía el comprobante a la API de un proveedor OSE/PSE (formato Nubefact) con la ruta y el token de cada negocio.
- PDF con logo, color de marca, RUC, QR y hash. Envío por WhatsApp (en el celular comparte el PDF; en la PC lo descarga y abre el chat).
- Reglas: la factura exige cliente con RUC; la boleta de S/ 700 o más exige DNI; un comprobante emitido no se puede editar ni borrar (lo bloquea la base de datos).

## Estructura

```
web/
  index.html          página
  css/styles.css      estilos
  js/config.js        URL y clave publicable de Supabase (vacío = solo demo local)
  js/calc.js          totales, validaciones, monto en letras, QR
  js/store.js         guardado: LocalStore (navegador) y CloudStore (Supabase)
  js/pdf.js           PDF de cotización / representación impresa
  js/app.js           interfaz
supabase/
  migrations/         tablas, funciones y políticas RLS
  functions/emitir-comprobante/   emisión (simulada o vía proveedor)
```

## Probarla

Abre `web/index.html` en el navegador o súbela a cualquier hosting estático (GitHub Pages, Netlify, Vercel). Para la demo sin cuenta no hace falta nada más.

## Supabase

Proyecto `cotiza-rapido` (región São Paulo). Las migraciones y la función ya están aplicadas. Para montarlo en otro proyecto:

```bash
supabase link --project-ref TU_REF
supabase db push
supabase functions deploy emitir-comprobante
```

Luego pon la URL y la clave publicable en `web/js/config.js`. En *Authentication → URL Configuration* agrega la URL donde publiques la web, para que funcione el correo de confirmación.

## Conectar SUNAT de verdad

1. Cada negocio necesita RUC, clave SOL y una cuenta con un proveedor OSE/PSE (por ejemplo Nubefact), que entrega una **ruta** y un **token**.
2. En *Mi negocio* se pegan la ruta y el token (se guardan en el servidor y el navegador no puede leerlos) y se elige el modo `pruebas`.
3. Cuando las pruebas salgan bien, se cambia a `produccion`.

Antes de producción conviene revisar el payload de `comprobante.ts` contra el manual vigente del proveedor elegido.

## Pendiente

- Notas de crédito y anulaciones (comunicación de baja).
- Consulta de RUC/DNI para autocompletar clientes.
- Planes y cobro mensual por negocio.
- Instalar como app (PWA) y modo sin conexión.
