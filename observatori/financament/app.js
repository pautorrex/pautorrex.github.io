"use strict";
/* Les dades es llegeixen del repositori deficit_fiscal_balears, que és on es generen i s'actualitzen. */
const DADES = "/deficit_fiscal_balears/data/";
// Visualitzacio de saldos fiscals regionals. Sense dependencies: SVG escrit a ma.
// Tot el text que prove de dades s'insereix amb textContent / createTextNode.

const SVGNS = "http://www.w3.org/2000/svg";
const state = { mesura: "pct_pib", neutr: "pob", preus: "c22" };
let PREUS = { base: 2022, factor: {} };  // multiplicador d'euros corrents a euros constants (saldos.json)
let DB = null;          // {series, territoris, files:[{...}]}
let IDX = new Map();    // "serie|any|territori" -> fila

const SERIE_CURT = {
  scpt: "SCPT – Hisenda (oficial)",
  bu2018: "Barberán i Uriel (2018)",
  ub2007: "Uriel i Barberán (2007)",
  ief2122: "Estimació pròpia (dades de l'IEF)",
};
const SERIE_COLOR = { scpt: "--series-1", bu2018: "--series-2", ub2007: "--series-3", ief2122: "--series-4" };
const LINIES = ["scpt", "bu2018", "ub2007", "ief2122"];
const FORALS = new Set(["NC", "PV"]);

const EUROS = () => (state.preus === "c22" ? `euros de ${PREUS.base}` : "euros corrents");
const MESURA_TXT = {
  pct_pib: "% del PIB regional", get eur_hab() { return EUROS() + " per habitant"; },
  get meur() { return "milions d'" + EUROS(); }, iaf: "índex d'autofinançament (100 = equilibri)",
};
const NEUTR_TXT = {
  obs: "saldo observat, sense neutralitzar",
  pob: "neutralitzat per població",
  pib: "neutralitzat per PIB",
  ingr: "neutralitzat per quota d'ingressos",
  desp: "neutralitzat per quota de despesa",
};

// ---------------------------------------------------------------- utilitats
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const h = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
};
const nf = (d) => new Intl.NumberFormat("ca-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
// mateix format que la secció principal: signe menys tipogràfic i un decimal en % del PIB
const menys = (t) => t.replace("-", "−");
function fmt(v, mesura = state.mesura) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  if (mesura === "pct_pib") return menys(nf(1).format(v)) + "%";
  if (mesura === "eur_hab") return menys(nf(0).format(v)) + " €";
  if (mesura === "meur") return menys(nf(0).format(v)) + " M€";
  if (mesura === "iaf") return nf(1).format(v);
  return menys(nf(2).format(v));
}
function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
  const t = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + 1e-9; v += step) t.push(Math.round(v / step) * step);
  return t;
}
const tickFmt = (v, m = state.mesura) => {
  if (m === "pct_pib") return menys(nf(Number.isInteger(v) ? 0 : 1).format(v)) + "%";
  if (Math.abs(v) >= 10000) return menys(nf(0).format(v / 1000)) + " mil";
  return menys(nf(0).format(v));
};

// euros constants: factor de l'any (1 en euros corrents o si la mesura no és en euros)
const enEuros = (m) => m === "meur" || m === "eur_hab";
const fPreus = (y, m) => (state.preus === "c22" && enEuros(m) ? PREUS.factor[y] : 1);
function valor(r, mesura = state.mesura, neutr = state.neutr) {
  const v = valorCorrent(r, mesura, neutr);
  return v === null ? null : v * fPreus(r.any, mesura);
}
// tal com el publiquen les fonts (euros corrents)
function valorCorrent(r, mesura = state.mesura, neutr = state.neutr) {
  if (!r) return null;
  if (mesura === "iaf") return r.iaf;
  const k = neutr === "obs" ? `saldo_${mesura}` : `n_${neutr}_${mesura}`;
  const v = r[k];
  return v === undefined ? null : v;
}
const fila = (s, y, t) => IDX.get(`${s}|${y}|${t}`);
// SCPT: saldo relatiu (neutralitzat per poblacio) revisat a l'informe de l'any seguent, si n'hi ha
function revisio(r, mesura = state.mesura, neutr = state.neutr) {
  if (!r || r.serie !== "scpt" || neutr !== "pob" || r.pub_rel_rev_meur == null) return null;
  if (mesura === "meur") return r.pub_rel_rev_meur * fPreus(r.any, mesura);
  if (mesura === "pct_pib") return r.pub_rel_rev_pct_pib;
  if (mesura === "eur_hab") return r.pub_rel_rev_meur * 1e6 / r.poblacio * fPreus(r.any, mesura);
  return null;
}
// Mitjana estatal (agregat de tots els territoris de la font): % del PIB i euros per habitant ponderats;
// IAF = 100 per definició. Amb neutralització, és zero per construcció.
function mitjana(s, yr, mesura = state.mesura, neutr = state.neutr) {
  if (mesura === "iaf") return 100;
  if (mesura === "meur") return null;
  const rows = territorisDe(s).map((t) => fila(s, yr, t)).filter(Boolean);
  const v = rows.map((r) => valorCorrent(r, "meur", neutr));
  if (!rows.length || v.some((x) => x === null)) return null;
  const num = v.reduce((a, b) => a + b, 0);
  const den = rows.reduce((a, r) => a + (mesura === "pct_pib" ? r.pib_meur : r.poblacio), 0);
  if (!den) return null;
  return mesura === "pct_pib" ? (num / den) * 100 : (num * 1e6) / den * fPreus(yr, mesura);
}
const nomMitjana = (s) => (s === "ief2122" || s === "rc" ? "Mitjana del règim comú" : "Mitjana estatal");
const anys = (s) => [...new Set(DB.files.filter((r) => r.serie === s).map((r) => r.any))].sort((a, b) => a - b);
const territorisDe = (s) => [...new Set(DB.files.filter((r) => r.serie === s && !["ES", "RDM"].includes(r.territori)).map((r) => r.territori))];
const nomT = (t) => (t === "ES" ? "Espanya" : DB.territoris[t] || t);
const etiquetaCurta = (k) => ({ scpt: "SCPT", bu2018: "Barberán i Uriel", ub2007: "Uriel i Barberán", ief2122: "Est. pròpia" }[k] || k);
const refValor = () => (state.mesura === "iaf" ? 100 : 0);

// ---------------------------------------------------------------- tooltip
const TT = document.getElementById("tooltip");
function tooltip(evt, titol, rows) {
  TT.replaceChildren();
  TT.appendChild(h("div", { class: "tt-title" }, titol));
  for (const r of rows) {
    const d = h("div", { class: "tt-row" });
    const i = h("i");
    i.style.background = r.color || "transparent";
    d.append(i, h("b", {}, r.valor), h("span", {}, r.nom));
    TT.appendChild(d);
  }
  TT.style.display = "block";
  const x = evt.clientX + 14, y = evt.clientY + 14;
  const w = TT.offsetWidth, hh = TT.offsetHeight;
  TT.style.left = Math.min(x, window.innerWidth - w - 8) + "px";
  TT.style.top = (y + hh > window.innerHeight ? evt.clientY - hh - 10 : y) + "px";
}
const amaga = () => (TT.style.display = "none");

// ---------------------------------------------------------------- eixos comuns
function frame(container, height, margin) {
  container.replaceChildren();
  const W = Math.max(280, container.clientWidth);
  const svg = el("svg", { viewBox: `0 0 ${W} ${height}`, height, role: "img" }, container);
  return { svg, W, H: height, m: margin, iw: W - margin.l - margin.r, ih: height - margin.t - margin.b };
}
// Pantalla estreta (mobil): menys marges, menys etiquetes; els valors queden a la llegenda i al tooltip
const estret = (box) => box.clientWidth < 560;
// Etiquetes de l'eix d'anys segons l'amplada disponible
function etiquetaAny(yr, W, nAnys) {
  if (nAnys <= 6 || W >= 820) return String(yr);
  if (W < 560) return yr % 5 === 0 ? String(yr) : null;
  return yr % 2 === 1 ? `'${String(yr).slice(2)}` : null;
}
function yAxis(f, ticks, y, m = state.mesura) {
  const g = el("g", { class: "tick" }, f.svg);
  for (const t of ticks) {
    el("line", { x1: f.m.l, x2: f.W - f.m.r, y1: y(t), y2: y(t), stroke: css("--grid"), "stroke-width": 1 }, g);
    const tx = el("text", { x: f.m.l - 8, y: y(t) + 4, "text-anchor": "end" }, g);
    tx.textContent = tickFmt(t, m);
  }
}

