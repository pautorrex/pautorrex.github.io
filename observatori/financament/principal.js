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
  var E = { m: "pct_pib", h: "" }, R = { m: "pct_pib", y: 2022, c: "min" };
  var CRITERIS = [["min", "Consum dels residents"], ["flux", "Consum territorial"]];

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
  var val = function (t, y, m) { var r = fila(t, y); return r ? r["n_pob_" + m] : null; };
  // variant amb l'IVA dels turistes imputat on es gasta (consum territorial), tots els anys
  var alt = function (t, y, m) { return ALT[y] && ALT[y][t] ? ALT[y][t][m] : null; };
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

  // ---------------------------------------------------------------- 1. evolució
  function evolucio() {
    var cont = document.getElementById("p-evol");
    var vell = cont.querySelector("svg"); if (vell) vell.remove();
    var W = cont.clientWidth, estret = W < 560, H = estret ? 300 : 380, m = E.m;
    var mL = estret ? 46 : 56, mR = estret ? 10 : 165, mT = 26, mB = 26;
    var terrs = TERR.filter(function (t) { return t !== "CEML"; });
    var series = terrs.map(function (t) {
      return { t: t, pts: ANYS.map(function (y) { return { x: y, y: val(t, y, m) }; }).filter(function (p) { return p.y != null; }) };
    });
    var tots = [0];
    series.forEach(function (s) { s.pts.forEach(function (p) { tots.push(p.y); }); });
    var ptsAlt = ANYS.map(function (y) { return { x: y, y: alt("IB", y, m) }; }).filter(function (p) { return p.y != null; });
    ptsAlt.forEach(function (p) { tots.push(p.y); });
    var lo = Math.min.apply(null, tots), hi = Math.max.apply(null, tots);
    var tk = ticks(lo, hi, estret ? 4 : 6); lo = Math.min(lo, tk[0]); hi = Math.max(hi, tk[tk.length - 1]);
    // eix trencat: 2011-2014 | 2015-2020 | 2021-2022
    var GAP = 2.2;
    var pos = function (y) { return y <= 2014 ? y - 2011 : 3 + GAP + (y - 2021); };
    var X = function (p) { return mL + (p + 0.5) / (4 + GAP + 1) * (W - mL - mR); };
    var x = function (y) { return X(pos(y)); };
    var Y = function (v) { return mT + (H - mT - mB) * (1 - (v - lo) / (hi - lo)); };

    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "img",
      "aria-label": "Saldo fiscal neutralitzat de les comunitats de règim comú, 2011-2014 i 2021-2022. Les Balears tenen saldo negatiu tots els anys." });
    cont.insertBefore(svg, cont.firstChild);
    el("rect", { x: X(2.5 + GAP), y: mT, width: X(4.5 + GAP) - X(2.5 + GAP), height: H - mT - mB, fill: BANDA }, svg);
    tk.forEach(function (g) {
      el("line", { x1: mL, x2: W - mR, y1: Y(g), y2: Y(g), stroke: g === 0 ? "#888" : GRID, "stroke-width": 1 }, svg);
      el("text", { x: mL - 6, y: Y(g) + 4, "text-anchor": "end", "font-size": 10.5, fill: MUTED }, svg).textContent = curt(g, m);
    });
    el("text", { x: X((3.5 + 2.5 + GAP) / 2), y: Y(0) + 14, "text-anchor": "middle", "font-size": 10.5, fill: MUTED }, svg).textContent = "0 = mitjana";
    var cap = function (p, t) { el("text", { x: X(p), y: 12, "text-anchor": "middle", "font-size": 11, "font-weight": 700, fill: "#333" }, svg).textContent = t; };
    cap(1.5, estret ? "Hisenda" : "Xifres d'Hisenda");
    cap(3.5 + GAP, estret ? "Estimació" : "Estimació pròpia");
    (estret ? ["sense", "dades"] : ["2015-2020", "sense dades"]).forEach(function (t, i) {
      el("text", { x: X((3.5 + 2.5 + GAP) / 2), y: mT + 14 + i * 14, "text-anchor": "middle", "font-size": 10.5, fill: MUTED }, svg).textContent = t;
    });
    ANYS.forEach(function (y) {
      el("text", { x: x(y), y: H - 8, "text-anchor": "middle", "font-size": 11, fill: "#333" }, svg).textContent = estret ? "'" + String(y).slice(2) : y;
    });

    var path = function (pts) { return "M" + pts.map(function (p) { return x(p.x) + "," + Y(p.y); }).join("L"); };
    var trams = function (pts) { return [pts.filter(function (p) { return p.x <= 2014; }), pts.filter(function (p) { return p.x >= 2021; })]; };
    var gG = el("g", {}, svg), gH = el("g", {}, svg);
    var ets = [];
    series.forEach(function (s) {
      var ib = s.t === "IB", hl = s.t === E.h;
      var col = ib ? IB_COL : hl ? INK : GRIS;
      var g = ib || hl ? gH : gG;
      trams(s.pts).forEach(function (tr) {
        if (tr.length > 1) el("path", { d: path(tr), fill: "none", stroke: col, "stroke-width": ib ? 2.75 : hl ? 2 : 1.2, "stroke-linejoin": "round" }, g);
      });
      if (ib || hl) {
        s.pts.forEach(function (p) {
          var of = oficial(p.x);
          el("circle", { cx: x(p.x), cy: Y(p.y), r: 4, fill: of ? col : "#fff", stroke: of ? "#fff" : col, "stroke-width": 2 }, g);
        });
        var u = s.pts[s.pts.length - 1];
        if (u) ets.push({ y: Y(u.y), x: x(u.x), t: NOM[s.t] + " " + fmt(u.y, m), col: col, ib: ib });
      }
      // zona sensible ampla per a cada línia: tooltip i clic per ressaltar
      trams(s.pts).forEach(function (tr) {
        if (tr.length < 2) return;
        var h = el("path", { d: path(tr), fill: "none", stroke: "transparent", "stroke-width": 12, style: "cursor:pointer" }, svg);
        h.addEventListener("mousemove", function (ev) {
          var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W;
          var y = ANYS.reduce(function (b, a) { return Math.abs(x(a) - px) < Math.abs(x(b) - px) ? a : b; });
          tip(cont, ev, "<b>" + NOM[s.t] + "</b>, " + y + "<br>" + fmt(val(s.t, y, m), m) +
            (s.t === "IB" ? "" : "<br><span style='color:#6b6b6b'>Toca per comparar-la</span>"));
        });
        h.addEventListener("mouseleave", function () { amaga(cont); });
        h.addEventListener("click", function () { if (s.t !== "IB") { E.h = s.t; document.getElementById("p-compara").value = s.t; evolucio(); } });
      });
    });
    // variant de l'IVA dels turistes: les Balears, linia discontinua
    if (ptsAlt.length) {
      trams(ptsAlt).forEach(function (tr) {
        if (tr.length > 1) el("path", { d: path(tr), fill: "none", stroke: IB_COL, "stroke-width": 1.5, "stroke-dasharray": "3 3", opacity: 0.9 }, gH);
      });
      ptsAlt.forEach(function (p) {
        el("rect", { x: x(p.x) - 2.5, y: Y(p.y) - 2.5, width: 5, height: 5, fill: "#fff", stroke: IB_COL, "stroke-width": 1.25 }, gH);
      });
      var ua = ptsAlt[ptsAlt.length - 1];
      ets.push({ y: Y(ua.y), x: x(ua.x), t: ["Consum territorial", fmt(ua.y, m)], col: IB_COL, ib: false, alt: true });
    }
    // etiquetes finals (separades si es toquen)
    if (!estret) {
      ets.sort(function (a, b) { return a.y - b.y; });
      for (var i = 1; i < ets.length; i++) if (ets[i].y - ets[i - 1].y < 15) ets[i].y = ets[i - 1].y + 15;
      ets.forEach(function (e) {
        var t = el("text", { x: e.x + 10, y: e.y + 4, "font-size": e.alt ? 10.5 : 12, "font-weight": e.ib ? 700 : e.alt ? 400 : 600,
          "font-style": e.alt ? "italic" : "normal", fill: e.ib || e.alt ? IB_COL : INK }, svg);
        if (Array.isArray(e.t)) {
          e.t.forEach(function (l, k) { el("tspan", { x: e.x + 10, dy: k ? 12 : 0 }, t).textContent = l; });
        } else t.textContent = e.t;
      });
    }
    // tooltip per any (fons)
    var fons = el("rect", { x: mL, y: mT, width: W - mL - mR, height: H - mT - mB, fill: "transparent" }, svg);
    svg.insertBefore(fons, gG);
    fons.addEventListener("mousemove", function (ev) {
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W;
      var y = ANYS.reduce(function (b, a) { return Math.abs(x(a) - px) < Math.abs(x(b) - px) ? a : b; });
      var o = ordenats(y, "pct_pib"), p = o.findIndex(function (d) { return d.t === "IB"; }) + 1;
      tip(cont, ev, "<b>" + y + "</b> · " + (oficial(y) ? "xifres d'Hisenda" : "estimació pròpia") +
        "<br><span style='color:" + IB_COL + "'>Illes Balears, consum dels residents: " + fmt(val("IB", y, m), m) + "</span>" +
        (alt("IB", y, m) != null ? "<br><span style='color:" + IB_COL + "'>Illes Balears, consum territorial: " + fmt(alt("IB", y, m), m) + "</span>" : "") +
        (E.h ? "<br>" + NOM[E.h] + ": " + fmt(val(E.h, y, m), m) : "") +
        "<br><span style='color:#6b6b6b'>Les Balears, " + (ORD[p - 1] || p + "a") + " més deficitària de " + o.length + "</span>");
    });
    fons.addEventListener("mouseleave", function () { amaga(cont); });
  }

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
          (oficial(y) && SCPT.get(r.t + "|" + y) ? "<br><span style='color:#6b6b6b'>Xifra publicada per Hisenda, amb Navarra i el País Basc: " + fmt(SCPT.get(r.t + "|" + y)["n_pob_" + m], m) + "</span>" : ""));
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
  Promise.all([fetch(DADES + "saldos.json?v=12").then(function (r) { return r.json(); }), fonts,
    fetch(DADES + "variant_iva_turistes.json?v=12").then(function (r) { return r.json(); }).catch(function () { return { anys: {} }; })
  ]).then(function (res) {
    var raw = res[0];
    ALT = res[2].anys || {};
    NOM = raw.territoris;
    DB = new Map();
    raw.files.forEach(function (a) {
      var o = {}; raw.columnes.forEach(function (c, i) { o[c] = a[i]; });
      if (o.serie === "rc") DB.set(o.territori + "|" + o.any, o);
      if (o.serie === "scpt") SCPT.set(o.territori + "|" + o.any, o);
    });
    TERR = Array.from(new Set(Array.from(DB.values()).map(function (o) { return o.territori; })));
    chips("p-ctl-mesura-e", UNITATS, E.m, function (v) { E.m = v; evolucio(); });
    var sel = document.getElementById("p-compara");
    [["", "Cap comunitat"]].concat(TERR.filter(function (t) { return t !== "IB" && t !== "CEML"; })
      .sort(function (a, b) { return NOM[a].localeCompare(NOM[b], "ca"); }).map(function (t) { return [t, NOM[t]]; }))
      .forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
    sel.addEventListener("change", function () { E.h = sel.value; evolucio(); });
    chips("p-ctl-criteri", CRITERIS, R.c, function (v) { R.c = v; ranquing(); });
    chips("p-ctl-any", ANYS.slice().reverse().map(function (y) { return [y, String(y)]; }), R.y, function (v) { R.y = +v; ranquing(); });
    chips("p-ctl-mesura-r", UNITATS, R.m, function (v) { R.m = v; ranquing(); });
    evolucio(); ranquing();
    var t; window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(function () { evolucio(); ranquing(); }, 120); });
  }).catch(function (e) {
    document.getElementById("p-evol").textContent = "No s'han pogut carregar les dades.";
    if (window.console) console.error(e);
  });
})();
