// Dónde se guardan los datos. Dos implementaciones con la misma interfaz:
//  - LocalStore: demo en este dispositivo (localStorage), emisión simulada.
//  - CloudStore: Supabase (cuentas, datos en la nube, emisión con la función emitir-comprobante).
window.CR = window.CR || {};
(() => {
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
    "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));
  const EMITIDO = ["simulado", "pendiente", "aceptado"];
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };

  const DEFAULTS = { name: "", ruc: "", phone: "", email: "", address: "", logo: "", color: "#ff4f00", serieF: "F001", serieB: "B001",
    sunatModo: "simulado", sym: "S/ ", igv: 18, inc: true, afecto: true, validity: 15, due: 7, pay: "", foot: "Gracias por su preferencia." };

  function randomHash() { return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(20)))); }

  /* ---------------- Demo local ---------------- */
  const KEY = "cotiza.pe.v1";
  function sample() {
    const c1 = uuid(), c2 = uuid(), c3 = uuid(), t = today();
    const S = {
      settings: { ...DEFAULTS, name: "Refrigeración Martínez E.I.R.L.", ruc: "20601234567", phone: "51 987 654 321",
        email: "contacto@ejemplo.pe", address: "Av. Los Próceres 120, San Juan de Lurigancho, Lima",
        pay: "Yape / Plin: 987 654 321\nBCP Cta. Cte. Soles: 191-1234567-0-12" },
      clients: [
        { id: c1, tipoDoc: "DNI", numDoc: "45678912", name: "Ana López", phone: "51 912 345 678", email: "", address: "Jr. Los Robles 45, SJL" },
        { id: c2, tipoDoc: "RUC", numDoc: "20512345678", name: "Café La Esquina S.A.C.", phone: "51 923 456 789", email: "", address: "Av. Wiesse 900, SJL" },
        { id: c3, tipoDoc: "DNI", numDoc: "70123456", name: "Jorge Ramírez", phone: "51 934 567 890", email: "", address: "" },
      ],
      products: [
        { id: uuid(), name: "Mantenimiento de aire acondicionado", price: 150, unit: "ZZ" },
        { id: uuid(), name: "Instalación de split 12000 BTU", price: 450, unit: "ZZ" },
        { id: uuid(), name: "Recarga de gas refrigerante R410A", price: 180, unit: "ZZ" },
        { id: uuid(), name: "Visita técnica de diagnóstico", price: 50, unit: "ZZ" },
        { id: uuid(), name: "Tubería de cobre 1/4 (metro)", price: 25, unit: "NIU" },
      ],
      seq: { "COT-COT": 2, "FAC-F001": 1, "BOL-B001": 1 },
      docs: [],
    };
    const base = { disc: 0, inc: true, afecto: true, igvRate: 18, notes: "", ref: null, sunatEstado: "no_enviado", sunat: null, paidOn: null };
    S.docs.push(
      { ...base, id: uuid(), type: "COT", serie: "COT", numero: 2, date: t, until: addDays(t, 15), client: c3, status: "enviada",
        items: [{ d: "Instalación de split 12000 BTU", q: 1, p: 450, u: "ZZ" }, { d: "Tubería de cobre 1/4 (metro)", q: 4, p: 25, u: "NIU" }],
        notes: "Incluye soporte metálico y 3 metros de cableado.", ts: Date.now() },
      { ...base, id: uuid(), type: "FAC", serie: "F001", numero: 1, date: addDays(t, -2), until: addDays(t, 5), client: c2, status: "enviada",
        items: [{ d: "Mantenimiento de aire acondicionado", q: 3, p: 150, u: "ZZ" }, { d: "Recarga de gas refrigerante R410A", q: 1, p: 180, u: "ZZ" }],
        ts: Date.now() - 1e5 },
      { ...base, id: uuid(), type: "BOL", serie: "B001", numero: 1, date: addDays(t, -5), until: addDays(t, -5), client: c1, status: "pagada", paidOn: addDays(t, -5),
        items: [{ d: "Mantenimiento de aire acondicionado", q: 1, p: 150, u: "ZZ" }], ts: Date.now() - 2e5 },
    );
    S.docs.slice(1).forEach((d) => {
      const cl = S.clients.find((c) => c.id === d.client), hash = randomHash();
      d.sunatEstado = "simulado";
      d.sunat = { modo: "simulado", aceptada: true, hash, qr: CR.cadenaQR(d, S.settings, cl, hash), descripcion: "SIMULADO: no se envió a SUNAT.", emitido_en: new Date().toISOString() };
    });
    S.sample = true;
    return S;
  }

  class LocalStore {
    constructor() { this.mode = "local"; this.user = null; }
    async load() {
      let S = null;
      try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* sin almacenamiento */ }
      if (!S || !S.settings) S = sample();
      S.settings = { ...DEFAULTS, ...S.settings };
      this.S = S; this.persist(); return S;
    }
    persist() { clearTimeout(this.t); this.t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(this.S)); } catch (e) { /* lleno o bloqueado */ } }, 150); }
    async saveSettings() { this.persist(); }
    async saveClient() { this.persist(); }
    async deleteClient() { this.persist(); }
    async saveProduct() { this.persist(); }
    async deleteProduct() { this.persist(); }
    saveDoc() { this.persist(); }
    async flush() { this.persist(); }
    async deleteDoc() { this.persist(); }
    async nextNumber(type, serie) { const k = `${type}-${serie}`; this.S.seq[k] = (this.S.seq[k] || 0) + 1; this.persist(); return this.S.seq[k]; }
    async emitir(d) {
      const st = this.S.settings, cl = this.S.clients.find((c) => c.id === d.client) || null;
      const e = CR.validar(d, st, cl);
      if (e.length) throw new Error(e.join(" "));
      if (!d.numero) d.numero = await this.nextNumber(d.type, d.serie);
      const hash = randomHash();
      d.sunatEstado = "simulado";
      d.sunat = { modo: "simulado", aceptada: true, hash, qr: CR.cadenaQR(d, st, cl, hash),
        descripcion: "SIMULADO: no se envió a SUNAT (demo local).", emitido_en: new Date().toISOString() };
      this.persist();
    }
    async hasCredentials() { return false; }
    async saveCredentials() { throw new Error("En la demo local no se guardan credenciales. Crea una cuenta."); }
    async signOut() {}
    reset() { this.S.clients = []; this.S.products = []; this.S.docs = []; this.S.seq = {}; this.S.sample = false; this.persist(); }
  }

  /* ---------------- Supabase ---------------- */
  const toDoc = (r) => ({ id: r.id, type: r.tipo, serie: r.serie, numero: r.numero, date: r.fecha, until: r.vence, client: r.cliente_id,
    items: r.items || [], disc: +r.descuento, inc: r.incluye_igv, afecto: r.afecto_igv, igvRate: +r.igv_tasa, notes: r.notas || "",
    status: r.estado, paidOn: r.pagado_en, ref: r.ref_id, sunatEstado: r.sunat_estado, sunat: r.sunat, ts: Date.parse(r.created_at) });
  const fromDoc = (d, negocioId) => {
    const t = CR.calc(d);
    return { id: d.id, negocio_id: negocioId, tipo: d.type, serie: d.serie, numero: d.numero || null, fecha: d.date, vence: d.until || null,
      cliente_id: d.client || null, items: d.items, descuento: +d.disc || 0, incluye_igv: !!d.inc, afecto_igv: !!d.afecto, igv_tasa: +d.igvRate || 0,
      gravada: t.gravada, exonerada: t.exonerada, igv: t.igv, total: t.total, notas: d.notes || null, estado: d.status, pagado_en: d.paidOn || null, ref_id: d.ref || null };
  };
  const toClient = (r) => ({ id: r.id, tipoDoc: r.tipo_doc, numDoc: r.num_doc || "", name: r.nombre, phone: r.telefono || "", email: r.email || "", address: r.direccion || "" });
  const SETTING_COLS = { name: "razon_social", ruc: "ruc", phone: "telefono", email: "email", address: "direccion", logo: "logo", color: "color",
    serieF: "serie_factura", serieB: "serie_boleta", sunatModo: "sunat_modo" };

  class CloudStore {
    constructor(url, key) { this.mode = "cloud"; this.sb = window.supabase.createClient(url, key); this.timers = {}; }
    async session() { const { data } = await this.sb.auth.getSession(); this.user = data.session && data.session.user; return this.user; }
    async signIn(email, password) { const { data, error } = await this.sb.auth.signInWithPassword({ email, password }); if (error) throw error; this.user = data.user; }
    async signUp(email, password) {
      const { data, error } = await this.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split("#")[0] } });
      if (error) throw error; this.user = data.session ? data.user : null; return !!data.session;
    }
    async signOut() { await this.sb.auth.signOut(); this.user = null; }
    ok({ data, error }) { if (error) throw new Error(error.message); return data; }
    async load() {
      let neg = this.ok(await this.sb.from("negocios").select("*").maybeSingle());
      if (!neg) neg = this.ok(await this.sb.from("negocios").insert({ email: this.user.email }).select().single());
      this.negocioId = neg.id;
      const [cl, pr, dc] = await Promise.all([
        this.sb.from("clientes").select("*").order("nombre"),
        this.sb.from("productos").select("*").order("nombre"),
        this.sb.from("documentos").select("*").order("fecha", { ascending: false }).limit(500),
      ]);
      const settings = { ...DEFAULTS, ...(neg.ajustes || {}) };
      for (const [k, col] of Object.entries(SETTING_COLS)) if (neg[col] != null) settings[k] = neg[col];
      this.S = { settings, clients: this.ok(cl).map(toClient), products: this.ok(pr).map((r) => ({ id: r.id, name: r.nombre, price: +r.precio, unit: r.unidad })),
        docs: this.ok(dc).map(toDoc), seq: {} };
      return this.S;
    }
    async saveSettings(st) {
      const row = { ajustes: {} };
      for (const [k, v] of Object.entries(st)) if (SETTING_COLS[k]) row[SETTING_COLS[k]] = v === "" && k !== "name" ? null : v; else row.ajustes[k] = v;
      this.ok(await this.sb.from("negocios").update(row).eq("id", this.negocioId));
    }
    async saveClient(c) {
      this.ok(await this.sb.from("clientes").upsert({ id: c.id, negocio_id: this.negocioId, tipo_doc: c.tipoDoc, num_doc: c.numDoc || null,
        nombre: c.name, telefono: c.phone || null, email: c.email || null, direccion: c.address || null }));
    }
    async deleteClient(id) { this.ok(await this.sb.from("clientes").delete().eq("id", id)); }
    async saveProduct(p) { this.ok(await this.sb.from("productos").upsert({ id: p.id, negocio_id: this.negocioId, nombre: p.name, precio: +p.price || 0, unidad: p.unit })); }
    async deleteProduct(id) { this.ok(await this.sb.from("productos").delete().eq("id", id)); }
    // Guardado automático con espera, un temporizador por documento.
    saveDoc(d, onError) {
      clearTimeout(this.timers[d.id]);
      this.timers[d.id] = setTimeout(async () => {
        delete this.timers[d.id];
        const { error } = await this.sb.from("documentos").upsert(fromDoc(d, this.negocioId));
        if (error && onError) onError(error.message);
      }, 600);
    }
    async flush(d) {
      if (!this.timers[d.id] && d._saved) return;
      clearTimeout(this.timers[d.id]); delete this.timers[d.id];
      this.ok(await this.sb.from("documentos").upsert(fromDoc(d, this.negocioId))); d._saved = true;
    }
    async deleteDoc(id) { clearTimeout(this.timers[id]); this.ok(await this.sb.from("documentos").delete().eq("id", id)); }
    async nextNumber(type, serie) { return this.ok(await this.sb.rpc("siguiente_numero", { p_tipo: type, p_serie: serie })); }
    async emitir(d) {
      const st = this.S.settings, cl = this.S.clients.find((c) => c.id === d.client) || null;
      const e = CR.validar(d, st, cl);
      if (e.length) throw new Error(e.join(" "));
      d._saved = false; await this.flush(d);
      const { data, error } = await this.sb.functions.invoke("emitir-comprobante", { body: { documento_id: d.id } });
      let res = data;
      if (error) {
        try { res = await error.context.json(); } catch (x) { throw new Error(error.message); }
      }
      if (res && res.numero) d.numero = res.numero;
      if (res && res.estado) { d.sunatEstado = res.estado; d.sunat = res.sunat; }
      if (!res || res.error) throw new Error((res && res.error) || "No se pudo emitir");
    }
    async hasCredentials() { return !!this.ok(await this.sb.rpc("tiene_credenciales")); }
    async saveCredentials(ruta, token) { this.ok(await this.sb.rpc("guardar_credenciales", { p_ruta: ruta, p_token: token })); }
  }

  Object.assign(CR, { LocalStore, CloudStore, uuid, today, addDays, EMITIDO, DEFAULTS });
})();