// ---------------------------------------------------------------- 1. evolucio
function drawEvolucio() {
  const box = document.getElementById("evol");
  const nar = estret(box);
  const f = frame(box, nar ? 320 : 380, nar ? { t: 16, r: 12, b: 34, l: 44 } : { t: 16, r: 150, b: 34, l: 64 });
  const series = LINIES.map((s) => ({
    s, pts: anys(s).map((y) => ({ x: y, y: valor(fila(s, y, "IB")) })).filter((p) => p.y !== null),
  }));
  // punts de l'IEF 2005: rang de variants CB i FM
  const ief = (pref) => Object.keys(DB.series).filter((k) => k.startsWith(`ief2005_${pref}`))
    .map((k) => valor(fila(k, 2005, "IB"))).filter((v) => v !== null);
  const cb = ief("CB"), fm = ief("FM");
  const all = series.flatMap((d) => d.pts.map((p) => p.y)).concat(cb, fm, [refValor()]);
  if (all.length <= 1) { box.textContent = "Sense dades per a aquesta combinació."; return; }
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const ticks = niceTicks(lo, hi, 6); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const x0 = 1990.5, x1 = 2022.5;
  const x = (v) => f.m.l + ((v - x0) / (x1 - x0)) * f.iw;
  const y = (v) => f.m.t + (1 - (v - lo) / (hi - lo)) * f.ih;
  yAxis(f, ticks, y);
  // eix x
  const gx = el("g", { class: "tick" }, f.svg);
  for (let yr = 1991; yr <= 2022; yr++) {
    const lab = etiquetaAny(yr, f.W, 32);
    if (lab === null) continue;
    const t = el("text", { x: x(yr), y: f.H - 10, "text-anchor": "middle" }, gx);
    t.textContent = lab;
  }
  // linia de referencia (0 o 100)
  el("line", { x1: f.m.l, x2: f.W - f.m.r, y1: y(refValor()), y2: y(refValor()), stroke: css("--axis"), "stroke-width": 1 }, f.svg);
  // marques IEF 2005 (neutres, amb forma i etiqueta), abans de les línies perquè el punt de l'SCPT 2005 quedi a sobre
  const iefMark = (vals, shape, label, dx, below) => {
    if (!vals.length) return;
    const a = Math.min(...vals), b = Math.max(...vals), cx = x(2005) + dx;
    el("line", { x1: cx, x2: cx, y1: y(a), y2: y(b), stroke: css("--neutral-mark-strong"), "stroke-width": 2 }, f.svg);
    for (const v of vals) {
      if (shape === "diamond") el("rect", { x: cx - 4, y: y(v) - 4, width: 8, height: 8, transform: `rotate(45 ${cx} ${y(v)})`, fill: css("--neutral-mark-strong"), stroke: css("--surface-1"), "stroke-width": 1.5 }, f.svg);
      else el("circle", { cx, cy: y(v), r: 4, fill: css("--surface-1"), stroke: css("--neutral-mark-strong"), "stroke-width": 2 }, f.svg);
    }
    // els punts van just damunt del 2005; l'etiqueta, a sota o a l'esquerra (al mobil, nomes la llegenda)
    if (nar) return;
    const t = below
      ? el("text", { x: cx, y: y(a) + 18, "text-anchor": "middle" }, f.svg)
      : el("text", { x: cx - 9, y: y((a + b) / 2) + 4, "text-anchor": "end" }, f.svg);
    t.textContent = label;
  };
  iefMark(cb, "circle", "IEF 2005 CB", 0, true);
  iefMark(fm, "diamond", "IEF 2005 FM", 0);
  // linies
  const ends = [];
  for (const d of series) {
    if (!d.pts.length) continue;
    const col = css(SERIE_COLOR[d.s]);
    // trencar la linia on hi ha salts d'any (SCPT 2005 -> 2011)
    let seg = [], segs = [];
    d.pts.forEach((p, i) => { if (i && p.x - d.pts[i - 1].x > 1) { segs.push(seg); seg = []; } seg.push(p); });
    segs.push(seg);
    for (const sg of segs) {
      if (sg.length > 1) el("path", { d: "M" + sg.map((p) => `${x(p.x)},${y(p.y)}`).join("L"), fill: "none", stroke: col, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, f.svg);
    }
    for (const p of d.pts) {
      const isolated = !d.pts.some((q) => Math.abs(q.x - p.x) === 1);
      if (isolated || p === d.pts[d.pts.length - 1]) el("circle", { cx: x(p.x), cy: y(p.y), r: 4, fill: col, stroke: css("--surface-1"), "stroke-width": 2 }, f.svg);
      // un punt aillat que no es el final (SCPT 2005) duu la seva etiqueta a la dreta
      if (!nar && isolated && p !== d.pts[d.pts.length - 1]) {
        const t = el("text", { x: x(p.x) + 8, y: y(p.y) + 4 }, f.svg);
        t.textContent = `${etiquetaCurta(d.s)} ${p.x} ${fmt(p.y)}`;
      }
    }
    const last = d.pts[d.pts.length - 1];
    ends.push({ y: y(last.y), x: x(last.x), txt: `${etiquetaCurta(d.s)} ${fmt(last.y)}`, col });
  }
  // etiquetes finals sense solapar: si xoquen, es deixa la llegenda
  ends.sort((a, b) => a.y - b.y);
  for (let i = 0; i < (nar ? 0 : ends.length); i++) {
    const e = ends[i];
    // nomes xoquen si tambe son a prop en horitzontal
    if (ends.slice(0, i).some((p) => p.shown && Math.abs(p.y - e.y) < 15 && Math.abs(p.x - e.x) < 100)) continue;
    e.shown = true;
    const t = el("text", { x: Math.min(e.x + 8, f.W - f.m.r + 8), y: e.y + 4, class: "label-strong" }, f.svg);
    t.textContent = e.txt;
  }
  // crosshair i tooltip
  const cross = el("line", { y1: f.m.t, y2: f.H - f.m.b, stroke: css("--axis"), "stroke-width": 1, visibility: "hidden" }, f.svg);
  const hit = el("rect", { x: f.m.l, y: f.m.t, width: f.iw, height: f.ih, fill: "transparent", tabindex: 0 }, f.svg);
  const show = (yr, evt) => {
    cross.setAttribute("x1", x(yr)); cross.setAttribute("x2", x(yr)); cross.setAttribute("visibility", "visible");
    const rows = [];
    for (const d of series) {
      const p = d.pts.find((q) => q.x === yr);
      if (p) rows.push({ color: css(SERIE_COLOR[d.s]), valor: fmt(p.y), nom: SERIE_CURT[d.s] });
      const rv = p ? revisio(fila(d.s, yr, "IB")) : null;
      if (rv !== null && Math.abs(rv - p.y) > 1e-9) rows.push({ color: css(SERIE_COLOR[d.s]), valor: fmt(rv), nom: `SCPT, revisat a l'informe de ${yr + 1}` });
    }
    if (yr === 2005) {
      for (const k of Object.keys(DB.series).filter((k) => k.startsWith("ief2005_"))) {
        const v = valor(fila(k, 2005, "IB"));
        if (v !== null) rows.push({ color: css("--neutral-mark-strong"), valor: fmt(v), nom: "IEF 2005 " + k.split("_")[1] + " (" + VAR_CURT[k.split("_")[1]] + ")" });
      }
    }
    if (rows.length) tooltip(evt, `Illes Balears, ${yr}`, rows); else amaga();
  };
  hit.addEventListener("pointermove", (e) => {
    const r = f.svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * f.W;
    const yr = Math.round(x0 + ((px - f.m.l) / f.iw) * (x1 - x0));
    show(Math.max(1991, Math.min(2022, yr)), e);
  });
  hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); amaga(); });

  // llegenda
  const lg = document.getElementById("evol-legend");
  lg.replaceChildren();
  for (const d of series) {
    if (!d.pts.length) continue;
    const k = h("span", { class: "key" }); const i = h("i", { class: "line" }); i.style.background = css(SERIE_COLOR[d.s]);
    k.append(i, document.createTextNode(SERIE_CURT[d.s])); lg.appendChild(k);
  }
  for (const [cls, txt] of [["dot", "IEF 2005, càrrega-benefici (4 variants)"], ["diamond", "IEF 2005, flux monetari (2 variants)"]]) {
    const k = h("span", { class: "key" }); const i = h("i", { class: cls });
    if (cls === "dot") { i.style.border = `2px solid ${css("--neutral-mark-strong")}`; i.style.width = "8px"; i.style.height = "8px"; }
    else i.style.background = css("--neutral-mark-strong");
    k.append(i, document.createTextNode(txt)); lg.appendChild(k);
  }
  document.getElementById("evol-sub").textContent =
    `${MESURA_TXT[state.mesura]}${state.mesura === "iaf" ? "" : " · " + NEUTR_TXT[state.neutr]}. Cada línia és una font diferent; no s'han d'empalmar.`;
  const cap = [];
  if (state.neutr !== "obs" && state.mesura !== "iaf") cap.push("El valor de 2005 de l'SCPT només existeix com a saldo relatiu (neutralitzat per població).");
  if (state.neutr === "obs" && state.mesura !== "iaf") cap.push("Sense neutralitzar, el saldo depèn del dèficit o superàvit de l'Administració central de cada any; per això el 2009-2011 i el 2021 surt positiu.");
  cap.push("Del 2015 al 2020 no hi ha cap estimació. La sèrie de l'estimació pròpia (2021-2022) és càlcul propi d'aquest observatori, només de règim comú: vegeu-ne la nota.");
  cap.push("Els punts de 2005 són les sis versions de les balances de l'Institut d'Estudis Fiscals: en passar-hi per damunt o tocar-los es veu què canvia en cada una.");
  cap.push("Línia horitzontal: " + (state.mesura === "iaf" ? "IAF = 100 (ni contribuent ni receptor net)." : "saldo zero."));
  document.getElementById("evol-caption").textContent = cap.join(" ");
}

