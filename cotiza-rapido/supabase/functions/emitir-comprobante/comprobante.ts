// Lógica pura (sin red): totales, validaciones SUNAT, payload Nubefact y respuesta simulada.
// Mantener los totales iguales a web/js/calc.js.

export type Item = { d: string; q: number; p: number; u?: string };
export type Doc = {
  id: string; tipo: "COT" | "FAC" | "BOL"; serie: string; numero: number; fecha: string; vence?: string | null;
  items: Item[]; descuento: number; incluye_igv: boolean; afecto_igv: boolean; igv_tasa: number; notas?: string | null;
};
export type Negocio = { ruc?: string | null; razon_social: string; direccion?: string | null; sunat_modo: string };
export type Cliente = { tipo_doc: string; num_doc?: string | null; nombre: string; direccion?: string | null; email?: string | null } | null;

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function lineas(doc: Doc) {
  const tasa = doc.afecto_igv ? (+doc.igv_tasa || 0) / 100 : 0;
  const f = 1 - (+doc.descuento || 0) / 100;
  return doc.items
    .filter((i) => String(i.d || "").trim() && +i.q > 0)
    .map((i) => {
      const q = +i.q, bruto = q * (+i.p || 0) * f;
      let subtotal: number, igv: number, total: number;
      if (doc.incluye_igv) { total = r2(bruto); subtotal = r2(total / (1 + tasa)); igv = r2(total - subtotal); }
      else { subtotal = r2(bruto); igv = r2(subtotal * tasa); total = r2(subtotal + igv); }
      return { d: String(i.d).trim(), q, u: i.u === "ZZ" ? "ZZ" : "NIU", subtotal, igv, total,
               valor_unitario: +(subtotal / q).toFixed(10), precio_unitario: +(total / q).toFixed(10) };
    });
}

export function totales(doc: Doc) {
  const ls = lineas(doc);
  const base = r2(ls.reduce((a, l) => a + l.subtotal, 0));
  return { lineas: ls, gravada: doc.afecto_igv ? base : 0, exonerada: doc.afecto_igv ? 0 : base,
           igv: r2(ls.reduce((a, l) => a + l.igv, 0)), total: r2(ls.reduce((a, l) => a + l.total, 0)) };
}

const soloDigitos = (s?: string | null) => String(s || "").replace(/\D/g, "");

export function validar(doc: Doc, neg: Negocio, cli: Cliente): string[] {
  const e: string[] = [];
  const t = totales(doc);
  if (doc.tipo !== "FAC" && doc.tipo !== "BOL") e.push("Solo se emiten facturas y boletas.");
  if (soloDigitos(neg.ruc).length !== 11) e.push("Tu negocio necesita un RUC de 11 dígitos (Mi negocio).");
  if (!neg.razon_social?.trim()) e.push("Falta la razón social de tu negocio.");
  if (!t.lineas.length) e.push("Agrega al menos un concepto con cantidad.");
  if (t.total <= 0) e.push("El total debe ser mayor a cero.");
  if (doc.tipo === "FAC") {
    if (!cli || cli.tipo_doc !== "RUC" || soloDigitos(cli.num_doc).length !== 11)
      e.push("La factura necesita un cliente con RUC de 11 dígitos. Para personas usa boleta.");
    if (!/^F[A-Z0-9]{3}$/.test(doc.serie)) e.push("La serie de factura debe empezar con F (ej. F001).");
  }
  if (doc.tipo === "BOL") {
    if (!/^B[A-Z0-9]{3}$/.test(doc.serie)) e.push("La serie de boleta debe empezar con B (ej. B001).");
    if (t.total >= 700 && (!cli || cli.tipo_doc === "-" || !soloDigitos(cli.num_doc)))
      e.push("Las boletas de S/ 700 o más necesitan el DNI del cliente.");
    if (cli?.tipo_doc === "DNI" && soloDigitos(cli.num_doc).length !== 8) e.push("El DNI debe tener 8 dígitos.");
  }
  return e;
}

const ddmmyyyy = (iso: string) => iso.split("-").reverse().join("-");
const TIPO_DOC_CLIENTE: Record<string, string> = { RUC: "6", DNI: "1", CE: "4", "-": "-" };

// Formato JSON de la API de Nubefact (verificar campos con el manual vigente del proveedor).
export function payloadNubefact(doc: Doc, cli: Cliente) {
  const t = totales(doc);
  const tipoDoc = cli ? TIPO_DOC_CLIENTE[cli.tipo_doc] ?? "-" : "-";
  return {
    operacion: "generar_comprobante",
    tipo_de_comprobante: doc.tipo === "FAC" ? 1 : 2,
    serie: doc.serie,
    numero: doc.numero,
    sunat_transaction: 1,
    cliente_tipo_de_documento: tipoDoc,
    cliente_numero_de_documento: tipoDoc === "-" ? "00000000" : soloDigitos(cli?.num_doc),
    cliente_denominacion: cli?.nombre || "CLIENTES VARIOS",
    cliente_direccion: cli?.direccion || "",
    cliente_email: cli?.email || "",
    fecha_de_emision: ddmmyyyy(doc.fecha),
    fecha_de_vencimiento: doc.vence ? ddmmyyyy(doc.vence) : "",
    moneda: 1,
    porcentaje_de_igv: +doc.igv_tasa || 18,
    total_gravada: t.gravada || "",
    total_exonerada: t.exonerada || "",
    total_igv: t.igv,
    total: t.total,
    observaciones: doc.notas || "",
    enviar_automaticamente_a_la_sunat: true,
    enviar_automaticamente_al_cliente: false,
    items: t.lineas.map((l) => ({
      unidad_de_medida: l.u,
      codigo: "",
      descripcion: l.d,
      cantidad: l.q,
      valor_unitario: l.valor_unitario,
      precio_unitario: l.precio_unitario,
      subtotal: l.subtotal,
      tipo_de_igv: doc.afecto_igv ? 1 : 8, // 1 = gravado, 8 = exonerado
      igv: l.igv,
      total: l.total,
      anticipo_regularizacion: false,
    })),
  };
}

// Cadena del QR según el formato de SUNAT: RUC|TIPO|SERIE|NUMERO|IGV|TOTAL|FECHA|TIPO DOC|NUM DOC|HASH|
export function cadenaQR(doc: Doc, neg: Negocio, cli: Cliente, hash: string) {
  const t = totales(doc);
  return [soloDigitos(neg.ruc), doc.tipo === "FAC" ? "01" : "03", doc.serie, doc.numero, t.igv.toFixed(2), t.total.toFixed(2),
    doc.fecha, cli ? TIPO_DOC_CLIENTE[cli.tipo_doc] ?? "-" : "-", soloDigitos(cli?.num_doc) || "-", hash, ""].join("|");
}

export function respuestaSimulada(doc: Doc, neg: Negocio, cli: Cliente) {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const hash = btoa(String.fromCharCode(...bytes));
  return { modo: "simulado", aceptada: true, hash, qr: cadenaQR(doc, neg, cli, hash),
           descripcion: "SIMULADO: este comprobante no se envió a SUNAT y no tiene validez." };
}
