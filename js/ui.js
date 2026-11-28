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

  /* ---------- escala ---------- */
  let escala = 1;
  function ajustarEscala() {
    escala = Math.min(window.innerWidth / 1280, window.innerHeight / 620);
    escena.style.transform = `translate(-50%, -50%) scale(${escala})`;
  }
  window.addEventListener('resize', ajustarEscala);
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

  /* Devuelve la carta ampliada, con el cuadro en español sobre el texto en inglés. */
  function ampliada(clave, alto) {
    const [tipo, id, n] = clave.split(':');
    const k = alto / 600;
    let img, ancho = alto * 5 / 7, capas = '';
    if (tipo === 'c') {
      img = id;
      if (id === 'R1') capas = caja(16, 83.5, 68, 12, 18 * k, 'Puedes elegir ganar esta baza.');
      else capas = caja(18, 85.5, 64, 8.5, 26 * k, `<b>${PALOS[id[0]].nombre}</b>`);
    } else if (tipo === 'p') {
      const P = PERSONAJES[id], jug = +n || 4;
      img = imgPersonaje(id, jug);
      const largo = P.nombre.length > 8;
      capas = caja(largo ? 44 : 54, 4.5, largo ? 53 : 43, 10.5, 22 * k, `<b>${P.nombre}</b>`) +
        caja(61, 16, 36, 11, 17 * k, P.titulo) +
        caja(4, 69, 92, 28, 21 * k, `<div>✦ ${P.objetivo(jug)}${id === 'frodo' ? ` <small>(${jug} jugadores)</small>` : ''}</div><div style="margin-top:${8 * k}px">🔨 ${P.preparacion}</div>`);
    } else if (tipo === 't') {
      img = 't' + id;
      capas = caja(3, 85, 60, 9.5, 25 * k, '<b>Jinete Negro</b>');
    } else if (tipo === 'libro') {
      const cap = CAPITULOS[+id - 1];
      img = 'libro' + id;
      ancho = Math.min(860, alto * 7 / 5 * 0.95); alto = ancho * 5 / 7;
      const m = ancho / 860;
      const lista = cap.personajes.map(p => PERSONAJES[p].nombre + (cap.obligatorios.includes(p) ? '*' : '')).join(', ');
      capas = caja(9.5, 10, 39, 73, 22 * m, `<b>Capítulo ${cap.n}:</b><b style="font-size:${26 * m}px">${cap.titulo}</b><div style="margin-top:${12 * m}px"><b>Personajes:</b><br>${lista}</div>${cap.amenaza ? `<div style="margin-top:${10 * m}px"><b>Amenaza:</b><br>Jinetes Negros (1–4)</div>` : ''}`) +
        caja(51.5, 10, 38.5, 73, 22 * m, `<b>Victoria:</b>Corta: cumplir los objetivos de todos los personajes elegidos.<div style="margin-top:${14 * m}px;font-size:${17 * m}px">* Debe ser elegido.</div>`);
    } else if (tipo === 'relato') {
      const cap = CAPITULOS[+id - 1];
      img = 'relato' + id;
      capas = caja(10, 5.5, 80, 13, 30 * k, `<b>Capítulo ${cap.n}</b>`) +
        caja(9, 21, 82, 56, 26 * k, `${cap.resumen}<div style="margin-top:${14 * k}px;font-size:${15 * k}px;opacity:.7">Resumen del relato</div>`);
    }
    return { ancho, alto, html: `<img class="base" src="${ARTE.url(img)}" alt="">${ARTE.tiene(img) ? capas : ''}` };
  }

  let zoomClave = null;
  function mostrarZoom(el, x) {
    const clave = el && el.dataset.z;
    if (!clave) return ocultarZoom();
    const r = escena.getBoundingClientRect();
    const izquierda = (x - r.left) / escala > 640; // se muestra al lado contrario del puntero
    if (clave !== zoomClave) {
      zoomClave = clave;
      const a = ampliada(clave, 600);
      zoom.innerHTML = a.html;
      zoom.style.width = a.ancho + 'px';
      zoom.style.height = a.alto + 'px';
      zoom.style.top = (620 - a.alto) / 2 + 'px';
    }
    zoom.style.left = izquierda ? '14px' : 'auto';
    zoom.style.right = izquierda ? 'auto' : '14px';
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
    toque.reloj = setTimeout(() => { if (toque) mostrarZoom(zoomEn(toque.cx ?? toque.x, toque.cy ?? toque.y), toque.cx ?? toque.x); }, 180);
  });
  escena.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { mostrarZoom(e.target.closest('[data-z]'), e.clientX); return; }
    if (!toque) return;
    toque.cx = e.clientX; toque.cy = e.clientY;
    if (Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 12) toque.movido = true;
    if (toque.movido) mostrarZoom(zoomEn(e.clientX, e.clientY), e.clientX);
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
      <div class="titulo">La Comunidad del Anillo<small>Juego de bazas cooperativo · Beta local</small></div>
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
          <button data-act="comenzar" style="font-size:22px;padding:9px 36px">Comenzar capítulo</button>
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
    relato(() => { pintar(); bucle(J); });
  }

  function relato(seguir) {
    const cap = CAPITULOS[J.e.capitulo - 1];
    vista.innerHTML = '';
    const a = ampliada('relato:' + cap.n, 540);
    const crudo = `<img class="base" src="${ARTE.url('relato' + cap.n)}" alt="" style="width:100%;height:100%">`;
    let traducido = true;
    const dibujar = () => abrirModal(`
      <div class="relato">
        <div class="ampliada" data-act="alternar" style="width:${a.ancho}px;height:${a.alto}px;cursor:pointer">${traducido ? a.html.replace('class="base"', 'class="base" style="width:100%;height:100%"') : crudo}</div>
        <div class="lado">
          <h2 style="color:#f1d98e">${cap.titulo}</h2>
          ${ARTE.tiene('relato' + cap.n) ? '<div>Toca la carta para alternar entre el original y el resumen en español.</div>' : ''}
          ${ARTE.voz(cap.voz) ? `<div class="fila"><button class="sec" data-act="voz">↻ Repetir narración</button><button class="sec" data-act="silencio">${ajustes.voz ? '🔇 Silenciar' : '🔊 Activar voz'}</button></div>` : ''}
          <button data-act="seguir" style="font-size:22px;padding:9px 36px">Continuar</button>
        </div>
      </div>`);
    manejadores = {
      alternar: () => { traducido = !traducido; dibujar(); },
      voz: () => { ajustes.voz = true; guardarAjustes(); narrar(cap); dibujar(); },
      silencio: () => { ajustes.voz = !ajustes.voz; guardarAjustes(); ajustes.voz ? narrar(cap) : detenerVoz(); dibujar(); },
      seguir: () => { detenerVoz(); cerrarModal(); seguir(); }
    };
    dibujar();
    if (ajustes.voz) narrar(cap);
  }

  function narrar(cap) {
    detenerVoz();
    const ruta = ARTE.voz(cap.voz);
    if (!ruta) return;
    audio = new Audio(ruta);
    audio.play().catch(() => { /* el navegador bloqueó la reproducción automática */ });
  }
  function detenerVoz() { if (audio) { audio.pause(); audio = null; } }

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
      return `<tr><td style="padding:3px 12px">${nombre(p)}</td><td style="padding:3px 12px"><b>${PERSONAJES[id].nombre}</b></td><td style="padding:3px 12px;max-width:380px">${objetivoTexto(p)}</td><td style="padding:3px 12px;white-space:nowrap">${marca}</td></tr>`;
    }).join('');
    const siguiente = r.victoria && e.capitulo < CAPITULOS.length;
    abrirModal(`<div class="caja">
      <h2>${r.victoria ? 'Victoria' : 'Derrota'} · Capítulo ${cap.n}</h2>
      ${r.anticipado ? '<div style="text-align:center">Ronda terminada anticipadamente: el resultado ya era seguro.</div>' : ''}
      <table style="font-size:15px">${filas}</table>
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

  function disposicion(n) {
    const abajo = { x: 594, y: 290 };
    if (n === 3) return [{ jugada: abajo },
      { jugada: { x: 430, y: 200 }, panel: 'left:8px;top:150px;width:200px' },
      { jugada: { x: 758, y: 200 }, panel: 'right:8px;top:150px;width:200px' }];
    return [{ jugada: abajo },
      { jugada: { x: 464, y: 224 }, panel: 'left:8px;top:150px;width:200px' },
      { jugada: { x: 594, y: 156 }, panel: 'left:520px;top:44px;width:240px;height:108px', compacto: true },
      { jugada: { x: 724, y: 224 }, panel: 'right:8px;top:150px;width:200px' }];
  }

  function panel(p, d) {
    const e = J.e, id = e.personajes[p];
    const turno = e.fase !== 'fin' && M.actor(e) === p && !J.mostrarBaza;
    const cartaP = id ? carta(imgPersonaje(id, e.n), `p:${id}:${e.n}`, '', '',
      M.estadoObjetivo(e, p, !J.prueba) === 'hecho' ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="" style="width:30px;height:30px">` : '')
      : carta('dorso', null);
    const mano = J.prueba ? ordenar(e.manos[p]).map(c => carta(c, 'c:' + c)).join('') : e.manos[p].map(() => carta('dorso', null)).join('');
    const am = e.amenaza[p] !== null ? `<div class="amenaza">${carta('t' + e.amenaza[p], 't:' + e.amenaza[p]).replace('class="carta', 'style="width:44px;height:62px" class="carta')}</div>` : '';
    const estiloCarta = d.compacto ? 'width:66px;height:92px' : '';
    const info = `<div class="info"><b>${J.nombres[p]}${p === e.frodo ? ' 💍' : ''} · ${e.manos[p].length} 🂠</b>${personaje(p)}<br>${progreso(p)}</div>`;
    if (d.compacto) return `<div class="panel ${turno ? 'turno' : ''}" style="${d.panel}${J.prueba ? ';width:480px;left:400px' : ''}">
      ${cartaP.replace('class="carta', `style="${estiloCarta}" class="carta`)}${info}${am}
      ${J.prueba ? `<div class="mini abierta" style="flex-wrap:nowrap;align-self:center;padding-right:18px">${mano}</div>` : ''}</div>`;
    return `<div class="panel ${turno ? 'turno' : ''}" style="${d.panel};flex-direction:column;gap:4px">
      <div style="display:flex;gap:8px">${cartaP}${info}</div>
      <div style="display:flex;gap:8px;align-items:flex-end">${am}<div class="mini ${J.prueba ? 'abierta' : ''}" style="flex-wrap:wrap;width:${am ? 128 : 180}px;padding-right:16px">${mano}</div></div></div>`;
  }

  function pintar() {
    if (!J) return;
    const e = J.e, cap = CAPITULOS[e.capitulo - 1], pos = disposicion(e.n);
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
      eleccion = '<div class="eleccion">' + cap.personajes.filter(id => !e.personajes.includes(id)).map(id => {
        const ok = elegibles.includes(id);
        const estrella = cap.obligatorios.includes(id) ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="">` : '';
        return carta(imgPersonaje(id, e.n), `p:${id}:${e.n}`, `${ok ? '' : 'no'} ${J.sel === id ? 'sel' : ''}`, miTurno && ok ? 'personaje:' + id : '', estrella);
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
        if (!j) { mesa += `<div class="hueco" style="left:${x}px;top:${y}px"></div>`; continue; }
        const gana = J.mostrarBaza && J.mostrarBaza.ganador === p;
        mesa += `<div class="jugada ${gana ? 'gana' : ''}" style="left:${x}px;top:${y}px">${carta(j.c, 'c:' + j.c)}${j.c === 'R1' && j.ganar ? '<div class="etiqueta">GANA</div>' : ''}</div>`;
      }
    }

    const tomada = e.perdidaEn !== null;
    const perdida = `<div class="abs" style="left:236px;top:168px;width:90px;${tomada ? 'opacity:.45' : ''}">
      ${carta(e.perdida, 'c:' + e.perdida).replace('class="carta', 'style="width:90px;height:126px" class="carta')}
      <div class="rotulo">${tomada ? 'Perdida (tomada)' : 'Carta perdida'}</div></div>`;
    const anillo = `<div class="abs" style="left:954px;top:180px;width:96px;text-align:center">
      <img src="${ARTE.url(e.anillosAbiertos ? 'anillo_si' : 'anillo_no')}" alt="" style="width:72px;height:72px;margin:0 auto">
      <div class="rotulo">${e.anillosAbiertos ? 'Se puede iniciar con Anillos' : 'No iniciar con Anillos'}</div></div>`;

    // Mi mano
    const mano = ordenar(e.manos[YO]);
    const paso = Math.min(108, (920 - 104) / Math.max(1, mano.length - 1));
    const inicio = (920 - (104 + paso * (mano.length - 1))) / 2;
    const manoHtml = mano.map((c, i) => carta(c, 'c:' + c,
      `${validas && !validas.includes(c) ? 'no' : ''} ${J.sel === c ? 'sel' : ''} ${J.nuevas.includes(c) ? 'nueva' : ''}`,
      validas && validas.includes(c) ? 'carta:' + c : ''
    ).replace('class="carta', `style="left:${inicio + paso * i}px" class="carta`)).join('');

    const miId = e.personajes[YO];
    const miTurnoVisible = e.fase !== 'fin' && M.actor(e) === YO && !J.mostrarBaza;
    const yo = `<div class="yo">
      ${miId ? carta(imgPersonaje(miId, e.n), `p:${miId}:${e.n}`, '', '', M.estadoObjetivo(e, YO) === 'hecho' ? `<img class="estrella" src="${ARTE.url('estrella')}" alt="">` : '') : carta('dorso', null)}
      <div class="datos"><b style="color:#f1d98e">Tú${e.frodo === YO ? ' 💍' : ''}</b><br>${miId ? PERSONAJES[miId].nombre + '<br>' + progreso(YO) : 'Sin personaje'}
      ${e.amenaza[YO] !== null ? carta('t' + e.amenaza[YO], 't:' + e.amenaza[YO]).replace('class="carta', 'style="width:36px;height:50px;margin-top:3px" class="carta') : ''}</div></div>`;

    vista.innerHTML = `
      <div class="barra">
        <div class="nombre">Cap. ${cap.n}: ${cap.titulo} · ${e.fase === 'jugar' || e.fase === 'fin' ? `Baza ${Math.min(e.totalBazas, e.numBaza + (J.mostrarBaza || e.fase === 'fin' ? 0 : 1))}/${e.totalBazas}` : 'Preparación'}</div>
        <button class="sec ${J.prueba ? 'activo' : ''}" data-act="prueba">Modo prueba</button>
        <button class="sec" data-act="velocidad">Ritmo: ${ajustes.velocidad}</button>
        <button class="sec" data-act="registro">Registro</button>
        <button class="sec" data-act="reglas">Reglas</button>
        <button class="sec" data-act="pantalla">⛶</button>
        <button class="sec" data-act="menu">Menú</button>
      </div>
      ${e.manos.map((_, p) => p === YO ? '' : panel(p, pos[p])).join('')}
      ${perdida}${anillo}${mesa}${eleccion}
      <div class="mensaje">${mensaje ? `<span${miTurnoVisible ? ' style="border:2px solid #ffd45e"' : ''}>${mensaje}</span>` : ''}${botones}</div>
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
      prueba: () => { J.prueba = !J.prueba; ocultarZoom(); pintar(); },
      velocidad: () => {
        const v = Object.keys(VELOCIDADES);
        ajustes.velocidad = v[(v.indexOf(ajustes.velocidad) + 1) % v.length]; guardarAjustes(); pintar();
      },
      registro: () => registro(),
      reglas: () => reglas(),
      pantalla: () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      },
      menu: () => confirmarSalida()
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

  function confirmarSalida() {
    const m = ventana(`<div class="caja"><h2>¿Salir al menú?</h2><div>La ronda en curso se perderá.</div>
      <div class="fila"><button data-act="salir">Salir</button><button class="sec" data-act="cerrar">Seguir jugando</button></div></div>`);
    m.salir = menu;
  }

  function registro(alCerrar) {
    const filas = J.registro.map(r => `<li>${r.texto}${J.prueba && r.secreto ? `<span style="color:#7fe0ff">${r.secreto}</span>` : ''}</li>`).reverse().join('');
    ventana(`<div class="caja"><h2>Registro (lo más reciente arriba)</h2><div class="scroll" style="height:430px"><ul>${filas}</ul></div>
      <div class="fila"><button data-act="cerrar">Cerrar</button></div></div>`, alCerrar);
  }

  function reglas() {
    ventana(`<div class="caja"><h2>Reglas</h2><div class="scroll" style="height:440px">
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