// ---------------------------------------------------------------- 2. comparacio
function drawComparacio() {
  const s = document.getElementById("c-serie").value;
  const t1 = document.getElementById("c-t1").value, t2 = document.getElementById("c-t2").value;
  const box = document.getElementById("comp");
  const nar = estret(box);
  const f = frame(box, 320, nar ? { t: 16, r: 12, b: 34, l: 44 } : { t: 16, r: 130, b: 34, l: 64 });
  const ys = anys(s).filter((y) => s !== "scpt" || y >= 2011);
  const ts = [["IB", "--series-1"], [t1, "--series-2"], [t2, "--series-3"]].filter(([t], i, a) => t && a.findIndex((q) => q[0] === t) === i);
  const lines = ts.map(([t, c]) => ({ t, c: css(c), pts: ys.map((yr) => ({ x: yr, y: valor(fila(s, yr, t)) })).filter((p) => p.y !== null) }));
  // mitjana estatal: agregat de tots els territoris de la font (no és la mitjana simple de les comunitats)
  const mit = ys.map((yr) => ({ x: yr, y: mitjana(s, yr) })).filter((p) => p.y !== null);
  const mitRef = mit.length && mit.every((p) => Math.abs(p.y - refValor()) < 0.05 * (state.mesura === "eur_hab" ? 100 : 1));
  const all = lines.flatMap((l) => l.pts.map((p) => p.y)).concat([refValor()], mitRef ? [] : mit.map((p) => p.y));
  if (all.length <= 1) { box.textContent = "Sense dades per a aquesta combinació."; return; }
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const ticks = niceTicks(lo, hi, 5); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  // anys sense dades (2015-2020): un buit curt, no proporcional, i la línia s'hi talla
  const pos = new Map(); let k = 0;
  ys.forEach((yr, i) => { if (i && yr - ys[i - 1] > 1) k += 1.5; pos.set(yr, k); k += 1; });
  const x0 = -0.5, x1 = k - 0.5;
  const x = (v) => f.m.l + ((pos.get(v) - x0) / (x1 - x0)) * f.iw;
  const traç = (pts) => pts.map((p, i) => (i && p.x - pts[i - 1].x > 1 ? "M" : i ? "L" : "M") + `${x(p.x)},${y(p.y)}`).join("");
  const y = (v) => f.m.t + (1 - (v - lo) / (hi - lo)) * f.ih;
  yAxis(f, ticks, y);
  const gx = el("g", { class: "tick" }, f.svg);
  for (const yr of ys) {
    const lab = etiquetaAny(yr, f.W, ys.length);
    if (lab === null) continue;
    const t = el("text", { x: x(yr), y: f.H - 10, "text-anchor": "middle" }, gx);
    t.textContent = lab;
  }
  el("line", { x1: f.m.l, x2: f.W - f.m.r, y1: y(refValor()), y2: y(refValor()), stroke: css("--axis"), "stroke-width": 1 }, f.svg);
  const ends = [];
  const colMit = css("--neutral-mark-strong");
  if (mit.length && !mitRef) {
    if (mit.length > 1) el("path", { d: traç(mit), fill: "none", stroke: colMit, "stroke-width": 2, "stroke-dasharray": "5 4" }, f.svg);
    for (const p of mit) el("circle", { cx: x(p.x), cy: y(p.y), r: 3, fill: colMit, stroke: css("--surface-1"), "stroke-width": 2 }, f.svg);
    const lm = mit[mit.length - 1];
    ends.push({ x: x(lm.x), y: y(lm.y), txt: nomMitjana(s) });
  } else if (state.mesura !== "meur") {
    const t = el("text", { x: f.m.l + 6, y: y(refValor()) - 6, class: "tick" }, f.svg);
    t.textContent = `${nomMitjana(s)} = ${state.mesura === "iaf" ? "100" : "0"}`;
  }
  for (const l of lines) {
    if (!l.pts.length) continue;
    if (l.pts.length > 1) el("path", { d: traç(l.pts), fill: "none", stroke: l.c, "stroke-width": 2, "stroke-linejoin": "round" }, f.svg);
    const last = l.pts[l.pts.length - 1];
    for (const p of (l.pts.length < 6 ? l.pts : [last])) el("circle", { cx: x(p.x), cy: y(p.y), r: 4, fill: l.c, stroke: css("--surface-1"), "stroke-width": 2 }, f.svg);
    ends.push({ x: x(last.x), y: y(last.y), txt: nomT(l.t) });
  }
  ends.sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => {
    if (nar || (i && Math.abs(ends[i - 1].y - e.y) < 15)) return;
    const t = el("text", { x: e.x + 8, y: e.y + 4, class: "label-strong" }, f.svg); t.textContent = e.txt;
  });
  const cross = el("line", { y1: f.m.t, y2: f.H - f.m.b, stroke: css("--axis"), "stroke-width": 1, visibility: "hidden" }, f.svg);
  const hit = el("rect", { x: f.m.l, y: f.m.t, width: f.iw, height: f.ih, fill: "transparent" }, f.svg);
  hit.addEventListener("pointermove", (e) => {
    const r = f.svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * f.W;
    const yr = ys.reduce((b, v) => (Math.abs(x(v) - px) < Math.abs(x(b) - px) ? v : b), ys[0]);
    cross.setAttribute("x1", x(yr)); cross.setAttribute("x2", x(yr)); cross.setAttribute("visibility", "visible");
    const rows = lines.map((l) => ({ color: l.c, valor: fmt(valor(fila(s, yr, l.t))), nom: nomT(l.t) }));
    const mv = mitjana(s, yr);
    if (mv !== null) rows.push({ color: colMit, valor: fmt(mv), nom: nomMitjana(s) });
    tooltip(e, `${SERIE_CURT[s] || DB.series[s].nom}, ${yr}`, rows);
  });
  hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); amaga(); });
  const lg = document.getElementById("comp-legend"); lg.replaceChildren();
  for (const l of lines) { const k = h("span", { class: "key" }); const i = h("i", { class: "line" }); i.style.background = l.c; k.append(i, document.createTextNode(nomT(l.t))); lg.appendChild(k); }
  if (mit.length && !mitRef) { const k = h("span", { class: "key" }); const i = h("i", { class: "line dashed" }); i.style.borderColor = colMit; k.append(i, document.createTextNode(nomMitjana(s))); lg.appendChild(k); }
  document.getElementById("comp-sub").textContent = `${DB.series[s].nom} · ${MESURA_TXT[state.mesura]}${state.mesura === "iaf" ? "" : " · " + NEUTR_TXT[state.neutr]}`;
}

