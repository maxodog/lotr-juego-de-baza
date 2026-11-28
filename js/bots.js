/* Bots cooperativos y sin trampa: solo usan su mano y la información pública (más lo que
   vieron en intercambios). Deciden simulando muchos repartos posibles de lo que no ven. */
(function (g) {
  const node = typeof module !== 'undefined';
  const M = node ? require('./motor.js') : g.MOTOR;
  const { valor } = M;

  const NIVEL_RONDAS = 30; // nivel intermedio: subirlo hace a los bots más fuertes
  const reloj = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function copia(x) {
    if (Array.isArray(x)) return x.map(copia);
    if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = copia(x[k]); return o; }
    return x;
  }
  function clonar(e) {
    const s = copia(e);
    s.finAnticipado = false;
    s.eventosIniciales = null;
    return s;
  }

  /* Reparte lo que "yo" no veo (manos ajenas, mazos ocultos, Amenazas secretas). */
  function muestrear(e, yo, rng) {
    const s = clonar(e);
    const n = s.n;
    const conocidas = new Set(s.manos[yo]);
    const marcar = c => { if (c) conocidas.add(c); };
    s.ganadas.forEach(m => m.forEach(marcar));
    s.descarte.forEach(marcar); s.descarteBalrog.forEach(marcar); s.perdidas.forEach(marcar);
    s.balrogs.forEach(marcar); marcar(s.revelada);
    s.apartada.forEach(marcar); s.adelantada.forEach(marcar); marcar(s.guardada[yo]);
    const ocultaBaza = s.baza.find(j => j.oculta && j.p !== yo);
    s.baza.forEach(j => { if (j !== ocultaBaza) marcar(j.c); });
    const fijas = Array.from({ length: n }, () => []);
    for (let q = 0; q < n; q++) if (q !== yo && s.abierta[q]) { fijas[q] = s.manos[q].slice(); fijas[q].forEach(marcar); }
    for (const c in e.sabe[yo]) {
      const h = e.sabe[yo][c];
      if (h !== yo && !conocidas.has(c) && !s.abierta[h] && fijas[h].length < s.manos[h].length && s.manos[h].includes(c)) {
        fijas[h].push(c); conocidas.add(c);
      }
    }
    const libres = s.mazoRonda.filter(c => !conocidas.has(c));
    // Huecos a rellenar con sus restricciones.
    const huecos = [];
    const sinPalo = c => !(s.evento === 'bosque' && c[0] === 'F') && !(s.evento === 'puente' && (c[0] === 'S' || c[0] === 'B'));
    for (let q = 0; q < n; q++) {
      if (q === yo || s.abierta[q]) continue;
      const k = s.manos[q].length - fijas[q].length;
      if (k > 0) huecos.push({ tipo: 'mano', q, k, ok: (c, rel) => sinPalo(c) && (rel || !s.vacios[q][c[0]]) });
      if (s.guardada[q]) huecos.push({ tipo: 'guardada', q, k: 1, ok: sinPalo });
    }
    if (ocultaBaza) huecos.push({ tipo: 'baza', k: 1, ok: c => c[0] === ocultaBaza.c[0] });
    if (s.pilas.tumulo.length) huecos.push({ tipo: 'tumulo', k: s.pilas.tumulo.length, ok: c => c[0] !== 'R' });
    if (s.pilas.bosque.length) huecos.push({ tipo: 'bosque', k: s.pilas.bosque.length, ok: c => c[0] === 'F' });
    if (s.pilas.balrog.length) huecos.push({ tipo: 'balrog', k: s.pilas.balrog.length, ok: c => c[0] === 'S' || c[0] === 'B' });

    let asignado = null;
    for (let intento = 0; intento < 12 && !asignado; intento++) {
      const rel = intento >= 10;
      const llenos = huecos.map(() => []);
      const orden = M.barajar(libres.slice(), rng);
      const opciones = c => huecos.reduce((t, h) => t + (h.ok(c, rel) ? 1 : 0), 0);
      orden.sort((a, b) => opciones(a) - opciones(b));
      let ok = true;
      for (const c of orden) {
        let total = 0;
        huecos.forEach((h, i) => { if (h.ok(c, rel)) total += h.k - llenos[i].length; });
        if (!total) { ok = false; break; }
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
        else if (h.tipo === 'guardada') s.guardada[h.q] = cs[0];
        else if (h.tipo === 'baza') ocultaBaza && (s.baza.find(j => j.p === ocultaBaza.p).c = cs[0]);
        else s.pilas[h.tipo] = cs;
      });
    }
    // Amenazas secretas de otros.
    const secretas = [];
    for (let q = 0; q < n; q++) if (q !== yo && s.oculta[q] && s.amenaza[q] !== null && M.estadoObjetivo(e, q) !== 'hecho') secretas.push(q);
    if (secretas.length) {
      const pozo = M.barajar(s.mazoAmenaza.concat(secretas.map(q => s.amenaza[q])), rng);
      for (const q of secretas) {
        s.amenaza[q] = pozo.shift();
        if (s.rango[q]) s.rango[q] = null;
        if (s.personajes[q] === 'strider' && s.modo[q]) s.modo[q] = rng() < 0.5 ? 'mas' : 'menos';
      }
      s.mazoAmenaza = pozo;
    }
    M.barajar(s.mazoAmenaza, rng);
    return s;
  }

  /* Qué busca cada personaje (para las heurísticas rápidas de las simulaciones). */
  function perfil(e, p) {
    const id = e.personajes[p], v = e.amenaza[p];
    const P = { rango: null, menos: false, cartas: [], palo: null, conPalo: null, rangos: null, evita: null };
    const esp = palos => { if (v !== null) P.cartas = palos.map(s => s + v); };
    switch (id) {
      case 'frodo': P.palo = 'R'; break;
      case 'bilbo': P.rango = [3, 99]; break;
      case 'bilbob': P.rango = [3, 99]; P.evita = c => c === 'R1'; break;
      case 'gandalf':
        P.rango = [1, 99];
        if (e.evento === 'saruman') { P.rangos = true; }
        if (e.evento === 'puertas') P.puertas = true;
        break;
      case 'merry': P.rango = [1, 2]; break;
      case 'merry_c': P.rango = [2, 2]; break;
      case 'fatty': case 'bill': P.rango = [1, 1]; break;
      case 'aragorn': case 'aragorn_c': if (v !== null) P.rango = e.rango[p] || [v, v]; break;
      case 'strider': if (v !== null && e.modo[p]) P.rango = e.modo[p] === 'mas' ? [v + 1, 99] : [0, v - 1]; break;
      case 'pippin': P.menos = true; break;
      case 'pippin_c': P.rango = [0, 0]; P.cero = true; break;
      case 'goldberry': P.rango = [3, 3]; P.racha = true; break;
      case 'underhill': P.rango = [1, 99]; P.anillo = true; break;
      case 'barliman': P.final3 = true; break;
      case 'boromir': P.ultima = true; P.evita = c => c === 'R1'; break;
      case 'boromir_c': P.ultima = true; P.evita = c => c[0] === 'R'; break;
      case 'sam': esp(['H']); break;
      case 'sam_c': esp(['H', 'S']); break;
      case 'gimli': if (e.evento === 'tumba') P.palo = 'M'; else esp(['M']); break;
      case 'legolas': case 'haldir': case 'orophin': esp(['F']); break;
      case 'legolas_c': esp(['F', 'S']); break;
      case 'gimli_c': esp(['M', 'S']); break;
      case 'maggot': P.valor = v; break;
      case 'glorfindel': P.palo = 'S'; P.todo = true; break;
      case 'gloin': P.palo = 'M'; break;
      case 'arwen': P.palo = 'F'; break;
      case 'elrond': P.elrond = true; break;
      case 'radagast': P.conPalo = 'F'; break;
      case 'shadowfax': P.conPalo = 'H'; break;
      case 'gwaihir': P.conPalo = 'M'; break;
      case 'celeborn': P.celeborn = true; break;
      case 'galadriel': P.medio = true; break;
      case 'tom': P.tom = true; break;
    }
    if (e.jinete[p] === 'aliento') { const ev0 = P.evita; P.evita = c => valor(c) === 8 || (ev0 ? ev0(c) : false); }
    return P;
  }

  /* Cuánto le sirve a un personaje tener una carta en la mano (para intercambios). */
  function utilidad(e, p, c) {
    const id = e.personajes[p], P = perfil(e, p), v = valor(c), s = c[0], b = e.bazas[p];
    let u = 0;
    if (P.rango) {
      if (b < P.rango[0]) u += (v - 4) * 0.7;
      else if (b >= P.rango[1]) u += (4 - v) * 0.8;
      if (P.rango[1] <= 2) u += v === 8 && P.rango[0] >= 1 ? 1.5 : 0;
    }
    if (P.menos || P.cero) u += (4 - v) * 0.9 - (c === 'R1' ? 2 : 0);
    if (P.cartas.includes(c)) u += 10;
    else if (P.cartas.some(x => x[0] === s && +x.slice(1) < v)) u += 2 + v * 0.2;
    if (P.palo && s === P.palo) u += P.palo === 'R' ? 3 + v * 0.6 : 1.5 + v * 0.3;
    if (P.conPalo && s === P.conPalo) u += 1 + v * 0.2;
    if (P.valor && v === P.valor) u += 5;
    if (P.evita && P.evita(c)) u -= 1;
    if (id === 'gildor') u += s === 'F' ? 5 - v * 0.3 : (4 - v) * 0.3;
    if (!P.rango && !P.menos && !P.cero) u += (v - 4) * 0.15;
    return u;
  }

  function racha(e, p) {
    const h = e.historial[e.historial.length - 1];
    return h && h.ganador === p;
  }

  /* Valor, para el conjunto de objetivos, de que "w" se lleve las cartas indicadas. */
  function valorBaza(e, w, cartas) {
    let t = 0;
    const T = e.totalBazas, numero = e.numBaza + 1;
    for (let p = 0; p < e.n; p++) {
      const id = e.personajes[p];
      if (!id) continue;
      const P = perfil(e, p), mio = p === w, b = e.bazas[p];
      if (P.rango && !P.racha && !P.anillo) {
        if (mio) t += b < P.rango[0] ? 3 : (b >= P.rango[1] ? -12 : 0.3);
      }
      if (P.racha && mio) {
        if (b >= 3 || (b > 0 && !racha(e, p))) t -= 12;
        else t += b > 0 ? 5 : 1.5;
      } else if (P.racha && b > 0 && b < 3 && racha(e, p)) t -= 6;
      if (P.anillo && mio) t += !cartas.some(c => c[0] === 'R') ? -12 : (b === 0 ? 4 : 0.5);
      if (P.menos) {
        let min = 99;
        for (let o = 0; o < e.n; o++) if (o !== p) min = Math.min(min, e.bazas[o]);
        if (mio) t += b >= min ? -5 : -1.5;
        else if (e.bazas[w] < b) t += 3;
        else if (e.bazas[w] === min) t += 1;
      }
      if (P.cero && !mio && e.bazas[w] === 0) t += 3;
      if (P.final3 && numero > T - 3 && !e.historial.some(h => h.ganador === p && h.numero > T - 3)) t += mio ? 6 : 0;
      if (P.ultima && numero === T) t += mio ? 12 : -12;
      if (P.evita && mio && cartas.some(P.evita)) t -= 15;
      for (const c of cartas) {
        if (P.cartas.includes(c) && !e.ganadas[p].includes(c)) t += mio ? 12 : -12;
        if (P.valor && valor(c) === P.valor) t += mio ? 5 : -2;
        if (P.palo && c[0] === P.palo) {
          if (P.todo) t += mio ? 4 : -10;
          else if (P.palo === 'R') {
            const meta = e.n === 3 ? 4 : 2;
            if (e.ganadas[p].filter(x => x[0] === 'R').length < meta) t += mio || e.personajes[w] === 'sam_c' ? 3 : -2;
          } else t += mio ? 1.5 : -1;
        }
        if (P.rangos && !e.ganadas[p].some(x => valor(x) === valor(c))) t += mio ? 2 : -1.5;
        if (P.puertas && 'HMF'.includes(c[0]) && !e.ganadas[p].some(x => x[0] === c[0])) t += mio ? 2 : -1;
        if (P.celeborn && e.ganadas[p].some(x => valor(x) === valor(c))) t += mio ? 1.5 : -1;
        if (P.tom && mio && e.manos[p].some(x => x[0] === c[0])) t += 0.5;
      }
      if (P.conPalo && mio && cartas.some(c => c[0] === P.conPalo)) {
        const k = e.historial.filter(h => h.ganador === p && h.cartas.some(j => j.c[0] === P.conPalo)).length;
        if (k < 2) t += 4;
      }
      if (P.elrond && cartas.some(c => c[0] === 'R')) {
        if (!e.ganadas[w].some(c => c[0] === 'R')) t += 3;
        else t -= cartas.filter(c => c[0] === 'R').length;
      }
      if (P.medio && mio) {
        const otros = e.bazas.filter((_, q) => q !== p);
        t += b >= Math.max(...otros) ? -4 : (b <= Math.min(...otros) ? 2 : 0);
      }
    }
    return t;
  }

  function quiereBazas(e, p) {
    const P = perfil(e, p), b = e.bazas[p];
    if (P.menos || P.cero) return -1;
    if (P.rango) return b < P.rango[0] ? 1 : (b >= P.rango[1] ? -1 : 0);
    if (P.palo || P.cartas.length || P.conPalo || P.valor) return 0.5;
    return -0.3;
  }

  function puntajeJugada(e, p, ac) {
    if (ac.t !== 'jugar') return -0.5;
    const prueba = e.baza.concat([{ p, c: ac.c, ganar: ac.ganar }]);
    const w = M.ganadorBaza(prueba, e);
    let quedan = 0;
    for (let q = 0; q < e.n; q++) if (q !== p && M.participa(e, q) && !e.baza.some(j => j.p === q)) quedan++;
    const ultimo = quedan === 0;
    const cartas = prueba.map(j => j.c);
    let t = valorBaza(e, w, cartas) * (ultimo || ac.ganar ? 1 : 0.6);
    const v = valor(ac.c);
    const q = quiereBazas(e, p);
    if (w !== p) t -= q * v * 0.2;
    else if (!ultimo) t += q * v * 0.1;
    const restantes = e.cuota[p] - e.part[p];
    if (e.personajes[p] === 'gildor') {
      const bosques = e.manos[p].filter(c => c[0] === 'F').length;
      if (restantes === 1) t += ac.c[0] === 'F' ? 20 : -20;
      else if (ac.c[0] === 'F') t -= bosques === 1 ? 15 : 1.5;
    }
    if (ac.c === 'R1') t -= ac.ganar ? Math.min(2, restantes * 0.25) : 0;
    return t;
  }

  function estimarBazas(e, p) {
    return e.manos[p].filter(c => valor(c) >= 7 || c === 'R1').length;
  }

  function politica(e, rng) {
    const p = M.actor(e);
    const acciones = M.accionesLegales(e);
    if (acciones.length === 1) return acciones[0];
    const azar = () => acciones[Math.floor(rng() * acciones.length)];
    switch (e.fase) {
      case 'grupo': case 'elegir': case 'lider': return azar();
      case 'repetir': return acciones[rng() < 0.3 ? 1 : 0];
      case 'modo': return { t: 'modo', m: estimarBazas(e, p) > (e.amenaza[p] || 2) ? 'mas' : 'menos' };
      case 'valor': {
        const est = estimarBazas(e, p);
        let mejor = acciones[0];
        for (const a of acciones) if (Math.abs(a.v - est) < Math.abs(mejor.v - est)) mejor = a;
        return rng() < 0.2 ? azar() : mejor;
      }
      case 'apartar': case 'primera': case 'guardar': return azar();
    }
    if (e.fase === 'jugar') {
      const jug = acciones.filter(a => a.t === 'jugar');
      if (acciones.length > jug.length && rng() < 0.08) return { t: 'recuperar' };
      if (rng() < 0.06) return jug[Math.floor(rng() * jug.length)];
      let mejor = null, max = -1e9;
      for (const ac of jug) {
        const t = puntajeJugada(e, p, ac) + rng() * 1.2;
        if (t > max) { max = t; mejor = ac; }
      }
      return mejor;
    }
    let mejor = null, max = -1e9;
    for (const ac of acciones) {
      const otro = ac.t === 'dar' ? ac.a : e.tarea.a;
      const ganaOtro = otro === -1 ? 0 : utilidad(e, otro, ac.c);
      const t = ganaOtro - utilidad(e, p, ac.c) + rng() * 1.5;
      if (t > max) { max = t; mejor = ac; }
    }
    return mejor;
  }

  /* Juega la ronda simulada hasta el final. 1 = todos cumplen. */
  function desenlace(s, rng) {
    let vueltas = 0;
    const margen = M.mithrilDisponible(s) ? 1 : 0;
    while (s.fase !== 'fin' && vueltas++ < 400) {
      M.aplicar(s, politica(s, rng));
      if (s.fase === 'jugar' && s.baza.length === 0) {
        let f = 0;
        for (let p = 0; p < s.n; p++) if (M.estadoObjetivo(s, p) === 'fallo') f++;
        if (f > margen) return parcial(s);
      }
    }
    return s.resultado && s.resultado.victoria ? 1 : parcial(s);
  }

  // Desempate cuando se pierde: premia haber avanzado más y fallar menos objetivos.
  function parcial(s) {
    if (!s.cuota) return 0;
    let sin = 0;
    for (let p = 0; p < s.n; p++) if (M.estadoObjetivo(s, p) !== 'fallo') sin++;
    return 0.08 * (sin / s.n) + 0.04 * (s.numBaza / Math.max(1, s.totalBazas));
  }

  /* Devuelve { accion, prob } donde prob es el éxito estimado en las simulaciones. */
  function decidir(e, opciones = {}) {
    const rng = opciones.rng || Math.random;
    const yo = M.actor(e);
    const acciones = M.accionesLegales(e);
    if (acciones.length === 1) return { accion: acciones[0], prob: null };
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
    const cap = e.progreso;
    let mejor = activas[0], max = -1e9;
    for (const i of activas) {
      let t = suma[i] / rondas;
      const ac = acciones[i];
      if (ac.t === 'jugar') t += puntajeJugada(e, yo, ac) * 0.0004;
      if (ac.t === 'elegir' && cap && !cap.completados.includes(ac.id)) t += 0.15;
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

  const BOTS = { decidir, muestrear, politica, clonar, generador, NIVEL_RONDAS };
  if (node) module.exports = BOTS; else g.BOTS = BOTS;
})(typeof window !== 'undefined' ? window : globalThis);
