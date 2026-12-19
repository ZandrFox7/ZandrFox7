// Interfaz de Cotiza Rápido. Estado en memoria (S) + un "store" que lo guarda (demo local o Supabase).
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const { calc, today, addDays, uuid, EMITIDO, docNum, fdate, DOC_LABEL } = CR;
  const cfg = window.COTIZA_CONFIG || {};
  const cloudOk = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);

  let store, S, view = "docs", cur = null, filter = "all", query = "", busy = false, authMode = "in";
  const money = (n) => CR.money(n, S.settings);
  const LABEL = { COT: "Cotización", FAC: "Factura", BOL: "Boleta" };
  const client = (id) => S.clients.find((c) => c.id === id);
  const locked = (d) => d.type !== "COT" && EMITIDO.includes(d.sunatEstado);
  const digits = CR.digits;

  /* ---------- utilidades de interfaz ---------- */
  let toastT;
  function toast(m, ms = 3200) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms); }
  function ask(msg, yes = "Aceptar") {
    return new Promise((r) => {
      const d = $("#dlg"); $("#dlgMsg").textContent = msg; $("#dlgYes").textContent = yes;
      const done = (v) => { d.close(); $("#dlgYes").onclick = $("#dlgNo").onclick = null; r(v); };
      $("#dlgYes").onclick = () => done(true); $("#dlgNo").onclick = () => done(false); d.showModal();
    });
  }
  const fail = (e) => toast("Error: " + (e && e.message ? e.message : e), 6000);
  const go = (v, id) => { view = v; cur = id || null; render(); window.scrollTo(0, 0); };
  function statusOf(d) {
    if (d.type !== "COT" && d.status !== "pagada" && d.until && d.until < today() && locked(d)) return "vencida";
    return d.status;
  }

  /* ---------- arranque ---------- */
  async function start(demo) {
    try {
      if (cloudOk && !demo) {
        store = store && store.mode === "cloud" ? store : new CR.CloudStore(cfg.supabaseUrl, cfg.supabaseKey);
        if (!(await store.session())) { view = "auth"; S = null; return render(); }
      } else store = new CR.LocalStore();
      S = await store.load();
      view = "docs"; render();
    } catch (e) { fail(e); view = "auth"; render(); }
  }

  function render() {
    const m = $("#main");
    $("#nav").hidden = view === "auth";
    $("#fab").hidden = view !== "docs";
    document.querySelectorAll("#nav button[data-v]").forEach((b) => b.setAttribute("aria-current", b.dataset.v === view || (view === "edit" && b.dataset.v === "docs")));
    $("#who").innerHTML = !store || view === "auth" ? "" : store.mode === "local"
      ? `Demo en este dispositivo ${cloudOk ? '<button data-act="logout">Crear cuenta</button>' : ""}`
      : `${esc(store.user.email)} <button data-act="logout">Salir</button>`;
    m.innerHTML = view === "auth" ? vAuth() : view === "edit" ? vEdit() : view === "clients" ? vClients() : view === "products" ? vProducts() : view === "settings" ? vSettings() : vDocs();
    if (view === "edit") paintTotals();
    if (view === "settings" && store.mode === "cloud") store.hasCredentials().then((ok) => { const e = $("#credState"); if (e) e.textContent = ok ? "Credenciales guardadas ✓" : "Sin credenciales"; }).catch(() => {});
  }

  /* ---------- acceso ---------- */
  function vAuth() {
    return `<div class="auth"><h1>Cotiza Rápido</h1>
      <p class="note">Cotizaciones, boletas y facturas en un minuto, listas para enviar por WhatsApp.</p>
      <form class="card" id="authForm">
        <div class="seg" role="group" aria-label="Acceso"><button type="button" data-auth="in" aria-pressed="${authMode === "in"}">Entrar</button><button type="button" data-auth="up" aria-pressed="${authMode === "up"}">Crear cuenta</button></div>
        <label>Correo<input id="aEmail" type="email" autocomplete="email" required></label>
        <label>Contraseña<input id="aPass" type="password" autocomplete="${authMode === "in" ? "current-password" : "new-password"}" minlength="6" required></label>
        <button class="btn pri" type="submit" id="aGo">${authMode === "in" ? "Entrar" : "Crear cuenta"}</button>
        <p class="err" id="aErr" hidden></p>
      </form>
      <p style="text-align:center"><button class="btn" data-act="demo">Probar sin cuenta (demo en este dispositivo)</button></p></div>`;
  }

  /* ---------- documentos ---------- */
  function vDocs() {
    const mo = today().slice(0, 7);
    const comp = S.docs.filter((d) => d.type !== "COT" && locked(d));
    const pend = comp.filter((d) => d.status !== "pagada").reduce((a, d) => a + calc(d).total, 0);
    const paid = comp.filter((d) => d.status === "pagada" && (d.paidOn || d.date).slice(0, 7) === mo).reduce((a, d) => a + calc(d).total, 0);
    const open = S.docs.filter((d) => d.type === "COT" && !["aceptada", "rechazada"].includes(d.status));
    const q = query.toLowerCase();
    const rows = S.docs.filter((d) => filter === "all" || d.type === filter || (filter === "CPE" && d.type !== "COT"))
      .filter((d) => !q || (docNum(d) + " " + ((client(d.client) || {}).name || "")).toLowerCase().includes(q))
      .sort((a, b) => (b.date + String(b.ts)).localeCompare(a.date + String(a.ts)));
    const setup = !digits(S.settings.ruc) ? `<div class="banner">Completa el RUC y los datos de tu negocio en <b>Mi negocio</b> para emitir boletas y facturas.</div>` : "";
    return `<h1>Tus documentos</h1>${setup}
    ${S.sample ? `<p class="note">Datos de ejemplo. Bórralos en Mi negocio cuando empieces con los tuyos.</p>` : ""}
    <div class="grid kpis">
      <div class="card kpi hot"><b>${money(pend)}</b><span>Por cobrar</span></div>
      <div class="card kpi"><b>${money(paid)}</b><span>Cobrado este mes</span></div>
      <div class="card kpi"><b>${open.length}</b><span>Cotizaciones abiertas · ${money(open.reduce((a, d) => a + calc(d).total, 0))}</span></div>
    </div>
    <div class="tools">
      <div class="seg" role="group" aria-label="Filtrar">${[["all", "Todos"], ["COT", "Cotizaciones"], ["CPE", "Boletas y facturas"]].map(([k, l]) => `<button data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join("")}</div>
      <input id="q" type="search" placeholder="Buscar cliente o número" value="${esc(query)}" style="flex:1;min-width:180px" aria-label="Buscar">
    </div>
    <div class="list">${rows.length ? rows.map((d) => {
      const c = client(d.client), st = statusOf(d);
      const sun = d.type === "COT" ? "" : `<span class="pill ${d.sunatEstado}">${d.sunatEstado === "no_enviado" ? "sin emitir" : d.sunatEstado}</span>`;
      return `<button class="row" data-open="${d.id}"><div><div class="t">${esc(c ? c.name : "Sin cliente")}</div>
        <div class="s">${LABEL[d.type]} ${esc(docNum(d))} · ${fdate(d.date)}<span class="pill ${st}">${esc(st)}</span>${sun}</div></div>
        <div class="amt">${money(calc(d).total)}</div></button>`;
    }).join("") : `<div class="empty">No hay documentos todavía. Crea tu primera cotización con el botón naranja.</div>`}</div>`;
  }

  async function newDoc(type, from) {
    const st = S.settings, t = today();
    const serie = type === "COT" ? "COT" : type === "FAC" ? st.serieF : st.serieB;
    const d = { id: uuid(), type, serie, numero: type === "COT" ? await store.nextNumber("COT", "COT") : null, date: t,
      until: addDays(t, type === "COT" ? (+st.validity || 15) : (+st.due || 0)), client: from ? from.client : "", status: "borrador",
      disc: from ? from.disc : 0, inc: from ? from.inc : !!st.inc, afecto: from ? from.afecto : !!st.afecto, igvRate: from ? from.igvRate : +st.igv || 0,
      notes: from ? from.notes : "", items: from ? from.items.map((i) => ({ ...i })) : [{ d: "", q: 1, p: "", u: "ZZ" }],
      ref: from && from.type === "COT" ? from.id : null, sunatEstado: "no_enviado", sunat: null, paidOn: null, ts: Date.now() };
    S.docs.push(d); await store.flush(d); return d;
  }

  /* ---------- editor ---------- */
  function vEdit() {
    const d = S.docs.find((x) => x.id === cur); if (!d) { view = "docs"; return vDocs(); }
    const st = S.settings, L = locked(d), dis = L ? "disabled" : "";
    const statuses = d.type === "COT" ? ["borrador", "enviada", "aceptada", "rechazada"] : ["borrador", "enviada", "pagada"];
    const ref = d.ref && S.docs.find((x) => x.id === d.ref);
    const cl = client(d.client);
    return `<button class="back" data-go="docs">← Documentos</button>
    <h1>${LABEL[d.type]} ${esc(docNum(d))}</h1>
    ${ref ? `<p class="note">Creada a partir de ${esc(docNum(ref))}</p>` : ""}
    ${L ? `<p class="note">Comprobante emitido: ya no se puede modificar. Para corregirlo se emite una nota de crédito (próximamente).</p>` : ""}
    <div class="ed"><div class="grid">
      <div class="card grid f2">
        <label>Cliente<select id="eClient" data-k="client" ${dis}><option value="">${d.type === "BOL" ? "Clientes varios" : "Elige un cliente…"}</option>
          ${S.clients.map((c) => `<option value="${c.id}" ${c.id === d.client ? "selected" : ""}>${esc(c.name)}${c.numDoc ? " · " + esc(DOC_LABEL[c.tipoDoc]) + " " + esc(c.numDoc) : ""}</option>`).join("")}
          <option value="__new">+ Nuevo cliente</option></select></label>
        <label>Estado${d.type === "COT" ? "" : " de pago"}<select id="eStatus" data-k="status">${statuses.map((s) => `<option ${s === d.status ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        <label>Fecha<input id="eDate" type="date" data-k="date" value="${esc(d.date)}" ${dis}></label>
        <label>${d.type === "COT" ? "Válida hasta" : "Vencimiento"}<input id="eUntil" type="date" data-k="until" value="${esc(d.until || "")}" ${dis}></label>
        <div id="newCli" class="grid f2" hidden style="grid-column:1/-1">
          <label>Nombre o razón social<input id="ncName"></label>
          <label>Documento<select id="ncTipo">${["DNI", "RUC", "CE", "-"].map((t) => `<option value="${t}" ${(d.type === "FAC" ? "RUC" : "DNI") === t ? "selected" : ""}>${t === "-" ? "Sin documento" : t}</option>`).join("")}</select></label>
          <label>Número<input id="ncNum" inputmode="numeric"></label>
          <label>WhatsApp<input id="ncPhone" inputmode="tel" placeholder="51 987 654 321"></label>
          <button class="btn dark" id="ncAdd">Guardar cliente</button>
        </div>
        ${d.type === "FAC" && cl && cl.tipoDoc !== "RUC" ? `<p class="err" style="grid-column:1/-1">La factura necesita un cliente con RUC. Para personas usa boleta.</p>` : ""}
      </div>
      <div class="card">
        <h2>Conceptos</h2>
        <div class="it ih"><span>Descripción</span><span>Cant.</span><span>Precio${d.inc ? " (inc. IGV)" : ""}</span><span></span></div>
        <div class="items">${d.items.map((it, i) => itemRow(it, i, dis)).join("")}</div>
        <datalist id="prods">${S.products.map((p) => `<option value="${esc(p.name)}"></option>`).join("")}</datalist>
        ${L ? "" : `<div class="tools" style="margin:12px 0 0"><button class="btn" id="addItem">+ Agregar concepto</button></div>`}
      </div>
      <div class="card grid f2">
        <label>Descuento (%)<input id="eDisc" type="number" min="0" max="100" step="any" inputmode="decimal" data-k="disc" value="${esc(d.disc)}" ${dis}></label>
        <label class="chk" style="align-self:end;min-height:44px"><input id="eInc" type="checkbox" data-k="inc" ${d.inc ? "checked" : ""} ${dis}> Los precios ya incluyen IGV</label>
        <label style="grid-column:1/-1">Observaciones<textarea id="eNotes" data-k="notes" placeholder="Garantía, tiempo de entrega, condiciones…" ${dis}>${esc(d.notes)}</textarea></label>
      </div>
    </div>
    <div class="side card">
      <div class="sum" id="sum"></div><div class="letras" id="letras"></div>
      ${sunatBox(d)}
      <div class="acts">${actions(d)}</div>
      <p class="note" id="waHint"></p>
    </div></div>`;
  }
  function sunatBox(d) {
    if (d.type === "COT" || !d.sunat) return "";
    const s = d.sunat;
    const cls = d.sunatEstado === "aceptado" ? "ok" : ["error", "rechazado"].includes(d.sunatEstado) ? "bad" : "";
    const title = { simulado: "Emitido en modo simulado", aceptado: "Aceptado por SUNAT", pendiente: "Enviado, esperando respuesta de SUNAT", error: "No se pudo emitir", rechazado: "Rechazado por SUNAT" }[d.sunatEstado] || d.sunatEstado;
    const links = [["pdf", "PDF oficial"], ["xml", "XML"], ["cdr", "CDR"]].filter(([k]) => s[k] && /^https:\/\//.test(s[k]))
      .map(([k, l]) => `<a href="${esc(s[k])}" target="_blank" rel="noopener">${l}</a>`).join(" · ");
    return `<div class="sunat ${cls}"><b>${esc(title)}</b><br>${esc(s.descripcion || s.error || "")}${links ? "<br>" + links : ""}</div>`;
  }
  function actions(d) {
    const L = locked(d), sim = S.settings.sunatModo === "simulado" || store.mode === "local";
    const a = [];
    if (d.type === "COT") {
      a.push(`<button class="btn wa" id="aWa">Enviar por WhatsApp</button>`, `<button class="btn dark" id="aPdf">Descargar PDF</button>`,
        `<button class="btn pri" data-conv="BOL">Hacer boleta</button>`, `<button class="btn pri" data-conv="FAC">Hacer factura</button>`,
        `<button class="btn" id="aDup">Duplicar</button>`, `<button class="btn del" id="aDel">Eliminar</button>`);
    } else if (!L) {
      a.push(`<button class="btn pri" id="aEmit" ${busy ? "disabled" : ""}>${busy ? "Emitiendo…" : sim ? "Emitir (modo simulado)" : "Emitir a SUNAT"}</button>`,
        `<button class="btn dark" id="aPdf">Vista previa PDF</button>`, `<button class="btn del" id="aDel">Eliminar borrador</button>`);
    } else {
      a.push(`<button class="btn wa" id="aWa">Enviar por WhatsApp</button>`, `<button class="btn dark" id="aPdf">Descargar PDF</button>`);
      if (d.status !== "pagada") a.push(`<button class="btn pri" id="aPaid">Marcar como pagada</button>`);
      a.push(`<button class="btn" id="aDup">Duplicar como borrador</button>`);
    }
    return a.join("");
  }
  function itemRow(it, i, dis) {
    return `<div class="it" data-i="${i}">
      <input id="d${i}" list="prods" data-f="d" value="${esc(it.d)}" placeholder="Ej. Mantenimiento" aria-label="Descripción" ${dis}>
      <input id="q${i}" type="number" min="0" step="any" inputmode="decimal" data-f="q" value="${esc(it.q)}" placeholder="Cant." aria-label="Cantidad" ${dis}>
      <input id="p${i}" type="number" min="0" step="any" inputmode="decimal" data-f="p" value="${esc(it.p)}" placeholder="Precio" aria-label="Precio" ${dis}>
      ${dis ? "<span></span>" : `<button class="x" data-rm="${i}" aria-label="Quitar concepto">×</button>`}
      <div class="tot" id="t${i}"></div></div>`;
  }
  function paintTotals() {
    const d = S.docs.find((x) => x.id === cur); if (!d) return;
    const t = calc(d);
    d.items.forEach((it, i) => { const e = $("#t" + i); if (e) e.textContent = +it.q && +it.p ? money(+it.q * +it.p) : ""; });
    $("#sum").innerHTML = `
      ${t.desc ? `<div><span>Descuento ${esc(d.disc)}%</span><span>−${money(t.desc)}</span></div>` : ""}
      <div><span>${t.exonerada ? "Op. exonerada" : "Op. gravada"}</span><span>${money(t.exonerada || t.gravada)}</span></div>
      <div><span>IGV ${d.afecto ? esc(d.igvRate) : 0}%</span><span>${money(t.igv)}</span></div>
      <div class="big"><span>Total</span><span>${money(t.total)}</span></div>`;
    $("#letras").textContent = "Son: " + CR.letras(t.total).toLowerCase();
    const cl = client(d.client);
    $("#waHint").textContent = !cl ? (d.type === "BOL" ? "" : "Elige un cliente.") : !digits(cl.phone) ? "Este cliente no tiene WhatsApp guardado." : "";
  }

  /* ---------- PDF y WhatsApp ---------- */
  async function savePdf(d) {
    if (!window.jspdf) { toast("No se pudo cargar el generador de PDF. Revisa tu conexión."); return null; }
    const blob = CR.buildPdf(d, S).output("blob");
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = CR.pdfName(d, S);
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    return blob;
  }
  function waText(d) {
    const cl = client(d.client), t = calc(d), st = S.settings;
    const tipo = { COT: "la cotización", FAC: "la factura electrónica", BOL: "la boleta electrónica" }[d.type];
    return `Hola${cl ? " " + cl.name.split(" ")[0] : ""}, le comparto ${tipo} ${docNum(d)} de ${st.name}.\n\n` +
      t.lineas.map((l) => `• ${l.d}${l.q !== 1 ? " x" + l.q : ""}: ${money(l.total)}`).join("\n") +
      `\n\n*Total: ${money(t.total)}*` + (d.until ? `\n${d.type === "COT" ? "Válida hasta" : "Fecha de pago"}: ${fdate(d.until)}` : "") +
      (d.type !== "COT" && st.pay ? `\n\nForma de pago:\n${st.pay}` : "") + `\n\nAdjunto el PDF. ¡Gracias!`;
  }
  async function sendWa(d) {
    const text = waText(d);
    if (window.jspdf && navigator.canShare) {
      try {
        const file = new File([CR.buildPdf(d, S).output("blob")], CR.pdfName(d, S), { type: "application/pdf" });
        if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return markSent(d); }
      } catch (e) { if (e.name === "AbortError") return; }
    }
    await savePdf(d);
    const ph = digits((client(d.client) || {}).phone);
    const a = document.createElement("a"); a.href = `https://wa.me/${ph}?text=${encodeURIComponent(text)}`; a.target = "_blank"; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    markSent(d); toast("Se abrió WhatsApp. Adjunta el PDF que se acaba de descargar.");
  }
  function markSent(d) { if (d.status === "borrador") { d.status = "enviada"; store.saveDoc(d, fail); const s = $("#eStatus"); if (s) s.value = "enviada"; } }

  /* ---------- clientes y productos ---------- */
  function vClients() {
    return `<h1>Clientes</h1>
    <form class="card grid f2" id="cForm" style="margin-bottom:16px">
      <input type="hidden" id="cId">
      <label>Nombre o razón social<input id="cName" required></label>
      <label>Documento<select id="cTipo">${["DNI", "RUC", "CE", "-"].map((t) => `<option value="${t}">${t === "-" ? "Sin documento" : t}</option>`).join("")}</select></label>
      <label>Número de documento<input id="cNum" inputmode="numeric"></label>
      <label>WhatsApp (con código de país)<input id="cPhone" inputmode="tel" placeholder="51 987 654 321"></label>
      <label>Correo<input id="cEmail" type="email"></label>
      <label>Dirección<input id="cAddr"></label>
      <div style="align-self:end;display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" type="submit" id="cSave">Agregar cliente</button><button class="btn" type="button" id="cCancel" hidden>Cancelar</button></div>
    </form>
    <div class="list">${S.clients.length ? S.clients.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => {
      const n = S.docs.filter((d) => d.client === c.id).length;
      return `<button class="row" data-ec="${c.id}"><div><div class="t">${esc(c.name)}</div><div class="s">${c.numDoc ? esc(DOC_LABEL[c.tipoDoc]) + " " + esc(c.numDoc) + " · " : ""}${esc(c.phone || "Sin teléfono")} · ${n} documento${n === 1 ? "" : "s"}</div></div><div class="s">Editar</div></button>`;
    }).join("") : '<div class="empty">Aún no tienes clientes.</div>'}</div>`;
  }
  function vProducts() {
    return `<h1>Productos y servicios</h1>
    <p class="note">Aparecen como sugerencias al escribir un concepto, con su precio.</p>
    <form class="card grid f2" id="pForm" style="margin-bottom:16px">
      <input type="hidden" id="pId">
      <label>Nombre<input id="pName" required></label>
      <label>Precio${S.settings.inc ? " (incluye IGV)" : " (sin IGV)"}<input id="pPrice" type="number" min="0" step="any" inputmode="decimal" required></label>
      <label>Tipo<select id="pUnit"><option value="ZZ">Servicio</option><option value="NIU">Producto (unidad)</option></select></label>
      <div style="align-self:end;display:flex;gap:8px;flex-wrap:wrap"><button class="btn pri" type="submit" id="pSave">Agregar</button><button class="btn" type="button" id="pCancel" hidden>Cancelar</button></div>
    </form>
    <div class="list">${S.products.length ? S.products.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<button class="row" data-ep="${p.id}"><div><div class="t">${esc(p.name)}</div><div class="s">${p.unit === "NIU" ? "Producto" : "Servicio"}</div></div><div class="amt">${money(p.price)}</div></button>`).join("") : '<div class="empty">Aún no tienes productos.</div>'}</div>`;
  }

  /* ---------- mi negocio ---------- */
  function vSettings() {
    const s = S.settings, cloud = store.mode === "cloud";
    const f = (k, l, t = "text", x = "") => `<label>${l}<input id="s_${k}" data-s="${k}" type="${t}" value="${esc(s[k])}" ${x}></label>`;
    return `<h1>Mi negocio</h1><div class="grid">
    <div class="card grid f2">
      <h2 style="grid-column:1/-1">Datos del emisor</h2>
      ${f("name", "Razón social o nombre")}${f("ruc", "RUC", "text", 'inputmode="numeric" maxlength="11"')}
      ${f("phone", "Teléfono / WhatsApp", "tel")}${f("email", "Correo", "email")}${f("address", "Dirección fiscal")}
      <label>Logo<input id="s_logo" type="file" accept="image/*">${s.logo ? `<img class="logoPrev" src="${esc(s.logo)}" alt="Logo actual">` : ""}</label>
      ${f("color", "Color de marca", "color", 'style="padding:4px;height:44px"')}
      ${s.logo ? `<div style="align-self:end"><button class="btn" id="rmLogo">Quitar logo</button></div>` : ""}
    </div>
    <div class="card grid f2">
      <h2 style="grid-column:1/-1">Precios e IGV</h2>
      ${f("igv", "IGV (%)", "number", 'min="0" step="any" inputmode="decimal"')}
      <label class="chk" style="align-self:end;min-height:44px"><input id="s_afecto" data-s="afecto" type="checkbox" ${s.afecto ? "checked" : ""}> Mis ventas están afectas al IGV</label>
      <label class="chk" style="min-height:44px"><input id="s_inc" data-s="inc" type="checkbox" ${s.inc ? "checked" : ""}> Mis precios ya incluyen IGV</label>
      ${f("validity", "Días de validez de cotizaciones", "number", 'min="1"')}${f("due", "Días para pagar comprobantes", "number", 'min="0"')}
      <label style="grid-column:1/-1">Forma de pago<textarea id="s_pay" data-s="pay" placeholder="Yape, Plin, cuenta bancaria…">${esc(s.pay)}</textarea></label>
      <label style="grid-column:1/-1">Pie de página<input id="s_foot" data-s="foot" value="${esc(s.foot)}"></label>
    </div>
    <div class="card grid f2">
      <h2 style="grid-column:1/-1">Facturación electrónica (SUNAT)</h2>
      ${f("serieF", "Serie de facturas", "text", 'maxlength="4" pattern="F[A-Z0-9]{3}"')}${f("serieB", "Serie de boletas", "text", 'maxlength="4" pattern="B[A-Z0-9]{3}"')}
      <label>Modo de emisión<select id="s_sunatModo" data-s="sunatModo" ${cloud ? "" : "disabled"}>
        ${[["simulado", "Simulado (sin enviar a SUNAT)"], ["pruebas", "Pruebas con el proveedor"], ["produccion", "Producción (válido ante SUNAT)"]].map(([v, l]) => `<option value="${v}" ${s.sunatModo === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${cloud ? `<p class="note" style="grid-column:1/-1">Para pruebas o producción, pega la ruta y el token que te da tu proveedor OSE/PSE (por ejemplo Nubefact). Se guardan en el servidor y no se vuelven a mostrar. <b id="credState"></b></p>
      <label>Ruta de la API<input id="credRuta" placeholder="https://api.nubefact.com/api/v1/…" autocomplete="off"></label>
      <label>Token<input id="credToken" type="password" autocomplete="off"></label>
      <div><button class="btn dark" id="credSave">Guardar credenciales</button></div>`
      : `<p class="note" style="grid-column:1/-1">En la demo sin cuenta todo se emite en modo simulado. Crea una cuenta para conectar tu proveedor.</p>`}
    </div>
    ${store.mode === "local" ? `<div class="card"><h2>Datos de la demo</h2><p class="note">Se guardan solo en este navegador.</p>
      <div class="tools"><button class="btn del" id="bClear">Borrar todos los datos de la demo</button></div></div>` : ""}
    </div>`;
  }
  function loadLogo(file) {
    const r = new FileReader();
    r.onload = () => { const img = new Image(); img.onload = () => {
      const k = Math.min(1, 400 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      S.settings.logo = c.toDataURL("image/png"); saveSettings(true);
    }; img.src = r.result; };
    r.readAsDataURL(file);
  }
  let setT;
  function saveSettings(now) {
    clearTimeout(setT);
    const run = () => store.saveSettings(S.settings).then(() => now && (render(), toast("Guardado"))).catch(fail);
    now ? run() : (setT = setTimeout(run, 700));
  }

  /* ---------- eventos ---------- */
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("button,[data-open],[data-go]"); if (!t) return;
    try {
      if (t.dataset.act === "demo") return start(true);
      if (t.dataset.act === "logout") { await store.signOut(); store = null; S = null; return start(false); }
      if (t.dataset.auth) { authMode = t.dataset.auth; return render(); }
      if (t.dataset.v) return go(t.dataset.v);
      if (t.dataset.go) return go(t.dataset.go);
      if (t.dataset.f && t.closest(".seg")) { filter = t.dataset.f; return render(); }
      if (t.dataset.open) return go("edit", t.dataset.open);
      if (t.id === "fab") return go("edit", (await newDoc("COT")).id);
      const d = S && S.docs.find((x) => x.id === cur);
      if (view === "edit" && d) {
        if (t.id === "addItem") { d.items.push({ d: "", q: 1, p: "", u: "ZZ" }); store.saveDoc(d, fail); render(); $("#d" + (d.items.length - 1)).focus(); return; }
        if (t.dataset.rm != null) { d.items.splice(+t.dataset.rm, 1); if (!d.items.length) d.items.push({ d: "", q: 1, p: "", u: "ZZ" }); store.saveDoc(d, fail); return render(); }
        if (t.id === "aPdf") { if (await savePdf(d)) toast("PDF listo"); return; }
        if (t.id === "aWa") return sendWa(d);
        if (t.dataset.conv) {
          d.status = "aceptada"; store.saveDoc(d, fail);
          const n = await newDoc(t.dataset.conv, d);
          if (t.dataset.conv === "FAC" && (client(n.client) || {}).tipoDoc !== "RUC") toast("Ojo: para factura el cliente debe tener RUC.", 5000);
          return go("edit", n.id);
        }
        if (t.id === "aEmit") {
          if (busy) return;
          const sim = S.settings.sunatModo === "simulado" || store.mode === "local";
          if (!sim && !(await ask(`Se enviará ${LABEL[d.type].toLowerCase()} a SUNAT (${S.settings.sunatModo}). Después no se podrá modificar. ¿Continuar?`, "Emitir"))) return;
          busy = true; render();
          try { await store.emitir(d); toast(d.sunatEstado === "simulado" ? `Emitida ${docNum(d)} (simulado)` : `Comprobante ${docNum(d)}: ${d.sunatEstado}`); }
          catch (err) { fail(err); }
          finally { busy = false; render(); }
          return;
        }
        if (t.id === "aPaid") { d.status = "pagada"; d.paidOn = today(); store.saveDoc(d, fail); render(); return toast("¡Cobrado!"); }
        if (t.id === "aDup") { const n = await newDoc(d.type, d); n.ref = null; toast("Copia creada"); return go("edit", n.id); }
        if (t.id === "aDel") {
          if (await ask(`¿Eliminar ${LABEL[d.type].toLowerCase()} ${docNum(d)}? No se puede deshacer.`, "Eliminar")) { await store.deleteDoc(d.id); S.docs = S.docs.filter((x) => x !== d); go("docs"); }
          return;
        }
        if (t.id === "ncAdd") {
          const name = $("#ncName").value.trim(); if (!name) return $("#ncName").focus();
          const c = { id: uuid(), name, tipoDoc: $("#ncTipo").value, numDoc: digits($("#ncNum").value), phone: $("#ncPhone").value.trim(), email: "", address: "" };
          await store.saveClient(c); S.clients.push(c); d.client = c.id; store.saveDoc(d, fail); render(); return toast("Cliente agregado");
        }
      }
      if (t.dataset.ec) {
        const c = client(t.dataset.ec);
        $("#cId").value = c.id; $("#cName").value = c.name; $("#cTipo").value = c.tipoDoc; $("#cNum").value = c.numDoc; $("#cPhone").value = c.phone; $("#cEmail").value = c.email; $("#cAddr").value = c.address;
        $("#cSave").textContent = "Guardar cambios"; $("#cCancel").hidden = false;
        if (!$("#cDel")) $("#cCancel").insertAdjacentHTML("afterend", '<button class="btn del" type="button" id="cDel">Eliminar</button>');
        window.scrollTo(0, 0); return $("#cName").focus();
      }
      if (t.id === "cCancel" || t.id === "pCancel") return render();
      if (t.id === "cDel") {
        const id = $("#cId").value;
        if (await ask("¿Eliminar este cliente? Sus documentos se conservan.", "Eliminar")) { await store.deleteClient(id); S.clients = S.clients.filter((c) => c.id !== id); render(); }
        return;
      }
      if (t.dataset.ep) {
        const p = S.products.find((x) => x.id === t.dataset.ep);
        $("#pId").value = p.id; $("#pName").value = p.name; $("#pPrice").value = p.price; $("#pUnit").value = p.unit || "ZZ";
        $("#pSave").textContent = "Guardar"; $("#pCancel").hidden = false;
        if (!$("#pDel")) $("#pCancel").insertAdjacentHTML("afterend", '<button class="btn del" type="button" id="pDel">Eliminar</button>');
        return window.scrollTo(0, 0);
      }
      if (t.id === "pDel") { const id = $("#pId").value; await store.deleteProduct(id); S.products = S.products.filter((p) => p.id !== id); return render(); }
      if (t.id === "rmLogo") { S.settings.logo = ""; return saveSettings(true); }
      if (t.id === "credSave") {
        const ruta = $("#credRuta").value.trim(), token = $("#credToken").value.trim();
        if (!ruta || !token) return toast("Completa la ruta y el token.");
        await store.saveCredentials(ruta, token); $("#credToken").value = ""; $("#credRuta").value = ""; render(); return toast("Credenciales guardadas");
      }
      if (t.id === "bClear") { if (await ask("¿Borrar clientes, productos y documentos de la demo?", "Borrar")) { store.reset(); render(); toast("Listo, empieza con tus datos"); } return; }
    } catch (err) { fail(err); }
  });

  document.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      if (e.target.id === "authForm") {
        const email = $("#aEmail").value.trim(), pass = $("#aPass").value, err = $("#aErr");
        $("#aGo").disabled = true; err.hidden = true;
        try {
          if (authMode === "in") await store.signIn(email, pass);
          else if (!(await store.signUp(email, pass))) { err.textContent = "Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego entra aquí."; err.hidden = false; $("#aGo").disabled = false; return; }
          await start(false);
        } catch (x) { err.textContent = x.message === "Invalid login credentials" ? "Correo o contraseña incorrectos." : x.message; err.hidden = false; $("#aGo").disabled = false; }
        return;
      }
      if (e.target.id === "cForm") {
        const id = $("#cId").value;
        const v = { name: $("#cName").value.trim(), tipoDoc: $("#cTipo").value, numDoc: digits($("#cNum").value), phone: $("#cPhone").value.trim(), email: $("#cEmail").value.trim(), address: $("#cAddr").value.trim() };
        if (!v.name) return;
        if (v.tipoDoc === "RUC" && v.numDoc.length !== 11) return toast("El RUC debe tener 11 dígitos.");
        if (v.tipoDoc === "DNI" && v.numDoc.length !== 8) return toast("El DNI debe tener 8 dígitos.");
        const c = id ? Object.assign(client(id), v) : { id: uuid(), ...v };
        await store.saveClient(c); if (!id) S.clients.push(c); render(); toast(id ? "Cliente actualizado" : "Cliente agregado");
      }
      if (e.target.id === "pForm") {
        const id = $("#pId").value, v = { name: $("#pName").value.trim(), price: +$("#pPrice").value || 0, unit: $("#pUnit").value };
        if (!v.name) return;
        const p = id ? Object.assign(S.products.find((x) => x.id === id), v) : { id: uuid(), ...v };
        await store.saveProduct(p); if (!id) S.products.push(p); render(); toast(id ? "Producto actualizado" : "Producto agregado");
      }
    } catch (err) { fail(err); }
  });

  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el.id === "q") { query = el.value; const pos = el.selectionStart; render(); const q = $("#q"); q.focus(); q.setSelectionRange(pos, pos); return; }
    if (view === "edit") {
      const d = S.docs.find((x) => x.id === cur); if (!d) return;
      const row = el.closest(".it");
      if (row) {
        const i = +row.dataset.i, f = el.dataset.f;
        d.items[i][f] = f === "d" ? el.value : el.value === "" ? "" : +el.value;
        if (f === "d") { const p = S.products.find((p) => p.name === el.value); if (p) { d.items[i].p = p.price; d.items[i].u = p.unit; $("#p" + i).value = p.price; } }
        store.saveDoc(d, fail); return paintTotals();
      }
      const k = el.dataset.k; if (!k) return;
      if (k === "client") { if (el.value === "__new") { $("#newCli").hidden = false; return $("#ncName").focus(); } $("#newCli").hidden = true; }
      d[k] = el.type === "checkbox" ? el.checked : k === "disc" ? +el.value || 0 : el.value;
      if (k === "status" && el.value === "pagada") d.paidOn = today();
      store.saveDoc(d, fail); return paintTotals();
    }
    if (view === "settings" && el.dataset.s) {
      const k = el.dataset.s;
      S.settings[k] = el.type === "checkbox" ? el.checked : ["igv", "validity", "due"].includes(k) ? +el.value || 0 : ["serieF", "serieB"].includes(k) ? el.value.toUpperCase() : el.value;
      if (S.sample) S.sample = false;
      saveSettings();
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "s_logo" && e.target.files[0]) loadLogo(e.target.files[0]);
    if (view === "edit" && e.target.dataset.k === "client" && e.target.value !== "__new") render();
  });
  addEventListener("beforeunload", () => { if (S && store) S.docs.forEach((d) => store.timers && store.timers[d.id] && store.flush(d)); });

  start(false);
})();