// ---------------------------------------------------------------- 3. ranquing
// cfg: font, any, mesura, neutralització i ids dels elements (gràfic, títol, subtítol, mitjana, taula)
function rankChart({ s, yr, m, n, ids }) {
  const box = document.getElementById(ids.box);
  const fmt_ = (v) => fmt(v, m);
  const data = territorisDe(s).map((t) => ({ t, v: valor(fila(s, yr, t), m, n) })).filter((d) => d.v !== null && d.v !== undefined);
  if (!data.length) { box.textContent = "Aquesta font no ofereix aquesta mesura per a l'any triat."; document.getElementById(ids.table).replaceChildren(); return; }
  data.sort((a, b) => a.v - b.v);
  const rowH = 26;
  const nar = estret(box);
  const f = frame(box, data.length * rowH + 40, nar ? { t: 8, r: 52, b: 28, l: 112 } : { t: 8, r: 70, b: 28, l: 150 });
  const ref = (m === "iaf" ? 100 : 0);
  let lo = Math.min(ref, ...data.map((d) => d.v)), hi = Math.max(ref, ...data.map((d) => d.v));
  const ticks = niceTicks(lo, hi, nar ? 3 : 6); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const x = (v) => f.m.l + ((v - lo) / (hi - lo)) * f.iw;
  const g = el("g", { class: "tick" }, f.svg);
  for (const t of ticks) {
    el("line", { x1: x(t), x2: x(t), y1: f.m.t, y2: f.H - f.m.b, stroke: css("--grid"), "stroke-width": 1 }, g);
    const tx = el("text", { x: x(t), y: f.H - 8, "text-anchor": "middle" }, g); tx.textContent = tickFmt(t, m);
  }
  el("line", { x1: x(ref), x2: x(ref), y1: f.m.t, y2: f.H - f.m.b, stroke: css("--axis"), "stroke-width": 1 }, f.svg);
  const bh = 16;
  const mv = mitjana(s, yr, m, n);
  data.forEach((d, i) => {
    const cy = f.m.t + i * rowH + rowH / 2;
    const isIB = d.t === "IB";
    const col = isIB ? css("--series-1") : css("--neutral-mark");
    const xa = x(Math.min(ref, d.v)), xb = x(Math.max(ref, d.v));
    const w = Math.max(1, xb - xa);
    // barra amb extrem de dades arrodonit (4px) i base quadrada
    const r = Math.min(4, w / 2);
    const neg = d.v < ref;
    const p = neg
      ? `M${xb},${cy - bh / 2} H${xa + r} Q${xa},${cy - bh / 2} ${xa},${cy - bh / 2 + r} V${cy + bh / 2 - r} Q${xa},${cy + bh / 2} ${xa + r},${cy + bh / 2} H${xb} Z`
      : `M${xa},${cy - bh / 2} H${xb - r} Q${xb},${cy - bh / 2} ${xb},${cy - bh / 2 + r} V${cy + bh / 2 - r} Q${xb},${cy + bh / 2} ${xb - r},${cy + bh / 2} H${xa} Z`;
    el("path", { d: p, fill: col }, f.svg);
    const lab = el("text", { x: f.m.l - 8, y: cy + 4, "text-anchor": "end", class: isIB ? "label-strong" : "" }, f.svg);
    lab.textContent = nomT(d.t) + (FORALS.has(d.t) ? " *" : "");
    if (isIB || i === 0 || i === data.length - 1) {
      const vt = el("text", { x: neg ? xa - 6 : xb + 6, y: cy + 4, "text-anchor": neg ? "end" : "start", class: isIB ? "label-strong" : "" }, f.svg);
      vt.textContent = fmt_(d.v);
      if (neg && xa - 6 - 60 < f.m.l) { vt.setAttribute("x", xb + 6); vt.setAttribute("text-anchor", "start"); }
    }
    const hit = el("rect", { x: f.m.l - f.m.l, y: cy - rowH / 2, width: f.W, height: rowH, fill: "transparent" }, f.svg);
    hit.addEventListener("pointermove", (e) => {
      const rr = fila(s, yr, d.t);
      tooltip(e, `${nomT(d.t)}, ${yr} · posició ${i + 1} de ${data.length}`, [
        { color: col, valor: fmt_(d.v), nom: m === "iaf" ? "IAF" : NEUTR_TXT[n] },
        ...(m !== "iaf" && n !== "obs" && valor(rr, m, "obs") !== null
          ? [{ color: "transparent", valor: fmt_(valor(rr, m, "obs")), nom: "sense neutralitzar" }] : []),
        ...(revisio(rr, m, n) !== null && Math.abs(revisio(rr, m, n) - d.v) > 1e-9
          ? [{ color: "transparent", valor: fmt_(revisio(rr, m, n)), nom: `revisat a l'informe de ${yr + 1}` }] : []),
      ]);
    });
    hit.addEventListener("pointerleave", amaga);
  });
  // mitjana estatal per sobre de les barres (si no coincideix amb la línia de referència)
  if (mv !== null && Math.abs(mv - ref) > 0.05 * (m === "eur_hab" ? 100 : 1)) {
    const xm = x(Math.max(lo, Math.min(hi, mv)));
    el("line", { x1: xm, x2: xm, y1: f.m.t, y2: f.H - f.m.b, stroke: css("--neutral-mark-strong"), "stroke-width": 2, "stroke-dasharray": "5 4" }, f.svg);
  }
  const mitTxt = mv === null ? "" : `${nomMitjana(s)}: ${fmt_(mv)}`;
  document.getElementById(ids.mit).textContent = mitTxt && (Math.abs(mv - ref) > 0.05 * (m === "eur_hab" ? 100 : 1)
    ? `Línia discontínua: ${mitTxt.toLowerCase()} (agregat: suma de saldos ÷ suma de ${m === "pct_pib" ? "PIB" : "població"}).`
    : `La línia vertical és la ${nomMitjana(s).toLowerCase()} (${m === "iaf" ? "100" : "0"} per construcció).`);
  const pos = data.findIndex((d) => d.t === "IB") + 1;
  document.getElementById(ids.title).textContent = `${yr}: les Balears, en la posició ${pos} de ${data.length} (de més deficitària a més excedentària)`;
  document.getElementById(ids.sub).textContent = `${DB.series[s].nom} · ${MESURA_TXT[m]}${m === "iaf" ? " (ordenat de menor a major)" : " · " + NEUTR_TXT[n]}`;
  if (m === "iaf") document.getElementById(ids.title).textContent = `${yr}: índex d'autofinançament (>100 = contribuent net)`;
  taula(s, yr, n, ids.table);
}

function drawRanquing() {
  rankChart({ s: document.getElementById("r-serie").value, yr: +document.getElementById("r-any").value, m: state.mesura, n: state.neutr,
    ids: { box: "rank", title: "rank-title", sub: "rank-sub", mit: "rank-mit", table: "rank-table" } });
}

