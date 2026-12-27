import { WELCOME_TEMPLATE } from './welcomeTemplate';
import type { StorySectionKey } from '../types/guion';

export type TemplateId =
  | 'hero-journey'
  | 'heroine-journey'
  | 'three-acts'
  | 'save-the-cat'
  | 'story-circle'
  | 'five-acts'
  | 'blank';

export interface ScriptTemplate {
  id: TemplateId;
  defaultTitle: string;
  storyExample: string;
  actsCount: number;
  beatsCount: number;
  content: string;
  storySections: Partial<Record<StorySectionKey, string>>;
  accentClass: string;
  beatsPreview: string[];
}

const HEROINE_JOURNEY_MULAN = `ACTO 1: SEPARACIÓN Y MÁSCARA

SECUENCIA 1: SEPARACIÓN DE LO FEMENINO

EXT. CASA DE LOS FA - DÍA

MULÁN, una joven decidida pero insegura, se prueba un vestido ceremonial y se maquilla para agradar a la casamentera. Todo a su alrededor exige obediencia y silencio.

FA ZHOU
(sereno)
Solo trae honor a la familia, Mulán.

MULÁN
(en voz baja)
No sé si mi reflejo me pertenece.

SECUENCIA 2: IDENTIFICACIÓN CON LO MASCULINO

INT. ALTAR FAMILIAR - NOCHE

Cuando el emperador recluta a un hombre por hogar para ir a la guerra, su padre herido se ve obligado a marchar. Mulán se corta el cabello, viste su armadura y huye en su lugar.

MULÁN
Si no voy yo, él morirá.

SECUENCIA 3: EL CAMINO DE PRUEBAS

EXT. CAMPAMENTO DEL EJÉRCITO - AMANECER

Bajo el nombre de «Ping», Mulán entrena junto a reclutas mucho más fuertes bajo el mando del capitán SHANG. Al principio fracasa, se agota y teme ser descubierta.

SHANG
No estás hecha para esto. Empaca tus cosas y vete.

Mulán mira la cima del poste con la flecha. Usa su ingenio en lugar de la fuerza bruta y logra subir hasta lo alto.

SECUENCIA 4: LA ILUSIÓN DEL ÉXITO

EXT. PASO DE MONTAÑA - DÍA

El ejército de SHAN YU embosca a las tropas imperiales en la nieve. Mulán dispara el último cañón hacia la cumbre nevada, provoca una avalancha y salva al regimiento entero.

MUSHU
¡Lo lograste! Eres una heroína de verdad.

CORTE A:

ACTO 2: DESCENSO E INICIACIÓN

SECUENCIA 5: DESPERTAR DE ARIDEZ ESPIRITUAL

INT. TIENDA MÉDICA - ATARDECER

Mientras curan su herida en el costado, el médico descubre el secreto de Mulán. Shang arroja la espada al suelo, le perdona la vida y la abandona sola en la nieve.

SHANG
Una vida por una vida. Mi deuda está saldada.

SECUENCIA 6: INICIACIÓN Y DESCENSO A LA DIOSA

EXT. MONTAÑA NEVADA - NOCHE

Despojada de su armadura falsa y sin nadie que la valide, Mulán se quiebra en silencio. Comprende que no se disfrazó solo por su padre, sino también para probarse a sí misma quién es.

MULÁN
(sincera)
Tal vez no fui por él… tal vez solo quería demostrar que valía algo.

Entre la nieve descubre que Shan Yu y sus hombres siguen vivos y se dirigen a la Ciudad Imperial.

SECUENCIA 7: RECONEXIÓN CON LO FEMENINO

INT. CIUDAD IMPERIAL - NOCHE

Mulán advierte al emperador y, cuando los soldados la ignoran por ser mujer, idea un plan usando sus propios recursos, la astucia y el apoyo de sus amigos disfrazados con sedas.

MULÁN
Ya no necesito fingir que soy un hombre para luchar.

SECUENCIA 8: SANACIÓN DE LA HERIDA MADRE-HIJA

INT. PALACIO IMPERIAL - NOCHE

A solas en lo alto del techo, Mulán enfrenta a Shan Yu usando un abanico y su inteligencia ágil en vez de la espada pesada. Logra desarmarlo y neutralizarlo con la ayuda de los cohetes de Mushu.

CORTE A:

ACTO 3: INTEGRACIÓN

SECUENCIA 9: SANACIÓN DEL HOMBRE INTERIOR

EXT. PLAZA IMPERIAL - DÍA

El emperador se inclina ante Mulán frente a todo el pueblo y le ofrece un puesto en el consejo. Ella lo rechaza con calma, acepta el medallón y la espada de Shan Yu, y Shang reconoce su verdadero valor.

EMPERADOR
El viento no mueve a la montaña. Tu honor eres tú misma.

SECUENCIA 10: INTEGRACIÓN DE LO FEMENINO Y LO MASCULINO

EXT. JARDÍN DE LA CASA FA - DÍA

Mulán entrega la espada y el emblema a su padre, quien los deja caer para abrazarla con fuerza. Ya no hay máscara: fuerza y sensibilidad conviven en la misma persona.

FA ZHOU
El mayor honor es tenerte como hija.

MULÁN
(sonriendo)
Estoy en casa.

FUNDIDO A NEGRO:
`;

