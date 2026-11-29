/* Motor de reglas. Sin interfaz: el estado es un objeto plano (serializable, sirve para Firebase).
   Asientos 0..n-1 en sentido horario (el asiento i+1 está a la izquierda de i). */
(function (g) {
  const D = typeof module !== 'undefined' ? require('./datos.js') : g.DATOS;
  const { PERSONAJES, CAPITULOS } = D;

  const BASE = [];
  for (const p of ['H', 'M', 'F', 'S']) for (let v = 1; v <= 8; v++) BASE.push(p + v);
  for (let v = 1; v <= 5; v++) BASE.push('R' + v);
  const MAZO = BASE.concat(['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'F9', 'B5']);
  const palo = c => c[0];
  const valor = c => +c.slice(1);
  const TODAS = (pre, k) => Array.from({ length: k }, (_, i) => pre + (i + 1));

  function barajar(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const quitar = (arr, c) => { const i = arr.indexOf(c); if (i >= 0) arr.splice(i, 1); return i >= 0; };

  /* ---------- Capítulo, progreso y eventos ---------- */
  const progresoVacio = () => ({ completados: [], eventos: [], grupos: [], mithril: false, rondas: 0 });

  function requeridos(cap) {
    if (cap.grupos) return [];
    return cap.personajes.filter(x => !cap.noRequeridos.includes(x));
  }

  function eventosDisponibles(capitulo, progreso, n) {
    const cap = CAPITULOS[capitulo - 1];
    if (cap.evento !== 'moria') return [];
    const pr = progreso || progresoVacio();
    const out = [];
    if (!pr.eventos.includes('puertas')) out.push('puertas');
    if (!pr.eventos.includes('tumba')) out.push('tumba');
    out.push('oscuridad');
    const tres = ['puertas', 'tumba', 'oscuridad'].every(x => pr.eventos.includes(x));
    const faltan = requeridos(cap).filter(x => !pr.completados.includes(x));
    if (tres && !faltan.includes('gandalf') && faltan.length <= n - 1) out.push('puente');
    return out;
  }

  function capituloTerminado(capitulo, pr) {
    const cap = CAPITULOS[capitulo - 1];
    if (cap.grupos) return pr.grupos.length >= cap.grupos.length;
    if (!cap.larga) return true;
    if (cap.evento === 'moria' && !['puertas', 'tumba', 'oscuridad', 'puente'].every(x => pr.eventos.includes(x))) return false;
    return requeridos(cap).every(x => pr.completados.includes(x));
  }

  function config(e) {
    const cap = CAPITULOS[e.capitulo - 1];
    let pool, oblig;
    if (cap.grupos) {
      const gr = cap.grupos[e.grupo === null ? 0 : e.grupo];
      pool = gr.personajes.slice(); oblig = gr.obligatorios.slice();
    } else { pool = cap.personajes.slice(); oblig = cap.obligatorios.slice(); }
    if (e.capitulo === 16 && e.n === 3) pool = pool.filter(x => x !== 'sam');
    const ev = e.evento;
    if (ev === 'puertas') oblig.push('gandalf');
    if (ev === 'tumba') oblig.push('gimli');
    if (ev === 'oscuridad') oblig.push('aragorn');
    if (ev === 'puente') { pool = pool.map(x => x === 'gandalf' ? 'gandalfb' : x); oblig.push('gandalfb'); }
    return { cap, pool, oblig: [...new Set(oblig)], ev };
  }

  /* ---------- Nueva ronda ---------- */
  function nuevaRonda({ capitulo, jugadores, finAnticipado = false, progreso = null, evento = null }, rng = Math.random) {
    const cap = CAPITULOS[capitulo - 1];
    const n = jugadores;
    if (!cap || (n !== 3 && n !== 4)) throw new Error('Capítulo o número de jugadores no válido');
    const pr = JSON.parse(JSON.stringify(progreso || progresoVacio()));
    let ev = cap.evento;
    if (ev === 'moria') {
      const disp = eventosDisponibles(capitulo, pr, n);
      ev = disp.includes(evento) ? evento : disp[0];
    }
    let base = BASE.slice();
    const rios = (ev === 'anduin' || ev === 'ruptura') ? (n === 3 ? 6 : 8) : 0;
    base = base.concat(TODAS('V', rios));
    const pilas = { bosque: [], balrog: [], tumulo: [] };
    if (ev === 'bosque') { base = base.filter(c => c[0] !== 'F'); pilas.bosque = barajar(TODAS('F', 9), rng); }
    if (ev === 'puente') { base = base.filter(c => c[0] !== 'S'); pilas.balrog = barajar(TODAS('S', 8).concat('B5'), rng); }
    const mazoRonda = base.concat(pilas.bosque, pilas.balrog);
    let mazo = barajar(base.slice(), rng);
    const perdidas = [];
    if (ev === 'tumulos') {
      const anillos = mazo.filter(c => c[0] === 'R'), otros = mazo.filter(c => c[0] !== 'R');
      pilas.tumulo = otros.splice(0, n === 3 ? 10 : 5);
      mazo = barajar(otros.concat(anillos), rng);
    } else {
      const k = (ev === 'bosque' || ev === 'puente') && n === 3 ? 2 : 1;
      while (perdidas.length < k) {
        const i = mazo.findIndex(c => c !== 'R1');
        perdidas.push(mazo.splice(i, 1)[0]);
      }
    }
    const reparto = mazo.length / n;
    const pilasMano = Array.from({ length: n }, (_, i) => mazo.slice(i * reparto, (i + 1) * reparto));
    const portador = pilasMano.findIndex(m => m.includes('R1'));
    const vacio = v => Array(n).fill(v);
    const e = {
      capitulo, n, finAnticipado, evento: ev, grupo: null, progreso: pr,
      mazoRonda, pilas, perdidas, descarte: [], descarteBalrog: [], revelada: null, balrogs: [],
      reparto, porRepartir: vacio(null).map(() => []),
      manos: pilasMano, portador,
      personajes: vacio(null), amenaza: vacio(null), rango: vacio(null), modo: vacio(null),
      oculta: vacio(false), repetida: vacio(false), opciones: null,
      jinete: vacio(null), regalo: vacio(null), abierta: vacio(false),
      apartada: vacio(null), adelantada: vacio(null), guardada: vacio(null), cuerno: null, lideres: [],
      mazoAmenaza: cap.amenaza ? barajar(Array.from({ length: cap.amenaza }, (_, i) => i + 1), rng) : [],
      fase: 'elegir', turno: portador, tarea: null, colaPrep: [], bloqueadas: [],
      baza: [], lider: portador, anillosAbiertos: false,
      ganadas: vacio(null).map(() => []), bazas: vacio(0), historial: [],
      numBaza: 0, totalBazas: 0, cuota: null, jugadas: vacio(0), part: vacio(0), ultima: null,
      vacios: vacio(null).map(() => ({})),
      sabe: vacio(null).map(() => ({ R1: portador })),
      derrota: null, resultado: null, rngSemilla: Math.floor(rng() * 1e9)
    };
    const ev0 = [];
    if (ev === 'espejo') {
      for (let p = 0; p < n; p++) { e.porRepartir[p] = e.manos[p].slice(4); e.manos[p] = e.manos[p].slice(0, 4); }
      e.sabe = vacio(null).map(() => ({}));
      const ids = barajar(config(e).pool.slice(), rng);
      for (let p = 0; p < n; p++) asignar(e, p, ids[p]);
      e.colaPrep = [{ tipo: 'espejo' }, { tipo: 'espejoReparto', k: 4 }, { tipo: 'espejo' }, { tipo: 'espejoReparto', k: 99 }];
      armarPreparacion(e);
      avanzar(e, ev0);
    } else if (cap.grupos) {
      e.fase = 'grupo';
    } else iniciarEleccion(e);
    e.eventosIniciales = ev0;
    return e;
  }

  function asignar(e, p, id) {
    const cap = CAPITULOS[e.capitulo - 1];
    e.personajes[p] = id;
    e.jinete[p] = cap.jinetes[id] || null;
    e.regalo[p] = cap.regalos[id] || null;
  }

  function iniciarEleccion(e) {
    const { pool, oblig } = config(e);
    e.fase = 'elegir';
    if (pool.includes('frodo') && oblig.includes('frodo')) {
      asignar(e, e.portador, 'frodo');
      e.turno = (e.portador + 1) % e.n;
    } else e.turno = e.portador;
  }

  const asientoDe = (e, id) => e.personajes.indexOf(id);

  function personajesElegibles(e) {
    const { pool, oblig } = config(e);
    const p = e.turno;
    let libres = pool.filter(x => !e.personajes.includes(x));
    if (p !== e.portador) libres = libres.filter(x => x !== 'frodo');
    const sinElegir = e.personajes.filter(x => x === null).length;
    const faltan = oblig.filter(x => !e.personajes.includes(x));
    if (faltan.length >= sinElegir) {
      const f = libres.filter(x => faltan.includes(x));
      if (f.length) return f;
    }
    return libres;
  }

  /* ---------- Preparación ---------- */
  function pasosDe(e, p) {
    const id = e.personajes[p];
    let pasos = PERSONAJES[id].pasos.map(x => x.slice());
    if (e.regalo[p] === 'espada') pasos = pasos.map(x => x[0] === 'valor' ? ['espada'] : x);
    if (e.evento === 'tumba' && id === 'gimli') pasos = pasos.filter(x => x[0] !== 'amenaza');
    if (e.jinete[p] === 'espectro') pasos = pasos.filter(x => x[0] !== 'canje' && x[0] !== 'multi');
    if (e.evento === 'saruman' && id === 'gandalf') pasos.push(['lider']);
    return pasos;
  }

  function armarPreparacion(e) {
    const fr = asientoDe(e, 'frodo');
    const inicio = fr >= 0 ? (fr + 1) % e.n : e.portador;
    for (let k = 0; k < e.n; k++) {
      const p = (inicio + k) % e.n;
      for (const paso of pasosDe(e, p)) e.colaPrep.push({ tipo: paso[0], p, arg: paso[1] || null });
    }
    const b = asientoDe(e, 'boromir');
    if (b >= 0 && e.regalo[b] === 'cuerno') e.colaPrep.push({ tipo: 'cuerno', p: b });
  }

  // Asientos válidos para intercambiar según la lista de la carta.
  function destinosDe(e, p, lista, menos) {
    let ids;
    if (lista === 'todos') ids = e.personajes.filter((x, i) => i !== p);
    else ids = lista;
    return ids.map(x => asientoDe(e, x))
      .filter(a => a >= 0 && a !== p && e.jinete[a] !== 'espectro' && !(menos && e.personajes[a] === menos));
  }

  const simultaneo = e => e.evento === 'oscuridad';
  const repiteMerry = e => asientoDe(e, 'merry_c') >= 0;

  function sacarAmenaza(e, p) {
    const id = e.personajes[p], req = PERSONAJES[id].amenaza;
    let v = e.mazoAmenaza.shift(), vueltas = 0;
    const choca = v => e.perdidas.some(c => valor(c) === v && (req === 'todos' || (req || []).includes(c[0])));
    while (choca(v) && vueltas++ < 10) { e.mazoAmenaza.push(v); v = e.mazoAmenaza.shift(); }
    return v;
  }

  function ejecutarPaso(e, paso, ev) {
    const p = paso.p, id = paso.p !== undefined ? e.personajes[p] : null;
    switch (paso.tipo) {
      case 'perdida': {
        if (e.evento === 'tumulos') {
          const cs = e.pilas.tumulo.splice(0, 5);
          e.manos[p].push(...cs);
          for (const c of cs) e.sabe[p][c] = p;
          ev.push({ t: 'tomaTumulo', p, k: cs.length });
        } else if (e.perdidas.length) {
          const cs = e.perdidas.splice(0);
          e.manos[p].push(...cs);
          for (const c of cs) for (let o = 0; o < e.n; o++) e.sabe[o][c] = p;
          ev.push({ t: 'tomaPerdida', p, cartas: cs });
        }
        return;
      }
      case 'amenaza': {
        const v = sacarAmenaza(e, p);
        e.amenaza[p] = v;
        e.oculta[p] = e.evento === 'oscuridad' || e.jinete[p] === 'invisible';
        ev.push({ t: 'amenaza', p, v, oculta: e.oculta[p] });
        if (repiteMerry(e) && !e.repetida[p] && e.mazoAmenaza.length) return pedir(e, { tipo: 'repetir', p });
        return;
      }
      case 'dos': {
        const a = sacarAmenaza(e, p), b = e.mazoAmenaza.shift();
        e.oculta[p] = e.evento === 'oscuridad';
        return pedir(e, { tipo: 'valor', p, opciones: [a, b].filter(x => x !== undefined), devolver: true });
      }
      case 'valor': return pedir(e, { tipo: 'valor', p, opciones: [...new Set(e.mazoAmenaza)].sort((a, b) => a - b), quitar: true });
      case 'espada': return pedir(e, { tipo: 'valor', p, opciones: [1, 3, 5], espada: true });
      case 'modo': return pedir(e, { tipo: 'modo', p });
      case 'canje': {
        const arg = paso.arg || {};
        const destinos = destinosDe(e, p, arg.destinos, arg.menos);
        if (arg.perdida && e.perdidas.length) destinos.push(-1);
        if (!destinos.length) { ev.push({ t: 'sinIntercambio', p }); return; }
        return pedir(e, { tipo: 'dar', p, destinos, cada: false, devolucion: true, simultaneo: simultaneo(e), dados: [] });
      }
      case 'multi': {
        const destinos = destinosDe(e, p, paso.arg);
        if (!destinos.length) { ev.push({ t: 'sinIntercambio', p }); return; }
        return pedir(e, { tipo: 'dar', p, destinos, cada: true, devolucion: true, simultaneo: true, dados: [] });
      }
      case 'repartir': {
        const destinos = destinosDe(e, p, 'todos').concat();
        // Fatty da a todos (también a un Espectro no aplica en su capítulo).
        if (!destinos.length) return;
        return pedir(e, { tipo: 'dar', p, destinos, cada: true, devolucion: false, simultaneo: false, dados: [] });
      }
      case 'derecha': {
        const pasos = [];
        for (let k = 0; k < e.n; k++) {
          const q = (p + k) % e.n;
          pasos.push({ tipo: 'darA', p: q, destinos: [(q - 1 + e.n) % e.n] });
        }
        pasos.push({ tipo: 'finSimultaneo' });
        e.colaPrep.unshift(...pasos);
        ev.push({ t: 'aviso', texto: 'derecha', p });
        return;
      }
      case 'darA':
        return pedir(e, { tipo: 'dar', p, destinos: paso.destinos, cada: true, devolucion: false, simultaneo: true, dados: [] });
      case 'devolver':
        return pedir(e, { tipo: 'devolver', p, a: paso.a, recibida: paso.recibida, simultaneo: paso.simultaneo });
      case 'finSimultaneo': e.bloqueadas = []; return;
      case 'espejo': {
        const fr = asientoDe(e, 'frodo');
        const pasos = [];
        for (let k = 1; k <= e.n; k++) {
          const q = (fr + k) % e.n;
          pasos.push({ tipo: 'darA', p: q, destinos: Array.from({ length: e.n }, (_, i) => i).filter(i => i !== q) });
        }
        pasos.push({ tipo: 'finSimultaneo' });
        e.colaPrep.unshift(...pasos);
        ev.push({ t: 'aviso', texto: 'espejo' });
        return;
      }
      case 'espejoReparto':
        for (let q = 0; q < e.n; q++) {
          const cs = e.porRepartir[q].splice(0, paso.k);
          e.manos[q].push(...cs);
          for (const c of cs) e.sabe[q][c] = q;
          if (cs.includes('R1')) for (let o = 0; o < e.n; o++) e.sabe[o].R1 = q;
        }
        ev.push({ t: 'reparto' });
        return;
      case 'abrir': e.abierta[p] = true; ev.push({ t: 'abrir', p }); return;
      case 'lider': e.lideres.push({ p, prioridad: !!(paso.arg && paso.arg.prioridad) }); return;
      case 'apartar': case 'primera': case 'guardar': return pedir(e, { tipo: paso.tipo, p });
      case 'cuerno': {
        const cuenta = {};
        for (const c of e.manos[p]) cuenta[c[0]] = (cuenta[c[0]] || 0) + 1;
        const max = Math.max(...Object.values(cuenta));
        e.cuerno = { p, palos: Object.keys(cuenta).filter(s => cuenta[s] === max), k: max };
        ev.push({ t: 'cuerno', p, palos: e.cuerno.palos });
        return;
      }
    }
  }

  function pedir(e, tarea) { e.tarea = tarea; e.fase = tarea.tipo; }

  function avanzar(e, ev) {
    while (!e.tarea) {
      const paso = e.colaPrep.shift();
      if (!paso) { iniciarJuego(e, ev); return; }
      ejecutarPaso(e, paso, ev);
    }
  }

  function terminarTarea(e, ev) {
    e.tarea = null;
    avanzar(e, ev);
  }

  /* ---------- Juego de bazas ---------- */
  function iniciarJuego(e, ev) {
    e.fase = 'jugar';
    e.tarea = null;
    e.bloqueadas = [];
    const T = e.reparto + (asientoDe(e, 'fatty') >= 0 ? 1 : 0);
    e.totalBazas = T;
    e.cuota = e.manos.map((m, p) => Math.min(T, m.length + (e.apartada[p] ? 1 : 0) + (e.adelantada[p] ? 1 : 0) + (e.guardada[p] ? 1 : 0)));
    const pri = e.lideres.find(x => x.prioridad) || e.lideres[0];
    const fr = asientoDe(e, 'frodo');
    e.lider = pri ? pri.p : (fr >= 0 ? fr : e.portador);
    e.turno = e.lider;
    ev.push({ t: 'comienzo', p: e.lider });
    iniciarBaza(e, ev);
    revisarFinAnticipado(e, ev);
  }

  const participa = (e, p) => e.jugadas[p] < e.cuota[p];

  function siguienteQueJuega(e, desde, incluir) {
    for (let k = incluir ? 0 : 1; k <= e.n; k++) {
      const q = (desde + k) % e.n;
      if (participa(e, q) && !e.baza.some(j => j.p === q)) return q;
    }
    return null;
  }

  function iniciarBaza(e, ev) {
    if (e.fase !== 'jugar') return;
    if (e.evento === 'bosque' && e.pilas.bosque.length) {
      e.revelada = e.pilas.bosque.shift();
      ev.push({ t: 'revela', c: e.revelada });
    }
    if (e.evento === 'puente') {
      const k = e.n === 3 ? 2 : 3;
      e.balrogs = [];
      while (e.balrogs.length < k) {
        if (!e.pilas.balrog.length) { e.pilas.balrog = barajar(e.descarteBalrog.splice(0), aleatorio(e)); if (!e.pilas.balrog.length) break; }
        e.balrogs.push(e.pilas.balrog.shift());
      }
      ev.push({ t: 'balrog', cartas: e.balrogs.slice() });
    }
    if (!participa(e, e.lider)) e.lider = siguienteQueJuega(e, e.lider, false);
    e.turno = e.lider;
    automatico(e, ev);
  }

  // Generador determinista guardado en el estado (para rebarajar el mazo del Balrog).
  function aleatorio(e) {
    return () => { e.rngSemilla = (e.rngSemilla * 1103515245 + 12345) % 2147483648; return e.rngSemilla / 2147483648; };
  }

  /* Jugadas que no requieren decisión (cartas de Radagast, recuperar la carta de Shadowfax,
     o derrota por no poder iniciar). */
  function automatico(e, ev) {
    let vueltas = 0;
    while (e.fase === 'jugar' && vueltas++ < 20) {
      const p = e.turno;
      if (e.adelantada[p] && e.jugadas[p] === 0) { jugarCarta(e, p, e.adelantada[p], false, ev, 'adelantada'); continue; }
      if (e.apartada[p] && e.jugadas[p] === e.cuota[p] - 1) { jugarCarta(e, p, e.apartada[p], false, ev, 'apartada'); continue; }
      if (e.guardada[p] && !e.manos[p].length) recuperar(e, p, ev);
      if (!e.baza.length && !cartasJugables(e, p).length) {
        derrotar(e, ev, e.jinete[p] === 'brujo' ? 'brujo' : 'terror', p);
        return;
      }
      return;
    }
  }

  function recuperar(e, p, ev) {
    const c = e.guardada[p];
    e.guardada[p] = null;
    e.manos[p].push(c);
    ev.push({ t: 'recuperar', p });
  }

  function actor(e) {
    if (e.fase === 'grupo' || e.fase === 'elegir' || e.fase === 'jugar') return e.turno;
    if (e.fase === 'fin') return null;
    return e.tarea ? e.tarea.p : null;
  }

  function cartasJugables(e, p) {
    const mano = e.manos[p];
    if (!e.baza.length) {
      let base = mano;
      if (e.jinete[p] === 'brujo') base = base.filter(c => c[0] !== 'R');
      if (e.jinete[p] === 'terror') base = base.filter(c => c[0] !== 'H');
      if (!base.length) return [];
      if (!e.anillosAbiertos) { const sin = base.filter(c => c[0] !== 'R'); if (sin.length) base = sin; }
      return base.slice();
    }
    if (e.personajes[p] === 'gandalfb') return mano.slice();
    const s = e.baza[0].c[0];
    const sigue = mano.filter(c => c[0] === s);
    return sigue.length ? sigue : mano.slice();
  }

  function cartasPasables(e, p) {
    return e.manos[p].filter(c => !(c === 'R1' && e.personajes[p] === 'frodo') && !e.bloqueadas.includes(c));
  }

  function accionesLegales(e) {
    const p = actor(e);
    const t = e.tarea;
    switch (e.fase) {
      case 'grupo': return [0, 1].filter(x => !e.progreso.grupos.includes(x)).map(x => ({ t: 'grupo', g: x }));
      case 'elegir': return personajesElegibles(e).map(id => ({ t: 'elegir', id }));
      case 'dar': {
        const out = [];
        for (const a of t.destinos) for (const c of cartasPasables(e, p)) out.push({ t: 'dar', a, c });
        return out;
      }
      case 'devolver': return cartasPasables(e, p).map(c => ({ t: 'devolver', c }));
      case 'repetir': return [{ t: 'repetir', si: false }, { t: 'repetir', si: true }];
      case 'modo': return [{ t: 'modo', m: 'mas' }, { t: 'modo', m: 'menos' }];
      case 'valor': return t.opciones.map(v => ({ t: 'valor', v }));
      case 'apartar': case 'primera':
        return e.manos[p].filter(c => c !== 'R1').map(c => ({ t: e.fase, c }));
      case 'guardar': return e.manos[p].map(c => ({ t: 'guardar', c }));
      case 'lider': {
        const out = [];
        for (let q = 0; q < e.n; q++) if (participa(e, q)) out.push({ t: 'lider', a: q });
        return out;
      }
      case 'jugar': {
        const out = [];
        for (const c of cartasJugables(e, p)) {
          if (c === 'R1') out.push({ t: 'jugar', c, ganar: true });
          out.push({ t: 'jugar', c, ganar: false });
        }
        if (e.guardada[p]) out.push({ t: 'recuperar' });
        return out;
      }
    }
    return [];
  }

  function moverCarta(e, c, de, a) {
    quitar(e.manos[de], c);
    e.manos[a].push(c);
    for (let o = 0; o < e.n; o++) {
      if (o === de || o === a) continue;
      for (const k in e.sabe[o]) if (k !== 'R1' && (e.sabe[o][k] === de || e.sabe[o][k] === a)) delete e.sabe[o][k];
    }
    e.sabe[de][c] = a;
    e.sabe[a][c] = a;
    if (c === 'R1') for (let o = 0; o < e.n; o++) e.sabe[o].R1 = a;
  }

  function jugarCarta(e, p, c, ganar, ev, origen) {
    if (origen === 'adelantada') e.adelantada[p] = null;
    else if (origen === 'apartada') e.apartada[p] = null;
    else {
      if (e.baza.length && c[0] !== e.baza[0].c[0] && e.personajes[p] !== 'gandalfb') e.vacios[p][e.baza[0].c[0]] = true;
      quitar(e.manos[p], c);
    }
    for (const s of e.sabe) delete s[c];
    const oculta = e.evento === 'vendado' && e.personajes[p] === 'gimli';
    e.baza.push({ p, c, ganar: !!ganar, oculta });
    if (c[0] === 'R') e.anillosAbiertos = true;
    e.jugadas[p]++;
    ev.push({ t: 'jugar', p, c, ganar: !!ganar, oculta, origen: origen || null });
    const sig = siguienteQueJuega(e, p, false);
    if (sig !== null) { e.turno = sig; automatico(e, ev); return; }
    cerrarBaza(e, ev);
  }

  function ganadorBaza(baza, e) {
    const unico = baza.find(j => j.c === 'R1' && j.ganar);
    if (unico) return unico.p;
    if (e && e.evento === 'anduin') {
      let rio = null;
      for (const j of baza) if (j.c[0] === 'V' && (!rio || valor(j.c) > valor(rio.c))) rio = j;
      if (rio) return rio.p;
    }
    const s = baza[0].c[0];
    let mejor = baza[0];
    for (const j of baza) if (j.c[0] === s && valor(j.c) > valor(mejor.c)) mejor = j;
    return mejor.p;
  }

  function cerrarBaza(e, ev) {
    let gan = ganadorBaza(e.baza, e);
    const cartas = e.baza.map(j => j.c);
    const revelada = e.revelada;
    if (e.revelada) {
      const jg = e.baza.find(j => j.p === gan);
      if (!(jg.c === 'R1' && jg.ganar) && valor(e.revelada) > valor(jg.c)) gan = null;
      e.descarte.push(e.revelada);
      e.revelada = null;
    }
    let balrog = false;
    if (e.balrogs.length) {
      const suma = e.balrogs.reduce((s, c) => s + valor(c), 0);
      const jugado = cartas.reduce((s, c) => s + valor(c), 0);
      balrog = suma > jugado;
      e.descarteBalrog.push(...e.balrogs);
      e.balrogs = [];
    }
    for (const j of e.baza) e.part[j.p]++;
    e.numBaza++;
    const reg = { numero: e.numBaza, cartas: e.baza.map(j => ({ p: j.p, c: j.c, ganar: j.ganar })), ganador: gan };
    e.historial.push(reg);
    if (gan === null) e.descarte.push(...cartas);
    else { e.ganadas[gan].push(...cartas); e.bazas[gan]++; }
    e.ultima = reg;
    e.baza = [];
    ev.push({ t: 'baza', p: gan, cartas: reg.cartas, numero: e.numBaza, rev: gan === null ? revelada : null });
    if (balrog) { derrotar(e, ev, 'balrog'); return; }
    if (e.numBaza >= e.totalBazas) { terminar(e, ev, false); return; }
    if (gan !== null) e.lider = gan;
    revisarFinAnticipado(e, ev);
    if (e.fase === 'fin') return;
    if (gan !== null && e.personajes[gan] === 'bilbob') { pedir(e, { tipo: 'lider', p: gan }); return; }
    iniciarBaza(e, ev);
  }

  function derrotar(e, ev, razon, p = null) {
    e.derrota = { razon, p };
    ev.push({ t: 'derrota', razon, p });
    terminar(e, ev, true);
  }

  /* ---------- Objetivos ---------- */
  function combinar(xs) {
    if (xs.includes('fallo')) return 'fallo';
    return xs.every(x => x === 'hecho') ? 'hecho' : 'abierto';
  }

  /* 'hecho' (ya no puede fallar), 'fallo' (imposible) o 'abierto'.
     Con soloPublico no se usa información oculta de las manos. */
  function estadoObjetivo(e, p, soloPublico = false) {
    const id = e.personajes[p];
    if (!id || !e.cuota) return 'abierto';
    const sub = [objetivo(e, p, id, soloPublico)];
    if (e.jinete[p] === 'aliento') sub.push(nunca(e, p, c => valor(c) === 8));
    if (id === 'gandalf' && e.evento === 'puertas') sub.push(combinar(['H', 'M', 'F'].map(s => ganarN(e, p, c => c[0] === s, 1))));
    return combinar(sub);
  }

  const fin = e => e.fase === 'fin' || e.numBaza >= e.totalBazas;
  function enJuego(e, c) {
    if (fin(e)) return false;
    return e.manos.some(m => m.includes(c)) || e.baza.some(j => j.c === c) ||
      e.apartada.includes(c) || e.adelantada.includes(c) || e.guardada.includes(c);
  }
  const restantes = (e, p) => e.cuota[p] - e.part[p];

  function conteo(e, p, min, max) {
    const w = e.bazas[p], R = restantes(e, p);
    if (w > max || w + R < min) return 'fallo';
    if (w >= min && w + R <= max) return 'hecho';
    return fin(e) ? 'fallo' : 'abierto';
  }
  function ganarN(e, p, f, k, extra) {
    const mias = extra ? e.ganadas[p].concat(extra) : e.ganadas[p];
    const tengo = mias.filter(f).length;
    if (tengo >= k) return 'hecho';
    if (fin(e)) return 'fallo';
    const quedan = e.mazoRonda.filter(c => f(c) && enJuego(e, c)).length;
    return tengo + quedan < k ? 'fallo' : 'abierto';
  }
  function nunca(e, p, f) {
    if (e.ganadas[p].some(f)) return 'fallo';
    if (fin(e) || !e.mazoRonda.some(c => f(c) && enJuego(e, c))) return 'hecho';
    return 'abierto';
  }
  function bazasCon(e, p, s) {
    const k = e.historial.filter(h => h.ganador === p && h.cartas.some(j => j.c[0] === s)).length;
    if (k >= 2) return 'hecho';
    return fin(e) || k + restantes(e, p) < 2 ? 'fallo' : 'abierto';
  }
  function mayoria(e, p, s) {
    const cuenta = q => e.ganadas[q].filter(c => c[0] === s).length;
    const mio = cuenta(p);
    let otro = 0;
    for (let q = 0; q < e.n; q++) if (q !== p) otro = Math.max(otro, cuenta(q));
    const quedan = e.mazoRonda.filter(c => c[0] === s && enJuego(e, c)).length;
    if (mio > otro + quedan) return 'hecho';
    if (mio + quedan <= otro) return 'fallo';
    return fin(e) ? (mio > otro ? 'hecho' : 'fallo') : 'abierto';
  }
  function ultimaBaza(e, p) {
    const h = e.historial.find(x => x.numero === e.totalBazas);
    if (!h) return 'abierto';
    return h.ganador === p ? 'hecho' : 'fallo';
  }

  function objetivo(e, p, id, soloPublico) {
    const v = e.amenaza[p], w = e.bazas[p], R = restantes(e, p);
    const especifica = palos => v === null ? 'abierto' : combinar(palos.map(s => ganarN(e, p, c => c === s + v, 1)));
    switch (id) {
      case 'frodo': {
        const s = asientoDe(e, 'sam_c');
        return ganarN(e, p, c => c[0] === 'R', e.n === 3 ? 4 : 2, s >= 0 ? e.ganadas[s] : null);
      }
      case 'bilbo': return conteo(e, p, 3, 99);
      case 'bilbob': return combinar([nunca(e, p, c => c === 'R1'), conteo(e, p, 3, 99)]);
      case 'gandalf':
        if (e.evento === 'saruman') {
          const xs = [];
          for (let r = 1; r <= 8; r++) xs.push(ganarN(e, p, c => valor(c) === r, 1));
          return combinar(xs);
        }
        return conteo(e, p, 1, 99);
      case 'gandalfb': return 'hecho';
      case 'merry': return conteo(e, p, 1, 2);
      case 'merry_c': return conteo(e, p, 2, 2);
      case 'fatty': case 'bill': return conteo(e, p, 1, 1);
      case 'pippin': {
        const Rt = e.totalBazas - e.numBaza;
        let falta = 0, min = 99;
        for (let q = 0; q < e.n; q++) {
          if (q === p) continue;
          falta += Math.max(0, w - e.bazas[q]);
          min = Math.min(min, e.bazas[q]);
          if (e.bazas[q] + restantes(e, q) < w) return 'fallo';
        }
        if (falta > Rt) return 'fallo';
        return w + R <= min ? 'hecho' : (fin(e) ? 'fallo' : 'abierto');
      }
      case 'pippin_c': {
        if (w > 0) return 'fallo';
        let ceros = 0;
        for (let q = 0; q < e.n; q++) {
          if (q === p || e.bazas[q] > 0) continue;
          if (restantes(e, q) === 0) return 'fallo';
          ceros++;
        }
        if (ceros > e.totalBazas - e.numBaza) return 'fallo';
        return ceros === 0 && R === 0 ? 'hecho' : (fin(e) ? 'fallo' : 'abierto');
      }
      case 'sam': return especifica(['H']);
      case 'sam_c': return especifica(['H', 'S']);
      case 'gimli':
        if (e.evento === 'tumba') return consecutivas(e, p);
        return especifica(['M']);
      case 'legolas': case 'haldir': case 'orophin': return especifica(['F']);
      case 'legolas_c': return especifica(['F', 'S']);
      case 'gimli_c': return especifica(['M', 'S']);
      case 'maggot': return v === null ? 'abierto' : ganarN(e, p, c => valor(c) === v, 2);
      case 'gildor': {
        const ultimo = [...e.historial].reverse().find(h => h.cartas.some(j => j.p === p));
        if (R === 0) return ultimo && ultimo.cartas.find(j => j.p === p).c[0] === 'F' ? 'hecho' : 'fallo';
        if (soloPublico) return 'abierto';
        const jugo = e.baza.find(j => j.p === p);
        if (R === 1 && jugo) return jugo.c[0] === 'F' ? 'hecho' : 'fallo';
        const bosques = e.manos[p].filter(c => c[0] === 'F').length;
        if (!bosques) return 'fallo';
        return bosques === e.manos[p].length ? 'hecho' : 'abierto';
      }
      case 'tom': {
        const cuenta = s => e.ganadas[p].filter(c => c[0] === s).length;
        if (fin(e)) return e.manos[p].some(c => cuenta(c[0]) >= 3) ? 'hecho' : 'fallo';
        if (soloPublico) return 'abierto';
        const palos = [...new Set(e.manos[p].map(c => c[0]))];
        const posible = palos.some(s => cuenta(s) + e.mazoRonda.filter(c => c[0] === s && enJuego(e, c)).length - 1 >= 3);
        return posible ? 'abierto' : 'fallo';
      }
      case 'strider':
        if (v === null || !e.modo[p]) return 'abierto';
        return e.modo[p] === 'mas' ? conteo(e, p, v + 1, 99) : conteo(e, p, 0, v - 1);
      case 'goldberry': {
        const nums = e.historial.filter(h => h.ganador === p).map(h => h.numero);
        const k = nums.length;
        if (k > 3) return 'fallo';
        for (let i = 1; i < k; i++) if (nums[i] !== nums[i - 1] + 1) return 'fallo';
        if (k === 0) return R < 3 ? 'fallo' : 'abierto';
        const sigue = nums[k - 1] === e.numBaza;
        if (k === 3) return R === 0 ? 'hecho' : 'abierto';
        if (!sigue) return 'fallo';
        return R < 3 - k ? 'fallo' : 'abierto';
      }
      case 'barliman': {
        const T = e.totalBazas;
        if (e.historial.some(h => h.ganador === p && h.numero > T - 3)) return 'hecho';
        return e.numBaza >= T ? 'fallo' : 'abierto';
      }
      case 'underhill': {
        if (e.historial.some(h => h.ganador === p && !h.cartas.some(j => j.c[0] === 'R'))) return 'fallo';
        if (w + R < 1) return 'fallo';
        return w >= 1 && R === 0 ? 'hecho' : 'abierto';
      }
      case 'glorfindel': return combinar(TODAS('S', 8).map(c => ganarN(e, p, x => x === c, 1)));
      case 'gloin': return mayoria(e, p, 'M');
      case 'arwen': return mayoria(e, p, 'F');
      case 'elrond': {
        let faltan = 0;
        for (let q = 0; q < e.n; q++) if (!e.ganadas[q].some(c => c[0] === 'R')) faltan++;
        if (!faltan) return 'hecho';
        if (fin(e)) return 'fallo';
        const quedan = e.mazoRonda.filter(c => c[0] === 'R' && enJuego(e, c)).length;
        return faltan > quedan ? 'fallo' : 'abierto';
      }
      case 'aragorn': case 'aragorn_c': {
        if (v === null) return 'abierto';
        const r = e.rango[p] || [v, v];
        return conteo(e, p, r[0], r[1]);
      }
      case 'boromir': return combinar([nunca(e, p, c => c === 'R1'), ultimaBaza(e, p)]);
      case 'boromir_c': return combinar([nunca(e, p, c => c[0] === 'R'), ultimaBaza(e, p)]);
      case 'radagast': return bazasCon(e, p, 'F');
      case 'shadowfax': return bazasCon(e, p, 'H');
      case 'gwaihir': return bazasCon(e, p, 'M');
      case 'celeborn': {
        let posible = false;
        for (let r = 1; r <= 9; r++) {
          const st = ganarN(e, p, c => valor(c) === r, 3);
          if (st === 'hecho') return 'hecho';
          if (st === 'abierto') posible = true;
        }
        return posible ? 'abierto' : 'fallo';
      }
      case 'galadriel': {
        if (!fin(e)) return 'abierto';
        const otros = e.bazas.filter((_, q) => q !== p);
        return w > Math.min(...otros) && w < Math.max(...otros) ? 'hecho' : 'fallo';
      }
    }
    return 'abierto';
  }

  // Tumba de Balin: 4 Montañas de valores consecutivos.
  function consecutivas(e, p) {
    const mias = new Set(e.ganadas[p].filter(c => c[0] === 'M').map(valor));
    let posible = false;
    for (let a = 1; a <= 5; a++) {
      let ok = true, todas = true;
      for (let r = a; r < a + 4; r++) {
        if (mias.has(r)) continue;
        todas = false;
        if (!enJuego(e, 'M' + r)) ok = false;
      }
      if (todas) return 'hecho';
      if (ok) posible = true;
    }
    return posible ? 'abierto' : 'fallo';
  }

  /* ---------- Fin de ronda ---------- */
  function mithrilDisponible(e) {
    const f = asientoDe(e, 'frodo');
    return f >= 0 && e.regalo[f] === 'mithril' && !e.progreso.mithril;
  }

  function terminar(e, ev, anticipado) {
    const est = e.personajes.map((_, p) => estadoObjetivo(e, p));
    const cumplidos = est.map(x => x === 'hecho');
    let mithril = null;
    const fallos = cumplidos.map((x, i) => x ? -1 : i).filter(i => i >= 0);
    if (!e.derrota && mithrilDisponible(e) && fallos.length === 1) { mithril = fallos[0]; cumplidos[mithril] = true; }
    const victoria = !e.derrota && cumplidos.every(Boolean);
    const pr = JSON.parse(JSON.stringify(e.progreso));
    pr.rondas++;
    if (mithril !== null) pr.mithril = true;
    if (victoria) {
      e.personajes.forEach((id, p) => { if (!pr.completados.includes(id)) pr.completados.push(id); });
      if (CAPITULOS[e.capitulo - 1].evento === 'moria' && !pr.eventos.includes(e.evento)) pr.eventos.push(e.evento);
      if (e.grupo !== null && !pr.grupos.includes(e.grupo)) pr.grupos.push(e.grupo);
    }
    const capituloGanado = victoria && capituloTerminado(e.capitulo, pr);
    e.resultado = { victoria, cumplidos, estados: est, anticipado, mithril, derrota: e.derrota, progreso: pr, capituloGanado };
    e.fase = 'fin';
    e.tarea = null;
    ev.push({ t: 'fin' });
  }

  function revisarFinAnticipado(e, ev) {
    if (!e.finAnticipado || e.fase !== 'jugar' || e.baza.length) return;
    const est = e.personajes.map((_, p) => estadoObjetivo(e, p));
    const fallos = est.filter(x => x === 'fallo').length;
    const margen = mithrilDisponible(e) ? 1 : 0;
    if (fallos > margen || !est.includes('abierto')) terminar(e, ev, true);
  }

  /* ---------- Aplicar acciones ---------- */
  function aplicar(e, ac) {
    const ev = [];
    const p = actor(e);
    const t = e.tarea;
    switch (ac.t) {
      case 'grupo':
        e.grupo = ac.g;
        ev.push({ t: 'grupo', p, g: ac.g });
        iniciarEleccion(e);
        break;
      case 'elegir': {
        asignar(e, p, ac.id);
        ev.push({ t: 'elegir', p, id: ac.id });
        if (e.personajes.includes(null)) {
          let q = (p + 1) % e.n;
          while (e.personajes[q] !== null) q = (q + 1) % e.n;
          e.turno = q;
        } else { e.fase = 'prep'; armarPreparacion(e); avanzar(e, ev); }
        break;
      }
      case 'dar': {
        if (ac.a === -1) {
          const lost = e.perdidas[0];
          e.perdidas[0] = ac.c;
          quitar(e.manos[p], ac.c);
          e.manos[p].push(lost);
          for (let o = 0; o < e.n; o++) { delete e.sabe[o][lost]; }
          e.sabe[p][lost] = p;
          ev.push({ t: 'cambioPerdida', p, c: ac.c, toma: lost });
          terminarTarea(e, ev);
          break;
        }
        moverCarta(e, ac.c, p, ac.a);
        if (t.simultaneo) e.bloqueadas.push(ac.c);
        t.dados.push({ a: ac.a, c: ac.c });
        ev.push({ t: 'dar', de: p, a: ac.a, c: ac.c, sim: !!t.simultaneo });
        if (t.cada) { t.destinos = t.destinos.filter(x => x !== ac.a); if (t.destinos.length) break; }
        if (t.devolucion) {
          const pasos = t.dados.map(d => ({ tipo: 'devolver', p: d.a, a: p, recibida: d.c, simultaneo: t.simultaneo }));
          if (t.simultaneo) pasos.push({ tipo: 'finSimultaneo' });
          e.colaPrep.unshift(...pasos);
        }
        terminarTarea(e, ev);
        break;
      }
      case 'devolver':
        moverCarta(e, ac.c, p, t.a);
        if (t.simultaneo) e.bloqueadas.push(ac.c);
        ev.push({ t: 'devolver', de: p, a: t.a, c: ac.c, sim: !!t.simultaneo });
        terminarTarea(e, ev);
        break;
      case 'repetir':
        e.repetida[p] = true;
        if (ac.si) {
          e.mazoAmenaza.push(e.amenaza[p]);
          e.amenaza[p] = sacarAmenaza(e, p);
          ev.push({ t: 'amenaza', p, v: e.amenaza[p], oculta: e.oculta[p], repetida: true });
        }
        terminarTarea(e, ev);
        break;
      case 'modo':
        e.modo[p] = ac.m;
        ev.push({ t: 'modo', p, m: ac.m });
        terminarTarea(e, ev);
        break;
      case 'valor':
        if (t.espada) { e.amenaza[p] = ac.v; e.rango[p] = [ac.v, ac.v + 1]; }
        else {
          e.amenaza[p] = ac.v;
          if (t.quitar) quitar(e.mazoAmenaza, ac.v);
          if (t.devolver) for (const x of t.opciones) if (x !== ac.v) e.mazoAmenaza.push(x);
          e.oculta[p] = e.evento === 'oscuridad';
        }
        ev.push({ t: 'amenaza', p, v: ac.v, oculta: e.oculta[p], espada: !!t.espada });
        terminarTarea(e, ev);
        break;
      case 'apartar': case 'primera': case 'guardar': {
        quitar(e.manos[p], ac.c);
        const campo = { apartar: 'apartada', primera: 'adelantada', guardar: 'guardada' }[ac.t];
        e[campo][p] = ac.c;
        if (ac.t !== 'guardar') for (let o = 0; o < e.n; o++) e.sabe[o][ac.c] = p;
        ev.push({ t: ac.t, p, c: ac.t === 'guardar' ? null : ac.c });
        terminarTarea(e, ev);
        break;
      }
      case 'lider':
        e.tarea = null;
        e.fase = 'jugar';
        e.lider = ac.a;
        ev.push({ t: 'eligeLider', p, a: ac.a });
        iniciarBaza(e, ev);
        break;
      case 'recuperar':
        recuperar(e, p, ev);
        break;
      case 'jugar':
        jugarCarta(e, p, ac.c, ac.ganar, ev);
        break;
    }
    return ev;
  }

  const MOTOR = { MAZO, BASE, palo, valor, barajar, nuevaRonda, actor, accionesLegales, aplicar, cartasJugables,
    cartasPasables, personajesElegibles, estadoObjetivo, ganadorBaza, asientoDe, config, participa,
    eventosDisponibles, capituloTerminado, progresoVacio, requeridos, mithrilDisponible };
  if (typeof module !== 'undefined') module.exports = MOTOR; else g.MOTOR = MOTOR;
})(typeof window !== 'undefined' ? window : globalThis);
