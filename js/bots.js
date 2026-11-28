/* Bots cooperativos y sin trampa: solo usan su mano y la información pública (más lo que
   vieron en intercambios). Deciden simulando muchos repartos posibles de las cartas ocultas. */
(function (g) {
  const node = typeof module !== 'undefined';
  const D = node ? require('./datos.js') : g.DATOS;
  const M = node ? require('./motor.js') : g.MOTOR;
  const { PERSONAJES } = D;
  const { MAZO, valor } = M;

  const NIVEL_RONDAS = 30; // nivel intermedio: subirlo hace a los bots más fuertes
  const reloj = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function clonar(e) {
    return {
      capitulo: e.capitulo, n: e.n, finAnticipado: false,
      manos: e.manos.map(m => m.slice()), perdida: e.perdida, perdidaEn: e.perdidaEn, frodo: e.frodo,
      personajes: e.personajes.slice(), amenaza: e.amenaza.slice(), mazoAmenaza: e.mazoAmenaza.slice(),
      fase: e.fase, turno: e.turno, colaPrep: e.colaPrep.slice(),
      intercambio: e.intercambio ? { ...e.intercambio } : null,
      baza: e.baza.slice(), lider: e.lider, anillosAbiertos: e.anillosAbiertos,
      ganadas: e.ganadas.map(m => m.slice()), bazas: e.bazas.slice(),
      numBaza: e.numBaza, totalBazas: e.totalBazas, ultima: null, gildorCumple: e.gildorCumple,
      vacios: e.vacios.map(v => ({ ...v })), sabe: e.sabe.map(s => ({ ...s })), resultado: null
    };
  }

  /* Reparte las cartas que "yo" no veo, respetando lo que sé. */
  function muestrear(e, yo, rng) {
    const s = clonar(e);
    const vistas = new Set(s.manos[yo]);
    s.ganadas.forEach(m => m.forEach(c => vistas.add(c)));
    s.baza.forEach(j => vistas.add(j.c));
    if (s.perdidaEn === null) vistas.add(s.perdida);
    const fijas = Array.from({ length: s.n }, () => []);
    for (const c in e.sabe[yo]) {
      const h = e.sabe[yo][c];
      if (h !== yo && !vistas.has(c) && fijas[h].length < e.manos[h].length) { fijas[h].push(c); vistas.add(c); }
    }
    const libres = MAZO.filter(c => !vistas.has(c));
    let manos = null;
    for (let intento = 0; intento < 12 && !manos; intento++) {
      const usarVacios = intento < 11;
      const m = fijas.map(f => f.slice());
      m[yo] = s.manos[yo];
      const orden = M.barajar(libres.slice(), rng);
      const puede = (p, c) => p !== yo && m[p].length < e.manos[p].length && !(usarVacios && s.vacios[p][c[0]]);
      if (usarVacios) {
        const opciones = c => { let k = 0; for (let p = 0; p < s.n; p++) if (p !== yo && !s.vacios[p][c[0]]) k++; return k; };
        orden.sort((a, b) => opciones(a) - opciones(b));
      }
      let faltan = 0;
      for (let p = 0; p < s.n; p++) if (p !== yo) faltan += e.manos[p].length - m[p].length;
      for (const c of orden) {
        let total = 0;
        for (let p = 0; p < s.n; p++) if (puede(p, c)) total += e.manos[p].length - m[p].length;
        if (!total) continue;
        let r = rng() * total;
        for (let p = 0; p < s.n; p++) {
          if (!puede(p, c)) continue;
          r -= e.manos[p].length - m[p].length;
          if (r < 0) { m[p].push(c); faltan--; break; }
        }
      }
      if (faltan === 0) manos = m;
    }
    s.manos = manos || e.manos.map(m => m.slice());
    M.barajar(s.mazoAmenaza, rng);
    // En la simulación nadie conserva conocimiento ajeno al mío.
    return s;
  }

  /* Cuánto le sirve a un personaje tener una carta en la mano (para intercambios). */
  function utilidad(e, p, c) {
    const id = e.personajes[p], v = valor(c), s = c[0], a = e.amenaza[p];
    switch (id) {
      case 'frodo': return s === 'R' ? 3 + v * 0.6 : (v >= 7 ? 1 : 0);
      case 'bilbo': return (v - 4) * 0.8;
      case 'gandalf': return v >= 7 ? 2.5 : (v - 4) * 0.2;
      case 'merry': return v === 8 ? 2.5 : (v >= 6 ? 0.5 : (v <= 3 ? 1 : 0));
      case 'pippin': return (4 - v) * 0.9 - (c === 'R1' ? 3 : 0);
      case 'sam': {
        if (a === null) return 0;
        if (c === 'H' + a) return 10 + (a >= 6 ? 4 : 0);
        return s === 'H' ? (v > a ? 2 + v * 0.3 : 0.5) : (v - 4) * 0.2;
      }
      case 'maggot': return a === null ? 0 : (v === a ? 5 : (v - 4) * 0.4);
      case 'gildor': return s === 'F' ? 5 - v * 0.3 : (4 - v) * 0.3;
    }
    return 0;
  }

  /* Valor, para el conjunto de objetivos, de que "w" se lleve las cartas indicadas. */
  function valorBaza(e, w, cartas) {
    let t = 0;
    for (let p = 0; p < e.n; p++) {
      const id = e.personajes[p], mio = p === w, b = e.bazas[p], a = e.amenaza[p];
      switch (id) {
        case 'frodo': {
          const meta = e.n === 3 ? 4 : 2;
          if (e.ganadas[p].filter(c => c[0] === 'R').length >= meta) break;
          for (const c of cartas) if (c[0] === 'R') t += mio ? 3 : -2;
          break;
        }
        case 'bilbo': if (b < 3 && mio) t += 2.5; break;
        case 'gandalf': if (b < 1 && mio) t += 4; break;
        case 'merry': if (mio) t += b === 0 ? 4 : (b === 1 ? 0.3 : -12); break;
        case 'pippin': {
          let min = 99;
          for (let o = 0; o < e.n; o++) if (o !== p) min = Math.min(min, e.bazas[o]);
          if (mio) t += b >= min ? -5 : -1.5;
          else if (e.bazas[w] < b) t += 3;
          else if (e.bazas[w] === min) t += 1;
          break;
        }
        case 'sam':
          if (a !== null && cartas.indexOf('H' + a) >= 0) t += mio ? 12 : -12;
          break;
        case 'maggot':
          if (a !== null && e.ganadas[p].filter(c => valor(c) === a).length < 2)
            for (const c of cartas) if (valor(c) === a) t += mio ? 5 : -2;
          break;
      }
    }
    return t;
  }

  function quiereBazas(e, p) {
    const b = e.bazas[p];
    switch (e.personajes[p]) {
      case 'bilbo': return b < 3 ? 1 : 0;
      case 'gandalf': return b < 1 ? 0.7 : 0;
      case 'merry': return b === 0 ? 0.6 : -1;
      case 'pippin': return -1;
      case 'frodo': case 'sam': case 'maggot': return 0.5;
    }
    return -0.3;
  }

  function puntajeJugada(e, p, ac) {
    const prueba = e.baza.concat([{ p, c: ac.c, ganar: ac.ganar }]);
    const w = M.ganadorBaza(prueba);
    const ultimo = prueba.length === e.n;
    const cartas = prueba.map(j => j.c);
    let t = valorBaza(e, w, cartas) * (ultimo || ac.ganar ? 1 : 0.6);
    const v = valor(ac.c);
    const q = quiereBazas(e, p);
    if (w !== p) t -= q * v * 0.2;
    else if (!ultimo) t += q * v * 0.1;
    const restantes = e.totalBazas - e.numBaza;
    if (e.personajes[p] === 'gildor') {
      const bosques = e.manos[p].filter(c => c[0] === 'F').length;
      if (restantes === 1) t += ac.c[0] === 'F' ? 20 : -20;
      else if (ac.c[0] === 'F') t -= bosques === 1 ? 15 : 1.5;
    }
    if (ac.c === 'R1') t -= ac.ganar ? Math.min(2, restantes * 0.25) : 0;
    return t;
  }

  function politica(e, rng) {
    const p = M.actor(e);
    const acciones = M.accionesLegales(e);
    if (acciones.length === 1) return acciones[0];
    if (e.fase === 'elegir') return acciones[Math.floor(rng() * acciones.length)];
    if (e.fase === 'jugar' && rng() < 0.06) return acciones[Math.floor(rng() * acciones.length)];
    let mejor = null, max = -1e9;
    for (const ac of acciones) {
      let t;
      if (ac.t === 'jugar') t = puntajeJugada(e, p, ac) + rng() * 1.2;
      else {
        const otro = ac.t === 'dar' ? ac.a : e.intercambio.de;
        t = utilidad(e, otro, ac.c) - utilidad(e, p, ac.c) + rng() * 1.5;
      }
      if (t > max) { max = t; mejor = ac; }
    }
    return mejor;
  }

  /* Juega la ronda simulada hasta el final. 1 = todos cumplen. */
  function desenlace(s, rng) {
    let vueltas = 0;
    while (s.fase !== 'fin' && vueltas++ < 200) {
      M.aplicar(s, politica(s, rng));
      if (s.fase === 'jugar' && s.baza.length === 0) {
        for (let p = 0; p < s.n; p++) if (M.estadoObjetivo(s, p) === 'fallo') return parcial(s);
      }
    }
    return s.resultado && s.resultado.victoria ? 1 : parcial(s);
  }

  // Desempate cuando se pierde: premia haber avanzado más y fallar menos objetivos.
  function parcial(s) {
    let sin = 0;
    for (let p = 0; p < s.n; p++) if (M.estadoObjetivo(s, p) !== 'fallo') sin++;
    return 0.08 * (sin / s.n) + 0.04 * (s.numBaza / s.totalBazas);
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
      // Descarta las opciones claramente peores para simular más las mejores.
      if (rondas === corte && activas.length > 4) {
        activas.sort((a, b) => suma[b] - suma[a]);
        activas = activas.slice(0, Math.max(4, Math.ceil(activas.length / 2)));
        corte *= 2;
      }
    }
    let mejor = activas[0], max = -1e9;
    for (const i of activas) {
      let t = suma[i] / rondas;
      if (acciones[i].t === 'jugar') t += puntajeJugada(e, yo, acciones[i]) * 0.0004;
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

  const BOTS = { decidir, muestrear, politica, clonar, generador };
  if (node) module.exports = BOTS; else g.BOTS = BOTS;
})(typeof window !== 'undefined' ? window : globalThis);
