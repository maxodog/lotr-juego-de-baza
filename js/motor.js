/* Motor de reglas. Sin interfaz: el estado es un objeto plano (sirve luego para Firebase).
   Asientos 0..n-1 en sentido horario (el asiento i+1 está a la izquierda de i). */
(function (g) {
  const D = typeof module !== 'undefined' ? require('./datos.js') : g.DATOS;
  const { PERSONAJES, CAPITULOS, PALOS } = D;

  const MAZO = [];
  for (const p of Object.keys(PALOS)) for (let v = 1; v <= PALOS[p].max; v++) MAZO.push(p + v);
  const palo = c => c[0];
  const valor = c => +c.slice(1);

  function barajar(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function nuevaRonda({ capitulo, jugadores, finAnticipado = false }, rng = Math.random) {
    const cap = CAPITULOS[capitulo - 1];
    const n = jugadores;
    if (!cap || (n !== 3 && n !== 4)) throw new Error('Capítulo o número de jugadores no válido');
    const mazo = barajar(MAZO.slice(), rng);
    let perdida = mazo.shift();
    if (perdida === 'R1') { perdida = mazo.shift(); mazo.splice(Math.floor(rng() * (mazo.length + 1)), 0, 'R1'); }
    const porMano = 36 / n;
    const manos = [];
    for (let i = 0; i < n; i++) manos.push(mazo.slice(i * porMano, (i + 1) * porMano));
    const frodo = manos.findIndex(m => m.includes('R1'));
    const e = {
      capitulo, n, finAnticipado, manos, perdida, perdidaEn: null, frodo,
      personajes: Array(n).fill(null), amenaza: Array(n).fill(null),
      mazoAmenaza: cap.amenaza ? barajar([1, 2, 3, 4], rng) : [],
      fase: 'elegir', turno: (frodo + 1) % n,
      colaPrep: [], intercambio: null,
      baza: [], lider: frodo, anillosAbiertos: false,
      ganadas: Array.from({ length: n }, () => []), bazas: Array(n).fill(0),
      numBaza: 0, totalBazas: porMano, ultima: null, gildorCumple: false,
      vacios: Array.from({ length: n }, () => ({})),
      sabe: Array.from({ length: n }, () => ({ R1: frodo })),
      resultado: null
    };
    e.personajes[frodo] = 'frodo';
    return e;
  }

  const asientoDe = (e, id) => e.personajes.indexOf(id);

  function personajesElegibles(e) {
    const cap = CAPITULOS[e.capitulo - 1];
    const libres = cap.personajes.filter(p => !e.personajes.includes(p));
    const sinElegir = e.personajes.filter(p => p === null).length;
    const obligados = libres.filter(p => cap.obligatorios.includes(p));
    return obligados.length >= sinElegir ? obligados : libres;
  }

  function actor(e) {
    if (e.fase === 'elegir' || e.fase === 'jugar') return e.turno;
    if (e.fase === 'dar') return e.intercambio.de;
    if (e.fase === 'devolver') return e.intercambio.a;
    return null;
  }

  function cartasJugables(e, p) {
    const mano = e.manos[p];
    if (!e.baza.length) {
      if (e.anillosAbiertos) return mano.slice();
      const sin = mano.filter(c => c[0] !== 'R');
      return sin.length ? sin : mano.slice();
    }
    const s = e.baza[0].c[0];
    const sigue = mano.filter(c => c[0] === s);
    return sigue.length ? sigue : mano.slice();
  }

  const cartasPasables = (e, p) => e.manos[p].filter(c => c !== 'R1');

  function accionesLegales(e) {
    const p = actor(e);
    if (e.fase === 'elegir') return personajesElegibles(e).map(id => ({ t: 'elegir', id }));
    if (e.fase === 'dar') {
      const out = [];
      for (const a of e.intercambio.destinos) for (const c of cartasPasables(e, p)) out.push({ t: 'dar', a, c });
      return out;
    }
    if (e.fase === 'devolver') return cartasPasables(e, p).map(c => ({ t: 'devolver', c }));
    if (e.fase === 'jugar') {
      const out = [];
      for (const c of cartasJugables(e, p)) {
        if (c === 'R1') out.push({ t: 'jugar', c, ganar: true });
        out.push({ t: 'jugar', c, ganar: false });
      }
      return out;
    }
    return [];
  }

  function moverCarta(e, c, de, a) {
    e.manos[de].splice(e.manos[de].indexOf(c), 1);
    e.manos[a].push(c);
    // Quienes no participan dejan de saber dónde están las cartas de esos dos jugadores.
    for (let o = 0; o < e.n; o++) {
      if (o === de || o === a) continue;
      for (const k in e.sabe[o]) if (k !== 'R1' && (e.sabe[o][k] === de || e.sabe[o][k] === a)) delete e.sabe[o][k];
    }
    e.sabe[de][c] = a;
    e.sabe[a][c] = a;
    if (c === e.perdida) e.perdidaEn = a;
  }

  /* Avanza la preparación automática hasta que alguien deba decidir o empiece el juego. */
  function avanzarPreparacion(e, ev) {
    while (e.colaPrep.length) {
      const paso = e.colaPrep.shift();
      const p = paso.p, id = e.personajes[p];
      if (paso.tipo === 'perdida') {
        e.manos[p].push(e.perdida);
        e.perdidaEn = p;
        for (let o = 0; o < e.n; o++) e.sabe[o][e.perdida] = p;
        ev.push({ t: 'tomaPerdida', p, c: e.perdida });
      } else if (paso.tipo === 'amenaza') {
        let v = e.mazoAmenaza.shift();
        // Si la carta perdida coincide con el valor y el palo que exige el objetivo, se roba otra.
        while (valor(e.perdida) === v && (id === 'maggot' || (id === 'sam' && palo(e.perdida) === 'H'))) {
          e.mazoAmenaza.push(v);
          ev.push({ t: 'amenazaRepetida', p, v });
          v = e.mazoAmenaza.shift();
        }
        e.amenaza[p] = v;
        ev.push({ t: 'amenaza', p, v });
      } else if (paso.tipo === 'intercambio') {
        const destinos = PERSONAJES[id].intercambia.map(x => asientoDe(e, x)).filter(a => a >= 0);
        if (!destinos.length) { ev.push({ t: 'sinIntercambio', p }); continue; }
        e.fase = 'dar';
        e.intercambio = { de: p, destinos, a: null };
        return;
      }
    }
    e.fase = 'jugar';
    e.intercambio = null;
    e.turno = e.lider = e.frodo;
    ev.push({ t: 'comienzo' });
    revisarFinAnticipado(e, ev);
  }

  function armarPreparacion(e) {
    for (let k = 1; k <= e.n; k++) {
      const p = (e.frodo + k) % e.n, id = e.personajes[p];
      if (id === 'gandalf') e.colaPrep.push({ tipo: 'perdida', p });
      if (PERSONAJES[id].amenaza) e.colaPrep.push({ tipo: 'amenaza', p });
      if (PERSONAJES[id].intercambia.length) e.colaPrep.push({ tipo: 'intercambio', p });
    }
  }

  function ganadorBaza(baza) {
    const unico = baza.find(j => j.c === 'R1' && j.ganar);
    if (unico) return unico.p;
    const s = baza[0].c[0];
    let mejor = baza[0];
    for (const j of baza) if (j.c[0] === s && valor(j.c) > valor(mejor.c)) mejor = j;
    return mejor.p;
  }

  /* Estado del objetivo: 'hecho' (ya no puede fallar), 'fallo' (imposible) o 'abierto'.
     Con soloPublico no se usa información oculta de la mano. */
  function estadoObjetivo(e, p, soloPublico = false) {
    const id = e.personajes[p];
    if (!id) return 'abierto';
    const R = e.totalBazas - e.numBaza;
    const fin = R === 0 && e.fase !== 'elegir';
    const w = e.bazas[p];
    const mias = e.ganadas[p];
    const enJuego = c => !(c === e.perdida && e.perdidaEn === null) && !e.ganadas.some(g => g.includes(c));
    const cerrar = ok => ok ? 'hecho' : 'fallo';

    switch (id) {
      case 'frodo': {
        const meta = e.n === 3 ? 4 : 2;
        const tengo = mias.filter(c => c[0] === 'R').length;
        if (tengo >= meta) return 'hecho';
        const quedan = MAZO.filter(c => c[0] === 'R' && enJuego(c)).length;
        return fin || tengo + quedan < meta ? 'fallo' : 'abierto';
      }
      case 'bilbo': return w >= 3 ? 'hecho' : (w + R < 3 ? 'fallo' : 'abierto');
      case 'gandalf': return w >= 1 ? 'hecho' : (R === 0 ? 'fallo' : 'abierto');
      case 'merry':
        if (w > 2 || w + R < 1) return 'fallo';
        return fin ? cerrar(w >= 1) : 'abierto';
      case 'pippin': {
        const otros = e.bazas.filter((_, i) => i !== p);
        if (otros.reduce((s, o) => s + Math.max(0, w - o), 0) > R) return 'fallo';
        return w + R <= Math.min(...otros) ? 'hecho' : 'abierto';
      }
      case 'sam': {
        if (e.amenaza[p] === null) return 'abierto';
        const meta = 'H' + e.amenaza[p];
        if (mias.includes(meta)) return 'hecho';
        return fin || !enJuego(meta) ? 'fallo' : 'abierto';
      }
      case 'maggot': {
        const v = e.amenaza[p];
        if (v === null) return 'abierto';
        const tengo = mias.filter(c => valor(c) === v).length;
        if (tengo >= 2) return 'hecho';
        const quedan = MAZO.filter(c => valor(c) === v && enJuego(c)).length;
        return fin || tengo + quedan < 2 ? 'fallo' : 'abierto';
      }
      case 'gildor': {
        if (fin) return cerrar(e.gildorCumple);
        if (soloPublico || (e.fase !== 'jugar' && e.fase !== 'fin')) return 'abierto';
        const jugo = e.baza.find(j => j.p === p);
        if (R === 1 && jugo) return cerrar(jugo.c[0] === 'F');
        const bosques = e.manos[p].filter(c => c[0] === 'F').length;
        if (!bosques) return 'fallo';
        return bosques === e.manos[p].length ? 'hecho' : 'abierto';
      }
    }
    return 'abierto';
  }

  function terminar(e, ev, anticipado) {
    const cumplidos = e.personajes.map((_, p) => estadoObjetivo(e, p) === 'hecho');
    e.resultado = { victoria: cumplidos.every(Boolean), cumplidos, anticipado };
    e.fase = 'fin';
    ev.push({ t: 'fin' });
  }

  function revisarFinAnticipado(e, ev) {
    if (!e.finAnticipado || e.numBaza === e.totalBazas) return;
    const est = e.personajes.map((_, p) => estadoObjetivo(e, p));
    if (est.includes('fallo') || est.every(x => x === 'hecho')) terminar(e, ev, true);
  }

  /* Aplica una acción (se asume legal) y devuelve los eventos ocurridos. */
  function aplicar(e, ac) {
    const ev = [];
    const p = actor(e);
    if (ac.t === 'elegir') {
      e.personajes[p] = ac.id;
      ev.push({ t: 'elegir', p, id: ac.id });
      if (e.personajes.includes(null)) e.turno = (p + 1) % e.n;
      else { armarPreparacion(e); avanzarPreparacion(e, ev); }
    } else if (ac.t === 'dar') {
      moverCarta(e, ac.c, p, ac.a);
      e.intercambio.a = ac.a;
      e.intercambio.recibida = ac.c;
      e.fase = 'devolver';
      ev.push({ t: 'dar', de: p, a: ac.a, c: ac.c });
    } else if (ac.t === 'devolver') {
      const de = e.intercambio.de;
      moverCarta(e, ac.c, p, de);
      ev.push({ t: 'devolver', de: p, a: de, c: ac.c });
      avanzarPreparacion(e, ev);
    } else if (ac.t === 'jugar') {
      if (e.baza.length && ac.c[0] !== e.baza[0].c[0]) e.vacios[p][e.baza[0].c[0]] = true;
      e.manos[p].splice(e.manos[p].indexOf(ac.c), 1);
      for (const s of e.sabe) delete s[ac.c];
      e.baza.push({ p, c: ac.c, ganar: !!ac.ganar });
      if (ac.c[0] === 'R') e.anillosAbiertos = true;
      ev.push({ t: 'jugar', p, c: ac.c, ganar: !!ac.ganar });
      if (e.baza.length < e.n) { e.turno = (p + 1) % e.n; return ev; }
      const gan = ganadorBaza(e.baza);
      if (e.numBaza === e.totalBazas - 1) {
        const g2 = asientoDe(e, 'gildor');
        if (g2 >= 0) e.gildorCumple = e.baza.find(j => j.p === g2).c[0] === 'F';
      }
      for (const j of e.baza) e.ganadas[gan].push(j.c);
      e.bazas[gan]++;
      e.numBaza++;
      e.ultima = { cartas: e.baza, ganador: gan, numero: e.numBaza };
      e.baza = [];
      e.turno = e.lider = gan;
      ev.push({ t: 'baza', p: gan, cartas: e.ultima.cartas, numero: e.numBaza });
      if (e.numBaza === e.totalBazas) terminar(e, ev, false);
      else revisarFinAnticipado(e, ev);
    }
    return ev;
  }

  const MOTOR = { MAZO, palo, valor, barajar, nuevaRonda, actor, accionesLegales, aplicar, cartasJugables,
    cartasPasables, personajesElegibles, estadoObjetivo, ganadorBaza, asientoDe };
  if (typeof module !== 'undefined') module.exports = MOTOR; else g.MOTOR = MOTOR;
})(typeof window !== 'undefined' ? window : globalThis);