function taula(s, yr, n = n, tableId = "rank-table") {
  const cont = document.getElementById(tableId);
  cont.replaceChildren();
  const t = h("table");
  const cols = [["Territori", null], ["Ingressos (M€)", (r) => r.ingressos_meur, "meur"], ["Despeses (M€)", (r) => r.despeses_meur, "meur"],
    ["Saldo observat (M€)", (r) => r.saldo_meur, "meur"], ["Saldo observat (% PIB)", (r) => r.saldo_pct_pib, "pct_pib"],
    ["Neutralitzat (M€)", (r) => valorCorrent(r, "meur", n === "obs" ? "pob" : n), "meur"],
    ["Neutralitzat (% PIB)", (r) => valorCorrent(r, "pct_pib", n === "obs" ? "pob" : n), "pct_pib"],
    ["Neutralitzat (€/hab)", (r) => valorCorrent(r, "eur_hab", n === "obs" ? "pob" : n), "eur_hab"],
    ["IAF", (r) => r.iaf, "iaf"]];
  if (s === "scpt" && DB.files.some((r) => r.serie === s && r.any === yr && r.pub_rel_rev_meur != null))
    cols.splice(8, 0, ["Saldo relatiu revisat l'any següent (% PIB)", (r) => r.pub_rel_rev_pct_pib, "pct_pib"]);
  const thead = h("thead"); const tr = h("tr");
  cols.forEach(([n]) => tr.appendChild(h("th", { scope: "col" }, n)));
  thead.appendChild(tr); t.appendChild(thead);
  const tb = h("tbody");
  const ts = territorisDe(s).concat(["ES"]);
  for (const tt of ts) {
    const r = fila(s, yr, tt); if (!r) continue;
    const row = h("tr", tt === "IB" ? { class: "hl" } : {});
    row.appendChild(h("td", {}, nomT(tt) + (FORALS.has(tt) ? " *" : "")));
    cols.slice(1).forEach(([, fn, m]) => row.appendChild(h("td", {}, fmt(fn(r), m))));
    tb.appendChild(row);
  }
  t.appendChild(tb); cont.appendChild(t);
  cont.appendChild(h("p", { class: "caption" }, `Neutralització de la taula: ${NEUTR_TXT[n === "obs" ? "pob" : n]}. Imports en euros corrents, tal com els publiquen les fonts (Barberán i Uriel, passats d'euros de 2011 a corrents). «–» indica que la font no permet calcular-ho.`));
}

// ---------------------------------------------------------------- explicació de les versions de l'IEF
const VAR_CURT = {
  "CB-1A": "societats 70/30, interessos per població", "CB-1B": "societats 70/30, interessos per estalvi",
  "CB-2A": "societats 50/50, interessos per població", "CB-2B": "societats 50/50, interessos per estalvi",
  "FM-1": "societats 1/3 sous, VAB, inversió", "FM-2": "societats 50/25/25 sous, VAB, inversió",
};
const VAR_TXT = {
  "CB-1A": "l'impost de societats el paguen un 70 % els accionistes i un 30 % els consumidors; els interessos del deute públic es reparteixen per població",
  "CB-1B": "l'impost de societats el paguen un 70 % els accionistes i un 30 % els consumidors; els interessos del deute públic es reparteixen segons l'estalvi de cada comunitat",
  "CB-2A": "l'impost de societats el paguen meitat els accionistes i meitat els consumidors; els interessos del deute públic es reparteixen per població",
  "CB-2B": "l'impost de societats el paguen meitat els accionistes i meitat els consumidors; els interessos del deute públic es reparteixen segons l'estalvi de cada comunitat",
  "FM-1": "l'impost de societats s'imputa on les empreses fan l'activitat, un terç segons els sous, un terç segons el valor afegit i un terç segons la inversió",
  "FM-2": "l'impost de societats s'imputa on les empreses fan l'activitat, un 50 % segons els sous, un 25 % segons el valor afegit i un 25 % segons la inversió",
};
function obrirVariants(e) {
  const d = document.getElementById("variants");
  if (!d) return;
  e.preventDefault(); d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" });
}
const FONT_TXT = {
  ub2007: ["Uriel i Barberán (2007)", "balances fiscals de dos economistes de les universitats de València i Saragossa, publicades per la Fundación BBVA. Enfocament càrrega-benefici, amb una metodologia pròpia propera a la de la comissió d'experts de 2006. Només inclouen l'Administració central: l'Estat, els seus organismes i la Seguretat Social."],
  bu2018: ["Barberán i Uriel (2018)", "la mateixa metodologia que Uriel i Barberán (2007), revisada i allargada fins al 2011. En els anys comuns, els valors són molt semblants però no idèntics als de 2007."],
  scpt: ["SCPT", "les balances oficials del Ministeri d'Hisenda, amb totes les comunitats, Navarra i el País Basc inclosos. Consum dels residents per a l'IVA, perímetre ampli (el finançament autonòmic compta com a despesa). Hisenda les va publicar per al 2011-2014; del 2005 només en va donar el saldo neutralitzat per població, com a referència."],
  ief2122: ["Estimació pròpia 2021-2022", "càlcul d'aquesta web amb la metodologia de l'SCPT i les dades de base que va publicar l'Institut d'Estudis Fiscals, sense saldos. Només les 15 comunitats de règim comú i Ceuta i Melilla. No és una xifra oficial."],
  rc: ["Sèrie de l'article", "les xifres oficials de l'SCPT del 2011-2014, recalculades només per a les comunitats de règim comú perquè siguin comparables amb l'estimació pròpia del 2021-2022. Mateixa metodologia als dos trams."],
};
function varNota(id, series) {
  const el = document.getElementById(id);
  if (!el) return;
  const parts = [];
  let ief = false;
  for (const s of series) {
    if (s.startsWith("ief2005_")) {
      const v = s.split("_")[1]; ief = true;
      parts.push(h("b", {}, `Versió ${v} de l'IEF (2005): `), VAR_TXT[v] + ". ");
    } else if (FONT_TXT[s]) {
      parts.push(h("b", {}, FONT_TXT[s][0] + ": "), FONT_TXT[s][1] + " ");
    }
  }
  if (!parts.length) { el.hidden = true; el.replaceChildren(); return; }
  el.hidden = false;
  if (ief) {
    const a = h("a", { href: "#variants" }, "Per què hi ha diverses versions");
    a.addEventListener("click", obrirVariants);
    parts.push(a);
  }
  el.replaceChildren(...parts);
}

// ---------------------------------------------------------------- 4. dumbbell 2005
function drawDumbbell() {
  const cb = "ief2005_" + document.getElementById("d-cb").value, fm = "ief2005_" + document.getElementById("d-fm").value;
  varNota("d-var-nota", [cb, fm]);
  const box = document.getElementById("dumb");
  const data = territorisDe(cb).map((t) => ({ t, a: valor(fila(cb, 2005, t)), b: valor(fila(fm, 2005, t)) })).filter((d) => d.a !== null && d.b !== null);
  data.sort((p, q) => p.b - q.b);
  const rowH = 24;
  const nar = estret(box);
  const f = frame(box, data.length * rowH + 40, nar ? { t: 8, r: 16, b: 28, l: 112 } : { t: 8, r: 70, b: 28, l: 150 });
  const ref = refValor();
  let lo = Math.min(ref, ...data.flatMap((d) => [d.a, d.b])), hi = Math.max(ref, ...data.flatMap((d) => [d.a, d.b]));
  const ticks = niceTicks(lo, hi, nar ? 3 : 6); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const x = (v) => f.m.l + ((v - lo) / (hi - lo)) * f.iw;
  const g = el("g", { class: "tick" }, f.svg);
  for (const t of ticks) {
    el("line", { x1: x(t), x2: x(t), y1: f.m.t, y2: f.H - f.m.b, stroke: css("--grid"), "stroke-width": 1 }, g);
    const tx = el("text", { x: x(t), y: f.H - 8, "text-anchor": "middle" }, g); tx.textContent = tickFmt(t);
  }
  el("line", { x1: x(ref), x2: x(ref), y1: f.m.t, y2: f.H - f.m.b, stroke: css("--axis"), "stroke-width": 1 }, f.svg);
  const cA = css("--series-1"), cB = css("--series-2");
  data.forEach((d, i) => {
    const cy = f.m.t + i * rowH + rowH / 2;
    const isIB = d.t === "IB";
    if (isIB) el("rect", { x: 0, y: cy - rowH / 2, width: f.W, height: rowH, fill: css("--accent-wash") }, f.svg);
    el("line", { x1: x(d.a), x2: x(d.b), y1: cy, y2: cy, stroke: css("--axis"), "stroke-width": 2 }, f.svg);
    el("circle", { cx: x(d.a), cy, r: 5, fill: cA, stroke: css("--surface-1"), "stroke-width": 2 }, f.svg);
    el("rect", { x: x(d.b) - 4.5, y: cy - 4.5, width: 9, height: 9, transform: `rotate(45 ${x(d.b)} ${cy})`, fill: cB, stroke: css("--surface-1"), "stroke-width": 2 }, f.svg);
    const lab = el("text", { x: f.m.l - 8, y: cy + 4, "text-anchor": "end", class: isIB ? "label-strong" : "" }, f.svg);
    lab.textContent = nomT(d.t) + (FORALS.has(d.t) ? " *" : "");
    if (isIB) {
      const lft = Math.min(d.a, d.b);
      const t1 = el("text", { x: x(lft) - 10, y: cy + 4, "text-anchor": "end", class: "label-strong" }, f.svg);
      t1.textContent = `FM ${fmt(d.b)} · CB ${fmt(d.a)}`;
      if (x(lft) - 10 - 170 < f.m.l) { t1.setAttribute("x", x(Math.max(d.a, d.b)) + 10); t1.setAttribute("text-anchor", "start"); }
      if (x(lft) - 10 - 170 < f.m.l && x(Math.max(d.a, d.b)) + 10 + 170 > f.W) t1.remove();  // no hi cap: queda a la llegenda
    }
    const hit = el("rect", { x: 0, y: cy - rowH / 2, width: f.W, height: rowH, fill: "transparent" }, f.svg);
    hit.addEventListener("pointermove", (e) => tooltip(e, `${nomT(d.t)}, 2005`, [
      { color: cA, valor: fmt(d.a), nom: "Càrrega-benefici " + cb.split("_")[1] },
      { color: cB, valor: fmt(d.b), nom: "Flux monetari " + fm.split("_")[1] },
    ]));
    hit.addEventListener("pointerleave", amaga);
  });
  const lg = document.getElementById("dumb-legend"); lg.replaceChildren();
  const ib = data.find((d) => d.t === "IB");
  const ibTxt = (v) => (ib ? ` (Balears: ${fmt(v)})` : "");
  for (const [cls, c, txt] of [["dot", cA, "Càrrega-benefici " + cb.split("_")[1] + ibTxt(ib && ib.a)], ["diamond", cB, "Flux monetari " + fm.split("_")[1] + ibTxt(ib && ib.b)]]) {
    const k = h("span", { class: "key" }); const i = h("i", { class: cls }); i.style.background = c; k.append(i, document.createTextNode(txt)); lg.appendChild(k);
  }
  document.getElementById("dumb-sub").textContent = `IEF (2008), any 2005 · ${MESURA_TXT[state.mesura]}${state.mesura === "iaf" ? "" : " · " + NEUTR_TXT[state.neutr]} · ordenat pel flux monetari`;
}

