/* Bots de «Las Dos Torres»: cooperativos y sin trampa. Deciden simulando repartos posibles de lo
   que no ven, con una política heurística basada en lo que quiere ganar cada personaje. */
(function (g) {
  const node = typeof module !== 'undefined';
  const M = node ? require('./motor2.js') : g.MOTOR2;
  const { valor, conPalo, esOrco, esTorre, esCans, esHar } = M;

  const NIVEL_RONDAS = 30;
  const reloj = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function copia(x) {
    if (Array.isArray(x)) return x.map(copia);
    if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = copia(x[k]); return o; }
    return x;
  }
  function clonar(e) { const s = copia(e); s.finAnticipado = false; return s; }

  /* ---------- Muestreo de lo oculto ---------- */
  function muestrear(e, yo, rng) {
    const s = clonar(e);
    const n = s.n;
    const conocidas = new Set(s.manos[yo]);
    const marcar = c => { if (c) conocidas.add(c); };
    s.metidas[yo].forEach(marcar);
    s.frente.forEach(m => m.forEach(marcar));
    if (s.entish) marcar(s.entish.c);
    s.ganadas.forEach(m => m.forEach(marcar));
    s.descarte.forEach(marcar); s.perdidas.forEach(marcar); marcar(s.revelada);
    if (!s.poolOculta) s.pool.forEach(marcar);
    s.baza.forEach(j => { marcar(j.c); marcar(j.colocada); });
    s.reveladas.forEach(marcar);
    const fijas = Array.from({ length: n }, () => []);
    for (const c in e.sabe[yo]) {
      const h = e.sabe[yo][c];
      if (typeof h === 'number' && h !== yo && !conocidas.has(c) && s.manos[h] && fijas[h].length < s.manos[h].length && s.manos[h].includes(c)) {
        fijas[h].push(c); conocidas.add(c);
      }
    }
    const universo = s.mazoRonda.concat(s.sobra, s.pilas.colinas);
    const libres = [...new Set(universo)].filter(c => !conocidas.has(c));
    const huecos = [];
    for (let q = 0; q < n; q++) {
      if (q === yo) continue;
      const k = s.manos[q].length - fijas[q].length;
      if (k > 0) huecos.push({ tipo: 'mano', q, k, ok: (c, rel) => rel || !(conPalo(c) && s.vacios[q][c[0]]) });
      if (s.metidas[q].length) huecos.push({ tipo: 'metidas', q, k: s.metidas[q].length, ok: () => true });
      if (s.porRepartir[q] && s.porRepartir[q].length) huecos.push({ tipo: 'porRepartir', q, k: s.porRepartir[q].length, ok: () => true });
    }
    if (s.pilas.palantir.length) huecos.push({ tipo: 'pila', clave: 'palantir', k: s.pilas.palantir.length, ok: c => c[0] === 'S' });
    if (s.pilas.colinas.length) huecos.push({ tipo: 'pila', clave: 'colinas', k: s.pilas.colinas.length, ok: c => c[0] === 'H' });
    if (s.sobra.length) huecos.push({ tipo: 'sobra', k: s.sobra.length, ok: () => true });
    if (s.poolOculta && s.pool.length) huecos.push({ tipo: 'pool', k: s.pool.length, ok: c => !esTorre(c) });
    if (s.pilas.ochos.length) { /* conocidas: son los 4 ochos */ }
    let asignado = null;
    for (let intento = 0; intento < 10 && !asignado; intento++) {
      const rel = intento >= 8;
      const llenos = huecos.map(() => []);
      const orden = M.barajar(libres.slice(), rng);
      const opciones = c => huecos.reduce((t, h) => t + (h.ok(c, rel) ? 1 : 0), 0);
      orden.sort((a, b) => opciones(a) - opciones(b));
      let ok = true;
      for (const c of orden) {
        let total = 0;
        huecos.forEach((h, i) => { if (h.ok(c, rel)) total += h.k - llenos[i].length; });
        if (!total) { if (huecos.length) continue; break; }
        let r = rng() * total;
        for (let i = 0; i < huecos.length; i++) {
          const h = huecos[i];
          if (!h.ok(c, rel)) continue;
          r -= h.k - llenos[i].length;
          if (r < 0) { llenos[i].push(c); break; }
        }
      }
      if (ok && huecos.every((h, i) => llenos[i].length === h.k)) asignado = llenos;
    }
    if (asignado) {
      huecos.forEach((h, i) => {
        const cs = asignado[i];
        if (h.tipo === 'mano') s.manos[h.q] = fijas[h.q].concat(cs);
        else if (h.tipo === 'metidas') s.metidas[h.q] = cs;
        else if (h.tipo === 'porRepartir') s.porRepartir[h.q] = cs;
        else if (h.tipo === 'pila') s.pilas[h.clave] = cs;
        else if (h.tipo === 'sobra') s.sobra = cs;
        else if (h.tipo === 'pool') s.pool = cs;
      });
    }
    if (s.viejos && !s.volteados && rng() < 0.5) { const t = s.viejos.viejo1; s.viejos.viejo1 = s.viejos.viejo2; s.viejos.viejo2 = t; }
    return s;
  }

  /* ---------- Qué quiere cada personaje ---------- */
  const rg = c => (conPalo(c) ? valor(c) : 0);
  const cuenta = (e, p, f) => e.ganadas[p].filter(f).length;
  const idx = (e, id) => M.asientoDe(e, id);

  // Peso de que el jugador q gane una baza con estas cartas: +1 la quiere, -1 la evita.
  function quiere(e, q, cartas) {
    const id = e.personajes[q];
    if (!id) return 0;
    const w = e.bazas[q], R = Math.max(0, e.totalBazas - e.numBaza);
    const tiene = f => cartas.some(c => f(c));
    const ntrj = cartas.filter(c => 1).length;
    const min = k => (w < k ? 0.9 : 0.15);
    const exacto = k => (w < k ? 0.8 : -1);
    const negra = e.historial.some(h => h.negra);
    switch (id) {
      case 'aragorn': case 'treebeard': return 0.6;
      case 'boromir': return negra ? -1 : (w < 2 ? 0.8 : 0.2);
      case 'legolas': { const k = e.n === 3 ? 6 : 4; return tiene(c => c[0] === 'F') && cuenta(e, q, c => c[0] === 'F') < k ? 0.9 : 0.1; }
      case 'gimli': { const k = e.n === 3 ? 6 : 4; return tiene(c => c[0] === 'M') && cuenta(e, q, c => c[0] === 'M') < k ? 0.9 : 0.1; }
      case 'eomer': case 'legolasc': case 'gimlic': return tiene(esOrco) ? 1 : 0.05;
      case 'grishnakh': case 'ugluk': { const o = idx(e, id === 'grishnakh' ? 'ugluk' : 'grishnakh'); return o < 0 ? 0 : (w < e.bazas[o] ? 0.7 : (w > e.bazas[o] ? -0.7 : 0)); }
      case 'merry': return w < 1 ? 0.8 : (w < 2 ? 0.1 : -1);
      case 'pippin': return -0.4;
      case 'quickbeam': return e.colina.quickbeam !== null && tiene(c => c[0] === 'F' && valor(c) === e.colina.quickbeam) ? 1 : 0;
      case 'beechbone': { const k = e.colina.beechbone; if (k === null) return 0; const c0 = cuenta(e, q, c => c[0] === 'F'); const n2 = cartas.filter(c => c[0] === 'F').length; return c0 + n2 <= k ? (n2 ? 0.8 : 0) : (n2 ? -1 : 0); }
      case 'viejo1': case 'viejo2': return e.volteados ? (e.viejos[id] === 'gandalfw' ? min(2) : -1) : (w < 1 ? 0.9 : 0);
      case 'gandalfw': return min(2);
      case 'saruman': case 'shelob': case 'gollumA': return -1;
      case 'theoden': return tiene(c => conPalo(c) && valor(c) === 8) ? -1 : (tiene(c => conPalo(c)) ? 0.5 : 0);
      case 'eowyn': return cartas.some(c => conPalo(c) && valor(c) <= 6) ? 0.7 : 0;
      case 'aragornl': return min(e.n === 3 ? 2 : 1);
      case 'hama': return negra ? 0 : (w < 1 ? 0.9 : 0);
      case 'erkenbrand': return e.numBaza === e.totalBazas - 1 ? 1 : min(3);
      case 'gamling': return min(2);
      case 'shadowfax': return w < 2 ? 0.7 : -1;
      case 'frodo': { const k = e.carga; if (k === null) return 0; const c0 = cuenta(e, q, c => c[0] === 'R'), n2 = cartas.filter(c => c[0] === 'R').length; return c0 + n2 <= k ? (n2 ? 0.9 : 0) : (n2 ? -1 : 0); }
      case 'sam': return tiene(c => c[0] === 'H') ? 0.9 : 0.1;
      case 'smeagolL': case 'gollumS': case 'smeagolJ': return id === 'gollumS' && e.lado[q] === 1 ? -0.6 : 0.4;
      case 'gollumW': return tiene(c => conPalo(c) && valor(c) === 2) ? 1 : 0;
      case 'smeagolM': return tiene(c => conPalo(c) && valor(c) === 2) ? (cuenta(e, q, c => conPalo(c) && valor(c) === 2) < 1 ? 0.9 : -1) : 0;
      case 'mablung': return tiene(c => !(c[0] === 'F' || c[0] === 'S' || c[0] === 'A')) ? -1 : (w < 1 ? 0.7 : 0.1);
      case 'faramir': return negra ? 0.9 : -0.3;
      case 'gollumE': return tiene(c => c[0] === 'H') ? 0.9 : -0.1;
      case 'samA': return 0.8;
      case 'frodoP': return e.numBaza === 0 ? 1 : (e.historial.some(h => h.ganador === idx(e, 'samA')) ? -1 : 0.3);
      case 'gorbag': return e.numBaza >= e.totalBazas - (e.n === 3 ? 2 : 2) ? (e.n === 4 && e.numBaza !== e.totalBazas - 2 ? -1 : 1) : -1;
      case 'shagrat': return e.numBaza === e.totalBazas - 1 ? 1 : -1;
    }
    return 0;
  }

  /* Valor de una carta para su dueño (para decidir qué dar o esconder). */
  function utilidad(e, p, c) {
    const id = e.personajes[p];
    const q = quiere(e, p, [c]);
    if (esTorre(c)) return q > 0 ? 6 : -6;
    if (esOrco(c) || esHar(c)) return (id === 'eomer' || id === 'legolasc' || id === 'gimlic') ? 2 : -1.5;
    if (esCans(c)) return id === 'gollumA' ? 1 : -3;
    const v = rg(c);
    if (c === 'R1') return q > 0 ? 6 : -2;
    const r = id === 'saruman' || id === 'shelob' || id === 'gollumA' ? -v : (q > 0.4 ? v : (q < -0.4 ? -v : 0.1 * v));
    return r + (q > 0.4 && conPalo(c) ? 1.5 : 0);
  }

  /* ---------- Política de las simulaciones ---------- */
  function valorJugada(e, p, ac) {
    const c = ac.c;
    const prov = e.baza.concat([{ p, c, ganar: !!ac.ganar, luz: !!ac.luz, bono: 0 }]);
    const pseudo = { paloBaza: e.paloBaza || (conPalo(c) ? c[0] : null) };
    if (!pseudo.paloBaza) { const j = prov.find(x => conPalo(x.c)); if (j) pseudo.paloBaza = j.c[0]; }
    const gan = M.ganadorBaza(prov, pseudo);
    const cartas = prov.map(j => j.c);
    let v = 0;
    if (gan !== null) {
      v = quiere(e, gan, cartas);
      if (gan !== p) v += 0.05 * (e.n - prov.length);
    }
    const q = quiere(e, p, cartas);
    // si todavía faltan jugadores, cuenta algo la posibilidad de que gane quien va ahora
    const rango = conPalo(c) ? valor(c) : 0;
    const quedan = e.n - prov.length;
    let afin = 0;
    if (gan === p) afin = q > 0 ? -rango * 0.05 : rango * 0.03; // ganar con la menor si se quiere ganar
    else afin = q < 0 ? rango * 0.06 : -rango * 0.03; // si hay que perder, soltar las altas
    if (esTorre(c) && gan !== p) afin -= 0.8;
    if (esTorre(c) && gan === p && q < 0) afin -= 1;
    if (ac.luz) afin += 0.4;
    if (c === 'R1' && !ac.ganar && q > 0) afin -= 0.5;
    if (quedan > 0 && gan === p) afin -= 0.1 * quedan;
    return v + afin;
  }

  function politica(s, rng) {
    const acs = M.accionesLegales(s);
    if (acs.length <= 1) return acs[0];
    const p = M.actor(s);
    switch (s.fase) {
      case 'jugar': {
        let mejor = null, max = -1e9;
        for (const ac of acs) {
          if (ac.t !== 'jugar') continue;
          const t = valorJugada(s, p, ac) + rng() * 0.4;
          if (t > max) { max = t; mejor = ac; }
        }
        return mejor || acs[0];
      }
      case 'dar': case 'devolver': {
        let mejor = null, max = -1e9;
        for (const ac of acs) {
          const otro = ac.t === 'dar' ? ac.a : s.tarea.a;
          const ganaOtro = otro >= 0 ? utilidad(s, otro, ac.c) : 0;
          const t = ganaOtro - utilidad(s, p, ac.c) + rng() * 0.6;
          if (t > max) { max = t; mejor = ac; }
        }
        return mejor;
      }
      case 'meter': {
        let mejor = null, max = -1e9;
        for (const ac of acs) {
          const t = -utilidad(s, p, ac.c) + rng();
          if (t > max) { max = t; mejor = ac; }
        }
        return mejor;
      }
      case 'reponer': {
        let mejor = null, max = -1e9;
        for (const ac of acs) { const t = -utilidad(s, p, ac.c) + rng(); if (t > max) { max = t; mejor = ac; } }
        return mejor;
      }
      case 'elegir': {
        const cap = s.progreso;
        const nuevos = acs.filter(a => !cap.completados.includes(a.id));
        const lista = nuevos.length ? nuevos : acs;
        return lista[Math.floor(rng() * lista.length)];
      }
      default: return acs[Math.floor(rng() * acs.length)];
    }
  }

  function desenlace(s, rng) {
    let vueltas = 0;
    while (s.fase !== 'fin' && vueltas++ < 500) {
      M.aplicar(s, politica(s, rng));
      if (s.fase === 'jugar' && s.baza.length === 0) {
        let f = 0;
        for (let p = 0; p < s.n; p++) if (M.estadoObjetivo(s, p) === 'fallo') f++;
        if (f > 0) return parcial(s);
      }
    }
    return s.resultado && s.resultado.victoria ? 1 : parcial(s);
  }
  function parcial(s) {
    if (!s.cuota) return 0;
    let sin = 0;
    for (let p = 0; p < s.n; p++) if (M.estadoObjetivo(s, p) !== 'fallo') sin++;
    return 0.08 * (sin / s.n) + 0.04 * (s.numBaza / Math.max(1, s.totalBazas));
  }

  function decidir(e, opciones = {}) {
    const rng = opciones.rng || Math.random;
    const yo = M.actor(e);
    let acciones = M.accionesLegales(e);
    const utiles = acciones.filter(a => a.t !== 'cambiar' && a.t !== 'recuperar');
    if (utiles.length) acciones = utiles;
    if (acciones.length === 1) return { accion: acciones[0], prob: null };
    // Intercambios y cartas apartadas: criterio directo (qué necesita cada uno). La simulación es demasiado ruidosa aquí
    // y llegaba a regalar cartas que el propio personaje necesitaba (p. ej. Montañas altas de Gimli).
    if (e.fase === 'dar' || e.fase === 'devolver' || e.fase === 'meter' || e.fase === 'reponer') {
      const ac = politica(e, rng);
      if (ac && acciones.some(a => JSON.stringify(a) === JSON.stringify(ac))) return { accion: ac, prob: null };
    }
    const ms = opciones.ms || (e.fase === 'jugar' ? 450 : 900);
    const maxRondas = opciones.maxRondas || NIVEL_RONDAS;
    const suma = acciones.map(() => 0), gana = acciones.map(() => 0);
    const inicio = reloj();
    let rondas = 0;
    let activas = acciones.map((_, i) => i);
    let corte = 24;
    while (rondas < maxRondas && (rondas < 8 || reloj() - inicio < ms)) {
      const base = muestrear(e, yo, rng);
      const semilla = Math.floor(rng() * 2147483647);
      for (const i of activas) {
        const s = clonar(base);
        const r = generador(semilla);
        M.aplicar(s, acciones[i]);
        const res = desenlace(s, r);
        suma[i] += res;
        if (res === 1) gana[i]++;
      }
      rondas++;
      if (rondas === corte && activas.length > 4) {
        activas.sort((a, b) => suma[b] - suma[a]);
        activas = activas.slice(0, Math.max(4, Math.ceil(activas.length / 2)));
        corte *= 2;
      }
    }
    let mejor = activas[0], max = -1e9;
    for (const i of activas) {
      let t = suma[i] / rondas;
      const ac = acciones[i];
      if (ac.t === 'jugar') t += valorJugada(e, yo, ac) * 0.0004;
      if (ac.t === 'elegir' && e.progreso && !e.progreso.completados.includes(ac.id)) t += 0.15;
      if (t > max) { max = t; mejor = i; }
    }
    return { accion: acciones[mejor], prob: gana[mejor] / rondas };
  }

  function generador(semilla) {
    let a = semilla >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const BOTS2 = { decidir, muestrear, politica, clonar, generador, NIVEL_RONDAS };
  if (node) module.exports = BOTS2; else g.BOTS2 = BOTS2;
})(typeof window !== 'undefined' ? window : globalThis);
