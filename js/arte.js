/* Origen de las imágenes y la voz, en este orden:
   1) paquete personal cargado en este dispositivo (queda solo aquí),
   2) carpetas img/ y audio/ junto al juego (copia local),
   3) cartas genéricas dibujadas por código. */
(function () {
  const { PALOS, PERSONAJES, CAPITULOS, JINETES, REGALOS, EVENTOS } = DATOS;
  let carpeta = false, audioServidor = false;
  let paquete = {};           // clave -> URL temporal (de los dos paquetes juntos)
  const porJuego = { comunidad: {}, torres: {} }; // blobs de cada paquete
  const cache = {};

  const ext = k => { k = k.replace(/^tt_/, ''); return k.startsWith('efecto_') ? 'gif' : (k === 'estrella' || k === 'portada' || k === 'logo' || k.startsWith('anillo')) ? 'png' : 'jpg'; };

  /* ---------- cartas genéricas ---------- */
  const COLOR = { H: '#b8892b', M: '#5f7fa8', F: '#3f7d3a', S: '#8e2f2a', R: '#c9a21e', V: '#2f7f8f', B: '#a3321c' };
  const SIMBOLO = { H: '◠', M: '▲', F: '♣', S: '◉', R: '◯', V: '≈', B: '✹' };
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  function lineas(texto, largo) {
    const out = [''];
    for (const p of texto.split(' ')) {
      const i = out.length - 1;
      if ((out[i] + ' ' + p).trim().length > largo && out[i]) out.push(p);
      else out[i] = (out[i] + ' ' + p).trim();
    }
    return out;
  }
  const texto = (x, y, tam, t, extra = '') =>
    `<text x="${x}" y="${y}" font-size="${tam}" text-anchor="middle" font-family="Georgia,serif" ${extra}>${esc(t)}</text>`;
  const parrafo = (x, y, tam, t, largo, color = '#1d140a') =>
    lineas(t, largo).map((l, i) => texto(x, y + i * tam * 1.25, tam, l, `fill="${color}"`)).join('');
  const marco = (w, h, fondo, cuerpo) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="28" fill="${fondo}"/><rect x="16" y="16" width="${w - 32}" height="${h - 32}" rx="18" fill="none" stroke="#f3e9d2" stroke-width="5"/>${cuerpo}</svg>`;
  const blanco = 'fill="#fff" font-weight="bold"';

  /* Cartas genéricas de Las Dos Torres (cuando no hay paquete propio). */
  function dibujoTT(k) {
    const D2 = window.DATOS2;
    if (!D2) return `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>`;
    const color = { H: '#b8892b', M: '#5f7fa8', F: '#3f7d3a', S: '#8e2f2a', R: '#c9a21e', A: '#7a3a2a', O: '#4a3a3a', X: '#5a5a66', T: '#4a4a66' };
    let m;
    if ((m = /^([HMFSR])(\d+)$/.exec(k))) {
      const s = m[1], v = m[2], nom = k === 'R1' ? 'Anillo Único' : (s === 'F' && +v > 8 ? 'Bosque de Fangorn' : D2.PALOS[s].nombre);
      return marco(500, 700, color[s],
        texto(100, 170, 150, v, blanco) + texto(400, 170, 150, v, blanco) +
        texto(250, 460, 220, SIMBOLO[s] || '◉', 'fill="#fff" opacity=".85"') +
        texto(250, 610, nom.length > 12 ? 44 : 62, nom, blanco) +
        (k === 'R1' ? texto(250, 660, 30, 'Puedes elegir ganar la baza', 'fill="#fff"') : ''));
    }
    if (k === 'T1' || k === 'T2') return marco(500, 700, k === 'T1' ? '#d8d8e4' : '#2a1d26',
      texto(250, 330, 250, k === 'T1' ? '♖' : '♜', `fill="${k === 'T1' ? '#333' : '#e8d8c0'}"`) +
      texto(250, 520, 60, k === 'T1' ? 'Torre Blanca' : 'Torre Negra', `fill="${k === 'T1' ? '#222' : '#f3e9d2'}" font-weight="bold"`) +
      parrafo(250, 580, 28, 'Gana cualquier baza, salvo que se juegue la otra Torre.', 30, k === 'T1' ? '#222' : '#f3e9d2'));
    if (k === 'A8') return marco(500, 700, '#7a5a8a', texto(100, 170, 150, '8', blanco) + texto(400, 170, 150, '8', blanco) + texto(250, 440, 90, 'Mûmakil', blanco) + parrafo(250, 540, 26, 'Al jugar la última carta, todos juegan otra en la misma baza.', 30, '#fff'));
    if (/^[OAX]\d$/.test(k)) {
      const t = k[0];
      return marco(500, 700, color[t], texto(250, 330, 200, t === 'O' ? '☠' : (t === 'A' ? '⚔' : '☾'), 'fill="#fff" opacity=".9"') +
        texto(250, 500, 70, t === 'O' ? 'Orcos' : (t === 'A' ? 'Haradrim' : 'Cansancio'), blanco) +
        parrafo(250, 560, 26, t === 'O' ? 'No gana baza. No puede iniciar. Solo si no puedes seguir el palo.' : (t === 'A' ? 'No gana baza ni inicia. Con una Sombra en la misma baza, pierden.' : 'Solo se juega al iniciar. La siguiente carta fija el palo.'), 32, '#fff'));
    }
    if (k.startsWith('p_')) {
      let id = k.slice(2).replace(/_[34b]$/, '');
      const P = D2.PERSONAJES[id] || D2.PERSONAJES.viejo;
      const lado = /_b$/.test(k) ? 1 : 0, n = /_3$/.test(k) ? 3 : 4;
      const falso = { n, lado: [lado], personajes: [id], viejos: null, volteados: false, carga: null };
      return marco(500, 700, '#4a3a22',
        texto(250, 100, P.nombre.length > 10 ? 48 : 64, P.nombre, 'fill="#f1d98e" font-weight="bold"') +
        texto(250, 150, 34, P.titulo, 'fill="#f3e9d2"') +
        `<rect x="35" y="200" width="430" height="465" rx="20" fill="#fbf7ec"/>` +
        texto(250, 255, 34, 'Objetivo', 'font-weight="bold"') + parrafo(250, 300, 29, P.objetivo(n, null, null, falso), 26) +
        texto(250, 485, 34, 'Preparación', 'font-weight="bold"') + parrafo(250, 528, 27, P.preparacion, 30));
    }
    if (k.startsWith('e_') || k.startsWith('h_')) {
      const id = k.slice(2), d = k[0] === 'e' ? D2.EVENTOS[id] : D2.CABALLOS[id];
      if (d) return marco(500, 700, k[0] === 'e' ? '#3f3524' : '#4a3020',
        texto(250, 110, d.nombre.length > 16 ? 36 : 48, d.nombre, 'fill="#f1d98e" font-weight="bold"') +
        `<rect x="35" y="170" width="430" height="490" rx="20" fill="#fbf7ec"/>` + parrafo(250, 230, 26, d.regla, 30));
    }
    if (k.startsWith('paso_')) return marco(500, 700, '#3a3a52', texto(250, 330, 90, k === 'paso_primero' ? 'Primer' : 'Último', blanco) + texto(250, 440, 90, 'Paso', blanco));
    if (k.startsWith('libro') || k.startsWith('relato')) {
      const clave = k.replace(/^(libro|relato)/, '');
      const c = D2.CAPITULOS.find(x => String(x.img) === clave);
      if (c && k.startsWith('libro')) {
        const lista = c.personajes.map(p => D2.PERSONAJES[p].nombre + (c.obligatorios.includes(p) ? '*' : '')).join(', ');
        return marco(700, 500, '#5b2520',
          `<rect x="40" y="40" width="305" height="420" rx="10" fill="#f6efd9"/><rect x="355" y="40" width="305" height="420" rx="10" fill="#f6efd9"/>` +
          texto(192, 90, 30, `Capítulo ${c.n}`, 'font-weight="bold"') + parrafo(192, 135, 28, c.titulo, 19) +
          texto(192, 250, 26, 'Personajes', 'font-weight="bold"') + parrafo(192, 285, 23, lista, 24) +
          texto(507, 90, 30, 'Victoria', 'font-weight="bold"') + parrafo(507, 140, 25, c.grupos ? 'Completar todos los grupos.' : (c.larga ? 'Larga: completar a todos los personajes.' : 'Cumplir los objetivos de todos los personajes elegidos.'), 22) +
          texto(507, 430, 20, '* Debe ser elegido'));
      }
      if (c) return marco(500, 700, '#7a2a35', `<rect x="40" y="40" width="420" height="620" rx="20" fill="#fbf7ec"/>` + texto(250, 115, 48, `Capítulo ${c.n}`, 'font-weight="bold"') + parrafo(250, 210, 33, c.resumen, 24));
    }
    if (k === 'portada') return marco(330, 720, '#1f4a3a',
      texto(165, 280, 46, 'Las Dos Torres', 'fill="#f1d98e" font-weight="bold"') + texto(165, 350, 28, 'El Señor de los Anillos', 'fill="#fff"') +
      texto(165, 430, 28, 'Juego de bazas', 'fill="#fff"'));
    if (k === 'dorso') return marco(500, 700, '#1f4a3a', `<circle cx="250" cy="350" r="120" fill="none" stroke="#e0b93a" stroke-width="38"/>`);
    if (k.startsWith('anillo')) return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="78" fill="#2a2018"/><circle cx="80" cy="80" r="45" fill="none" stroke="${k === 'anillo_color' ? '#e8c33b' : '#9a9a9a'}" stroke-width="16"/></svg>`;
    if (k === 'estrella') return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="78" fill="#5b3f9a"/>${texto(80, 118, 110, '★', 'fill="#ffd45e"')}</svg>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>`;
  }

  function dibujo(k) {
    if (k.startsWith('tt_')) return dibujoTT(k.slice(3));
    if (/^[HMFSRVB]\d$/.test(k)) {
      const s = k[0], v = k.slice(1);
      const rot = k === 'F9' ? 'Viejo Hombre Sauce' : (k === 'B5' ? 'Balrog' : (k === 'R1' ? 'Anillo Único' : PALOS[s].nombre));
      return marco(500, 700, COLOR[s],
        texto(100, 170, 150, v, blanco) + texto(400, 170, 150, v, blanco) +
        texto(250, 460, 220, SIMBOLO[s], 'fill="#fff" opacity=".85"') +
        texto(250, 610, rot.length > 12 ? 44 : 62, rot, blanco) +
        (k === 'R1' ? texto(250, 660, 30, 'Puedes elegir ganar la baza', 'fill="#fff"') : ''));
    }
    if (k.startsWith('p_')) {
      let id = k.slice(2), n = 4;
      if (/^frodo\d$/.test(id)) { n = +id.slice(5); id = 'frodo'; }
      const P = PERSONAJES[id];
      return marco(500, 700, '#4a3a22',
        texto(250, 100, P.nombre.length > 10 ? 48 : 64, P.nombre, 'fill="#f1d98e" font-weight="bold"') +
        texto(250, 150, 34, P.titulo, 'fill="#f3e9d2"') +
        `<rect x="35" y="200" width="430" height="465" rx="20" fill="#fbf7ec"/>` +
        texto(250, 255, 34, 'Objetivo', 'font-weight="bold"') + parrafo(250, 300, 31, P.objetivo(n), 25) +
        texto(250, 465, 34, 'Preparación', 'font-weight="bold"') + parrafo(250, 508, 28, P.preparacion, 29));
    }
    if (/^[ta]\d$/.test(k)) return marco(500, 700, k[0] === 't' ? '#5a1815' : '#3b1d2c',
      texto(250, 420, 280, k.slice(1), blanco) + texto(250, 600, 62, k[0] === 't' ? 'Jinete Negro' : 'Amenaza', blanco));
    if (/^[jge]_/.test(k)) {
      const id = k.slice(2), t = k[0];
      const d = t === 'j' ? JINETES[id] : (t === 'g' ? REGALOS[id] : EVENTOS[id]);
      if (d) return marco(500, 700, t === 'j' ? '#2a1d26' : (t === 'g' ? '#5b4a1e' : '#3f3524'),
        texto(250, 110, d.nombre.length > 16 ? 36 : 48, d.nombre, 'fill="#f1d98e" font-weight="bold"') +
        `<rect x="35" y="170" width="430" height="490" rx="20" fill="#fbf7ec"/>` + parrafo(250, 230, 28, d.regla, 28));
    }
    if (k === 'portada') return marco(330, 720, '#3a2358',
      texto(165, 300, 46, 'La Comunidad', 'fill="#f1d98e" font-weight="bold"') + texto(165, 360, 46, 'del Anillo', 'fill="#f1d98e" font-weight="bold"') +
      texto(165, 430, 28, 'Juego de bazas', 'fill="#fff"'));
    if (k === 'f_mas' || k === 'f_menos') return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="78" fill="#3a2a18"/>${texto(80, 100, 40, k === 'f_mas' ? 'MÁS' : 'MENOS', 'fill="#ffd45e"')}</svg>`;
    if (k === 'dorso' || k === 't_dorso' || k === 'a_dorso') return marco(500, 700, k === 'dorso' ? '#3a2358' : '#5a1815',
      `<circle cx="250" cy="350" r="120" fill="none" stroke="#e0b93a" stroke-width="38"/>`);
    if (k.startsWith('libro')) {
      const c = CAPITULOS[+k.slice(5) - 1];
      const ps = c.grupos ? c.grupos.flatMap(g => g.personajes) : c.personajes;
      const ob = c.grupos ? c.grupos.flatMap(g => g.obligatorios) : c.obligatorios;
      const lista = ps.map(p => PERSONAJES[p].nombre + (ob.includes(p) ? '*' : '')).join(', ');
      return marco(700, 500, '#5b2520',
        `<rect x="40" y="40" width="305" height="420" rx="10" fill="#f6efd9"/><rect x="355" y="40" width="305" height="420" rx="10" fill="#f6efd9"/>` +
        texto(192, 90, 30, `Capítulo ${c.n}`, 'font-weight="bold"') + parrafo(192, 135, 28, c.titulo, 19) +
        texto(192, 250, 26, 'Personajes', 'font-weight="bold"') + parrafo(192, 285, lista.length > 120 ? 18 : 23, lista, lista.length > 120 ? 32 : 24) +
        texto(507, 90, 30, 'Victoria', 'font-weight="bold"') + parrafo(507, 140, 25, c.grupos ? 'Completar los dos grupos.' : (c.larga ? 'Larga: completar a todos los personajes.' : 'Cumplir los objetivos de todos los personajes elegidos.'), 22) +
        (c.amenaza ? parrafo(507, 300, 25, c.amenaza === 4 ? 'Amenaza: Jinetes Negros (1–4)' : 'Amenaza: 1–7', 22) : '') +
        texto(507, 430, 20, '* Debe ser elegido'));
    }
    if (k.startsWith('relato')) {
      const c = CAPITULOS[+k.slice(6) - 1];
      return marco(500, 700, '#7a2a35',
        `<rect x="40" y="40" width="420" height="620" rx="20" fill="#fbf7ec"/>` +
        texto(250, 115, 48, `Capítulo ${c.n}`, 'font-weight="bold"') + parrafo(250, 210, 33, c.resumen, 24));
    }
    if (k.startsWith('anillo')) return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="78" fill="#2a2018"/><circle cx="80" cy="80" r="45" fill="none" stroke="${k === 'anillo_si' ? '#e8c33b' : '#9a9a9a'}" stroke-width="16"/></svg>`;
    if (k === 'estrella') return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="78" fill="#5b3f9a"/>${texto(80, 118, 110, '★', 'fill="#ffd45e"')}</svg>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>`;
  }

  /* ---------- paquete personal (IndexedDB) ---------- */
  function base() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('lotr-bazas', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('arte');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  }
  async function almacen(modo, accion) {
    const db = await base();
    return new Promise((ok, no) => {
      const t = db.transaction('arte', modo);
      const r = accion(t.objectStore('arte'));
      t.oncomplete = () => ok(r.result);
      t.onerror = () => no(t.error);
    });
  }
  function usar(blobs, juego = 'comunidad') {
    porJuego[juego] = blobs;
    Object.values(paquete).forEach(u => URL.revokeObjectURL(u));
    paquete = {};
    for (const j in porJuego) for (const k in porJuego[j]) paquete[k] = URL.createObjectURL(porJuego[j][k]);
  }
  const clave = j => (j === 'torres' ? 'paquete_torres' : 'paquete');
  const TIPOS = ['image/jpeg', 'image/png', 'image/gif', 'audio/mpeg'];
  // Decodifica un archivo del paquete sin expresiones regulares sobre los datos y por trozos (menos memoria en iPhone).
  function aBlob(dato) {
    const i = dato.indexOf(',');
    const cab = dato.slice(0, i);
    const tipo = TIPOS.find(t => cab === `data:${t};base64`);
    if (i < 0 || !tipo) throw new Error('Contenido no válido');
    const partes = [], TROZO = 3 * 65536; // múltiplo de 4 caracteres base64
    for (let k = i + 1; k < dato.length; k += TROZO * 4 / 3) {
      const bin = atob(dato.slice(k, k + TROZO * 4 / 3));
      const bytes = new Uint8Array(bin.length);
      for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
      partes.push(bytes);
    }
    return new Blob(partes, { type: tipo });
  }

  window.ARTE = {
    async iniciar() {
      carpeta = await new Promise(ok => {
        const i = new Image();
        i.onload = () => ok(true);
        i.onerror = () => ok(false);
        i.src = 'img/dorso.jpg';
      });
      try { audioServidor = (await fetch('audio/m_menu.mp3', { method: 'HEAD' })).ok; } catch { audioServidor = false; } // voces y música publicadas junto a la web
      for (const j of ['comunidad', 'torres']) {
        try {
          const g = await almacen('readonly', s => s.get(clave(j)));
          if (g) {
            const copia = {};
            for (const k in g) {
              try { copia[k] = new Blob([await new Response(g[k]).arrayBuffer()], { type: g[k].type }); } catch { copia[k] = g[k]; }
            }
            usar(copia, j);
          }
        } catch { /* sin almacenamiento */ }
      }
    },
    async cargar(archivo) {
      const datos = JSON.parse(await archivo.text());
      const lista = datos.archivos || {};
      const blobs = {};
      for (const k of Object.keys(lista)) {
        blobs[k] = aBlob(lista[k]);
        delete lista[k]; // libera memoria a medida que se decodifica
        if (Object.keys(blobs).length % 20 === 0) await new Promise(r => setTimeout(r, 0));
      }
      const juego = datos.juego === 'torres' ? 'torres' : 'comunidad';
      if (!blobs[juego === 'torres' ? 'tt_dorso' : 'dorso']) throw new Error('No es un paquete de cartas');
      usar(blobs, juego);
      try { await almacen('readwrite', s => s.put(blobs, clave(juego))); return true; } catch { return false; }
    },
    async quitar(juego = 'comunidad') {
      usar({}, juego);
      try { await almacen('readwrite', s => s.delete(clave(juego))); } catch { /* sin almacenamiento */ }
    },
    enCarpeta: () => carpeta,
    conPaquete: juego => (juego ? Object.keys(porJuego[juego]).length > 0 : Object.keys(paquete).length > 0),
    cantidad: juego => (juego ? Object.keys(porJuego[juego]).length : Object.keys(paquete).length),
    incompleto: juego => (juego === 'torres'
      ? ['tt_portada', 'tt_libro36', 'tt_relato36', 'tt_p_shagrat', 'tt_efecto_ojo', 'tt_efecto_fuego'].some(k => !porJuego.torres[k])
      : ['p_fatty', 'relato4', 'relato18', 'libro18', 'V8', 'e_ruptura', 'portada', 'efecto_ojo', 'inicio_h', 'logo'].some(k => !porJuego.comunidad[k])),
    tiene: k => !!paquete[k] || (carpeta && !k.startsWith('tt_')),
    url(k) {
      if (paquete[k]) return paquete[k];
      if (carpeta && !k.startsWith('tt_')) return `img/${k}.${ext(k)}`;
      return cache[k] || (cache[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(dibujo(k)));
    },
    voz(ruta) {
      if (!ruta) return null;
      const clave = ruta.replace(/^audio\/|\.mp3$/g, '');
      return paquete[clave] || (carpeta || (audioServidor) ? ruta : null);
    }
  };
})();