const THREE_ACTS_NEMO = `ACTO 1: PLANTEAMIENTO

SECUENCIA 1: PRESENTACIÓN Y MUNDO COTIDIANO

EXT. ARRECIFE DE CORAL - DÍA

MARLÍN, un pez payaso sobreprotector marcado por una tragedia pasada, revisa cada esquina de la anémona antes de dejar salir a su hijo NEMO en su primer día de escuela.

MARLÍN
El océano no es seguro. Quédate cerca y no te arriesgues.

NEMO
(impaciente)
Puedo nadar perfectamente, papá.

SECUENCIA 2: INCIDENTE INCITADOR

EXT. BORDE DEL ABISMO - DÍA

Avergonzado por los gritos de su padre frente a sus compañeros, Nemo nada hasta el bote en mar abierto para tocarlo. Un buzo lo atrapa con una red y desaparece hacia la superficie.

MARLÍN
¡Nemo! ¡Devuélvanme a mi hijo!

SECUENCIA 3: PRIMER PUNTO DE GIRO

EXT. OCÉANO ABIERTO - DÍA

Marlín decide abandonar el único lugar donde se sentía seguro y lanzarse al inmenso océano para encontrar a su hijo, topándose con DORY, una pez olvidadiza pero intrépida.

CORTE A:

ACTO 2: CONFRONTACIÓN

SECUENCIA 4: PRIMERA MITAD Y OBSTÁCULOS

EXT. BARCO HUNDIDO - TARDE

Marlín y Dory enfrentan un encuentro con tiburones, un abismo oscuro con un pez linterna y un bosque de medusas. Aunque Marlín intenta controlar todo, empieza a necesitar la valentía de Dory.

DORY
Cuando la vida te golpea, ¿sabes qué hay que hacer? Nadaremos, nadaremos…

SECUENCIA 5: PUNTO MEDIO

EXT. CORRIENTE AUSTRALIANA - DÍA

A bordo de las tortugas marinas lideradas por CRUSH, Marlín aprende que para criar a un hijo hay que saber soltarlo en el momento justo. La noticia de su travesía viaja por todo el océano hasta llegar a Sídney.

CRUSH
Hay que dejarlos fluir, amigo. ¿Cómo sabrás que están listos? ¡Ellos lo saben!

SECUENCIA 6: SEGUNDA MITAD Y CRISIS

INT. ACUARIO DEL DENTISTA - DÍA

Nemo aprende a creer en sí mismo dentro de la pecera y lidera el plan de escape. En la bahía, Marlín ve a Nemo inmóvil dentro de una bolsa y cree haberlo perdido para siempre.

MARLÍN
(destrozado)
Ya es tarde. Vuelve a casa, Dory.

SECUENCIA 7: SEGUNDO PUNTO DE GIRO

EXT. BAHÍA DE SÍDNEY - DÍA

Mientras Marlín se aleja vencido, Nemo logra escapar por el desagüe hacia el mar y Dory lo encuentra. Al recordar su misión, Dory reúne a padre e hijo por fin.

CORTE A:

ACTO 3: RESOLUCIÓN

SECUENCIA 8: CLÍMAX

EXT. RED DE PESCA - DÍA

Un barco pesquero atrapa a Dory y a un cardumen enorme. Nemo insiste en meterse en la red para salvarla. Marlín duda por miedo, pero finalmente confía en el plan de su hijo.

NEMO
¡Papá, déjame hacerlo! ¡Todos naden hacia abajo!

MARLÍN
(resuelto)
¡Te creo! ¡Todos abajo ahora!

El cardumen tira al unísono, rompe la red y libera a todos.

SECUENCIA 9: RESOLUCIÓN

EXT. ARRECIFE DE CORAL - DÍA

De regreso al arrecife, Marlín despide a Nemo en la escuela con una sonrisa y sin pánico. Padre e hijo aprenden a equilibrar el cuidado y la libertad.

MARLÍN
Que tengas un gran día, hijo. ¡Ve y vive tu aventura!

FUNDIDO A NEGRO:
`;

