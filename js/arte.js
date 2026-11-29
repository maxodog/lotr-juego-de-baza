/* Origen de las imágenes y la voz, en este orden:
   1) paquete personal cargado en este dispositivo (queda solo aquí),
   2) carpetas img/ y audio/ junto al juego (copia local),
   3) cartas genéricas dibujadas por código. */
(function () {
  const { PALOS, PERSONAJES, CAPITULOS, JINETES, REGALOS, EVENTOS } = DATOS;
  let carpeta = false, audioServidor = false;
  let paquete = {};           // clave -> URL temporal
  const cache = {};

  const ext = k => k.startsWith('efecto_') ? 'gif' : (k === 'estrella' || k === 'portada' || k.startsWith('anillo')) ? 'png' : 'jpg';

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

  function dibujo(k) {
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
  function usar(blobs) {
    Object.values(paquete).forEach(u => URL.revokeObjectURL(u));
    paquete = {};
    for (const k in blobs) paquete[k] = URL.createObjectURL(blobs[k]);
  }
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
      try {
        const g = await almacen('readonly', s => s.get('paquete'));
        if (g) {
          const copia = {};
          for (const k in g) {
            try { copia[k] = new Blob([await new Response(g[k]).arrayBuffer()], { type: g[k].type }); } catch { copia[k] = g[k]; }
          }
          usar(copia);
        }
      } catch { /* sin almacenamiento */ }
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
      if (!blobs.dorso) throw new Error('No es un paquete de cartas');
      usar(blobs);
      try { await almacen('readwrite', s => s.put(blobs, 'paquete')); return true; } catch { return false; }
    },
    async quitar() {
      usar({});
      try { await almacen('readwrite', s => s.delete('paquete')); } catch { /* sin almacenamiento */ }
    },
    enCarpeta: () => carpeta,
    conPaquete: () => Object.keys(paquete).length > 0,
    cantidad: () => Object.keys(paquete).length,
    incompleto: () => ['p_fatty', 'relato4', 'relato18', 'libro18', 'V8', 'e_ruptura', 'portada', 'efecto_ojo'].some(k => !paquete[k]),
    tiene: k => !!paquete[k] || carpeta,
    url(k) {
      if (paquete[k]) return paquete[k];
      if (carpeta) return `img/${k}.${ext(k)}`;
      return cache[k] || (cache[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(dibujo(k)));
    },
    voz(ruta) {
      if (!ruta) return null;
      const clave = ruta.replace(/^audio\/|\.mp3$/g, '');
      return paquete[clave] || (carpeta || (audioServidor) ? ruta : null);
    }
  };
})();
