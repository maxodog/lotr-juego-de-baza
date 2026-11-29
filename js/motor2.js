/* Motor de reglas de «Las Dos Torres». Sin interfaz: el estado es un objeto plano (serializable).
   Misma interfaz que motor.js (nuevaRonda, aplicar, accionesLegales, actor, estadoObjetivo...).
   Asientos 0..n-1 en sentido horario (el asiento i+1 está a la izquierda de i). */
(function (g) {
  const node = typeof module !== 'undefined';
  const D = node ? require('./datos2.js') : g.DATOS2;
  const { PERSONAJES, CAPITULOS, GRUPOS32 } = D;

  const palo = c => c[0];
  const valor = c => +c.slice(1);
  const TODAS = (pre, k) => Array.from({ length: k }, (_, i) => pre + (i + 1));
  const esOrco = c => c[0] === 'O', esTorre = c => c[0] === 'T', esCans = c => c[0] === 'X';
  const esHar = c => c[0] === 'A' && c !== 'A8';
  const conPalo = c => 'HMFSR'.includes(c[0]) || c === 'A8';
  const quitar = (arr, c) => { const i = arr.indexOf(c); if (i >= 0) arr.splice(i, 1); return i >= 0; };
  function barajar(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const aleatorio = e => () => { e.rngSemilla = (e.rngSemilla * 1103515245 + 12345) % 2147483648; return e.rngSemilla / 2147483648; };

  /* ---------- Capítulo, progreso, grupos ---------- */
  const progresoVacio = () => ({ completados: [], eventos: [], grupos: [], mithril: false, rondas: 0, orcosGimli: 0, dealer: null });
  const gruposDe = (cap, n) => (cap.grupos ? GRUPOS32[n] : null);

  function requeridos(cap, n = 4) {
    if (cap.grupos) return [...new Set(GRUPOS32[n].flatMap(x => x.personajes))];
    if (cap.n === '25') return cap.personajes.filter(x => !(n === 3 && x === 'gamling'));
    return cap.personajes;
  }
  function eventosDisponibles() { return []; }
  function capituloTerminado(capitulo, pr, n = 4) {
    const cap = CAPITULOS[capitulo - 1];
    if (cap.grupos) return gruposDe(cap, n).every((_, i) => pr.grupos.includes(i));
    if (!cap.larga) return true;
    return requeridos(cap, n).every(x => pr.completados.includes(x));
  }
  const HOMBRES = ['viejo1', 'viejo2'];

  function config(e) {
    const cap = CAPITULOS[e.capitulo - 1];
    let pool = cap.personajes.slice(), oblig = cap.obligatorios.slice();
    const pr = e.progreso;
    if (cap.grupos) {
      const gr = gruposDe(cap, e.n)[e.grupo === null ? 0 : e.grupo];
      pool = gr.personajes.slice(); oblig = pool.slice();
    } else if (cap.n === '25') {
      const r = pr.rondas || 0;
      pool = pool.filter(x => !(e.n === 3 && x === 'gamling'));
      pool = pool.filter(x => ['eomer', 'theoden', 'aragornl'].includes(x) || !pr.completados.includes(x));
      if (r < 3) pool = pool.filter(x => x !== 'gandalfw' && x !== 'erkenbrand');
      if (!pr.completados.includes('legolasc')) pool = pool.filter(x => x !== 'gimlic');
      if (r === 3) { oblig.push('gandalfw', 'erkenbrand'); }
    } else if (e.n === 3) {
      // con 3 jugadores sobran los personajes sin * cuando ya están todos los obligatorios
    }
    const evs = e.eventos || [];
    if (evs.includes('recuerdos') || evs.includes('estanque')) oblig = pool.slice();
    return { cap, pool, oblig: [...new Set(oblig)], ev: e.evento };
  }

  /* ---------- Nueva ronda ---------- */
  function nuevaRonda({ capitulo, jugadores, finAnticipado = false, progreso = null, grupo = null }, rng = Math.random) {
    const cap = CAPITULOS[capitulo - 1];
    const n = jugadores;
    if (!cap || (n !== 3 && n !== 4)) throw new Error('Capítulo o número de jugadores no válido');
    const pr = JSON.parse(JSON.stringify(progreso || progresoVacio()));
    if (cap.n === '25' && pr.dealer === null) pr.dealer = Math.floor(rng() * n);
    const evs = cap.eventos.slice();
    const gr = cap.grupos ? gruposDe(cap, n)[grupo === null ? 0 : grupo] : null;
    if (gr && gr.evento) evs.push(gr.evento);
    const ronda = pr.rondas || 0;
    const vacio = v => Array(n).fill(v);

    // Mazo
    let mazo = [], pool = [], perdidas = [], sobra = [], reparto;
    const pilas = { colinas: [], palantir: [], ochos: [], orcosAparte: [] };
    let orcosPropios = 0;
    if (cap.mazo === 1) {
      for (const s of 'HMFS') for (let v = 1; v <= 8; v++) mazo.push(s + v);
      if (evs.includes('fangorn')) { pilas.colinas = barajar(mazo.filter(c => c[0] === 'H'), rng); mazo = mazo.filter(c => c[0] !== 'H').concat(TODAS('F', 16).slice(8)); }
      if (!cap.sinTorres) mazo.push('T1', 'T2');
      let orcos = ['O1', 'O2', 'O3'];
      if (cap.n === '25') {
        orcos = orcos.concat(['O4', 'O5', 'O6', 'O7', 'O8', 'O9'].slice(0, [2, 4, 5, 6][Math.min(ronda, 3)]));
        orcos = orcos.slice(0, Math.max(3, orcos.length - (pr.orcosGimli || 0)));
      }
      if (evs.includes('palantir')) {
        pilas.palantir = barajar(mazo.filter(c => c[0] === 'S'), rng);
        mazo = mazo.filter(c => c[0] !== 'S');
        if (n === 3) orcos = orcos.slice(1);
      }
      mazo = mazo.concat(orcos);
    } else {
      for (const s of 'HMFS') for (let v = 1; v <= 7; v++) mazo.push(s + v);
      mazo.push(...TODAS('R', 5), 'T1', 'T2', 'X1', 'X2');
      if (evs.includes('henneth')) { mazo = mazo.filter(c => !esCans(c)); mazo.push('R6', 'R7'); }
      if (evs.includes('barad') || evs.includes('henneth') || evs.includes('morgul')) { quitar(mazo, 'T1'); pool = ['T1']; }
      if (evs.includes('puerta')) { quitar(mazo, 'X2'); pool = ['X2']; }
      if (evs.includes('haradrim')) mazo.push('A8', ...TODAS('A', n === 3 ? 5 : 3));
      if (evs.includes('huestes')) pilas.orcosAparte = ['O1', 'O2', 'O3', 'O4'];
      if (evs.includes('cirith')) { mazo = mazo.filter(c => !esTorre(c) && !esCans(c)); mazo.push('H8', 'M8', 'F8', 'S8'); }
      if (cap.n === '35') pilas.ochos = ['H8', 'M8', 'F8', 'S8'];
    }
    barajar(mazo, rng);
    const sacarPerdida = () => { const i = mazo.findIndex(c => !esTorre(c) && c !== 'R1'); return mazo.splice(i, 1)[0]; };
    let handSize = null;
    if (cap.n === '25') {
      handSize = (n === 3 ? [9, 10, 11, 12] : [6, 7, 8, 9])[Math.min(ronda, 3)];
      if (ronda >= 3) perdidas.push(sacarPerdida());
    } else if (evs.includes('torech')) { pool = [sacarPerdida()]; }
    else if (evs.includes('cirith')) { perdidas.push(sacarPerdida()); }
    else if (cap.mazo === 1 && !evs.includes('wormtongue')) perdidas.push(sacarPerdida());
    let porRepartir = vacio(null).map(() => []);
    let manos;
    if (handSize) {
      manos = Array.from({ length: n }, (_, i) => mazo.slice(i * handSize, (i + 1) * handSize));
      sobra = mazo.slice(n * handSize);
      reparto = handSize;
    } else if (evs.includes('wormtongue')) {
      // 4 cartas a cada uno; luego la carta perdida y el resto
      const rest = mazo.slice(n * 4);
      manos = Array.from({ length: n }, (_, i) => mazo.slice(i * 4, (i + 1) * 4));
      const lost = rest.findIndex(c => !esTorre(c) && c !== 'R1'); perdidas.push(rest.splice(lost, 1)[0]);
      reparto = (rest.length) / n + 4;
      for (let p = 0; p < n; p++) porRepartir[p] = rest.slice((reparto - 4) * p, (reparto - 4) * (p + 1));
    } else {
      reparto = mazo.length / n;
      manos = Array.from({ length: n }, (_, i) => mazo.slice(i * reparto, (i + 1) * reparto));
    }
    const mazoRonda = [].concat(...manos, ...porRepartir, perdidas, pool, pilas.palantir, pilas.colinas.length ? [] : [], pilas.ochos, pilas.orcosAparte, sobra.length ? [] : []);
    const e = {
      juego: 'torres', capitulo, n, finAnticipado, evento: cap.evento, eventos: evs, grupo, progreso: pr,
      mazoRonda, pilas, perdidas, pool, poolOculta: evs.includes('torech'), sobra, descarte: [], descarteBalrog: [], revelada: null, balrogs: [],
      reparto, porRepartir, manos, portador: 0,
      personajes: vacio(null), amenaza: vacio(null), rango: vacio(null), modo: vacio(null),
      oculta: vacio(false), repetida: vacio(false), opciones: null,
      jinete: vacio(null), regalo: vacio(null), abierta: vacio(false),
      apartada: vacio(null), adelantada: vacio(null), guardada: vacio(null), cuerno: null, lideres: [],
      mazoAmenaza: [],
      fase: 'elegir', turno: 0, tarea: null, colaPrep: [], bloqueadas: [],
      baza: [], lider: 0, anillosAbiertos: false, paloBaza: null, extra: false,
      ganadas: vacio(null).map(() => []), bazas: vacio(0), historial: [],
      numBaza: 0, totalBazas: 0, cuota: null, jugadas: vacio(0), part: vacio(0), ultima: null,
      vacios: vacio(null).map(() => ({})),
      sabe: vacio(null).map(() => ({})),
      derrota: null, resultado: null, rngSemilla: Math.floor(rng() * 1e9),
      // propios de esta expansión
      ficha: { T1: null, T2: null }, metidas: vacio(null).map(() => []), frente: vacio(null).map(() => []),
      caballo: vacio(null), entish: null, colina: { quickbeam: null, beechbone: null, opciones: null },
      carga: null, lado: vacio(0), fijo: vacio(null), viejos: null, volteados: false,
      pasos: vacio(null), pasoDisp: [], hechoEn: vacio(null), luz: null, luzUsada: false, reveladas: vacio(null),
      eligePor: null, bazasAlGanar: vacio(null).map(() => []), orcosGanados: vacio(0),
      removidas: 0, bonoPalantir: null, ringJugado: false, dealer: pr.dealer
    };
    if (evs.includes('viejos')) {
      const ids = barajar(['gandalfw', 'saruman'], rng);
      e.viejos = { viejo1: ids[0], viejo2: ids[1] };
    }
    if (evs.includes('colinas') || pilas.colinas.length) e.pilas.colinas = pilas.colinas;
    // asignación automática del personaje que inicia
    const auto = cap.auto;
    if (cap.n === '25') {
      e.portador = (pr.dealer + ronda) % n;
      asignar(e, e.portador, 'aragornl');
      e.turno = (e.portador + 1) % n;
    } else if (auto) {
      const s = manos.findIndex(m => m.includes(auto.carta));
      e.portador = s;
      asignar(e, s, auto.id);
      if (auto.carta !== 'R1') e.ficha[auto.carta] = s;
      e.turno = (s + 1) % n;
      e.sabe = vacio(null).map(() => ({ [auto.carta]: s }));
    } else {
      e.portador = pr.dealer === null ? Math.floor(rng() * n) : pr.dealer;
      e.turno = e.portador;
    }
    if (evs.includes('henneth') || evs.includes('barad') || evs.includes('morgul')) for (let o = 0; o < n; o++) e.sabe[o].T1 = 'pool';
    e.ev0 = [];
    if (cap.grupos) e.fase = 'grupo';
    else iniciarEleccion(e);
    e.eventosIniciales = [];
    return e;
  }

  function asignar(e, p, id) { e.personajes[p] = id; }

  function iniciarEleccion(e) {
    e.fase = 'elegir';
    const cap = CAPITULOS[e.capitulo - 1];
    if (cap.auto && cap.auto.id && e.personajes[e.portador] === null) asignar(e, e.portador, cap.auto.id);
    if (e.personajes.every(x => x === null) || e.turno === undefined) e.turno = e.portador;
    let q = e.personajes[e.portador] !== null ? (e.portador + 1) % e.n : e.portador;
    e.turno = q;
    if (e.eventos.includes('cirith')) iniciarCirith(e);
  }

  function personajesElegibles(e) {
    const { pool, oblig } = config(e);
    let libres = pool.filter(x => !e.personajes.includes(x));
    const cap = CAPITULOS[e.capitulo - 1];
    // los dos Ancianos son idénticos para quien elige
    const sinElegir = e.personajes.filter(x => x === null).length;
    const faltan = oblig.filter(x => !e.personajes.includes(x));
    if (faltan.length >= sinElegir) {
      const f = libres.filter(x => faltan.includes(x));
      if (f.length) return f;
    }
    return libres;
  }

  const asientoDe = (e, id) => e.personajes.indexOf(id);
  const baseId = id => D.NOMBRES_BASE[id] || id;
  const idLogico = (e, p) => {
    const id = e.personajes[p];
    if (id === 'viejo1' || id === 'viejo2') return e.volteados ? e.viejos[id] : 'viejo';
    return id;
  };

  /* ---------- Cartas conocidas / ubicación ---------- */
  function enJuego(e, c) {
    if (e.fase === 'fin' || e.numBaza >= e.totalBazas) return false;
    if (e.manos.some(m => m.includes(c)) || e.baza.some(j => j.c === c) || e.metidas.some(m => m.includes(c)) || e.frente.some(m => m.includes(c))) return true;
    if (e.entish && e.entish.c === c) return true;
    return e.porRepartir.some(m => m.includes(c));
  }
  const fin = e => e.fase === 'fin' || (e.totalBazas > 0 && e.numBaza >= e.totalBazas);

  /* ---------- Preparación ---------- */
  function pasosDe(e, p) {
    const id = e.personajes[p];
    let pasos = PERSONAJES[id].pasos.map(x => x.slice());
    const cap = CAPITULOS[e.capitulo - 1];
    if (cap.sinCanje) pasos = pasos.filter(x => x[0] !== 'canje');
    const h = e.caballo[p];
    if (h === 'hasufel') pasos = [['perdida'], ...pasos.filter(x => x[0] !== 'meter'), ['meter', { restr: 'hasufel' }]];
    if (h === 'firefoot') pasos = pasos.map(x => x[0] === 'meter' ? ['meter', { restr: 'firefoot' }] : x);
    if (h === 'arod') pasos = [...pasos, ['meter', { restr: id === 'gimli' ? 'arodM' : 'arodF' }]];
    if (h === 'snowmane') pasos = pasos.map(x => x[0] === 'meter' ? ['meter', { k: 1 }] : x).concat([['meter', { k: 1, restr: 'snowmane' }]]);
    if (idLogico(e, p) === 'gandalfw' && (id === 'viejo1' || id === 'viejo2')) pasos = [['frente']];
    if (e.eventos.includes('voz') && id === 'saruman') pasos = [canjeVoz()];
    if (e.eventos.includes('palantir') && id === 'pippin') pasos = [['canje', { destinos: 'todos', sinNegra: true }]];
    if (e.eventos.includes('henneth')) pasos = pasos.map(x => x[0] === 'canje' ? ['canje', { ...x[1], pool: true }] : x);
    if (cap.n === '36' && id === 'gorbag' && e.n === 4) pasos = pasos.filter(x => x[0] !== 'lider');
    if (cap.n === '36' && id === 'gorbag' && e.n === 3) pasos = pasos.filter(x => x[0] !== 'canje');
    return pasos;
  }
  function canjeVoz() { return ['canje', { destinos: ['gandalfw'], sinNegra: true, entregaTorre: true }]; }

  function armarPreparacion(e) {
    const cap = CAPITULOS[e.capitulo - 1];
    const ini = e.portador;
    for (let k = 0; k < e.n; k++) {
      const p = (ini + k) % e.n;
      for (const paso of pasosDe(e, p)) e.colaPrep.push({ tipo: paso[0], p, arg: paso[1] || null });
    }
    const evs = e.eventos;
    if (evs.includes('puerta')) { const f = asientoDe(e, 'frodo'); if (f >= 0) e.colaPrep.push({ tipo: 'puertaCambio', p: f }); }
    if (evs.includes('huestes')) e.colaPrep.push({ tipo: 'huestes' });
    if (evs.includes('escaleras') || evs.includes('oscuridad')) {
      e.colaPrep.push({ tipo: 'escalones' });
    }
    if (evs.includes('torech')) { const s = asientoDe(e, 'sam'); if (s >= 0) e.colaPrep.push({ tipo: 'torech', p: s }); }
    if (evs.includes('cirith')) { const s = asientoDe(e, 'samA'); e.colaPrep.push({ tipo: 'samPerdida', p: s }); }
    if (evs.includes('luz')) e.luz = asientoDe(e, cap.luz === 'frodo' ? 'frodo' : 'samA');
  }

  function iniciarCirith(e) {
    // Sam ya está asignado; cada jugador revela 1 carta, y luego Sam asigna los personajes.
    const s = e.portador;
    const orden = [];
    for (let k = 1; k <= e.n; k++) orden.push((s + k) % e.n);
    e.colaPrep = orden.map(p => ({ tipo: 'revelar', p }));
    e.colaPrep.push({ tipo: 'asignarSam' });
    e.fase = 'prep';
    e.turno = null;
    avanzar(e, []);
  }

  const simultaneo = e => e.eventos.includes('oscuridad');

  function destinosDe(e, p, lista, arg) {
    let ids;
    if (lista === 'todos') ids = e.personajes.filter((x, i) => i !== p && x !== null);
    else ids = lista.map(x => x === 'torre' ? null : x);
    const out = [];
    for (const x of ids) {
      if (x === null) continue;
      let a;
      if (x === 'gandalfw' || x === 'saruman' && false) a = asientoDe(e, x);
      else a = asientoDe(e, x);
      if (a >= 0 && a !== p) out.push(a);
    }
    // caso Anciano de Blanco convertido: buscar por identidad lógica
    if (!out.length && lista !== 'todos') for (const id of lista) {
      for (let q = 0; q < e.n; q++) if (q !== p && e.personajes[q] && baseId(e.personajes[q]) === baseId(id) && !out.includes(q)) out.push(q);
    }
    if (arg && arg.pool && e.pool.length && !e.eventos.includes('morgul')) out.push(-2);
    if (lista.includes && lista.includes('torre') && e.pool.length && !e.eventos.includes('morgul')) out.push(-2);
    if (e.perdidas.length && e.eventos.includes('cirith') && arg && arg.perdida) out.push(-1);
    return out;
  }

  function ejecutarPaso(e, paso, ev) {
    const p = paso.p, id = p !== undefined && p !== null ? e.personajes[p] : null;
    const cap = CAPITULOS[e.capitulo - 1];
    switch (paso.tipo) {
      case 'revelar': return pedir(e, { tipo: 'revelar', p });
      case 'asignarSam': {
        e.fase = 'elegir';
        e.eligePor = e.portador;
        e.turno = (e.portador + 1) % e.n;
        e.tarea = null;
        e.faseElegir = true;
        return;
      }
      case 'canje': {
        const arg = paso.arg || {};
        const destinos = destinosDe(e, p, arg.destinos, arg);
        if (!destinos.length) { ev.push({ t: 'sinIntercambio', p }); return; }
        return pedir(e, { tipo: 'dar', p, destinos, cada: false, devolucion: true, simultaneo: simultaneo(e), dados: [], sinNegra: !!arg.sinNegra, entregaTorre: !!arg.entregaTorre });
      }
      case 'canjeCansancio': {
        const destinos = destinosDe(e, p, 'todos', { pool: e.eventos.includes('henneth') });
        if (!destinos.length) return;
        return pedir(e, { tipo: 'dar', p, destinos, cada: false, devolucion: true, simultaneo: simultaneo(e), dados: [], soloCans: true });
      }
      case 'negra': {
        const h = e.manos.findIndex(m => m.includes('T2'));
        if (h < 0 || h === p) { ev.push({ t: 'sinIntercambio', p }); return; }
        for (let o = 0; o < e.n; o++) e.sabe[o].T2 = h;
        return pedir(e, { tipo: 'dar', p, destinos: [h], cada: false, devolucion: true, simultaneo: false, dados: [], forzadaVuelta: 'T2' });
      }
      case 'devolver':
        return pedir(e, { tipo: 'devolver', p, a: paso.a, recibida: paso.recibida, simultaneo: paso.simultaneo, forzada: paso.forzada || null });
      case 'finSimultaneo': e.bloqueadas = []; return;
      case 'lider': e.lideres.push({ p }); return;
      case 'perdida': {
        if (e.perdidas.length) {
          const cs = e.perdidas.splice(0);
          e.manos[p].push(...cs);
          for (const c of cs) for (let o = 0; o < e.n; o++) e.sabe[o][c] = p;
          ev.push({ t: 'tomaPerdida', p, cartas: cs });
        }
        return;
      }
      case 'frente': {
        if (e.perdidas.length) {
          const cs = e.perdidas.splice(0);
          e.frente[p].push(...cs);
          for (const c of cs) for (let o = 0; o < e.n; o++) delete e.sabe[o][c];
          ev.push({ t: 'frente', p, cartas: cs });
        }
        return;
      }
      case 'entish': {
        const c = e.perdidas.splice(0)[0];
        e.entish = { p, c };
        ev.push({ t: 'entish', p, c });
        return;
      }
      case 'meter': {
        const arg = paso.arg || {};
        const k = arg.k || 1;
        const t = { tipo: 'meter', p, k, restr: arg.restr || null };
        if (!cartasParaMeter(e, p, t.restr).length) return;
        return pedir(e, t);
      }
      case 'colina': {
        const k = (paso.arg && paso.arg.n) || 1;
        const idq = id === 'beechbone' ? 'beechbone' : 'quickbeam';
        const pil = e.pilas.colinas;
        if (k === 1) {
          const c = pil.shift();
          e.colina[idq] = c ? valor(c) : 1;
          e.sabe.forEach(s => { s['H' + e.colina[idq]] = 'pila'; });
          ev.push({ t: 'colina', p, v: e.colina[idq] });
          return;
        }
        const a = pil.shift(), b = pil.shift();
        const op = [a, b].filter(Boolean).map(valor);
        e.colina.opciones = op;
        return pedir(e, { tipo: 'valor', p, opciones: op, colina: true });
      }
      case 'carga': return pedir(e, { tipo: 'valor', p, opciones: [2, 3, 4, 5], carga: true });
      case 'shelob': {
        const t = { tipo: 'meter', p, k: 4, apartar: true };
        e.manos[p].push(...e.pilas.ochos.splice(0));
        return pedir(e, t);
      }
      case 'puertaCambio': {
        const man = e.manos[p];
        const rango = c => esTorre(c) ? 99 : (conPalo(c) && c !== 'R1' ? valor(c) : (c === 'R1' ? 0 : -1));
        const max = Math.max(...man.map(rango));
        const top = man.filter(c => rango(c) === max);
        if (!e.pool.length) return;
        return pedir(e, { tipo: 'dar', p, destinos: [-2], cada: false, devolucion: false, simultaneo: false, dados: [], soloCartas: top, forzado: true });
      }
      case 'huestes': {
        for (let q = 0; q < e.n; q++) {
          const c = e.pilas.orcosAparte.shift();
          if (c) { e.manos[q].push(c); for (let o = 0; o < e.n; o++) e.sabe[o][c] = q; }
        }
        e.reparto += 1;
        ev.push({ t: 'reparto' });
        return;
      }
      case 'escalones': {
        e.pasoDisp = e.eventos.includes('oscuridad') ? ['primero', 'ultimo'] : ['primero'];
        const f = asientoDe(e, 'frodo');
        const orden = [];
        for (let k = 0; k < e.n; k++) orden.push((f + k) % e.n);
        e.colaPrep.unshift(...orden.map((p, i) => ({ tipo: 'paso', p, resto: e.n - i })));
        return;
      }
      case 'paso': {
        const disp = e.pasoDisp.slice();
        if (!disp.length) return;
        const quedan = paso.resto;
        const opciones = disp.slice();
        if (disp.length < quedan || e.eventos.includes('oscuridad') ? disp.length < quedan : true) opciones.push('ninguno');
        if (disp.length >= quedan) quitar(opciones, 'ninguno');
        if (opciones.length === 1) { aplicarPaso(e, p, opciones[0]); return; }
        return pedir(e, { tipo: 'paso', p, opciones });
      }
      case 'torech': {
        const sh = asientoDe(e, 'shelob');
        const c = e.pool.splice(0)[0];
        if (c) { e.manos[p].push(c); for (let o = 0; o < e.n; o++) e.sabe[o][c] = p; }
        if (sh >= 0 && sh !== p) return pedir(e, { tipo: 'dar', p, destinos: [sh], cada: false, devolucion: false, simultaneo: false, dados: [], forzado: true });
        return;
      }
      case 'samPerdida': {
        if (!e.perdidas.length) return;
        return pedir(e, { tipo: 'dar', p, destinos: [-1], cada: false, devolucion: false, simultaneo: false, dados: [], forzado: true });
      }
    }
  }
  function aplicarPaso(e, p, v) {
    if (v === 'ninguno') return;
    e.pasos[p] = v; quitar(e.pasoDisp, v);
  }

  function pedir(e, tarea) { e.tarea = tarea; e.fase = tarea.tipo; }

  function avanzar(e, ev) {
    let guarda = 0;
    while (!e.tarea && guarda++ < 400) {
      const paso = e.colaPrep.shift();
      if (!paso) { iniciarJuego(e, ev); return; }
      if (paso.tipo === 'espera') { e.fase = 'elegir'; e.tarea = null; return; }
      ejecutarPaso(e, paso, ev);
      if (e.fase === 'elegir' && e.faseElegir) return;
    }
  }
  function terminarTarea(e, ev) { e.tarea = null; avanzar(e, ev); }

  function cartasParaMeter(e, p, restr) {
    const m = e.manos[p].filter(c => c !== 'R1' || true);
    const f = {
      hasufel: null,
      firefoot: c => c[0] === 'H' || c[0] === 'S',
      arodF: c => c[0] === 'F',
      arodM: c => c[0] === 'M',
      snowmane: c => conPalo(c) && valor(c) >= 5
    }[restr];
    if (!f) return m;
    const ok = m.filter(f);
    return ok.length ? ok : m;
  }

  /* ---------- Juego de bazas ---------- */
  function iniciarJuego(e, ev) {
    e.fase = 'jugar';
    e.tarea = null;
    e.bloqueadas = [];
    e.totalBazas = e.reparto;
    e.cuota = e.manos.map(() => e.totalBazas);
    const pri = e.lideres[0];
    e.lider = pri ? pri.p : e.portador;
    e.turno = e.lider;
    for (let p = 0; p < e.n; p++) e.sabe[p] = { ...e.sabe[p] };
    ev.push({ t: 'comienzo', p: e.lider });
    iniciarBaza(e, ev);
    revisarFinAnticipado(e, ev);
  }

  function iniciarBaza(e, ev) {
    if (e.fase !== 'jugar') return;
    e.paloBaza = null;
    e.extra = false;
    if (e.eventos.includes('palantir') && e.pilas.palantir.length) {
      e.revelada = e.pilas.palantir.shift();
      ev.push({ t: 'revela', c: e.revelada });
    } else e.revelada = null;
    e.turno = e.lider;
    automatico(e, ev);
  }

  function manoDe(e, p) { return e.manos[p].concat(e.frente[p]); }

  function automatico(e, ev) {
    let v = 0;
    while (e.fase === 'jugar' && v++ < 20) {
      const p = e.turno;
      if (!manoDe(e, p).length && e.metidas[p].length) { recuperarTodas(e, p, ev); continue; }
      if (!e.baza.length && !cartasJugables(e, p).length) { derrotar(e, ev, razonSinLider(e, p), p); return; }
      return;
    }
  }
  function razonSinLider(e, p) {
    const m = manoDe(e, p);
    if (m.some(c => esOrco(c) || esHar(c))) return 'orcos';
    if (m.some(esCans)) return 'cansancio';
    if (e.eventos.includes('marismas')) return 'marismas';
    if (e.eventos.includes('voz')) return 'voz';
    if (e.eventos.includes('nazgul')) return 'nazgul';
    return 'orcos';
  }

  function actor(e) {
    if (e.fase === 'grupo' || e.fase === 'jugar') return e.turno;
    if (e.fase === 'elegir') return e.eligePor !== null && e.eligePor !== undefined ? e.eligePor : e.turno;
    if (e.fase === 'fin') return null;
    return e.tarea ? e.tarea.p : null;
  }

  const paloInicio = e => e.paloBaza;

  function puedeSolo(e, p, c) {
    // restricciones para iniciar una baza con la carta c
    if (esOrco(c) || esHar(c)) return false;
    const id = e.personajes[p];
    if (c[0] === 'R' && !e.anillosAbiertos) return false;
    if (e.eventos.includes('marismas') && c[0] === 'S') return false;
    if (e.eventos.includes('nazgul') && id === 'frodo' && c[0] === 'R') return false;
    if (e.eventos.includes('voz') && esTorre(c)) return false;
    if (e.eventos.includes('puerta') && id === 'frodo' && esCans(c) && e.numBaza === 0) return false;
    if (e.capitulo && CAPITULOS[e.capitulo - 1].n === '36') {
      if (id === 'gorbag' && c[0] === 'M') return false;
      if (id === 'shagrat' && c[0] === 'F') return false;
    }
    return true;
  }

  function cartasJugables(e, p) {
    const base = e.entish && e.entish.p === p ? e.manos[p] : manoDe(e, p);
    const mano = base;
    if (!mano.length) return [];
    const id = e.personajes[p];
    if (!e.baza.length) {
      let c = mano.filter(x => puedeSolo(e, p, x));
      if (!c.length && e.eventos.length && mano.every(x => x[0] === 'R') && !e.anillosAbiertos) c = mano.filter(x => !esOrco(x) && !esHar(x) && !(e.eventos.includes('nazgul') && id === 'frodo'));
      if (!c.length && mano.every(x => x[0] === 'R') && !e.anillosAbiertos) c = mano.slice();
      return [...new Set(c)];
    }
    const s = e.paloBaza;
    let sigue = [];
    if (s) {
      sigue = mano.filter(x => x[0] === s && conPalo(x));
      if (s === 'F' && e.eventos.includes('helm') && ((e.progreso.rondas || 0) === 3)) sigue = sigue.concat(mano.filter(esOrco));
    }
    let c;
    if (sigue.length) c = sigue;
    else c = mano.filter(x => !esCans(x));
    if (!c.length) c = mano.slice(); // solo Cansancio: forzado
    if (id === 'gollumA' && !c.some(esCans)) c = c.concat(mano.filter(esCans));
    return [...new Set(c)];
  }

  function cartasPasables(e, p) {
    const t = e.tarea;
    let m = e.manos[p].slice();
    const id = e.personajes[p];
    const ev = e.eventos;
    if (t && t.tipo === 'devolver' && t.forzada && m.includes(t.forzada)) return m.filter(c => c === t.forzada);
    if (t && t.soloCartas) return t.soloCartas.filter(c => m.includes(c));
    if (t && t.soloCans) { const x = m.filter(esCans); if (x.length) m = x; }
    if (id === 'frodo' || id === 'samA') m = m.filter(c => c !== 'R1');
    if (['aragorn'].includes(id) && e.capitulo && !ev.includes('palantir')) m = m.filter(c => c !== 'T1');
    if (id === 'treebeard') m = m.filter(c => c !== 'T1');
    if (ev.includes('voz') && id === 'saruman' && !(t && t.entregaTorre && false)) m = m.filter(c => c !== 'T2');
    if (ev.includes('palantir') && id === 'pippin') m = m.filter(c => c !== 'T2');
    if (t && t.tipo === 'dar' && t.destinos.includes(-2) && ev.includes('henneth')) m = m.filter(c => c !== 'T2');
    if (t && t.sinNegra) m = m.filter(c => c !== 'T2');
    if (t && t.forzado && !t.soloCartas) { /* cualquiera */ }
    return m.filter(c => !e.bloqueadas.includes(c));
  }

  function accionesLegales(e) {
    const p = actor(e);
    const t = e.tarea;
    switch (e.fase) {
      case 'grupo': {
        const cap = CAPITULOS[e.capitulo - 1];
        return gruposDe(cap, e.n).map((_, i) => i).filter(i => !e.progreso.grupos.includes(i)).map(g => ({ t: 'grupo', g }));
      }
      case 'elegir': return personajesElegibles(e).map(id => ({ t: 'elegir', id }));
      case 'revelar': return [...new Set(e.manos[p])].map(c => ({ t: 'revelar', c }));
      case 'dar': {
        const out = [];
        for (const a of t.destinos) for (const c of cartasPasables(e, p)) out.push({ t: 'dar', a, c });
        return out;
      }
      case 'devolver': return cartasPasables(e, p).map(c => ({ t: 'devolver', c }));
      case 'valor': return t.opciones.map(v => ({ t: 'valor', v }));
      case 'meter': return cartasParaMeter(e, p, t.restr).map(c => ({ t: 'meter', c }));
      case 'reponer': return e.manos[p].map(c => ({ t: 'reponer', c }));
      case 'paso': return t.opciones.map(v => ({ t: 'paso', v }));
      case 'jugar': {
        const out = [];
        const luz = e.luz === p && !e.luzUsada && e.paloBaza === 'S' && e.baza.length;
        for (const c of cartasJugables(e, p)) {
          if (c === 'R1') out.push({ t: 'jugar', c, ganar: true });
          out.push({ t: 'jugar', c, ganar: false });
          if (luz) out.push({ t: 'jugar', c, ganar: false, luz: true });
        }
        if (puedeRecuperar(e, p)) out.push({ t: 'recuperar' });
        if (e.metidas[p].length && e.eventos.includes('caballos')) {
          for (const k of new Set(e.metidas[p])) for (const a of new Set(e.manos[p])) if (cambioValido(e, p, a, k)) out.push({ t: 'cambiar', a, k });
        }
        return out;
      }
    }
    return [];
  }

  function cambioValido(e, p, a, k) { return a !== k; }
  function puedeRecuperar(e, p) {
    if (!e.metidas[p].length || e.baza.some(j => j.p === p)) return false;
    if (e.eventos.includes('caballos')) {
      const st = estadoObjetivo(e, p);
      return st === 'hecho' || !manoDe(e, p).length;
    }
    return true;
  }

  function moverCarta(e, c, de, a) {
    quitar(e.manos[de], c);
    e.manos[a].push(c);
    for (let o = 0; o < e.n; o++) {
      if (o === de || o === a) continue;
      for (const k in e.sabe[o]) if (e.sabe[o][k] === de || e.sabe[o][k] === a) delete e.sabe[o][k];
    }
    e.sabe[de][c] = a; e.sabe[a][c] = a;
    for (const c2 of ['T1', 'T2', 'R1']) if (c === c2 && e.ficha[c2] === undefined) { /* nada */ }
    if (c === 'R1') for (let o = 0; o < e.n; o++) e.sabe[o].R1 = a;
    if (e.ficha[c] !== undefined && e.ficha[c] !== null) e.ficha[c] = a;
  }

  function recuperarTodas(e, p, ev) {
    const cs = e.metidas[p].splice(0);
    e.manos[p].push(...cs);
    ev.push({ t: 'recuperar', p });
  }
  function recuperar1(e, p, ev) {
    const c = e.metidas[p].shift();
    if (c) e.manos[p].push(c);
    ev.push({ t: 'recuperar', p });
  }

  function anotarTorre(e, c, p) {
    if (c === 'T1' || c === 'T2') e.ficha[c] = p;
  }

  /* ¿qué carta suelta (del jugador) fija el palo? */
  function juegaCarta(e, p, c, op, ev) {
    const id = e.personajes[p];
    const liderando = e.baza.length === 0;
    let jugada = c, colocada = null;
    const tree = e.entish && e.entish.p === p;
    if (tree) {
      jugada = e.entish.c;
      colocada = c;
      quitar(e.manos[p], c);
      e.entish.c = c;
      for (const s of e.sabe) delete s[c];
    } else if (e.frente[p].includes(c) && !e.manos[p].includes(c)) {
      quitar(e.frente[p], c);
    } else quitar(e.manos[p], c);
    for (const s of e.sabe) delete s[jugada];
    if (!tree) for (const s of e.sabe) delete s[c];
    // primeras cartas sin palo
    const setter = tree && liderando ? colocada : jugada;
    if (!e.paloBaza && conPalo(setter)) e.paloBaza = setter[0];
    if (!e.paloBaza && tree && !liderando && conPalo(jugada)) e.paloBaza = jugada[0];
    if (e.paloBaza && !liderando && jugada[0] !== e.paloBaza && !(tree)) e.vacios[p][e.paloBaza] = true;
    const bono = e.eventos.includes('palantir') && id === 'pippin' && e.revelada ? valor(e.revelada) : 0;
    e.baza.push({ p, c: jugada, ganar: !!op.ganar, oculta: false, luz: !!op.luz, bono, colocada });
    anotarTorre(e, jugada, p);
    if (e.baza.length === 1 || e.baza.every(j => !conPalo(j.c) || j === e.baza[e.baza.length - 1])) { /* suit logic arriba */ }
    if (jugada[0] === 'R') e.anillosAbiertos = true;
    if (jugada === 'R1') e.ringJugado = true;
    if (op.luz) { e.luzUsada = true; }
    e.jugadas[p]++;
    ev.push({ t: 'jugar', p, c: jugada, ganar: !!op.ganar, oculta: false, luz: !!op.luz, colocada, bono });
    // derrotas inmediatas por jugar
    if (esCans(jugada) && !liderando && !tree) {
      const lib = e.baza.length === 1;
      if (!lib && !(id === 'gollumA')) { derrotar(e, ev, 'cansancio', p); return false; }
    }
    if (esCans(jugada) && liderando && false) { /* nada */ }
    // anillo → volteos al jugar el Anillo Único
    if (jugada === 'R1') volteoAnillo(e, ev);
    // Gandalf: reponer la carta del frente
    if (idLogico(e, p) === 'gandalfw' && e.entish === null && c !== jugada) { /* no aplica */ }
    return true;
  }

  function volteoAnillo(e, ev) {
    for (let q = 0; q < e.n; q++) {
      const id = e.personajes[q];
      if (id === 'smeagolL' || id === 'gollumS' || id === 'smeagolJ') {
        if (e.fijo[q] !== null) continue;
        let ok;
        if (id === 'smeagolL') { const min = Math.min(...e.bazas); ok = e.bazas[q] === min && e.bazas.filter(x => x === min).length === 1; }
        else if (id === 'gollumS') { const s = asientoDe(e, 'smeagolL'); ok = s >= 0 ? e.bazas[q] > e.bazas[s] : e.bazas[q] > Math.max(...e.bazas.filter((_, i) => i !== q)); }
        else ok = e.carga !== null && e.bazas[q] > e.carga;
        if (ok) e.fijo[q] = true; else { e.lado[q] = 1; e.fijo[q] = false; }
        ev.push({ t: 'voltea', p: q, lado: e.lado[q] });
      }
    }
  }

  function jugarCarta(e, p, c, op, ev) {
    const frenteJugada = e.frente[p].includes(c) && !e.manos[p].includes(c);
    if (!juegaCarta(e, p, c, op, ev)) return;
    if (e.fase !== 'jugar') return;
    if (frenteJugada && e.manos[p].length) { e.turnoPendiente = p; pedir(e, { tipo: 'reponer', p }); return; }
    avanzarTurno(e, p, ev);
  }

  function avanzarTurno(e, p, ev) {
    const sig = siguiente(e, p);
    if (sig !== null) { e.turno = sig; automatico(e, ev); return; }
    cerrarBaza(e, ev);
  }
  function siguiente(e, desde) {
    const veces = e.baza.length;
    const orden = e.baza.map(j => j.p);
    const porRonda = e.extra ? 2 : 1;
    for (let k = 1; k <= e.n; k++) {
      const q = (desde + k) % e.n;
      const hechas = orden.filter(x => x === q).length;
      if (hechas < porRonda && (manoDe(e, q).length || e.metidas[q].length || (e.entish && e.entish.p === q && e.entish.c))) return q;
    }
    return null;
  }

  function efectivo(e, j) { return valor(j.c) + (j.bono || 0); }

  function ganadorBaza(baza, e) {
    if (!baza.length) return null;
    const luz = baza.find(j => j.luz);
    if (luz) return luz.p;
    const unico = baza.find(j => j.c === 'R1' && j.ganar);
    if (unico) return unico.p;
    const t1 = baza.find(j => j.c === 'T1'), t2 = baza.find(j => j.c === 'T2');
    if (t1 && !t2) return t1.p;
    if (t2 && !t1) return t2.p;
    const s = e ? e.paloBaza : baza.find(j => conPalo(j.c)) && baza.find(j => conPalo(j.c)).c[0];
    if (!s) return null;
    let mejor = null;
    for (const j of baza) {
      if (j.c[0] !== s || !conPalo(j.c)) continue;
      if (!mejor) { mejor = j; continue; }
      const a = efectivo(e || {}, j), b = efectivo(e || {}, mejor);
      if (a > b || (a === b && j.bono)) mejor = j;
    }
    return mejor ? mejor.p : null;
  }

  function cerrarBaza(e, ev) {
    // Mûmakil: tras la última carta, todos juegan otra
    const ultima = e.baza[e.baza.length - 1];
    if (!e.extra && ultima && ultima.c === 'A8' && e.baza.length === e.n && e.manos.every(m => m.length || e.metidas.length)) {
      if (e.manos.every((m, q) => manoDe(e, q).length)) {
        e.extra = true; e.turno = e.lider;
        ev.push({ t: 'mumakil' });
        automatico(e, ev);
        return;
      }
    }
    const gan = ganadorBaza(e.baza, e);
    const cartas = e.baza.map(j => j.c);
    for (const j of e.baza) e.part[j.p]++;
    e.numBaza++;
    if (e.extra) e.totalBazas -= 1;
    const reg = { numero: e.numBaza, cartas: e.baza.map(j => ({ p: j.p, c: j.c, ganar: j.ganar, luz: j.luz })), ganador: gan,
      negra: cartas.includes('T2'), blanca: cartas.includes('T1'), bono: e.baza.some(j => j.bono) };
    e.historial.push(reg);
    if (gan === null) e.descarte.push(...cartas);
    else {
      e.ganadas[gan].push(...cartas); e.bazas[gan]++;
      e.bazasAlGanar[gan].push(e.metidas[gan].length);
      e.orcosGanados[gan] += cartas.filter(esOrco).length;
    }
    if (e.revelada) { e.descarte.push(e.revelada); e.revelada = null; }
    e.ultima = reg;
    e.baza = [];
    e.paloBaza = null;
    const ganoLuz = reg.cartas.some(j => j.luz);
    ev.push({ t: 'baza', p: gan, cartas: reg.cartas, numero: e.numBaza, rev: null });
    // derrotas por lo ganado
    if (gan !== null) {
      if (cartas.some(esHar) && cartas.some(c => c[0] === 'S')) { derrotar(e, ev, 'haradrim', gan); return; }
      if (e.personajes[gan] === 'theoden' && cartas.some(c => conPalo(c) && valor(c) === 8)) { derrotar(e, ev, 'theoden', gan); return; }
    }
    voltearViejos(e, ev);
    actualizarHechos(e);
    if (e.numBaza >= e.totalBazas) { terminar(e, ev, false); return; }
    if (gan !== null) e.lider = gan;
    revisarFinAnticipado(e, ev);
    if (e.fase === 'fin') return;
    iniciarBaza(e, ev);
  }

  function voltearViejos(e, ev) {
    if (!e.viejos || e.volteados) return;
    const a = asientoDe(e, 'viejo1'), b = asientoDe(e, 'viejo2');
    if (a < 0 || b < 0 || e.bazas[a] < 1 || e.bazas[b] < 1) return;
    e.volteados = true;
    // se descartan todas sus bazas ganadas
    for (const q of [a, b]) {
      const mias = e.historial.filter(h => h.ganador === q && !h.descartada);
      for (const h of mias) { h.descartada = true; e.removidas++; for (const x of h.cartas) { for (let r = 0; r < e.n; r++) quitar(e.ganadas[r], x.c); e.descarte.push(x.c); } }
      e.bazas[q] = 0; e.ganadas[q] = []; e.orcosGanados[q] = 0; e.bazasAlGanar[q] = [];
    }
    e.totalBazas -= 0;
    ev.push({ t: 'voltea', p: a, lado: 1, viejos: true });
    // Gandalf toma la carta perdida delante
    const g = e.viejos.viejo1 === 'gandalfw' ? a : b;
    if (e.perdidas.length) { e.frente[g].push(...e.perdidas.splice(0)); }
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
  const restantes = (e, p) => Math.max(0, e.totalBazas - e.numBaza);
  function conteo(e, p, min, max) {
    const w = e.bazas[p], R = restantes(e, p);
    if (w > max || w + R < min) return 'fallo';
    if (w >= min && w + R <= max) return 'hecho';
    return fin(e) ? 'fallo' : 'abierto';
  }
  function ganarN(e, p, f, k) {
    const tengo = e.ganadas[p].filter(f).length;
    if (tengo >= k) return 'hecho';
    if (fin(e)) return 'fallo';
    const quedan = e.mazoRonda.filter(c => f(c) && enJuego(e, c)).length;
    return tengo + quedan < k ? 'fallo' : 'abierto';
  }
  function exacto(e, p, f, k) {
    const tengo = e.ganadas[p].filter(f).length;
    if (tengo > k) return 'fallo';
    const quedan = e.mazoRonda.filter(c => f(c) && enJuego(e, c)).length;
    if (fin(e) || !quedan) return tengo === k ? 'hecho' : 'fallo';
    return tengo + quedan < k ? 'fallo' : 'abierto';
  }
  function nunca(e, p, f) {
    if (e.ganadas[p].some(f)) return 'fallo';
    if (fin(e) || !e.mazoRonda.some(c => f(c) && enJuego(e, c))) return 'hecho';
    return 'abierto';
  }
  const efT = e => e.totalBazas - 0;
  const negraJugador = e => { for (const h of e.historial) { const j = h.cartas.find(x => x.c === 'T2'); if (j) return j.p; } return null; };
  const idxNegra = e => { const h = e.historial.find(x => x.negra); return h ? h.numero : null; };
  const palosF = c => c[0] === 'F';
  const todasLasCartas = (e, f) => e.mazoRonda.filter(f).length;

  function mayoriaJunto(e, p, f) {
    const total = todasLasCartas(e, c => f(c) && !e.sobra.includes(c));
    const bp = negraJugador(e);
    const a = e.ganadas[p].filter(f).length;
    const b = bp !== null && bp !== p ? e.ganadas[bp].filter(f).length : 0;
    if (fin(e)) return (a + b) * 2 >= total ? 'hecho' : 'fallo';
    if (bp !== null && (a + b) * 2 >= total) return 'hecho';
    if (bp === null && a * 2 >= total) return 'hecho';
    const quedan = e.mazoRonda.filter(c => f(c) && enJuego(e, c)).length;
    return (a + b + quedan) * 2 < total ? 'fallo' : 'abierto';
  }

  function estadoBase(e, p) {
    const id = e.personajes[p];
    if (!id || !e.cuota) return 'abierto';
    return objetivo(e, p, id);
  }

  function estadoObjetivo(e, p, soloPublico = false) {
    const id = e.personajes[p];
    if (!id || !e.cuota) return 'abierto';
    const sub = [objetivo(e, p, id)];
    if (e.caballo[p] === 'hasufel') {
      const w = e.bazas[p];
      if (fin(e)) sub.push(e.metidas[p].some(c => valor(c) === w) ? 'hecho' : 'fallo');
      else sub.push(w > 8 ? 'fallo' : 'abierto');
    }
    // orden de las escaleras
    const pasoP = e.pasos[p];
    if (pasoP && e.hechoEn) {
      const otros = e.hechoEn.filter((x, q) => q !== p);
      const mio = e.hechoEn[p];
      if (pasoP === 'primero' && otros.some(x => x !== null && (mio === null || x < mio))) sub.push('fallo');
      if (pasoP === 'ultimo' && mio !== null && e.hechoEn.some((x, q) => q !== p && (x === null || x > mio))) sub.push('fallo');
    }
    return combinar(sub);
  }

  function actualizarHechos(e) {
    for (let p = 0; p < e.n; p++) {
      if (e.hechoEn[p] === null && e.personajes[p] && estadoBase(e, p) === 'hecho') e.hechoEn[p] = e.numBaza;
    }
  }

  function bazasDe(e, p, f) { return e.historial.filter(h => h.ganador === p && !h.descartada && f(h)).length; }

  function objetivo(e, p, id) {
    const w = e.bazas[p], R = restantes(e, p);
    const T = e.totalBazas;
    const lg = idLogico(e, p);
    switch (id) {
      case 'aragorn': {
        const bp = negraJugador(e);
        const a = w, b = bp !== null && bp !== p ? e.bazas[bp] : 0;
        const M = T - e.removidas;
        if (fin(e)) return (a + b) * 2 >= M ? 'hecho' : 'fallo';
        if ((a + b) * 2 >= M && bp !== null) return 'hecho';
        return (a + b + R) * 2 < M ? 'fallo' : 'abierto';
      }
      case 'boromir': {
        const jn = idxNegra(e);
        const antes = bazasDe(e, p, h => jn === null || h.numero < jn);
        const despues = bazasDe(e, p, h => jn !== null && h.numero > jn);
        if (despues > 0) return 'fallo';
        if (jn !== null && antes < 2) return 'fallo';
        if (fin(e)) return antes >= 2 ? 'hecho' : 'fallo';
        return 'abierto';
      }
      case 'legolas': return ganarN(e, p, c => c[0] === 'F', e.n === 3 ? 6 : 4);
      case 'gimli': return ganarN(e, p, c => c[0] === 'M', e.n === 3 ? 6 : 4);
      case 'eomer': return ganarN(e, p, esOrco, 2);
      case 'grishnakh': case 'ugluk': {
        const o = asientoDe(e, id === 'grishnakh' ? 'ugluk' : 'grishnakh');
        if (o < 0) return 'abierto';
        const d = Math.abs(w - e.bazas[o]);
        if (fin(e)) return d === 0 ? 'hecho' : 'fallo';
        return d > R * 2 ? 'fallo' : 'abierto';
      }
      case 'merry': return conteo(e, p, 1, 2);
      case 'pippin': {
        let falta = 0, min = 99;
        for (let q = 0; q < e.n; q++) {
          if (q === p) continue;
          falta += Math.max(0, w - e.bazas[q]);
          min = Math.min(min, e.bazas[q]);
          if (e.bazas[q] + R < w) return 'fallo';
        }
        if (fin(e)) return w <= min ? 'hecho' : 'fallo';
        return w + R <= min ? 'hecho' : 'abierto';
      }
      case 'treebeard': return mayoriaJunto(e, p, palosF);
      case 'quickbeam': {
        const v = e.colina.quickbeam;
        if (v === null) return 'abierto';
        return ganarN(e, p, c => c[0] === 'F' && valor(c) === v, 1);
      }
      case 'beechbone': {
        const v = e.colina.beechbone;
        if (v === null) return 'abierto';
        return exacto(e, p, palosF, v);
      }
      case 'viejo1': case 'viejo2': {
        if (!e.volteados) return fin(e) ? 'fallo' : 'abierto';
        return e.viejos[id] === 'gandalfw' ? conteo(e, p, 2, 99) : conteo(e, p, 0, 0);
      }
      case 'gandalfw': return conteo(e, p, 2, 99);
      case 'saruman': return conteo(e, p, 0, 0);
      case 'theoden': {
        if (e.ganadas[p].some(c => conPalo(c) && valor(c) === 8)) return 'fallo';
        for (let r = 1; r <= 7; r++) if (e.ganadas[p].filter(c => conPalo(c) && valor(c) === r).length >= 3) {
          return e.mazoRonda.some(c => conPalo(c) && valor(c) === 8 && enJuego(e, c)) ? 'abierto' : 'hecho';
        }
        if (fin(e)) return 'fallo';
        let posible = false;
        for (let r = 1; r <= 7; r++) { const q = e.mazoRonda.filter(c => conPalo(c) && valor(c) === r && enJuego(e, c)).length; if (e.ganadas[p].filter(c => conPalo(c) && valor(c) === r).length + q >= 3) posible = true; }
        return posible ? 'abierto' : 'fallo';
      }
      case 'eowyn': {
        const k = e.n === 3 ? 2 : 1;
        const n = e.historial.filter(h => h.ganador === p && !h.descartada && (() => { const j = h.cartas.find(x => x.p === p); return j && conPalo(j.c) && valor(j.c) <= 6; })()).length;
        if (n >= k) return 'hecho';
        return fin(e) || n + R < k ? 'fallo' : 'abierto';
      }
      case 'aragornl': return conteo(e, p, e.n === 3 ? 2 : 1, 99);
      case 'legolasc': return ganarN(e, p, esOrco, 1);
      case 'gimlic': return ganarN(e, p, esOrco, (e.progreso.orcosGimli || 0) + 1);
      case 'hama': {
        const jn = idxNegra(e);
        const antes = bazasDe(e, p, h => jn === null || h.numero < jn);
        if (antes >= 1) return 'hecho';
        if (jn !== null || fin(e) || R < 1) return 'fallo';
        return 'abierto';
      }
      case 'erkenbrand': {
        const ult = e.historial.find(h => h.numero === T);
        if (w + R < 3) return 'fallo';
        if (ult && ult.ganador !== p) return 'fallo';
        return ult && ult.ganador === p && w >= 3 ? 'hecho' : (fin(e) ? 'fallo' : 'abierto');
      }
      case 'gamling': return conteo(e, p, 2, 99);
      case 'shadowfax': {
        const a = e.bazasAlGanar[p];
        if (w > 2 || a.some(x => x !== 0 && x !== 2)) return 'fallo';
        if (w === 2 && a.includes(0) && a.includes(2)) return 'hecho';
        if (w === 2) return 'fallo';
        return fin(e) || w + R < 2 ? 'fallo' : 'abierto';
      }
      /* Parte 2 */
      case 'frodo': return e.carga === null ? 'abierto' : exacto(e, p, c => c[0] === 'R', e.carga);
      case 'sam': {
        if (e.carga === null) return 'abierto';
        if (e.eventos.includes('oscuridad')) return exacto(e, p, c => c[0] === 'H', e.carga);
        return ganarN(e, p, c => c[0] === 'H', e.carga);
      }
      case 'smeagolL': case 'gollumS': {
        const lado = e.lado[p], fx = e.fijo[p];
        if (fx === true) return 'hecho';
        const otro = asientoDe(e, id === 'smeagolL' ? 'gollumS' : 'smeagolL');
        if (!e.ringJugado && !fin(e)) return 'abierto';
        if (otro < 0) return 'abierto';
        if (id === 'smeagolL') return fin(e) ? (w > e.bazas[otro] ? 'hecho' : 'fallo') : (e.bazas[otro] - w >= R + 1 && false ? 'fallo' : (w - e.bazas[otro] > R ? 'hecho' : 'abierto'));
        return fin(e) ? (w < e.bazas[otro] ? 'hecho' : 'fallo') : 'abierto';
      }
      case 'smeagolJ': {
        const fx = e.fijo[p];
        if (e.carga === null) return 'abierto';
        if (fx === true) return 'hecho';
        if (e.lado[p] === 0 && !e.ringJugado) return w > e.carga ? 'abierto' : 'abierto';
        return conteo(e, p, e.carga, e.carga);
      }
      case 'gollumW': return ganarN(e, p, c => conPalo(c) && valor(c) === 2, 3);
      case 'smeagolM': return exacto(e, p, c => conPalo(c) && valor(c) === 2, 1);
      case 'mablung': {
        const malo = c => !(c[0] === 'F' || c[0] === 'S' || c[0] === 'A');
        if (e.ganadas[p].some(malo)) return 'fallo';
        if (fin(e)) return w >= 1 ? 'hecho' : 'fallo';
        return w >= 1 && !e.mazoRonda.some(c => malo(c) && enJuego(e, c)) ? 'hecho' : (w + R < 1 ? 'fallo' : 'abierto');
      }
      case 'faramir': {
        const jn = idxNegra(e);
        const despues = bazasDe(e, p, h => jn !== null && h.numero > jn);
        if (despues >= 2) return 'hecho';
        if (fin(e)) return 'fallo';
        return despues + R < 2 ? 'fallo' : 'abierto';
      }
      case 'gollumE': {
        const s = asientoDe(e, 'sam');
        const hills = c => c[0] === 'H';
        const mios = e.ganadas[p].filter(hills).length;
        const del = s >= 0 ? e.ganadas[s].filter(hills).length : 0;
        const total = e.mazoRonda.filter(hills).length;
        for (let q = 0; q < e.n; q++) if (q !== p && q !== s && e.ganadas[q].some(hills)) return 'fallo';
        if (fin(e)) return mios + del >= total ? 'hecho' : 'fallo';
        return !e.mazoRonda.some(c => hills(c) && enJuego(e, c)) ? (mios + del >= total ? 'hecho' : 'fallo') : 'abierto';
      }
      case 'gollumA': case 'shelob': return conteo(e, p, 0, 0);
      case 'samA': {
        const f = asientoDe(e, 'frodoP');
        if (f < 0) return 'abierto';
        for (const h of e.historial) if (h.numero <= T - 2 && h.ganador !== p && h.ganador !== f) return 'fallo';
        if (fin(e)) return w > e.bazas[f] ? 'hecho' : 'fallo';
        return 'abierto';
      }
      case 'frodoP': {
        const s = asientoDe(e, 'samA');
        const prim = e.historial[0];
        if (prim && prim.ganador !== p) return 'fallo';
        const hs = e.historial.find(h => h.ganador === s);
        if (hs && e.historial.some(h => h.numero > hs.numero && h.ganador === p)) return 'fallo';
        if (fin(e)) return prim && prim.ganador === p ? 'hecho' : 'fallo';
        return 'abierto';
      }
      case 'gorbag': {
        const gano = e.historial.filter(h => h.ganador === p).map(h => h.numero);
        const meta = e.n === 3 ? [T - 1, T] : [T - 1];
        if (gano.some(x => !meta.includes(x))) return 'fallo';
        if (fin(e)) return meta.every(x => gano.includes(x)) ? 'hecho' : 'fallo';
        return 'abierto';
      }
      case 'shagrat': {
        const gano = e.historial.filter(h => h.ganador === p).map(h => h.numero);
        if (gano.some(x => x !== T)) return 'fallo';
        if (fin(e)) return gano.includes(T) ? 'hecho' : 'fallo';
        return 'abierto';
      }
    }
    return 'abierto';
  }

  /* ---------- Fin de ronda ---------- */
  function faltantes(e, pr) {
    const cap = CAPITULOS[e.capitulo - 1];
    if (cap.grupos) return gruposDe(cap, e.n).map((g, i) => pr.grupos.includes(i) ? null : g.nombre).filter(Boolean);
    return requeridos(cap, e.n).filter(x => !pr.completados.includes(x)).map(x => PERSONAJES[x].nombre);
  }

  function terminar(e, ev, anticipado) {
    const cap = CAPITULOS[e.capitulo - 1];
    const est = e.personajes.map((_, p) => estadoObjetivo(e, p));
    const cumplidos = est.map(x => x === 'hecho');
    const pr = JSON.parse(JSON.stringify(e.progreso));
    pr.rondas++;
    let victoria;
    let derrotaCap = e.derrota;
    const asedio = cap.n === '25';
    if (asedio) {
      const ar = asientoDe(e, 'aragornl');
      victoria = !e.derrota && ar >= 0 && cumplidos[ar];
      if (!victoria && !e.derrota && ar >= 0) derrotaCap = { razon: 'aragorn', p: ar };
      if (victoria || e.derrota === null) {
        e.personajes.forEach((id, p) => {
          if (!cumplidos[p] || id === 'aragornl') return;
          if (!pr.completados.includes(id)) pr.completados.push(id);
          if (id === 'legolasc') pr.orcosGimli = (pr.orcosGimli || 0) + e.orcosGanados[p];
          if (id === 'gimlic') pr.orcosGimli = 0;
        });
      }
    } else victoria = !e.derrota && cumplidos.every(Boolean) && (!e.viejos || e.volteados);
    if (!e.derrota && e.viejos && !e.volteados) { victoria = false; }
    if (victoria && !asedio) {
      e.personajes.forEach(id => { if (!pr.completados.includes(id)) pr.completados.push(id); });
      if (e.grupo !== null && !pr.grupos.includes(e.grupo)) pr.grupos.push(e.grupo);
    }
    let capituloGanado = false;
    if (asedio) {
      const completo = requeridos(cap, e.n).filter(x => x !== 'aragornl').every(x => pr.completados.includes(x));
      capituloGanado = victoria && completo;
      if (!capituloGanado && pr.rondas >= 4) { derrotaCap = derrotaCap || { razon: 'asedio', p: null }; victoria = false; }
    } else capituloGanado = victoria && capituloTerminado(e.capitulo, pr, e.n);
    if (asedio && derrotaCap && !e.derrota) e.derrota = derrotaCap;
    e.resultado = { victoria, cumplidos, anticipado, mithril: null, derrota: e.derrota || (asedio ? derrotaCap : null), progreso: pr, capituloGanado };
    e.fase = 'fin';
    e.tarea = null;
    ev.push({ t: 'fin' });
  }

  function revisarFinAnticipado(e, ev) {
    if (!e.finAnticipado || e.fase !== 'jugar' || e.baza.length) return;
    if (CAPITULOS[e.capitulo - 1].n === '25') return;
    const est = e.personajes.map((_, p) => estadoObjetivo(e, p));
    const fallos = est.filter(x => x === 'fallo').length;
    if (fallos > 0 || (!est.includes('abierto') && !(e.viejos && !e.volteados))) terminar(e, ev, true);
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
        { const cap = CAPITULOS[e.capitulo - 1]; const gr = gruposDe(cap, e.n)[ac.g]; e.eventos = cap.eventos.concat(gr.evento ? [gr.evento] : []); }
        iniciarEleccion(e);
        break;
      case 'elegir': {
        const q = e.turno;
        asignar(e, q, ac.id);
        ev.push({ t: 'elegir', p: q, id: ac.id });
        if (e.personajes.includes(null)) {
          let r = (q + 1) % e.n;
          while (e.personajes[r] !== null) r = (r + 1) % e.n;
          e.turno = r;
        } else {
          e.fase = 'prep'; e.eligePor = null; e.faseElegir = false;
          if (e.porRepartir.some(x => x.length)) { for (let q = 0; q < e.n; q++) { e.manos[q].push(...e.porRepartir[q]); e.porRepartir[q] = []; } }
          // caballos asignados a mano
          if (CAPITULOS[e.capitulo - 1].caballos) asignarCaballos(e);
          armarPreparacion(e); avanzar(e, ev);
        }
        break;
      }
      case 'revelar':
        e.reveladas[p] = ac.c;
        for (let o = 0; o < e.n; o++) e.sabe[o][ac.c] = p;
        ev.push({ t: 'revelar', p, c: ac.c });
        terminarTarea(e, ev);
        break;
      case 'dar': {
        if (ac.a === -2) {
          const sacada = e.pool[0];
          quitar(e.manos[p], ac.c);
          e.pool = [ac.c];
          if (sacada) { e.manos[p].push(sacada); for (let o = 0; o < e.n; o++) e.sabe[o][sacada] = p; }
          for (const s of e.sabe) delete s[ac.c];
          if (sacada === 'T1' || sacada === 'T2') e.ficha[sacada] = e.ficha[sacada] === null ? null : p;
          ev.push({ t: 'cambioPool', p, c: ac.c, toma: sacada });
          terminarTarea(e, ev);
          break;
        }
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
        if (t.devolucion) {
          const pasos = t.dados.map(d => ({ tipo: 'devolver', p: d.a, a: p, recibida: d.c, simultaneo: t.simultaneo, forzada: t.forzadaVuelta || null }));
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
      case 'valor':
        if (t.carga) { e.carga = ac.v; ev.push({ t: 'carga', p, v: ac.v }); }
        else if (t.colina) {
          const idq = e.personajes[p] === 'beechbone' ? 'beechbone' : 'quickbeam';
          e.colina[idq] = ac.v; ev.push({ t: 'colina', p, v: ac.v });
        }
        terminarTarea(e, ev);
        break;
      case 'meter': {
        quitar(e.manos[p], ac.c);
        if (t.apartar) { e.descarte.push(ac.c); }
        else e.metidas[p].push(ac.c);
        for (const s of e.sabe) delete s[ac.c];
        e.sabe[p][ac.c] = p;
        ev.push({ t: 'meter', p, c: ac.c });
        t.k--;
        if (t.k > 0 && cartasParaMeter(e, p, t.restr).length) break;
        terminarTarea(e, ev);
        break;
      }
      case 'paso':
        aplicarPaso(e, p, ac.v);
        ev.push({ t: 'paso', p, v: ac.v });
        terminarTarea(e, ev);
        break;
      case 'reponer': {
        quitar(e.manos[p], ac.c);
        e.frente[p].push(ac.c);
        for (const s of e.sabe) delete s[ac.c];
        ev.push({ t: 'frente', p, cartas: [ac.c] });
        e.tarea = null; e.fase = 'jugar';
        avanzarTurno(e, p, ev);
        break;
      }
      case 'recuperar':
        recuperarTodas(e, p, ev);
        break;
      case 'cambiar': {
        const i = e.metidas[p].indexOf(ac.k);
        quitar(e.manos[p], ac.a);
        e.metidas[p][i] = ac.a;
        e.manos[p].push(ac.k);
        ev.push({ t: 'cambiar', p });
        break;
      }
      case 'jugar':
        jugarCarta(e, p, ac.c, ac, ev);
        break;
    }
    return ev;
  }

  function asignarCaballos(e) {
    const a = asientoDe(e, 'aragorn'), em = asientoDe(e, 'eomer'), th = asientoDe(e, 'theoden');
    let le = asientoDe(e, 'legolas'); if (le < 0) le = asientoDe(e, 'gimli');
    if (a >= 0) e.caballo[a] = 'hasufel';
    if (em >= 0) e.caballo[em] = 'firefoot';
    if (th >= 0) e.caballo[th] = 'snowmane';
    if (le >= 0) e.caballo[le] = 'arod';
  }

  const BASE = TODAS('H', 8);
  const MOTOR2 = { palo, valor, barajar, nuevaRonda, actor, accionesLegales, aplicar, cartasJugables,
    cartasPasables, personajesElegibles, estadoObjetivo, ganadorBaza, asientoDe, config, participa: () => true,
    eventosDisponibles, capituloTerminado, progresoVacio, requeridos, mithrilDisponible: () => false, faltantes, gruposDe,
    idLogico, conPalo, esOrco, esTorre, esCans, esHar, BASE, MAZO: [] };
  if (node) module.exports = MOTOR2; else g.MOTOR2 = MOTOR2;
})(typeof window !== 'undefined' ? window : globalThis);
