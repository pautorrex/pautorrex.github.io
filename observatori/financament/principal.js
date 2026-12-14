// Observatori del finançament, secció principal: saldo fiscal de les comunitats de règim comú
// (sèrie "rc" de saldos.json). 2011-2014: SCPT d'Hisenda sense els territoris forals; 2021-2022: estimació pròpia.
// Saldo neutralitzat per població. Les dades es llegeixen del repositori deficit_fiscal_balears.
(function () {
  "use strict";
  var IB_COL = "#b3261e", INK = "#111", MUTED = "#6b6b6b", GRIS = "#cdcdcd", GRID = "#e8e8e8", BANDA = "#f2f2f2";
  var FONT = "'Libre Franklin', Arial, sans-serif";
  var ANYS = [2011, 2012, 2013, 2014, 2021, 2022];
  var DADES = "/deficit_fiscal_balears/data/";
  var UNITATS = [["pct_pib", "% del PIB"], ["eur_hab", "Euros per habitant"], ["meur", "Milions d'euros"]];
  var NS = "http://www.w3.org/2000/svg";
  var DB, NOM, TERR, ALT = {}, SCPT = new Map();
  var E1 = { m: "pct_pib" }, E = { m: "pct_pib", h: "" }, R = { m: "pct_pib", y: 2022, c: "min" };
  var CRITERIS = [["min", "Consum dels residents"], ["flux", "Consum territorial"]];
  // euros constants: multiplicador d'euros corrents a euros de la base (saldos.json, "preus")
  var PREUS = "c22", BASE = 2022, FACT = {};
  var kPreus = function (y, m) { return PREUS === "c22" && m !== "pct_pib" ? FACT[y] : 1; };
  var escala = function (v, y, m) { return v == null ? null : v * kPreus(y, m); };

  // ---------------------------------------------------------------- format
  var dec = function (x, d) {
    var f = Math.pow(10, d);
    return (Math.round(Math.abs(x) * f + 1e-7) / f).toFixed(d).replace(".", ",");
  };
  var miles = function (n) { return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, "."); };
  var signe = function (x) { return x < 0 ? "−" : ""; };
  function fmt(x, m, abs) {
    if (x == null) return "–";
    var s = abs ? "" : signe(x);
    if (m === "pct_pib") return s + dec(x, 1) + "%";
    if (m === "eur_hab") return s + miles(x) + (abs ? "" : " €");
    return s + miles(x) + (abs ? "" : " M€");
  }
  var curt = function (x, m) {   // etiquetes d'eix
    if (m === "pct_pib") return signe(x) + dec(x, Number.isInteger(x) ? 0 : 1) + "%";
    return signe(x) + miles(x);
  };
  var ORD = ["primera", "segona", "tercera", "quarta", "cinquena"];

  // ---------------------------------------------------------------- dades
  var fila = function (t, y) { return DB.get(t + "|" + y); };
  var val = function (t, y, m) { var r = fila(t, y); return r ? escala(r["n_pob_" + m], y, m) : null; };
  // variant amb l'IVA, els especials i l'ITP imputats on es paguen (consum territorial), tots els anys
  var alt = function (t, y, m) { return ALT[y] && ALT[y][t] ? escala(ALT[y][t][m], y, m) : null; };
  function ordenats(y, m, fn) {
    fn = fn || val;
    return TERR.map(function (t) { return { t: t, v: fn(t, y, m) }; })
      .filter(function (d) { return d.v != null; }).sort(function (a, b) { return a.v - b.v; });
  }
  var oficial = function (y) { return y <= 2014; };

  // ---------------------------------------------------------------- utilitats
  var el = function (tag, attrs, pare) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (pare) pare.appendChild(e);
    return e;
  };
  function chip(nom, color, pressed) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "chip"; b.setAttribute("aria-pressed", pressed);
    if (color) { var sw = document.createElement("span"); sw.className = "sw"; sw.style.background = color; b.appendChild(sw); }
    b.appendChild(document.createTextNode(nom));
    return b;
  }
  function chips(id, opts, actiu, fn) {
    var c = document.getElementById(id);
    opts.forEach(function (o) {
      var b = chip(o[1], o[2], String(o[0]) === String(actiu)); b.dataset.id = o[0];
      b.addEventListener("click", function () {
        c.querySelectorAll(".chip").forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
        fn(o[0]);
      });
      c.appendChild(b);
    });
  }

  function tip(cont, ev, html) {
    var t = cont.querySelector(".tip");
    t.innerHTML = html;
    var r = cont.getBoundingClientRect();
    var x = ev.clientX - r.left + 14, y = ev.clientY - r.top + 14;
    if (x + 260 > r.width) x = ev.clientX - r.left - 270;
    t.style.left = Math.max(0, x) + "px"; t.style.top = y + "px"; t.style.opacity = 1;
  }
  var amaga = function (cont) { cont.querySelector(".tip").style.opacity = 0; };
  function ticks(lo, hi, n) {
    var span = hi - lo || 1, pas = Math.pow(10, Math.floor(Math.log10(span / n)));
    [1, 2, 2.5, 5, 10].some(function (k) { if (span / (pas * k) <= n + 1) { pas *= k; return true; } return false; });
    var out = [];
    for (var v = Math.floor(lo / pas) * pas; v <= hi + 1e-9; v += pas) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }

  // ---------------------------------------------------------------- marc comú dels gràfics d'evolució
  // eix trencat: 2011-2014 | 2015-2020 (sense dades) | 2021-2022
  var GAP = 2.2;
  var noNul = function (p) { return p.y != null; };
  var serie = function (t, fn, m) { return ANYS.map(function (y) { return { x: y, y: fn(t, y, m) }; }).filter(noNul); };
  function marc(cont, o) {
    var vell = cont.querySelector("svg"); if (vell) vell.remove();
    var W = cont.clientWidth, estret = W < (o.minW || 560), H = estret ? 300 : (o.H || 380), m = o.m;
    var mL = estret ? 46 : 56, mR = estret ? 10 : o.mR, mT = 26, mB = 26;
    var tk = ticks(o.lo, o.hi, estret ? 4 : 6), lo = Math.min(o.lo, tk[0]), hi = Math.max(o.hi, tk[tk.length - 1]);
    var pos = function (y) { return y <= 2014 ? y - 2011 : 3 + GAP + (y - 2021); };
    var X = function (p) { return mL + (p + 0.5) / (4 + GAP + 1) * (W - mL - mR); };
    var x = function (y) { return X(pos(y)); };
    var Y = function (v) { return mT + (H - mT - mB) * (1 - (v - lo) / (hi - lo)); };
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "img", "aria-label": o.aria });
    cont.insertBefore(svg, cont.firstChild);
    var mig = X((3.5 + 2.5 + GAP) / 2), curtAny = estret || (W - mL - mR) / (5 + GAP) < 44;
    if (o.banda) el("rect", { x: X(2.5 + GAP), y: mT, width: X(4.5 + GAP) - X(2.5 + GAP), height: H - mT - mB, fill: BANDA }, svg);
    tk.forEach(function (g) {
      el("line", { x1: mL, x2: W - mR, y1: Y(g), y2: Y(g), stroke: g === 0 ? "#888" : GRID, "stroke-width": 1 }, svg);
      el("text", { x: mL - 6, y: Y(g) + 4, "text-anchor": "end", "font-size": 10.5, fill: MUTED }, svg).textContent = curt(g, m);
    });
    el("text", { x: mig, y: Y(0) + 14, "text-anchor": "middle", "font-size": 10.5, fill: MUTED }, svg).textContent = "0 = mitjana";
    (o.caps || []).forEach(function (c, i) {
      el("text", { x: X(i ? 3.5 + GAP : 1.5), y: 12, "text-anchor": "middle", "font-size": 11, "font-weight": 700, fill: "#333" }, svg).textContent = estret ? c[1] : c[0];
    });
    (curtAny ? ["sense", "dades"] : ["2015-2020", "sense dades"]).forEach(function (t, i) {
      var y0 = Y(0) < mT + 44 ? H - mB - 24 : mT + 14;   // si el zero és a dalt, el text va a baix
      el("text", { x: mig, y: y0 + i * 14, "text-anchor": "middle", "font-size": 10.5, fill: MUTED }, svg).textContent = t;
    });
    ANYS.forEach(function (y) {
      el("text", { x: x(y), y: H - 8, "text-anchor": "middle", "font-size": 11, fill: "#333" }, svg).textContent = curtAny ? "'" + String(y).slice(2) : y;
    });
    var g = {
      svg: svg, W: W, H: H, estret: estret, x: x, Y: Y, mL: mL, mR: mR, mT: mT, mB: mB,
      path: function (pts) { return "M" + pts.map(function (p) { return x(p.x) + "," + Y(p.y); }).join("L"); },
      trams: function (pts) { return [pts.filter(function (p) { return p.x <= 2014; }), pts.filter(function (p) { return p.x >= 2021; })]; },
      anyProper: function (ev) {
        var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W;
        return ANYS.reduce(function (b, a) { return Math.abs(x(a) - px) < Math.abs(x(b) - px) ? a : b; });
      }
    };
    // fons sensible: tooltip per any
    g.fons = function (html) {
      var f = el("rect", { x: mL, y: mT, width: W - mL - mR, height: H - mT - mB, fill: "transparent" }, svg);
      svg.insertBefore(f, svg.querySelector("g"));
      f.addEventListener("mousemove", function (ev) { tip(cont, ev, html(g.anyProper(ev))); });
      f.addEventListener("mouseleave", function () { amaga(cont); });
    };
    return g;
  }
  // etiquetes al final de les línies (una o dues línies de text), separades si es toquen
  function etiquetes(g, ets) {
    if (g.estret) return;
    ets.sort(function (a, b) { return a.y - b.y; });
    for (var i = 1; i < ets.length; i++) {
      var d = Array.isArray(ets[i - 1].t) ? 27 : 15;
      if (ets[i].y - ets[i - 1].y < d) ets[i].y = ets[i - 1].y + d;
    }
    ets.forEach(function (e) {
      var t = el("text", { x: e.x + 10, y: e.y + 4, "font-size": e.fs || 12, "font-weight": e.fw || 600,
        "font-style": e.it ? "italic" : "normal", fill: e.col }, g.svg);
      if (Array.isArray(e.t)) e.t.forEach(function (l, k) { el("tspan", { x: e.x + 10, dy: k ? 13 : 0 }, t).textContent = l; });
      else t.textContent = e.t;
    });
  }
  var posicio = function (y, fn) {
    var o = ordenats(y, "pct_pib", fn), p = o.findIndex(function (d) { return d.t === "IB"; }) + 1;
    return "Les Balears, " + (ORD[p - 1] || p + "a") + " més deficitària de " + o.length;
  };

  // ---------------------------------------------------------------- 1. les Balears amb els dos criteris
  function evolIB() {
    var cont = document.getElementById("p-evol-ib"), m = E1.m;
    var res = serie("IB", val, m), ter = serie("IB", alt, m);
    var tots = [0].concat(res.map(function (p) { return p.y; }), ter.map(function (p) { return p.y; }));
    var g = marc(cont, { m: m, lo: Math.min.apply(null, tots), hi: Math.max.apply(null, tots), mR: 170, banda: true,
      caps: [["Xifres d'Hisenda", "Hisenda"], ["Estimació pròpia", "Estimació"]],
      aria: "Saldo fiscal de les Balears amb el criteri del consum dels residents i amb el del consum territorial, 2011-2014 i 2021-2022. Amb el territorial és més negatiu tots els anys." });
    var gr = el("g", {}, g.svg);
    // l'ombra entre les dues línies: el que canvia segons el criteri
    var tr = g.trams(ter);
    g.trams(res).forEach(function (a, i) {
      var b = tr[i];
      if (a.length > 1 && b.length === a.length)
        el("path", { d: g.path(a) + "L" + b.slice().reverse().map(function (p) { return g.x(p.x) + "," + g.Y(p.y); }).join("L") + "Z", fill: IB_COL, opacity: 0.09 }, gr);
    });
    tr.forEach(function (t) {
      if (t.length > 1) el("path", { d: g.path(t), fill: "none", stroke: IB_COL, "stroke-width": 2, "stroke-dasharray": "5 4" }, gr);
    });
    g.trams(res).forEach(function (t) {
      if (t.length > 1) el("path", { d: g.path(t), fill: "none", stroke: IB_COL, "stroke-width": 2.75, "stroke-linejoin": "round" }, gr);
    });
    ter.forEach(function (p) {
      el("rect", { x: g.x(p.x) - 3.5, y: g.Y(p.y) - 3.5, width: 7, height: 7, fill: "#fff", stroke: IB_COL, "stroke-width": 1.75 }, gr);
    });
    res.forEach(function (p) {
      var of = oficial(p.x);
      el("circle", { cx: g.x(p.x), cy: g.Y(p.y), r: 4.5, fill: of ? IB_COL : "#fff", stroke: of ? "#fff" : IB_COL, "stroke-width": 2 }, gr);
    });
    var ur = res[res.length - 1], ut = ter[ter.length - 1], ets = [];
    if (ur) ets.push({ x: g.x(ur.x), y: g.Y(ur.y), t: ["Consum dels residents", fmt(ur.y, m)], col: IB_COL, fw: 700 });
    if (ut) ets.push({ x: g.x(ut.x), y: g.Y(ut.y), t: ["Consum territorial", fmt(ut.y, m)], col: IB_COL, fw: 400, it: true });
    etiquetes(g, ets);
    g.fons(function (y) {
      var a = val("IB", y, m), b = alt("IB", y, m);
      return "<b>Illes Balears, " + y + "</b><br>Consum dels residents: " + fmt(a, m) +
        (oficial(y) ? " <span style='color:#6b6b6b'>(Hisenda)</span>" : "") +
        "<br>Consum territorial: " + fmt(b, m) +
        (a != null && b != null ? "<br><span style='color:#6b6b6b'>Diferència: " + (m === "pct_pib" ? signe(b - a) + dec(b - a, 1) + " punts" : fmt(b - a, m)) + "</span>" : "");
    });
  }

  // ---------------------------------------------------------------- 2. totes les comunitats, un gràfic per criteri
  function evolucio() {
    var m = E.m, terrs = TERR.filter(function (t) { return t !== "CEML"; }), tots = [0];
    terrs.forEach(function (t) {
      ANYS.forEach(function (y) { [val(t, y, m), alt(t, y, m)].forEach(function (v) { if (v != null) tots.push(v); }); });
    });
    var lo = Math.min.apply(null, tots), hi = Math.max.apply(null, tots);
    panell("p-evol-res", val, true, lo, hi, terrs);
    panell("p-evol-ter", alt, false, lo, hi, terrs);
  }
  function panell(id, fn, hisenda, lo, hi, terrs) {
    var cont = document.getElementById(id), m = E.m;
    var g = marc(cont, { m: m, lo: lo, hi: hi, mR: 96, minW: 380, H: 360, banda: hisenda,
      caps: hisenda ? [["Xifres d'Hisenda", "Hisenda"], ["Estimació pròpia", "Estimació"]] : null,
      aria: "Saldo fiscal de les comunitats de règim comú amb el criteri del " + (hisenda ? "consum dels residents" : "consum territorial") + ", 2011-2014 i 2021-2022." });
    var gG = el("g", {}, g.svg), gH = el("g", {}, g.svg), ets = [];
    terrs.forEach(function (t) {
      var pts = serie(t, fn, m), ib = t === "IB", hl = t === E.h;
      var col = ib ? IB_COL : hl ? INK : GRIS, grup = ib || hl ? gH : gG;
      g.trams(pts).forEach(function (tr) {
        if (tr.length > 1) el("path", { d: g.path(tr), fill: "none", stroke: col, "stroke-width": ib ? 2.75 : hl ? 2 : 1.2, "stroke-linejoin": "round" }, grup);
      });
      if (ib || hl) {
        pts.forEach(function (p) {
          var ple = hisenda && oficial(p.x);
          el("circle", { cx: g.x(p.x), cy: g.Y(p.y), r: 4, fill: ple ? col : "#fff", stroke: ple ? "#fff" : col, "stroke-width": 2 }, grup);
        });
        var u = pts[pts.length - 1];
        if (u) ets.push({ x: g.x(u.x), y: g.Y(u.y), t: [NOM[t], fmt(u.y, m)], col: ib ? IB_COL : INK, fw: ib ? 700 : 600, fs: 11.5 });
      }
      // zona sensible ampla per a cada línia: tooltip i clic per comparar
      g.trams(pts).forEach(function (tr) {
        if (tr.length < 2) return;
        var h = el("path", { d: g.path(tr), fill: "none", stroke: "transparent", "stroke-width": 12, style: "cursor:pointer" }, g.svg);
        h.addEventListener("mousemove", function (ev) {
          var y = g.anyProper(ev);
          tip(cont, ev, "<b>" + NOM[t] + "</b>, " + y + "<br>" + fmt(fn(t, y, m), m) +
            (ib ? "" : "<br><span style='color:#6b6b6b'>Toca per comparar-la</span>"));
        });
        h.addEventListener("mouseleave", function () { amaga(cont); });
        h.addEventListener("click", function () { if (!ib) compara(t); });
      });
    });
    etiquetes(g, ets);
    g.fons(function (y) {
      return "<b>" + y + "</b> · " + (hisenda ? (oficial(y) ? "xifres d'Hisenda" : "estimació pròpia") : "estimació pròpia") +
        "<br><span style='color:" + IB_COL + "'>Illes Balears: " + fmt(fn("IB", y, m), m) + "</span>" +
        (E.h ? "<br>" + NOM[E.h] + ": " + fmt(fn(E.h, y, m), m) : "") +
        "<br><span style='color:#6b6b6b'>" + posicio(y, fn) + "</span>";
    });
  }

  function compara(t) { E.h = t; document.getElementById("p-compara").value = t; evolucio(); }

  // ---------------------------------------------------------------- 2. rànquing
  function ranquing() {
    var cont = document.getElementById("p-rank");
    cont.querySelectorAll(".rank-row,.rank-eix").forEach(function (n) { n.remove(); });
    var flux = R.c === "flux";
    if (flux && !ALT[R.y]) R.y = 2022;
    document.querySelectorAll("#p-ctl-any .chip").forEach(function (b) {
      var off = flux && !ALT[b.dataset.id];
      b.disabled = off; b.title = off ? "No hi ha dades d'aquest any amb aquest criteri" : "";
      b.setAttribute("aria-pressed", b.dataset.id === String(R.y));
    });
    var fv = flux ? alt : val, fr = flux ? function (t, y) { return ALT[y][t]; } : fila;
    var y = R.y, m = R.m, d = ordenats(y, m, fv);
    var lo = Math.min(0, d[0].v), hi = Math.max(0, d[d.length - 1].v);
    var tk = ticks(lo, hi, 4); lo = Math.min(lo, tk[0]); hi = Math.max(hi, tk[tk.length - 1]);
    var estret = cont.clientWidth < 560, padE = estret ? 46 : 64, padD = estret ? 46 : 64;
    var pc = function (v) { return (v - lo) / (hi - lo) * 100; };
    var calc = function (v) { return "calc(" + padE + "px + (100% - " + (padE + padD) + "px) * " + (pc(v) / 100) + ")"; };
    d.forEach(function (r, i) {
      var row = document.createElement("div");
      row.className = "rank-row" + (r.t === "IB" ? " ib" : "");
      var nom = document.createElement("span"); nom.className = "nom"; nom.textContent = NOM[r.t]; nom.title = NOM[r.t];
      var pista = document.createElement("span"); pista.className = "pista";
      var ple = document.createElement("span"); ple.className = "ple";
      ple.style.left = calc(Math.min(0, r.v)); ple.style.width = "calc((100% - " + (padE + padD) + "px) * " + (Math.abs(pc(r.v) - pc(0)) / 100) + ")";
      ple.style.background = r.t === "IB" ? IB_COL : "#a9a9a9";
      var vl = document.createElement("span"); vl.className = "val"; vl.textContent = fmt(r.v, m);
      if (r.v < 0) { vl.style.right = "calc(100% - " + calc(r.v) + " + 5px)"; } else { vl.style.left = "calc(" + calc(r.v) + " + 5px)"; }
      var z = document.createElement("span"); z.className = "zero"; z.style.left = calc(0);
      pista.append(z, ple, vl); row.append(nom, pista);
      row.addEventListener("mousemove", function (ev) {
        tip(cont, ev, "<b>" + NOM[r.t] + "</b>, " + y + " · " + (i + 1) + "a de " + d.length + "<br>" +
          fmt(fv(r.t, y, "pct_pib"), "pct_pib") + " del PIB · " + fmt(fv(r.t, y, "eur_hab"), "eur_hab") + " per habitant · " + fmt(fv(r.t, y, "meur"), "meur") +
          (flux ? "<br><span style='color:#6b6b6b'>Amb el consum dels residents: " + fmt(val(r.t, y, m), m) + "</span>" : "") +
          (oficial(y) && SCPT.get(r.t + "|" + y) ? "<br><span style='color:#6b6b6b'>Xifra publicada per Hisenda, amb Navarra i el País Basc: " + fmt(escala(SCPT.get(r.t + "|" + y)["n_pob_" + m], y, m), m) + "</span>" : ""));
      });
      row.addEventListener("mouseleave", function () { amaga(cont); });
      cont.appendChild(row);
    });
    var eix = document.createElement("div"); eix.className = "rank-eix";
    tk.forEach(function (t) { var s = document.createElement("span"); s.style.left = calc(t); s.textContent = curt(t, m); eix.appendChild(s); });
    cont.appendChild(eix);
    var p = d.findIndex(function (r) { return r.t === "IB"; }) + 1;
    document.getElementById("p-rank-any").textContent = y;
    document.getElementById("p-rank-sub").textContent = (flux
      ? "Consum territorial: l'IVA, els impostos especials i l'ITP, allà on es paguen, turistes inclosos. "
      : "Consum dels residents: l'IVA, els impostos especials i l'ITP, segons el que consumeixen els residents. ") +
      "De més deficitària a més excedentària. Les Balears són la " + (ORD[p - 1] || p + "a") + " de " + d.length + ". Zero és la mitjana.";
    document.getElementById("p-rank-font").textContent = oficial(y)
      ? "Font: Ministeri d'Hisenda (Sistema de Cuentas Públicas Territorializadas). Ingressos i despeses oficials; saldo recalculat sense Navarra ni el País Basc" +
        (flux ? ". Consum territorial: estimació pròpia, amb els indicadors de la liquidació del sistema de finançament (IVA i especials) i la recaptació real de l'ITP." : ".")
      : "Font: estimació pròpia amb dades de l'Institut d'Estudis Fiscals, el SEPE, l'INE i FEDEA" +
        (flux ? " (IVA i especials: liquidació del sistema de finançament, quadre A.6)." : ".");
    taula(y, fr);
  }
  function taula(y, fr) {
    fr = fr || fila;
    var t = document.getElementById("p-taula"), of = oficial(y);
    t.querySelector("thead").innerHTML = "<tr><th>Comunitat</th><th class='num'>Ingressos (M€)</th><th class='num'>Despeses (M€)</th>" +
      "<th class='num'>Saldo (M€)</th><th class='num'>% del PIB</th><th class='num'>€ per habitant</th>" +
      (of ? "<th class='num'>Publicat per Hisenda (% del PIB)</th>" : "") + "</tr>";
    document.getElementById("p-taula-nota").textContent = of
      ? "Ingressos i despeses: xifres oficials d'Hisenda. Saldo: el dèficit de l'Estat repartit per població entre les comunitats de règim comú. L'última columna és el saldo que va publicar Hisenda, repartit entre totes les comunitats, Navarra i el País Basc inclosos."
      : "Estimació pròpia. Saldo: el dèficit de l'Estat repartit per població entre les comunitats de règim comú.";
    document.getElementById("p-taula-nota").textContent += " Imports en euros corrents, tal com els publiquen les fonts.";
    var tb = t.querySelector("tbody"); tb.innerHTML = "";
    ordenats(y, "pct_pib", function (t, yy) { var g = fr(t, yy); return g ? (g.n_pob_pct_pib != null ? g.n_pob_pct_pib : g.pct_pib) : null; }).forEach(function (r) {
      var g = fr(r.t, y), tr = document.createElement("tr");
      var sal = g.n_pob_meur != null ? [g.n_pob_meur, g.n_pob_pct_pib, g.n_pob_eur_hab] : [g.meur, g.pct_pib, g.eur_hab];
      [NOM[r.t], miles(g.ingressos_meur), miles(g.despeses_meur), fmt(sal[0], "meur", false).replace(" M€", ""),
        fmt(sal[1], "pct_pib"), fmt(sal[2], "eur_hab").replace(" €", "")].concat(of ? [SCPT.get(r.t + "|" + y) ? fmt(SCPT.get(r.t + "|" + y).n_pob_pct_pib, "pct_pib") : "–"] : []).forEach(function (v, i) {
        var td = document.createElement("td"); td.textContent = v; if (i) td.className = "num";
        if (r.t === "IB") td.style.fontWeight = "600";
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }

  // ---------------------------------------------------------------- càrrega
  var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.all([fetch(DADES + "saldos.json?v=13").then(function (r) { return r.json(); }), fonts,
    fetch(DADES + "variant_iva_turistes.json?v=12").then(function (r) { return r.json(); }).catch(function () { return { anys: {} }; })
  ]).then(function (res) {
    var raw = res[0];
    if (raw.preus) { BASE = raw.preus.base; FACT = raw.preus.factor; }
    ALT = res[2].anys || {};
    NOM = raw.territoris;
    DB = new Map();
    raw.files.forEach(function (a) {
      var o = {}; raw.columnes.forEach(function (c, i) { o[c] = a[i]; });
      if (o.serie === "rc") DB.set(o.territori + "|" + o.any, o);
      if (o.serie === "scpt") SCPT.set(o.territori + "|" + o.any, o);
    });
    TERR = Array.from(new Set(Array.from(DB.values()).map(function (o) { return o.territori; })));
    var PREUS_ID = { e: function () { return E1.m; }, p: function () { return E.m; }, r: function () { return R.m; } };
    var nota = function () {
      return PREUS === "c22"
        ? "En euros de " + BASE + ": corregeix la inflació amb el deflactor del PIB de l'INE. Càlcul propi: les fonts publiquen en euros corrents."
        : "En euros corrents, tal com els publiquen les fonts: no corregeix la inflació.";
    };
    var preusVisibles = function () {
      Object.keys(PREUS_ID).forEach(function (k) {
        var on = PREUS_ID[k]() !== "pct_pib";
        document.getElementById("p-ctl-preus-" + k).hidden = !on;
        var n = document.getElementById("p-preus-nota-" + k); n.hidden = !on; n.textContent = on ? nota() : "";
      });
    };
    Object.keys(PREUS_ID).forEach(function (k) {
      chips("p-ctl-preus-" + k, [["c22", "de " + BASE], ["corr", "corrents"]], PREUS, function (v) {
        PREUS = v;
        document.querySelectorAll("[id^='p-ctl-preus-'] .chip").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.id === v); });
        preusVisibles(); evolIB(); evolucio(); ranquing();
      });
    });
    chips("p-ctl-mesura-e", UNITATS, E1.m, function (v) { E1.m = v; preusVisibles(); evolIB(); });
    chips("p-ctl-mesura-p", UNITATS, E.m, function (v) { E.m = v; preusVisibles(); evolucio(); });
    var sel = document.getElementById("p-compara");
    [["", "Cap comunitat"]].concat(TERR.filter(function (t) { return t !== "IB" && t !== "CEML"; })
      .sort(function (a, b) { return NOM[a].localeCompare(NOM[b], "ca"); }).map(function (t) { return [t, NOM[t]]; }))
      .forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
    sel.addEventListener("change", function () { E.h = sel.value; evolucio(); });
    chips("p-ctl-criteri", CRITERIS, R.c, function (v) { R.c = v; ranquing(); });
    chips("p-ctl-any", ANYS.slice().reverse().map(function (y) { return [y, String(y)]; }), R.y, function (v) { R.y = +v; ranquing(); });
    chips("p-ctl-mesura-r", UNITATS, R.m, function (v) { R.m = v; preusVisibles(); ranquing(); });
    preusVisibles(); evolIB(); evolucio(); ranquing();
    var t; window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(function () { evolIB(); evolucio(); ranquing(); }, 120); });
  }).catch(function (e) {
    document.getElementById("p-evol").textContent = "No s'han pogut carregar les dades.";
    if (window.console) console.error(e);
  });
})();
