/* Interfaz. Las reglas están en motor.js y las decisiones de los bots en bots.js. */
(function () {
  const VERSION = ((document.currentScript && document.currentScript.src || '').match(/[?&]v=(\d+)/) || [])[1] || '?';
  let PALOS, PERSONAJES, CAPITULOS, JINETES, REGALOS, EVENTOS, M, BOT;
  let JUEGO = 'comunidad';
  let JUEGO_AJ = 'comunidad'; // juego al que pertenecen el capítulo, superados y progreso de «ajustes»
  const NOMBRE_JUEGO = { comunidad: 'La Comunidad del Anillo', torres: 'Las Dos Torres' };
  // Cambia entre los juegos (La Comunidad del Anillo / Las Dos Torres): datos, reglas y bots.
  function enlazar(j) {
    JUEGO = j;
    const D = j === 'torres' ? DATOS2 : DATOS;
    ({ PALOS, PERSONAJES, CAPITULOS, JINETES, REGALOS, EVENTOS } = D);
    M = j === 'torres' ? MOTOR2 : MOTOR;
    BOT = j === 'torres' ? BOTS2 : BOTS;
  }
  const TT = () => JUEGO === 'torres';
  // Clave de imagen: las cartas de Las Dos Torres llevan el prefijo tt_ en el paquete.
  const ALIAS_TT = { anillo_si: 'anillo_color', anillo_no: 'anillo_gris' };
  const K = k => (JUEGO === 'torres' && !/^(mapa)$/.test(k) ? 'tt_' + (ALIAS_TT[k] || k) : k);
  const url = k => ARTE.url(K(k));
  const tiene = k => ARTE.tiene(K(k));
  const imgCap = c => (c.img !== undefined ? c.img : c.n);

  const $ = s => document.querySelector(s);
  const escena = $('#escena'), vista = $('#vista'), modal = $('#modal'), zoom = $('#zoom'), efectos = $('#efectos');
  let YO = 0; // asiento del jugador en este dispositivo (en línea, el que asigna el anfitrión)

  const VELOCIDADES = { Lento: 2400, Normal: 1600, 'Rápido': 950 };
  const VUELO = { Lento: 680, Normal: 560, 'Rápido': 430 };
  const NOMBRES_BOTS = ['Mono', 'Ggnomo', 'Carlos', 'Max', 'Joaquin'];

  const memoria = {
    leer() { try { return JSON.parse(localStorage.getItem('lotr-bazas')) || {}; } catch { return {}; } },
    guardar(d) { try { localStorage.setItem('lotr-bazas', JSON.stringify(d)); } catch { /* sin almacenamiento */ } }
  };
  const ajustes = { capitulo: 1, jugadores: 4, finAnticipado: true, velocidad: 'Normal', voz: true, musica: true, sonidos: true, superados: [], conReal: [], progreso: {}, juego: 'comunidad', juegos: {}, libre: false, ...memoria.leer() };
  if (!ajustes.juegos) ajustes.juegos = {};
  if (ajustes.juego !== 'torres') ajustes.juego = 'comunidad';
  enlazar(ajustes.juego); JUEGO_AJ = ajustes.juego;
  // Nombres anteriores del ritmo: el antiguo «Lenta» es el nuevo «Normal».
  ajustes.velocidad = { Lenta: 'Normal', Normal: 'Rápido', 'Rápida': 'Rápido' }[ajustes.velocidad] || ajustes.velocidad;
  if (!VELOCIDADES[ajustes.velocidad]) ajustes.velocidad = 'Normal';
  if (!ajustes.progreso) ajustes.progreso = {};
  // Cada juego guarda aparte su capítulo, capítulos superados y progreso; los de arriba son los del juego activo.
  const guardarAjustes = () => {
    ajustes.juegos[JUEGO_AJ] = { capitulo: ajustes.capitulo, superados: ajustes.superados, conReal: ajustes.conReal, progreso: ajustes.progreso };
    ajustes.juego = JUEGO_AJ;
    memoria.guardar(ajustes);
  };
  function cambiarJuego(j) {
    if (j === JUEGO_AJ) { enlazar(j); return; }
    ajustes.juegos[JUEGO_AJ] = { capitulo: ajustes.capitulo, superados: ajustes.superados, conReal: ajustes.conReal, progreso: ajustes.progreso };
    const g = ajustes.juegos[j] || { capitulo: 1, superados: [], conReal: [], progreso: {} };
    ajustes.capitulo = g.capitulo; ajustes.superados = g.superados; ajustes.conReal = g.conReal || []; ajustes.progreso = g.progreso;
    if (!capituloAbierto(ajustes.capitulo)) ajustes.capitulo = ultimoAbierto();
    JUEGO_AJ = j;
    enlazar(j);
    guardarAjustes();
  }

  function avisoBloqueo(i) {
    const c = CAPITULOS[i - 1];
    ventana(`<div class="caja"><h2>Capítulo ${c.n} cerrado</h2>
      <p>Los capítulos se abren de a uno: para jugar el ${c.n} hay que superar antes el ${CAPITULOS[i - 2].n}
      <b>en línea, con al menos otra persona</b>. Las partidas contra bots sirven para practicar, pero no abren capítulos.</p>
      <div class="fila"><button data-act="cerrar">Entendido</button></div></div>`, menu);
  }

  function avisoJuegoCerrado() {
    ventana(`<div class="caja"><h2>Las Dos Torres está cerrado</h2>
      <p>Se abre al terminar <b>La Comunidad del Anillo</b>: hay que superar el capítulo 18 en línea, con al menos otra persona.</p>
      <div class="fila"><button data-act="cerrar">Entendido</button></div></div>`, () => elegirJuego(destinoActual));
  }

  /* ---------- Desbloqueos ----------
     Un capítulo se abre al superar el anterior jugando en línea con al menos otra persona.
     Las Dos Torres se abren al terminar así el capítulo 18 de La Comunidad. */
  const conRealDe = j => (j === JUEGO_AJ ? ajustes.conReal : ((ajustes.juegos[j] || {}).conReal || [])) || [];
  const capituloAbierto = i => ajustes.libre || i === 1 || conRealDe(JUEGO_AJ).includes(i - 1);
  const ultimoAbierto = () => { let i = 1; while (capituloAbierto(i + 1)) i++; return i; };
  const juegoAbierto = j => ajustes.libre || j === 'comunidad' || conRealDe('comunidad').includes(18);

  let J = null;          // partida en curso
  let manejadores = {};  // acciones de los botones visibles
  let audio = null;

  /* ---------- música y sonidos (desde el paquete propio o la carpeta audio/) ----------
     La música y los sonidos se decodifican y suenan con Web Audio; la narración usa un <audio>. */
  const LISTAS = { menu: ['m_menu'], comunidad: ['m_comunidad1', 'm_comunidad2', 'm_comunidad3'], torres: ['m_torres1', 'm_torres2', 'm_torres3', 'm_torres4'], victoria: ['m_victoria'], derrota: ['m_derrota'] };
  const listaJuego = () => (JUEGO === 'torres' ? 'torres' : 'comunidad');
  // Ganancia por pista (igualada según el volumen medio de cada archivo)
  const GANANCIA = { m_menu: 0.85, m_comunidad1: 1, m_comunidad2: 0.75, m_comunidad3: 0.85, m_torres1: 0.35, m_torres2: 0.6, m_torres3: 0.4, m_torres4: 0.4, m_victoria: 0.5, m_derrota: 0.6 };
  const audioUrl = k => ARTE.voz('audio/' + k + '.mp3');
  let listaActual = null, deseada = null, pistas = [], indice = 0, fichaMusica = 0, ultimoSonido = 0;
  // Todo el audio (música y sonidos) va por Web Audio: en iPhone es lo único que suena de forma fiable.
  let ctxAudio = null, cargandoSfx = false, estadoMusica = '', actual = null, bufMusica = null;
  const sfx = {};
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* */ }
  function contextoAudio() {
    if (!ctxAudio) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { ctxAudio = new C(); } catch { return null; }
    }
    return ctxAudio;
  }
  async function cargarSfx() {
    const ctx = contextoAudio();
    if (!ctx || cargandoSfx) return;
    cargandoSfx = true;
    try {
      for (const i of [1, 2, 3]) {
        const k = 's_carta' + i, u = audioUrl(k);
        if (!u || (sfx[k] && sfx[k].u === u)) continue;
        const datos = await (await fetch(u)).arrayBuffer();
        const buf = await new Promise((ok, mal) => ctx.decodeAudioData(datos, ok, mal));
        sfx[k] = { u, buf };
      }
    } catch { /* sin sonidos */ } finally { cargandoSfx = false; }
  }

  const bufs = new Map(); // url -> promesa del buffer decodificado (máximo 2)
  function bufferDe(k) {
    const ctx = contextoAudio(), u = audioUrl(k);
    if (!ctx || !u) return Promise.resolve(null);
    if (!bufs.has(u)) {
      const prom = (async () => {
        const datos = await (await fetch(u)).arrayBuffer();
        return new Promise((ok, mal) => ctx.decodeAudioData(datos, ok, mal));
      })();
      prom.catch(() => bufs.delete(u));
      bufs.set(u, prom);
      while (bufs.size > 2) bufs.delete(bufs.keys().next().value);
    }
    return bufs.get(u);
  }
  function silenciar(p, ms) {
    if (!p) return;
    try {
      const t = ctxAudio.currentTime;
      p.g.gain.cancelScheduledValues(t); p.g.gain.setValueAtTime(p.g.gain.value, t); p.g.gain.linearRampToValueAtTime(0, t + ms / 1000);
    } catch { /* */ }
    p.fuente.onended = null;
    setTimeout(() => { try { p.fuente.stop(); p.fuente.disconnect(); } catch { /* */ } }, ms + 80);
  }
  function apagarMusica(rapido) {
    ++fichaMusica; listaActual = null; estadoMusica = '';
    silenciar(actual, rapido ? 300 : 900); actual = null;
  }
  // La pista anterior sigue sonando hasta que la nueva está lista (sin silencios) y entonces se funden.
  async function tocarPista() {
    const ficha = fichaMusica, lista = listaActual, k = pistas[indice % pistas.length], ctx = contextoAudio();
    if (!ctx) { estadoMusica = 'sin Web Audio'; return; }
    estadoMusica = 'cargando';
    let buf;
    try { buf = await bufferDe(k); } catch {
      if (ficha === fichaMusica) {
        estadoMusica = 'no se pudo decodificar';
        // Sin las pistas de Las Dos Torres se usa la música de la Comunidad.
        if (lista === 'torres' && /^m_torres/.test(k)) { pistas = LISTAS.comunidad.filter(audioUrl); indice = 0; if (pistas.length) tocarPista(); }
      }
      return;
    }
    if (ficha !== fichaMusica || !buf) return;
    const f = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime;
    f.buffer = buf; f.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(GANANCIA[k] || 0.7, t + 1.2);
    const mia = { fuente: f, g };
    f.onended = () => {
      if (actual !== mia) return;
      actual = null;
      if (lista === 'victoria' || lista === 'derrota') { listaActual = null; return; }
      if (ficha !== fichaMusica) return;
      indice++; tocarPista();
    };
    f.start(0);
    const vieja = actual; actual = mia; estadoMusica = '';
    silenciar(vieja, 1000);
    (window.__musica = window.__musica || []).push(k);
    if (pistas.length > 1) setTimeout(() => { if (ficha === fichaMusica) bufferDe(pistas[(indice + 1) % pistas.length]).catch(() => {}); }, 4000);
  }
  function poner(lista) {
    deseada = lista;
    if (!ajustes.musica || !lista) { apagarMusica(); return; }
    if (listaActual === lista) return;
    let ps = LISTAS[lista].filter(audioUrl);
    if (!ps.length && lista === 'torres') ps = LISTAS.comunidad.filter(audioUrl);
    if (!ps.length) { apagarMusica(); return; }
    ++fichaMusica;
    listaActual = lista; pistas = ps; indice = Math.floor(Math.random() * Math.min(ps.length, 2)); // empieza por una pista corta
    tocarPista();
  }
  function textoMusica() {
    if (!ajustes.musica || !listaActual) return '';
    const e = estadoMusica || (ctxAudio && ctxAudio.state !== 'running' ? 'audio ' + ctxAudio.state : '');
    return e ? ' (' + e + ')' : '';
  }
  function sonido() {
    if (!ajustes.sonidos) return;
    const ahora = performance.now();
    if (ahora - ultimoSonido < 70) return;
    ultimoSonido = ahora;
    const ctx = contextoAudio();
    const k = 's_carta' + (1 + Math.floor(Math.random() * 3)), u = audioUrl(k);
    if (!ctx || !u) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    if (!sfx[k] || sfx[k].u !== u) { cargarSfx(); return; }
    const fuente = ctx.createBufferSource(), vol = ctx.createGain();
    fuente.buffer = sfx[k].buf;
    vol.gain.value = 0.8;
    fuente.connect(vol); vol.connect(ctx.destination);
    fuente.start(0);
    window.__sfx = (window.__sfx || 0) + 1;
  }
  // Primer toque: activa el audio y retoma la música pendiente.
  function alTocar() {
    const ctx = contextoAudio();
    if (ctx && ctx.state !== 'running') {
      ctx.resume().catch(() => {});
      try { const b = ctx.createBuffer(1, 1, 22050), f = ctx.createBufferSource(); f.buffer = b; f.connect(ctx.destination); f.start(0); } catch { /* */ }
    }
    cargarSfx();
    revisarAudio();
    if (ajustes.musica && !listaActual && deseada && deseada !== 'victoria' && deseada !== 'derrota' && !audio) poner(deseada);
  }
  // iPhone: al bloquear la pantalla el audio queda interrumpido y no vuelve solo, aunque diga «running».
  // Si el reloj del contexto no avanza, se rehace todo desde cero.
  let rehaciendo = false;
  async function rehacerAudio() {
    if (rehaciendo) return;
    rehaciendo = true;
    const lista = deseada;
    try { if (ctxAudio) await ctxAudio.close(); } catch { /* */ }
    ctxAudio = null; actual = null; listaActual = null; estadoMusica = '';
    ++fichaMusica;
    bufs.clear();
    for (const k in sfx) delete sfx[k];
    cargarSfx();
    if (ajustes.musica && lista) poner(lista);
    rehaciendo = false;
  }
  async function revisarAudio() {
    const ctx = ctxAudio;
    if (!ctx || rehaciendo) return;
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* */ } }
    if (ctx.state !== 'running') { rehacerAudio(); return; }
    const t0 = ctx.currentTime;
    await new Promise(r => setTimeout(r, 400));
    if (ctxAudio === ctx && ctx.currentTime === t0) rehacerAudio();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisarAudio(); });
  window.addEventListener('pageshow', () => revisarAudio());
  window.addEventListener('focus', () => revisarAudio());
  ['pointerup', 'touchend', 'click'].forEach(t => document.addEventListener(t, alTocar, true));

  /* ---------- escala: lienzo horizontal 1280x620 o vertical 620x(según el teléfono) ---------- */
  let escala = 1, vertical = false, ancho = 1280, alto = 620;
  let omitirRelato = 0; // capítulo reiniciado: se salta la presentación
  let dirMenu = 0, ultimoDeslizar = 0; // cambio de capítulo en el menú: sentido de la animación y último deslizamiento
  let redibujar = () => {};
  function ajustarEscala() {
    const w = window.innerWidth, h = window.innerHeight;
    vertical = h > w;
    ancho = vertical ? 620 : 1280;
    alto = vertical ? Math.round(Math.min(1380, Math.max(1140, 620 * h / w))) : 620;
    escala = Math.min(w / ancho, h / alto);
    escena.classList.toggle('vertical', vertical);
    escena.style.width = ancho + 'px';
    escena.style.height = alto + 'px';
    escena.style.transform = `translate(-50%, -50%) scale(${escala})`;
  }
  window.addEventListener('resize', () => { ajustarEscala(); ocultarZoom(); cancelarArrastre(); redibujar(); });
  ajustarEscala();

  /* ---------- textos ---------- */
  const valor = M.valor;
  function nombreCarta(c) {
    if (TT()) {
      if (c === 'T1') return 'Torre Blanca';
      if (c === 'T2') return 'Torre Negra';
      if (c === 'A8') return 'Mûmakil (8)';
      if (c[0] === 'A') return 'Haradrim';
      if (c[0] === 'O') return 'Orcos';
      if (c[0] === 'X') return 'Cansancio';
      if (c === 'R1') return 'Anillo Único';
      if (c[0] === 'F' && valor(c) > 8) return `${valor(c)} del Bosque de Fangorn`;
    }
    if (c === 'R1') return 'Anillo Único';
    if (c === 'F9') return 'Viejo Hombre Sauce (9)';
    if (c === 'B5') return 'Balrog (5)';
    return `${valor(c)} de ${PALOS[c[0]].nombre}`;
  }
  const nombre = p => p === YO ? 'Tú' : J.nombres[p];
  const personaje = p => J.e.personajes[p] ? PERSONAJES[TT() ? idVisible(J.e, p) : J.e.personajes[p]].nombre : '—';
  const quien = p => p === -1 ? 'la carta perdida' : (J.e.personajes[p] ? `${nombre(p)} (${personaje(p)})` : nombre(p));
  const DOS_LADOS = ['legolas', 'gimli', 'eowyn', 'aragornl', 'gorbag'];
  // Identidad visible de un personaje (los dos Ancianos de Blanco son idénticos hasta voltearse).
  function idVisible(e, p) {
    const id = e.personajes[p];
    if (id === 'viejo1' || id === 'viejo2') return e.volteados ? e.viejos[id] : 'viejo';
    return id;
  }
  function imgPersonaje(id, n, e, p) {
    if (TT()) {
      if (id === 'viejo1' || id === 'viejo2') id = 'viejo';
      if (e && p !== undefined && p !== null) id = idVisible(e, p) || id;
      let k = 'p_' + id;
      if (DOS_LADOS.includes(id)) k += n === 3 ? '_3' : '_4';
      if (e && p !== undefined && p !== null && e.lado && e.lado[p] === 1 && ['smeagolL', 'gollumS', 'smeagolJ'].includes(id)) k += '_b';
      return k;
    }
    return id === 'frodo' ? `p_frodo${n === 3 ? 3 : 4}` : `p_${id}`;
  }
  const listaY = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1];
  const verbo = (p, yo, otro) => p === YO ? yo : otro;

  /* ---------- cartas y zoom con traducción ---------- */
  const esRio = img => J && J.e && J.e.evento === 'anduin' && /^V\d$/.test(img) ? ' rio' : '';
  const carta = (img, z, extra = '', atrib = '', contenido = '') =>
    `<div class="carta ${z ? 'zoomable' : ''} ${extra}${esRio(img)}" ${z ? `data-z="${z}"` : ''} ${atrib}><img src="${url(img)}" alt="" draggable="false">${contenido}</div>`;

  const caja = (l, t, w, h, tam, html) =>
    `<div class="tr" style="left:${l}%;top:${t}%;width:${w}%;height:${h}%;font-size:${tam}px">${html}</div>`;

  /* Carta ampliada. Solo se traduce el texto inferior de los personajes (y el resumen del relato, a pedido). */
  function ampliada(clave, altoCarta) {
    const [tipo, id, n, lado] = clave.split(':');
    const k = altoCarta / 600;
    let img, w = altoCarta * 5 / 7, h = altoCarta, capas = '';
    if (tipo === 'c' || tipo === 'i') img = id;
    else if (tipo === 'p') {
      const P = PERSONAJES[id], jug = +n || 4;
      let obj;
      if (TT()) {
        const falso = { n: jug, lado: [lado === '1' ? 1 : 0], personajes: [id], viejos: null, volteados: false, carga: null };
        obj = P.objetivo(jug, null, null, falso);
        img = imgPersonaje(id, jug, falso, 0);
      } else { obj = P.objetivo(jug); img = imgPersonaje(id, jug); }
      const largo = (obj + P.preparacion).length;
      const tam = (largo > 150 ? 15.5 : largo > 110 ? 17 : 19) * k;
      capas = caja(4, 71, 92, 26.5, tam, `<div>✦ ${obj}${id === 'frodo' && !TT() ? ` <small>(${jug} jugadores)</small>` : ''}</div><div style="margin-top:${6 * k}px">🔨 ${P.preparacion}</div>`);
    } else if (tipo === 'libro') {
      img = 'libro' + id;  // id = clave de imagen del capítulo
      w = Math.min(vertical ? 596 : 860, altoCarta * 7 / 5 * 0.95); h = w * 5 / 7;
    } else if (tipo === 'relato') {
      const cap = CAPITULOS[+id - 1];
      img = 'relato' + imgCap(cap);
      capas = caja(10, 5.5, 80, 13, 30 * k, `<b>Capítulo ${cap.n}</b>`) +
        caja(9, 21, 82, 56, 26 * k, `${cap.resumen}<div style="margin-top:${14 * k}px;font-size:${15 * k}px;opacity:.7">Resumen del relato</div>`);
    }
    return { ancho: w, alto: h, html: `<img class="base" src="${url(img)}" alt="">${tiene(img) ? capas : ''}` };
  }

  let zoomClave = null;
  function mostrarZoom(el, x, y) {
    const clave = el && el.dataset.z;
    if (!clave) return ocultarZoom();
    const r = escena.getBoundingClientRect();
    const altoZoom = vertical ? Math.min(760, Math.round(alto * 0.62)) : 600;
    if (clave !== zoomClave) {
      zoomClave = clave;
      const a = ampliada(clave, altoZoom);
      zoom.innerHTML = a.html;
      zoom.style.width = a.ancho + 'px';
      zoom.style.height = a.alto + 'px';
    }
    const h = parseFloat(zoom.style.height), w = parseFloat(zoom.style.width);
    if (vertical) {
      zoom.style.left = (ancho - w) / 2 + 'px';
      zoom.style.right = 'auto';
      zoom.style.top = ((y - r.top) / escala > alto / 2 ? 12 : alto - h - 12) + 'px';
    } else {
      const izquierda = (x - r.left) / escala > 640;
      zoom.style.top = (620 - h) / 2 + 'px';
      zoom.style.left = izquierda ? '14px' : 'auto';
      zoom.style.right = izquierda ? 'auto' : '14px';
    }
    zoom.classList.remove('oculto');
  }
  function ocultarZoom() { zoomClave = null; zoom.classList.add('oculto'); }
  const zoomEn = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest('[data-z]'); };

  /* ---------- geometría y vuelos ---------- */
  function rect(el) {
    const r = el.getBoundingClientRect(), b = escena.getBoundingClientRect();
    return { x: (r.left - b.left) / escala, y: (r.top - b.top) / escala, w: r.width / escala, h: r.height / escala };
  }
  const zona = sel => { const el = vista.querySelector(sel); return el ? rect(el) : null; };
  function origenJugador(p) {
    if (p === YO) return zona('.mano') && { ...zona('.mano'), x: zona('.mano').x + zona('.mano').w / 2 - 50, w: 100, h: 140 };
    return zona(`[data-panel="${p}"] .retrato`) || zona(`[data-panel="${p}"]`);
  }
  const ritmo = () => (VUELO[ajustes.velocidad] || 560) * (J && J.atrasado ? 0.4 : 1);

  function volar(img, desde, hasta, { ms = ritmo(), desvanecer = false, girar = 0 } = {}) {
    if (!desde || !hasta || !escena.animate) return Promise.resolve();
    sonido();
    const el = document.createElement('div');
    el.className = 'volando';
    el.style.cssText = `left:${desde.x}px;top:${desde.y}px;width:${desde.w}px;height:${desde.h}px`;
    el.innerHTML = `<img src="${url(img)}" alt="">`;
    escena.appendChild(el);
    const dx = hasta.x + hasta.w / 2 - (desde.x + desde.w / 2), dy = hasta.y + hasta.h / 2 - (desde.y + desde.h / 2);
    const s = hasta.w / desde.w;
    const a = el.animate([
      { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate(${dx * 0.55}px,${dy * 0.55 - 30}px) scale(${(1 + s) / 2 * 1.08}) rotate(${girar / 2}deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px,${dy}px) scale(${s}) rotate(${girar}deg)`, opacity: desvanecer ? 0 : 1 }
    ], { duration: ms, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'forwards' });
    return a.finished.then(() => el.remove(), () => el.remove());
  }

  /* ---------- ratón, toque y arrastre ---------- */
  let toque = null, ignorarClickHasta = 0, arrastre = null;
  const cartaArrastrable = el => { const c = el && el.closest('.mano .carta.arrastrable'); return c || null; };
  escena.addEventListener('pointerdown', e => {
    if (efectos.contains(e.target)) return;
    if (J && J.resolver && e.target.closest('.mano')) {
      const c = cartaArrastrable(e.target);
      arrastre = { el: c, c: c && c.dataset.c, x0: e.clientX, y0: e.clientY, tipo: e.pointerType, activo: false, viendo: false };
    }
    if (e.pointerType === 'mouse') return;
    ignorarClickHasta = 0;
    toque = { x: e.clientX, y: e.clientY, t: Date.now(), movido: false };
    toque.reloj = setTimeout(() => { if (toque && !(arrastre && arrastre.activo)) mostrarZoom(zoomEn(toque.cx ?? toque.x, toque.cy ?? toque.y), toque.cx ?? toque.x, toque.cy ?? toque.y); }, 200);
  });
  escena.addEventListener('pointermove', e => {
    if (arrastre && !arrastre.activo) {
      const a = arrastre, dx = e.clientX - a.x0, dy = e.clientY - a.y0;
      if (a.tipo === 'mouse') {
        if (a.el && Math.hypot(dx, dy) > 5) iniciarArrastre(e);
      } else {
        // Celular: hacia arriba = tomar la carta; de lado = ver cartas (y luego se puede subir la que se está viendo).
        if (!a.viendo && a.el && dy < -10 && -dy > Math.abs(dx) * 0.6) iniciarArrastre(e);
        else if (!a.viendo && Math.abs(dx) > 14) a.viendo = true;
        if (a.viendo) {
          const bajo = cartaArrastrable(document.elementFromPoint(e.clientX, e.clientY));
          // Solo cambia de carta dentro de la misma fila (al subir no se toma la de la fila de arriba).
          if (bajo && (!a.el || Math.abs(bajo.getBoundingClientRect().top - a.el.getBoundingClientRect().top) < 45)) { a.el = bajo; a.c = bajo.dataset.c; }
          if (a.el && e.clientY < a.el.getBoundingClientRect().top - 6) iniciarArrastre(e);
        }
      }
    }
    if (arrastre && arrastre.activo) { moverArrastre(e); return; }
    if (e.pointerType === 'mouse') { mostrarZoom(e.target.closest('[data-z]'), e.clientX, e.clientY); return; }
    if (!toque) return;
    toque.cx = e.clientX; toque.cy = e.clientY;
    if (Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 12) toque.movido = true;
    if (toque.movido) mostrarZoom(zoomEn(e.clientX, e.clientY), e.clientX, e.clientY);
  });
  function finToque(e) {
    if (arrastre && arrastre.activo) { soltar(e); ignorarClickHasta = Date.now() + 450; }
    arrastre = null;
    if (e.pointerType === 'mouse' || !toque) return;
    clearTimeout(toque.reloj);
    if (toque.movido || Date.now() - toque.t > 300) ignorarClickHasta = Date.now() + 450;
    toque = null;
    ocultarZoom();
  }
  escena.addEventListener('pointerup', finToque);
  escena.addEventListener('pointercancel', e => { cancelarArrastre(); finToque(e); });
  escena.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') ocultarZoom(); });
  document.addEventListener('contextmenu', e => e.preventDefault());

  escena.addEventListener('click', e => {
    if (Date.now() < ignorarClickHasta) return;
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const [accion, ...args] = el.dataset.act.split(':');
    if (manejadores[accion]) manejadores[accion](...args);
  });

  function puntoEscena(e) {
    const b = escena.getBoundingClientRect();
    return { x: (e.clientX - b.left) / escala, y: (e.clientY - b.top) / escala };
  }
  function iniciarArrastre(e) {
    ocultarZoom();
    if (toque) { clearTimeout(toque.reloj); toque.movido = true; }
    const a = arrastre;
    a.activo = true;
    const r0 = rect(a.el); // la carta puede estar girada: se usa su tamaño real y su centro
    a.origen = { x: r0.x + r0.w / 2 - a.el.offsetWidth / 2, y: r0.y + r0.h / 2 - a.el.offsetHeight / 2, w: a.el.offsetWidth, h: a.el.offsetHeight };
    a.destinos = destinosValidos(a.c);
    const f = document.createElement('div');
    f.className = 'fantasma';
    f.style.width = a.origen.w + 'px';
    f.style.height = a.origen.h + 'px';
    f.innerHTML = `<img src="${url(a.c)}" alt="">`;
    escena.appendChild(f);
    a.fantasma = f;
    a.el.classList.add('arrastrada');
    vista.querySelectorAll('[data-drop]').forEach(el => { if (a.destinos.includes(el.dataset.drop)) el.classList.add('destino'); });
    vista.classList.add('arrastrando');
    moverArrastre(e);
  }
  function moverArrastre(e) {
    const a = arrastre, pt = puntoEscena(e);
    a.fantasma.style.transform = `translate(${pt.x - a.origen.w / 2}px,${pt.y - a.origen.h * 0.6}px) rotate(${Math.max(-8, Math.min(8, (pt.x - a.origen.x - a.origen.w / 2) / 30))}deg) scale(1.08)`;
    const bajo = dropEn(e.clientX, e.clientY);
    vista.querySelectorAll('.encima').forEach(el => { if (el !== bajo) el.classList.remove('encima'); });
    if (bajo) bajo.classList.add('encima');
  }
  function dropEn(x, y) {
    const el = document.elementFromPoint(x, y);
    const d = el && el.closest('[data-drop]');
    return d && arrastre && arrastre.destinos.includes(d.dataset.drop) ? d : null;
  }
  function limpiarArrastre(a) {
    if (a.fantasma) a.fantasma.remove();
    if (a.el) a.el.classList.remove('arrastrada');
    vista.classList.remove('arrastrando');
    vista.querySelectorAll('.destino,.encima').forEach(el => el.classList.remove('destino', 'encima'));
  }
  function cancelarArrastre() { if (arrastre && arrastre.activo) limpiarArrastre(arrastre); arrastre = null; }

  function soltar(e) {
    const a = arrastre;
    const bajo = dropEn(e.clientX, e.clientY);
    arrastre = null;
    const f = a.fantasma, desde = rect(f);
    if (!bajo) {
      // vuelve a su lugar
      f.style.transition = 'transform .28s cubic-bezier(.3,.9,.3,1)';
      f.style.transform = `translate(${a.origen.x}px,${a.origen.y}px)`;
      setTimeout(() => limpiarArrastre(a), 290);
      return;
    }
    const accion = accionDeDrop(a.c, bajo.dataset.drop);
    const hasta = destinoVisual(bajo.dataset.drop) || desde;
    limpiarArrastre(a);
    const panel = bajo.dataset.drop.startsWith('p:') || bajo.dataset.drop === 'perdida' || bajo.dataset.drop === 'pool' || ['meter', 'reponer', 'revelar'].includes(J.e.fase);
    volar(panel ? 'dorso' : a.c, desde, hasta, { ms: 260, desvanecer: panel }).then(() => {
      if (!accion) { J.sel = a.c; J.pideAnillo = true; pintar(); return; }
      J.yaVolo = true;
      responder(accion);
    });
    J.ocultas = [a.c];
    pintar();
  }

  function destinoVisual(drop) {
    if (drop === 'mesa') return zona(`[data-slot="${YO}"]`);
    if (drop === 'perdida') return zona('.perdida .carta');
    if (drop === 'pool') return zona('.pool .carta');
    return zona(`[data-panel="${drop.slice(2)}"] .retrato`) || zona(`[data-panel="${drop.slice(2)}"]`);
  }

  /* Destinos válidos para soltar una carta según la fase. */
  function destinosValidos(c) {
    const e = J.e, t = e.tarea;
    switch (e.fase) {
      case 'jugar': return M.cartasJugables(e, YO).includes(c) ? ['mesa'] : [];
      case 'primera': case 'apartar': case 'guardar': return ['mesa'];
      case 'meter': case 'reponer': case 'revelar': return cartasAccion(e).includes(c) ? ['mesa'] : [];
      case 'dar': return M.cartasPasables(e, YO).includes(c) ? t.destinos.map(a => a === -1 ? 'perdida' : (a === -2 ? 'pool' : 'p:' + a)) : [];
      case 'devolver': return M.cartasPasables(e, YO).includes(c) ? ['p:' + t.a] : [];
    }
    return [];
  }
  function accionDeDrop(c, drop) {
    const e = J.e;
    switch (e.fase) {
      case 'jugar': return c === 'R1' ? null : (J.usaLuz ? { t: 'jugar', c, ganar: false, luz: true } : { t: 'jugar', c, ganar: false });
      case 'primera': case 'apartar': case 'guardar': return { t: e.fase, c };
      case 'meter': case 'reponer': case 'revelar': return { t: e.fase, c };
      case 'dar': return { t: 'dar', a: drop === 'perdida' ? -1 : (drop === 'pool' ? -2 : +drop.slice(2)), c };
      case 'devolver': return { t: 'devolver', c };
    }
    return null;
  }

  /* ---------- menú ---------- */
  const duracion = c => c.grupos ? (TT() ? 'Especial (una ronda por grupo)' : 'Especial (2 rondas)') : (c.rondas ? `Asedio (${c.rondas} rondas)` : (c.larga ? 'Larga (varias rondas)' : 'Corta (1 ronda)'));
  const textoAmenaza = c => c.amenaza === 4 ? 'Jinetes Negros (1–4)' : (c.amenaza === 7 ? 'Amenazas (1–7)' : 'Sin Amenazas');

  // Grupos de un capítulo (La Comunidad: dentro del capítulo; Dos Torres: según el número de jugadores).
  const grupos = (cap, n) => (TT() ? (cap.grupos ? M.gruposDe(cap, n) : null) : cap.grupos);
  /* Portada: elección del juego (más adelante, las expansiones). */
  const JUEGOS = [{ id: 'comunidad', nombre: 'La Comunidad del Anillo', detalle: 'La Comunidad del Anillo · 18 capítulos', img: 'portada' },
    { id: 'torres', nombre: 'Las Dos Torres', detalle: 'Las Dos Torres · 20 capítulos', img: 'tt_portada' }];
  // Etiqueta de la cantidad de participantes: solo, "Tú + N bots"; en línea, personas conectadas + bots.
  function etiquetaParticipantes(n) {
    const humanos = RED_J.rol === 'anfitrion' ? RED_J.invitados.filter(g => g.link).length + 1 : 1;
    if (humanos <= 1) return `Tú + ${n - 1} bots`;
    if (humanos > n) return `${n} participantes`;
    const bots = n - humanos;
    return `${humanos} personas ${bots ? `+ ${bots} bot${bots > 1 ? 's' : ''}` : '(sin bots)'}`;
  }
  let golpesVersion = 0, ultimoGolpe = 0;

  // Pantalla de inicio: elegir entre bots y juego en línea.
  function portada() {
    if (JUEGO !== JUEGO_AJ) enlazar(JUEGO_AJ);
    if (J) J.activa = false;
    J = null;
    detenerVoz(); cerrarModal(); ocultarZoom(); limpiarEfectos();
    redibujar = () => { if (modal.classList.contains('oculto')) portada(); };
    if (RED_J.rol) cerrarSala();
    manejadores = {
      bots: () => elegirJuego('bots'), enLinea: () => sala(), _enLinea: () => sala(),
      musica: () => { alternarMusica(); portada(); },
      // Cinco toques seguidos en la versión: modo libre, para probar capítulos sin desbloquearlos.
      ver: () => {
        const t = performance.now();
        golpesVersion = t - ultimoGolpe > 1500 ? 1 : golpesVersion + 1;
        ultimoGolpe = t;
        if (golpesVersion >= 5) { golpesVersion = 0; ajustes.libre = !ajustes.libre; guardarAjustes(); portada(); }
      }
    };
    poner('menu');
    vista.innerHTML = `
      <div class="portada inicio" style="${fondoInicio()}">
        <button class="sec boton-musica" data-act="musica" aria-label="Música">${ajustes.musica ? '♪' : '♪̸'}</button>
        <div class="marca">
          ${ARTE.tiene('logo') ? `<img class="logo" src="${ARTE.url('logo')}" alt="El Señor de los Anillos">` : '<h1>El Señor de los Anillos</h1>'}
          <div class="subt">Juego de bazas</div>
        </div>
        <div class="fila botones-inicio">
          <button class="grande" data-act="bots">Jugar con bots</button>
          <button class="grande sec" data-act="enLinea">Jugar en línea</button>
        </div>
        <div class="pie" data-act="ver">Beta · juego cooperativo · versión ${VERSION}${ajustes.libre ? ' · modo libre' : ''}</div>
      </div>`;
  }

  const fondoInicio = () => {
    const u = ARTE.url(vertical ? 'inicio_v' : 'inicio_h');
    return u ? `background-image:linear-gradient(180deg,rgba(8,5,3,.72),rgba(8,5,3,.28) 32%,rgba(8,5,3,.82) 78%,rgba(8,5,3,.96)),url('${u}')` : '';
  };

  // Elegir expansión tocando su carátula. destino: 'bots' o 'sala'.
  let destinoActual = 'bots';
  function elegirJuego(destino) {
    destinoActual = destino;
    cerrarModal();
    redibujar = () => { if (modal.classList.contains('oculto')) elegirJuego(destino); };
    manejadores = {
      elegir: id => { if (!juegoAbierto(id)) return avisoJuegoCerrado(); cambiarJuego(id); if (destino === 'sala') crearSala(); else menu(); },
      volver: () => { if (destino === 'sala') { cerrarSala(); sala(); } else portada(); },
      musica: () => { alternarMusica(); elegirJuego(destino); }
    };
    vista.innerHTML = `
      <div class="portada elige-juego" style="${fondoInicio()}">
        <button class="sec boton-musica" data-act="musica" aria-label="Música">${ajustes.musica ? '♪' : '♪̸'}</button>
        <h1 class="titulo-eleccion">${destino === 'sala' ? 'Expansión de la sala' : 'Elige la expansión'}</h1>
        <div class="juegos">${JUEGOS.map((g, i) => `
          <div class="juego-caja ${juegoAbierto(g.id) ? '' : 'cerrado'}" data-act="elegir:${g.id}" style="animation-delay:${120 + i * 120}ms">
            <div class="tapa"><img src="${ARTE.url(g.img)}" alt="">${juegoAbierto(g.id) ? '' : '<div class="candado">🔒</div>'}</div>
            <span>${juegoAbierto(g.id) ? g.detalle : 'Se abre al terminar La Comunidad'}</span>
          </div>`).join('')}</div>
        <div class="fila"><button class="sec" data-act="volver">Volver</button></div>
      </div>`;
  }

  /* Vertical: la carta del capítulo ocupa todo el ancho si cabe sobre los números; si no, se reduce. */
  function ajustarLibro() {
    if (!vertical) return;
    const l = vista.querySelector('.libro'), f = vista.querySelector('.ficha'), n = vista.querySelector('.capitulos-num'), sel = vista.querySelector('.selector');
    if (!l || !f || !n || !sel) return;
    const libre = n.offsetTop - sel.offsetTop - f.offsetHeight - 26;
    const h = Math.max(286, Math.min(429, libre));
    l.style.height = h + 'px'; l.style.width = Math.round(h * 1.4) + 'px';
  }

  function menu() {
    if (JUEGO !== JUEGO_AJ) enlazar(JUEGO_AJ);
    if (!Array.isArray(ajustes.conReal)) ajustes.conReal = [];
    if (!capituloAbierto(ajustes.capitulo)) { ajustes.capitulo = ultimoAbierto(); guardarAjustes(); }
    if (J) J.activa = false;
    J = null;
    detenerVoz(); cerrarModal(); ocultarZoom(); limpiarEfectos();
    redibujar = () => { if (modal.classList.contains('oculto')) menu(); };
    poner('menu');
    if (RED_J.rol === 'anfitrion') difundir({ t: 'espera', nombres: nombresLobby() });
    const c = CAPITULOS[ajustes.capitulo - 1];
    const ci = ajustes.capitulo; // clave del capítulo en progreso y superados
    const pr = ajustes.progreso[ci];
    manejadores = {
      cap: n => {
        const nuevo = Math.max(1, Math.min(CAPITULOS.length, +n));
        if (!capituloAbierto(nuevo)) return avisoBloqueo(nuevo);
        if (nuevo === ajustes.capitulo) return;
        omitirRelato = 0;
        dirMenu = nuevo > ajustes.capitulo ? 1 : -1;
        ajustes.capitulo = nuevo; guardarAjustes(); menu();
      },
      jug: n => { ajustes.jugadores = +n; guardarAjustes(); menu(); },
      vel: v => { ajustes.velocidad = v; guardarAjustes(); menu(); },
      fin: () => { ajustes.finAnticipado = !ajustes.finAnticipado; guardarAjustes(); menu(); },
      comenzar: () => { if (!capituloAbierto(ajustes.capitulo)) return avisoBloqueo(ajustes.capitulo); if (performance.now() - ultimoDeslizar > 500) comenzarCapitulo(false); },
      reiniciar: () => { delete ajustes.progreso[ci]; guardarAjustes(); omitirRelato = ci; menu(); },
      reglas: () => reglas(),
      cargar: () => elegirPaquete(),
      musica: () => { alternarMusica(); menu(); },
      portada: () => portada(),
      verSala: () => salaAnfitrion(),
      quitar: async () => { await ARTE.quitar(TT() ? 'torres' : 'comunidad'); fondo(); menu(); }
    };
    const gruposC = grupos(c, ajustes.jugadores);
    const ob = gruposC ? gruposC.flatMap(g => g.obligatorios || g.personajes) : c.obligatorios;
    const nombres = (gruposC ? gruposC.flatMap(g => g.personajes) : c.personajes).map(id => {
      const hecho = pr && pr.completados.includes(id);
      return `<span class="chip-p ${ob.includes(id) ? 'oblig' : ''} ${hecho ? 'hecho' : ''}">${PERSONAJES[id].nombre.replace(/ son of .*| Gamgee| Brandybuck| Took| Greenleaf/, '')}</span>`;
    }).join('');
    const evento = c.evento === 'moria' ? 'Eventos de Moria (Puertas, Tumba de Balin, Larga Oscuridad y Puente)'
      : (TT() ? ((c.eventos || []).filter(x => EVENTOS[x]).map(x => EVENTOS[x].nombre).join(' · ') || '—') : (c.evento ? EVENTOS[c.evento].nombre : '—'));
    const regalos = Object.entries(c.regalos || {}).map(([id, r]) => `${REGALOS[r].nombre} → ${PERSONAJES[id].nombre}`).join(' · ');
    const avance = pr ? `<div class="avance">En curso: ronda ${pr.rondas + 1}${c.larga ? ` · completados ${M.requeridos(c, ajustes.jugadores).filter(x => pr.completados.includes(x)).length}/${M.requeridos(c, ajustes.jugadores).length}` : ''}${c.evento === 'moria' ? ` · eventos ${pr.eventos.length}/4` : ''}${gruposC ? ` · grupos ${pr.grupos.length}/${gruposC.length}` : ''}</div>` : '';
    vista.innerHTML = `
      <button class="sec volver-portada" data-act="portada" aria-label="Portada">‹ Inicio</button>
      ${RED_J.rol === 'anfitrion' ? `<div class="aviso-sala" data-act="verSala">Sala ${RED_J.codigo} · ${RED_J.invitados.filter(g => g.link).length + 1} jugadores${RED_J.invitados.filter(g => g.link).length + 1 > ajustes.jugadores ? ' · <b>elige 4 participantes</b>' : ''} · <u>ver sala</u></div>` : ''}
      <button class="sec boton-musica" data-act="musica" aria-label="Música">${ajustes.musica ? '♪' : '♪̸'}</button>
      <div class="titulo"><span>${NOMBRE_JUEGO[JUEGO]}</span><small>Juego de bazas cooperativo</small></div>
      <div class="selector">
        <div class="libro zoomable ${dirMenu > 0 ? 'viene-der' : dirMenu < 0 ? 'viene-izq' : ''}" data-z="libro:${imgCap(c)}" data-act="comenzar"><img src="${url('libro' + imgCap(c))}" alt=""></div>
        <div class="ficha">
          <div class="cap-num">Capítulo ${c.n}${ajustes.superados.includes(ci) ? ' <span class="sello">★ Superado</span>' : ''}</div>
          <h2>${c.titulo}</h2>
          <div class="datos-cap"><b>Personajes</b><div class="chips">${nombres}</div>
          <div class="lineas"><div><b>Duración:</b> ${duracion(c)}</div><div><b>Amenaza:</b> ${textoAmenaza(c)}</div>
          <div><b>Evento:</b> ${evento}</div>${regalos ? `<div><b>Regalos:</b> ${regalos}</div>` : ''}</div>${avance}</div>
        </div>
      </div>
      ${(() => {
        const j = TT() ? 'torres' : 'comunidad';
        if (!ARTE.conPaquete(j) || !ARTE.incompleto(j)) return '';
        const arch = TT() ? 'mis-cartas-torres.json' : 'mis-cartas.json', tope = TT() ? 199 : 169;
        return `<div class="paquete-viejo" data-act="cargar">Tus cartas cargadas son de una versión anterior (${ARTE.cantidad(j)} de ${tope}). <u>Toca aquí para cargar el ${arch} nuevo.</u></div>`;
      })()}
      <div class="capitulos-num ${CAPITULOS.length > 18 ? 'largo' : ''}">${CAPITULOS.map((k, i) => `<button class="num ${i + 1 === ci ? 'sel' : ''} ${ajustes.superados.includes(i + 1) ? 'ok' : ''} ${ajustes.progreso[i + 1] ? 'curso' : ''} ${capituloAbierto(i + 1) ? '' : 'cerrado'}" data-act="cap:${i + 1}">${capituloAbierto(i + 1) ? k.n : '🔒'}</button>`).join('')}</div>
      <div class="opciones">
        <div class="fila dos"><div class="fila"><span class="etq">Participantes</span>
          <div class="seg">${[3, 4].map(n => `<button class="${ajustes.jugadores === n ? 'activo' : ''}" data-act="jug:${n}">${etiquetaParticipantes(n)}</button>`).join('')}</div></div>
        <div class="fila"><span class="etq">Ritmo</span><div class="seg">${Object.keys(VELOCIDADES).map(v => `<button class="${ajustes.velocidad === v ? 'activo' : ''}" data-act="vel:${v}">${v}</button>`).join('')}</div></div></div>
        <div class="fila casilla" data-act="fin"><span class="check ${ajustes.finAnticipado ? 'si' : ''}"></span>Terminar la ronda apenas el resultado sea seguro</div>
        <div class="fila">
          <button data-act="comenzar" class="grande">${pr ? 'Continuar capítulo' : 'Comenzar capítulo'}</button>
          ${pr ? '<button class="sec" data-act="reiniciar">Reiniciar</button>' : ''}
          <button class="sec" data-act="reglas">Reglas</button>
          ${ARTE.conPaquete(TT() ? 'torres' : 'comunidad') ? '<button class="sec" data-act="quitar">Quitar mis cartas</button>'
            : ((!TT() && ARTE.enCarpeta()) ? '' : `<button class="sec" data-act="cargar">Cargar mis cartas${TT() ? ' (Dos Torres)' : ''}</button>`)}
        </div>
      </div>`;
    dirMenu = 0;
    // Vertical: los números de capítulo quedan justo encima del bloque de opciones, sin importar su alto
    const ubicarNumeros = () => {
      const o = vista.querySelector('.opciones'), cn = vista.querySelector('.capitulos-num');
      if (o && cn) cn.style.bottom = escena.classList.contains('vertical') ? (o.offsetHeight + 28) + 'px' : '';
    };
    ubicarNumeros();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(ubicarNumeros);
    // Deslizar la carta a los lados cambia de capítulo
    const libro = vista.querySelector('.libro');
    let sx = 0, sy = 0, activo = false;
    libro.addEventListener('pointerdown', ev => { sx = ev.clientX; sy = ev.clientY; activo = true; });
    libro.addEventListener('pointercancel', () => { activo = false; });
    libro.addEventListener('pointerup', ev => {
      if (!activo) return;
      activo = false;
      const dx = (ev.clientX - sx) / escala, dy = (ev.clientY - sy) / escala;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) { ultimoDeslizar = performance.now(); manejadores.cap(ci + (dx < 0 ? 1 : -1)); }
    });
    ajustarLibro();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(ajustarLibro);
  }

  /* ---------- cartas propias ---------- */
  function fondo() {
    document.body.style.backgroundImage = tiene('mapa') ? `url("${url('mapa')}")` : '';
  }
  function elegirPaquete() {
    const campo = document.createElement('input');
    campo.type = 'file';
    campo.accept = '.json,application/json';
    campo.onchange = async () => {
      if (!campo.files[0]) return;
      try {
        const quedo = await ARTE.cargar(campo.files[0]);
        fondo(); menu();
        if (!quedo) ventana('<div class="caja"><div>Cartas cargadas, pero este navegador no permite guardarlas: habrá que cargarlas de nuevo al volver.</div><div class="fila"><button data-act="cerrar">Cerrar</button></div></div>');
      } catch (err) {
        ventana(`<div class="caja"><div>No se pudo leer el archivo. Elige <b>${TT() ? 'mis-cartas-torres.json' : 'mis-cartas.json'}</b>.</div><div class="nota">${esc(String(err && err.message || err)).slice(0, 120)}</div><div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`);
      }
    };
    campo.click();
  }

  /* ---------- partida ---------- */
  function nombresBots(n) {
    const pool = NOMBRES_BOTS.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return Array.from({ length: n }, (_, i) => i === YO ? 'Tú' : pool[i - 1]);
  }

  /* Empieza (o continúa) el capítulo seleccionado. */
  function comenzarCapitulo(mismaMesa) {
    if (RED_J.rol === 'anfitrion' && RED_J.invitados.filter(g => g.link).length + 1 > ajustes.jugadores) {
      return ventana(`<div class="caja"><h2>Faltan asientos</h2><div>Hay ${RED_J.invitados.filter(g => g.link).length + 1} personas en la sala: elige «Tú + 3 bots» (4 participantes).</div><div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`);
    }
    const cap = CAPITULOS[ajustes.capitulo - 1];
    const pr = ajustes.progreso[ajustes.capitulo] || null;
    if (cap.evento === 'moria') {
      const disp = M.eventosDisponibles(cap.n, pr, ajustes.jugadores);
      if (disp.length > 1) return elegirEvento(disp, ev => comenzar(ev, mismaMesa));
      return comenzar(disp[0], mismaMesa);
    }
    comenzar(null, mismaMesa);
  }

  function elegirEvento(disp, seguir) {
    limpiarEfectos();
    const pr = ajustes.progreso[14];
    abrirModal(`<div class="caja ancha"><h2>Elige el evento de Moria</h2>
      <div class="eventos">${disp.map(id => `<div class="evento" data-act="ev:${id}">
        ${carta('e_' + id, 'i:e_' + id)}<div><b>${EVENTOS[id].nombre}</b><p>${EVENTOS[id].regla}</p></div></div>`).join('')}</div>
      <div class="nota">Hechos: ${pr && pr.eventos.length ? pr.eventos.map(x => EVENTOS[x].nombre).join(', ') : 'ninguno'}. El Puente se habilita al final.</div>
      <div class="fila"><button class="sec" data-act="menu">Menú</button></div></div>`);
    manejadores = { ev: id => { cerrarModal(); seguir(id); }, menu };
  }

  function comenzar(evento, mismaMesa) {
    cerrarModal(); ocultarZoom(); detenerVoz(); limpiarEfectos();
    if (J) J.activa = false;
    const cap = CAPITULOS[ajustes.capitulo - 1];
    const pr = ajustes.progreso[ajustes.capitulo] || null;
    const e = M.nuevaRonda({ capitulo: ajustes.capitulo, jugadores: ajustes.jugadores, finAnticipado: ajustes.finAnticipado, progreso: pr, evento });
    const previo = J;
    limpiarAmbiente();
    J = {
      e, activa: true, prueba: previo && !RED_J.rol ? previo.prueba : false,
      nombres: RED_J.rol ? nombresSala(e.n) : (mismaMesa && previo && previo.nombres.length === e.n ? previo.nombres : nombresBots(e.n)),
      humanos: RED_J.rol ? [0, ...RED_J.invitados.filter(g => g.link && g.asiento < e.n).map(g => g.asiento)] : [YO], registro: mismaMesa && previo ? previo.registro : [], mensaje: '', botones: [], sel: null, nuevas: [],
      mostrarBaza: null, resolver: null, ocultas: [], reparto: true, mesa: []
    };
    const ronda = (pr ? pr.rondas : 0) + 1;
    anotar(`— Capítulo ${e.capitulo}${cap.larga || cap.grupos ? `, ronda ${ronda}` : ''}${e.evento && EVENTOS[e.evento] ? ` · ${EVENTOS[e.evento].nombre}` : ''} —`);
    if (e.perdidas.length) anotar(`Carta${e.perdidas.length > 1 ? 's' : ''} perdida${e.perdidas.length > 1 ? 's' : ''}: ${e.perdidas.map(nombreCarta).join(', ')}.`);
    if (!TT() && e.evento !== 'espejo') anotar(`${nombre(e.portador)} ${e.portador === YO ? 'recibes' : 'recibe'} el Anillo Único.`);
    const P0 = J;
    const jugar = async () => { redibujar = pintar; poner(listaJuego()); await repartir(P0); if (P0.activa) bucle(P0); };
    const conRelato = ronda === 1 && omitirRelato !== ajustes.capitulo;
    omitirRelato = 0;
    if (RED_J.rol) enviarRonda(J, conRelato);
    if (conRelato) relato(jugar); else jugar();
  }

  function relato(seguir) {
    const cap = CAPITULOS[J.e.capitulo - 1];
    // Con narración disponible y activada, Continuar espera a que termine.
    const bloqueado = () => !!(cap.voz && ARTE.voz(cap.voz) && ajustes.voz && !vozFin);
    const P = J;
    vista.innerHTML = '';
    let traducido = false;
    const dibujar = () => {
      const a = ampliada('relato:' + J.e.capitulo, vertical ? Math.min(680, alto - 440) : 540);
      const original = `<img class="base" src="${url('relato' + imgCap(cap))}" alt="">`;
      const hayCarta = tiene('relato' + imgCap(cap));
      abrirModal(`
      <div class="relato">
        <div class="ampliada" data-act="alternar" style="width:${a.ancho}px;height:${a.alto}px;cursor:pointer">${traducido || !hayCarta ? a.html : original}</div>
        <div class="lado">
          <div class="cap-num">Capítulo ${cap.n}</div>
          <h2>${cap.titulo}</h2>
          ${hayCarta ? '<div class="nota">Toca la carta para ver el resumen en español.</div>' : ''}
          <div class="aviso">${avisoVoz(cap)}</div>
          ${ARTE.voz(cap.voz) ? `<div class="fila"><button class="sec" data-act="voz">▶ Escuchar</button><button class="sec" data-act="silencio">${ajustes.voz ? '🔇 Silenciar' : '🔊 Activar voz'}</button></div>` : ''}
          <button data-act="seguir" class="grande" ${bloqueado() ? 'disabled' : ''}>Continuar</button>
          ${bloqueado() ? '<div class="nota espera-voz">Continuar se habilita al terminar la narración.</div>' : ''}
        </div>
      </div>`);
    };
    manejadores = {
      alternar: () => { traducido = !traducido; dibujar(); },
      voz: () => { ajustes.voz = true; guardarAjustes(); narrar(cap); dibujar(); },
      silencio: () => { ajustes.voz = !ajustes.voz; guardarAjustes(); ajustes.voz ? narrar(cap) : detenerVoz(); dibujar(); },
      seguir: () => { detenerVoz(); P.enRelato = false; cerrarModal(); reglasEspeciales(cap, P, seguir); }
    };
    P.enRelato = true;
    redibujar = () => { if (P.enRelato) dibujar(); };
    estadoVoz = '';
    vozFin = false;
    avisar = () => {
      if (!P.enRelato) return;
      const el = modal.querySelector('.aviso'); if (el) el.textContent = avisoVoz(cap);
      const b = modal.querySelector('[data-act="seguir"]');
      if (b && b.disabled && !bloqueado()) { b.disabled = false; const n = modal.querySelector('.espera-voz'); if (n) n.remove(); }
    };
    const narra = ajustes.voz && cap.voz && ARTE.voz(cap.voz);
    if (narra) { apagarMusica(); narrar(cap); } else poner(listaJuego());
    dibujar();
  }

  /* Segunda pantalla de la presentación: reglas especiales del capítulo (si las hay). */
  function reglasEspeciales(cap, P, seguir) {
    const e = P.e;
    const nom = id => PERSONAJES[id] ? PERSONAJES[id].nombre.replace(/ son of .*| Gamgee| Brandybuck| Took| Greenleaf/, '') : id;
    const ev = !TT() && e.evento && EVENTOS[e.evento] ? EVENTOS[e.evento] : null;
    const evsTT = TT() ? (e.eventos || []).filter(x => EVENTOS[x]).map(x => ({ id: x, ...EVENTOS[x] })) : [];
    const bloques = [];
    if (TT() && cap.caballos) bloques.push(`<h3>Caballos de Rohan</h3><ul>${Object.entries(DATOS2.CABALLOS).map(([id, c]) => `<li><b>${c.nombre}:</b> ${c.regla}</li>`).join('')}</ul>`);
    if (TT() && cap.rondas) bloques.push(`<h3>Cuatro rondas</h3><p>El asedio se juega en ${cap.rondas} rondas, con más cartas y más Orcos cada vez. Fallar un objetivo no pierde la ronda, salvo el de Aragorn (pierden el capítulo). Si tras la ronda ${cap.rondas} falta algún personaje, también pierden el capítulo.</p>`);
    if (cap.amenaza) bloques.push(`<h3>${textoAmenaza(cap)}</h3><p>Los personajes con Amenaza toman una carta de ${cap.amenaza === 4 ? 'Jinete Negro (1–4)' : 'Amenaza (1–7)'} y su objetivo depende de ese número (por ejemplo, ganar exactamente esa cantidad de bazas, o la carta de ese valor).${cap.personajes.includes('strider') ? ' Solo Strider elige ganar MÁS o MENOS bazas que su número.' : ''}</p>`);
    const jin = Object.entries(cap.jinetes || {});
    if (jin.length) bloques.push(`<h3>Jinetes Negros</h3><ul>${jin.map(([id, j]) => `<li><b>${nom(id)} · ${JINETES[j].nombre}:</b> ${JINETES[j].regla}</li>`).join('')}</ul>`);
    const reg = Object.entries(cap.regalos || {});
    if (reg.length) bloques.push(`<h3>Regalos</h3><ul>${reg.map(([id, r]) => `<li><b>${nom(id)} · ${REGALOS[r].nombre}:</b> ${REGALOS[r].regla}</li>`).join('')}</ul>`);
    if (cap.grupos) bloques.push(TT() ? `<h3>${M.gruposDe(cap, e.n).length} grupos</h3><p>El capítulo se juega en una ronda por cada grupo, en el orden que se quiera. Si alguien falla, se repite esa ronda.</p>` : '<h3>Dos grupos</h3><p>El capítulo se juega en dos rondas, una por cada grupo.</p>');
    else if (cap.larga && !cap.rondas) bloques.push('<h3>Capítulo largo</h3><p>Los personajes que cumplen quedan completados. Se juegan rondas hasta completarlos a todos; si alguien falla, se repite la ronda conservando lo completado.</p>');
    if (!ev && !evsTT.length && !bloques.length) return seguir();
    const dibujar = () => {
      abrirModal(`<div class="caja ancha reglas-previas"><h2>Reglas especiales · Capítulo ${cap.n}</h2>
        <div class="scroll" style="max-height:${vertical ? alto - 360 : 400}px">
          ${ev ? `<div class="evento sin-accion">${carta('e_' + e.evento, 'i:e_' + e.evento)}<div><b>${ev.nombre}</b><p>${ev.regla}</p></div></div>` : ''}
          ${evsTT.map(x => `<div class="evento sin-accion">${carta('e_' + x.id, 'i:e_' + x.id)}<div><b>${x.nombre}</b><p>${x.regla}</p></div></div>`).join('')}
          ${bloques.join('')}
        </div>
        <div class="fila"><button data-act="seguir" class="grande">Continuar</button></div></div>`);
    };
    manejadores = { seguir: () => { redibujar = () => {}; cerrarModal(); seguir(); } };
    redibujar = dibujar;
    dibujar();
  }

  /* Narración: un solo elemento de audio y aviso visible si algo falla. */
  let estadoVoz = '', avisar = () => {}, vozFin = false;
  function avisoVoz(cap) {
    if (!cap.voz) return '';
    if (!ARTE.voz(cap.voz)) return 'Sin narración: carga mis-cartas.json en el menú.';
    return estadoVoz;
  }
  function narrar(cap) {
    detenerVoz();
    const ruta = ARTE.voz(cap.voz);
    if (!ruta) return;
    const a = new Audio();
    audio = a;
    const estado = t => { if (audio === a) { estadoVoz = t; avisar(); } };
    a.preload = 'auto';
    a.onplaying = () => estado('🔊 Reproduciendo narración. Si no la oyes, revisa el volumen multimedia y el modo silencio.');
    vozFin = false;
    a.onended = () => { vozFin = true; estado(''); };
    a.onerror = () => { vozFin = true; estado(`No se pudo abrir el audio (error ${a.error ? a.error.code : '?'}).`); };
    a.src = ruta;
    a.play().catch(err => {
      if (err.name !== 'NotAllowedError') vozFin = true;
      estado(err.name === 'NotAllowedError' ? 'El navegador bloqueó el audio: toca «Escuchar».' : `No se pudo reproducir el audio (${err.name}).`);
    });
  }
  function detenerVoz() { if (audio) { audio.pause(); audio = null; } estadoVoz = ''; }

  const espera = ms => new Promise(r => setTimeout(r, ms));

  /* Geometría del abanico de mi mano (relativa al contenedor .mano); la usan pintar() y el reparto. */
  function abanico(n) {
    const F = vertical ? { ancho: 608, w: 116, h: 162, radio: 1000, alcance: 222, paso: 62, arriba: 22 }
      : { ancho: 920, w: 96, h: 134, radio: 3200, alcance: 400, paso: 70, arriba: -6 };
    const paso = n > 1 ? Math.min(F.paso, (2 * F.alcance) / (n - 1)) : 0;
    const pos = Array.from({ length: n }, (_, i) => {
      const dx = (i - (n - 1) / 2) * paso, ang = Math.asin(dx / F.radio);
      return { ang, left: F.ancho / 2 + dx - F.w / 2, top: F.arriba + F.radio * (1 - Math.cos(ang)) };
    });
    return { F, pos };
  }

  /* Reparto animado: las cartas salen boca abajo del centro de la mesa hacia cada jugador. */
  async function repartir(P) {
    P.repartiendo = true;
    P.contando = P.e.manos.map(() => 0);
    pintar();
    const e = P.e, rapido = !!(J && J.atrasado);
    const mazo = vertical ? { x: 310 - 45, y: Math.round(alto * 0.53), w: 90, h: 126 } : { x: 640 - 40, y: 372, w: 80, h: 112 };
    const vueltas = Math.max(...e.manos.map(m => m.length));
    const destinos = Array.from({ length: e.n }, (_, k) => (e.portador + 1 + k) % e.n);
    const total = e.manos.reduce((t, m) => t + m.length, 0);
    const cada = rapido ? 40 : 1000 / 6; // unas 30 cartas cada 5 segundos
    // Mi mano: cada carta que me llega se queda en su lugar del abanico (boca abajo) y al final se voltea.
    const mano = ordenar(e.manos[YO]);
    const { F, pos } = abanico(mano.length);
    const zm = zona('.mano');
    const mias = [];
    // Mazo visible en el centro de la mesa que se va vaciando
    const pila = document.createElement('div');
    pila.className = 'mazo-reparto';
    pila.style.cssText = `left:${mazo.x}px;top:${mazo.y}px;width:${mazo.w}px;height:${mazo.h}px`;
    const dorso = url('dorso');
    pila.innerHTML = `<img class="h h3" src="${dorso}" alt=""><img class="h h2" src="${dorso}" alt=""><img class="h h1" src="${dorso}" alt=""><b>${total}</b>`;
    escena.appendChild(pila);
    const cuenta = pila.querySelector('b');
    const vuelos = [];
    let resto = total;
    try {
      if (!rapido && escena.animate) { // barajar
        const h1 = pila.querySelector('.h1'), h3 = pila.querySelector('.h3');
        for (let i = 0; i < 3 && P.activa; i++) {
          h1.animate([{ transform: 'none' }, { transform: `translate(${-mazo.w * 0.62}px,-10px) rotate(-9deg)`, offset: 0.5 }, { transform: 'none' }], { duration: 330, easing: 'ease-in-out' });
          h3.animate([{ transform: 'none' }, { transform: `translate(${mazo.w * 0.62}px,10px) rotate(9deg)`, offset: 0.5 }, { transform: 'none' }], { duration: 330, easing: 'ease-in-out' });
          sonido();
          await espera(340);
        }
      }
      for (let v = 0; v < vueltas && P.activa; v++) for (const p of destinos) {
        if (v >= e.manos[p].length) continue;
        if (!P.activa) break;
        cuenta.textContent = --resto;
        if (p === YO) {
          const c = e.manos[YO][v], i = mano.indexOf(c);
          vuelos.push(lanzarAMiMano(mazo, zm, F, pos[i], i, rapido).then(el => { if (el) mias.push({ el, c, i }); }));
        } else {
          vuelos.push(lanzarARival(mazo, origenJugador(p), rapido).then(() => {
            P.contando[p]++;
            const t = vista.querySelector(`[data-panel="${p}"] .cuenta`);
            if (t) { t.textContent = `· ${P.contando[p]} cartas`; t.classList.remove('sube'); void t.offsetWidth; t.classList.add('sube'); }
          }));
        }
        await espera(cada);
      }
      await Promise.all(vuelos);
      pila.remove();
      if (P.activa && mias.length && !rapido && escena.animate) { // voltear mi mano
        mias.sort((a, b) => a.i - b.i);
        await Promise.all(mias.map(({ el, c, i }) => espera(i * 35).then(async () => {
          const base = el.style.transform;
          await el.animate([{ transform: base }, { transform: base + ' rotateY(90deg)' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).finished;
          el.querySelector('img').src = url(c);
          await el.animate([{ transform: base + ' rotateY(90deg)' }, { transform: base }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).finished;
        })));
        await espera(120);
      }
    } finally {
      pila.remove();
      P.repartiendo = false;
      P.contando = null;
      P.reparto = false;
      if (J === P) pintar();
      mias.forEach(m => m.el.remove());
    }
    await espera(200);
  }

  // Trayectoria curva del mazo a un destino: devuelve los fotogramas de la posición del pivote.
  function trayecto(dx, dy, giro0, giro1, escalaFin) {
    const largo = Math.hypot(dx, dy) || 1, curva = Math.min(70, largo * 0.14) * (dx >= 0 ? -1 : 1);
    const mx = dx * 0.5 + (-dy / largo) * curva, my = dy * 0.5 + (dx / largo) * curva;
    return [
      { transform: `translate(0px,0px) rotate(${giro0}deg) scale(1)` },
      { transform: `translate(${mx}px,${my}px) rotate(${(giro0 + giro1) / 2}deg) scale(${1 + (escalaFin - 1) * 0.5})`, offset: 0.5 },
      { transform: `translate(${dx}px,${dy}px) rotate(${giro1}deg) scale(${escalaFin})` }
    ];
  }
  async function lanzarARival(desde, hasta, rapido) {
    if (!hasta || !escena.animate) return;
    sonido();
    const el = document.createElement('div');
    el.className = 'volando';
    el.style.cssText = `left:${desde.x}px;top:${desde.y}px;width:${desde.w}px;height:${desde.h}px`;
    el.innerHTML = `<img src="${url('dorso')}" alt="">`;
    escena.appendChild(el);
    const dx = hasta.x + hasta.w / 2 - (desde.x + desde.w / 2), dy = hasta.y + hasta.h / 2 - (desde.y + desde.h / 2);
    const k = Math.min(1, hasta.w / desde.w) * 0.9;
    const fr = trayecto(dx, dy, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 12, k);
    const fin = fr[2]; fin.opacity = 0.0; fr[0].opacity = 1; fr[1].opacity = 1;
    try { await el.animate(fr, { duration: rapido ? 260 : 460, easing: 'cubic-bezier(.3,.1,.3,1)', fill: 'forwards' }).finished; } catch { /* cancelada */ }
    el.remove();
  }
  async function lanzarAMiMano(desde, zm, F, p, indice, rapido) {
    if (!zm || !escena.animate) return null;
    sonido();
    const el = document.createElement('div');
    el.className = 'volando en-mano';
    const x = zm.x + p.left, y = zm.y + p.top, giro = p.ang * 180 / Math.PI;
    el.style.cssText = `left:${x}px;top:${y}px;width:${F.w}px;height:${F.h}px;transform-origin:50% 85%`;
    el.innerHTML = `<img src="${url('dorso')}" alt="">`;
    escena.appendChild(el);
    // el pivote (50 % / 85 %) de la carta sale del pivote del mazo
    const dx = (desde.x + desde.w / 2) - (x + F.w / 2), dy = (desde.y + desde.h * 0.85) - (y + F.h * 0.85), s = desde.w / F.w;
    const largo = Math.hypot(dx, dy) || 1, curva = Math.min(70, largo * 0.14) * (dx >= 0 ? 1 : -1);
    const mx = dx * 0.5 + (-dy / largo) * curva, my = dy * 0.5 + (dx / largo) * curva;
    const r0 = (Math.random() - 0.5) * 24;
    const fr = [
      { transform: `translate(${dx}px,${dy}px) scale(${s}) rotate(${r0}deg)` },
      { transform: `translate(${mx}px,${my}px) scale(${(1 + s) / 2}) rotate(${(r0 + giro) / 2}deg)`, offset: 0.5 },
      { transform: `translate(0px,0px) scale(1) rotate(${giro}deg)` }
    ];
    const an = el.animate(fr, { duration: rapido ? 260 : 460, easing: 'cubic-bezier(.3,.1,.3,1)', fill: 'forwards' });
    try { await an.finished; } catch { /* cancelada */ }
    el.style.transform = `rotate(${giro}deg)`;
    an.cancel();
    el.style.zIndex = String(12 + indice);
    return el;
  }

  function pedir(P) { return new Promise(r => { P.resolver = r; pintar(); }); }
  function responder(v) {
    if (!J || !J.resolver) return;
    const r = J.resolver; J.resolver = null; r(v);
  }
  async function continuar(P, texto, etiqueta = 'Continuar') {
    P.mensaje = texto; P.botones = [[etiqueta, 'ok']];
    await pedir(P);
    P.botones = []; P.mensaje = '';
  }

  function textoEspera(e, p) {
    switch (e.fase) {
      case 'grupo': return `${nombre(p)} elige el grupo…`;
      case 'elegir': return e.eligePor !== null && e.eligePor !== undefined ? `${nombre(p)} asigna los personajes…` : `${nombre(p)} está eligiendo personaje…`;
      case 'jugar': return `Turno de ${quien(p)}…`;
      case 'lider': return `${quien(p)} elige quién inicia…`;
      case 'dar': case 'devolver': return `${quien(p)} prepara un intercambio…`;
      case 'meter': return `${quien(p)} elige qué carta meter…`;
      case 'reponer': return `${quien(p)} deja otra carta boca arriba…`;
      case 'revelar': return `${quien(p)} elige qué carta revelar…`;
      case 'paso': return `${quien(p)} decide si toma un Paso…`;
      case 'valor': return `${quien(p)} elige…`;
    }
    return `${quien(p)} prepara su carta…`;
  }

  async function bucle(P) {
    if (P.e.eventosIniciales && P.e.eventosIniciales.length) await presentar(P, P.e.eventosIniciales, null);
    while (P.activa && P.e.fase !== 'fin') {
      const e = P.e, p = M.actor(e);
      let accion, prob = null;
      if (P.aire && P.aire.length && !(e.tarea && e.tarea.simultaneo && (e.fase === 'dar' || e.fase === 'devolver'))) { await soltarAire(P); pintar(); }
      if (p === YO) {
        P.sel = null; P.botones = []; P.mensaje = ''; P.pideAnillo = false; P.usaLuz = false;
        accion = await pedir(P);
        P.sel = null; P.botones = []; P.nuevas = []; P.pideAnillo = false; P.usaLuz = false;
      } else if (P.humanos.includes(p) && (accion = await esperarRemoto(P, p))) {
        // jugada de un invitado
      } else {
        P.mensaje = textoEspera(e, p);
        P.botones = [];
        pintar();
        const inicio = Date.now();
        await espera(60);
        if (!P.activa) return;
        const d = BOT.decidir(e);
        accion = d.accion; prob = d.prob;
        await espera(Math.max(0, VELOCIDADES[ajustes.velocidad] * (e.fase === 'jugar' ? 0.75 : 1) - (Date.now() - inicio)));
      }
      if (!P.activa) return;
      const eventos = M.aplicar(e, accion);
      if (RED_J.rol) difundir({ t: 'paso', e, eventos });
      await presentar(P, eventos, prob);
      P.ocultas = [];
      P.yaVolo = false;
    }
    if (P.activa) final(P);
  }

  const imgAmenaza = (e, v) => (CAPITULOS[e.capitulo - 1].amenaza === 4 ? 't' : 'a') + v;

  async function presentar(P, eventos, prob) {
    const pct = prob === null || prob === undefined ? '' : ` [prueba: éxito estimado ${Math.round(prob * 100)}%]`;
    const e = P.e;
    const pausa = (f = 1) => { pintar(); return espera(VELOCIDADES[ajustes.velocidad] * f * (P.atrasado ? 0.3 : 1)); };
    const aviso = async (t, f = 1) => { P.mensaje = t; await pausa(f); };
    for (const v of eventos) {
      if (!P.activa) return;
      if (P.aire && P.aire.length && !(v.sim && (v.t === 'dar' || v.t === 'devolver'))) { await soltarAire(P); pintar(); }
      const mio = (v.p ?? v.de) === YO;
      switch (v.t) {
        case 'grupo':
          anotar(`${nombre(v.p)} elige el grupo ${v.g + 1}.`);
          if (!P.atrasado) await animarRuptura(v.g);
          await aviso(`${nombre(v.p)} ${verbo(v.p, 'eliges', 'elige')} el grupo ${v.g + 1}.`);
          break;
        case 'elegir':
          anotar(`${nombre(v.p)}: elige a ${PERSONAJES[v.id].nombre}.`, mio ? '' : pct);
          break;
        case 'revelar':
          anotar(`${quien(v.p)} revela ${nombreCarta(v.c)}.`);
          await aviso(`${quien(v.p)} revela ${nombreCarta(v.c)}.`, 1);
          break;
        case 'carga':
          anotar(`${quien(v.p)} elige la Carga ${v.v}.`);
          await aviso(`${quien(v.p)} elige la ficha de Carga ${v.v}.`);
          break;
        case 'colina':
          anotar(`${quien(v.p)}: la Colina elegida es ${v.v}.`);
          await aviso(`${quien(v.p)}: valor de Colina ${v.v}.`);
          break;
        case 'frente':
          anotar(`${quien(v.p)} deja ${v.cartas.map(nombreCarta).join(', ')} boca arriba frente a él.`);
          await aviso(`${quien(v.p)} deja ${v.cartas.map(nombreCarta).join(', ')} boca arriba frente a sí.`, 0.9);
          break;
        case 'entish':
          anotar(`${quien(v.p)} deja ${nombreCarta(v.c)} bajo la ficha de la Torre Blanca (Entish).`);
          await aviso(`${quien(v.p)} deja ${nombreCarta(v.c)} bajo la ficha (Entish): jugará una baza atrasado.`, 1.1);
          break;
        case 'meter':
          anotar(`${quien(v.p)} mete 1 carta bajo su personaje${v.p === YO || P.prueba ? ': ' + nombreCarta(v.c) : ''}.`, mio ? '' : ` [prueba: ${nombreCarta(v.c)}]`);
          await aviso(`${quien(v.p)} mete 1 carta bajo su personaje.`, 0.8);
          break;
        case 'paso':
          anotar(`${quien(v.p)} toma el ${v.v === 'primero' ? 'Primer' : 'Último'} Paso.`);
          await aviso(`${quien(v.p)} toma el ${v.v === 'primero' ? 'Primer' : 'Último'} Paso.`);
          break;
        case 'voltea':
          if (v.viejos) { anotar('Los dos Ancianos de Blanco se voltean: se descartan sus bazas.'); pintar(); await aviso('Los Ancianos de Blanco se voltean y se descartan sus bazas.', 1.5); }
          else { anotar(`${quien(v.p)} voltea su carta.`); pintar(); await aviso(`${quien(v.p)} voltea su carta.`, 1.1); }
          break;
        case 'cambioPool':
          anotar(`${quien(v.p)} cambia con la carta del evento: deja ${nombreCarta(v.c)} y toma ${nombreCarta(v.toma)}.`);
          await aviso(`${quien(v.p)} cambia con la carta del evento: toma ${nombreCarta(v.toma)}.`, 1.1);
          break;
        case 'cambiar':
          anotar(`${quien(v.p)} cambia su carta metida por una de su mano.`);
          break;
        case 'mumakil':
          anotar('Mûmakil: todos juegan otra carta en la misma baza.');
          await aviso('Mûmakil: cada jugador juega otra carta en esta baza.', 1.2);
          break;
        case 'tomaPerdida':
          anotar(`${quien(v.p)} agrega a su mano: ${v.cartas.map(nombreCarta).join(', ')}.`);
          if (v.p === YO) P.nuevas = v.cartas.slice();
          await vueloGrupo(v.cartas, () => zona('.perdida .carta'), origenJugador(v.p));
          await aviso(`${quien(v.p)} agrega la carta perdida: ${v.cartas.map(nombreCarta).join(', ')}.`, 1.2);
          break;
        case 'tomaTumulo':
          anotar(`${quien(v.p)} roba ${v.k} cartas del mazo de los túmulos.`);
          await nieblaTumulo(P, v);
          await aviso(`${quien(v.p)} roba ${v.k} cartas del mazo de los túmulos.`);
          break;
        case 'cambioPerdida':
          anotar(`${quien(v.p)} cambia una carta con la carta perdida: deja ${nombreCarta(v.c)} y toma ${nombreCarta(v.toma)}.`);
          await aviso(`${quien(v.p)} cambia con la carta perdida: deja ${nombreCarta(v.c)} y toma ${nombreCarta(v.toma)}.`, 1.2);
          break;
        case 'amenaza': {
          const ve = v.p === YO || !v.oculta || P.prueba;
          const que = v.espada ? `la Espada: ${v.v}–${v.v + 1} bazas` : `la Amenaza ${ve ? v.v : '(oculta)'}`;
          anotar(`${quien(v.p)} ${v.repetida ? 'roba otra vez' : (v.espada ? 'elige' : 'toma')} ${que}.`, !ve ? ` [prueba: ${v.v}]` : '');
          if (v.espada) { pintar(); destello(zona(`[data-panel="${v.p}"]`), 'oro'); tono(900, 2600, .5, 'triangle', .12); campanillas([1760, 2349]); }
          await aviso(`${quien(v.p)} ${v.repetida ? 'roba otra vez' : (v.espada ? 'elige' : 'toma')} ${que}.`);
          break;
        }
        case 'modo':
          if (P.e.oculta[v.p] && v.p !== YO && !P.prueba) { anotar(`${quien(v.p)} elige su objetivo en secreto.`); break; }
          anotar(`${quien(v.p)} elige ganar ${v.m === 'mas' ? 'MÁS' : 'MENOS'} bazas que su Amenaza.`);
          await aviso(`${quien(v.p)}: ${v.m === 'mas' ? 'MÁS' : 'MENOS'} bazas que su Amenaza.`);
          break;
        case 'sinIntercambio':
          anotar(`${quien(v.p)} no tiene con quién intercambiar.`);
          await aviso(`${quien(v.p)} no tiene con quién intercambiar.`, 0.8);
          break;
        case 'aviso':
          if (v.texto === 'derecha') { anotar('Todos pasan 1 carta a su derecha (Elrond).'); P.mensaje = 'Elrond: todos pasan a la vez 1 carta a su derecha.'; pintar(); await circuloDerecha(); await pausa(0.4); }
          if (v.texto === 'espejo') { anotar('Espejo: cada uno da 1 carta a cada otro jugador.'); await aviso('Espejo de Galadriel: cada uno da 1 carta a cada otro jugador.'); }
          break;
        case 'reparto':
          P.reparto = true;
          await aviso('Se reparten más cartas.', 0.8);
          if (P.e.evento === 'espejo') chispas(zona('.mano'));
          break;
        case 'dar':
        case 'devolver': {
          const ve = v.de === YO || v.a === YO;
          const base = `${quien(v.de)} ${v.t === 'dar' ? 'pasa' : 'devuelve'} 1 carta a ${quien(v.a)}`;
          anotar(ve ? `${base}: ${nombreCarta(v.c)}.` : `${base}.`, ve ? '' : ` [prueba: ${nombreCarta(v.c)}]${pct}`);
          if (v.sim) {
            // Intercambio simultáneo: la carta queda en el aire hasta que todos hayan elegido.
            if (v.a === YO) P.nuevas = [...(P.nuevas || []), v.c];
            P.mensaje = base + '.'; pintar();
            if (v.de !== YO || !P.yaVolo) await dejarEnAire(P, v); else await pausa(0.2);
            break;
          }
          if (v.de !== YO || !P.yaVolo) {
            P.mensaje = base + '.'; pintar();
            await volar(v.a === YO ? v.c : 'dorso', origenJugador(v.de), origenJugador(v.a), { desvanecer: v.a !== YO });
          }
          if (v.a === YO) { P.nuevas = [v.c]; await aviso(`${quien(v.de)} te ${v.t === 'dar' ? 'pasa' : 'devuelve'}: ${nombreCarta(v.c)}.`, 1.1); }
          else if (v.de !== YO) await pausa(0.4);
          break;
        }
        case 'abrir':
          anotar(`${quien(v.p)} juega con la mano boca arriba.`);
          break;
        case 'apartar': case 'primera': case 'guardar': {
          const t = v.t === 'guardar' ? 'guarda 1 carta boca abajo'
            : (v.t === 'apartar' ? `aparta ${nombreCarta(v.c)} para la última baza` : `deja ${nombreCarta(v.c)} para la primera baza`);
          anotar(`${quien(v.p)} ${t}.`);
          await aviso(`${quien(v.p)} ${t}.`);
          break;
        }
        case 'recuperar':
          anotar(`${quien(v.p)} recupera ${TT() ? 'sus cartas metidas' : 'su carta guardada'}.`);
          await aviso(`${quien(v.p)} recupera ${TT() ? 'sus cartas metidas' : 'su carta guardada'}.`, 0.8);
          break;
        case 'cuerno':
          anotar(`Cuerno de Gondor: ${quien(v.p)} tiene más cartas de ${listaY(v.palos.map(s => PALOS[s].nombre))}.`);
          pintar(); cuernoSonido(); onda(origenJugador(v.p), 'oro', 4);
          await aviso(`Cuerno de Gondor: ${quien(v.p)} anuncia ${listaY(v.palos.map(s => PALOS[s].nombre))}.`, 1.4);
          break;
        case 'comienzo':
          anotar(`Inicia la primera baza ${quien(v.p)}.`);
          P.mensaje = `Inicia ${quien(v.p)}.`;
          break;
        case 'revela':
          anotar(`${TT() ? 'Palantír' : 'Bosque Viejo'}: se revela ${nombreCarta(v.c)}.`);
          await pausa(0.5);
          break;
        case 'balrog':
          anotar(`Balrog: se revelan ${v.cartas.map(nombreCarta).join(', ')} (suma ${v.cartas.reduce((s, c) => s + valor(c), 0)}).`);
          P.balrogVis = v.cartas.slice();
          await pausa(0.5);
          break;
        case 'jugar': {
          const ver = !v.oculta || v.p === YO || P.prueba;
          anotar(`${quien(v.p)} juega ${ver ? nombreCarta(v.c) : `una carta de ${PALOS[v.c[0]].nombre} boca abajo`}${v.c === 'R1' ? (v.ganar ? ' y GANA la baza' : ' como un 1') : ''}.`, mio ? '' : pct);
          P.ocultas = [];
          P.mesa.push({ p: v.p, c: v.c, ganar: v.ganar, oculta: v.oculta });
          if (!(v.p === YO && P.yaVolo && !v.origen)) {
            const desde = v.origen ? (zona(`[data-extra="${v.p}"]`) || origenJugador(v.p)) : origenJugador(v.p);
            P.volando = v.p; pintar();
            await volar(ver ? v.c : 'dorso', desde, zona(`[data-slot="${v.p}"]`), { girar: v.p === YO ? 0 : (v.p % 2 ? -6 : 6) });
            P.volando = null;
          }
          pintar();
          break;
        }
        case 'eligeLider':
          anotar(`${quien(v.p)} decide que inicie ${quien(v.a)}.`);
          await aviso(`${quien(v.p)} decide que inicie ${quien(v.a)}.`);
          break;
        case 'baza': {
          const reg = P.e.historial[v.numero - 1];
          P.volteando = P.mesa.filter(j => j.oculta && j.p !== YO).map(j => j.p);
          anotar(v.p === null ? (TT() ? `Baza ${v.numero}: nadie la gana.` : `Baza ${v.numero}: nadie la gana (el Bosque Viejo la supera).`) : `Baza ${v.numero}: gana ${quien(v.p)}.`);
          P.mostrarBaza = reg;
          P.mensaje = v.p === null ? (TT() ? 'Nadie gana la baza: se aparta y inicia el mismo jugador.' : 'El Bosque Viejo supera la carta ganadora: nadie gana la baza.')
            : (v.p === YO ? `Ganas la baza ${v.numero}.` : `${quien(v.p)} gana la baza ${v.numero}.`);
          if (v.p === null && v.rev) await animarSauce(v.rev);
          if (P.e.evento === 'anduin' && v.p !== null) {
            const jg = reg.cartas.find(j => j.p === v.p);
            if (jg && jg.c[0] === 'V') { pintar(); onda(zona(`[data-slot="${v.p}"]`), 'rio', 3); }
          }
          if (P.volteando.length) sonido();
          await pausa(1.15 + 0.4 * P.volteando.length);
          await barrer(reg);
          P.mostrarBaza = null; P.volteando = []; P.balrogVis = null;
          P.mesa = [];
          P.mensaje = '';
          pintar();
          break;
        }
        case 'derrota': {
          const t = { brujo: `${quien(v.p)} solo podía iniciar con Anillos (Rey Brujo): pierden la ronda.`,
            terror: `${quien(v.p)} solo podía iniciar con Colinas (Terror): pierden la ronda.`,
            balrog: 'El Balrog supera la suma de la baza: pierden la ronda.', ...RAZONES_TT(v) }[v.razon];
          anotar(t);
          if (v.razon === 'balrog') { P.mensaje = t; pintar(); await romperPuente(); }
          await aviso(t, 1.6);
          break;
        }
      }
    }
  }

  const RAZONES_TT = v => ({
    orcos: `${v.p !== null && v.p !== undefined ? quien(v.p) : 'Alguien'} solo podía iniciar con Orcos o Haradrim (no pueden iniciar una baza): pierden.`,
    cansancio: `${v.p !== null && v.p !== undefined ? quien(v.p) : 'Alguien'} jugó Cansancio sin iniciar la baza: pierden.`,
    marismas: `${v.p !== null && v.p !== undefined ? quien(v.p) : 'Alguien'} tuvo que iniciar con Sombras (Ciénagas de los Muertos): pierden.`,
    voz: `${v.p !== null && v.p !== undefined ? quien(v.p) : 'Alguien'} tuvo que iniciar con una Torre (Voz de Saruman): pierden.`,
    nazgul: `${v.p !== null && v.p !== undefined ? quien(v.p) : 'Alguien'} tuvo que iniciar con Anillos (Nazgûl): pierden.`,
    haradrim: 'Se ganó una carta de Haradrim junto con una de Sombras: pierden.',
    theoden: 'Théoden ganó una carta de valor 8: pierden.',
    aragorn: 'Aragorn no cumplió su objetivo: pierden el capítulo.',
    asedio: 'Terminó la última ronda sin completar a todos: pierden el capítulo.'
  });
  async function vueloGrupo(cartas, desdeF, hasta) {
    const desde = desdeF();
    if (!desde || !hasta) return;
    await volar('dorso', desde, hasta, { desvanecer: true });
  }

  // Las cartas de la baza se deslizan hacia quien la ganó.
  /* El Sauce se lleva la baza: su carta aparece grande y semitransparente y se encoge hacia la carta del Bosque Viejo. */
  async function animarSauce(carta) {
    if (!escena.animate) return;
    window.__sauceN = (window.__sauceN || 0) + 1;
    const meta = zona('.revelado .carta') || zona('.revelado');
    const mesa = zona('.mesa');
    if (!meta) return;
    const w = vertical ? 330 : 270, h = Math.round(w * 1.4);
    const cx = mesa ? mesa.x + mesa.w / 2 : ancho / 2, cy = mesa ? mesa.y + mesa.h / 2 : alto * 0.45;
    const el = document.createElement('div');
    el.className = 'volando sauce';
    el.style.cssText = `left:${cx - w / 2}px;top:${cy - h / 2}px;width:${w}px;height:${h}px;transform-origin:50% 50%`;
    el.innerHTML = `<img src="${url(carta)}" alt="">`;
    escena.appendChild(el);
    const dx = meta.x + meta.w / 2 - cx, dy = meta.y + meta.h / 2 - cy, k = meta.w / w;
    sonido();
    try {
      await el.animate([
        { transform: 'scale(1.25)', opacity: 0, filter: 'blur(6px)' },
        { transform: 'scale(1)', opacity: 0.6, filter: 'blur(0px)', offset: 0.28 },
        { transform: 'scale(1)', opacity: 0.6, filter: 'blur(0px)', offset: 0.5 },
        { transform: `translate(${dx}px,${dy}px) scale(${k})`, opacity: 0.95, filter: 'blur(0px)' }
      ], { duration: J && J.atrasado ? 500 : 1500, easing: 'ease-in-out', fill: 'forwards' }).finished;
    } catch { /* cancelada */ }
    el.remove();
    const t = vista.querySelector('.revelado');
    if (t) { t.classList.remove('golpe'); void t.offsetWidth; t.classList.add('golpe'); }
  }

  async function barrer(reg) {
    const hasta = reg.ganador === null ? { x: ancho / 2 - 20, y: -160, w: 40, h: 56 } : origenJugador(reg.ganador);
    const vuelos = reg.cartas.map((j, i) => {
      const r = zona(`[data-slot="${j.p}"]`);
      return espera(i * 50).then(() => volar(j.c, r, hasta, { ms: ritmo() * 0.9, desvanecer: true }));
    });
    vista.querySelectorAll('.jugada').forEach(el => { el.style.visibility = 'hidden'; });
    await Promise.all(vuelos);
  }

  function anotar(texto, secreto = '') { J.registro.push({ texto, secreto }); }

  /* ---------- final de ronda ---------- */
  function final(P) {
    const e = P.e, r = e.resultado, cap = CAPITULOS[e.capitulo - 1];
    const pr = r.progreso;
    const invitado = RED_J.rol === 'invitado';
    // Asedio del Abismo de Helm: si se pierde el capítulo, se empieza de nuevo.
    const asedio = TT() && !!cap.rondas;
    const capPerdido = asedio && !r.capituloGanado && (!!r.derrota || pr.rondas >= cap.rondas);
    // Superar el capítulo con al menos otra persona real abre el siguiente (también para los invitados).
    if (r.capituloGanado && (J.humanos || []).length >= 2) {
      if (JUEGO === JUEGO_AJ) {
        if (!ajustes.conReal.includes(e.capitulo)) ajustes.conReal.push(e.capitulo);
      } else {
        const g = ajustes.juegos[JUEGO] = ajustes.juegos[JUEGO] || { capitulo: 1, superados: [], conReal: [], progreso: {} };
        g.conReal = g.conReal || [];
        if (!g.conReal.includes(e.capitulo)) g.conReal.push(e.capitulo);
      }
      guardarAjustes();
    }
    if (invitado) { /* el progreso lo guarda el anfitrión */ } else if (r.capituloGanado) {
      if (!ajustes.superados.includes(e.capitulo)) ajustes.superados.push(e.capitulo);
      delete ajustes.progreso[e.capitulo];
    } else if (capPerdido) delete ajustes.progreso[e.capitulo];
    else if (cap.larga || cap.grupos) ajustes.progreso[e.capitulo] = asedio && !r.victoria ? ajustes.progreso[e.capitulo] || pr : pr;
    if (asedio && !invitado && !capPerdido && !r.capituloGanado) ajustes.progreso[e.capitulo] = pr;
    guardarAjustes();
    pintar();
    if (r.mithril !== null) brilloMithril(r.mithril);
    if (r.victoria) { confeti(r.capituloGanado ? 260 : 150); poner('victoria'); } else { derrotaVisual(); poner('derrota'); }
    const filas = e.personajes.map((id, p) => {
      const ok = r.cumplidos[p];
      let st = null;
      try { st = M.estadoObjetivo(e, p); } catch { st = (r.estados || [])[p]; }
      const marca = r.mithril === p ? '<span class="estado hecho">✔ Cota de Mithril</span>'
        : ok ? '<span class="estado hecho">✔ Cumplido</span>'
        : st === 'abierto' ? '<span class="estado pendiente">◦ Quedó pendiente</span>'
        : '<span class="estado fallo">✘ Falló su misión</span>';
      return `<tr><td>${nombre(p)}</td><td><b>${PERSONAJES[TT() ? (idVisible(e, p) || id) : id].nombre}</b></td><td class="obj">${objetivoTexto(p, true)}</td><td class="marca">${marca}</td></tr>`;
    }).join('');
    const largo = (cap.larga || cap.grupos) && !capPerdido;
    let estadoCap = '';
    if (largo && !r.capituloGanado) {
      const faltan = TT() ? M.faltantes(e, pr) : (cap.grupos ? [0, 1].filter(g => !pr.grupos.includes(g)).map(g => `Grupo ${g + 1}`)
        : M.requeridos(cap).filter(x => !pr.completados.includes(x)).map(x => PERSONAJES[x].nombre));
      if (cap.evento === 'moria') faltan.push(...['puertas', 'tumba', 'oscuridad', 'puente'].filter(x => !pr.eventos.includes(x)).map(x => EVENTOS[x].nombre));
      estadoCap = `<div class="nota">Falta completar: ${faltan.join(', ') || '—'}.${pr.mithril ? ' La Cota de Mithril ya se usó.' : ''}</div>`;
    }
    const titulo = r.capituloGanado ? 'Capítulo superado' : (r.victoria ? 'Ronda superada' : 'Derrota');
    const siguiente = r.capituloGanado && e.capitulo < CAPITULOS.length;
    abrirModal(`<div class="caja resultado-caja ${r.victoria ? 'gano' : 'perdio'}">
      <h2>${capPerdido ? 'Capítulo perdido' : titulo} · Capítulo ${cap.n}</h2>
      ${r.derrota ? `<div class="nota">${{ brujo: 'Rey Brujo: no se pudo evitar iniciar con Anillos.', terror: 'Terror: no se pudo evitar iniciar con Colinas.', balrog: 'El Balrog superó la suma de una baza.', ...RAZONES_TT({ p: r.derrota.p, razon: r.derrota.razon }) }[r.derrota.razon]}</div>` : ''}
      ${capPerdido ? '<div class="nota">El capítulo se pierde: hay que empezarlo de nuevo.</div>' : ''}
      ${e.viejos && !e.volteados && !r.derrota ? '<div class="nota">Los Ancianos de Blanco no llegaron a voltearse: pierden.</div>' : ''}
      ${r.anticipado && !r.derrota ? '<div class="nota">Ronda terminada antes: el resultado ya era seguro.</div>' : ''}
      ${r.mithril !== null ? `<div class="nota">Se usó la Cota de Mithril para ${PERSONAJES[e.personajes[r.mithril]].nombre}.</div>` : ''}
      <table class="resultado">${filas}</table>${estadoCap}
      ${invitado ? '<div class="nota">El anfitrión decide cómo seguir.</div>' : ''}
      <div class="fila">${invitado ? '<button class="sec" data-act="ganadas">Cartas ganadas</button><button class="sec" data-act="registro">Registro</button><button class="sec" data-act="salirSala">Salir de la sala</button>' : `
        ${siguiente ? '<button data-act="siguiente">Siguiente capítulo</button>' : ''}
        ${largo && r.victoria && !r.capituloGanado ? '<button data-act="ronda">Siguiente ronda</button>' : ''}
        ${!r.victoria && !capPerdido ? `<button data-act="ronda">${largo ? 'Reintentar ronda' : 'Reintentar'}</button>` : ''}
        ${capPerdido ? '<button data-act="reinicio">Reintentar capítulo</button>' : ''}
        ${largo && !r.victoria ? '<button class="sec" data-act="reinicio">Reiniciar capítulo</button>' : ''}
        ${r.capituloGanado ? '<button class="sec" data-act="repetir">Repetir capítulo</button>' : ''}
        <button class="sec" data-act="ganadas">Cartas ganadas</button>
        <button class="sec" data-act="registro">Registro</button>
        <button class="sec" data-act="menu">Menú</button>`}
      </div></div>`);
    manejadores = {
      salirSala,
      siguiente: () => { ajustes.capitulo = e.capitulo + 1; guardarAjustes(); comenzarCapitulo(false); },
      ronda: () => { omitirRelato = e.capitulo; comenzarCapitulo(true); },
      reinicio: () => { delete ajustes.progreso[e.capitulo]; guardarAjustes(); omitirRelato = e.capitulo; comenzarCapitulo(false); },
      repetir: () => { omitirRelato = e.capitulo; comenzarCapitulo(false); },
      registro: () => registro(() => final(P)),
      ganadas: () => cartasGanadas(() => final(P)),
      menu
    };
  }

  /* ---------- objetivos y progreso ---------- */
  function amenazaVisible(p) {
    const e = J.e;
    if (e.amenaza[p] === null) return null;
    if (p === YO || !e.oculta[p] || J.prueba || M.estadoObjetivo(e, p) === 'hecho') return e.amenaza[p];
    return null;
  }
  function objetivoTexto(p, final = false) {
    const e = J.e, id = e.personajes[p];
    if (TT()) { const ide = idVisible(e, p); const PT = PERSONAJES[ide]; return PT.objetivo(e.n, null, null, e); }
    const P = PERSONAJES[id];
    const v = final ? e.amenaza[p] : amenazaVisible(p);
    let t = P.objetivo(e.n, v, (final || v !== null) ? e.modo[p] : null);
    if (e.rango[p]) t = `Gana entre ${e.rango[p][0]} y ${e.rango[p][1]} bazas.`;
    if (id === 'gimli' && e.evento === 'tumba') t = 'Gana 4 Montañas de valores consecutivos.';
    if (id === 'gandalf' && e.evento === 'saruman') t = 'Gana una carta de cada valor del 1 al 8.';
    if (id === 'gandalf' && e.evento === 'puertas') t += ' Además, gana al menos 1 Colina, 1 Montaña y 1 Bosque.';
    if (e.jinete[p] === 'aliento') t += ' No ganes ninguna carta de valor 8.';
    return t;
  }

  function progresoTT(p) {
    const e = J.e, id = e.personajes[p], g = e.ganadas[p];
    const cuenta = f => g.filter(f).length;
    const lin = [`Bazas: <strong>${e.bazas[p]}</strong>`];
    const pal = c => c[0];
    if (['legolas', 'gimli'].includes(id)) { const s = id === 'legolas' ? 'F' : 'M'; lin.push(`${PALOS[s].nombre}: ${cuenta(c => pal(c) === s)}/${e.n === 3 ? 6 : 4}`); }
    if (['eomer', 'legolasc', 'gimlic'].includes(id)) lin.push(`Orcos: ${cuenta(c => pal(c) === 'O')}`);
    if (id === 'treebeard') lin.push(`Bosques: ${cuenta(c => pal(c) === 'F')}`);
    if (id === 'frodo' && e.carga !== null) lin.push(`Anillos: ${cuenta(c => pal(c) === 'R')}/${e.carga}`);
    if (id === 'sam' && e.carga !== null) lin.push(`Colinas: ${cuenta(c => pal(c) === 'H')}/${e.carga}`);
    if (['quickbeam', 'beechbone'].includes(id)) lin.push(`Bosques: ${cuenta(c => pal(c) === 'F')}`);
    if (['gollumW', 'smeagolM'].includes(id)) lin.push(`Cartas de valor 2: ${cuenta(c => !'OATX'.includes(pal(c)) && valor(c) === 2)}`);
    if (e.metidas[p].length) lin.push(`Metidas: ${e.metidas[p].length}`);
    const est = M.estadoObjetivo(e, p, !(p === YO || J.prueba));
    if (est === 'hecho') lin.push('<span class="estado hecho">★ Cumplido</span>');
    if (est === 'fallo') lin.push('<span class="estado fallo">✘ Fallado</span>');
    return lin.join('<br>');
  }
  function progreso(p) {
    const e = J.e, id = e.personajes[p];
    if (!id) return '';
    if (TT()) return progresoTT(p);
    const g = e.ganadas[p];
    const cuenta = f => g.filter(f).length;
    const v = amenazaVisible(p);
    const lin = [`Bazas: <strong>${e.bazas[p]}</strong>`];
    if (id === 'frodo') { const s = M.asientoDe(e, 'sam_c'); lin.push(`Anillos: ${cuenta(c => c[0] === 'R') + (s >= 0 ? e.ganadas[s].filter(c => c[0] === 'R').length : 0)}/${e.n === 3 ? 4 : 2}`); }
    if (id === 'maggot' && v !== null) lin.push(`Valor ${v}: ${cuenta(c => valor(c) === v)}/2`);
    if (['sam', 'gimli', 'legolas', 'haldir', 'orophin', 'sam_c', 'legolas_c', 'gimli_c'].includes(id) && v !== null && !(id === 'gimli' && e.evento === 'tumba')) {
      const palos = PERSONAJES[id].amenaza;
      lin.push('Busca: ' + palos.map(s => `${g.includes(s + v) ? '✔' : ''}${v} ${PALOS[s].singular}`).join(', '));
    }
    if (id === 'glorfindel') lin.push(`Sombras: ${cuenta(c => c[0] === 'S')}/8`);
    if (id === 'gloin' || id === 'arwen') { const s = id === 'gloin' ? 'M' : 'F'; lin.push(`${PALOS[s].nombre}: ${cuenta(c => c[0] === s)}`); }
    if (['radagast', 'shadowfax', 'gwaihir'].includes(id)) {
      const s = { radagast: 'F', shadowfax: 'H', gwaihir: 'M' }[id];
      lin.push(`Bazas con ${PALOS[s].singular}: ${e.historial.filter(h => h.ganador === p && h.cartas.some(j => j.c[0] === s)).length}/2`);
    }
    if (id === 'gandalf' && e.evento === 'saruman') lin.push(celdasSaruman(g));
    if (id === 'gandalf' && e.evento === 'puertas') lin.push(iconosPuertas(g));
    if (id === 'gimli' && e.evento === 'tumba') lin.push(ranurasTumba(g));
    if (id === 'strider' && v !== null && e.modo[p]) lin.push(`${e.modo[p] === 'mas' ? 'Más' : 'Menos'} de ${v}`);
    if (e.rango[p]) lin.push(`Meta: ${e.rango[p][0]}–${e.rango[p][1]}`);
    if (['aragorn', 'aragorn_c'].includes(id) && v !== null && !e.rango[p]) lin.push(`Meta: ${v}`);
    if (e.cuerno && e.cuerno.p === p) lin.push(`Cuerno: ${e.cuerno.palos.map(s => PALOS[s].nombre).join(', ')}`);
    const est = M.estadoObjetivo(e, p, !(p === YO || J.prueba));
    if (est === 'hecho') lin.push('<span class="estado hecho">★ Cumplido</span>');
    if (est === 'fallo') lin.push('<span class="estado fallo">✘ Fallado</span>');
    return lin.join('<br>');
  }

  const ordenar = mano => { const O = TT() ? 'HMFSRAOXT' : 'HMFSVR'; return mano.slice().sort((a, b) => O.indexOf(a[0]) - O.indexOf(b[0]) || valor(a) - valor(b)); };
  // Mi mano: en Dos Torres incluye la carta que Gandalf tiene boca arriba delante.
  const manoDe = (e, p) => (TT() ? e.manos[p].concat(e.frente[p]) : e.manos[p]);

  /* Posiciones de las bazas jugadas y de los paneles de los otros jugadores. */
  function disposicion(n) {
    if (!vertical) {
      const abajo = { x: 594, y: 296 };
      const base = { w: 92, h: 129, perdida: { x: 232, y: 150 }, anillo: { x: 954, y: 156 }, extra: { x: 954, y: 292 }, mesa: 'left:410px;top:120px;width:460px;height:330px' };
      if (n === 3) return { ...base, pos: [{ jugada: abajo },
        { jugada: { x: 440, y: 200 }, panel: 'left:8px;top:72px;width:206px' },
        { jugada: { x: 748, y: 200 }, panel: 'right:8px;top:72px;width:206px' }] };
      return { ...base, pos: [{ jugada: abajo },
        { jugada: { x: 464, y: 226 }, panel: 'left:8px;top:72px;width:206px' },
        { jugada: { x: 594, y: 156 }, panel: 'left:470px;top:66px;width:340px', compacto: true },
        { jugada: { x: 724, y: 226 }, panel: 'right:8px;top:72px;width:206px' }],
        mesa: 'left:410px;top:150px;width:460px;height:300px' };
    }
    const arriba = 356, abajo = alto - 566;
    const h = Math.min(160, Math.floor((abajo - arriba) / 2)), w = Math.round(h * 5 / 7);
    const cx = 310 - w / 2, medio = Math.round((arriba + abajo - h) / 2), sep = w + 28;
    const yo = { jugada: { x: cx, y: abajo - h } };
    const pos = n === 3
      ? [yo, { jugada: { x: cx - sep, y: medio - 20 }, panel: 'left:8px;top:92px;width:297px' },
             { jugada: { x: cx + sep, y: medio - 20 }, panel: 'right:8px;top:92px;width:297px' }]
      : [yo, { jugada: { x: cx - sep, y: medio }, panel: 'left:6px;top:92px;width:198px' },
             { jugada: { x: cx, y: arriba }, panel: 'left:211px;top:92px;width:198px' },
             { jugada: { x: cx + sep, y: medio }, panel: 'right:6px;top:92px;width:198px' }];
    return { w, h, pos, perdida: { x: 12, y: medio - 10 }, anillo: { x: 512, y: medio - 30 }, extra: { x: 498, y: medio + 96 },
      mesa: `left:${cx - sep - 10}px;top:${arriba - 6}px;width:${2 * sep + w + 20}px;height:${abajo - arriba + 12}px` };
  }

  function mini(cartas, cara) {
    return `<div class="mini ${cara ? 'abierta' : ''}">${cartas.map(c => cara ? carta(c, 'c:' + c) : carta('dorso', null)).join('')}</div>`;
  }

  // Cartas pequeñas al lado del personaje: Amenaza, Jinete, regalo.
  // Fichas de Torre y de Carga junto al nombre (Dos Torres).
  function fichasTT(p) {
    if (!TT()) return '';
    const e = J.e, out = [];
    if (e.ficha.T1 === p) out.push('<span class="ficha-t blanca" title="Ficha de la Torre Blanca">♖</span>');
    if (e.ficha.T2 === p) out.push('<span class="ficha-t negra" title="Ficha de la Torre Negra">♜</span>');
    if (e.carga !== null && ['frodo'].includes(e.personajes[p])) out.push(`<span class="ficha-t carga" title="Ficha de Carga">${e.carga}</span>`);
    if (e.pasos && e.pasos[p]) out.push(`<span class="ficha-t paso">${e.pasos[p] === 'primero' ? '1.er paso' : 'Últ. paso'}</span>`);
    if (e.personajes[p] && ['quickbeam', 'beechbone'].includes(e.personajes[p]) && e.colina[e.personajes[p]] !== null) out.push(`<span class="ficha-t carga" title="Colina elegida">H${e.colina[e.personajes[p]]}</span>`);
    return out.length ? `<span class="fichas">${out.join('')}</span>` : '';
  }
  function insignias(p) {
    const e = J.e, out = [];
    if (TT()) {
      if (e.caballo[p]) out.push(carta('h_' + e.caballo[p], 'i:h_' + e.caballo[p], 'amenaza'));
      return out.join('');
    }
    const id = e.personajes[p];
    if (e.rango[p]) out.push(carta('g_espada', 'i:g_espada', 'amenaza'));
    else if (id === 'gimli' && e.evento === 'tumba') out.push(carta('e_tumba', 'i:e_tumba', 'amenaza'));
    else if (e.amenaza[p] !== null) {
      const v = amenazaVisible(p);
      const k = v === null ? (CAPITULOS[e.capitulo - 1].amenaza === 4 ? 't_dorso' : 'a_dorso') : imgAmenaza(e, v);
      out.push(carta(k, 'i:' + k, 'amenaza'));
    }
    if (e.jinete[p]) out.push(carta('j_' + e.jinete[p], 'i:j_' + e.jinete[p], 'amenaza'));
    if (e.regalo[p] && e.regalo[p] !== 'espada') out.push(carta('g_' + e.regalo[p], 'i:g_' + e.regalo[p], 'amenaza' + (e.regalo[p] === 'mithril' && e.progreso.mithril ? ' gastada' : '')));
    if (e.modo[p] && (p === YO || !e.oculta[p] || J.prueba)) out.push(`<div class="ficha-modo">${e.modo[p] === 'mas' ? 'MÁS' : 'MENOS'}</div>`);
    return out.join('');
  }
  function extras(p) {
    const e = J.e, out = [];
    if (TT()) {
      const ver = p === YO || J.prueba;
      if (e.metidas[p].length) out.push(`<div class="extra metidas" data-extra="${p}" title="Cartas metidas bajo el personaje">${e.metidas[p].map(c => ver ? carta(c, 'c:' + c) : carta('dorso', null)).join('')}<span>${e.metidas[p].length > 1 ? 'metidas' : 'metida'}</span></div>`);
      if (e.entish && e.entish.p === p) out.push(`<div class="extra entish" data-extra="${p}" title="Bajo la ficha de la Torre Blanca">${carta(e.entish.c, 'c:' + e.entish.c)}<span>bajo la ficha</span></div>`);
      if (e.frente[p].length && p !== YO) out.push(`<div class="extra frente" data-extra="${p}">${e.frente[p].map(c => carta(c, 'c:' + c)).join('')}<span>al frente</span></div>`);
      if (e.reveladas && e.reveladas[p]) out.push(`<div class="extra">${carta(e.reveladas[p], 'c:' + e.reveladas[p])}<span>revelada</span></div>`);
      return out.length ? `<div class="extras">${out.join('')}</div>` : '';
    }
    if (e.apartada[p]) out.push(`<div class="extra" data-extra="${p}" title="Última baza">${carta(e.apartada[p], 'c:' + e.apartada[p])}<span>última</span></div>`);
    if (e.adelantada[p]) out.push(`<div class="extra" data-extra="${p}">${carta(e.adelantada[p], 'c:' + e.adelantada[p])}<span>1.ª baza</span></div>`);
    if (e.guardada[p]) out.push(`<div class="extra">${p === YO || J.prueba ? carta(e.guardada[p], 'c:' + e.guardada[p]) : carta('dorso', null)}<span>guardada</span></div>`);
    return out.length ? `<div class="extras">${out.join('')}</div>` : '';
  }

  function panel(p, d) {
    const e = J.e, id = e.personajes[p];
    const turno = e.fase !== 'fin' && M.actor(e) === p && !J.mostrarBaza;
    const est = id ? M.estadoObjetivo(e, p, !J.prueba) : 'abierto';
    const cartaP = id ? carta(imgPersonaje(id, e.n, e, p), `p:${TT() ? idVisible(e, p) : id}:${e.n}${TT() && e.lado[p] ? ':1' : ''}`, `retrato ${est} ${giroEspejo(p)}`, '',
      est === 'hecho' ? `<img class="estrella" src="${url('estrella')}" alt="">` : '')
      : carta('dorso', null, 'retrato');
    const abierta = e.abierta[p] || J.prueba;
    const mano = abierta ? mini(ordenar(e.manos[p]), true) : '';
    const titulo = `<b>${J.nombres[p]}${!TT() && p === e.portador && e.evento !== 'espejo' ? ' <span class="token">💍</span>' : ''}</b>${fichasTT(p)}`;
    const detalle = `<div class="pj">${personaje(p)} <span class="cuenta">· ${J.contando ? J.contando[p] : e.manos[p].length} cartas</span></div>${progreso(p)}`;
    const objetivo = J.resolver && M.actor(e) === YO && ((e.fase === 'dar' && e.tarea.destinos.includes(p)) || (e.fase === 'devolver' && e.tarea.a === p));
    const clase = `panel ${turno ? 'turno' : ''} ${objetivo ? 'objetivo' : ''} ${J.prueba || e.abierta[p] ? 'prueba' : ''}`;
    const drop = `data-drop="p:${p}" data-panel="${p}"`;
    const jin = claseJinete(p), deco = decoJinete(p);
    if (vertical) return `<div class="${clase} ${jin}" style="${d.panel}" ${drop}>${deco}
      <div class="info">${titulo}</div><div class="cartas">${cartaP}<div class="ins">${insignias(p)}</div>${extras(p)}</div><div class="info">${detalle}</div>${mano}</div>`;
    return `<div class="${clase} ${d.compacto ? 'compacto' : ''} ${jin}" style="${d.panel}${d.compacto && abierta ? ';width:520px;left:380px' : ''}" ${drop}>${deco}
      <div class="fila-panel">${cartaP}<div class="info">${titulo}${detalle}</div>${d.compacto ? `<div class="ins">${insignias(p)}</div>` : ''}</div>${!d.compacto && insignias(p) ? `<div class="ins fila-ins">${insignias(p)}</div>` : ''}${extras(p)}${mano}</div>`;
  }

  /* Indicaciones y botones del turno del jugador. */
  function instrucciones(e) {
    const t = e.tarea;
    let mensaje = '', botones = '';
    const dest = xs => listaY(xs.map(a => a === -1 ? 'la carta perdida' : (a === -2 ? 'la carta del evento' : quien(a))));
    switch (e.fase) {
      case 'grupo': {
        const cap = CAPITULOS[e.capitulo - 1];
        mensaje = 'Elige el grupo de esta ronda:';
        botones = M.accionesLegales(e).map(a => `<button data-act="boton:grupo${a.g}">Grupo ${a.g + 1}: ${grupos(cap, e.n)[a.g].personajes.map(id => PERSONAJES[id].nombre.split(' ')[0]).join(', ')}</button>`).join('');
        break;
      }
      case 'elegir':
        mensaje = J.sel ? '' : (e.eligePor !== null && e.eligePor !== undefined ? `Asigna un personaje a ${nombre(e.turno)} (★ = obligatorio).` : 'Elige tu personaje (★ = obligatorio).');
        if (J.sel) botones = `<button data-act="confirmar">${e.eligePor !== null && e.eligePor !== undefined ? `Asignar a ${PERSONAJES[J.sel].nombre}` : `Elegir a ${PERSONAJES[J.sel].nombre}`}</button>`;
        break;
      case 'meter':
        mensaje = t.apartar ? `Arrastra a la mesa una carta de tu mano para apartarla boca abajo (faltan ${t.k}).` : `Arrastra a la mesa la carta que metes bajo tu personaje${t.k > 1 ? ` (faltan ${t.k})` : ''}.`;
        break;
      case 'reponer': mensaje = 'Gandalf: arrastra a la mesa una carta de tu mano para dejarla boca arriba en lugar de la que jugaste.'; break;
      case 'revelar': mensaje = 'Arrastra a la mesa la carta de tu mano que revelas (sigue en tu mano).'; break;
      case 'paso':
        mensaje = 'Escaleras: ¿tomas un Paso?';
        botones = t.opciones.map(v => `<button data-act="boton:paso_${v}">${{ primero: 'Primer Paso', ultimo: 'Último Paso', ninguno: 'Ninguno' }[v]}</button>`).join('');
        break;
      case 'dar':
        if (t.cada && !t.devolucion) mensaje = t.destinos.length === 1 && !t.simultaneo ? `Arrastra 1 carta hacia ${dest(t.destinos)}.` : `Arrastra 1 carta hacia cada uno. Faltan: ${dest(t.destinos)}.`;
        else if (t.cada) mensaje = `Intercambio simultáneo: arrastra 1 carta hacia cada uno. Faltan: ${dest(t.destinos)}.`;
        else mensaje = `Intercambio: arrastra 1 carta hacia ${dest(t.destinos)}.`;
        if (t.simultaneo && e.bloqueadas.length) mensaje += ' (No puedes pasar las que acabas de recibir.)';
        break;
      case 'devolver':
        mensaje = `${quien(t.a)} te pasó ${nombreCarta(t.recibida)}. Arrastra 1 carta hacia ${nombre(t.a)} para devolver${t.simultaneo ? ' (no puede ser la misma)' : ''}.`;
        break;
      case 'repetir':
        mensaje = `Tu Amenaza es ${e.amenaza[YO]}. Meriadoc permite robar otra una vez.`;
        botones = '<button data-act="boton:rep0">Conservar</button><button class="sec" data-act="boton:rep1">Robar otra</button>';
        break;
      case 'modo':
        mensaje = `Tu Amenaza es ${e.amenaza[YO]}. ¿Ganarás más o menos bazas que ese número?`;
        botones = `<button data-act="boton:mas">Más de ${e.amenaza[YO]}</button><button data-act="boton:menos">Menos de ${e.amenaza[YO]}</button>`;
        break;
      case 'valor':
        mensaje = t.carga ? 'Elige tu ficha de Carga (cuántos Anillos ganarás):' : (t.colina ? 'Elige una de las dos Colinas reveladas:' : (t.espada ? 'La Espada que estaba Rota: elige cuántas bazas ganarás.' : (t.devolver ? 'Elige una de las dos Amenazas robadas:' : 'Elige tu Amenaza (cuántas bazas exactas ganarás):')));
        botones = t.opciones.map(v => `<button data-act="boton:v${v}">${t.carga ? `Carga ${v}` : (t.colina ? `Colina ${v}` : (t.espada ? `${v}–${v + 1}` : v))}</button>`).join('');
        break;
      case 'apartar': mensaje = 'Arrastra a la mesa la carta que apartas para la última baza.'; break;
      case 'primera': mensaje = 'Arrastra a la mesa la carta que se jugará en la primera baza.'; break;
      case 'guardar': mensaje = 'Arrastra a la mesa la carta que guardas boca abajo.'; break;
      case 'lider':
        mensaje = 'Ganaste la baza: elige quién inicia la siguiente.';
        botones = M.accionesLegales(e).map(a => `<button data-act="boton:l${a.a}">${a.a === YO ? 'Yo' : quien(a.a)}</button>`).join('');
        break;
      case 'jugar':
        if (J.pideAnillo) {
          mensaje = 'Anillo Único:';
          botones = '<button data-act="anillo:1">Ganar la baza</button><button data-act="anillo:0">Jugarlo como 1</button><button class="sec" data-act="anillo:x">Cancelar</button>';
        } else {
          mensaje = e.baza.length ? (e.baza[0].c[0] && M.cartasJugables(e, YO).some(c => c[0] === e.baza[0].c[0]) ? `Tu turno: arrastra una carta de ${PALOS[e.baza[0].c[0]].nombre} a la mesa.` : 'Tu turno: no tienes el palo, arrastra cualquier carta a la mesa.')
            : 'Tu turno: arrastra a la mesa la carta con la que inicias.';
          if (e.guardada[YO]) botones = '<button class="sec" data-act="recuperar">Recuperar carta guardada</button>';
          if (TT()) {
            const acs = M.accionesLegales(e);
            if (acs.some(a => a.t === 'recuperar')) botones += '<button class="sec" data-act="recuperar">Recuperar mis cartas metidas</button>';
            if (acs.some(a => a.t === 'cambiar')) botones += '<button class="sec" data-act="cambiarMetida">Cambiar carta metida</button>';
            if (acs.some(a => a.luz)) botones += `<button class="${J.usaLuz ? '' : 'sec'}" data-act="luz">Luz de Eärendil: ${J.usaLuz ? 'sí' : 'no'}</button>`;
            if (e.paloBaza === null && e.baza.length && M.cartasJugables(e, YO).length) mensaje = 'Tu turno: la carta que juegues fija el palo de esta baza.';
          }
        }
        break;
    }
    return { mensaje, botones };
  }

  const BOTON_ACCION = {
    rep0: { t: 'repetir', si: false }, rep1: { t: 'repetir', si: true },
    mas: { t: 'modo', m: 'mas' }, menos: { t: 'modo', m: 'menos' }
  };
  function accionBoton(v) {
    if (v === 'ok') return 'ok';
    if (BOTON_ACCION[v]) return BOTON_ACCION[v];
    if (v.startsWith('grupo')) return { t: 'grupo', g: +v.slice(5) };
    if (v.startsWith('v')) return { t: 'valor', v: +v.slice(1) };
    if (v.startsWith('paso_')) return { t: 'paso', v: v.slice(5) };
    if (v.startsWith('l')) return { t: 'lider', a: +v.slice(1) };
    return v;
  }

  // Cartas de la mano que sirven en las fases de Dos Torres que se resuelven arrastrando a la mesa.
  const cartasAccion = e => [...new Set(M.accionesLegales(e).filter(a => a.c).map(a => a.c))];
  function cartasArrastrables(e) {
    switch (e.fase) {
      case 'meter': case 'reponer': case 'revelar': return cartasAccion(e);
      case 'jugar': return J.pideAnillo ? [] : M.cartasJugables(e, YO);
      case 'dar': case 'devolver': return M.cartasPasables(e, YO);
      case 'apartar': case 'primera': return e.manos[YO].filter(c => c !== 'R1');
      case 'guardar': return e.manos[YO].slice();
    }
    return null;
  }

  function primeraVez(k) {
    J.animados = J.animados || {};
    if (J.animados[k]) return false;
    J.animados[k] = true;
    return true;
  }

  const rel = p => (p - YO + J.e.n) % J.e.n; // posición en pantalla: yo siempre abajo

  function pintar() {
    if (!J) return;
    if (arrastre && arrastre.activo) return; // no interrumpir un arrastre
    ambiente();
    const e = J.e, cap = CAPITULOS[e.capitulo - 1], d = disposicion(e.n), pos = d.pos;
    const miTurno = !!J.resolver && M.actor(e) === YO && !J.botones.some(b => b[1] === 'ok');
    let mensaje = J.mensaje, botones = J.botones.map(([t, v]) => `<button data-act="boton:${v}">${t}</button>`).join('');
    let validas = null;
    if (miTurno) {
      const ins = instrucciones(e);
      mensaje = ins.mensaje; botones = ins.botones;
      validas = cartasArrastrables(e);
    }

    // Elección de personaje
    let eleccion = '';
    if (e.fase === 'elegir' || e.fase === 'grupo') {
      const { pool, oblig } = M.config(e);
      const elegibles = e.fase === 'elegir' ? M.personajesElegibles(e) : [];
      const libres = e.fase === 'grupo' ? [] : pool.filter(id => !e.personajes.includes(id));
      let medida = '';
      if (vertical) {
        // el mayor tamaño con el que todas las cartas caben en el espacio disponible
        const disponible = alto - 436 - 358;
        let h = 230;
        for (; h > 90; h -= 4) {
          const cols = Math.max(1, Math.floor((604 + 12) / (Math.round(h * 5 / 7) + 12)));
          const filas = Math.ceil(libres.length / cols);
          if (filas * h + 12 * (filas - 1) <= disponible) break;
        }
        medida = `width:${Math.round(h * 5 / 7)}px;height:${h}px`;
      } else if (libres.length > 5) medida = 'width:116px;height:162px';
      if (e.fase === 'grupo' && e.evento === 'ruptura') { eleccion = seleccionGrupo(e); medida = null; }
      const hechos = e.progreso.completados;
      if (medida !== null) eleccion = `<div class="eleccion ${primeraVez('eleccion') ? 'sube' : ''}">` + libres.map((id, i) => {
        const ok = miTurno && elegibles.includes(id);
        const marca = (oblig.includes(id) ? `<img class="estrella" src="${url('estrella')}" alt="">` : '') +
          (hechos.includes(id) ? '<span class="completado">✔ completado</span>' : '');
        return carta(imgPersonaje(id, e.n), `p:${id}:${e.n}`, `${ok || !miTurno ? '' : 'no'} ${J.sel === id ? 'sel' : ''}`,
          `style="${medida};animation-delay:${i * 40}ms" ${ok ? `data-act="personaje:${id}"` : ''}`, marca);
      }).join('') + '</div>';
    }

    // Mesa
    let mesa = '';
    const enJuego = !['elegir', 'grupo'].includes(e.fase);
    if (enJuego) {
      // La mesa muestra lo ya presentado (el motor puede haber cerrado la baza antes de que termine la animación).
      const jugadas = J.mostrarBaza ? J.mostrarBaza.cartas.map(j => ({ ...j, oculta: false })) : J.mesa;
      mesa += `<div class="mesa" data-drop="mesa" style="${d.mesa}"><span>Suelta aquí</span></div>`;
      for (let p = 0; p < e.n; p++) {
        const { x, y } = pos[rel(p)].jugada;
        const j = jugadas.find(k => k.p === p);
        const estilo = `left:${x}px;top:${y}px;width:${d.w}px;height:${d.h}px`;
        if (!j || J.ocultas.includes(j.c) || J.volando === p) { mesa += `<div class="hueco" data-slot="${p}" style="${estilo}"></div>`; continue; }
        const gana = J.mostrarBaza && J.mostrarBaza.ganador === p;
        const tapada = j.oculta && p !== YO && !J.prueba;
        const voltea = J.mostrarBaza && J.volteando && J.volteando.includes(p);
        mesa += `<div class="jugada ${gana ? 'gana' : ''} ${J.mostrarBaza && !gana ? 'pierde' : ''} ${voltea ? 'voltea' : ''}" data-slot="${p}" style="${estilo}${voltea ? `;--d:${J.volteando.indexOf(p) * 450}ms` : ''}">${tapada ? carta('dorso', null, '', '', `<div class="palo-oculto">${PALOS[j.c[0]].nombre}</div><div class="venda"></div>`) : carta(j.c, 'c:' + j.c, '', '', j.oculta && !J.mostrarBaza ? '<div class="venda-mini"></div>' : '')}${j.c === 'R1' && j.ganar ? '<div class="etiqueta">GANA</div>' : ''}</div>`;
      }
    }

    // Carta(s) perdida(s), token del Anillo, cartas reveladas
    let perdida = '';
    const eligiendo = vertical && (e.fase === 'elegir' || e.fase === 'grupo');
    if (eligiendo) d.perdida = { x: 12, y: alto - 458 };
    const perdidas = e.perdidas.length ? e.perdidas : [];
    if (e.evento === 'tumulos') {
      if (J.tumulo === undefined) J.tumulo = e.pilas.tumulo.length;
      if (J.tumulo > 0) perdida = nieblaMazo(d);
    } else if (TT() ? perdidas.length : (perdidas.length || e.evento !== 'tumulos')) {
      const vacia = !perdidas.length;
      perdida = `<div class="abs perdida ${vacia ? 'tomada' : ''}" style="left:${d.perdida.x}px;top:${d.perdida.y}px" ${e.tarea && e.tarea.destinos && e.tarea.destinos.includes(-1) ? 'data-drop="perdida"' : ''}>
        <div class="pila">${vacia ? carta('dorso', null, 'fantasmal') : perdidas.map((c, i) => carta(c, 'c:' + c, '', `style="left:${i * 40}px"`)).join('')}</div>
        <div class="rotulo">${vacia ? 'Perdida (tomada)' : (perdidas.length > 1 ? 'Cartas perdidas' : 'Carta perdida')}</div></div>`;
    }
    const anillo = eligiendo || (TT() && cap.mazo !== 2) ? '' : `<div class="abs anillo" style="left:${d.anillo.x}px;top:${d.anillo.y}px">
      <img src="${url(e.anillosAbiertos ? 'anillo_si' : 'anillo_no')}" alt="" class="${e.anillosAbiertos ? 'roto' : ''}">
      <div class="rotulo">${e.anillosAbiertos ? 'Anillos abiertos' : 'No iniciar con Anillos'}</div></div>`;
    let revelado = '';
    if (TT() && e.pool.length && !eligiendo) {
      const oculta = e.poolOculta;
      const drop = e.tarea && e.tarea.destinos && e.tarea.destinos.includes(-2) ? 'data-drop="pool"' : '';
      revelado = `<div class="abs revelado pool" style="left:${d.extra.x}px;top:${d.extra.y}px" ${drop}>
        <div class="pila">${carta(oculta ? 'dorso' : e.pool[0], oculta ? null : 'c:' + e.pool[0])}</div>
        <div class="rotulo">Carta del evento</div></div>`;
    } else if (enJuego && (e.revelada || e.balrogs.length)) {
      const cs = e.revelada ? [e.revelada] : e.balrogs;
      revelado = `<div class="abs revelado" style="left:${d.extra.x}px;top:${d.extra.y}px">
        <div class="pila">${cs.map((c, i) => carta(c, 'c:' + c, primeraVez('rev' + e.numBaza + c) ? 'aparece' : '', `style="left:${i * 22}px;animation-delay:${i * 90}ms"`)).join('')}</div>
        <div class="rotulo">${e.revelada ? (TT() ? 'Palantír' : 'Bosque Viejo') : `Balrog: ${cs.reduce((s, c) => s + valor(c), 0)}`}</div></div>`;
    }

    const barra = enJuego && e.evento === 'puente' ? barraBalrog(d, J) : '';

    // Mi mano
    const mano = ordenar(manoDe(e, YO));
    const miJ = e.jinete[YO];
    const iniciando = miTurno && e.fase === 'jugar' && !e.baza.length;
    const prohibida = c => iniciando && ((miJ === 'brujo' && c[0] === 'R') || (miJ === 'terror' && c[0] === 'H'));
    // Mano en abanico, separada del borde inferior (en iPhone, deslizar desde el borde minimiza la app).
    const reparto = J.reparto; J.reparto = false;
    const { F, pos: abanicoPos } = abanico(J.repartiendo ? 0 : mano.length);
    const n = J.repartiendo ? 0 : mano.length;
    const manoHtml = mano.slice(0, n).map((c, i) => {
      const { ang, left, top } = abanicoPos[i];
      const ok = validas && validas.includes(c);
      const clases = `${validas && !ok ? 'no' : ''} ${ok ? 'arrastrable' : ''} ${J.nuevas.includes(c) ? 'nueva' : ''} ${J.ocultas.includes(c) ? 'arrastrada' : ''} ${reparto ? 'repartida' : ''} ${prohibida(c) ? 'prohibida' : ''} ${miJ === 'aliento' && valor(c) === 8 && c !== 'R1' ? 'aura8' : ''}`;
      return carta(c, 'c:' + c, clases, `data-c="${c}" style="left:${left}px;top:${top}px;width:${F.w}px;height:${F.h}px;rotate:${(ang * 180 / Math.PI).toFixed(2)}deg;z-index:${i + 1};animation-delay:${i * 40}ms"`);
    }).join('');

    const miId = e.personajes[YO];
    const miEst = miId ? M.estadoObjetivo(e, YO) : 'abierto';
    const yo = eligiendo ? '' : `<div class="yo ${miTurno ? 'turno' : ''} ${claseJinete(YO)}" data-panel="${YO}">${decoJinete(YO)}
      ${miId ? carta(imgPersonaje(miId, e.n, e, YO), `p:${TT() ? idVisible(e, YO) : miId}:${e.n}${TT() && e.lado[YO] ? ':1' : ''}`, `retrato ${miEst} ${giroEspejo(YO)}`, '', miEst === 'hecho' ? `<img class="estrella" src="${url('estrella')}" alt="">` : '') : carta('dorso', null, 'retrato')}
      <div class="datos"><b class="dorado">Tú${!TT() && e.portador === YO && e.evento !== 'espejo' ? ' 💍' : ''}</b>${fichasTT(YO)}<br>${miId ? '<span class="pj">' + PERSONAJES[miId].nombre + '</span><br>' + progreso(YO) : 'Sin personaje'}</div>
      <div class="ins">${insignias(YO)}</div>${extras(YO)}</div>`;

    const evPrincipal = TT() ? (e.eventos || []).find(x => EVENTOS[x] && tiene('e_' + x)) : e.evento;
    const evCarta = evPrincipal && EVENTOS[evPrincipal] ? carta('e_' + evPrincipal, 'i:e_' + evPrincipal, 'mini-ev') : '';
    const ronda = (e.progreso.rondas || 0) + 1;
    const fasesJuego = e.fase === 'jugar' || e.fase === 'fin' || e.fase === 'lider';
    vista.innerHTML = `
      <div class="barra">
        <div class="nombre">Cap. ${cap.n}${vertical ? '' : ': ' + cap.titulo}${cap.larga || cap.grupos ? ` · R${ronda}` : ''} · ${fasesJuego ? `Baza ${Math.min(e.totalBazas, e.numBaza + (J.mostrarBaza || e.fase === 'fin' ? 0 : 1))}/${e.totalBazas}` : 'Preparación'}${e.evento === 'bosque' && fasesJuego && e.numBaza - e.bazas.reduce((a, b) => a + b, 0) > 0 ? ` · Sauce ${e.numBaza - e.bazas.reduce((a, b) => a + b, 0)}` : ''}${J.prueba ? ' · Prueba' : ''}</div>
        ${evCarta}
        <button class="sec hamburguesa" data-act="opciones" aria-label="Menú"><span></span><span></span><span></span></button>
      </div>
      ${e.manos.map((_, p) => p === YO ? '' : panel(p, pos[rel(p)])).join('')}
      ${perdida}${anillo}${revelado}${barra}${mesa}${eleccion}
      <div class="mensaje ${eligiendo ? 'eligiendo' : ''}">${mensaje ? `<span class="${miTurno ? 'tuyo' : ''}">${mensaje}</span>` : ''}${botones}</div>
      ${yo}<div class="mano">${manoHtml}</div>
      ${vertical ? '' : `<div class="marcador">Bazas jugadas: ${e.numBaza}/${e.totalBazas || e.reparto}<br>Tus bazas: ${e.bazas[YO]}</div>`}`;

    const acciones = {
      personaje: id => { if (J.sel === id) return responder({ t: 'elegir', id }); J.sel = id; pintar(); },
      confirmar: () => responder({ t: 'elegir', id: J.sel }),
      boton: v => responder(accionBoton(v)),
      anillo: g => {
        if (g === 'x') { J.pideAnillo = false; J.sel = null; J.ocultas = []; return pintar(); }
        J.yaVolo = true;
        responder({ t: 'jugar', c: 'R1', ganar: g === '1' });
      },
      recuperar: () => responder({ t: 'recuperar' }),
      luz: () => { J.usaLuz = !J.usaLuz; pintar(); },
      cambiarMetida: () => cambiarMetida(),
      opciones: () => opciones()
    };
    if (J.pideAnillo) J.ocultas = ['R1'];
    if (modal.classList.contains('oculto')) manejadores = acciones;
    else manejadoresMesa = acciones;
  }
  let manejadoresMesa = null;

  // Caballos de Rohan: cambiar una carta metida por otra de la mano.
  function cambiarMetida() {
    const e = J.e;
    let k = null, a = null;
    const dibujar = () => {
      abrirModal(`<div class="caja ancha"><h2>Cambiar carta metida</h2>
        <div>Elige la carta metida y la carta de tu mano que la reemplaza.</div>
        <div class="fila">${e.metidas[YO].map(c => carta(c, 'c:' + c, k === c ? 'sel' : '', `data-act="mk:${c}"`)).join('')}</div>
        <div class="fila">${[...new Set(e.manos[YO])].map(c => carta(c, 'c:' + c, a === c ? 'sel' : '', `data-act="ma:${c}"`)).join('')}</div>
        <div class="fila"><button data-act="ok" ${k && a ? '' : 'disabled'}>Cambiar</button><button class="sec" data-act="x">Cancelar</button></div></div>`);
    };
    manejadores = {
      mk: c => { k = c; dibujar(); }, ma: c => { a = c; dibujar(); },
      x: () => { cerrarModal(); manejadores = manejadoresMesa || manejadores; pintar(); },
      ok: () => { cerrarModal(); responder({ t: 'cambiar', a, k }); }
    };
    dibujar();
  }

  /* ---------- efectos de victoria y derrota ---------- */
  let efectoActivo = null;
  function limpiarEfectos() {
    if (!J) limpiarAmbiente();
    if (efectoActivo) { efectoActivo(); efectoActivo = null; }
    efectos.innerHTML = '';
    efectos.className = 'oculto';
    escena.classList.remove('derrota-on');
  }
  function confeti(cantidad) {
    limpiarEfectos();
    efectos.className = 'confeti';
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho; lienzo.height = alto;
    efectos.appendChild(lienzo);
    const g = lienzo.getContext('2d');
    if (!g) return;
    const colores = ['#ffd45e', '#f1d98e', '#8fe38a', '#7fe0ff', '#ffffff', '#e0a43a', '#c0e8a0'];
    const ps = [];
    const rafaga = (k, x, y, vx0, vy0) => {
      for (let i = 0; i < k; i++) ps.push({
        x: x + (Math.random() - 0.5) * 80, y,
        vx: vx0 + (Math.random() - 0.5) * 20, vy: vy0 - Math.random() * 15,
        r: 5 + Math.random() * 7, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
        c: colores[i % colores.length], forma: i % 3
      });
    };
    rafaga(cantidad, ancho / 2, alto * 0.55, 0, -12);
    const segunda = setTimeout(() => {
      rafaga(Math.round(cantidad * 0.7), ancho * 0.12, alto * 0.9, 9, -18);
      rafaga(Math.round(cantidad * 0.7), ancho * 0.88, alto * 0.9, -9, -18);
      rafaga(Math.round(cantidad * 0.5), ancho / 2, alto * 0.35, 0, -8);
    }, 900);
    let pendiente = true;
    setTimeout(() => { pendiente = false; }, 950);
    let vivo = true, t0 = performance.now();
    efectoActivo = () => { vivo = false; clearTimeout(segunda); };
    const paso = t => {
      if (!vivo) return;
      g.clearRect(0, 0, ancho, alto);
      const dt = Math.min(2, (t - t0) / 16.7); t0 = t;
      let quedan = 0;
      for (const p of ps) {
        p.vy += 0.42 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
        if (p.y < alto + 20) quedan++;
        g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c;
        if (p.forma === 0) g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
        else if (p.forma === 1) { g.beginPath(); g.arc(0, 0, p.r / 1.6, 0, 7); g.fill(); }
        else { g.beginPath(); g.moveTo(0, -p.r); g.lineTo(p.r * 0.6, p.r); g.lineTo(-p.r * 0.6, p.r); g.fill(); }
        g.restore();
      }
      if (quedan || pendiente) requestAnimationFrame(paso); else { efectos.innerHTML = ''; efectos.className = 'oculto'; }
    };
    requestAnimationFrame(paso);
  }
  function derrotaVisual() {
    limpiarEfectos();
    efectos.className = 'derrota';
    escena.classList.add('derrota-on');
    const llamas = Array.from({ length: vertical ? 14 : 22 }, (_, i) =>
      `<i style="left:${(i + 0.5) * (100 / (vertical ? 14 : 22))}%;animation-delay:${(i * 137) % 900}ms;animation-duration:${900 + (i * 211) % 700}ms;height:${90 + (i * 53) % 110}px"></i>`).join('');
    if (tiene('efecto_ojo') && tiene('efecto_fuego')) {
      // GIF propios (paquete): espiral de fuego de fondo y el Ojo sobre la torre
      efectos.innerHTML = `<div class="rojo"></div>
        <img class="fx-fuego" src="${url('efecto_fuego')}" alt="">
        <img class="fx-ojo" src="${url('efecto_ojo')}" alt="">`;
      return;
    }
    efectos.innerHTML = `<div class="rojo"></div>
      <svg class="ojo" viewBox="0 0 400 220" aria-hidden="true">
        <defs>
          <radialGradient id="iris" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#fff3b0"/><stop offset=".35" stop-color="#ffb21e"/><stop offset=".7" stop-color="#e2410f"/><stop offset="1" stop-color="#5a0a00"/></radialGradient>
          <filter id="brillo"><feGaussianBlur stdDeviation="6"/></filter>
        </defs>
        <path d="M10 110 Q200 -40 390 110 Q200 260 10 110Z" fill="#ff5a12" opacity=".55" filter="url(#brillo)"/>
        <path d="M30 110 Q200 0 370 110 Q200 220 30 110Z" fill="url(#iris)"/>
        <ellipse class="pupila" cx="200" cy="110" rx="11" ry="78" fill="#0b0200"/>
      </svg>
      <div class="llamas">${llamas}</div>`;
  }

  /* ---------- efectos de eventos especiales ---------- */
  const fxBajo = document.createElement('div'); fxBajo.id = 'fx-bajo';
  const fxAlto = document.createElement('div'); fxAlto.id = 'fx-alto';
  escena.insertBefore(fxBajo, vista); escena.insertBefore(fxAlto, modal);
  let claveAmbiente = '';
  const pasajero = (cl, html = '', estilo = '') => {
    const el = document.createElement('div');
    el.className = 'fx-pasajero ' + cl;
    if (estilo) el.style.cssText = estilo;
    el.innerHTML = html;
    escena.appendChild(el);
    return el;
  };
  const dormir = ms => espera(J && J.atrasado ? ms * 0.3 : ms);
  // Verdadero durante ~1 s desde la primera vez que se pide: sirve para animar un cambio sin repetirlo en cada redibujado.
  function reciente(k) {
    if (!J) return false;
    J.vistos = J.vistos || {};
    const t = Date.now();
    if (J.vistos[k] === undefined) J.vistos[k] = t;
    return t - J.vistos[k] < 1100;
  }
  function limpiarAmbiente() {
    claveAmbiente = ''; fxBajo.innerHTML = ''; fxAlto.innerHTML = '';
    escena.querySelectorAll('.fx-pasajero, .volando.aire').forEach(x => x.remove());
  }

  /* Fondo permanente según el evento: agua (Espejo), penumbra con antorcha (Larga Oscuridad), grieta (Ruptura). */
  function ambiente() {
    const e = J ? J.e : null;
    let k = '';
    if (e && e.evento === 'espejo') k = 'espejo';
    else if (e && e.evento === 'oscuridad') k = 'oscuridad';
    else if (e && e.evento === 'ruptura') k = 'ruptura' + e.grupo + (vertical ? 'v' : 'h');
    if (k === claveAmbiente) return;
    claveAmbiente = k; fxBajo.innerHTML = ''; fxAlto.innerHTML = '';
    if (k === 'espejo') {
      fxBajo.innerHTML = '<div class="agua">' + [[18, 28, 0], [70, 22, 1.1], [40, 62, 2.2], [84, 70, .6], [10, 78, 1.7], [55, 38, 2.9]]
        .map(([x, y, d]) => `<i style="left:${x}%;top:${y}%;animation-delay:${d}s"></i><i class="b" style="left:${x}%;top:${y}%;animation-delay:${d + 1.4}s"></i>`).join('') + '</div>';
    } else if (k === 'oscuridad') {
      fxAlto.innerHTML = '<div class="vineta"></div><div class="antorcha"></div>';
    } else if (k.startsWith('ruptura')) {
      const base = [[50, 0], [28, 12], [68, 24], [24, 38], [72, 50], [30, 62], [66, 76], [32, 88], [50, 100]];
      const pts = base.map(([a, b]) => vertical ? `${b},${a}` : `${a},${b}`).join(' ');
      fxBajo.innerHTML = `<div class="tinte g${e.grupo}"></div><svg class="grieta ${vertical ? 'h' : 'v'}" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts}" class="halo"/><polyline points="${pts}" class="linea"/></svg>`;
    }
  }

  /* Jinetes Negros: silueta oscura con humo y el nombre sobre el panel; velo (Invisible) y cadena (Espectro). */
  const SILUETA = '<svg class="silueta" viewBox="0 0 100 130" aria-hidden="true"><path d="M50 6C36 6 28 18 30 34C22 48 14 84 8 126H92C86 84 78 48 70 34C72 18 64 6 50 6Z"/><ellipse cx="50" cy="34" rx="13" ry="16" fill="#000"/><circle cx="45" cy="33" r="2.2" class="ojo-j"/><circle cx="55" cy="33" r="2.2" class="ojo-j"/></svg>';
  const CADENA = '<svg class="cadena" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="14" x2="100" y2="86"/><line x1="0" y1="86" x2="100" y2="14"/><g transform="translate(50 50) scale(.32)"><path d="M-22 -4V-22a22 22 0 0 1 44 0V-4" fill="none" stroke="#c9a24b" stroke-width="7"/><rect class="cand" x="-30" y="-6" width="60" height="46" rx="6"/></g></svg>';
  function decoJinete(p) {
    const j = J.e.jinete[p];
    if (!j) return '';
    return `<div class="jinete-fx">${SILUETA}<i></i><i></i><i></i><b class="jn">${JINETES[j].nombre}</b></div>${j === 'espectro' ? CADENA : ''}`;
  }
  function claseJinete(p) {
    const e = J.e, j = e.jinete[p];
    if (!j) return '';
    const velado = j === 'invisible' && e.oculta[p] && M.estadoObjetivo(e, p, true) !== 'hecho';
    return `con-jinete j-${j}${velado ? ' velado' : ''}`;
  }
  const giroEspejo = p => J.e.evento === 'espejo' && reciente('giro' + p) ? 'giro-brillo' : '';

  /* Progreso visual de los objetivos de evento */
  const COLORES8 = ['#e0524a', '#e8873a', '#e8c13a', '#7ed05a', '#3fc8a0', '#4aa3e8', '#8b7bf0', '#d078e0'];
  function celdasSaruman(g) {
    return '<div class="celdas">' + [1, 2, 3, 4, 5, 6, 7, 8].map(r => {
      const on = g.some(c => valor(c) === r);
      return `<i class="${on ? 'on' : ''} ${on && reciente('sar' + r) ? 'nueva' : ''}" style="--c:${COLORES8[r - 1]}">${r}</i>`;
    }).join('') + '</div>';
  }
  const ICO = {
    H: '<svg viewBox="0 0 26 26" class="ico %C"><path d="M1 21C4 10 10 8 14 14C17 9 23 10 25 21Z" fill="#7fb35a" stroke="#2c4a18" stroke-width="1.3"/></svg>',
    M: '<svg viewBox="0 0 26 26" class="ico %C"><path d="M1 22L10 5L15 14L18 9L25 22Z" fill="#a9a39a" stroke="#3a3630" stroke-width="1.3"/><path d="M10 5L7.6 9.6L10 8.6L12 10Z" fill="#fff"/></svg>',
    F: '<svg viewBox="0 0 26 26" class="ico %C"><path d="M7 3L1 14H5L1 21H13L9 14H13Z" fill="#3f8a3a" stroke="#143a12" stroke-width="1.1"/><path d="M18 6L12 17H16L12 24H25L21 17H25Z" fill="#2f7330" stroke="#143a12" stroke-width="1.1"/></svg>'
  };
  function iconosPuertas(g) {
    const t = s => g.some(c => c[0] === s);
    const todos = t('H') && t('M') && t('F');
    const hechos = ['H', 'M', 'F'].map(s => ICO[s].replace('%C', (t(s) ? 'on' : '') + (t(s) && reciente('pu' + s) ? ' nueva' : '')));
    const puerta = `<svg class="puerta ${todos ? 'abierta' : ''} ${todos && reciente('puerta') ? 'anima' : ''}" viewBox="0 0 30 36"><path d="M2 36V14a13 13 0 0 1 26 0V36Z" fill="#171008" stroke="#6b5a46" stroke-width="2"/><path class="luz" d="M5 36V15a10 10 0 0 1 20 0V36Z" fill="#ffe28a"/><path class="hoja i" d="M5 36V15a10 10 0 0 1 10-10V36Z" fill="#8a765d" stroke="#2c2216"/><path class="hoja d" d="M15 5a10 10 0 0 1 10 10V36H15Z" fill="#7a6750" stroke="#2c2216"/></svg>`;
    return `<div class="puertas">${hechos.join('')}${puerta}</div>`;
  }
  function ranurasTumba(g) {
    const vs = [...new Set(g.filter(c => c[0] === 'M').map(valor))].sort((a, b) => a - b);
    let mejor = [], act = [];
    for (const v of vs) {
      act = act.length && v === act[act.length - 1] + 1 ? [...act, v] : [v];
      if (act.length > mejor.length) mejor = act.slice();
    }
    mejor = mejor.slice(0, 4);
    return `<div class="ranuras ${mejor.length >= 4 ? 'completa' : ''}">` + [0, 1, 2, 3].map(i =>
      mejor[i] ? `<i class="on ${reciente('tu' + mejor[i]) ? 'nueva' : ''}">${mejor[i]}</i>` : '<i>·</i>').join('') + '</div>';
  }

  /* Niebla en las Quebradas: mazo oculto bajo la bruma. */
  function nieblaMazo(d) {
    return `<div class="abs perdida niebla-mazo" style="left:${d.perdida.x}px;top:${d.perdida.y}px">
      <div class="pila">${carta('dorso', null)}${carta('dorso', null)}${carta('dorso', null)}</div>
      <div class="bruma"><i></i><i></i><i></i><i></i></div>
      <div class="rotulo">Niebla (${J.tumulo} cartas)</div></div>`;
  }
  async function nieblaTumulo(P, v) {
    const m = zona('.niebla-mazo .pila');
    const hasta = origenJugador(v.p);
    if (!m || !hasta || !escena.animate) { P.tumulo = 0; return; }
    const cx = m.x + m.w / 2, cy = m.y + m.h / 2;
    for (let i = 0; i < 9; i++) {
      const s = 70 + (i * 23) % 50;
      const el = pasajero('puff', '', `left:${cx - s / 2 + ((i * 37) % 60) - 30}px;top:${cy - s / 2 + ((i * 53) % 50) - 25}px;width:${s}px;height:${s * .8}px;opacity:0;z-index:32`);
      el.animate([{ transform: 'scale(.5)', opacity: 0 }, { transform: 'scale(1.2)', opacity: .95, offset: .35 }, { transform: 'scale(2) translateY(-30px)', opacity: 0 }],
        { duration: 1500, delay: i * 70, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    }
    sonido();
    await dormir(350);
    const vuelos = [];
    for (let i = 0; i < v.k; i++) {
      vuelos.push(dormir(i * 140).then(() => {
        const el = pasajero('volando', '<img src="' + url('dorso') + '" alt="">', `left:${m.x}px;top:${m.y}px;width:${m.w}px;height:${m.h}px;z-index:34`);
        const dx = hasta.x + hasta.w / 2 - (m.x + m.w / 2), dy = hasta.y + hasta.h / 2 - (m.y + m.h / 2), s = hasta.w / m.w;
        sonido();
        return el.animate([
          { transform: 'translate(0,0) scale(.9)', opacity: 0, filter: 'blur(6px)' },
          { transform: `translate(${dx * .15}px,${dy * .15 - 20}px) scale(1.1)`, opacity: 1, filter: 'blur(0)', offset: .25 },
          { transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: 0, filter: 'blur(0)' }
        ], { duration: ritmo() * 1.5, easing: 'ease-in-out', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
      }));
    }
    await Promise.all(vuelos);
    P.tumulo = 0;
  }

  /* Intercambios simultáneos: las cartas quedan en el aire y cruzan todas a la vez. */
  async function dejarEnAire(P, v) {
    const de = origenJugador(v.de), m = zona('.mesa');
    if (!de || !m || !escena.animate) return;
    P.aire = P.aire || [];
    const n = P.aire.length, w = 52, h = 73;
    const cx = m.x + m.w / 2, cy = m.y + m.h / 2, fx = de.x + de.w / 2, fy = de.y + de.h / 2;
    const x = fx + (cx - fx) * 0.7 + ((n % 4) - 1.5) * 22, y = fy + (cy - fy) * 0.7 + (Math.floor(n / 4) % 3) * 14 - 14;
    const el = pasajero('volando aire', `<img src="${url(v.a === YO ? v.c : 'dorso')}" alt="">`, `left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px`);
    P.aire.push({ el, x, y, w, a: v.a });
    sonido();
    try {
      await el.animate([{ transform: `translate(${fx - x}px,${fy - y}px) scale(${de.w / w})`, opacity: .9 }, { transform: 'none', opacity: 1 }],
        { duration: ritmo() * 0.8, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'backwards' }).finished;
      el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-5px)' }], { duration: 900, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });
    } catch { /* cancelada */ }
  }
  async function soltarAire(P) {
    const L = P.aire || [];
    P.aire = [];
    if (!L.length) return;
    sonido();
    await Promise.all(L.map((t, i) => {
      t.el.getAnimations().forEach(a => a.cancel());
      const hasta = origenJugador(t.a);
      if (!hasta) { t.el.remove(); return null; }
      const dx = hasta.x + hasta.w / 2 - t.x, dy = hasta.y + hasta.h / 2 - t.y;
      return t.el.animate([
        { transform: 'none', opacity: 1 },
        { transform: `translate(${dx * .5}px,${dy * .5 - 26}px) scale(1.25) rotate(${i % 2 ? -8 : 8}deg)`, opacity: 1, offset: .5 },
        { transform: `translate(${dx}px,${dy}px) scale(${hasta.w / t.w})`, opacity: t.a === YO ? 1 : 0 }
      ], { duration: ritmo() * 1.3, easing: 'cubic-bezier(.25,.8,.3,1)', delay: i * 20, fill: 'forwards' }).finished.then(() => t.el.remove(), () => t.el.remove());
    }));
  }
  // Elrond: flechas circulares hacia la derecha.
  async function circuloDerecha() {
    const m = zona('.mesa');
    if (!m || !escena.animate) return;
    const R = 80, arcos = [0, 1, 2, 3].map(k => {
      const a0 = (k * 90 - 35 - 90) * Math.PI / 180, a1 = (k * 90 + 35 - 90) * Math.PI / 180;
      const x0 = R * Math.cos(a0), y0 = R * Math.sin(a0), x1 = R * Math.cos(a1), y1 = R * Math.sin(a1);
      const tx = -Math.sin(a1), ty = Math.cos(a1), nx = Math.cos(a1), ny = Math.sin(a1);
      const pts = `${x1 + tx * 14},${y1 + ty * 14} ${x1 + nx * 9},${y1 + ny * 9} ${x1 - nx * 9},${y1 - ny * 9}`;
      return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}"/><polygon points="${pts}"/>`;
    }).join('');
    const r = Math.min(m.w, m.h) * 0.56, cx = m.x + m.w / 2, cy = m.y + m.h / 2;
    const el = pasajero('giro-flechas', `<svg viewBox="-100 -100 200 200"><g>${arcos}</g></svg>`, `left:${cx - r}px;top:${cy - r}px;width:${2 * r}px;height:${2 * r}px;opacity:0`);
    sonido();
    const dur = J && J.atrasado ? 500 : 1700;
    try {
      el.animate([{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .75 }, { opacity: 0 }], { duration: dur, fill: 'forwards' });
      await el.animate([{ transform: 'rotate(0deg) scale(.85)' }, { transform: 'rotate(120deg) scale(1)' }], { duration: dur, easing: 'ease-in-out', fill: 'forwards' }).finished;
    } catch { /* cancelada */ }
    el.remove();
  }

  /* Puente de Khazad-dûm */
  function barraBalrog(d, P) {
    if (!P.balrogVis || !P.balrogVis.length) return '';
    const meta = P.balrogVis.reduce((s, c) => s + valor(c), 0);
    const cs = P.mostrarBaza ? P.mostrarBaza.cartas.map(j => j.c) : P.mesa.map(j => j.c);
    const suma = cs.reduce((s, c) => s + valor(c), 0);
    const r = Math.min(1, suma / meta), est = r >= .75 ? 'cerca' : (r >= .5 ? 'medio' : '');
    const llamas = Array.from({ length: 9 }, (_, i) => `<b style="left:${(i + .5) * 100 / 9}%;animation-delay:${(i * 97) % 500}ms"></b>`).join('');
    return `<div class="abs balrog-barra ${est} ${suma >= meta ? 'ok' : ''}" style="left:${Math.min(d.extra.x - 25, ancho - 174)}px;top:${d.extra.y + (vertical ? 106 : 112)}px">
      <div class="llamas-b">${llamas}</div><div class="relleno" style="width:${Math.round(r * 100)}%"></div><div class="txt">Jugado ${suma} / Balrog ${meta}</div></div>`;
  }
  async function romperPuente() {
    if (!escena.animate) return;
    const wB = vertical ? 600 : 900, n = 9, y = vertical ? Math.round(alto * 0.42) : 250;
    const raiz = pasajero('puente-fx', '<u></u>' + Array.from({ length: n }, (_, i) => `<i style="left:${i * 100 / n}%;width:${100 / n}%"></i>`).join(''),
      `left:${(ancho - wB) / 2}px;top:${y}px;width:${wB}px;height:70px;opacity:0`);
    sonido();
    raiz.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
    await dormir(500);
    tono(70, 32, 1.4, 'sawtooth', .3);
    raiz.querySelector('u').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, fill: 'forwards' });
    raiz.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-4px,3px)' }, { transform: 'translate(5px,-3px)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(0,0)' }], { duration: 350, iterations: 2 });
    await dormir(500);
    const piezas = [...raiz.querySelectorAll('i')];
    await Promise.all(piezas.map((el, i) => {
      const lejos = Math.abs(i - (n - 1) / 2);
      return el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${(i - 4) * 10}px,${vertical ? 700 : 520}px) rotate(${(i % 2 ? 1 : -1) * (20 + i * 7)}deg)`, opacity: .2 }],
        { duration: 1100, delay: (4 - lejos) * 90, easing: 'cubic-bezier(.5,0,1,.6)', fill: 'forwards' }).finished.catch(() => {});
    }));
    await dormir(250);
    raiz.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }).finished.then(() => raiz.remove(), () => raiz.remove());
  }

  /* Ruptura de la Comunidad: selección de grupo con la grieta en medio y transición al elegir. */
  function seleccionGrupo(e) {
    const cap = CAPITULOS[e.capitulo - 1];
    const mitades = (grupos(cap, e.n) || cap.grupos).map((gr, i) => {
      const hecho = e.progreso.grupos.includes(i);
      return `<div class="mitad m${i} ${hecho ? 'hecho' : ''}"><h4>Grupo ${i + 1}${hecho ? ' ✔' : ''}</h4><div class="fila-g">${gr.personajes.map(id => carta(imgPersonaje(id, e.n), `p:${id}:${e.n}`)).join('')}</div></div>`;
    });
    return `<div class="ruptura-sel ${mitades.length > 2 ? 'g3' : ''}">${mitades.join('<div class="grieta-sel"></div>')}</div>`;
  }
  async function animarRuptura(g) {
    if (!escena.animate) return;
    const v = vertical, cap = CAPITULOS[J.e.capitulo - 1];
    const nombresG = (grupos(cap, J.e.n) || cap.grupos)[g].personajes.map(id => PERSONAJES[id].nombre.split(' ')[0]).join(', ');
    const raiz = pasajero('rup', `<div class="mitad ${v ? 'arriba' : 'izq'}"></div><div class="mitad ${v ? 'abajo' : 'der'}"></div>
      <div class="rotulo-g">Grupo ${g + 1}<div style="font-size:20px;margin-top:6px">${nombresG}</div></div>`);
    sonido();
    tono(90, 40, .9, 'sawtooth', .25);
    const [a, b] = raiz.querySelectorAll('.mitad'), rot = raiz.querySelector('.rotulo-g');
    await dormir(900);
    const sale = (el, dx, dy) => el.animate([{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px)` }], { duration: 1100, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'forwards' }).finished.catch(() => {});
    rot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
    await Promise.all(v ? [sale(a, 0, -alto), sale(b, 0, alto)] : [sale(a, -ancho, 0), sale(b, ancho, 0)]);
    raiz.remove();
  }

  /* Efectos genéricos: ondas, destellos, chispas */
  function onda(r, tipo = 'rio', n = 3) {
    if (!r || !escena.animate) return Promise.resolve();
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, base = Math.max(r.w, r.h, 60);
    return Promise.all(Array.from({ length: n }, (_, i) => {
      const el = pasajero('onda ' + tipo, '', `left:${cx - base / 2}px;top:${cy - base / 2}px;width:${base}px;height:${base}px`);
      return el.animate([{ transform: 'scale(.3)', opacity: .9 }, { transform: 'scale(2.8)', opacity: 0 }], { duration: 1100, delay: i * 240, easing: 'ease-out', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    }));
  }
  function destello(r, tipo = 'oro') {
    if (!r || !escena.animate) return Promise.resolve();
    const el = pasajero('destello ' + tipo, '<i></i>', `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`);
    el.animate([{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .75 }, { opacity: 0 }], { duration: 1300, fill: 'forwards' });
    return el.firstChild.animate([{ transform: 'translateX(-130%) skewX(-20deg)' }, { transform: 'translateX(300%) skewX(-20deg)' }], { duration: 1100, easing: 'ease-in-out', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
  }
  function chispas(r, n = 26) {
    if (!r || !escena.animate) return Promise.resolve();
    return Promise.all(Array.from({ length: n }, (_, i) => {
      const x = r.x + ((i * 97) % 100) / 100 * r.w, y = r.y + ((i * 53) % 100) / 100 * r.h, s = 8 + (i * 7) % 12;
      const el = pasajero('chispa', '', `left:${x}px;top:${y}px;width:${s}px;height:${s}px;opacity:0`);
      return el.animate([{ transform: 'translateY(0) scale(.3) rotate(0deg)', opacity: 0 }, { opacity: 1, offset: .25 },
        { transform: `translate(${((i * 31) % 80) - 40}px,${-40 - (i * 17) % 90}px) scale(1.2) rotate(${(i % 2 ? 1 : -1) * 160}deg)`, opacity: 0 }],
      { duration: 900 + (i * 61) % 700, delay: (i * 43) % 500, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    }));
  }

  /* Sonidos sintetizados (Web Audio): cuerno, campanillas, retumbar */
  function tono(f0, f1, dur, tipo = 'sine', vol = .2, retardo = 0) {
    if (!ajustes.sonidos) return;
    const ctx = contextoAudio();
    if (!ctx) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const t = ctx.currentTime + retardo, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = tipo;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.04, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function campanillas(notas = [1319, 1760, 2093]) { notas.forEach((f, i) => tono(f, f, 1.1, 'sine', .12, i * 0.11)); }
  function cuernoSonido() {
    if (!ajustes.sonidos) return;
    const ctx = contextoAudio();
    if (!ctx) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const t = ctx.currentTime, out = ctx.createGain(), filtro = ctx.createBiquadFilter(), vib = ctx.createOscillator(), vibG = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(.32, t + .15);
    out.gain.setValueAtTime(.32, t + 1.5);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    filtro.type = 'lowpass';
    filtro.frequency.setValueAtTime(450, t);
    filtro.frequency.linearRampToValueAtTime(1700, t + .6);
    filtro.frequency.linearRampToValueAtTime(900, t + 2.2);
    vib.frequency.value = 5.5; vibG.gain.setValueAtTime(0, t); vibG.gain.linearRampToValueAtTime(3.5, t + 1.2);
    vib.connect(vibG);
    [[1, .6], [2.005, .25], [.5, .35]].forEach(([m, v]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(196 * m, t);
      o.frequency.setValueAtTime(196 * m, t + .75);
      o.frequency.linearRampToValueAtTime(293.66 * m, t + .85);
      vibG.connect(o.frequency);
      g.gain.value = v;
      o.connect(g); g.connect(filtro);
      o.start(t); o.stop(t + 2.5);
    });
    filtro.connect(out); out.connect(ctx.destination);
    vib.start(t); vib.stop(t + 2.5);
  }
  function brilloMithril(p) {
    const r = zona(`[data-panel="${p}"]`);
    destello(r, 'plata');
    onda(origenJugador(p), 'plata', 2);
    if (escena.animate) {
      const el = pasajero('flash-plata');
      el.animate([{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 0 }], { duration: 1100, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    }
    campanillas([1568, 2093, 2637]);
  }

  /* ---------- ventanas ---------- */
  function abrirModal(html) { ocultarZoom(); modal.innerHTML = html; modal.classList.remove('oculto'); }
  function cerrarModal() { modal.classList.add('oculto'); modal.innerHTML = ''; }

  function ventana(html, alCerrar) {
    const previos = manejadores;
    manejadoresMesa = null;
    abrirModal(html);
    manejadores = {
      cerrar: () => {
        cerrarModal();
        if (alCerrar) return alCerrar();
        manejadores = manejadoresMesa || previos;
      }
    };
    return manejadores;
  }

  function opciones() {
    const m = ventana(`<div class="caja opciones-juego">
      <h2>Menú</h2>
      <button data-act="cerrar">Volver al juego</button>
      <button class="sec" data-act="capitulo">Reglas del capítulo</button>
      ${RED_J.rol ? '' : `<button class="sec" data-act="prueba">Modo prueba: ${J.prueba ? 'sí' : 'no'}</button>`}
      <button class="sec" data-act="velocidad">Ritmo: ${ajustes.velocidad}</button>
      <button class="sec" data-act="musica">Música: ${ajustes.musica ? 'sí' : 'no'}${textoMusica()}</button>
      <button class="sec" data-act="sonidos">Sonidos: ${ajustes.sonidos ? 'sí' : 'no'}</button>
      <button class="sec" data-act="registro">Registro</button>
      <button class="sec" data-act="reglas">Reglas generales</button>
      ${document.documentElement.requestFullscreen ? '<button class="sec" data-act="pantalla">Pantalla completa</button>' : ''}
      <button class="sec" data-act="menu">${RED_J.rol === 'invitado' ? 'Salir de la sala' : 'Salir al menú'}</button>
    </div>`);
    const luego = f => () => { m.cerrar(); f(); };
    m.prueba = luego(() => { J.prueba = !J.prueba; pintar(); });
    m.velocidad = luego(() => {
      const v = Object.keys(VELOCIDADES);
      ajustes.velocidad = v[(v.indexOf(ajustes.velocidad) + 1) % v.length]; guardarAjustes(); opciones();
    });
    m.musica = luego(() => { alternarMusica(); opciones(); });
    m.sonidos = luego(() => { ajustes.sonidos = !ajustes.sonidos; guardarAjustes(); opciones(); });
    m.capitulo = luego(reglasCapitulo);
    m.registro = luego(() => registro());
    m.reglas = luego(reglas);
    m.pantalla = luego(() => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    });
    m.menu = luego(RED_J.rol === 'invitado' ? salirSala : confirmarSalida);
  }

  function alternarMusica() {
    ajustes.musica = !ajustes.musica;
    guardarAjustes();
    if (ajustes.musica) { const l = deseada; listaActual = null; poner(l); revisarAudio(); } else apagarMusica();
  }

  function confirmarSalida() {
    const m = ventana(`<div class="caja"><h2>¿Salir al menú?</h2><div>La ronda en curso se perderá${CAPITULOS[J.e.capitulo - 1].larga ? ' (los personajes ya completados se conservan)' : ''}.</div>
      <div class="fila"><button data-act="salir">Salir</button><button class="sec" data-act="cerrar">Seguir jugando</button></div></div>`);
    m.salir = menu;
  }

  // Cartas que se llevó cada jugador al terminar la ronda.
  function cartasGanadas(alCerrar) {
    const e = J.e;
    const orden = c => (['H', 'M', 'F', 'S', 'R', 'T', 'O', 'A', 'X'].indexOf(c[0]) + 1) * 100 + (M.valor(c) || 0);
    const bloques = e.personajes.map((id, p) => {
      const cs = (e.ganadas[p] || []).slice().sort((a, b) => orden(a) - orden(b));
      const pj = PERSONAJES[(TT() ? idVisible(e, p) : null) || id];
      const met = (e.metidas && e.metidas[p]) || [];
      return `<div class="ganadas-j"><h3>${nombre(p)} · ${pj ? pj.nombre : ''} <span class="tenue">${cs.length} carta${cs.length === 1 ? '' : 's'} · ${e.bazas[p]} baza${e.bazas[p] === 1 ? '' : 's'}</span></h3>
        <div class="fila mazo-g">${cs.length ? cs.map(c => carta(c, 'c:' + c)).join('') : '<span class="tenue">No ganó ninguna baza.</span>'}</div>
        ${met.length ? `<div class="fila mazo-g"><span class="tenue">Apartadas:</span>${met.map(c => carta(c, 'c:' + c)).join('')}</div>` : ''}</div>`;
    }).join('');
    ventana(`<div class="caja ancha"><h2>Cartas ganadas</h2><div class="scroll" style="height:${vertical ? alto - 240 : 400}px">${bloques}</div>
      <div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`, alCerrar);
  }

  function registro(alCerrar) {
    const filas = J.registro.map(r => `<li>${r.texto}${J.prueba && r.secreto ? `<span class="secreto">${r.secreto}</span>` : ''}</li>`).reverse().join('');
    ventana(`<div class="caja"><h2>Registro</h2><div class="scroll" style="height:${vertical ? alto - 260 : 400}px"><ul>${filas}</ul></div>
      <div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`, alCerrar);
  }

  // Mecánicas de preparación: se explican una vez por capítulo, no en cada personaje.
  const MECANICAS = {
    meter: ['Apartar una carta (tuck)', 'Eliges una carta de tu mano y la pones boca abajo bajo tu personaje. Deja de contar como parte de tu mano: no te pueden obligar a jugarla para seguir el palo y no se puede usar en un intercambio. Puedes mirarla cuando quieras, pero no cambiarla por otra. La devuelves a tu mano cuando quieras, y vuelve sola si te quedas sin cartas.'],
    guardar: ['Guardar una carta', 'Dejas 1 carta boca abajo fuera de tu mano. Puedes recuperarla cuando quieras, y vuelve sola si te quedas sin cartas.'],
    canje: ['Intercambio', 'Los dos personajes eligen 1 carta de su mano y se las pasan a la vez. No se pueden intercambiar las cartas apartadas.'],
    canjeCansancio: ['Intercambio de Cansancio', 'En el intercambio, si tienes una carta de Cansancio es la que estás obligado a entregar.'],
    negra: ['Intercambio con la Torre Negra', 'Si no tienes la Torre Negra, intercambias con quien la tenga y esa persona está obligada a dártela.'],
    multi: ['Intercambio con todos', 'Entregas 1 carta a cada uno de los demás y recibes 1 de cada uno, todo a la vez.'],
    derecha: ['Pasar a la derecha', 'Todos eligen 1 carta y la pasan a la vez al jugador de su derecha.'],
    repartir: ['Repartir cartas', 'Das 1 carta a cada uno de los demás sin recibir ninguna, así que juegas menos bazas que ellos.'],
    perdida: ['Carta perdida', 'Al preparar la ronda una carta queda boca arriba fuera del juego. Algunos personajes la agregan a su mano.'],
    frente: ['Carta al frente', 'La carta perdida queda boca arriba delante de ti y cuenta como si estuviera en tu mano: todos la ven y la juegas como cualquier otra.'],
    entish: ['Bebida de los ents', 'La carta perdida queda boca arriba bajo la ficha de la Torre Blanca.'],
    carga: ['Ficha de Carga', 'Frodo elige una ficha con un número del 2 al 5. Varios objetivos del capítulo se miden contra ese número.'],
    colina: ['Colina revelada', 'Se revela 1 carta de Colinas al azar y su valor fija el número que pide el objetivo.'],
    lider: ['Inicia la primera baza', 'Ese personaje juega la primera carta de la ronda.'],
    primera: ['Juega ya en la primera baza', 'Esa carta queda jugada de antemano en la primera baza.'],
    apartar: ['Apartar para la última baza', 'Reservas 1 carta que se jugará obligatoriamente en la última baza.'],
    abrir: ['Mano abierta', 'Juegas toda la ronda con tus cartas boca arriba, a la vista de todos.'],
    amenaza: ['Carta de Amenaza', 'Robas 1 carta de Amenaza, que agrega una condición extra a la ronda.'],
    dos: ['Dos Amenazas', 'Robas 2 cartas de Amenaza y eliges cuál se aplica.'],
    valor: ['Amenaza elegida', 'Eliges tú la carta de Amenaza que se aplica.'],
    modo: ['Más o menos', 'Al robar la Amenaza eliges si el objetivo se cumple por encima o por debajo del número.'],
    shelob: ['Ella-Laraña', 'Tomas las cuatro cartas de valor 8 y apartas 4 cartas boca abajo.']
  };

  function reglasCapitulo() {
    const e = J.e, cap = CAPITULOS[e.capitulo - 1];
    const { pool } = M.config(e);
    const evs = [];
    if (TT()) (e.eventos || []).forEach(x => EVENTOS[x] && evs.push(EVENTOS[x]));
    else if (e.evento && EVENTOS[e.evento]) evs.push(EVENTOS[e.evento]);
    const pjs = pool.map(id => {
      const P = PERSONAJES[id];
      const extra = [];
      if (cap.jinetes && cap.jinetes[id]) extra.push(`<i>${JINETES[cap.jinetes[id]].nombre}:</i> ${JINETES[cap.jinetes[id]].regla}`);
      if (cap.regalos && cap.regalos[id]) extra.push(`<i>${REGALOS[cap.regalos[id]].nombre}:</i> ${REGALOS[cap.regalos[id]].regla}`);
      return `<li><b>${P.nombre}</b>${M.config(e).oblig.includes(id) ? ' ★' : ''}: ${TT() ? P.objetivo(e.n, null, null, e) : P.objetivo(e.n)}${extra.length ? '<br>' + extra.join('<br>') : ''}</li>`;
    }).join('');
    const mecs = [], vistos = new Set();
    for (const id of pool) for (const x of (PERSONAJES[id].pasos || [])) {
      const k = Array.isArray(x) ? x[0] : x;
      if (MECANICAS[k] && !vistos.has(k)) { vistos.add(k); mecs.push(MECANICAS[k]); }
    }
    ventana(`<div class="caja"><h2>Capítulo ${cap.n}: ${cap.titulo}</h2><div class="scroll" style="height:${vertical ? alto - 260 : 400}px">
      <p><b>Duración:</b> ${duracion(cap)}. <b>Amenaza:</b> ${textoAmenaza(cap)}.</p>
      ${evs.map(x => `<h3>${x.nombre}</h3><p>${x.regla}</p>`).join('')}
      ${cap.larga ? '<p>Capítulo largo: los personajes que cumplan quedan completados. Se juegan rondas hasta completarlos a todos; si alguien falla, se repite la ronda conservando lo completado.</p>' : ''}
      ${mecs.length ? `<h3>Acciones de preparación</h3><ul>${mecs.map(m => `<li><b>${m[0]}:</b> ${m[1]}</li>`).join('')}</ul>` : ''}
      <h3>Personajes</h3><p class="tenue">Cada uno con su misión. La acción de preparación va en su carta.</p><ul>${pjs}</ul></div>
      <div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`);
  }

  function reglas() {
    ventana(`<div class="caja"><h2>Reglas</h2><div class="scroll" style="height:${vertical ? alto - 260 : 400}px">
      <h3>Objetivo</h3><p>Juego cooperativo: ganan si <b>todos</b> cumplen el objetivo de su personaje al terminar la ronda.</p>
      <h3>Cartas</h3><ul><li>Colinas, Montañas, Bosques y Sombras: 1 a 8. Anillos: 1 a 5. Algunos capítulos agregan Ríos.</li><li>Normalmente una carta queda boca arriba como «carta perdida».</li></ul>
      <h3>Preparación</h3><ul><li>Quien recibe el Anillo Único es Frodo (si Frodo está en el capítulo). Si no, elige primero.</li><li>Luego, hacia la izquierda, cada uno elige personaje. Los marcados con ★ deben quedar elegidos.</li><li>Cada personaje hace su preparación: intercambios, Amenazas, etc. Frodo no puede pasar el Anillo Único.</li></ul>
      <h3>Bazas</h3><ul><li>Se debe seguir el palo inicial si es posible; si no, se juega cualquier carta.</li><li>Gana la carta más alta del palo inicial.</li><li>No se puede iniciar con Anillos hasta que alguien haya jugado uno (salvo que solo tengas Anillos).</li><li>El Anillo Único puede ganar cualquier baza si quien lo juega lo decide; si no, vale 1.</li></ul>
      <h3>Comunicación</h3><p>No se puede hablar de las cartas en la mano.</p>
      <h3>Controles</h3><ul>
        <li><b>Jugar una carta:</b> arrástrala desde tu mano hasta la mesa (zona central).</li>
        <li><b>Dar o devolver una carta:</b> arrástrala hasta el jugador que debe recibirla (su panel se ilumina).</li>
        <li>PC: pasa el cursor sobre una carta para ampliarla. Celular: desliza el dedo de lado sobre las cartas para ampliarlas; para arrastrar, sube la carta con el dedo.</li>
        <li>Los personajes se eligen tocando su carta.</li></ul>
    </div><div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`);
  }

  /* ---------- juego en línea ---------- */
  const RED_J = { gen: 0, rol: null, codigo: '', invitados: [], link: null, cola: [], procesando: false, esperando: {}, pendiente: {} };
  const miId = (() => { try { let i = localStorage.getItem('lotr-id'); if (!i) { i = Math.random().toString(36).slice(2, 12); localStorage.setItem('lotr-id', i); } return i; } catch { return Math.random().toString(36).slice(2, 12); } })();
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const limpiarNombre = t => String(t || '').replace(/[<>"&]/g, '').trim().slice(0, 14);
  const miNombre = () => ajustes.nombre || 'Anfitrión';
  const enlaceSala = c => location.href.split('#')[0] + '#' + c;

  function enviar(link, m) { try { if (link && link.open !== false) link.send(m); } catch { /* conexión caída */ } }
  function difundir(m) { for (const g of RED_J.invitados) if (g.link) enviar(g.link, { ...m, asiento: g.asiento }); }
  const nombresLobby = () => [miNombre(), ...RED_J.invitados.filter(g => g.link).map(g => g.nombre)];
  function nombresSala(n) {
    const base = nombresBots(n);
    const usados = new Set();
    const out = base.slice();
    out[0] = miNombre(); usados.add(out[0]);
    for (const g of RED_J.invitados) if (g.asiento < n) { out[g.asiento] = g.nombre; usados.add(g.nombre); }
    const libres = NOMBRES_BOTS.filter(x => !usados.has(x));
    for (let p = 1; p < n; p++) if (!RED_J.invitados.some(g => g.asiento === p)) out[p] = libres.shift() || ('Bot ' + p);
    return out;
  }
  function enviarRonda(P, conRelato) {
    for (const g of RED_J.invitados) if (g.link && g.asiento < P.e.n)
      enviar(g.link, { t: 'ronda', e: P.e, nombres: P.nombres, asiento: g.asiento, relato: conRelato, humanos: P.humanos, nueva: true });
  }

  // Espera la jugada de un invitado; si se desconecta, juega un bot por él (devuelve null).
  function esperarRemoto(P, p) {
    P.mensaje = textoEspera(P.e, p); P.botones = []; pintar();
    if (!P.humanos.includes(p)) return Promise.resolve(null);
    // La jugada pudo llegar mientras el anfitrión aún animaba la anterior.
    const ya = RED_J.pendiente[p];
    delete RED_J.pendiente[p];
    if (ya && M.accionesLegales(P.e).some(a => JSON.stringify(a) === JSON.stringify(ya))) return Promise.resolve(ya);
    return new Promise(r => { RED_J.esperando[p] = r; });
  }
  function soltarEspera(p, v) {
    const r = RED_J.esperando[p];
    if (r) { delete RED_J.esperando[p]; r(v); } else if (v) RED_J.pendiente[p] = v;
  }

  function sala() {
    cerrarModal();
    redibujar = () => {};
    const codigoHash = (location.hash.slice(1) || '').toUpperCase();
    abrirModal(`<div class="caja sala-caja"><h2>Jugar en línea</h2>
      <label class="campo">Tu nombre<input id="nombreSala" maxlength="14" value="${esc(ajustes.nombre || '')}" placeholder="Tu nombre"></label>
      <button data-act="crear">Crear una sala nueva</button>
      <div class="o">o únete a una sala</div>
      <div class="fila"><input id="codigoSala" maxlength="5" value="${/^[A-Z0-9]{5}$/.test(codigoHash) ? codigoHash : ''}" placeholder="CÓDIGO" autocapitalize="characters"><button class="sec" data-act="unirse">Unirse</button></div>
      <div class="aviso" id="estadoSala"></div>
      <div class="nota">Cada jugador usa su celular. Los asientos libres los juega un bot. Para ver las cartas reales, cada uno debe cargar su mis-cartas.json.</div>
      <div class="fila"><button class="sec" data-act="volver">Volver</button></div></div>`);
    const nombreOk = () => {
      const n = limpiarNombre(document.getElementById('nombreSala').value);
      if (!n) { document.getElementById('estadoSala').textContent = 'Escribe tu nombre.'; return null; }
      ajustes.nombre = n; guardarAjustes(); return n;
    };
    manejadores = {
      volver: () => { cerrarSala(); portada(); },
      crear: () => { if (nombreOk()) elegirJuego('sala'); },
      unirse: () => { if (nombreOk()) unirseSala(document.getElementById('codigoSala').value); }
    };
  }

  /* --- anfitrión --- */
  function crearSala() {
    cerrarSala(); RED_J.gen++;
    RED_J.rol = 'anfitrion';
    if (!document.getElementById('estadoSala')) {
      abrirModal(`<div class="caja sala-caja"><h2>Sala de ${NOMBRE_JUEGO[JUEGO]}</h2>
        <div class="aviso" id="estadoSala">Creando sala…</div>
        <div class="fila"><button class="sec" data-act="volver">Cancelar</button></div></div>`);
      manejadores = { volver: () => { cerrarSala(); portada(); } };
    }
    const estado = t => { const el = document.getElementById('estadoSala'); if (el) el.textContent = t; else aviso(t); };
    estado('Creando sala…');
    RED.crear({
      listo: c => { RED_J.codigo = c; salaAnfitrion(); },
      error: t => { RED_J.rol = null; estado(t); },
      enlace: link => {
        link.on('data', m => datosAnfitrion(link, m));
        link.on('close', () => salioInvitado(link));
        link.on('error', () => {});
      }
    });
  }
  function salaAnfitrion() {
    cerrarModal();
    redibujar = () => {};
    const conectados = RED_J.invitados.filter(g => g.link);
    abrirModal(`<div class="caja sala-caja"><h2>Sala ${RED_J.codigo}</h2>
      <div class="codigo-grande">${RED_J.codigo}</div>
      <div class="nota">${NOMBRE_JUEGO[JUEGO]}. Comparte este código o el enlace. Hasta 3 invitados.</div>
      <div class="fila"><button class="sec" data-act="compartir">Compartir enlace</button></div>
      <ul class="lista-sala"><li>${esc(miNombre())} (anfitrión)</li>${conectados.map(g => `<li>${esc(g.nombre)}</li>`).join('')}${conectados.length ? '' : '<li class="tenue">Esperando jugadores…</li>'}</ul>
      <div class="fila"><button data-act="aCapitulos">Elegir capítulo</button><button class="sec" data-act="cerrarSala">Cerrar sala</button></div></div>`);
    manejadores = {
      compartir: () => {
        const url = enlaceSala(RED_J.codigo);
        if (navigator.share) navigator.share({ title: 'Juego de bazas', text: 'Únete a mi sala ' + RED_J.codigo, url }).catch(() => {});
        else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => aviso('Enlace copiado.'), () => aviso(url));
        else aviso(url);
      },
      aCapitulos: () => { if (conectados.length + 1 > 3) ajustes.jugadores = 4; menu(); },
      cerrarSala: () => { cerrarSala(); portada(); }
    };
  }
  function datosAnfitrion(link, m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hola') {
      const nombreG = limpiarNombre(m.nombre) || 'Invitado';
      let g = RED_J.invitados.find(x => x.id === m.id);
      if (g && g.link && g.link !== link) { try { g.link.close(); } catch { /* */ } }
      if (!g) {
        const ocupados = new Set(RED_J.invitados.map(x => x.asiento));
        let asiento = 1;
        while (ocupados.has(asiento)) asiento++;
        const enJuego = J && J.activa;
        if (asiento > 3 || (enJuego && asiento >= J.e.n)) { enviar(link, { t: 'llena' }); setTimeout(() => { try { link.close(); } catch { /* */ } }, 400); return; }
        g = { id: m.id, asiento };
        RED_J.invitados.push(g);
      }
      g.nombre = nombreG; g.link = link;
      if (J && J.activa && g.asiento < J.e.n) {
        // vuelve (o entra) a una partida en curso: retoma su asiento
        if (!J.humanos.includes(g.asiento)) J.humanos.push(g.asiento);
        J.nombres[g.asiento] = nombreG;
        enviar(link, { t: 'ronda', e: J.e, nombres: J.nombres, asiento: g.asiento, relato: false, humanos: J.humanos });
        anotar(`${nombreG} se une a la partida.`);
        pintar();
      } else {
        enviar(link, { t: 'espera', nombres: nombresLobby(), asiento: g.asiento });
        difundir({ t: 'espera', nombres: nombresLobby() });
        if (!modal.classList.contains('oculto') && modal.querySelector('.sala-caja')) salaAnfitrion();
        else if (!J) menu();
      }
    } else if (m.t === 'accion') {
      const g = RED_J.invitados.find(x => x.link === link);
      if (!g || !J || !J.activa || M.actor(J.e) !== g.asiento) return;
      const legal = M.accionesLegales(J.e).some(a => JSON.stringify(a) === JSON.stringify(m.accion));
      if (legal) soltarEspera(g.asiento, m.accion);
    }
  }
  function salioInvitado(link) {
    const g = RED_J.invitados.find(x => x.link === link);
    if (!g) return;
    g.link = null;
    if (J && J.activa) {
      J.humanos = J.humanos.filter(x => x !== g.asiento);
      anotar(`${g.nombre} se desconectó: juega un bot por él hasta que vuelva.`);
      soltarEspera(g.asiento, null);
      pintar();
    } else {
      RED_J.invitados = RED_J.invitados.filter(x => x !== g);
      difundir({ t: 'espera', nombres: nombresLobby() });
      if (!modal.classList.contains('oculto') && modal.querySelector('.sala-caja')) salaAnfitrion();
      else if (!J) menu();
    }
  }
  function cerrarSala() {
    if (RED_J.rol === 'anfitrion') difundir({ t: 'cerrada' });
    RED_J.rol = null; RED_J.invitados = []; RED_J.link = null; RED_J.cola = []; RED_J.codigo = ''; RED_J.pendiente = {};
    YO = 0;
    for (const k in RED_J.esperando) soltarEspera(+k, null);
    const tok = ++RED_J.gen; // si enseguida se crea o se une a otra sala, no se cierra la nueva
    setTimeout(() => { if (RED_J.gen === tok) RED.cerrar(); }, 200);
  }

  /* --- invitado --- */
  function unirseSala(codigo) {
    cerrarSala(); RED_J.gen++;
    const estado = t => { const el = document.getElementById('estadoSala'); if (el) el.textContent = t; };
    estado('Conectando…');
    RED_J.rol = 'invitado';
    RED.unirse(codigo, {
      estado,
      error: t => { RED_J.rol = null; estado(t); },
      abierto: link => {
        RED_J.link = link;
        RED_J.codigo = codigo.toUpperCase();
        link.on('data', datosInvitado);
        link.on('close', () => { if (RED_J.link === link) perdidaAnfitrion(); });
        link.on('error', () => {});
        enviar(link, { t: 'hola', nombre: ajustes.nombre, id: miId });
        esperaInvitado([]);
      }
    });
  }
  function esperaInvitado(nombres, texto) {
    if (J) J.activa = false;
    J = null;
    detenerVoz(); limpiarEfectos(); ocultarZoom();
    vista.innerHTML = '';
    redibujar = () => {};
    poner('menu');
    abrirModal(`<div class="caja sala-caja"><h2>Sala ${RED_J.codigo}</h2>
      <div class="nota">${texto || 'Conectado. Esperando que el anfitrión elija el capítulo…'}</div>
      <ul class="lista-sala">${nombres.map((n, i) => `<li>${esc(n)}${i === 0 ? ' (anfitrión)' : ''}</li>`).join('')}</ul>
      <div class="fila"><button class="sec" data-act="salirSala">Salir de la sala</button></div></div>`);
    manejadores = { salirSala };
  }
  function salirSala() { cerrarSala(); portada(); }
  function perdidaAnfitrion() {
    if (RED_J.rol !== 'invitado') return;
    RED_J.rol = null; YO = 0;
    const P = J;
    if (P) P.activa = false;
    J = null;
    portada();
    aviso('Se perdió la conexión con el anfitrión. Si la sala sigue abierta, vuelve a unirte con el mismo código.');
  }
  function datosInvitado(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'llena') { RED_J.rol = null; YO = 0; portada(); aviso('La sala está llena.'); return; }
    if (m.t === 'cerrada') { RED_J.rol = null; RED_J.link = null; YO = 0; if (J) J.activa = false; J = null; portada(); aviso('El anfitrión cerró la sala.'); return; }
    if (m.t === 'espera') { esperaInvitado(m.nombres || []); return; }
    if (m.t === 'ronda') { rondaInvitado(m); return; }
    if (m.t === 'paso' && J && J.activa) { RED_J.cola.push(m); procesarCola(); }
  }
  function rondaInvitado(m) {
    enlazar(m.e.juego === 'torres' ? 'torres' : 'comunidad');
    cerrarModal(); ocultarZoom(); detenerVoz(); limpiarEfectos();
    if (J) J.activa = false;
    YO = m.asiento;
    RED_J.cola = [];
    const previo = J;
    limpiarAmbiente();
    J = {
      e: m.e, activa: true, prueba: false, nombres: m.nombres, humanos: m.humanos || [],
      registro: previo ? previo.registro : [], mensaje: '', botones: [], sel: null, nuevas: [],
      mostrarBaza: null, resolver: null, ocultas: [], reparto: true, mesa: m.e.baza.map(j => ({ ...j })), listo: false
    };
    const cap = CAPITULOS[m.e.capitulo - 1];
    anotar(`— Capítulo ${m.e.capitulo}: ${cap.titulo} —`);
    const P = J;
    const jugar = async () => {
      redibujar = pintar; poner(listaJuego());
      if (m.nueva) await repartir(P); else pintar();
      if (P.e.eventosIniciales && P.e.eventosIniciales.length && m.relato) await presentar(P, P.e.eventosIniciales, null);
      P.listo = true;
      procesarCola();
    };
    if (m.relato) relato(jugar); else jugar();
  }
  async function procesarCola() {
    const P = J;
    if (!P || !P.listo || RED_J.procesando) return;
    RED_J.procesando = true;
    try {
      while (P.activa && RED_J.cola.length) {
        const m = RED_J.cola.shift();
        P.atrasado = RED_J.cola.length > 1;
        P.e = m.e;
        P.resolver = null;
        await presentar(P, m.eventos, null);
        P.ocultas = []; P.yaVolo = false;
      }
      P.atrasado = false;
    } finally { RED_J.procesando = false; }
    if (!P.activa || J !== P) return;
    if (P.e.fase === 'fin') { final(P); return; }
    if (M.actor(P.e) === YO && !P.resolver) {
      P.sel = null; P.botones = []; P.mensaje = ''; P.pideAnillo = false; P.usaLuz = false;
      const accion = await pedir(P);
      P.sel = null; P.botones = []; P.nuevas = []; P.pideAnillo = false; P.usaLuz = false;
      if (J !== P || !P.activa) return;
      P.mensaje = 'Enviando…'; pintar();
      enviar(RED_J.link, { t: 'accion', accion });
    } else {
      P.mensaje = textoEspera(P.e, M.actor(P.e)); pintar();
    }
  }

  function aviso(t) { ventana(`<div class="caja"><div>${esc(t)}</div><div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`); }

  window.__juego = () => J; // para pruebas
  window.__derrota = () => derrotaVisual(); // para pruebas
  window.__sauce = c => animarSauce(c); // para pruebas
  window.__pintar = () => pintar(); // para pruebas
  window.__fx = { onda, destello, chispas, cuernoSonido, romperPuente, animarRuptura: g => animarRuptura(g), brilloMithril, circuloDerecha, campanillas, tono, dejarEnAire: (v) => dejarEnAire(J, v), soltarAire: () => soltarAire(J), nieblaTumulo: (v) => nieblaTumulo(J, v), zona, origenJugador }; // para pruebas
  window.__red = RED_J;
  ARTE.iniciar().then(() => {
    fondo(); portada();
    if (/^[A-Z0-9]{5}$/i.test(location.hash.slice(1))) sala(); // enlace de invitación
  });
})();
