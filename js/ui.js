/* Interfaz. Las reglas están en motor.js y las decisiones de los bots en bots.js. */
(function () {
  const { PALOS, PERSONAJES, CAPITULOS } = DATOS;
  const M = MOTOR;

  const $ = s => document.querySelector(s);
  const escena = $('#escena'), vista = $('#vista'), modal = $('#modal'), zoom = $('#zoom');
  const YO = 0; // asiento del jugador en este dispositivo

  const VELOCIDADES = { Lenta: 1600, Normal: 950, 'Rápida': 450 };

  const memoria = {
    leer() { try { return JSON.parse(localStorage.getItem('lotr-bazas')) || {}; } catch { return {}; } },
    guardar(d) { try { localStorage.setItem('lotr-bazas', JSON.stringify(d)); } catch { /* sin almacenamiento */ } }
  };
  const guardado = memoria.leer();
  const ajustes = { capitulo: 1, jugadores: 4, finAnticipado: true, velocidad: 'Lenta', voz: true, superados: [], ...guardado };
  const guardarAjustes = () => memoria.guardar(ajustes);

  let J = null;          // partida en curso
  let manejadores = {};  // acciones de los botones y cartas visibles
  let audio = null;

  /* ---------- escala: lienzo horizontal 1280x620 o vertical 620x(según el teléfono) ---------- */
  let escala = 1, vertical = false, ancho = 1280, alto = 620;
  let redibujar = () => {}; // vuelve a dibujar la pantalla actual al girar o cambiar de tamaño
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
  window.addEventListener('resize', () => { ajustarEscala(); ocultarZoom(); redibujar(); });
  ajustarEscala();

  /* ---------- textos ---------- */
  const nombreCarta = c => c === 'R1' ? 'Anillo Único' : `${+c.slice(1)} de ${PALOS[c[0]].nombre}`;
  const nombre = p => p === YO ? 'Tú' : J.nombres[p];
  const personaje = p => J.e.personajes[p] ? PERSONAJES[J.e.personajes[p]].nombre : '—';
  const quien = p => J.e.personajes[p] ? `${nombre(p)} (${personaje(p)})` : nombre(p);
  const imgPersonaje = (id, n) => id === 'frodo' ? `p_frodo${n === 3 ? 3 : 4}` : `p_${id}`;

  /* ---------- cartas y zoom con traducción ---------- */
  const carta = (img, z, extra = '', act = '', contenido = '') =>
    `<div class="carta ${z ? 'zoomable' : ''} ${extra}" ${z ? `data-z="${z}"` : ''} ${act ? `data-act="${act}"` : ''}><img src="${ARTE.url(img)}" alt="">${contenido}</div>`;

  const caja = (l, t, w, h, tam, html) =>
    `<div class="tr" style="left:${l}%;top:${t}%;width:${w}%;height:${h}%;font-size:${tam}px">${html}</div>`;

  /* Carta ampliada. Solo se traduce el texto inferior de los personajes (y el resumen del relato, a pedido). */
  function ampliada(clave, altoCarta) {
    const [tipo, id, n] = clave.split(':');
    const k = altoCarta / 600;
    let img, w = altoCarta * 5 / 7, h = altoCarta, capas = '';
    if (tipo === 'c') {
      img = id;
    } else if (tipo === 'p') {
      const P = PERSONAJES[id], jug = +n || 4;
      img = imgPersonaje(id, jug);
      capas = caja(4, 71, 92, 26.5, 19 * k, `<div>✦ ${P.objetivo(jug)}${id === 'frodo' ? ` <small>(${jug} jugadores)</small>` : ''}</div><div style="margin-top:${7 * k}px">🔨 ${P.preparacion}</div>`);
    } else if (tipo === 't') {
      img = 't' + id;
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
    if (vertical) { // se muestra en la mitad contraria al dedo
      zoom.style.left = (ancho - w) / 2 + 'px';
      zoom.style.right = 'auto';
      zoom.style.top = ((y - r.top) / escala > alto / 2 ? 12 : alto - h - 12) + 'px';
    } else { // se muestra al lado contrario del puntero
      const izquierda = (x - r.left) / escala > 640;
      zoom.style.top = (620 - h) / 2 + 'px';
      zoom.style.left = izquierda ? '14px' : 'auto';
      zoom.style.right = izquierda ? 'auto' : '14px';
    }
    zoom.classList.remove('oculto');
  }
  function ocultarZoom() { zoomClave = null; zoom.classList.add('oculto'); }

  const zoomEn = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest('[data-z]'); };

  // Ratón: pasar por encima. Táctil: deslizar el dedo sobre las cartas.
  let toque = null, ignorarClickHasta = 0;
  escena.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    ignorarClickHasta = 0;
    toque = { x: e.clientX, y: e.clientY, t: Date.now(), movido: false };
    toque.reloj = setTimeout(() => { if (toque) mostrarZoom(zoomEn(toque.cx ?? toque.x, toque.cy ?? toque.y), toque.cx ?? toque.x, toque.cy ?? toque.y); }, 180);
  });
  escena.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { mostrarZoom(e.target.closest('[data-z]'), e.clientX, e.clientY); return; }
    if (!toque) return;
    toque.cx = e.clientX; toque.cy = e.clientY;
    if (Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 12) toque.movido = true;
    if (toque.movido) mostrarZoom(zoomEn(e.clientX, e.clientY), e.clientX, e.clientY);
  });
  function finToque(e) {
    if (e.pointerType === 'mouse' || !toque) return;
    clearTimeout(toque.reloj);
    if (toque.movido || Date.now() - toque.t > 300) ignorarClickHasta = Date.now() + 450;
    toque = null;
    ocultarZoom();
  }
  escena.addEventListener('pointerup', finToque);
  escena.addEventListener('pointercancel', finToque);
  escena.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') ocultarZoom(); });
  document.addEventListener('contextmenu', e => e.preventDefault());

  escena.addEventListener('click', e => {
    if (Date.now() < ignorarClickHasta) return;
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const [accion, ...args] = el.dataset.act.split(':');
    if (manejadores[accion]) manejadores[accion](...args);
  });

  /* ---------- menú ---------- */
  function menu() {
    if (J) J.activa = false;
    J = null;
    detenerVoz(); cerrarModal(); ocultarZoom();
    redibujar = () => { if (modal.classList.contains('oculto')) menu(); };
    manejadores = {
      cap: n => { ajustes.capitulo = +n; guardarAjustes(); menu(); },
      jug: n => { ajustes.jugadores = +n; guardarAjustes(); menu(); },
      vel: v => { ajustes.velocidad = v; guardarAjustes(); menu(); },
      fin: () => { ajustes.finAnticipado = !ajustes.finAnticipado; guardarAjustes(); menu(); },
      comenzar: () => comenzar(),
      reglas: () => reglas(),
      cargar: () => elegirPaquete(),
      quitar: async () => { await ARTE.quitar(); fondo(); menu(); }
    };
    vista.innerHTML = `
      <div class="titulo">La Comunidad del Anillo<small>Juego de bazas cooperativo · Beta</small></div>
      <div class="capitulos">${CAPITULOS.map(c => `
        <div class="cap ${c.n === ajustes.capitulo ? 'sel' : ''}">
          <img class="zoomable" data-z="libro:${c.n}" data-act="cap:${c.n}" src="${ARTE.url('libro' + c.n)}" alt="">
          <p>${c.n}. ${c.titulo}${ajustes.superados.includes(c.n) ? ' ★' : ''}</p>
        </div>`).join('')}
      </div>
      <div class="opciones">
        <div class="fila">Participantes:
          <button class="${ajustes.jugadores === 3 ? 'activo' : 'sec'}" data-act="jug:3">Tú + 2 bots</button>
          <button class="${ajustes.jugadores === 4 ? 'activo' : 'sec'}" data-act="jug:4">Tú + 3 bots</button>
        </div>
        <div class="fila">Ritmo de los bots: ${Object.keys(VELOCIDADES).map(v => `<button class="${ajustes.velocidad === v ? 'activo' : 'sec'}" data-act="vel:${v}">${v}</button>`).join('')}</div>
        <div data-act="fin" style="cursor:pointer"><input type="checkbox" ${ajustes.finAnticipado ? 'checked' : ''} style="pointer-events:none">Terminar la ronda apenas la victoria o la derrota sea segura</div>
        <div class="fila">
          <button data-act="comenzar" class="grande">Comenzar capítulo</button>
          <button class="sec" data-act="reglas">Reglas</button>
          ${ARTE.conPaquete() ? '<button class="sec" data-act="quitar">Quitar mis cartas</button>'
            : (ARTE.enCarpeta() ? '' : '<button class="sec" data-act="cargar">Cargar mis cartas</button>')}
        </div>
      </div>`;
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
      } catch {
        ventana('<div class="caja"><div>No se pudo leer el archivo. Elige <b>mis-cartas.json</b>.</div><div class="fila"><button data-act="cerrar">Cerrar</button></div></div>');
      }
    };
    campo.click();
  }

  /* ---------- partida ---------- */
  function comenzar() {
    cerrarModal(); ocultarZoom(); detenerVoz();
    if (J) J.activa = false;
    const e = M.nuevaRonda({ capitulo: ajustes.capitulo, jugadores: ajustes.jugadores, finAnticipado: ajustes.finAnticipado });
    J = {
      e, activa: true, prueba: J ? J.prueba : false,
      nombres: Array.from({ length: e.n }, (_, i) => i === YO ? 'Tú' : `Bot ${i}`),
      humanos: [YO], registro: [], mensaje: '', botones: [], sel: null, nuevas: [], mostrarBaza: null,
      resolver: null
    };
    anotar(`Capítulo ${e.capitulo}. Carta perdida: ${nombreCarta(e.perdida)}. ${nombre(e.frodo)} ${e.frodo === YO ? 'recibes' : 'recibe'} el Anillo Único.`);
    relato(() => { redibujar = pintar; pintar(); bucle(J); });
  }

  function relato(seguir) {
    const cap = CAPITULOS[J.e.capitulo - 1];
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
          <h2 style="color:#f1d98e">${cap.titulo}</h2>
          ${hayCarta ? '<div>Toca la carta para ver el resumen en español.</div>' : ''}
          <div class="aviso">${avisoVoz(cap)}</div>
          ${ARTE.voz(cap.voz) ? `<div class="fila"><button class="sec" data-act="voz">▶ Escuchar narración</button><button class="sec" data-act="silencio">${ajustes.voz ? '🔇 Silenciar' : '🔊 Activar voz'}</button></div>` : ''}
          <button data-act="seguir" class="grande">Continuar</button>
        </div>
      </div>`);
    };
    manejadores = {
      alternar: () => { traducido = !traducido; dibujar(); },
      voz: () => { ajustes.voz = true; guardarAjustes(); narrar(cap); dibujar(); },
      silencio: () => { ajustes.voz = !ajustes.voz; guardarAjustes(); ajustes.voz ? narrar(cap) : detenerVoz(); dibujar(); },
      seguir: () => { detenerVoz(); P.enRelato = false; cerrarModal(); seguir(); }
    };
    P.enRelato = true;
    redibujar = () => { if (P.enRelato) dibujar(); };
    estadoVoz = '';
    avisar = () => { const el = modal.querySelector('.aviso'); if (el && P.enRelato) el.textContent = avisoVoz(cap); };
    if (ajustes.voz) narrar(cap);
    dibujar();
  }

  /* Narración: un solo elemento de audio y aviso visible si algo falla. */
  let estadoVoz = '', avisar = () => {};
  function avisoVoz(cap) {
    if (!cap.voz) return 'Este capítulo aún no tiene narración.';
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
    a.onended = () => estado('');
    a.onerror = () => estado(`No se pudo abrir el audio (error ${a.error ? a.error.code : '?'}).`);
    a.src = ruta;
    a.play().catch(err => estado(err.name === 'NotAllowedError' ? 'El navegador bloqueó el audio: toca «Escuchar narración».' : `No se pudo reproducir el audio (${err.name}).`));
  }
  function detenerVoz() { if (audio) { audio.pause(); audio = null; } estadoVoz = ''; }

  const espera = ms => new Promise(r => setTimeout(r, ms));

  /* Espera que el jugador pulse algo; devuelve el valor asociado. */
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

  async function bucle(P) {
    while (P.activa && P.e.fase !== 'fin') {
      const e = P.e, p = M.actor(e);
      let accion, prob = null;
      if (P.humanos.includes(p)) {
        P.sel = null; P.botones = []; P.mensaje = '';
        accion = await pedir(P);
        P.sel = null; P.botones = []; P.nuevas = [];
      } else {
        P.mensaje = e.fase === 'elegir' ? `${nombre(p)} está eligiendo personaje…`
          : e.fase === 'jugar' ? `Turno de ${quien(p)}…` : `${quien(p)} está preparando un intercambio…`;
        P.botones = [];
        pintar();
        const inicio = Date.now();
        await espera(60);
        if (!P.activa) return;
        const d = BOTS.decidir(e);
        accion = d.accion; prob = d.prob;
        await espera(Math.max(0, VELOCIDADES[ajustes.velocidad] - (Date.now() - inicio)));
      }
      if (!P.activa) return;
      const eventos = M.aplicar(e, accion);
      await presentar(P, eventos, prob);
    }
    if (P.activa) final(P);
  }

  async function presentar(P, eventos, prob) {
    const pct = prob === null || prob === undefined ? '' : ` [prueba: éxito estimado ${Math.round(prob * 100)}%]`;
    for (const v of eventos) {
      if (!P.activa) return;
      const pausa = () => { pintar(); return espera(VELOCIDADES[ajustes.velocidad]); };
      const mio = P.humanos.includes(v.p ?? v.de);
      switch (v.t) {
        case 'elegir':
          anotar(`${nombre(v.p)}: elige a ${PERSONAJES[v.id].nombre}.`, mio ? '' : pct);
          break;
        case 'tomaPerdida':
          anotar(`${quien(v.p)} agrega la carta perdida (${nombreCarta(v.c)}) a su mano.`);
          if (v.p === YO) P.nuevas = [v.c];
          await continuar(P, `${quien(v.p)} agrega la carta perdida: ${nombreCarta(v.c)}.`);
          break;
        case 'amenazaRepetida':
          anotar(`${quien(v.p)} robó el Jinete ${v.v}, que coincide con la carta perdida: roba otro.`);
          break;
        case 'amenaza':
          anotar(`${quien(v.p)} roba la Amenaza ${v.v}.`);
          P.mensaje = `${quien(v.p)} roba la Amenaza ${v.v}.`;
          await pausa();
          break;
        case 'sinIntercambio':
          anotar(`${quien(v.p)} no tiene con quién intercambiar.`);
          P.mensaje = `${quien(v.p)} no tiene con quién intercambiar.`;
          await pausa();
          break;
        case 'dar':
        case 'devolver': {
          const ve = P.humanos.includes(v.de) || P.humanos.includes(v.a);
          const verbo = v.t === 'dar' ? 'pasa' : 'devuelve';
          const base = `${quien(v.de)} ${verbo} 1 carta a ${quien(v.a)}`;
          anotar(ve ? `${base}: ${nombreCarta(v.c)}.` : `${base}.`, ve ? '' : ` [prueba: ${nombreCarta(v.c)}]${pct}`);
          if (v.a === YO) {
            P.nuevas = [v.c];
            if (v.t === 'devolver') await continuar(P, `${quien(v.de)} te devolvió: ${nombreCarta(v.c)}.`);
          } else if (v.de !== YO) { P.mensaje = base + '.'; await pausa(); }
          break;
        }
        case 'comienzo':
          anotar(`Comienza ${quien(P.e.frodo)}.`);
          break;
        case 'jugar':
          anotar(`${quien(v.p)} juega ${nombreCarta(v.c)}${v.c === 'R1' ? (v.ganar ? ' y GANA la baza' : ' como un 1') : ''}.`, mio ? '' : pct);
          break;
        case 'baza': {
          anotar(`Baza ${v.numero}: gana ${quien(v.p)}.`);
          P.mostrarBaza = P.e.ultima;
          await continuar(P, v.p === YO ? `Ganas la baza ${v.numero}.` : `${quien(v.p)} gana la baza ${v.numero}.`,
            P.e.fase === 'fin' ? 'Ver resultado' : 'Continuar');
          P.mostrarBaza = null;
          break;
        }
      }
    }
  }

  function anotar(texto, secreto = '') { J.registro.push({ texto, secreto }); }

  function final(P) {
    const e = P.e, r = e.resultado, cap = CAPITULOS[e.capitulo - 1];
    if (r.victoria && !ajustes.superados.includes(e.capitulo)) { ajustes.superados.push(e.capitulo); guardarAjustes(); }
    pintar();
    const filas = e.personajes.map((id, p) => {
      const estado = M.estadoObjetivo(e, p);
      const marca = estado === 'hecho' ? '<span class="estado hecho">✔ Cumplido</span>'
        : estado === 'fallo' ? '<span class="estado fallo">✘ No cumplido</span>' : '<span class="estado">… Pendiente</span>';
      return `<tr><td>${nombre(p)}</td><td><b>${PERSONAJES[id].nombre}</b></td><td class="obj">${objetivoTexto(p)}</td><td class="marca">${marca}</td></tr>`;
    }).join('');
    const siguiente = r.victoria && e.capitulo < CAPITULOS.length;
    abrirModal(`<div class="caja">
      <h2>${r.victoria ? 'Victoria' : 'Derrota'} · Capítulo ${cap.n}</h2>
      ${r.anticipado ? '<div style="text-align:center">Ronda terminada anticipadamente: el resultado ya era seguro.</div>' : ''}
      <table class="resultado">${filas}</table>
      <div class="fila">
        ${siguiente ? '<button data-act="siguiente">Siguiente capítulo</button>' : ''}
        <button data-act="repetir">${r.victoria ? 'Repetir capítulo' : 'Reintentar'}</button>
        <button class="sec" data-act="registro">Registro</button>
        <button class="sec" data-act="menu">Menú</button>
      </div></div>`);
    manejadores = {
      siguiente: () => { ajustes.capitulo = e.capitulo + 1; guardarAjustes(); comenzar(); },
      repetir: () => comenzar(),
      registro: () => registro(() => final(P)),
      menu
    };
  }

  /* ---------- mesa ---------- */
  function objetivoTexto(p) {
    const e = J.e, id = e.personajes[p];
    if (id === 'sam' && e.amenaza[p] !== null) return `Gana el ${e.amenaza[p]} de Colinas.`;
    if (id === 'maggot' && e.amenaza[p] !== null) return `Gana 2 o más cartas de valor ${e.amenaza[p]}.`;
    return PERSONAJES[id].objetivo(e.n);
  }

  function progreso(p) {
    const e = J.e, id = e.personajes[p];
    if (!id) return '';
    const g = e.ganadas[p];
    let t = `Bazas: ${e.bazas[p]}`;
    if (id === 'frodo') t += `<br>Anillos: ${g.filter(c => c[0] === 'R').length}/${e.n === 3 ? 4 : 2}`;
    if (id === 'maggot' && e.amenaza[p] !== null) t += `<br>Cartas ${e.amenaza[p]}: ${g.filter(c => M.valor(c) === e.amenaza[p]).length}/2`;
    if (id === 'sam' && e.amenaza[p] !== null) t += `<br>Busca: ${e.amenaza[p]} Colinas`;
    const est = M.estadoObjetivo(e, p, !(p === YO || J.prueba));
    if (est === 'hecho') t += '<br><span class="estado hecho">★ Cumplido</span>';
    if (est === 'fallo') t += '<br><span class="estado fallo">✘ Fallado</span>';
    return t;
  }

  const ordenar = mano => mano.slice().sort((a, b) => 'HMFSR'.indexOf(a[0]) - 'HMFSR'.indexOf(b[0]) || M.valor(a) - M.valor(b));

  /* Posiciones de las bazas jugadas y de los paneles de los otros jugadores. */
  function disposicion(n) {
    if (!vertical) {
      const abajo = { x: 594, y: 290 };
      if (n === 3) return { w: 92, h: 129, pos: [{ jugada: abajo },
        { jugada: { x: 430, y: 200 }, panel: 'left:8px;top:150px;width:200px' },
        { jugada: { x: 758, y: 200 }, panel: 'right:8px;top:150px;width:200px' }],
        perdida: { x: 236, y: 168 }, anillo: { x: 954, y: 180 } };
      return { w: 92, h: 129, pos: [{ jugada: abajo },
        { jugada: { x: 464, y: 224 }, panel: 'left:8px;top:150px;width:200px' },
        { jugada: { x: 594, y: 156 }, panel: 'left:520px;top:64px;width:240px;height:88px', compacto: true },
        { jugada: { x: 724, y: 224 }, panel: 'right:8px;top:150px;width:200px' }],
        perdida: { x: 236, y: 168 }, anillo: { x: 954, y: 180 } };
    }
    const arriba = 356, abajo = alto - 566;          // zona central disponible
    const h = Math.min(160, Math.floor((abajo - arriba) / 2)), w = Math.round(h * 5 / 7);
    const cx = 310 - w / 2, medio = Math.round((arriba + abajo - h) / 2), sep = w + 28;
    const yo = { jugada: { x: cx, y: abajo - h } };
    const pos = n === 3
      ? [yo, { jugada: { x: cx - sep, y: medio - 20 }, panel: 'left:8px;top:90px;width:297px' },
             { jugada: { x: cx + sep, y: medio - 20 }, panel: 'right:8px;top:90px;width:297px' }]
      : [yo, { jugada: { x: cx - sep, y: medio }, panel: 'left:6px;top:90px;width:198px' },
             { jugada: { x: cx, y: arriba }, panel: 'left:211px;top:90px;width:198px' },
             { jugada: { x: cx + sep, y: medio }, panel: 'right:6px;top:90px;width:198px' }];
    return { w, h, pos, perdida: { x: 12, y: medio - 10 }, anillo: { x: 512, y: medio } };
  }

  function panel(p, d) {
    const e = J.e, id = e.personajes[p];
    const turno = e.fase !== 'fin' && M.actor(e) === p && !J.mostrarBaza;
    const cartaP = id ? carta(imgPersonaje(id, e.n), `p:${id}:${e.n}`, 'retrato', '',
      M.estadoObjetivo(e, p, !J.prueba) === 'hecho' ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="">` : '')
      : carta('dorso', null, 'retrato');
    const mano = J.prueba ? `<div class="mini abierta">${ordenar(e.manos[p]).map(c => carta(c, 'c:' + c)).join('')}</div>` : '';
    const am = e.amenaza[p] !== null ? carta('t' + e.amenaza[p], 't:' + e.amenaza[p], 'amenaza') : '';
    const titulo = `<b>${J.nombres[p]}${p === e.frodo ? ' 💍' : ''} · ${e.manos[p].length} 🂠</b>`;
    const detalle = `${personaje(p)}<br>${progreso(p)}`;
    const clase = `panel ${turno ? 'turno' : ''} ${J.prueba ? 'prueba' : ''}`;
    if (vertical) return `<div class="${clase}" style="${d.panel}">
      <div class="info">${titulo}</div><div class="cartas">${cartaP}${am}</div><div class="info">${detalle}</div>${mano}</div>`;
    return `<div class="${clase} ${d.compacto ? 'compacto' : ''}" style="${d.panel}${d.compacto && J.prueba ? ';width:480px;left:400px' : ''}">
      <div style="display:flex;gap:8px">${cartaP}<div class="info">${titulo}${detalle}</div>${am}</div>${mano}</div>`;
  }

  function pintar() {
    if (!J) return;
    const e = J.e, cap = CAPITULOS[e.capitulo - 1], d = disposicion(e.n), pos = d.pos;
    const miTurno = !!J.resolver && J.humanos.includes(M.actor(e)) && !J.botones.some(b => b[1] === 'ok');
    let mensaje = J.mensaje, botones = J.botones.map(([t, v]) => `<button data-act="boton:${v}">${t}</button>`).join('');
    let acciones = {};

    // Cartas de la mano disponibles según la fase
    let validas = null;
    if (miTurno && e.fase === 'jugar') {
      validas = M.cartasJugables(e, YO);
      mensaje = e.baza.length ? `Tu turno: sigue ${PALOS[e.baza[0].c[0]].nombre} si puedes.` : 'Tu turno: inicias la baza.';
      if (J.sel === 'R1') botones = '<button data-act="jugar:1">Jugar y GANAR la baza</button><button class="sec" data-act="jugar:0">Jugar como 1 de Anillos</button>';
      else if (J.sel) botones = `<button data-act="jugar:0">Jugar ${nombreCarta(J.sel)}</button>`;
    } else if (miTurno && e.fase === 'dar') {
      validas = M.cartasPasables(e, YO);
      const destinos = e.intercambio.destinos;
      mensaje = J.sel ? `Pasar ${nombreCarta(J.sel)} a:` : `Intercambio: elige 1 carta para pasar a ${destinos.map(quien).join(' o ')}.`;
      if (J.sel) botones = destinos.map(a => `<button data-act="dar:${a}">${quien(a)}</button>`).join('');
    } else if (miTurno && e.fase === 'devolver') {
      validas = M.cartasPasables(e, YO);
      const de = e.intercambio.de;
      mensaje = `${quien(de)} te pasó ${nombreCarta(e.intercambio.recibida)}. Elige 1 carta para devolver.`;
      if (J.sel) botones = `<button data-act="devolver">Devolver ${nombreCarta(J.sel)}</button>`;
    }

    // Elección de personaje
    let eleccion = '';
    if (e.fase === 'elegir') {
      const elegibles = M.personajesElegibles(e);
      const libres = cap.personajes.filter(id => !e.personajes.includes(id));
      let medida = '';
      if (vertical) {
        const filas = Math.ceil(libres.length / 3);
        const h = Math.min(250, Math.floor((alto - 436 - 358 - 14 * (filas - 1)) / filas));
        medida = `width:${Math.round(h * 5 / 7)}px;height:${h}px`;
      }
      eleccion = '<div class="eleccion">' + libres.map(id => {
        const ok = elegibles.includes(id);
        const estrella = cap.obligatorios.includes(id) ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="">` : '';
        return carta(imgPersonaje(id, e.n), `p:${id}:${e.n}`, `${ok ? '' : 'no'} ${J.sel === id ? 'sel' : ''}`, miTurno && ok ? 'personaje:' + id : '', estrella)
          .replace('class="carta', `style="${medida}" class="carta`);
      }).join('') + '</div>';
      if (miTurno) {
        mensaje = J.sel ? '' : 'Elige tu personaje (★ = alguien debe elegirlo).';
        if (J.sel) botones = `<button data-act="confirmar">Elegir a ${PERSONAJES[J.sel].nombre}</button>`;
      }
    }

    // Mesa
    let mesa = '';
    if (e.fase !== 'elegir') {
      const jugadas = J.mostrarBaza ? J.mostrarBaza.cartas : e.baza;
      for (let p = 0; p < e.n; p++) {
        const { x, y } = pos[p].jugada;
        const j = jugadas.find(k => k.p === p);
        if (!j) { mesa += `<div class="hueco" style="left:${x}px;top:${y}px;width:${d.w}px;height:${d.h}px"></div>`; continue; }
        const gana = J.mostrarBaza && J.mostrarBaza.ganador === p;
        mesa += `<div class="jugada ${gana ? 'gana' : ''}" style="left:${x}px;top:${y}px;width:${d.w}px;height:${d.h}px">${carta(j.c, 'c:' + j.c)}${j.c === 'R1' && j.ganar ? '<div class="etiqueta">GANA</div>' : ''}</div>`;
      }
    }

    const tomada = e.perdidaEn !== null;
    const eligiendo = vertical && e.fase === 'elegir'; // la carta perdida baja para no tapar los personajes
    if (eligiendo) d.perdida = { x: 12, y: alto - 458 };
    const perdida = `<div class="abs perdida" style="left:${d.perdida.x}px;top:${d.perdida.y}px;${tomada ? 'opacity:.45' : ''}">
      ${carta(e.perdida, 'c:' + e.perdida)}<div class="rotulo">${tomada ? 'Perdida (tomada)' : 'Carta perdida'}</div></div>`;
    const anillo = eligiendo ? '' : `<div class="abs anillo" style="left:${d.anillo.x}px;top:${d.anillo.y}px">
      <img src="${ARTE.url(e.anillosAbiertos ? 'anillo_si' : 'anillo_no')}" alt="">
      <div class="rotulo">${e.anillosAbiertos ? 'Se puede iniciar con Anillos' : 'No iniciar con Anillos'}</div></div>`;

    // Mi mano
    const mano = ordenar(e.manos[YO]);
    const filas = vertical && mano.length > 7
      ? [mano.slice(0, Math.ceil(mano.length / 2)), mano.slice(Math.ceil(mano.length / 2))] : [mano];
    const [anchoMano, anchoCarta, pasoMax] = vertical ? [608, 100, 106] : [920, 104, 108];
    const manoHtml = filas.map((fila, f) => {
      const paso = Math.min(pasoMax, (anchoMano - anchoCarta) / Math.max(1, fila.length - 1));
      const inicio = (anchoMano - (anchoCarta + paso * (fila.length - 1))) / 2;
      const arriba = vertical ? (filas.length === 2 ? 12 + 146 * f : 158) : 6;
      return fila.map((c, i) => carta(c, 'c:' + c,
        `${validas && !validas.includes(c) ? 'no' : ''} ${J.sel === c ? 'sel' : ''} ${J.nuevas.includes(c) ? 'nueva' : ''}`,
        validas && validas.includes(c) ? 'carta:' + c : ''
      ).replace('class="carta', `style="left:${inicio + paso * i}px;top:${J.sel === c ? arriba - 14 : arriba}px" class="carta`)).join('');
    }).join('');

    const miId = e.personajes[YO];
    const miTurnoVisible = e.fase !== 'fin' && M.actor(e) === YO && !J.mostrarBaza;
    const yo = eligiendo ? '' : `<div class="yo">
      ${miId ? carta(imgPersonaje(miId, e.n), `p:${miId}:${e.n}`, '', '', M.estadoObjetivo(e, YO) === 'hecho' ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="">` : '') : carta('dorso', null)}
      <div class="datos"><b style="color:#f1d98e">Tú${e.frodo === YO ? ' 💍' : ''}</b><br>${miId ? PERSONAJES[miId].nombre + '<br>' + progreso(YO) : 'Sin personaje'}
      ${e.amenaza[YO] !== null ? carta('t' + e.amenaza[YO], 't:' + e.amenaza[YO], 'amenaza') : ''}</div></div>`;

    vista.innerHTML = `
      <div class="barra">
        <div class="nombre">Cap. ${cap.n}${vertical ? '' : ': ' + cap.titulo} · ${e.fase === 'jugar' || e.fase === 'fin' ? `Baza ${Math.min(e.totalBazas, e.numBaza + (J.mostrarBaza || e.fase === 'fin' ? 0 : 1))}/${e.totalBazas}` : 'Preparación'}${J.prueba ? ' · Prueba' : ''}</div>
        <button class="sec hamburguesa" data-act="opciones" aria-label="Menú">☰</button>
      </div>
      ${e.manos.map((_, p) => p === YO ? '' : panel(p, pos[p])).join('')}
      ${perdida}${anillo}${mesa}${eleccion}
      <div class="mensaje ${e.fase === 'elegir' ? 'eligiendo' : ''}">${mensaje ? `<span${miTurnoVisible ? ' style="border:2px solid #ffd45e"' : ''}>${mensaje}</span>` : ''}${botones}</div>
      ${yo}<div class="mano">${manoHtml}</div>
      <div class="marcador">Bazas jugadas: ${e.numBaza}/${e.totalBazas}<br>Tus bazas: ${e.bazas[YO]}</div>`;

    acciones = {
      carta: c => {
        if (J.sel === c && e.fase === 'jugar' && c !== 'R1') return responder({ t: 'jugar', c, ganar: false });
        J.sel = c; pintar();
      },
      jugar: g => responder({ t: 'jugar', c: J.sel, ganar: g === '1' }),
      dar: a => responder({ t: 'dar', a: +a, c: J.sel }),
      devolver: () => responder({ t: 'devolver', c: J.sel }),
      personaje: id => { if (J.sel === id) return responder({ t: 'elegir', id }); J.sel = id; pintar(); },
      confirmar: () => responder({ t: 'elegir', id: J.sel }),
      boton: v => responder(v),
      opciones: () => opciones()
    };
    if (modal.classList.contains('oculto')) manejadores = acciones;
    else manejadoresMesa = acciones;
  }
  let manejadoresMesa = null;

  /* ---------- ventanas ---------- */
  function abrirModal(html) { ocultarZoom(); modal.innerHTML = html; modal.classList.remove('oculto'); }
  function cerrarModal() { modal.classList.add('oculto'); modal.innerHTML = ''; }

  /* Ventana superpuesta que, al cerrarse, restituye los controles anteriores. */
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
      <button data-act="cerrar">Volver al juego</button>
      <button class="sec" data-act="prueba">Modo prueba: ${J.prueba ? 'sí' : 'no'}</button>
      <button class="sec" data-act="velocidad">Ritmo: ${ajustes.velocidad}</button>
      <button class="sec" data-act="registro">Registro</button>
      <button class="sec" data-act="reglas">Reglas</button>
      ${document.documentElement.requestFullscreen ? '<button class="sec" data-act="pantalla">Pantalla completa</button>' : ''}
      <button class="sec" data-act="menu">Salir al menú</button>
    </div>`);
    const luego = f => () => { m.cerrar(); f(); };
    m.prueba = luego(() => { J.prueba = !J.prueba; pintar(); });
    m.velocidad = luego(() => {
      const v = Object.keys(VELOCIDADES);
      ajustes.velocidad = v[(v.indexOf(ajustes.velocidad) + 1) % v.length]; guardarAjustes(); opciones();
    });
    m.registro = luego(() => registro());
    m.reglas = luego(reglas);
    m.pantalla = luego(() => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    });
    m.menu = luego(confirmarSalida);
  }

  function confirmarSalida() {
    const m = ventana(`<div class="caja"><h2>¿Salir al menú?</h2><div>La ronda en curso se perderá.</div>
      <div class="fila"><button data-act="salir">Salir</button><button class="sec" data-act="cerrar">Seguir jugando</button></div></div>`);
    m.salir = menu;
  }

  function registro(alCerrar) {
    const filas = J.registro.map(r => `<li>${r.texto}${J.prueba && r.secreto ? `<span style="color:#7fe0ff">${r.secreto}</span>` : ''}</li>`).reverse().join('');
    ventana(`<div class="caja"><h2>Registro (lo más reciente arriba)</h2><div class="scroll" style="height:${vertical ? alto - 260 : 400}px"><ul>${filas}</ul></div>
      <div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`, alCerrar);
  }

  function reglas() {
    ventana(`<div class="caja"><h2>Reglas</h2><div class="scroll" style="height:${vertical ? alto - 260 : 400}px">
      <h3>Objetivo</h3><p>Juego cooperativo: ganan si <b>todos</b> cumplen el objetivo de su personaje al terminar la ronda.</p>
      <h3>Cartas</h3><ul><li>Colinas, Montañas, Bosques y Sombras: 1 a 8. Anillos: 1 a 5.</li><li>Una carta queda boca arriba como «carta perdida».</li></ul>
      <h3>Preparación</h3><ul><li>Quien recibe el Anillo Único es Frodo.</li><li>Desde su izquierda, cada jugador elige personaje. Los marcados con ★ deben quedar elegidos.</li><li>Intercambio: pasas 1 carta boca abajo; quien la recibe devuelve 1 (puede ser la misma). El Anillo Único no se intercambia.</li></ul>
      <h3>Bazas</h3><ul><li>Se debe seguir el palo inicial si es posible; si no, se juega cualquier carta.</li><li>Gana la carta más alta del palo inicial.</li><li>No se puede iniciar con Anillos hasta que alguien haya jugado uno (salvo que solo tengas Anillos).</li><li>El Anillo Único (1 de Anillos) puede ganar cualquier baza si quien lo juega lo decide; si no, vale 1. Debe respetar la regla de seguir el palo.</li></ul>
      <h3>Comunicación</h3><p>No se puede hablar de las cartas en la mano.</p>
      <h3>Controles</h3><ul><li>PC: pasa el cursor sobre una carta para ampliarla; un clic la selecciona y otro la juega.</li><li>Celular: desliza el dedo sobre las cartas para ampliarlas; toca para seleccionar y vuelve a tocar para jugar.</li></ul>
    </div><div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`);
  }

  window.__juego = () => J; // para pruebas
  ARTE.iniciar().then(() => { fondo(); menu(); });
})();
