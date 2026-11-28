/* Datos del juego. Para agregar capítulos: añadir personajes y una entrada en CAPITULOS. */
(function (g) {
  const PALOS = {
    H: { nombre: 'Colinas', singular: 'Colina', max: 8 },
    M: { nombre: 'Montañas', singular: 'Montaña', max: 8 },
    F: { nombre: 'Bosques', singular: 'Bosque', max: 8 },
    S: { nombre: 'Sombras', singular: 'Sombra', max: 8 },
    R: { nombre: 'Anillos', singular: 'Anillo', max: 5 }
  };

  // intercambia: personajes con los que puede intercambiar durante la preparación
  const PERSONAJES = {
    frodo: { nombre: 'Frodo', titulo: 'Portador del Anillo', intercambia: [],
      objetivo: n => `Gana ${n === 3 ? 4 : 2} o más cartas de Anillos.`,
      preparacion: 'Frodo es quien recibe el Anillo Único. No puede intercambiar esa carta. Inicia la primera baza.' },
    bilbo: { nombre: 'Bilbo', titulo: 'Peculiar', intercambia: [],
      objetivo: () => 'Gana 3 o más bazas.', preparacion: 'Sin acción de preparación.' },
    gandalf: { nombre: 'Gandalf', titulo: 'Mago Gris', intercambia: ['frodo'],
      objetivo: () => 'Gana 1 o más bazas.',
      preparacion: 'Agrega la carta perdida a tu mano. Intercambia con Frodo.' },
    pippin: { nombre: 'Pippin', titulo: 'Insensato', intercambia: ['frodo', 'sam', 'merry'],
      objetivo: () => 'Gana la menor cantidad de bazas (o empata como el que menos).',
      preparacion: 'Intercambia con Frodo, Sam o Merry.' },
    merry: { nombre: 'Merry', titulo: 'Corazón firme', intercambia: ['frodo', 'sam', 'pippin'],
      objetivo: () => 'Gana 1 o 2 bazas.', preparacion: 'Intercambia con Frodo, Sam o Pippin.' },
    sam: { nombre: 'Sam', titulo: 'Jardinero', intercambia: ['frodo', 'merry', 'pippin'], amenaza: true,
      objetivo: () => 'Gana la carta de Colinas del valor que indique tu carta de Amenaza.',
      preparacion: 'Roba una carta de Amenaza. Intercambia con Frodo, Merry o Pippin.' },
    maggot: { nombre: 'Granjero Maggot', titulo: 'Valiente', intercambia: ['pippin', 'merry'], amenaza: true,
      objetivo: () => 'Gana 2 o más cartas del valor de tu carta de Amenaza (de cualquier palo).',
      preparacion: 'Roba una carta de Amenaza. Intercambia con Pippin o Merry.' },
    gildor: { nombre: 'Gildor Inglorion', titulo: 'Alto Elfo', intercambia: ['frodo'],
      objetivo: () => 'Juega una carta de Bosques en la última baza (no necesitas ganarla).',
      preparacion: 'Intercambia con Frodo.' }
  };

  // El resumen del relato es propio (no es traducción literal del texto de la carta).
  const CAPITULOS = [
    { n: 1, titulo: 'Una fiesta muy esperada',
      personajes: ['frodo', 'bilbo', 'gandalf', 'pippin'], obligatorios: ['frodo', 'bilbo'], amenaza: false,
      voz: 'audio/capitulo1.mp3',
      resumen: 'Bilbo anuncia en Bolsón Cerrado una fiesta espléndida para celebrar sus 111 años, y en Hobbiton no se habla de otra cosa.' },
    { n: 2, titulo: 'Un pequeño retraso en la Comarca',
      personajes: ['frodo', 'sam', 'merry', 'gandalf', 'pippin'], obligatorios: ['frodo', 'sam', 'merry'], amenaza: true,
      voz: null,
      resumen: 'Gandalf insiste en que Frodo debe partir pronto y con discreción. Pasan las semanas y Frodo aún no se prepara: teme que su desaparición se comente en toda la Comarca.' },
    { n: 3, titulo: 'El Anillo se pone en marcha',
      personajes: ['frodo', 'maggot', 'gildor', 'sam', 'merry', 'pippin'], obligatorios: ['frodo', 'maggot', 'gildor'], amenaza: true,
      voz: null,
      resumen: 'Ya en camino, Frodo come junto a Sam mientras Pippin pregunta por el plan del día: llegar cuanto antes a Gamoburgo.' }
  ];

  const DATOS = { PALOS, PERSONAJES, CAPITULOS };
  if (typeof module !== 'undefined') module.exports = DATOS; else g.DATOS = DATOS;
})(typeof window !== 'undefined' ? window : globalThis);