const SAVE_THE_CAT_LION_KING = `ACTO 1: EL REINO DEL SOL

SECUENCIA 1: IMAGEN DE APERTURA Y TEMA

EXT. ROCA DEL REY - AMANECER

El sol despunta sobre la sabana. Todos los animales se inclinan mientras presentan al pequeño SIMBA.

MUFASA
Todo lo que baña la luz es nuestro reino. Respeta el ciclo de la vida.

SECUENCIA 2: PLANTEAMIENTO

EXT. PRADERA - DÍA

Simba juega ansioso por convertirse en rey junto a su amiga NALA, mientras su tío SCAR rumia envidia en las sombras.

SECUENCIA 3: DETONANTE

EXT. CEMENTERIO DE ELEFANTES - ATARDECER

Manipulado por Scar, Simba se adentra en tierra prohibida con Nala y ambos son emboscados por las hienas. Mufasa llega justo a tiempo para salvarlos.

SECUENCIA 4: DEBATE

EXT. SABANA NOCTURNA - NOCHE

Mufasa reprende a Simba con ternura y le explica que las estrellas guardan a los grandes reyes del pasado.

SIMBA
Creí que ser valiente significaba no tener miedo.

MUFASA
Solo fui valiente cuando tuve miedo por ti.

SECUENCIA 5: PASO AL SEGUNDO ACTO

EXT. DESFILADERO - DÍA

Scar desata una estampida mortal. Mufasa salva a Simba pero cae por traición de su hermano. Convencido por Scar de que es culpable, Simba huye lejos de las Tierras del Reino.

CORTE A:

ACTO 2: LA JUNGLA Y LA VERDAD

SECUENCIA 6: TRAMA B

EXT. DESIERTO Y SELVA - DÍA

TIMÓN y PUMBA rescatan al cachorro agotado y le enseñan a olvidar el pasado bajo una filosofía despreocupada.

TIMÓN
Si el mundo te da la espalda, tú dale la espalda al mundo.

SECUENCIA 7: JUEGOS Y PROMESAS

EXT. SELVA TROPICAL - DÍA

Simba crece hasta convertirse en un león adulto viviendo libre de responsabilidades entre lianas, cascadas y canciones.

SECUENCIA 8: PUNTO MEDIO

EXT. SELVA - ATARDECER

Una leona caza a Pumba y resulta ser Nala. El reencuentro enciende el amor y trae malas noticias: bajo el mandato de Scar, el reino se muere de hambre.

NALA
Tienes que volver, Simba. Tú eres el verdadero rey.

SECUENCIA 9: LOS MALOS ACECHAN

EXT. SELVA - NOCHE

Simba discute con Nala porque aún carga con la culpa de la muerte de su padre y teme enfrentar lo que dejó atrás.

SECUENCIA 10: TODO ESTÁ PERDIDO

EXT. COLINA DE LA SELVA - NOCHE

Solo frente al cielo estrellado, Simba se siente derrotado e indigno de su apellido.

SECUENCIA 11: NOCHE OSCURA DEL ALMA

EXT. CLARO DEL BOSQUE - NOCHE

El sabio RAFIKI lo guía hasta un estanque y le muestra su reflejo transformado en el rostro de Mufasa. La voz de su padre resuena en las nubes: «Recuerda quién eres».

SECUENCIA 12: PASO AL TERCER ACTO

EXT. DESIERTO - AMANECER

Simba comprende que no puede seguir huyendo de su pasado y emprende el regreso corriendo hacia la Roca del Rey.

CORTE A:

ACTO 3: EL RETORNO

SECUENCIA 13: FINAL

INT. ROCA DEL REY - NOCHE

Durante una tormenta de fuego, Scar arrincona a Simba en el borde y le susurra la verdad: él mató a Mufasa. Lleno de claridad, Simba derrota a Scar y expulsa a las hienas.

SIMBA
Diles la verdad a todos. ¡Yo no maté a mi padre!

SECUENCIA 14: IMAGEN FINAL

EXT. ROCA DEL REY - AMANECER

La lluvia apaga el fuego y la sabana vuelve a florecer. Simba sube a lo alto de la roca junto a Nala y ruge con fuerza mientras Rafiki presenta al nuevo cachorro.

FUNDIDO A NEGRO:
`;

