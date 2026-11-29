/* Bots de «Las Dos Torres»: cooperativos y sin trampa. Deciden simulando repartos posibles de lo
   que no ven, con una política heurística basada en lo que quiere ganar cada personaje. */
(function (g) {
  const node = typeof module !== 'undefined';
  const M = node ? require('./motor2.js') : g.MOTOR2;
  const { valor, conPalo, esOrco, esTorre, esCans, esHar } = M;

  const NIVEL_RONDAS = 400;   // tope alto: manda el presupuesto de tiempo (ms), no el contador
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
    let v = quiereBase(e, q, cartas);
    // Caballo Hasufel: al final una carta apartada debe valer igual que las bazas ganadas.
    if (e.caballo && e.caballo[q] === 'hasufel') {
      const w = e.bazas[q], vals = new Set();
      for (const c of (e.metidas[q] || [])) vals.add(valor(c));
      for (const c of (e.manos[q] || [])) vals.add(valor(c));
      let maxV = 0; for (const x of vals) if (x > maxV) maxV = x;
      if (w + 1 > maxV) v = -1;                              // ya no habrá carta que iguale
      else if (!vals.has(w)) v = Math.max(v, 0.95);          // sigue hasta un número que cuadre
      else if (v < 0.85) v = Math.min(v, -0.7);              // ya cuadra: no arriesgar más
    }
    return v;
  }

  function quiereBase(e, q, cartas) {
    const id = e.personajes[q];
    if (!id) return 0;
    const w = e.bazas[q], R = Math.max(1, e.totalBazas - e.numBaza);
    const tiene = f => cartas.some(c => f(c));
    // Cuanto menos margen queda para las bazas que faltan, con más fuerza las busca.
    const urge = d => d <= 0 ? 0.15 : Math.min(1.2, 0.8 + 0.45 * (d / R));
    const min = k => urge(k - w);
    const exacto = k => (w < k ? urge(k - w) : -1);
    const negra = e.historial.some(h => h.negra);
    switch (id) {
      case 'aragorn': return 0.6;
      // Solo le sirven las bazas que traen cartas de Bosques.
      case 'treebeard': return tiene(c => c[0] === 'F') ? 0.9 : 0.05;
      case 'boromir': return negra ? -1 : (w < 2 ? 0.8 : 0.2);
      case 'legolas': { const k = e.n === 3 ? 6 : 4; return tiene(c => c[0] === 'F') && cuenta(e, q, c => c[0] === 'F') < k ? 0.9 : 0.1; }
      case 'gimli': { const k = e.n === 3 ? 6 : 4; return tiene(c => c[0] === 'M') && cuenta(e, q, c => c[0] === 'M') < k ? 0.9 : 0.1; }
      case 'eomer': return cuenta(e, q, esOrco) >= 2 ? 0.1 : (tiene(esOrco) ? 1 : 0.05);
      // Cada Orco de más que gana Legolas le sube el listón a Gimli: para en cuanto tiene 1.
      case 'legolasc': return cuenta(e, q, esOrco) >= 1 ? (tiene(esOrco) ? -0.9 : 0.05) : (tiene(esOrco) ? 1 : 0.05);
      case 'gimlic': return cuenta(e, q, esOrco) > (e.progreso.orcosGimli || 0) ? 0.1 : (tiene(esOrco) ? 1 : 0.05);
      case 'grishnakh': case 'ugluk': {
        const o = idx(e, id === 'grishnakh' ? 'ugluk' : 'grishnakh');
        if (o < 0) return 0;
        const d = e.bazas[o] - w;
        if (d === 0) return 0;
        const f = Math.min(1, 0.55 + 0.45 * (Math.abs(d) / R));
        return d > 0 ? f : -f;
      }
      case 'merry': return w < 1 ? 0.8 : (w < 2 ? 0.1 : -1);
      case 'pippin': {
        let m = 99;
        for (let o = 0; o < e.n; o++) if (o !== q) m = Math.min(m, e.bazas[o]);
        return w > m ? -1 : (w === m ? -0.8 : -0.3);
      }
      case 'quickbeam': return e.colina.quickbeam !== null && tiene(c => c[0] === 'F' && valor(c) === e.colina.quickbeam) ? 1 : 0;
      case 'beechbone': { const k = e.colina.beechbone; if (k === null) return 0; const c0 = cuenta(e, q, c => c[0] === 'F'); const n2 = cartas.filter(c => c[0] === 'F').length; return c0 + n2 <= k ? (n2 ? 0.8 : 0) : (n2 ? -1 : 0); }
      case 'viejo1': case 'viejo2': return e.volteados ? (e.viejos[id] === 'gandalfw' ? min(2) : -1) : (w < 1 ? 0.9 : 0);
      case 'gandalfw': return min(2);
      case 'saruman': case 'shelob': case 'gollumA': return -1;
      case 'theoden': {
        if (tiene(c => conPalo(c) && valor(c) === 8)) return -1;        // un 8 pierde el capítulo
        let mejor = 0;
        for (const c of cartas) {
          if (!conPalo(c)) continue;
          const v = valor(c), ya = cuenta(e, q, x => conPalo(x) && valor(x) === v);
          if (ya >= 3) { mejor = Math.max(mejor, 0.15); continue; }
          const enBaza = cartas.filter(x => conPalo(x) && valor(x) === v).length;
          mejor = Math.max(mejor, Math.min(1.1, 0.3 + 0.3 * (ya + enBaza)));
        }
        return mejor;
      }
      case 'eowyn': return cartas.some(c => conPalo(c) && valor(c) <= 6) ? 0.7 : 0;
      case 'aragornl': return min(e.n === 3 ? 2 : 1);
      case 'hama': return negra ? 0 : (w < 1 ? 0.9 : 0);
      case 'erkenbrand': return e.numBaza === e.totalBazas - 1 ? 1 : min(3);
      case 'gamling': return min(2);
      case 'shadowfax': {
        // Exactamente 2 bazas: una con 2 cartas apartadas y otra con ninguna.
        const a = e.bazasAlGanar[q] || [], m = (e.metidas[q] || []).length;
        if (w >= 2 || a.some(x => x !== 0 && x !== 2)) return -1;
        if (m !== 0 && m !== 2) return -1;
        return a.includes(m) ? -1 : 1.1;
      }
      case 'frodo': { const k = e.carga; if (k === null) return 0; const c0 = cuenta(e, q, c => c[0] === 'R'), n2 = cartas.filter(c => c[0] === 'R').length; return c0 + n2 <= k ? (n2 ? 0.9 : 0) : (n2 ? -1 : 0); }
      case 'sam': {
        if (e.carga === null) return tiene(c => c[0] === 'H') ? 0.6 : 0.1;
        const mios = cuenta(e, q, c => c[0] === 'H'), n2 = cartas.filter(c => c[0] === 'H').length;
        if (e.eventos.includes('oscuridad')) return mios + n2 <= e.carga ? (n2 ? 0.9 : 0) : -1;
        return mios >= e.carga ? (n2 ? 0.2 : 0.05) : (n2 ? urge(e.carga - mios) : 0.05);
      }
      case 'smeagolL': case 'gollumS': {
        const o = idx(e, id === 'smeagolL' ? 'gollumS' : 'smeagolL');
        if (o < 0) return 0.3;
        const d = e.bazas[o] - w;                       // Sméagol quiere ir arriba; Gollum, abajo
        const f = Math.min(1, 0.5 + 0.45 * ((Math.abs(d) + 1) / R));
        return id === 'smeagolL' ? (d >= 0 ? f : 0.15) : (d <= 0 ? -f : -0.15);
      }
      case 'smeagolJ': return e.carga === null ? 0.4 : urge(e.carga + 1 - w);
      case 'gollumW': return tiene(c => conPalo(c) && valor(c) === 2) ? 1 : 0;
      case 'smeagolM': return tiene(c => conPalo(c) && valor(c) === 2) ? (cuenta(e, q, c => conPalo(c) && valor(c) === 2) < 1 ? 0.9 : -1) : 0;
      case 'mablung': return tiene(c => !(c[0] === 'F' || c[0] === 'S' || c[0] === 'A')) ? -1 : (w < 1 ? 0.7 : 0.1);
      case 'faramir': {
        if (!negra) return -0.2;      // antes de la Torre Negra las bazas no le cuentan
        let desp = 0, vis = false;
        for (const h of e.historial) { if (vis && h.ganador === q) desp++; if (h.negra) vis = true; }
        return desp >= 2 ? 0.1 : Math.min(1.15, 0.65 + 0.5 * ((2 - desp) / R));
      }
      case 'gollumE': return tiene(c => c[0] === 'H') ? 0.9 : -0.1;
      case 'samA': {
        // Debe ganar toda baza que no gane Frodo, salvo las 2 últimas.
        if (e.numBaza < e.totalBazas - 2) return 1.1;
        const f = idx(e, 'frodoP');
        return f >= 0 && w <= e.bazas[f] ? 0.9 : 0.1;
      }
      case 'frodoP': return e.numBaza === 0 ? 1 : (e.historial.some(h => h.ganador === idx(e, 'samA')) ? -1 : 0.3);
      case 'gorbag': return e.numBaza >= e.totalBazas - (e.n === 3 ? 2 : 2) ? (e.n === 4 && e.numBaza !== e.totalBazas - 2 ? -1 : 1) : -1;
      case 'shagrat': return e.numBaza === e.totalBazas - 1 ? 1 : -1;
    }
    return 0;
  }

  /* Daño colateral: que gane ESTE jugador puede arruinar el objetivo de otro personaje. */
  const COLECTA = { legolas: c => c[0] === 'F', gimli: c => c[0] === 'M', eomer: esOrco, gimlic: esOrco,
    gollumW: c => conPalo(c) && valor(c) === 2, treebeard: c => c[0] === 'F', quickbeam: c => c[0] === 'F' };
  function estorba(e, gan, cartas) {
    let pen = 0;
    const ge = idx(e, 'gollumE');
    if (ge >= 0 && gan !== ge && gan !== idx(e, 'sam') && cartas.some(c => c[0] === 'H')) pen -= 1.6;
    const fp = idx(e, 'frodoP');
    if (fp >= 0 && e.numBaza === 0 && gan !== fp) pen -= 1.6;     // Frodo necesita la primera baza
    const sa = idx(e, 'samA');
    if (sa >= 0 && e.numBaza < e.totalBazas - 2 && gan !== sa && gan !== idx(e, 'frodoP')) pen -= 1.5;
    for (let o = 0; o < e.n; o++) {
      if (o === gan) continue;
      const f = COLECTA[e.personajes[o]];
      if (!f) continue;
      const k = cartas.filter(f).length;
      if (k && quiere(e, o, cartas) > 0.5) pen -= 0.12 * k;   // se desperdicia lo que otro necesita
    }
    return pen;
  }

  /* Debe ganar bazas concretas del final: cuántas cartas altas tiene que reservar. */
  function guardaAlta(e, p) {
    const id = e.personajes[p], T = e.totalBazas;
    let meta = null;
    if (id === 'shagrat' || id === 'erkenbrand') meta = [T - 1];
    else if (id === 'gorbag') meta = e.n === 3 ? [T - 2, T - 1] : [T - 2];
    if (!meta) return 0;
    return meta.filter(x => x > e.numBaza).length;
  }

  /* Valor de una carta para su dueño (para decidir qué dar o esconder). */
  function utilidad(e, p, c) {
    const id = e.personajes[p];
    const q = quiereBase(e, p, [c]);
    if (esTorre(c)) return q > 0 ? 6 : -6;
    // Un Orco en la mano propia nunca se puede ganar: hay que jugarlo y lo gana otro.
    // Quien los necesita los quiere en la mano de los demás, así que no se los pasen.
    if (esOrco(c) || esHar(c)) return (id === 'eomer' || id === 'legolasc' || id === 'gimlic') ? (q > 0.5 ? -9 : -2.5) : -1.5;
    if (esCans(c)) return id === 'gollumA' ? 1 : -3;
    const v = rg(c);
    if (c === 'R1') return q > 0 ? 6 : -2;
    const r = id === 'saruman' || id === 'shelob' || id === 'gollumA' ? -v : (q > 0.4 ? v : (q < -0.4 ? -v : 0.1 * v));
    return r + (q > 0.4 && conPalo(c) ? 1.5 : 0);
  }

  /* ¿Conviene destapar ahora las cartas apartadas? */
  function convieneRecuperar(e, p) {
    if (!(e.metidas[p] || []).length) return false;
    if (e.personajes[p] === 'shadowfax') {
      const a = e.bazasAlGanar[p] || [];
      return e.metidas[p].length === 2 && a.includes(2) && !a.includes(0);
    }
    return false;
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
      v = quiere(e, gan, cartas) + estorba(e, gan, cartas);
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
    // Si otro personaje necesita esta baza (Frodo, la primera), abrir bajo para que pueda ganarla.
    if (prov.length === 1 && e.numBaza === 0) {
      const fp = idx(e, 'frodoP');
      if (fp >= 0 && fp !== p) afin -= rango * 0.3;
    }
    const res = guardaAlta(e, p);
    if (res > 0 && gan !== p) {
      const alt = (((e.manos && e.manos[p]) || []).map(rg)).sort((a, b) => b - a);
      const umbral = alt.length >= res ? alt[res - 1] : 0;
      afin -= (umbral > 0 && rg(c) >= umbral) ? 1.6 : rango * 0.09;
    }
    // Orcos y Haradrim: solo sirven si los gana quien los necesita.
    if ((esOrco(c) || esHar(c))) {
      for (let o = 0; o < e.n; o++) {
        if (!COLECTA[e.personajes[o]] || quiere(e, o, [c]) <= 0.5) continue;
        afin += gan === o ? 0.9 : -0.7;
        break;
      }
    }
    return v + afin;
  }

  function politica(s, rng) {
    const acs = M.accionesLegales(s);
    if (acs.length <= 1) return acs[0];
    const p = M.actor(s);
    switch (s.fase) {
      case 'jugar': {
        // Destapar las cartas apartadas cuando el objetivo lo pide (Shadowfax).
        const rec = acs.find(a => a.t === 'recuperar');
        if (rec && convieneRecuperar(s, p)) return rec;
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
        // Hasufel: la carta apartada debe valer lo mismo que las bazas que gane, así que
        // aparta un número alcanzable (cerca del reparto equitativo de bazas).
        if (s.caballo && s.caballo[p] === 'hasufel') {
          const T = s.totalBazas || s.manos[p].length;        // al apartar aún no está fijado
          let ideal = Math.max(1, Math.round(T / s.n));
          if (s.personajes[p] === 'aragorn') ideal = Math.ceil(T / 2);   // además necesita la mayoría
          ideal = Math.min(8, ideal);
          let mejor = null, max = -1e9;
          for (const ac of acs) {
            const v = valor(ac.c);
            if (!conPalo(ac.c) || v < 1) continue;
            const t = -Math.abs(v - ideal) * 3 - utilidad(s, p, ac.c) * 0.2 + rng() * 0.2;
            if (t > max) { max = t; mejor = ac; }
          }
          if (mejor) return mejor;
        }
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
    // Destapar lo apartado casi nunca conviene (y a Hasufel le cuesta el objetivo): solo cuando toca.
    if (acciones.length > 1 && !convieneRecuperar(e, yo)) acciones = acciones.filter(a => a.t !== 'recuperar');
    // «Cambiar» (caballos de Rohan) podría repetirse sin fin: solo se acepta si mejora de verdad,
    // así que nunca se deshace el cambio recién hecho.
    if (!acciones.length) return { accion: M.accionesLegales(e)[0], prob: null };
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