// ---------------------------------------------------------------- xifres destacades i fonts
function fonts() {
  const box = document.getElementById("sources"); box.replaceChildren();
  const grups = [["scpt", ["scpt"]], ["rc", ["rc"]], ["ief2122", ["ief2122"]], ["ub2007", ["ub2007"]], ["bu2018", ["bu2018"]], ["ief", Object.keys(DB.series).filter((k) => k.startsWith("ief2005_"))]];
  for (const [, keys] of grups) {
    const m = DB.series[keys[0]];
    if (!m) continue;
    const d = h("div", { class: "font-item" });
    d.appendChild(h("h4", {}, keys.length > 1 ? "Instituto de Estudios Fiscales (2008): balances fiscals de 2005" : m.nom));
    const tipus = [m.enfocament === "flux_monetari" || keys.length > 1 ? "Càrrega-benefici i flux monetari" : "Càrrega-benefici"];
    if (keys[0] === "ief2122" || keys[0] === "rc") tipus.push("càlcul propi");
    d.appendChild(h("p", { class: "tipus" }, tipus.join(" · ")));
    const dl = h("dl");
    const add = (k, v) => { if (!v) return; dl.append(h("dt", {}, k), h("dd", {}, v)); };
    add("Qui l'elabora", m.autoria);
    add("Tipus d'autor", m.tipus_autor);
    add("Estatus de la dada", m.estatus);
    add("Metodologia", m.metodologia);
    add("Dades de base", m.dades_base);
    add("Àmbit institucional", m.ambit);
    add("Anys", keys.length > 1 ? "2005" : `${m.anys[0]}–${m.anys[1]}`);
    if (keys.length > 1) add("Variants", keys.map((k) => `${k.split("_")[1]}: ${DB.series[k].variant}`).join(" · "));
    add("Preus", m.preus);
    add("Document", m.font);
    const calc = Object.entries(m.calculat || {}).map(([k, v]) => `${k}: ${v}`).join(" · ");
    add("Càlcul propi de l'observatori", calc);
    add("Nota", m.nota);
    if (m.url) {
      const dd = h("dd"); dd.appendChild(h("a", { href: m.url, rel: "noopener" }, "Font original"));
      dl.append(h("dt", {}, "Enllaç"), dd);
    }
    d.appendChild(dl);
    box.appendChild(d);
  }
}

// ---------------------------------------------------------------- panell de supòsits i nota metodològica
// Text que acompanya cada gràfic segons la mesura, la neutralització i la font triades.
// Cada entrada: [text curt, sempre visible; explicació completa, desplegable].
const ENFOC_INFO = {
  carrega_benefici: ["Càrrega-benefici: compta on viu qui paga i qui rep. Mesura la redistribució entre residents.",
    "Càrrega-benefici. Els impostos s'imputen on viu qui en suporta la càrrega, i la despesa, on viuen els beneficiaris; la defensa o els interessos del deute es reparteixen per població. Els impostos que paguen els turistes no compten com a ingressos de les Balears."],
  flux_monetari: ["Flux monetari: compta on es genera l'ingrés i on es fa la despesa. Mesura l'impacte sobre l'economia del territori.",
    "Flux monetari. Els impostos s'imputen on és la base gravada (on es consumeix o es genera la renda), i la despesa, on es fa físicament (sous, inversions). L'IVA del consum turístic compta a les Balears."],
};
// [títol, curt, qui ho fa així, explicació]
const NEUTR_INFO = {
  obs: ["Sense neutralitzar", "Saldo tal com surt, sense ajust: inclou el dèficit o superàvit de l'Estat de cada any.",
    "Així publiquen els saldos l'IEF (2008) i Uriel i Barberán.",
    "Saldo observat: despesa imputada menys ingressos imputats. Quan l'Administració central s'endeuta molt (2009-2011), totes les comunitats semblen rebre més del que aporten. L'IEF declara que no hi introdueix «ajuste alguno»."],
  pob: ["Neutralitzat per població", "El dèficit o superàvit de l'Estat de cada any es reparteix entre comunitats per població.",
    "Criteri oficial del Ministeri d'Hisenda (SCPT, «saldo relatiu»).",
    "Com si cada resident hagués d'assumir la mateixa part del dèficit o superàvit central. Així la suma dels saldos de totes les comunitats és zero i els anys es poden comparar. És el criteri de l'SCPT, amb la metodologia de de la Fuente, Barberán i Uriel (2014)."],
  pib: ["Neutralitzat per PIB", "El dèficit o superàvit de l'Estat es reparteix segons el pes de cada comunitat en el PIB.",
    "Una de les quatre opcions que calculen Barberán i Uriel (2018).",
    "Com si el dèficit o superàvit central es cobrís amb un impost proporcional a la producció. Barberán i Uriel (2018) en publiquen la mitjana 1991-2011 (taula 5)."],
  ingr: ["Neutralitzat per ingressos", "El dèficit o superàvit de l'Estat es reparteix segons la quota de cada comunitat en els ingressos.",
    "Barberán i Uriel (2018): un dels dos criteris més habituals a Espanya.",
    "Qui aporta més ingressos n'assumeix més part, com si el dèficit fos un impost ajornat. Barberán i Uriel (2018) en publiquen la mitjana 1991-2011 (taula 5)."],
  desp: ["Neutralitzat per despeses", "El dèficit o superàvit de l'Estat es reparteix segons la quota de cada comunitat en la despesa.",
    "Barberán i Uriel (2018): un dels dos criteris més habituals a Espanya.",
    "Qui rep més despesa n'assumeix més part, com si el dèficit hagués finançat aquesta despesa. Barberán i Uriel (2018) en publiquen la mitjana 1991-2011 (taula 5)."],
};
const NEUTR_COMU = "Cap criteri de repartiment no és «el correcte»: Uriel i Barberán el qualifiquen d'«ad hoc». Per això l'observatori els mostra tots.";
const IAF_INFO = ["Índex d'autofinançament (IAF)", "Quota d'ingressos ÷ quota de despesa × 100. Per sobre de 100, la comunitat és contribuent neta.",
  "Barberán i Uriel (2018) el recomanen en lloc de neutralitzar.",
  "No cal neutralitzar, perquè compara proporcions: no depèn del dèficit o superàvit de l'Administració central. Per sota de 100, la comunitat és receptora neta."];