const STORY_CIRCLE_PINOCCHIO = `ACTO 1: LA ZONA DE CONFORT

SECUENCIA 1: TÚ (ZONA DE CONFORT)

INT. TALLER DE GEPPETTO - NOCHE

El anciano carpintero GEPPETTO talla con ternura a PINOCHO, una marioneta de madera, y desea que sea un niño real. El Hada Azul le da vida con una condición: aprender a ser valiente, sincero y generoso.

SECUENCIA 2: NECESITAS (DESEO)

INT. TALLER DE GEPPETTO - MAÑANA

Pinocho sueña con ser un niño de carne y hueso para no decepcionar a su padre. PEPITO GRILLO asume el papel de su conciencia antes de su primer día de escuela.

PEPITO GRILLO
Siempre deja que tu conciencia sea tu guía.

CORTE A:

ACTO 2: EL MUNDO DESCONOCIDO

SECUENCIA 3: VAS (CRUZAR EL UMBRAL)

EXT. CALLE DEL PUEBLO - DÍA

Seducido por el Zorro y el Gato, Pinocho abandona el camino a la escuela y se sube al carro del teatro de marionetas de STRÓMBOLI.

SECUENCIA 4: BUSCAS (ADAPTACIÓN Y TENTACIÓN)

INT. TEATRO Y CARRO - NOCHE

Cuando Strómboli lo encierra en una jaula para ganar dinero con él, Pinocho aprende el engaño del espectáculo. Al mentirle al Hada Azul sobre cómo llegó allí, su nariz crece sin parar.

PINOCHO
(avergonzado)
Prometo que no volveré a decir mentiras.

SECUENCIA 5: ENCUENTRAS (DESCUBRIMIENTO)

EXT. ISLA DE LOS JUEGOS - NOCHE

Pinocho cae en una segunda tentación creyendo que encontró la libertad total sin reglas, hasta descubrir con horror que los niños se transforman en burros y se pierden para siempre.

SECUENCIA 6: PAGAS (CONSECUENCIAS)

INT. VIENTRE DE LA BALLENA - NOCHE

Al regresar al taller vacío, Pinocho se entera de que Geppetto fue tragado por la ballena Monstruo mientras lo buscaba. Decide lanzarse al fondo del mar y arriesgar su vida para rescatar a su padre.

GEPPETTO
Hijo, no debiste venir… es demasiado peligroso.

PINOCHO
¡No voy a dejarte aquí, papá!

CORTE A:

ACTO 3: EL CAMBIO

SECUENCIA 7: REGRESAS (RETORNO)

EXT. ORILLA DEL MAR - AMANECER

Pinocho logra sacar a Geppetto del mar embravecido y lo arrastra sano y salvo hasta la playa, agotando hasta el último aliento y sacrificándose por él.

SECUENCIA 8: CAMBIAS (TRANSFORMACIÓN)

INT. TALLER DE GEPPETTO - DÍA

Conmovida por su sacrificio sincero, el Hada Azul cumple su promesa. Pinocho despierta convertido en un niño de verdad, maduro y digno de confianza.

FUNDIDO A NEGRO:
`;

