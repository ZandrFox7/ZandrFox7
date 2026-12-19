// Emite una factura o boleta: modo simulado, o vía la API del proveedor OSE/PSE (Nubefact) en pruebas/producción.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { payloadNubefact, respuestaSimulada, totales, validar } from "./comprobante.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Usa POST" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const usuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { documento_id } = await req.json().catch(() => ({}));
    if (!documento_id) return json({ error: "Falta documento_id" }, 400);

    // Leer con el token del usuario: RLS garantiza que el documento es suyo.
    const { data: doc } = await usuario.from("documentos").select("*").eq("id", documento_id).maybeSingle();
    if (!doc) return json({ error: "Documento no encontrado" }, 404);
    if (["simulado", "pendiente", "aceptado"].includes(doc.sunat_estado))
      return json({ error: "Este comprobante ya fue emitido" }, 409);

    const { data: neg } = await admin.from("negocios").select("*").eq("id", doc.negocio_id).single();
    const { data: cli } = doc.cliente_id
      ? await admin.from("clientes").select("*").eq("id", doc.cliente_id).maybeSingle()
      : { data: null };

    const errores = validar(doc, neg, cli);
    if (errores.length) return json({ error: errores.join(" "), errores }, 422);

    // El número se asigna al emitir (correlativo sin huecos). Si el envío falla, se conserva para reintentar.
    if (!doc.numero) {
      const { data: numero, error: eNum } = await usuario.rpc("siguiente_numero", { p_tipo: doc.tipo, p_serie: doc.serie });
      if (eNum || !numero) return json({ error: eNum?.message ?? "No se pudo obtener el número" }, 500);
      await admin.from("documentos").update({ numero }).eq("id", doc.id);
      doc.numero = numero;
    }

    let estado: string, sunat: Record<string, unknown>;
    if (neg.sunat_modo === "simulado") {
      estado = "simulado";
      sunat = respuestaSimulada(doc, neg, cli);
    } else {
      const { data: sec } = await admin.from("negocio_secretos").select("*").eq("negocio_id", neg.id).maybeSingle();
      if (!sec?.ruta || !sec?.token)
        return json({ error: "Configura la ruta y el token de tu proveedor en Mi negocio." }, 422);
      const r = await fetch(sec.ruta, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Token token="${sec.token}"` },
        body: JSON.stringify(payloadNubefact(doc, cli)),
      });
      const j = await r.json().catch(() => ({ errors: `Respuesta no válida del proveedor (HTTP ${r.status})` }));
      if (!r.ok || j.errors) {
        estado = "error";
        sunat = { modo: neg.sunat_modo, error: String(j.errors ?? `HTTP ${r.status}`), codigo: j.codigo ?? null };
      } else {
        estado = j.aceptada_por_sunat ? "aceptado" : "pendiente";
        sunat = {
          modo: neg.sunat_modo, aceptada: !!j.aceptada_por_sunat, hash: j.codigo_hash, qr: j.cadena_para_codigo_qr,
          enlace: j.enlace, pdf: j.enlace_del_pdf, xml: j.enlace_del_xml, cdr: j.enlace_del_cdr,
          descripcion: j.sunat_description, nota: j.sunat_note,
        };
      }
    }
    sunat.emitido_en = new Date().toISOString();

    const t = totales(doc);
    const { error } = await admin.from("documentos")
      .update({ sunat_estado: estado, sunat, gravada: t.gravada, exonerada: t.exonerada, igv: t.igv, total: t.total })
      .eq("id", doc.id);
    if (error) return json({ error: error.message }, 500);
    return json({ estado, sunat, numero: doc.numero, totales: { gravada: t.gravada, exonerada: t.exonerada, igv: t.igv, total: t.total } },
      estado === "error" ? 502 : 200);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
