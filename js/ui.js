/* Interfaz. Las reglas están en motor.js y las decisiones de los bots en bots.js. */
(function () {
  const { PALOS, PERSONAJES, CAPITULOS, JINETES, REGALOS, EVENTOS } = DATOS;
  const M = MOTOR;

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
  const ajustes = { capitulo: 1, jugadores: 4, finAnticipado: true, velocidad: 'Normal', voz: true, musica: true, sonidos: true, superados: [], progreso: {}, ...memoria.leer() };
  // Nombres anteriores del ritmo: el antiguo «Lenta» es el nuevo «Normal».
  ajustes.velocidad = { Lenta: 'Normal', Normal: 'Rápido', 'Rápida': 'Rápido' }[ajustes.velocidad] || ajustes.velocidad;
  if (!VELOCIDADES[ajustes.velocidad]) ajustes.velocidad = 'Normal';
  if (!ajustes.progreso) ajustes.progreso = {};
  const guardarAjustes = () => memoria.guardar(ajustes);

  let J = null;          // partida en curso
  let manejadores = {};  // acciones de los botones visibles
  let audio = null;

  /* ---------- música y sonidos (desde el paquete propio o la carpeta audio/) ----------
     La música y los sonidos se decodifican y suenan con Web Audio; la narración usa un <audio>. */
  const LISTAS = { menu: ['m_menu'], comunidad: ['m_comunidad1', 'm_comunidad2', 'm_comunidad3'], victoria: ['m_victoria'], derrota: ['m_derrota'] };
  // Ganancia por pista (igualada según el volumen medio de cada archivo)
  const GANANCIA = { m_menu: 0.85, m_comunidad1: 1, m_comunidad2: 0.75, m_comunidad3: 0.85, m_victoria: 0.5, m_derrota: 0.6 };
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
    try { buf = await bufferDe(k); } catch { if (ficha === fichaMusica) estadoMusica = 'no se pudo decodificar'; return; }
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
    const ps = LISTAS[lista].filter(audioUrl);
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
    if (ajustes.musica && !listaActual && deseada && deseada !== 'victoria' && deseada !== 'derrota' && !audio) poner(deseada);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctxAudio && ctxAudio.state !== 'running') ctxAudio.resume().catch(() => {}); });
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
    if (c === 'R1') return 'Anillo Único';
    if (c === 'F9') return 'Viejo Hombre Sauce (9)';
    if (c === 'B5') return 'Balrog (5)';
    return `${valor(c)} de ${PALOS[c[0]].nombre}`;
  }
  const nombre = p => p === YO ? 'Tú' : J.nombres[p];
  const personaje = p => J.e.personajes[p] ? PERSONAJES[J.e.personajes[p]].nombre : '—';
  const quien = p => p === -1 ? 'la carta perdida' : (J.e.personajes[p] ? `${nombre(p)} (${personaje(p)})` : nombre(p));
  const imgPersonaje = (id, n) => id === 'frodo' ? `p_frodo${n === 3 ? 3 : 4}` : `p_${id}`;
  const listaY = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1];
  const verbo = (p, yo, otro) => p === YO ? yo : otro;

  /* ---------- cartas y zoom con traducción ---------- */
  const carta = (img, z, extra = '', atrib = '', contenido = '') =>
    `<div class="carta ${z ? 'zoomable' : ''} ${extra}" ${z ? `data-z="${z}"` : ''} ${atrib}><img src="${ARTE.url(img)}" alt="" draggable="false">${contenido}</div>`;

  const caja = (l, t, w, h, tam, html) =>
    `<div class="tr" style="left:${l}%;top:${t}%;width:${w}%;height:${h}%;font-size:${tam}px">${html}</div>`;

  /* Carta ampliada. Solo se traduce el texto inferior de los personajes (y el resumen del relato, a pedido). */
  function ampliada(clave, altoCarta) {
    const [tipo, id, n] = clave.split(':');
    const k = altoCarta / 600;
    let img, w = altoCarta * 5 / 7, h = altoCarta, capas = '';
    if (tipo === 'c' || tipo === 'i') img = id;
    else if (tipo === 'p') {
      const P = PERSONAJES[id], jug = +n || 4;
      img = imgPersonaje(id, jug);
      const largo = (P.objetivo(jug) + P.preparacion).length;
      const tam = (largo > 150 ? 15.5 : largo > 110 ? 17 : 19) * k;
      capas = caja(4, 71, 92, 26.5, tam, `<div>✦ ${P.objetivo(jug)}${id === 'frodo' ? ` <small>(${jug} jugadores)</small>` : ''}</div><div style="margin-top:${6 * k}px">🔨 ${P.preparacion}</div>`);
    } else if (tipo === 'libro') {
      img = 'libro' + id;
      w = Math.min(vertical ? 596 : 860, altoCarta * 7 / 5 * 0.95); h = w * 5 / 7;
    } else if (tipo === 'relato') {
      const cap = CAPITULOS[+id - 1];
      img = 'relato' + id;
      capas = caja(10, 5.5, 80, 13, 30 * k, `<b>Capítulo ${cap.n}</b>`) +
        caja(9, 21, 82, 56, 26 * k, `${cap.resumen}<div style="margin-top:${14 * k}px;font-size:${15 * k}px;opacity:.7">Resumen del relato</div>`);
    }
    return { ancho: w, alto: h, html: `<img class="base" src="${ARTE.url(img)}" alt="">${ARTE.tiene(img) ? capas : ''}` };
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
    el.innerHTML = `<img src="${ARTE.url(img)}" alt="">`;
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
    f.innerHTML = `<img src="${ARTE.url(a.c)}" alt="">`;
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
    const panel = bajo.dataset.drop.startsWith('p:') || bajo.dataset.drop === 'perdida';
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
    return zona(`[data-panel="${drop.slice(2)}"] .retrato`) || zona(`[data-panel="${drop.slice(2)}"]`);
  }

  /* Destinos válidos para soltar una carta según la fase. */
  function destinosValidos(c) {
    const e = J.e, t = e.tarea;
    switch (e.fase) {
      case 'jugar': return M.cartasJugables(e, YO).includes(c) ? ['mesa'] : [];
      case 'primera': case 'apartar': case 'guardar': return ['mesa'];
      case 'dar': return M.cartasPasables(e, YO).includes(c) ? t.destinos.map(a => a === -1 ? 'perdida' : 'p:' + a) : [];
      case 'devolver': return M.cartasPasables(e, YO).includes(c) ? ['p:' + t.a] : [];
    }
    return [];
  }
  function accionDeDrop(c, drop) {
    const e = J.e;
    switch (e.fase) {
      case 'jugar': return c === 'R1' ? null : { t: 'jugar', c, ganar: false };
      case 'primera': case 'apartar': case 'guardar': return { t: e.fase, c };
      case 'dar': return { t: 'dar', a: drop === 'perdida' ? -1 : +drop.slice(2), c };
      case 'devolver': return { t: 'devolver', c };
    }
    return null;
  }

  /* ---------- menú ---------- */
  const duracion = c => c.grupos ? 'Especial (2 rondas)' : (c.larga ? 'Larga (varias rondas)' : 'Corta (1 ronda)');
  const textoAmenaza = c => c.amenaza === 4 ? 'Jinetes Negros (1–4)' : (c.amenaza === 7 ? 'Amenazas (1–7)' : 'Sin Amenazas');

  /* Portada: elección del juego (más adelante, las expansiones). */
  const JUEGOS = [{ id: 'comunidad', nombre: 'La Comunidad del Anillo', detalle: 'Juego base · 18 capítulos', img: 'portada' }];
  function portada() {
    if (J) J.activa = false;
    J = null;
    detenerVoz(); cerrarModal(); ocultarZoom(); limpiarEfectos();
    redibujar = () => { if (modal.classList.contains('oculto')) portada(); };
    if (RED_J.rol) cerrarSala();
    manejadores = { jugar: () => menu(), enLinea: () => sala(), musica: () => { alternarMusica(); portada(); } };
    poner('menu');
    vista.innerHTML = `
      <div class="portada">
        <button class="sec boton-musica" data-act="musica" aria-label="Música">${ajustes.musica ? '♪' : '♪̸'}</button>
        <div class="anillo-portada"><img src="${ARTE.url('anillo_si')}" alt=""></div>
        <h1>El Señor de los Anillos<small>Juego de bazas</small></h1>
        <div class="juegos">${JUEGOS.map((g, i) => `
          <div class="juego-caja" data-act="jugar" style="animation-delay:${200 + i * 120}ms">
            <div class="tapa"><img src="${ARTE.url(g.img)}" alt=""></div>
            <span>${g.detalle}</span>
          </div>`).join('')}</div>
        <div class="fila botones-portada"><button class="grande jugar" data-act="jugar">Jugar</button>
        <button class="grande sec en-linea" data-act="enLinea">Jugar en línea</button></div>
        <div class="pie">Beta · juego cooperativo: solo con bots o con amigos en línea</div>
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
    if (J) J.activa = false;
    J = null;
    detenerVoz(); cerrarModal(); ocultarZoom(); limpiarEfectos();
    redibujar = () => { if (modal.classList.contains('oculto')) menu(); };
    poner('menu');
    if (RED_J.rol === 'anfitrion') difundir({ t: 'espera', nombres: nombresLobby() });
    const c = CAPITULOS[ajustes.capitulo - 1];
    const pr = ajustes.progreso[c.n];
    manejadores = {
      cap: n => {
        const nuevo = Math.max(1, Math.min(18, +n));
        if (nuevo === ajustes.capitulo) return;
        omitirRelato = 0;
        dirMenu = nuevo > ajustes.capitulo ? 1 : -1;
        ajustes.capitulo = nuevo; guardarAjustes(); menu();
      },
      jug: n => { ajustes.jugadores = +n; guardarAjustes(); menu(); },
      vel: v => { ajustes.velocidad = v; guardarAjustes(); menu(); },
      fin: () => { ajustes.finAnticipado = !ajustes.finAnticipado; guardarAjustes(); menu(); },
      comenzar: () => { if (performance.now() - ultimoDeslizar > 500) comenzarCapitulo(false); },
      reiniciar: () => { delete ajustes.progreso[c.n]; guardarAjustes(); omitirRelato = c.n; menu(); },
      reglas: () => reglas(),
      cargar: () => elegirPaquete(),
      musica: () => { alternarMusica(); menu(); },
      portada: () => portada(),
      verSala: () => salaAnfitrion(),
      quitar: async () => { await ARTE.quitar(); fondo(); menu(); }
    };
    const ob = c.grupos ? c.grupos.flatMap(g => g.obligatorios) : c.obligatorios;
    const nombres = (c.grupos ? c.grupos.flatMap(g => g.personajes) : c.personajes).map(id => {
      const hecho = pr && pr.completados.includes(id);
      return `<span class="chip-p ${ob.includes(id) ? 'oblig' : ''} ${hecho ? 'hecho' : ''}">${PERSONAJES[id].nombre.replace(/ son of .*| Gamgee| Brandybuck| Took| Greenleaf/, '')}</span>`;
    }).join('');
    const evento = c.evento === 'moria' ? 'Eventos de Moria (Puertas, Tumba de Balin, Larga Oscuridad y Puente)'
      : (c.evento ? EVENTOS[c.evento].nombre : '—');
    const regalos = Object.entries(c.regalos).map(([id, r]) => `${REGALOS[r].nombre} → ${PERSONAJES[id].nombre}`).join(' · ');
    const avance = pr ? `<div class="avance">En curso: ronda ${pr.rondas + 1}${c.larga ? ` · completados ${M.requeridos(c).filter(x => pr.completados.includes(x)).length}/${M.requeridos(c).length}` : ''}${c.evento === 'moria' ? ` · eventos ${pr.eventos.length}/4` : ''}${c.grupos ? ` · grupos ${pr.grupos.length}/2` : ''}</div>` : '';
    vista.innerHTML = `
      <button class="sec volver-portada" data-act="portada" aria-label="Portada">‹ Inicio</button>
      ${RED_J.rol === 'anfitrion' ? `<div class="aviso-sala" data-act="verSala">Sala ${RED_J.codigo} · ${RED_J.invitados.filter(g => g.link).length + 1} jugadores${RED_J.invitados.filter(g => g.link).length + 1 > ajustes.jugadores ? ' · <b>elige 4 participantes</b>' : ''} · <u>ver sala</u></div>` : ''}
      <button class="sec boton-musica" data-act="musica" aria-label="Música">${ajustes.musica ? '♪' : '♪̸'}</button>
      <div class="titulo"><span>La Comunidad del Anillo</span><small>Juego de bazas cooperativo</small></div>
      <div class="selector">
        <div class="libro zoomable ${dirMenu > 0 ? 'viene-der' : dirMenu < 0 ? 'viene-izq' : ''}" data-z="libro:${c.n}" data-act="comenzar"><img src="${ARTE.url('libro' + c.n)}" alt=""></div>
        <div class="ficha">
          <div class="cap-num">Capítulo ${c.n}${ajustes.superados.includes(c.n) ? ' <span class="sello">★ Superado</span>' : ''}</div>
          <h2>${c.titulo}</h2>
          <div class="datos-cap"><b>Personajes</b><div class="chips">${nombres}</div>
          <div class="lineas"><div><b>Duración:</b> ${duracion(c)}</div><div><b>Amenaza:</b> ${textoAmenaza(c)}</div>
          <div><b>Evento:</b> ${evento}</div>${regalos ? `<div><b>Regalos:</b> ${regalos}</div>` : ''}</div>${avance}</div>
        </div>
      </div>
      ${ARTE.conPaquete() && ARTE.incompleto() ? `<div class="paquete-viejo" data-act="cargar">Tus cartas cargadas son de una versión anterior (${ARTE.cantidad()} de 166). <u>Toca aquí para cargar el mis-cartas.json nuevo.</u></div>` : ''}
      <div class="capitulos-num">${CAPITULOS.map(k => `<button class="num ${k.n === c.n ? 'sel' : ''} ${ajustes.superados.includes(k.n) ? 'ok' : ''} ${ajustes.progreso[k.n] ? 'curso' : ''}" data-act="cap:${k.n}">${k.n}</button>`).join('')}</div>
      <div class="opciones">
        <div class="fila dos"><div class="fila"><span class="etq">Participantes</span>
          <div class="seg"><button class="${ajustes.jugadores === 3 ? 'activo' : ''}" data-act="jug:3">Tú + 2 bots</button><button class="${ajustes.jugadores === 4 ? 'activo' : ''}" data-act="jug:4">Tú + 3 bots</button></div></div>
        <div class="fila"><span class="etq">Ritmo</span><div class="seg">${Object.keys(VELOCIDADES).map(v => `<button class="${ajustes.velocidad === v ? 'activo' : ''}" data-act="vel:${v}">${v}</button>`).join('')}</div></div></div>
        <div class="fila casilla" data-act="fin"><span class="check ${ajustes.finAnticipado ? 'si' : ''}"></span>Terminar la ronda apenas el resultado sea seguro</div>
        <div class="fila">
          <button data-act="comenzar" class="grande">${pr ? 'Continuar capítulo' : 'Comenzar capítulo'}</button>
          ${pr ? '<button class="sec" data-act="reiniciar">Reiniciar</button>' : ''}
          <button class="sec" data-act="reglas">Reglas</button>
          ${ARTE.conPaquete() ? '<button class="sec" data-act="quitar">Quitar mis cartas</button>'
            : (ARTE.enCarpeta() ? '' : '<button class="sec" data-act="cargar">Cargar mis cartas</button>')}
        </div>
      </div>`;
    dirMenu = 0;
    // Deslizar la carta a los lados cambia de capítulo
    const libro = vista.querySelector('.libro');
    let sx = 0, sy = 0, activo = false;
    libro.addEventListener('pointerdown', ev => { sx = ev.clientX; sy = ev.clientY; activo = true; });
    libro.addEventListener('pointercancel', () => { activo = false; });
    libro.addEventListener('pointerup', ev => {
      if (!activo) return;
      activo = false;
      const dx = (ev.clientX - sx) / escala, dy = (ev.clientY - sy) / escala;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) { ultimoDeslizar = performance.now(); manejadores.cap(c.n + (dx < 0 ? 1 : -1)); }
    });
    ajustarLibro();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(ajustarLibro);
  }

  /* ---------- cartas propias ---------- */
  function fondo() {
    document.body.style.backgroundImage = ARTE.tiene('mapa') ? `url("${ARTE.url('mapa')}")` : '';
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
        ventana(`<div class="caja"><div>No se pudo leer el archivo. Elige <b>mis-cartas.json</b>.</div><div class="nota">${esc(String(err && err.message || err)).slice(0, 120)}</div><div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`);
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
    const pr = ajustes.progreso[cap.n] || null;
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
    const pr = ajustes.progreso[cap.n] || null;
    const e = M.nuevaRonda({ capitulo: cap.n, jugadores: ajustes.jugadores, finAnticipado: ajustes.finAnticipado, progreso: pr, evento });
    const previo = J;
    J = {
      e, activa: true, prueba: previo && !RED_J.rol ? previo.prueba : false,
      nombres: RED_J.rol ? nombresSala(e.n) : (mismaMesa && previo && previo.nombres.length === e.n ? previo.nombres : nombresBots(e.n)),
      humanos: RED_J.rol ? [0, ...RED_J.invitados.filter(g => g.link && g.asiento < e.n).map(g => g.asiento)] : [YO], registro: mismaMesa && previo ? previo.registro : [], mensaje: '', botones: [], sel: null, nuevas: [],
      mostrarBaza: null, resolver: null, ocultas: [], reparto: true, mesa: []
    };
    const ronda = (pr ? pr.rondas : 0) + 1;
    anotar(`— Capítulo ${e.capitulo}${cap.larga || cap.grupos ? `, ronda ${ronda}` : ''}${e.evento && EVENTOS[e.evento] ? ` · ${EVENTOS[e.evento].nombre}` : ''} —`);
    if (e.perdidas.length) anotar(`Carta${e.perdidas.length > 1 ? 's' : ''} perdida${e.perdidas.length > 1 ? 's' : ''}: ${e.perdidas.map(nombreCarta).join(', ')}.`);
    if (e.evento !== 'espejo') anotar(`${nombre(e.portador)} ${e.portador === YO ? 'recibes' : 'recibe'} el Anillo Único.`);
    const P0 = J;
    const jugar = async () => { redibujar = pintar; poner('comunidad'); await repartir(P0); if (P0.activa) bucle(P0); };
    const conRelato = ronda === 1 && omitirRelato !== cap.n;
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
      const a = ampliada('relato:' + cap.n, vertical ? Math.min(680, alto - 440) : 540);
      const original = `<img class="base" src="${ARTE.url('relato' + cap.n)}" alt="">`;
      const hayCarta = ARTE.tiene('relato' + cap.n);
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
    if (narra) { apagarMusica(); narrar(cap); } else poner('comunidad');
    dibujar();
  }

  /* Segunda pantalla de la presentación: reglas especiales del capítulo (si las hay). */
  function reglasEspeciales(cap, P, seguir) {
    const e = P.e;
    const nom = id => PERSONAJES[id] ? PERSONAJES[id].nombre.replace(/ son of .*| Gamgee| Brandybuck| Took| Greenleaf/, '') : id;
    const ev = e.evento && EVENTOS[e.evento] ? EVENTOS[e.evento] : null;
    const bloques = [];
    if (cap.amenaza) bloques.push(`<h3>${textoAmenaza(cap)}</h3><p>Cada personaje toma una carta de ${cap.amenaza === 4 ? 'Jinete Negro' : 'Amenaza'} y elige ganar MÁS o MENOS bazas que ese número.</p>`);
    const jin = Object.entries(cap.jinetes || {});
    if (jin.length) bloques.push(`<h3>Jinetes Negros</h3><ul>${jin.map(([id, j]) => `<li><b>${nom(id)} · ${JINETES[j].nombre}:</b> ${JINETES[j].regla}</li>`).join('')}</ul>`);
    const reg = Object.entries(cap.regalos || {});
    if (reg.length) bloques.push(`<h3>Regalos</h3><ul>${reg.map(([id, r]) => `<li><b>${nom(id)} · ${REGALOS[r].nombre}:</b> ${REGALOS[r].regla}</li>`).join('')}</ul>`);
    if (cap.grupos) bloques.push('<h3>Dos grupos</h3><p>El capítulo se juega en dos rondas, una por cada grupo.</p>');
    else if (cap.larga) bloques.push('<h3>Capítulo largo</h3><p>Los personajes que cumplen quedan completados. Se juegan rondas hasta completarlos a todos; si alguien falla, se repite la ronda conservando lo completado.</p>');
    if (!ev && !bloques.length) return seguir();
    const dibujar = () => {
      abrirModal(`<div class="caja ancha reglas-previas"><h2>Reglas especiales · Capítulo ${cap.n}</h2>
        <div class="scroll" style="max-height:${vertical ? alto - 360 : 400}px">
          ${ev ? `<div class="evento sin-accion">${carta('e_' + e.evento, 'i:e_' + e.evento)}<div><b>${ev.nombre}</b><p>${ev.regla}</p></div></div>` : ''}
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
    const dorso = ARTE.url('dorso');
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
          el.querySelector('img').src = ARTE.url(c);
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
    el.innerHTML = `<img src="${ARTE.url('dorso')}" alt="">`;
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
    el.innerHTML = `<img src="${ARTE.url('dorso')}" alt="">`;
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
      case 'elegir': return `${nombre(p)} está eligiendo personaje…`;
      case 'jugar': return `Turno de ${quien(p)}…`;
      case 'lider': return `${quien(p)} elige quién inicia…`;
      case 'dar': case 'devolver': return `${quien(p)} prepara un intercambio…`;
    }
    return `${quien(p)} prepara su carta…`;
  }

  async function bucle(P) {
    if (P.e.eventosIniciales && P.e.eventosIniciales.length) await presentar(P, P.e.eventosIniciales, null);
    while (P.activa && P.e.fase !== 'fin') {
      const e = P.e, p = M.actor(e);
      let accion, prob = null;
      if (p === YO) {
        P.sel = null; P.botones = []; P.mensaje = ''; P.pideAnillo = false;
        accion = await pedir(P);
        P.sel = null; P.botones = []; P.nuevas = []; P.pideAnillo = false;
      } else if (P.humanos.includes(p) && (accion = await esperarRemoto(P, p))) {
        // jugada de un invitado
      } else {
        P.mensaje = textoEspera(e, p);
        P.botones = [];
        pintar();
        const inicio = Date.now();
        await espera(60);
        if (!P.activa) return;
        const d = BOTS.decidir(e);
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
      const mio = (v.p ?? v.de) === YO;
      switch (v.t) {
        case 'grupo':
          anotar(`${nombre(v.p)} elige el grupo ${v.g + 1}.`);
          await aviso(`${nombre(v.p)} ${verbo(v.p, 'eliges', 'elige')} el grupo ${v.g + 1}.`);
          break;
        case 'elegir':
          anotar(`${nombre(v.p)}: elige a ${PERSONAJES[v.id].nombre}.`, mio ? '' : pct);
          break;
        case 'tomaPerdida':
          anotar(`${quien(v.p)} agrega a su mano: ${v.cartas.map(nombreCarta).join(', ')}.`);
          if (v.p === YO) P.nuevas = v.cartas.slice();
          await vueloGrupo(v.cartas, () => zona('.perdida .carta'), origenJugador(v.p));
          await aviso(`${quien(v.p)} agrega la carta perdida: ${v.cartas.map(nombreCarta).join(', ')}.`, 1.2);
          break;
        case 'tomaTumulo':
          anotar(`${quien(v.p)} roba ${v.k} cartas del mazo de los túmulos.`);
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
          if (v.texto === 'derecha') { anotar('Todos pasan 1 carta a su derecha (Elrond).'); await aviso('Elrond: todos pasan a la vez 1 carta a su derecha.'); }
          if (v.texto === 'espejo') { anotar('Espejo: cada uno da 1 carta a cada otro jugador.'); await aviso('Espejo de Galadriel: cada uno da 1 carta a cada otro jugador.'); }
          break;
        case 'reparto':
          P.reparto = true;
          await aviso('Se reparten más cartas.', 0.8);
          break;
        case 'dar':
        case 'devolver': {
          const ve = v.de === YO || v.a === YO;
          const base = `${quien(v.de)} ${v.t === 'dar' ? 'pasa' : 'devuelve'} 1 carta a ${quien(v.a)}`;
          anotar(ve ? `${base}: ${nombreCarta(v.c)}.` : `${base}.`, ve ? '' : ` [prueba: ${nombreCarta(v.c)}]${pct}`);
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
          anotar(`${quien(v.p)} recupera su carta guardada.`);
          await aviso(`${quien(v.p)} recupera su carta guardada.`, 0.8);
          break;
        case 'cuerno':
          anotar(`Cuerno de Gondor: ${quien(v.p)} tiene más cartas de ${listaY(v.palos.map(s => PALOS[s].nombre))}.`);
          await aviso(`Cuerno de Gondor: ${quien(v.p)} anuncia ${listaY(v.palos.map(s => PALOS[s].nombre))}.`, 1.4);
          break;
        case 'comienzo':
          anotar(`Inicia la primera baza ${quien(v.p)}.`);
          P.mensaje = `Inicia ${quien(v.p)}.`;
          break;
        case 'revela':
          anotar(`Bosque Viejo: se revela ${nombreCarta(v.c)}.`);
          await pausa(0.5);
          break;
        case 'balrog':
          anotar(`Balrog: se revelan ${v.cartas.map(nombreCarta).join(', ')} (suma ${v.cartas.reduce((s, c) => s + valor(c), 0)}).`);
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
          anotar(v.p === null ? `Baza ${v.numero}: nadie la gana (el Bosque Viejo la supera).` : `Baza ${v.numero}: gana ${quien(v.p)}.`);
          P.mostrarBaza = reg;
          P.mensaje = v.p === null ? 'El Bosque Viejo supera la carta ganadora: nadie gana la baza.'
            : (v.p === YO ? `Ganas la baza ${v.numero}.` : `${quien(v.p)} gana la baza ${v.numero}.`);
          if (v.p === null && v.rev) await animarSauce(v.rev);
          await pausa(1.15);
          await barrer(reg);
          P.mostrarBaza = null;
          P.mesa = [];
          P.mensaje = '';
          pintar();
          break;
        }
        case 'derrota': {
          const t = { brujo: `${quien(v.p)} solo podía iniciar con Anillos (Rey Brujo): pierden la ronda.`,
            terror: `${quien(v.p)} solo podía iniciar con Colinas (Terror): pierden la ronda.`,
            balrog: 'El Balrog supera la suma de la baza: pierden la ronda.' }[v.razon];
          anotar(t);
          await aviso(t, 1.6);
          break;
        }
      }
    }
  }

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
    el.innerHTML = `<img src="${ARTE.url(carta)}" alt="">`;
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
    if (invitado) { /* el progreso lo guarda el anfitrión */ } else if (r.capituloGanado) {
      if (!ajustes.superados.includes(e.capitulo)) ajustes.superados.push(e.capitulo);
      delete ajustes.progreso[e.capitulo];
    } else if (cap.larga || cap.grupos) ajustes.progreso[e.capitulo] = pr;
    guardarAjustes();
    pintar();
    if (r.victoria) { confeti(r.capituloGanado ? 260 : 150); poner('victoria'); } else { derrotaVisual(); poner('derrota'); }
    const filas = e.personajes.map((id, p) => {
      const ok = r.cumplidos[p];
      const marca = r.mithril === p ? '<span class="estado hecho">✔ Cota de Mithril</span>'
        : (ok ? '<span class="estado hecho">✔ Cumplido</span>' : '<span class="estado fallo">✘ No cumplido</span>');
      return `<tr><td>${nombre(p)}</td><td><b>${PERSONAJES[id].nombre}</b></td><td class="obj">${objetivoTexto(p, true)}</td><td class="marca">${marca}</td></tr>`;
    }).join('');
    const largo = cap.larga || cap.grupos;
    let estadoCap = '';
    if (largo && !r.capituloGanado) {
      const faltan = cap.grupos ? [0, 1].filter(g => !pr.grupos.includes(g)).map(g => `Grupo ${g + 1}`)
        : M.requeridos(cap).filter(x => !pr.completados.includes(x)).map(x => PERSONAJES[x].nombre);
      if (cap.evento === 'moria') faltan.push(...['puertas', 'tumba', 'oscuridad', 'puente'].filter(x => !pr.eventos.includes(x)).map(x => EVENTOS[x].nombre));
      estadoCap = `<div class="nota">Falta completar: ${faltan.join(', ') || '—'}.${pr.mithril ? ' La Cota de Mithril ya se usó.' : ''}</div>`;
    }
    const titulo = r.capituloGanado ? 'Capítulo superado' : (r.victoria ? 'Ronda superada' : 'Derrota');
    const siguiente = r.capituloGanado && e.capitulo < CAPITULOS.length;
    abrirModal(`<div class="caja resultado-caja ${r.victoria ? 'gano' : 'perdio'}">
      <h2>${titulo} · Capítulo ${cap.n}</h2>
      ${r.derrota ? `<div class="nota">${{ brujo: 'Rey Brujo: no se pudo evitar iniciar con Anillos.', terror: 'Terror: no se pudo evitar iniciar con Colinas.', balrog: 'El Balrog superó la suma de una baza.' }[r.derrota.razon]}</div>` : ''}
      ${r.anticipado && !r.derrota ? '<div class="nota">Ronda terminada antes: el resultado ya era seguro.</div>' : ''}
      ${r.mithril !== null ? `<div class="nota">Se usó la Cota de Mithril para ${PERSONAJES[e.personajes[r.mithril]].nombre}.</div>` : ''}
      <table class="resultado">${filas}</table>${estadoCap}
      ${invitado ? '<div class="nota">El anfitrión decide cómo seguir.</div>' : ''}
      <div class="fila">${invitado ? '<button class="sec" data-act="registro">Registro</button><button class="sec" data-act="salirSala">Salir de la sala</button>' : `
        ${siguiente ? '<button data-act="siguiente">Siguiente capítulo</button>' : ''}
        ${largo && r.victoria && !r.capituloGanado ? '<button data-act="ronda">Siguiente ronda</button>' : ''}
        ${!r.victoria ? `<button data-act="ronda">${largo ? 'Reintentar ronda' : 'Reintentar'}</button>` : ''}
        ${largo && !r.victoria ? '<button class="sec" data-act="reinicio">Reiniciar capítulo</button>' : ''}
        ${r.capituloGanado ? '<button class="sec" data-act="repetir">Repetir capítulo</button>' : ''}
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
    const e = J.e, id = e.personajes[p], P = PERSONAJES[id];
    const v = final ? e.amenaza[p] : amenazaVisible(p);
    let t = P.objetivo(e.n, v, (final || v !== null) ? e.modo[p] : null);
    if (e.rango[p]) t = `Gana entre ${e.rango[p][0]} y ${e.rango[p][1]} bazas.`;
    if (id === 'gimli' && e.evento === 'tumba') t = 'Gana 4 Montañas de valores consecutivos.';
    if (id === 'gandalf' && e.evento === 'saruman') t = 'Gana una carta de cada valor del 1 al 8.';
    if (id === 'gandalf' && e.evento === 'puertas') t += ' Además, gana al menos 1 Colina, 1 Montaña y 1 Bosque.';
    if (e.jinete[p] === 'aliento') t += ' No ganes ninguna carta de valor 8.';
    return t;
  }

  function progreso(p) {
    const e = J.e, id = e.personajes[p];
    if (!id) return '';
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
    if (id === 'gandalf' && e.evento === 'saruman') lin.push('Valores: ' + ([1, 2, 3, 4, 5, 6, 7, 8].filter(r => g.some(c => valor(c) === r)).join(' ') || '—'));
    if (id === 'strider' && v !== null && e.modo[p]) lin.push(`${e.modo[p] === 'mas' ? 'Más' : 'Menos'} de ${v}`);
    if (e.rango[p]) lin.push(`Meta: ${e.rango[p][0]}–${e.rango[p][1]}`);
    if (['aragorn', 'aragorn_c'].includes(id) && v !== null && !e.rango[p]) lin.push(`Meta: ${v}`);
    if (e.cuerno && e.cuerno.p === p) lin.push(`Cuerno: ${e.cuerno.palos.map(s => PALOS[s].nombre).join(', ')}`);
    const est = M.estadoObjetivo(e, p, !(p === YO || J.prueba));
    if (est === 'hecho') lin.push('<span class="estado hecho">★ Cumplido</span>');
    if (est === 'fallo') lin.push('<span class="estado fallo">✘ Fallado</span>');
    return lin.join('<br>');
  }

  const ORDEN = 'HMFSVR';
  const ordenar = mano => mano.slice().sort((a, b) => ORDEN.indexOf(a[0]) - ORDEN.indexOf(b[0]) || valor(a) - valor(b));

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
  function insignias(p) {
    const e = J.e, out = [];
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
    if (e.apartada[p]) out.push(`<div class="extra" data-extra="${p}" title="Última baza">${carta(e.apartada[p], 'c:' + e.apartada[p])}<span>última</span></div>`);
    if (e.adelantada[p]) out.push(`<div class="extra" data-extra="${p}">${carta(e.adelantada[p], 'c:' + e.adelantada[p])}<span>1.ª baza</span></div>`);
    if (e.guardada[p]) out.push(`<div class="extra">${p === YO || J.prueba ? carta(e.guardada[p], 'c:' + e.guardada[p]) : carta('dorso', null)}<span>guardada</span></div>`);
    return out.length ? `<div class="extras">${out.join('')}</div>` : '';
  }

  function panel(p, d) {
    const e = J.e, id = e.personajes[p];
    const turno = e.fase !== 'fin' && M.actor(e) === p && !J.mostrarBaza;
    const est = id ? M.estadoObjetivo(e, p, !J.prueba) : 'abierto';
    const cartaP = id ? carta(imgPersonaje(id, e.n), `p:${id}:${e.n}`, `retrato ${est}`, '',
      est === 'hecho' ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="">` : '')
      : carta('dorso', null, 'retrato');
    const abierta = e.abierta[p] || J.prueba;
    const mano = abierta ? mini(ordenar(e.manos[p]), true) : '';
    const titulo = `<b>${J.nombres[p]}${p === e.portador && e.evento !== 'espejo' ? ' <span class="token">💍</span>' : ''}</b>`;
    const detalle = `<div class="pj">${personaje(p)} <span class="cuenta">· ${J.contando ? J.contando[p] : e.manos[p].length} cartas</span></div>${progreso(p)}`;
    const objetivo = J.resolver && M.actor(e) === YO && ((e.fase === 'dar' && e.tarea.destinos.includes(p)) || (e.fase === 'devolver' && e.tarea.a === p));
    const clase = `panel ${turno ? 'turno' : ''} ${objetivo ? 'objetivo' : ''} ${J.prueba || e.abierta[p] ? 'prueba' : ''}`;
    const drop = `data-drop="p:${p}" data-panel="${p}"`;
    if (vertical) return `<div class="${clase}" style="${d.panel}" ${drop}>
      <div class="info">${titulo}</div><div class="cartas">${cartaP}<div class="ins">${insignias(p)}</div>${extras(p)}</div><div class="info">${detalle}</div>${mano}</div>`;
    return `<div class="${clase} ${d.compacto ? 'compacto' : ''}" style="${d.panel}${d.compacto && abierta ? ';width:520px;left:380px' : ''}" ${drop}>
      <div class="fila-panel">${cartaP}<div class="info">${titulo}${detalle}</div>${d.compacto ? `<div class="ins">${insignias(p)}</div>` : ''}</div>${!d.compacto && insignias(p) ? `<div class="ins fila-ins">${insignias(p)}</div>` : ''}${extras(p)}${mano}</div>`;
  }

  /* Indicaciones y botones del turno del jugador. */
  function instrucciones(e) {
    const t = e.tarea;
    let mensaje = '', botones = '';
    const dest = xs => listaY(xs.map(a => a === -1 ? 'la carta perdida' : quien(a)));
    switch (e.fase) {
      case 'grupo': {
        const cap = CAPITULOS[e.capitulo - 1];
        mensaje = 'Elige el grupo de esta ronda:';
        botones = M.accionesLegales(e).map(a => `<button data-act="boton:grupo${a.g}">Grupo ${a.g + 1}: ${cap.grupos[a.g].personajes.map(id => PERSONAJES[id].nombre.split(' ')[0]).join(', ')}</button>`).join('');
        break;
      }
      case 'elegir':
        mensaje = J.sel ? '' : 'Elige tu personaje (★ = obligatorio).';
        if (J.sel) botones = `<button data-act="confirmar">Elegir a ${PERSONAJES[J.sel].nombre}</button>`;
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
        mensaje = t.espada ? 'La Espada que estaba Rota: elige cuántas bazas ganarás.' : (t.devolver ? 'Elige una de las dos Amenazas robadas:' : 'Elige tu Amenaza (cuántas bazas exactas ganarás):');
        botones = t.opciones.map(v => `<button data-act="boton:v${v}">${t.espada ? `${v}–${v + 1}` : v}</button>`).join('');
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
    if (v.startsWith('l')) return { t: 'lider', a: +v.slice(1) };
    return v;
  }

  function cartasArrastrables(e) {
    switch (e.fase) {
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
      const hechos = e.progreso.completados;
      eleccion = `<div class="eleccion ${primeraVez('eleccion') ? 'sube' : ''}">` + libres.map((id, i) => {
        const ok = miTurno && elegibles.includes(id);
        const marca = (oblig.includes(id) ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="">` : '') +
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
        mesa += `<div class="jugada ${gana ? 'gana' : ''} ${J.mostrarBaza && !gana ? 'pierde' : ''}" data-slot="${p}" style="${estilo}">${tapada ? carta('dorso', null, '', '', `<div class="palo-oculto">${PALOS[j.c[0]].nombre}</div>`) : carta(j.c, 'c:' + j.c)}${j.c === 'R1' && j.ganar ? '<div class="etiqueta">GANA</div>' : ''}</div>`;
      }
    }

    // Carta(s) perdida(s), token del Anillo, cartas reveladas
    let perdida = '';
    const eligiendo = vertical && (e.fase === 'elegir' || e.fase === 'grupo');
    if (eligiendo) d.perdida = { x: 12, y: alto - 458 };
    const perdidas = e.perdidas.length ? e.perdidas : [];
    if (perdidas.length || e.evento !== 'tumulos') {
      const vacia = !perdidas.length;
      perdida = `<div class="abs perdida ${vacia ? 'tomada' : ''}" style="left:${d.perdida.x}px;top:${d.perdida.y}px" ${e.tarea && e.tarea.destinos && e.tarea.destinos.includes(-1) ? 'data-drop="perdida"' : ''}>
        <div class="pila">${vacia ? carta('dorso', null, 'fantasmal') : perdidas.map((c, i) => carta(c, 'c:' + c, '', `style="left:${i * 40}px"`)).join('')}</div>
        <div class="rotulo">${vacia ? 'Perdida (tomada)' : (perdidas.length > 1 ? 'Cartas perdidas' : 'Carta perdida')}</div></div>`;
    }
    const anillo = eligiendo ? '' : `<div class="abs anillo" style="left:${d.anillo.x}px;top:${d.anillo.y}px">
      <img src="${ARTE.url(e.anillosAbiertos ? 'anillo_si' : 'anillo_no')}" alt="" class="${e.anillosAbiertos ? 'roto' : ''}">
      <div class="rotulo">${e.anillosAbiertos ? 'Anillos abiertos' : 'No iniciar con Anillos'}</div></div>`;
    let revelado = '';
    if (enJuego && (e.revelada || e.balrogs.length)) {
      const cs = e.revelada ? [e.revelada] : e.balrogs;
      revelado = `<div class="abs revelado" style="left:${d.extra.x}px;top:${d.extra.y}px">
        <div class="pila">${cs.map((c, i) => carta(c, 'c:' + c, primeraVez('rev' + e.numBaza + c) ? 'aparece' : '', `style="left:${i * 22}px;animation-delay:${i * 90}ms"`)).join('')}</div>
        <div class="rotulo">${e.revelada ? 'Bosque Viejo' : `Balrog: ${cs.reduce((s, c) => s + valor(c), 0)}`}</div></div>`;
    }

    // Mi mano
    const mano = ordenar(e.manos[YO]);
    // Mano en abanico, separada del borde inferior (en iPhone, deslizar desde el borde minimiza la app).
    const reparto = J.reparto; J.reparto = false;
    const { F, pos: abanicoPos } = abanico(J.repartiendo ? 0 : mano.length);
    const n = J.repartiendo ? 0 : mano.length;
    const manoHtml = mano.slice(0, n).map((c, i) => {
      const { ang, left, top } = abanicoPos[i];
      const ok = validas && validas.includes(c);
      const clases = `${validas && !ok ? 'no' : ''} ${ok ? 'arrastrable' : ''} ${J.nuevas.includes(c) ? 'nueva' : ''} ${J.ocultas.includes(c) ? 'arrastrada' : ''} ${reparto ? 'repartida' : ''}`;
      return carta(c, 'c:' + c, clases, `data-c="${c}" style="left:${left}px;top:${top}px;width:${F.w}px;height:${F.h}px;rotate:${(ang * 180 / Math.PI).toFixed(2)}deg;z-index:${i + 1};animation-delay:${i * 40}ms"`);
    }).join('');

    const miId = e.personajes[YO];
    const miEst = miId ? M.estadoObjetivo(e, YO) : 'abierto';
    const yo = eligiendo ? '' : `<div class="yo ${miTurno ? 'turno' : ''}" data-panel="${YO}">
      ${miId ? carta(imgPersonaje(miId, e.n), `p:${miId}:${e.n}`, `retrato ${miEst}`, '', miEst === 'hecho' ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="">` : '') : carta('dorso', null, 'retrato')}
      <div class="datos"><b class="dorado">Tú${e.portador === YO && e.evento !== 'espejo' ? ' 💍' : ''}</b><br>${miId ? '<span class="pj">' + PERSONAJES[miId].nombre + '</span><br>' + progreso(YO) : 'Sin personaje'}</div>
      <div class="ins">${insignias(YO)}</div>${extras(YO)}</div>`;

    const evCarta = e.evento && EVENTOS[e.evento] ? carta('e_' + e.evento, 'i:e_' + e.evento, 'mini-ev') : '';
    const ronda = (e.progreso.rondas || 0) + 1;
    const fasesJuego = e.fase === 'jugar' || e.fase === 'fin' || e.fase === 'lider';
    vista.innerHTML = `
      <div class="barra">
        <div class="nombre">Cap. ${cap.n}${vertical ? '' : ': ' + cap.titulo}${cap.larga || cap.grupos ? ` · R${ronda}` : ''} · ${fasesJuego ? `Baza ${Math.min(e.totalBazas, e.numBaza + (J.mostrarBaza || e.fase === 'fin' ? 0 : 1))}/${e.totalBazas}` : 'Preparación'}${e.evento === 'bosque' && fasesJuego && e.numBaza - e.bazas.reduce((a, b) => a + b, 0) > 0 ? ` · Sauce ${e.numBaza - e.bazas.reduce((a, b) => a + b, 0)}` : ''}${J.prueba ? ' · Prueba' : ''}</div>
        ${evCarta}
        <button class="sec hamburguesa" data-act="opciones" aria-label="Menú"><span></span><span></span><span></span></button>
      </div>
      ${e.manos.map((_, p) => p === YO ? '' : panel(p, pos[rel(p)])).join('')}
      ${perdida}${anillo}${revelado}${mesa}${eleccion}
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
      opciones: () => opciones()
    };
    if (J.pideAnillo) J.ocultas = ['R1'];
    if (modal.classList.contains('oculto')) manejadores = acciones;
    else manejadoresMesa = acciones;
  }
  let manejadoresMesa = null;

  /* ---------- efectos de victoria y derrota ---------- */
  let efectoActivo = null;
  function limpiarEfectos() {
    if (efectoActivo) { efectoActivo(); efectoActivo = null; }
    efectos.innerHTML = '';
    efectos.className = 'oculto';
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
    const llamas = Array.from({ length: vertical ? 14 : 22 }, (_, i) =>
      `<i style="left:${(i + 0.5) * (100 / (vertical ? 14 : 22))}%;animation-delay:${(i * 137) % 900}ms;animation-duration:${900 + (i * 211) % 700}ms;height:${90 + (i * 53) % 110}px"></i>`).join('');
    if (ARTE.tiene('efecto_ojo') && ARTE.tiene('efecto_fuego')) {
      // GIF propios (paquete): espiral de fuego de fondo y el Ojo sobre la torre
      efectos.innerHTML = `<div class="rojo"></div>
        <img class="fx-fuego" src="${ARTE.url('efecto_fuego')}" alt="">
        <img class="fx-ojo" src="${ARTE.url('efecto_ojo')}" alt="">`;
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
    if (ajustes.musica) { const l = deseada; listaActual = null; poner(l); } else apagarMusica();
  }

  function confirmarSalida() {
    const m = ventana(`<div class="caja"><h2>¿Salir al menú?</h2><div>La ronda en curso se perderá${CAPITULOS[J.e.capitulo - 1].larga ? ' (los personajes ya completados se conservan)' : ''}.</div>
      <div class="fila"><button data-act="salir">Salir</button><button class="sec" data-act="cerrar">Seguir jugando</button></div></div>`);
    m.salir = menu;
  }

  function registro(alCerrar) {
    const filas = J.registro.map(r => `<li>${r.texto}${J.prueba && r.secreto ? `<span class="secreto">${r.secreto}</span>` : ''}</li>`).reverse().join('');
    ventana(`<div class="caja"><h2>Registro</h2><div class="scroll" style="height:${vertical ? alto - 260 : 400}px"><ul>${filas}</ul></div>
      <div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`, alCerrar);
  }

  function reglasCapitulo() {
    const e = J.e, cap = CAPITULOS[e.capitulo - 1];
    const { pool } = M.config(e);
    const evs = [];
    if (e.evento && EVENTOS[e.evento]) evs.push(EVENTOS[e.evento]);
    const pjs = pool.map(id => {
      const P = PERSONAJES[id];
      const extra = [];
      if (cap.jinetes[id]) extra.push(`<i>${JINETES[cap.jinetes[id]].nombre}:</i> ${JINETES[cap.jinetes[id]].regla}`);
      if (cap.regalos[id]) extra.push(`<i>${REGALOS[cap.regalos[id]].nombre}:</i> ${REGALOS[cap.regalos[id]].regla}`);
      return `<li><b>${P.nombre}</b>${M.config(e).oblig.includes(id) ? ' ★' : ''}: ${P.objetivo(e.n)} <span class="tenue">Preparación: ${P.preparacion}</span>${extra.length ? '<br>' + extra.join('<br>') : ''}</li>`;
    }).join('');
    ventana(`<div class="caja"><h2>Capítulo ${cap.n}: ${cap.titulo}</h2><div class="scroll" style="height:${vertical ? alto - 260 : 400}px">
      <p><b>Duración:</b> ${duracion(cap)}. <b>Amenaza:</b> ${textoAmenaza(cap)}.</p>
      ${evs.map(x => `<h3>${x.nombre}</h3><p>${x.regla}</p>`).join('')}
      ${cap.larga ? '<p>Capítulo largo: los personajes que cumplan quedan completados. Se juegan rondas hasta completarlos a todos; si alguien falla, se repite la ronda conservando lo completado.</p>' : ''}
      <h3>Personajes</h3><ul>${pjs}</ul></div>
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
      <button data-act="crear">Crear sala</button>
      <div class="o">o únete con un código</div>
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
      crear: () => { if (nombreOk()) crearSala(); },
      unirse: () => { if (nombreOk()) unirseSala(document.getElementById('codigoSala').value); }
    };
  }

  /* --- anfitrión --- */
  function crearSala() {
    cerrarSala(); RED_J.gen++;
    RED_J.rol = 'anfitrion';
    document.getElementById('estadoSala').textContent = 'Creando sala…';
    RED.crear({
      listo: c => { RED_J.codigo = c; salaAnfitrion(); },
      error: t => { RED_J.rol = null; const el = document.getElementById('estadoSala'); if (el) el.textContent = t; else aviso(t); },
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
      <div class="nota">Comparte este código o el enlace. Hasta 3 invitados.</div>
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
    cerrarModal(); ocultarZoom(); detenerVoz(); limpiarEfectos();
    if (J) J.activa = false;
    YO = m.asiento;
    RED_J.cola = [];
    const previo = J;
    J = {
      e: m.e, activa: true, prueba: false, nombres: m.nombres, humanos: m.humanos || [],
      registro: previo ? previo.registro : [], mensaje: '', botones: [], sel: null, nuevas: [],
      mostrarBaza: null, resolver: null, ocultas: [], reparto: true, mesa: m.e.baza.map(j => ({ ...j })), listo: false
    };
    const cap = CAPITULOS[m.e.capitulo - 1];
    anotar(`— Capítulo ${m.e.capitulo}: ${cap.titulo} —`);
    const P = J;
    const jugar = async () => {
      redibujar = pintar; poner('comunidad');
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
      P.sel = null; P.botones = []; P.mensaje = ''; P.pideAnillo = false;
      const accion = await pedir(P);
      P.sel = null; P.botones = []; P.nuevas = []; P.pideAnillo = false;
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
  window.__red = RED_J;
  ARTE.iniciar().then(() => {
    fondo(); portada();
    if (/^[A-Z0-9]{5}$/i.test(location.hash.slice(1))) sala(); // enlace de invitación
  });
})();