const FIVE_ACTS_ROMEO_JULIET = `ACTO 1: EXPOSICIÓN

SECUENCIA 1: EL ODIO ANTIGUO Y EL ENCUENTRO

EXT. PLAZA DE VERONA - DÍA

Las familias rivales CAPULETO y MONTECO se enfrentan a espada en plena plaza. El príncipe advierte que la próxima pelea se pagará con la muerte.

SECUENCIA 2: EL BAILE DE MÁSCARAS

INT. PALACIO DE LOS CAPULETO - NOCHE

ROMEO entra disfrazado con sus amigos y queda cautivado al instante por JULIETA. Se besan antes de descubrir que sus apellidos los convierten en enemigos mortales.

ROMEO
¿Mi corazón ha amado hasta hoy? ¡Nunca había visto verdadera belleza!

CORTE A:

ACTO 2: ACCIÓN ASCENDENTE

SECUENCIA 3: EL BALCÓN

EXT. JARDÍN DE LOS CAPULETO - NOCHE

Desde el jardín, Romeo escucha a Julieta confesar su amor al viento. Deciden desafiar la rivalidad de sus familias y casarse en secreto.

JULIETA
¿Qué hay en un nombre? Lo que llamamos rosa olería igual con cualquier otro nombre.

SECUENCIA 4: LA BODA SECRETA

INT. CELDA DE FRAY LORENZO - DÍA

Fray Lorenzo los casa esperando que su amor ponga fin a décadas de sangre entre ambas casas.

CORTE A:

ACTO 3: CLÍMAX

SECUENCIA 5: DUELO EN LA PLAZA

EXT. PLAZA DE VERONA - DÍA

TEOBALDO hiere mortalmente a MERCUCIO, el mejor amigo de Romeo. Cegado por la ira, Romeo mata a Teobaldo y es desterrado para siempre de Verona.

ROMEO
¡Ay, soy un juguete de la fortuna!

CORTE A:

ACTO 4: ACCIÓN DESCENDENTE

SECUENCIA 6: LA POCIÓN Y EL MENSAJE PERDIDO

INT. DORMITORIO DE JULIETA - NOCHE

Obligada a casarse con el conde Paris, Julieta bebe una poción de Fray Lorenzo que simula la muerte durante cuarenta y dos horas. La carta que explica el plan nunca llega a manos de Romeo.

SECUENCIA 7: LA NOTICIA FATAL

EXT. CALLE DE MANTUA - DÍA

Romeo recibe únicamente la noticia del funeral de Julieta. Desesperado, compra un veneno rápido y regresa a Verona en plena noche.

CORTE A:

ACTO 5: DESENLACE

SECUENCIA 8: LA CRIPTA

INT. TUMBA DE LOS CAPULETO - NOCHE

Creyendo muerta a su esposa, Romeo bebe el veneno junto a su cuerpo. Instantes después, Julieta despierta, descubre lo ocurrido y se quita la vida con su daga.

JULIETA
¿No quedó ni una gota amiga en esa copa?

SECUENCIA 9: RECONCILIACIÓN EN LA TRAGEDIA

EXT. ENTRADA DE LA CRIPTA - AMANECER

Ante los cuerpos de sus hijos, los patriarcas Monteco y Capuleto entienden el precio absurdo del rencor y sellan por fin una paz tardía.

PRÍNCIPE
Una paz sombría trae esta mañana.

FUNDIDO A NEGRO:
`;

