/* Red: sala para jugar en línea (anfitrión + hasta 3 invitados).
   Conexión directa (WebRTC con PeerJS) y, si falla, un servidor público MQTT de respaldo.
   Mismo esquema que Duelo de Espíritus. El anfitrión ejecuta el motor y los bots. */
(function () {
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const ID_PREFIX = 'lotr-bazas-v1-';
  const BASE = 'lotr-bazas-v1/';
  function turnExtra() { try { const a = JSON.parse(localStorage.getItem('lotrTurn') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  const PEER_CFG = { debug: 1, config: { iceCandidatePoolSize: 4, iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
    { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }
  ].concat(turnExtra()) } };

  /* ---------- Transporte de respaldo: MQTT sobre WebSocket (servidores públicos) ----------
     Si la conexión directa (WebRTC) falla, los dos jugadores se comunican a través de un servidor público.
     Sólo viajan jugadas de la partida; el tema de cada sala lleva un código aleatorio. */
  const MQTT_BROKERS = window.__MQTT_BROKERS || ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/'];
  const MQ_ENC = new TextEncoder(), MQ_DEC = new TextDecoder();
  function mqCat(parts) { let n = 0; parts.forEach(q => n += q.length); const o = new Uint8Array(n); let k = 0; parts.forEach(q => { o.set(q, k); k += q.length; }); return o; }
  function mqStr(t) { const b = MQ_ENC.encode(t); return mqCat([Uint8Array.of(b.length >> 8, b.length & 255), b]); }
  function mqPkt(first, parts) {
    const body = mqCat(parts), rl = []; let n = body.length;
    do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; rl.push(d); } while (n > 0);
    return mqCat([Uint8Array.of(first, ...rl), body]);
  }
  function rid8() { return Math.random().toString(36).slice(2, 10); }
  class Mqtt {
    constructor(url, keep) { this.url = url; this.keep = !!keep; this.ws = null; this.buf = new Uint8Array(0); this.ready = false; this.dead = false; this.pid = 1; this.cbs = {}; this.ka = null; this.first = false; this.onMsg = null; this.onUp = null; this.onDown = null; }
    open() {
      let ws; try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return this._down(); }
      this.ws = ws; ws.binaryType = 'arraybuffer';
      ws.onopen = () => { try { ws.send(mqPkt(0x10, [mqStr('MQTT'), Uint8Array.of(4, 2, 0, 30), mqStr('lotr' + rid8() + rid8())])); } catch (e) {} };
      ws.onmessage = ev => this._rx(new Uint8Array(ev.data));
      ws.onclose = ws.onerror = () => { if (this.ws === ws) this._down(); };
    }
    _down() {
      this.ready = false; this.first = true; clearInterval(this.ka); this.ws = null;
      if (this.dead) return;
      if (this.onDown) this.onDown();
      if (this.keep) setTimeout(() => { if (!this.dead) this.open(); }, 3000);
    }
    _rx(chunk) {
      let b = mqCat([this.buf, chunk]);
      while (b.length >= 2) {
        let len = 0, mul = 1, i = 1, ok = false;
        for (; i < 5 && i < b.length; i++) { len += (b[i] & 127) * mul; mul *= 128; if (!(b[i] & 128)) { ok = true; i++; break; } }
        if (!ok || b.length < i + len) break;
        this._pkt(b[0], b.subarray(i, i + len)); b = b.subarray(i + len);
      }
      this.buf = b;
    }
    _pkt(h, q) {
      const type = h >> 4;
      if (type === 2) {
        if (q[1] === 0) {
          this.ready = true; this.first = true;
          this.ka = setInterval(() => { try { this.ws.send(Uint8Array.of(0xC0, 0)); } catch (e) {} }, 20000);
          if (this.onUp) this.onUp();
        } else { try { this.ws.close(); } catch (e) {} }
      } else if (type === 9) {
        const id = (q[0] << 8) | q[1], f = this.cbs[id]; delete this.cbs[id]; if (f) f();
      } else if (type === 3) {
        const tl = (q[0] << 8) | q[1]; let off = 2 + tl;
        const topic = MQ_DEC.decode(q.subarray(2, off));
        if ((h >> 1) & 3) off += 2;
        if (this.onMsg) this.onMsg(topic, MQ_DEC.decode(q.subarray(off)));
      }
    }
    sub(topic, cb) {
      if (!this.ready) return;
      const id = this.pid++ & 0xffff || 1; if (cb) this.cbs[id] = cb;
      try { this.ws.send(mqPkt(0x82, [Uint8Array.of(id >> 8, id & 255), mqStr(topic), Uint8Array.of(0)])); } catch (e) {}
    }
    pub(topic, text) { if (!this.ready) return; try { this.ws.send(mqPkt(0x30, [mqStr(topic), MQ_ENC.encode(text)])); } catch (e) {} }
    close() { this.dead = true; this.ready = false; clearInterval(this.ka); try { if (this.ws) this.ws.close(); } catch (e) {} this.ws = null; }
  }
  /* Enlace con la misma interfaz que una conexión de PeerJS: on('open'|'data'|'close'), send, close, open */
  class MqLink {
    constructor(mq, topic, sid, up) { this.mq = mq; this.topic = topic; this.sid = sid; this.up = up; this.open = false; this.closed = false; this.h = {}; this.lastRx = Date.now(); this.hb = null; this.onGone = null; }
    on(ev, f) { (this.h[ev] = this.h[ev] || []).push(f); return this; }
    emit(ev, a) { (this.h[ev] || []).slice().forEach(f => { try { f(a); } catch (e) {} }); }
    _open() {
      if (this.open || this.closed) return;
      this.open = true; this.lastRx = Date.now(); this._pub('hb');
      this.hb = setInterval(() => { if (this.open) this._pub('hb'); if (Date.now() - this.lastRx > 120000) this.close(true); }, 10000);
      this.emit('open');
    }
    _stale() { return Date.now() - this.lastRx > 25000; }
    send(m) { this._pub('msg', m); }
    _pub(k, m) { this.mq.pub(this.topic, JSON.stringify(this.up ? { s: this.sid, k, m } : { k, m })); }
    _rx(k, m) {
      this.lastRx = Date.now();
      if (k === 'bye') return this.close(true);
      if (!this.open && !this.closed) this._open();
      if (k === 'msg') this.emit('data', m);
    }
    close(remote) {
      if (this.closed) return;
      const was = this.open; this.closed = true; this.open = false; clearInterval(this.hb);
      if (was && !remote) this._pub('bye');
      if (this.up) { const mq = this.mq; setTimeout(() => mq.close(), 150); }
      if (this.onGone) this.onGone();
      this.emit('close');
    }
  }
  /* Anfitrión: escucha en varios servidores a la vez; cada invitado se anuncia con "hello" */
  class MqHub {
    constructor(code, onLink, onState) {
      this.base = BASE + code; this.links = {}; this.onState = onState;
      this.clients = MQTT_BROKERS.map(url => {
        const m = new Mqtt(url, true);
        m.onUp = () => { m.sub(this.base + '/up'); this.onState(); };
        m.onDown = () => this.onState();
        m.onMsg = (t, txt) => {
          let o; try { o = JSON.parse(txt); } catch (e) { return; }
          if (!o || !o.s) return;
          let l = this.links[o.s];
          if (o.k === 'hello') {
            if (!l) { l = new MqLink(m, this.base + '/dn/' + o.s, o.s, false); l.onGone = () => { delete this.links[o.s]; }; this.links[o.s] = l; onLink(l); }
            else l._pub('hb');
          } else if (l) l._rx(o.k, o.m);
        };
        m.open(); return m;
      });
    }
    count() { return this.clients.filter(m => m.ready).length; }
    allFailed() { return this.clients.every(m => m.first && !m.ready); }
    close() { Object.values(this.links).forEach(l => l.close()); this.clients.forEach(m => m.close()); }
  }
  let peer = null, hub = null, conn = null, joinTimer = null;
  const errText = err => {
    switch (err && err.type) {
      case 'network': case 'server-error': case 'socket-error': case 'socket-closed':
        return 'No se pudo contactar el servidor que conecta a los jugadores. Revisa tu internet.';
      case 'peer-unavailable': return 'No existe esa sala. Revisa el código o pide uno nuevo.';
      case 'browser-incompatible': return 'Este navegador no permite conexiones directas.';
      default: return 'Error de conexión' + (err && err.type ? ' (' + err.type + ')' : '') + '.';
    }
  };
  function codigo() { const a = new Uint8Array(5); crypto.getRandomValues(a); let c = ''; for (const x of a) c += ALPHABET[x % ALPHABET.length]; return c; }
  function cerrar() {
    clearTimeout(joinTimer);
    try { if (conn) conn.close(); } catch (e) {}
    try { if (hub) hub.close(); } catch (e) {}
    try { if (peer) peer.destroy(); } catch (e) {}
    peer = null; hub = null; conn = null;
  }

  /* Anfitrión. cb.listo(codigo), cb.enlace(link), cb.error(texto). Cada link: on('open'|'data'|'close'), send, close. */
  function crear(cb, intentos = 0) {
    cerrar();
    const code = codigo();
    const st = { listo: false, caido: typeof Peer === 'undefined', err: null };
    const listo = () => { if (st.listo) return; st.listo = true; cb.listo(code); };
    const revisar = () => {
      if (st.listo) return;
      if (hub && hub.count()) return listo();
      if (st.caido && hub && hub.allFailed()) cb.error(st.err ? errText(st.err) : 'No se pudo contactar los servidores de conexión. Revisa tu internet.');
    };
    hub = new MqHub(code, l => { cb.enlace(l); l._open(); }, revisar);
    setTimeout(revisar, 0);
    if (typeof Peer !== 'undefined') {
      peer = new Peer(ID_PREFIX + code, PEER_CFG);
      peer.on('open', listo);
      peer.on('connection', c => cb.enlace(c));
      peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
      peer.on('error', err => {
        if (err.type === 'unavailable-id' && intentos < 5) return crear(cb, intentos + 1);
        st.err = err; st.caido = true;
        revisar();
      });
    }
  }

  /* Invitado. cb.abierto(link), cb.error(texto), cb.estado(texto). */
  function unirse(raw, cb) {
    const code = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) return cb.error('El código tiene 5 caracteres.');
    cerrar();
    const diag = { rtc: '', err: null, mq: [], mqIniciado: false, listo: false };
    const abierto = l => { if (diag.listo) return; diag.listo = true; clearTimeout(joinTimer); conn = l; cb.abierto(l); };
    if (typeof Peer === 'undefined') return porServidor(0);
    peer = new Peer(PEER_CFG);
    peer.on('open', directa);
    peer.on('error', err => {
      if (diag.listo) return;
      diag.err = err; diag.rtc = err && err.type ? err.type : 'error';
      clearTimeout(joinTimer);
      if (!diag.mqIniciado) porServidor(0);
    });
    function directa() {
      if (diag.listo || diag.mqIniciado) return;
      cb.estado('Conectando con la sala ' + code + '…');
      const c = peer.connect(ID_PREFIX + code, { reliable: true });
      c.on('open', () => abierto(c));
      joinTimer = setTimeout(() => {
        if (diag.listo || diag.mqIniciado) return;
        let s = '?'; try { s = c.peerConnection.iceConnectionState; } catch (e) {}
        diag.rtc = 'estado ' + s;
        try { c.close(); } catch (e) {}
        cb.estado('Probando otra vía de conexión…');
        porServidor(0);
      }, 10000);
    }
    function porServidor(i) {
      if (diag.listo) return;
      diag.mqIniciado = true;
      if (i >= MQTT_BROKERS.length) {
        if (diag.err && diag.err.type === 'peer-unavailable') return cb.error(errText(diag.err));
        return cb.error('No se pudo conectar. Directa: ' + (diag.rtc || 'sin datos') + '. Servidor: ' + (diag.mq.join('; ') || '—') + '. Prueba otra red o sin VPN.');
      }
      const url = MQTT_BROKERS[i], nombre = url.replace(/^wss?:\/\//, '').split(/[:/]/)[0];
      const base = BASE + code, sid = rid8() + rid8();
      const mq = new Mqtt(url, false), l = new MqLink(mq, base + '/up', sid, true);
      let hecho = false, hola = null;
      const falla = why => {
        if (hecho) return; hecho = true; clearInterval(hola); clearTimeout(joinTimer);
        diag.mq.push(nombre + ': ' + why);
        l.close(true); mq.close();
        setTimeout(() => porServidor(i + 1), 300);
      };
      l.on('open', () => { hecho = true; clearInterval(hola); abierto(l); });
      mq.onMsg = (t, txt) => { let o; try { o = JSON.parse(txt); } catch (e) { return; } if (o && o.k) l._rx(o.k, o.m); };
      mq.onDown = () => { if (!hecho) falla('sin conexión'); else l.close(true); };
      mq.onUp = () => mq.sub(base + '/dn/' + sid, () => {
        const hi = () => mq.pub(base + '/up', JSON.stringify({ s: sid, k: 'hello' }));
        hi(); hola = setInterval(() => { if (l.open) clearInterval(hola); else hi(); }, 1500);
      });
      clearTimeout(joinTimer);
      joinTimer = setTimeout(() => falla(mq.ready ? 'la sala no responde' : 'no conectó'), 7000);
      cb.estado('Conectando por servidor (' + (i + 1) + ' de ' + MQTT_BROKERS.length + ')…');
      mq.open();
    }
  }

  window.addEventListener('beforeunload', cerrar);
  window.RED = { crear, unirse, cerrar };
})();
