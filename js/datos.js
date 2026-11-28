/* Datos del juego: palos, personajes y capítulos.
   "pasos" son las acciones de preparación de cada personaje, en orden. */
(function (g) {
  const PALOS = {
    H: { nombre: 'Colinas', singular: 'Colina', max: 8 },
    M: { nombre: 'Montañas', singular: 'Montaña', max: 8 },
    F: { nombre: 'Bosques', singular: 'Bosque', max: 8 },
    S: { nombre: 'Sombras', singular: 'Sombra', max: 8 },
    R: { nombre: 'Anillos', singular: 'Anillo', max: 5 },
    V: { nombre: 'Ríos', singular: 'Río', max: 8 }
  };

  const canje = (destinos, extra = {}) => ['canje', { destinos, ...extra }];
  const txt = t => () => t;
  const especifica = palos => v => v ? `Gana ${palos.map(s => `el ${v} de ${PALOS[s].nombre}`).join(' y ')}.`
    : `Gana la carta de ${palos.map(s => PALOS[s].nombre).join(' y de ')} del valor de tu Amenaza.`;
  const exactas = v => v ? `Gana exactamente ${v} bazas.` : 'Gana exactamente tantas bazas como tu carta de Amenaza.';

  /* objetivo(n, amenaza) → texto; n = número de participantes */
  const PERSONAJES = {
    frodo: { nombre: 'Frodo', titulo: 'Portador del Anillo', pasos: [],
      objetivo: n => `Gana ${n === 3 ? 4 : 2} o más cartas de Anillos.`,
      preparacion: 'Frodo es quien recibe el Anillo Único. No puede intercambiar esa carta. Inicia la primera baza.' },
    bilbo: { nombre: 'Bilbo', titulo: 'Peculiar', pasos: [], objetivo: txt('Gana 3 o más bazas.'), preparacion: 'Sin acción de preparación.' },
    gandalf: { nombre: 'Gandalf', titulo: 'Mago Gris', pasos: [['perdida'], canje(['frodo'])],
      objetivo: txt('Gana 1 o más bazas.'), preparacion: 'Agrega la carta perdida a tu mano. Intercambia con Frodo.' },
    pippin: { nombre: 'Pippin', titulo: 'Insensato', pasos: [canje(['frodo', 'sam', 'merry'])],
      objetivo: txt('Gana la menor cantidad de bazas (o empata como el que menos).'), preparacion: 'Intercambia con Frodo, Sam o Merry.' },
    merry: { nombre: 'Merry', titulo: 'Corazón firme', pasos: [canje(['frodo', 'sam', 'pippin'])],
      objetivo: txt('Gana 1 o 2 bazas.'), preparacion: 'Intercambia con Frodo, Sam o Pippin.' },
    sam: { nombre: 'Sam', titulo: 'Jardinero', amenaza: ['H'], pasos: [['amenaza'], canje(['frodo', 'merry', 'pippin'])],
      objetivo: (n, v) => especifica(['H'])(v), preparacion: 'Roba una carta de Amenaza. Intercambia con Frodo, Merry o Pippin.' },
    maggot: { nombre: 'Farmer Maggot', titulo: 'Valiente', amenaza: 'todos', pasos: [['amenaza'], canje(['pippin', 'merry'])],
      objetivo: (n, v) => v ? `Gana 2 o más cartas de valor ${v} (cualquier palo).` : 'Gana 2 o más cartas del valor de tu Amenaza (cualquier palo).',
      preparacion: 'Roba una carta de Amenaza. Intercambia con Pippin o Merry.' },
    gildor: { nombre: 'Gildor Inglorion', titulo: 'Alto Elfo', pasos: [canje(['frodo'])],
      objetivo: txt('Juega una carta de Bosques en la última baza (no necesitas ganarla).'), preparacion: 'Intercambia con Frodo.' },
    fatty: { nombre: 'Fatty Bolger', titulo: 'Cauteloso', pasos: [['repartir']],
      objetivo: txt('Gana exactamente 1 baza.'), preparacion: 'Da 1 carta a cada otro personaje, sin recibir ninguna. Jugarás menos bazas que los demás.' },
    tom: { nombre: 'Tom Bombadil', titulo: 'El Señor', pasos: [['perdida'], canje(['frodo'])],
      objetivo: txt('Gana 3 o más cartas del mismo palo que alguna carta que te sobre al final de la ronda.'),
      preparacion: 'Agrega a tu mano la(s) carta(s) perdida(s). Intercambia con Frodo.' },
    strider: { nombre: 'Strider', titulo: 'Montaraz', pasos: [['amenaza'], ['modo'], canje(['frodo'])],
      objetivo: (n, v, modo) => modo ? `Gana ${modo === 'mas' ? 'MÁS' : 'MENOS'} bazas que ${v || 'el valor de tu Amenaza'}.` : 'Gana más o menos bazas que el valor de tu carta de Amenaza.',
      preparacion: 'Roba una carta de Amenaza. Elige más o menos. Intercambia con Frodo.' },
    goldberry: { nombre: 'Goldberry', titulo: 'Hija del Río', pasos: [['abrir']],
      objetivo: txt('Gana exactamente 3 bazas seguidas (y ninguna más).'), preparacion: 'Juega toda la ronda con la mano boca arriba.' },
    barliman: { nombre: 'Barliman Butterbur', titulo: 'Olvidadizo', pasos: [canje('todos')],
      objetivo: txt('Gana al menos 1 de las últimas 3 bazas.'), preparacion: 'Intercambia con cualquier personaje.' },
    underhill: { nombre: 'Mr. Underhill', titulo: 'Oculto', pasos: [['lider']],
      objetivo: txt('Gana 1 o más bazas, y cada baza que ganes debe tener algún Anillo.'), preparacion: 'Inicia la primera baza.' },
    glorfindel: { nombre: 'Glorfindel', titulo: 'Señor Elfo', pasos: [['perdida'], ['multi', 'todos'], ['lider', { prioridad: true }]],
      objetivo: txt('Gana todas las cartas de Sombras (1 a 8).'),
      preparacion: 'Agrega la carta perdida a tu mano. Intercambia con todos a la vez. Inicia la primera baza.' },
    bill: { nombre: 'Bill the Pony', titulo: 'Resistente', pasos: [['multi', ['frodo', 'sam']]],
      objetivo: txt('Gana exactamente 1 baza.'), preparacion: 'Intercambia 1 carta con Sam y 1 con Frodo a la vez.' },
    gloin: { nombre: 'Glóin', titulo: 'Compañero de Bilbo', pasos: [canje(['bilbo', 'gimli'])],
      objetivo: txt('Gana más cartas de Montañas que cualquier otro.'), preparacion: 'Intercambia con Bilbo o Gimli.' },
    arwen: { nombre: 'Arwen', titulo: 'Estrella de la Tarde', pasos: [canje(['elrond', 'aragorn'])],
      objetivo: txt('Gana más cartas de Bosques que cualquier otro.'), preparacion: 'Intercambia con Elrond o Aragorn.' },
    elrond: { nombre: 'Elrond', titulo: 'Medio Elfo', pasos: [['derecha'], ['lider']],
      objetivo: txt('Cada personaje debe ganar 1 o más cartas de Anillos (además de su objetivo).'),
      preparacion: 'Todos pasan a la vez 1 carta a su derecha. Inicia la primera baza.' },
    aragorn: { nombre: 'Aragorn', titulo: 'Heredero de Isildur', pasos: [['valor'], canje('todos')],
      objetivo: (n, v) => exactas(v), preparacion: 'Elige cualquier carta de Amenaza. Intercambia con cualquier personaje.' },
    bilbob: { nombre: 'Bilbo Baggins', titulo: 'Estirado', base: 'bilbo', pasos: [],
      objetivo: txt('Gana 3 o más bazas. Al ganar una, puedes elegir quién inicia. Si ganas el Anillo Único, pierden.'),
      preparacion: 'Sin acción de preparación.' },
    boromir: { nombre: 'Boromir', titulo: 'Capitán de Gondor', pasos: [canje('todos', { menos: 'frodo' })],
      objetivo: txt('Gana la última baza. Si ganas el Anillo Único, pierden.'), preparacion: 'Intercambia con cualquiera menos Frodo.' },
    radagast: { nombre: 'Radagast', titulo: 'Mago Pardo', pasos: [['apartar'], ['primera']],
      objetivo: txt('Gana al menos 2 bazas que tengan una carta de Bosques.'),
      preparacion: 'Aparta 1 carta para la última baza y juega ya otra en la primera.' },
    shadowfax: { nombre: 'Shadowfax', titulo: 'Señor de los Caballos', pasos: [['guardar']],
      objetivo: txt('Gana al menos 2 bazas que tengan una carta de Colinas.'),
      preparacion: 'Guarda 1 carta boca abajo. Puedes recuperarla cuando quieras o al quedarte sin cartas.' },
    gwaihir: { nombre: 'Gwaihir', titulo: 'Señor del Viento', pasos: [canje(['gandalf']), canje(['gandalf'])],
      objetivo: txt('Gana al menos 2 bazas que tengan una carta de Montañas.'), preparacion: 'Intercambia con Gandalf y luego otra vez.' },
    gimli: { nombre: 'Gimli', titulo: 'Pueblo de Durin', amenaza: ['M'], pasos: [['amenaza'], canje(['legolas', 'aragorn'])],
      objetivo: (n, v) => especifica(['M'])(v), preparacion: 'Roba una carta de Amenaza. Intercambia con Legolas o Aragorn.' },
    legolas: { nombre: 'Legolas', titulo: 'Elfo del Bosque Negro', amenaza: ['F'], pasos: [['amenaza'], canje(['gimli', 'aragorn'])],
      objetivo: (n, v) => especifica(['F'])(v), preparacion: 'Roba una carta de Amenaza. Intercambia con Gimli o Aragorn.' },
    gandalfb: { nombre: 'Gandalf (Fuego Secreto)', titulo: 'Llama de Anor', base: 'gandalf', pasos: [['perdida']],
      objetivo: txt('Sin objetivo. Puedes jugar cualquier carta, sin seguir el palo.'),
      preparacion: 'Solo en el Puente. Agrega la(s) carta(s) perdida(s) a tu mano.' },
    haldir: { nombre: 'Haldir', titulo: 'Guardián de la frontera', amenaza: ['F'], pasos: [['amenaza'], canje('todos', { menos: 'gimli' })],
      objetivo: (n, v) => especifica(['F'])(v), preparacion: 'Roba una carta de Amenaza. Intercambia con cualquiera menos Gimli.' },
    orophin: { nombre: 'Orophin & Rúmil', titulo: 'Galadhrim', amenaza: ['F'], pasos: [['amenaza'], canje(['haldir']), ['lider']],
      objetivo: (n, v) => especifica(['F'])(v), preparacion: 'Roba una carta de Amenaza. Intercambia con Haldir. Inicia la primera baza.' },
    celeborn: { nombre: 'Celeborn', titulo: 'Señor de Lothlórien', pasos: [canje('todos')],
      objetivo: txt('Gana 3 o más cartas del mismo valor.'), preparacion: 'Intercambia con cualquier personaje.' },
    galadriel: { nombre: 'Galadriel', titulo: 'Dama de Lothlórien', pasos: [canje(['gandalf'], { perdida: true })],
      objetivo: txt('No ganes la mayor ni la menor cantidad de bazas (tampoco empatando).'), preparacion: 'Intercambia con la carta perdida o con Gandalf.' },

    /* Lado "Burdened" (capítulo 18) */
    sam_c: { nombre: 'Samwise Gamgee', titulo: 'Con carga', base: 'sam', amenaza: ['H', 'S'], pasos: [['amenaza']],
      objetivo: (n, v) => especifica(['H', 'S'])(v) + ' Los Anillos que ganes cuentan para Frodo.', preparacion: 'Roba una carta de Amenaza.' },
    pippin_c: { nombre: 'Peregrin Took', titulo: 'Con carga', base: 'pippin', pasos: [canje('todos')],
      objetivo: txt('No ganes ninguna baza. Todos los demás deben ganar al menos 1.'), preparacion: 'Intercambia con cualquier personaje.' },
    merry_c: { nombre: 'Meriadoc Brandybuck', titulo: 'Con carga', base: 'merry', pasos: [canje(['frodo', 'sam', 'pippin'])],
      objetivo: txt('Gana exactamente 2 bazas.'),
      preparacion: 'Quien robe Amenaza en esta ronda puede repetir una vez. Intercambia con Frodo, Sam o Pippin.' },
    aragorn_c: { nombre: 'Aragorn son of Arathorn', titulo: 'Con carga', base: 'aragorn', pasos: [['dos'], canje('todos')],
      objetivo: (n, v) => exactas(v), preparacion: 'Roba 2 cartas de Amenaza y elige 1. Intercambia con cualquiera.' },
    boromir_c: { nombre: 'Boromir son of Denethor', titulo: 'Con carga', base: 'boromir', pasos: [canje('todos', { menos: 'frodo' })],
      objetivo: txt('Gana la última baza. Si ganas cualquier Anillo, pierden.'), preparacion: 'Intercambia con cualquiera menos Frodo.' },
    legolas_c: { nombre: 'Legolas Greenleaf', titulo: 'Con carga', base: 'legolas', amenaza: ['F', 'S'], pasos: [['amenaza'], canje(['gimli', 'aragorn'])],
      objetivo: (n, v) => especifica(['F', 'S'])(v), preparacion: 'Roba una carta de Amenaza. Intercambia con Gimli o Aragorn.' },
    gimli_c: { nombre: 'Gimli son of Glóin', titulo: 'Con carga', base: 'gimli', amenaza: ['M', 'S'], pasos: [['amenaza'], canje(['legolas', 'aragorn'])],
      objetivo: (n, v) => especifica(['M', 'S'])(v), preparacion: 'Roba una carta de Amenaza. Intercambia con Legolas o Aragorn.' }
  };

  /* Cartas especiales (Jinetes), regalos y eventos: nombre y regla en español. */
  const JINETES = {
    brujo: { nombre: 'Rey Brujo', regla: 'No puedes iniciar con Anillos. Si te ves obligado, pierden.' },
    aliento: { nombre: 'Aliento Negro', regla: 'No ganes ninguna carta de valor 8.' },
    espectro: { nombre: 'Espectro', regla: 'No puedes intercambiar ni recibir intercambios.' },
    invisible: { nombre: 'Invisible', regla: 'Tu Amenaza queda oculta hasta que cumplas tu objetivo.' },
    terror: { nombre: 'Terror', regla: 'No puedes iniciar con Colinas. Si te ves obligado, pierden.' }
  };
  const REGALOS = {
    cuerno: { nombre: 'Cuerno de Gondor', regla: 'Tras la preparación, anuncia el palo del que tienes más cartas.' },
    espada: { nombre: 'La Espada que estaba Rota', regla: 'Reemplaza tu Amenaza: elige ganar 1–2, 3–4 o 5–6 bazas.' },
    mithril: { nombre: 'Cota de Mithril', regla: 'Al final, si falla solo 1 personaje, se descarta y cuenta como cumplido (una vez por capítulo).' }
  };
  const EVENTOS = {
    bosque: { nombre: 'El Viejo Hombre Sauce', regla: 'Los Bosques van en un mazo aparte con el Sauce (9). En cada baza se revela una carta: si supera el valor de la carta ganadora, nadie gana la baza. El Anillo Único la vence.' },
    tumulos: { nombre: 'Niebla en las Quebradas', regla: 'No hay carta perdida. Parte de las cartas queda en un mazo oculto; Tom roba 5 de él.' },
    nueve: { nombre: 'Los Nueve', regla: 'Frodo, Merry, Pippin, Strider y Sam reciben su propio Jinete Negro especial.' },
    saruman: { nombre: 'Saruman de Muchos Colores', regla: 'Gandalf inicia y además debe ganar una carta de cada valor del 1 al 8.' },
    puertas: { nombre: 'Las Puertas de Durin', regla: 'Gandalf es obligatorio y además debe ganar al menos 1 carta de Colinas, Montañas y Bosques.' },
    tumba: { nombre: 'La Tumba de Balin', regla: 'Gimli es obligatorio y su objetivo pasa a ser ganar 4 Montañas de valores consecutivos.' },
    oscuridad: { nombre: 'La Larga Oscuridad', regla: 'Aragorn es obligatorio. Las Amenazas quedan ocultas y los intercambios son simultáneos. Puede repetirse.' },
    puente: { nombre: 'El Puente de Khazad-dûm', regla: 'Gandalf (Fuego Secreto) es obligatorio. Las Sombras forman el mazo del Balrog: antes de cada baza se revelan cartas y, si suman más que las jugadas, pierden.' },
    vendado: { nombre: 'Con los ojos vendados', regla: 'Gimli juega sus cartas boca abajo: se sabe el palo, no el valor, hasta cerrar la baza.' },
    espejo: { nombre: 'El Espejo de Galadriel', regla: 'Los personajes se reparten al azar. Se reparte en dos tandas de 4 cartas y en cada una das 1 carta a cada otro jugador.' },
    anduin: { nombre: 'El Anduin', regla: 'Se agregan cartas de Ríos: ganan cualquier baza (la más alta), salvo contra el Anillo Único.' },
    ruptura: { nombre: 'La ruptura de la Comunidad', regla: 'Dos rondas, una por grupo. Se agregan los Ríos como un palo normal.' }
  };

  const CERCA = ['sam', 'merry', 'pippin'];
  const VOCES = [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12]; // capítulos con narración en el paquete propio
  const cap = (n, titulo, personajes, obligatorios, resumen, extra = {}) =>
    ({ n, titulo, personajes, obligatorios, resumen, amenaza: 0, evento: null, larga: false, voz: VOCES.includes(n) ? `audio/capitulo${n}.mp3` : null,
      regalos: {}, jinetes: {}, noRequeridos: [], ...extra });

  // Los resúmenes del relato son propios (no son traducción del texto de la carta).
  const CAPITULOS = [
    cap(1, 'Una fiesta muy esperada', ['frodo', 'bilbo', 'gandalf', 'pippin'], ['frodo', 'bilbo'],
      'Bilbo anuncia en Bolsón Cerrado una fiesta espléndida para celebrar sus 111 años, y en Hobbiton no se habla de otra cosa.'),
    cap(2, 'Un pequeño retraso en la Comarca', ['frodo', 'sam', 'merry', 'gandalf', 'pippin'], ['frodo', 'sam', 'merry'],
      'Gandalf insiste en que Frodo debe partir pronto y con discreción. Pasan las semanas y Frodo aún no se prepara: teme que su desaparición se comente en toda la Comarca.', { amenaza: 4 }),
    cap(3, 'El Anillo se pone en marcha', ['frodo', 'maggot', 'gildor', ...CERCA], ['frodo', 'maggot', 'gildor'],
      'Ya en camino, Frodo come junto a Sam mientras Pippin pregunta por el plan del día: llegar cuanto antes a Gamoburgo.', { amenaza: 4 }),
    cap(4, 'Conspiración en Cricava', ['frodo', 'fatty', ...CERCA], ['frodo', 'fatty', 'merry'],
      'Antes de entrar en el Bosque Viejo, Fatty se despide: él se quedará atrás.', { amenaza: 4 }),
    cap(5, 'El Bosque Viejo', ['frodo', 'tom', ...CERCA], ['frodo', 'tom'],
      'Los árboles parecen cerrar el paso y el grupo empieza a perder la paciencia.', { amenaza: 4, evento: 'bosque' }),
    cap(6, 'Niebla en las Quebradas', ['frodo', 'tom', 'goldberry', ...CERCA], ['frodo', 'tom', 'goldberry'],
      'La niebla se cierra justo cuando la salida de las Quebradas parecía cercana.', { amenaza: 4, evento: 'tumulos' }),
    cap(7, 'En el Póney Pisador', ['underhill', 'barliman', ...CERCA], ['underhill', 'barliman'],
      'Los viajeros llegan de noche a la posada de Barliman, en Bree.', { amenaza: 4 }),
    cap(8, 'Un cuchillo en la oscuridad', ['frodo', 'merry', 'strider', 'sam', 'pippin', 'barliman'], ['frodo', 'merry', 'strider'],
      'Figuras negras vigilan desde la ladera y Frodo siente un frío penetrante.', { amenaza: 4, jinetes: { frodo: 'brujo', merry: 'aliento' } }),
    cap(9, 'La huida hacia el Vado', ['glorfindel', 'frodo', 'sam', 'merry', 'pippin', 'strider', 'bill'], ['glorfindel'],
      'Casi sin fuerzas, Frodo alcanza el vado con los Jinetes detrás.',
      { amenaza: 4, larga: true, evento: 'nueve', jinetes: { frodo: 'brujo', merry: 'aliento', pippin: 'espectro', strider: 'invisible', sam: 'terror' } }),
    cap(10, 'Recuperación en Rivendel', ['elrond', 'bilbob', 'gloin', 'arwen', 'gandalf'], ['elrond', 'bilbob'],
      'Frodo despierta en casa de Elrond y encuentra a Gandalf a su lado.'),
    cap(11, 'El Concilio de Elrond', ['frodo', 'aragorn', 'boromir', 'gloin', 'bilbob'], ['frodo', 'aragorn', 'boromir'],
      'El Concilio reúne noticias de toda la Tierra Media para decidir qué hacer.', { regalos: { aragorn: 'espada', boromir: 'cuerno' } }),
    cap(12, 'Retenido en Isengard', ['gandalf', 'radagast', 'shadowfax', 'gwaihir'], ['gandalf'],
      'Gandalf cuenta cómo rechazó las propuestas de Saruman.', { evento: 'saruman' }),
    cap(13, 'El Anillo va hacia el sur', ['frodo', 'gandalf', 'aragorn', 'legolas', 'gimli', 'boromir', ...CERCA, 'bill'], ['frodo'],
      'La Compañía parte de Rivendel con la misión de destruir el Anillo.',
      { amenaza: 7, larga: true, regalos: { frodo: 'mithril' }, noRequeridos: ['bill'] }),
    cap(14, 'Las Minas de Moria', ['frodo', 'gandalf', 'aragorn', 'legolas', 'gimli', 'boromir', ...CERCA], ['frodo'],
      'Con otros caminos cerrados, Moria aparece como una opción oscura y peligrosa.',
      { amenaza: 7, larga: true, evento: 'moria', regalos: { frodo: 'mithril' } }),
    cap(15, 'Los lindes de Lothlórien', ['gimli', 'haldir', 'orophin', 'legolas'], ['gimli', 'haldir', 'orophin'],
      'La Compañía llega de noche a las primeras sombras del Bosque Dorado.', { amenaza: 7, evento: 'vendado' }),
    cap(16, 'El Espejo de Galadriel', ['frodo', 'galadriel', 'celeborn', 'sam'], ['frodo', 'galadriel', 'celeborn'],
      'Galadriel invita a mirar en su Espejo, sin prometer qué mostrará.', { amenaza: 7, evento: 'espejo' }),
    cap(17, 'El Río Grande', ['frodo', 'aragorn', 'legolas', 'gimli', 'boromir', ...CERCA, 'galadriel', 'celeborn'], ['frodo'],
      'Las barcas avanzan por un río rápido, con poco margen para descuidos.',
      { amenaza: 7, larga: true, evento: 'anduin', regalos: { frodo: 'mithril' }, noRequeridos: ['celeborn'] }),
    cap(18, 'La ruptura de la Comunidad', ['frodo', 'boromir_c', 'sam_c', 'aragorn_c', 'merry_c', 'pippin_c', 'legolas_c', 'gimli_c'], [],
      'La Comunidad se separa; Frodo y Sam toman su propio camino por el río.',
      { amenaza: 7, evento: 'ruptura', grupos: [
        { personajes: ['frodo', 'boromir_c', 'sam_c', 'aragorn_c'], obligatorios: ['frodo', 'boromir_c'] },
        { personajes: ['merry_c', 'pippin_c', 'legolas_c', 'gimli_c'], obligatorios: ['merry_c', 'pippin_c'] }] })
  ];

  const DATOS = { PALOS, PERSONAJES, CAPITULOS, JINETES, REGALOS, EVENTOS };
  if (typeof module !== 'undefined') module.exports = DATOS; else g.DATOS = DATOS;
})(typeof window !== 'undefined' ? window : globalThis);