const PREUS_INFO = () => (state.preus === "c22"
  ? `En euros de ${PREUS.base}: corregeix la inflació amb el deflactor del PIB d'Espanya (de Barberán i Uriel fins al 2004 i de l'INE des del 2005). És càlcul propi: les fonts publiquen en euros corrents (Barberán i Uriel, en euros de 2011).`
  : "En euros corrents, tal com els publiquen les fonts: no corregeix la inflació, i un euro de 1991 no equival a un de 2022.");
const MESURA_INFO = {
  pct_pib: ["% del PIB de la comunitat: elimina l'efecte de la mida i de la inflació.", "És la mesura habitual per comparar comunitats i anys."],
  get eur_hab() { return ["Euros per habitant resident: elimina la mida.", PREUS_INFO() + " Els turistes no compten com a població."]; },
  get meur() { return ["Milions d'euros: no corregeix la mida.", PREUS_INFO() + " Serveix per conèixer l'import, no per comparar comunitats."]; },
};
const ESTAT_TXT = { publicat: "Xifra publicada", mixt: "Publicada + càlcul propi", propi: "Càlcul propi" };

// Qui publica la xifra que es veu i què n'és càlcul propi: [estat, curt, detall]
function notaSerie(s) {
  const m = state.mesura, n = state.neutr;
  if (s === "scpt") {
    if (m === "iaf") return ["propi", "Hisenda no publica l'IAF: càlcul propi amb els ingressos i despeses oficials.", ""];
    if (n === "pob") return ["publicat", "Oficial: el saldo relatiu que publica el Ministeri d'Hisenda.",
      "Es mostra el valor de l'informe de cada any (2011-2014). L'informe següent el revisa, i el valor revisat surt al quadre emergent i a la taula. El punt de 2005 és de de la Fuente, Barberán i Uriel (2014), amb la mateixa metodologia."];
    if (n === "obs") return m === "eur_hab"
      ? ["mixt", "Saldo absolut oficial d'Hisenda; el pas a euros per habitant és càlcul propi.", "Amb la població que publica el mateix Ministeri. Del 2005 no hi ha saldo observat."]
      : ["publicat", "Oficial: el saldo absolut que publica el Ministeri d'Hisenda.", "Del 2005 no hi ha saldo observat, només el relatiu."];
    return ["propi", "Hisenda no publica aquest criteri: càlcul propi amb els ingressos i despeses oficials.",
      "La mateixa fórmula reprodueix el saldo relatiu oficial amb una diferència de 4 M€ o menys."];
  }
  if (s === "bu2018") {
    const avis = " El 2009-2011 discrepa molt de l'SCPT 2011, i les fonts no ho expliquen: no s'han d'empalmar.";
    if (m === "iaf") return ["propi", "Càlcul propi amb les dades dels autors.", "Reprodueix la mitjana 1991-2011 que publiquen a la taula 6 (Balears: 120,5)." + avis];
    if (n !== "obs") return ["propi", "Saldo neutralitzat: càlcul propi. Els autors publiquen el saldo sense neutralitzar de cada any, i el neutralitzat només com a mitjana 1991-2011.",
      "La mateixa fórmula reprodueix la seva taula 5: exacta amb ingressos i despeses; amb població i PIB, la diferència és de 19 M€ de 2011 o menys." + avis];
    if (m === "meur") return ["mixt", `Publicat pels autors en euros de 2011; el pas a ${EUROS()} és càlcul propi.`,
      "Deflactor dels mateixos autors fins al 2004 (exacte) i de l'INE del 2005 al 2011." + avis];
    return ["mixt", "Saldo publicat pels autors; el PIB i la població anuals són aproximació pròpia.",
      "Els d'Uriel i Barberán (2007) fins al 2005, i de l'INE després. Contrastat amb la taula 1 dels autors: desviació mitjana del 0,9 % en % del PIB i del 0,5 % per habitant." + avis];
  }
  if (s === "ub2007") {
    if (m === "iaf") return ["propi", "Càlcul propi amb els ingressos i despeses dels autors.", ""];
    if (n !== "obs") return ["propi", "Saldo neutralitzat: càlcul propi. Els autors només publiquen el saldo sense neutralitzar.", ""];
    return ["publicat", "Publicat per Uriel i Barberán (2007, Fundación BBVA).", "En milions d'euros, en % del PIB i per habitant."];
  }
  if (s.startsWith("ief2005_")) {
    if (m === "iaf") return ["propi", "Càlcul propi amb els ingressos i despeses oficials de l'IEF.", ""];
    if (n !== "obs") return ["propi", "Saldo neutralitzat: càlcul propi. L'IEF només publica el saldo sense neutralitzar.",
      "Declara que no hi introdueix «ajuste alguno». Es neutralitza sobre la suma de les 19 comunitats, sense la part imputada a no residents («Resto del Mundo»)."];
    if (m === "eur_hab") return ["mixt", "Saldo oficial de l'IEF; el pas a euros per habitant és càlcul propi.", "Amb el padró de l'INE (mitjana 2005-2006)."];
    return ["publicat", "Oficial: publicat per l'Instituto de Estudios Fiscales (Ministeri d'Economia i Hisenda).", ""];
  }
  if (s === "rc") return ["mixt", "2011-2014: ingressos i despeses oficials d'Hisenda, amb el saldo recalculat sense Navarra ni el País Basc. 2021-2022: estimació pròpia.",
    "És la sèrie que analitza l'article sobre el 2022. Els dos trams segueixen la mateixa metodologia i el mateix perímetre."];
  if (s === "ief2122") {
    const base = "Ningú no publica balances càrrega-benefici d'aquests anys: les calcula aquest observatori amb les dades de base de l'IEF i els criteris de l'SCPT.";
    const det = "Només règim comú (15 comunitats i Ceuta i Melilla): l'IEF no publica els ingressos de Navarra i el País Basc. "
      + "Sense Navarra ni el País Basc, la neutralització és només del règim comú: amb aquest perímetre, l'SCPT oficial de 2014 dona per a les Balears un saldo 0,3 punts del PIB menys negatiu. "
      + "2021 és un any de COVID (fons extraordinaris i ERTO), i a les dades de la Seguretat Social del 2021 els falten partides que s'han completat amb l'estructura del 2022.";
    if (m === "iaf") return ["propi", base, det];
    if (n === "obs") return ["propi", base, "El saldo sense neutralitzar inclou el dèficit de l'Administració central, enorme el 2021: gairebé totes les comunitats hi surten amb superàvit. " + det];
    return ["propi", base, det];
  }
  return ["propi", "", ""];
}

