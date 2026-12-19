// PDF de cotización / representación impresa de factura o boleta electrónica (jsPDF + qrcode-generator).
window.CR = window.CR || {};
(() => {
  const label = { COT: "COTIZACIÓN", FAC: "FACTURA ELECTRÓNICA", BOL: "BOLETA DE VENTA ELECTRÓNICA" };
  const fdate = (s) => (s ? s.split("-").reverse().join("/") : "");
  const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); const n = parseInt(m ? m[1] : "ff4f00", 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const num = (d) => (d.type === "COT" ? `COT-${String(d.numero).padStart(4, "0")}` : d.numero ? `${d.serie}-${String(d.numero).padStart(8, "0")}` : `${d.serie}-BORRADOR`);
  const DOC_LABEL = { RUC: "RUC", DNI: "DNI", CE: "C.E.", "-": "" };

  function money(n, st) { return (st.sym || "") + (Number(n) || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function drawQR(pdf, text, x, y, size) {
    if (!window.qrcode) return;
    const q = window.qrcode(0, "M"); q.addData(text); q.make();
    const n = q.getModuleCount(), s = size / n;
    pdf.setFillColor(0, 0, 0);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) pdf.rect(x + c * s, y + r * s, s + 0.02, s + 0.02, "F");
  }

  function build(d, S) {
    const { jsPDF } = window.jspdf;
    const st = S.settings, cl = S.clients.find((c) => c.id === d.client) || {}, t = CR.calc(d), acc = hex(st.color);
    const emitido = CR.EMITIDO.includes(d.sunatEstado);
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const W = 210, M = 15; let y = M;
    const ink = () => pdf.setTextColor(17, 18, 20), mute = () => pdf.setTextColor(95, 99, 106);

    if (d.type !== "COT" && (!emitido || d.sunatEstado === "simulado")) {
      pdf.saveGraphicsState(); pdf.setGState(new pdf.GState({ opacity: 0.08 }));
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(64); pdf.setTextColor(200, 0, 0);
      pdf.text(emitido ? "DEMO SIN VALIDEZ" : "BORRADOR", W / 2, 165, { align: "center", angle: 30 });
      pdf.restoreGraphicsState();
    }
    pdf.setFillColor(...acc); pdf.rect(0, 0, W, 3, "F");

    // Emisor
    let lx = M;
    if (st.logo) { try { const p = pdf.getImageProperties(st.logo); const h = 18, w = Math.min(40, p.width * h / p.height); pdf.addImage(st.logo, "PNG", M, y, w, h); lx = M + w + 4; } catch (e) { /* logo inválido */ } }
    ink(); pdf.setFont("helvetica", "bold"); pdf.setFontSize(13);
    const nameLines = pdf.splitTextToSize(st.name || "Mi negocio", 118 - lx);
    pdf.text(nameLines, lx, y + 5);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); mute();
    const info = [st.address, [st.phone && "Tel./WhatsApp: " + st.phone, st.email].filter(Boolean).join("  ·  ")].filter(Boolean);
    const infoLines = info.flatMap((l) => pdf.splitTextToSize(l, 118 - lx));
    pdf.text(infoLines, lx, y + 5 + nameLines.length * 5);

    // Recuadro del comprobante
    const bx = 128, bw = W - M - bx;
    pdf.setDrawColor(...acc); pdf.setLineWidth(0.6); pdf.roundedRect(bx, y, bw, 26, 2, 2, "S");
    ink(); pdf.setFont("helvetica", "bold"); pdf.setFontSize(10);
    if (st.ruc) pdf.text("R.U.C. " + st.ruc, bx + bw / 2, y + 7, { align: "center" });
    pdf.setTextColor(...acc); pdf.setFontSize(d.type === "BOL" ? 8.5 : 10);
    pdf.text(label[d.type], bx + bw / 2, y + 14, { align: "center" });
    ink(); pdf.setFontSize(10.5); pdf.text(num(d), bx + bw / 2, y + 21, { align: "center" });
    y = Math.max(y + 30, y + 8 + (nameLines.length * 5) + infoLines.length * 3.8);

    // Cliente y fechas
    pdf.setFillColor(244, 244, 245); pdf.roundedRect(M, y, W - 2 * M, 22, 2, 2, "F");
    pdf.setFontSize(8.5); mute(); pdf.setFont("helvetica", "normal");
    pdf.text(d.type === "COT" ? "Cliente:" : "Señor(es):", M + 4, y + 6);
    pdf.text((DOC_LABEL[cl.tipoDoc] || "Doc.") + ":", M + 4, y + 11.5);
    pdf.text("Dirección:", M + 4, y + 17);
    ink(); pdf.setFont("helvetica", "bold"); pdf.text(String(cl.name || "CLIENTES VARIOS").slice(0, 70), M + 22, y + 6);
    pdf.setFont("helvetica", "normal");
    pdf.text(cl.numDoc || "—", M + 22, y + 11.5); pdf.text(String(cl.address || "—").slice(0, 70), M + 22, y + 17);
    mute(); pdf.text("Fecha de emisión:", 140, y + 6); pdf.text(d.type === "COT" ? "Válida hasta:" : "Vencimiento:", 140, y + 11.5); pdf.text("Moneda:", 140, y + 17);
    ink(); pdf.text(fdate(d.date), W - M - 4, y + 6, { align: "right" }); pdf.text(fdate(d.until) || "—", W - M - 4, y + 11.5, { align: "right" });
    pdf.text("Soles", W - M - 4, y + 17, { align: "right" });
    y += 29;

    // Detalle
    const cx = { q: M, u: M + 14, d: M + 28, p: 160, t: W - M };
    pdf.setDrawColor(...acc); pdf.setLineWidth(0.5); pdf.line(M, y, W - M, y);
    pdf.setFontSize(7.5); mute(); pdf.setFont("helvetica", "bold");
    pdf.text("CANT.", cx.q, y + 4.5); pdf.text("UNID.", cx.u, y + 4.5); pdf.text("DESCRIPCIÓN", cx.d, y + 4.5);
    pdf.text("P. UNIT.", cx.p, y + 4.5, { align: "right" }); pdf.text("IMPORTE", cx.t, y + 4.5, { align: "right" });
    y += 8; pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5); ink(); pdf.setDrawColor(222, 223, 226); pdf.setLineWidth(0.2);
    t.lineas.forEach((l) => {
      const lines = pdf.splitTextToSize(l.d, 100); const h = lines.length * 4.3 + 3;
      if (y + h > 262) { pdf.addPage(); y = M; }
      pdf.text(String(l.q), cx.q, y + 3.5); pdf.text(l.u === "ZZ" ? "SERV." : "UND.", cx.u, y + 3.5); pdf.text(lines, cx.d, y + 3.5);
      pdf.text(money(l.p, st), cx.p, y + 3.5, { align: "right" }); pdf.text(money(l.q * l.p, st), cx.t, y + 3.5, { align: "right" });
      y += h; pdf.line(M, y - 1.5, W - M, y - 1.5);
    });

    // Totales
    y += 3; if (y > 222) { pdf.addPage(); y = M; }
    const ty = y;
    const rows = [];
    if (t.desc) rows.push([`Descuento ${d.disc}%`, "-" + money(t.desc, st)]);
    rows.push(t.exonerada ? ["Op. exonerada", money(t.exonerada, st)] : ["Op. gravada", money(t.gravada, st)]);
    rows.push([`IGV ${d.afecto ? d.igvRate : 0}%`, money(t.igv, st)]);
    pdf.setFontSize(9.5); mute();
    rows.forEach(([a, b]) => { pdf.text(a, 140, y); pdf.text(b, W - M, y, { align: "right" }); y += 5.5; });
    pdf.setFillColor(...acc); pdf.roundedRect(132, y - 3.5, W - M - 132, 10, 2, 2, "F");
    pdf.setTextColor(255, 255, 255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(11.5);
    pdf.text("TOTAL", 136, y + 3); pdf.text(money(t.total, st), W - M - 3, y + 3, { align: "right" });
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); ink();
    pdf.text(pdf.splitTextToSize("SON: " + CR.letras(t.total), 110), M, ty);
    y += 14;

    const block = (title, txt) => {
      if (!txt) return; const l = pdf.splitTextToSize(txt, W - 2 * M - (d.sunat ? 34 : 0));
      if (y + 6 + l.length * 4.2 > 280) { pdf.addPage(); y = M; }
      ink(); pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5); pdf.text(title, M, y);
      pdf.setFont("helvetica", "normal"); mute(); pdf.text(l, M, y + 4.5); y += 8 + l.length * 4.2;
    };
    // QR y hash del comprobante emitido
    if (emitido && d.sunat) {
      if (y > 245) { pdf.addPage(); y = M; }
      const qy = y;
      drawQR(pdf, d.sunat.qr || CR.cadenaQR(d, st, cl, d.sunat.hash || ""), W - M - 28, qy, 28);
      pdf.setFontSize(7.5); mute();
      const rep = `Representación impresa de la ${label[d.type].toLowerCase()}.` + (d.sunatEstado === "simulado" ? " DEMO: no fue enviada a SUNAT y no tiene validez tributaria." : " Consulte su validez en www.sunat.gob.pe");
      pdf.text(pdf.splitTextToSize(rep, W - 2 * M - 34), M, qy + 3);
      if (d.sunat.hash) pdf.text("Código hash: " + d.sunat.hash, M, qy + 12);
      y = qy + 18;
    }
    block("Observaciones", d.notes);
    block("Forma de pago", st.pay);
    pdf.setFontSize(7.5); pdf.setTextColor(140, 144, 150);
    const pie = [st.foot || "", d.type === "COT" ? "Esta cotización no es un comprobante de pago." : ""].filter(Boolean);
    pdf.text(pie, W / 2, 287, { align: "center" });
    return pdf;
  }

  const fileName = (d, S) => {
    const cl = S.clients.find((c) => c.id === d.client);
    return `${num(d)}-${(cl ? cl.name : "cliente").replace(/[^\wáéíóúñ ]/gi, "").trim().replace(/\s+/g, "-")}.pdf`;
  };

  Object.assign(CR, { buildPdf: build, pdfName: fileName, docNum: num, money, fdate, DOC_LABEL });
})();
