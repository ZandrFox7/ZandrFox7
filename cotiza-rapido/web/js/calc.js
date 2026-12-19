// Cálculos y reglas de comprobantes. Mantener los totales iguales a
// supabase/functions/emitir-comprobante/comprobante.ts (el servidor es quien manda al emitir).
window.CR = window.CR || {};
(() => {
  const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const digits = (s) => String(s || "").replace(/\D/g, "");

  // doc: {items:[{d,q,p,u}], disc, inc (precios incluyen IGV), afecto, igvRate}
  function calc(doc) {
    const tasa = doc.afecto ? (+doc.igvRate || 0) / 100 : 0;
    const f = 1 - (+doc.disc || 0) / 100;
    const lineas = doc.items
      .filter((i) => String(i.d || "").trim() && +i.q > 0)
      .map((i) => {
        const q = +i.q, bruto = q * (+i.p || 0) * f;
        let subtotal, igv, total;
        if (doc.inc) { total = r2(bruto); subtotal = r2(total / (1 + tasa)); igv = r2(total - subtotal); }
        else { subtotal = r2(bruto); igv = r2(subtotal * tasa); total = r2(subtotal + igv); }
        return { d: String(i.d).trim(), q, u: i.u === "ZZ" ? "ZZ" : "NIU", p: +i.p || 0, subtotal, igv, total };
      });
    const base = r2(lineas.reduce((a, l) => a + l.subtotal, 0));
    const lista = r2(doc.items.reduce((a, i) => a + (+i.q || 0) * (+i.p || 0), 0));
    return {
      lineas,
      lista,                                    // suma a precio de lista, antes del descuento
      desc: r2(lista * (+doc.disc || 0) / 100),
      gravada: doc.afecto ? base : 0,
      exonerada: doc.afecto ? 0 : base,
      igv: r2(lineas.reduce((a, l) => a + l.igv, 0)),
      total: r2(lineas.reduce((a, l) => a + l.total, 0)),
    };
  }

  // Mismas reglas que el servidor, para avisar antes de emitir.
  function validar(doc, negocio, cliente) {
    const e = [], t = calc(doc);
    if (digits(negocio.ruc).length !== 11) e.push("Tu negocio necesita un RUC de 11 dígitos (Mi negocio).");
    if (!String(negocio.name || "").trim()) e.push("Falta la razón social de tu negocio.");
    if (!t.lineas.length) e.push("Agrega al menos un concepto con cantidad.");
    if (t.total <= 0) e.push("El total debe ser mayor a cero.");
    if (doc.type === "FAC" && (!cliente || cliente.tipoDoc !== "RUC" || digits(cliente.numDoc).length !== 11))
      e.push("La factura necesita un cliente con RUC de 11 dígitos. Para personas usa boleta.");
    if (doc.type === "BOL") {
      if (t.total >= 700 && (!cliente || cliente.tipoDoc === "-" || !digits(cliente.numDoc)))
        e.push("Las boletas de S/ 700 o más necesitan el DNI del cliente.");
      if (cliente && cliente.tipoDoc === "DNI" && digits(cliente.numDoc).length !== 8) e.push("El DNI debe tener 8 dígitos.");
    }
    return e;
  }

  // Monto en letras para la representación impresa: "CIENTO VEINTE CON 50/100 SOLES"
  const U = ["", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ", "ONCE", "DOCE", "TRECE",
    "CATORCE", "QUINCE", "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE", "VEINTIUNO", "VEINTIDÓS", "VEINTITRÉS",
    "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"];
  const D = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
  const C = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];
  function cientos(n) {
    if (n === 0) return "";
    if (n === 100) return "CIEN";
    const c = Math.floor(n / 100), r = n % 100;
    let s = C[c];
    if (r) s += (s ? " " : "") + (r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? " Y " + U[r % 10] : ""));
    return s;
  }
  function enteros(n) {
    if (n === 0) return "CERO";
    const mill = Math.floor(n / 1e6), miles = Math.floor((n % 1e6) / 1000), resto = n % 1000;
    const p = [];
    if (mill) p.push(mill === 1 ? "UN MILLÓN" : cientos(mill).replace(/UNO$/, "UN") + " MILLONES");
    if (miles) p.push(miles === 1 ? "MIL" : cientos(miles).replace(/UNO$/, "UN") + " MIL");
    if (resto) p.push(cientos(resto));
    return p.join(" ");
  }
  function letras(monto) {
    const cents = Math.round(monto * 100);
    return `${enteros(Math.floor(cents / 100))} CON ${String(cents % 100).padStart(2, "0")}/100 SOLES`;
  }

  // Cadena del QR (formato SUNAT): RUC|TIPO|SERIE|NUMERO|IGV|TOTAL|FECHA|TIPO DOC|NUM DOC|HASH|
  const TIPO_DOC = { RUC: "6", DNI: "1", CE: "4", "-": "-" };
  function cadenaQR(doc, negocio, cliente, hash) {
    const t = calc(doc);
    return [digits(negocio.ruc), doc.type === "FAC" ? "01" : "03", doc.serie, doc.numero, t.igv.toFixed(2), t.total.toFixed(2),
      doc.date, cliente ? TIPO_DOC[cliente.tipoDoc] || "-" : "-", digits(cliente && cliente.numDoc) || "-", hash, ""].join("|");
  }

  Object.assign(CR, { calc, validar, letras, cadenaQR, digits, r2 });
})();