// series: claus de les fonts que mostra el gràfic. Es dibuixa dins un <details> plegat.
function context(id, series, nota = {}) {
  const box = document.getElementById(id);
  if (!box) return;
  box.replaceChildren();
  box.appendChild(h("summary", {}, "Supòsits i nota metodològica d'aquest gràfic"));
  const iaf = state.mesura === "iaf";
  const enf = [...new Set(series.map((s) => DB.series[s].enfocament))];
  const [tit, curt, qui, llarg] = iaf ? IAF_INFO : NEUTR_INFO[state.neutr];
  const dl = h("dl");
  const item = (dt, ...ps) => {
    dl.appendChild(h("dt", {}, dt));
    const dd = h("dd");
    for (const [cls, txt] of ps) if (txt) dd.appendChild(h("p", cls ? { class: cls } : {}, txt));
    dl.appendChild(dd);
  };
  item("Enfocament", ...enf.map((e) => ["", ENFOC_INFO[e][1] + (nota[e] ? " " + nota[e] : "")]));
  item(iaf ? "Mesura" : "Dèficit de l'Administració central", ["", `${tit}. ${llarg}`], ["who", qui]);
  if (!iaf && state.neutr !== "obs") dl.lastChild.appendChild(h("p", { class: "who" }, NEUTR_COMU));
  if (!iaf) item("Unitat", ["", MESURA_INFO[state.mesura][0] + " " + MESURA_INFO[state.mesura][1]]);
  if (nota.mitjana) {
    const nm = nomMitjana(nota.mitjana);
    const txt = state.mesura === "meur" ? "En milions d'euros no es mostra: una mitjana de saldos absoluts no és comparable entre comunitats de mida diferent."
      : iaf ? `${nm}: 100 per definició (el conjunt ingressa el mateix percentatge que gasta).`
      : state.neutr === "obs" ? `${nm}: suma dels saldos ÷ suma ${state.mesura === "pct_pib" ? "dels PIB" : "de la població"} de tots els territoris de la font (línia discontínua). Sense neutralitzar, recull el dèficit o superàvit de l'Estat de cada any.`
      : `${nm}: zero per construcció, perquè la neutralització reparteix tot el dèficit de l'Estat. Un valor negatiu vol dir aportar més que la mitjana.`;
    item("Mitjana", ["", txt], ["who", nota.mitjana === "ief2122" || nota.mitjana === "rc" ? "Només règim comú: 15 comunitats, Ceuta i Melilla." : "Agregat ponderat, no la mitjana simple de les comunitats."]);
  }
  box.appendChild(dl);
  box.appendChild(h("h4", {}, "Qui publica cada xifra"));
  const ul = h("ul");
  const vistes = new Map(); // les variants de l'IEF comparteixen nota
  for (const s of series) { const c = s.startsWith("ief2005_") ? "ief" : s; if (!vistes.has(c)) vistes.set(c, s); }
  for (const [c, s] of vistes) {
    const [est, txt, mes] = notaSerie(s);
    const nom = c === "ief" ? "IEF (2008), any 2005" : SERIE_CURT[s] || DB.series[s].nom;
    const li = h("li");
    const cap = h("p"); cap.append(h("b", {}, nom), h("span", { class: "estat-dada" }, " · " + ESTAT_TXT[est]));
    li.append(cap, h("p", {}, txt));
    if (mes) li.appendChild(h("p", { class: "who" }, mes));
    li.appendChild(h("p", { class: "who" }, `Àmbit: ${DB.series[s].ambit}.`));
    ul.appendChild(li);
  }
  box.appendChild(ul);
  const p = h("p", { class: "who" });
  p.append(h("a", { href: "#metodologia" }, "Metodologia"), document.createTextNode(" · "), h("a", { href: "#fonts" }, "Fitxa de cada font"));
  box.appendChild(p);
}

// ---------------------------------------------------------------- controls
function omple(sel, opts, val) {
  sel.replaceChildren();
  for (const [v, t] of opts) sel.appendChild(h("option", { value: v }, t));
  if (val !== undefined && opts.some(([v]) => String(v) === String(val))) sel.value = val;
}
function seriesOpts() {
  return [["bu2018", "Barberán i Uriel (2018), 1991-2011"], ["ub2007", "Uriel i Barberán (2007), 1991-2005"], ["scpt", "SCPT – Hisenda, totes les comunitats, 2011-2014"],
    ["ief2122", "Estimació pròpia amb dades de l'IEF, 2021-2022"],
    ["rc", "SCPT 2011-2014 i estimació pròpia 2021-2022 (règim comú)"],
    ...Object.keys(DB.series).filter((k) => k.startsWith("ief2005_")).map((k) => [k, `IEF 2005, ${k.split("_")[1]} (${DB.series[k].enfocament === "flux_monetari" ? "flux monetari" : "càrrega-benefici"})`])];
}
// botons de text (com als articles) per a la mesura i el repartiment del dèficit
function chips(id, opts, actiu, fn) {
  const c = document.getElementById(id);
  for (const [v, t] of opts) {
    const b = h("button", { type: "button", class: "chip", "aria-pressed": String(v === actiu) }, t);
    b.dataset.id = v;
    b.addEventListener("click", () => {
      c.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      fn(v);
    });
    c.appendChild(b);
  }
}
function updateControls() {
  const iaf = state.mesura === "iaf";
  const eur = enEuros(state.mesura);
  document.getElementById("f-preus").hidden = !eur;
  document.getElementById("f-preus-nota").hidden = !eur;
  document.getElementById("f-preus-nota").textContent = eur ? PREUS_INFO() : "";
  document.querySelectorAll("#f-neutr .chip").forEach((b) => { b.disabled = iaf; b.title = iaf ? "L'IAF no depèn del repartiment del dèficit" : ""; });
  document.getElementById("f-neutr-nota").textContent = iaf ? IAF_INFO[1] + " " + IAF_INFO[2] : NEUTR_INFO[state.neutr][1] + " " + NEUTR_INFO[state.neutr][2];
  const cs = document.getElementById("c-serie");
  const ts = territorisDe(cs.value).filter((t) => t !== "IB").sort((a, b) => nomT(a).localeCompare(nomT(b), "ca"));
  const prev1 = document.getElementById("c-t1").value || "CT", prev2 = document.getElementById("c-t2").value || "MD";
  omple(document.getElementById("c-t1"), [["", "—"], ...ts.map((t) => [t, nomT(t)])], prev1);
  omple(document.getElementById("c-t2"), [["", "—"], ...ts.map((t) => [t, nomT(t)])], prev2);
  const rs = document.getElementById("r-serie");
  const ra = document.getElementById("r-any");
  const ys = anys(rs.value).filter((y) => valor(fila(rs.value, y, "IB")) !== null);
  omple(ra, ys.slice().reverse().map((y) => [y, y]), ra.value || ys[ys.length - 1]);
}
function renderAll() { renderAdv(); }
function renderAdv() {
  updateControls();
  drawEvolucio(); drawComparacio(); drawRanquing(); drawDumbbell();
  const iefKeys = Object.keys(DB.series).filter((k) => k.startsWith("ief2005_"));
  context("evol-ctx", [...LINIES, ...iefKeys], { flux_monetari: "Al gràfic, només els rombes de l'IEF 2005." });
  context("comp-ctx", [document.getElementById("c-serie").value], { mitjana: document.getElementById("c-serie").value });
  context("rank-ctx", [document.getElementById("r-serie").value], { mitjana: document.getElementById("r-serie").value });
  varNota("c-var-nota", [document.getElementById("c-serie").value]);
  varNota("r-var-nota", [document.getElementById("r-serie").value]);
  context("dumb-ctx", ["ief2005_" + document.getElementById("d-cb").value, "ief2005_" + document.getElementById("d-fm").value]);
}

async function init() {
  const res = await fetch(DADES + "saldos.json?v=13");
  const raw = await res.json();
  if (raw.preus) PREUS = { base: raw.preus.base, factor: raw.preus.factor };
  DB = { series: raw.series, territoris: raw.territoris, files: raw.files.map((r) => Object.fromEntries(raw.columnes.map((c, i) => [c, r[i]]))) };
  IDX = new Map(DB.files.map((r) => [`${r.serie}|${r.any}|${r.territori}`, r]));
  omple(document.getElementById("c-serie"), seriesOpts().slice(0, 5), "bu2018");
  omple(document.getElementById("r-serie"), seriesOpts(), "bu2018");
  chips("f-mesura", [["pct_pib", "% del PIB"], ["eur_hab", "Euros per habitant"], ["meur", "Milions d'euros"], ["iaf", "Autofinançament (IAF)"]], state.mesura, (v) => { state.mesura = v; renderAdv(); });
  chips("f-preus", [["c22", `de ${PREUS.base}`], ["corr", "corrents"]], state.preus, (v) => { state.preus = v; renderAdv(); });
  chips("f-neutr", [["pob", "Per població (Hisenda)"], ["obs", "Sense repartir"], ["ingr", "Per ingressos"], ["desp", "Per despeses"], ["pib", "Per PIB"]], state.neutr, (v) => { state.neutr = v; renderAdv(); });
  for (const id of ["c-serie", "c-t1", "c-t2", "r-serie", "r-any", "d-cb", "d-fm"]) document.getElementById(id).addEventListener("change", renderAdv);
  fonts(); renderAll();
  let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(renderAll, 150); });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", renderAll);
}
init().catch((err) => { document.getElementById("altres").appendChild(h("p", { class: "nota" }, "No s'han pogut carregar les dades: " + err.message)); });