export const SCRIPT_TEMPLATES: readonly ScriptTemplate[] = [
  {
    id: 'hero-journey',
    defaultTitle: 'Shrek',
    storyExample: 'Shrek',
    actsCount: 3,
    beatsCount: 12,
    content: WELCOME_TEMPLATE,
    storySections: {
      Logline:
        'Un ogro solitario emprende una misión para rescatar a una princesa y recuperar su pantano, pero termina descubriendo el amor verdadero y aceptando quién es.',
      Sinopsis:
        'Cuando Lord Farquaad destierra a todas las criaturas de cuento al pantano de Shrek, el ogro hace un trato con él: rescatar a la princesa Fiona de una torre custodiada por un dragón. En el camino, junto al parlanchín Burro, Shrek deja caer sus muros y se enamora de Fiona, hasta que un malentendido los separa y lo obliga a enfrentarse a la boda real para revelar la verdad.',
    },
    accentClass: 'from-emerald-600/20 to-teal-700/10 border-emerald-500/25',
    beatsPreview: [
      'Mundo ordinario',
      'Llamada a la aventura',
      'Rechazo de la llamada',
      'Encuentro con el mentor',
      'Cruce del primer umbral',
      'Pruebas, aliados y enemigos',
      'Acercamiento a la caverna',
      'La odisea',
      'La recompensa',
      'El camino de regreso',
      'La resurrección',
      'Retorno con el elixir',
    ],
  },
  {
    id: 'heroine-journey',
    defaultTitle: 'Mulán',
    storyExample: 'Mulán',
    actsCount: 3,
    beatsCount: 10,
    content: HEROINE_JOURNEY_MULAN,
    storySections: {
      Logline:
        'Una joven se disfraza de hombre para salvar a su padre de la guerra y descubre que su verdadera fuerza nace cuando integra quién es sin esconderse.',
      Sinopsis:
        'Ante la llamada imperial a las armas, Mulán toma el lugar de su padre herido fingiendo ser el soldado Ping. Tras superar el entrenamiento y salvar al ejército con su ingenio, es descubierta y abandonada. En su momento más bajo, deja de buscar aprobación externa, acepta su identidad completa y regresa a la Ciudad Imperial para salvar al emperador y reconciliar el honor familiar con su propia voz.',
    },
    accentClass: 'from-rose-600/20 to-amber-600/10 border-rose-500/25',
    beatsPreview: [
      'Separación de lo femenino',
      'Identificación con lo masculino',
      'El camino de pruebas',
      'La ilusión del éxito',
      'Aridez espiritual',
      'Descenso a la diosa',
      'Reconexión con lo femenino',
      'Sanación madre-hija',
      'Sanación del hombre interior',
      'Integración final',
    ],
  },
  {
    id: 'three-acts',
    defaultTitle: 'Buscando a Nemo',
    storyExample: 'Buscando a Nemo',
    actsCount: 3,
    beatsCount: 9,
    content: THREE_ACTS_NEMO,
    storySections: {
      Logline:
        'Un pez payaso paralizado por el miedo cruza todo el océano junto a una compañera olvidadiza para rescatar a su hijo y aprender a dejarlo crecer.',
      Sinopsis:
        'Tras ser capturado por un buzo cerca del arrecife, el pequeño Nemo termina en la pecera de un dentista en Sídney. Su sobreprotector padre, Marlín, emprende una odisea oceánica acompañado por Dory. Entre tiburones, medusas y tortugas marinas, Marlín entiende que proteger no es encerrar, mientras Nemo aprende a confiar en su propio coraje para volver a casa.',
    },
    accentClass: 'from-sky-600/20 to-blue-700/10 border-sky-500/25',
    beatsPreview: [
      'Mundo cotidiano',
      'Incidente incitador',
      'Primer punto de giro',
      'Obstáculos (primera mitad)',
      'Punto medio',
      'Crisis (segunda mitad)',
      'Segundo punto de giro',
      'Clímax',
      'Resolución',
    ],
  },
  {
    id: 'save-the-cat',
    defaultTitle: 'El Rey León',
    storyExample: 'El Rey León',
    actsCount: 3,
    beatsCount: 14,
    content: SAVE_THE_CAT_LION_KING,
    storySections: {
      Logline:
        'Exiliado tras la muerte de su padre, un joven león debe superar la culpa y regresar a reclamar su trono para salvar a su reino.',
      Sinopsis:
        'Engañado por su ambicioso tío Scar, el cachorro Simba huye creyéndose culpable de la muerte del rey Mufasa. Crece lejos de su pasado junto a Timón y Pumba hasta que su amiga Nala y la visión de su padre le recuerdan quién es. Simba regresa a una Roca del Rey devastada para descubrir la verdad y restaurar el ciclo de la vida.',
    },
    accentClass: 'from-amber-600/20 to-orange-700/10 border-amber-500/25',
    beatsPreview: [
      'Imagen de apertura',
      'Planteamiento',
      'Detonante',
      'Debate',
      'Paso al acto 2',
      'Trama B',
      'Juegos y promesas',
      'Punto medio',
      'Los malos acechan',
      'Todo está perdido',
      'Noche oscura del alma',
      'Paso al acto 3',
      'Final',
      'Imagen final',
    ],
  },
  {
    id: 'story-circle',
    defaultTitle: 'Pinocho',
    storyExample: 'Pinocho',
    actsCount: 3,
    beatsCount: 8,
    content: STORY_CIRCLE_PINOCCHIO,
    storySections: {
      Logline:
        'Una marioneta de madera que sueña con ser un niño real aprende, a base de tentaciones y sacrificios, qué significa actuar con verdad y valentía.',
      Sinopsis:
        'Cobrado a la vida por el Hada Azul, Pinocho abandona la seguridad del taller de Geppetto y cae en engaños que ponen a prueba su conciencia. Tras vivir el peligro en la Isla de los Juegos y rescatar a su padre del interior de la ballena Monstruo, demuestra una generosidad auténtica que completa su transformación en un niño de verdad.',
    },
    accentClass: 'from-violet-600/20 to-indigo-700/10 border-violet-500/25',
    beatsPreview: [
      '1. Tú (zona de confort)',
      '2. Necesitas (deseo)',
      '3. Vas (cruce)',
      '4. Buscas (tentación)',
      '5. Encuentras',
      '6. Pagas (consecuencias)',
      '7. Regresas',
      '8. Cambias',
    ],
  },
  {
    id: 'five-acts',
    defaultTitle: 'Romeo y Julieta',
    storyExample: 'Romeo y Julieta',
    actsCount: 5,
    beatsCount: 9,
    content: FIVE_ACTS_ROMEO_JULIET,
    storySections: {
      Logline:
        'Dos jóvenes de familias enfrentadas se aman en secreto, desatando una cadena de decisiones que culmina en tragedia y en la paz tardía de Verona.',
      Sinopsis:
        'En medio del odio ancestral entre los Monteco y los Capuleto, Romeo y Julieta se enamoran durante un baile y se casan en secreto. La muerte de Mercucio y Teobaldo lleva al destierro de Romeo; un plan desesperado con una poción somnífera y un mensaje extraviado precipitan un desenlace trágico que obliga por fin a ambas familias a reconciliarse.',
    },
    accentClass: 'from-purple-600/20 to-rose-700/10 border-purple-500/25',
    beatsPreview: [
      'Acto 1: Exposición',
      'Acto 2: Acción ascendente',
      'Acto 3: Clímax',
      'Acto 4: Acción descendente',
      'Acto 5: Desenlace',
    ],
  },
  {
    id: 'blank',
    defaultTitle: '',
    storyExample: '',
    actsCount: 0,
    beatsCount: 0,
    content: '',
    storySections: {},
    accentClass: 'from-neutral-500/15 to-neutral-600/5 border-neutral-400/25',
    beatsPreview: [],
  },
];

export function getTemplateById(id: TemplateId): ScriptTemplate {
  return SCRIPT_TEMPLATES.find((t) => t.id === id) ?? SCRIPT_TEMPLATES[SCRIPT_TEMPLATES.length - 1];
}
