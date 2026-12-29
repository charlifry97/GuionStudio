// El trabajo que acompaña al guion de cada plantilla: historia, fichas de escena, personajes y
// modelos actanciales. Las escenas van en el orden del guion.
import type { Role, StorySectionKey } from '../types/guion';
import type { TemplateId } from './scriptTemplates';

type Roles = Record<Role, string[]>;
/** Resumen, función en la estructura, quién está sin hablar y qué papeles cambian en cada modelo */
type Scene = [summary: string, purpose: string, cast?: string[], ...changes: Partial<Roles>[]];

export interface TemplateWork {
  story: Partial<Record<StorySectionKey, string>>;
  /** Nombre, quiere, necesita, notas */
  people: [name: string, wants: string, needs: string, notes: string][];
  /** En los papeles, un nombre de `people` es ese personaje; lo demás, una idea */
  models: { name: string; roles: Roles }[];
  scenes: Scene[];
}

const roles = (sender: string[], object: string[], receiver: string[], helper: string[], subject: string[], opponent: string[]): Roles => ({
  sender, object, receiver, helper, subject, opponent,
});

export const TEMPLATE_WORK: Partial<Record<TemplateId, TemplateWork>> = {
  'hero-journey': {
    story: {
      Storyline:
        'Un ogro que solo quiere estar solo acepta rescatar a una princesa para recuperar su pantano. El viaje le da un amigo y un amor, un malentendido se los quita, y tiene que volver a por ellos para descubrir que ya no quiere un refugio, sino un hogar.',
      Argumento: `Shrek vive apartado en su pantano y ahuyenta a cualquiera que se acerque. Su calma se rompe cuando Lord Farquaad destierra a las criaturas de cuento y todas acaban acampadas ante su puerta. Al principio espera a que se marchen solas; después, empujado por Burro, sale hacia Duloc para reclamar lo suyo.

En Duloc derrota a los caballeros del torneo y Farquaad le propone un trato: si le trae a la princesa Fiona, encerrada en una torre que guarda una dragona, le devolverá el pantano vacío. Shrek acepta por interés. Por el camino, Burro insiste en ver qué hay debajo de tantas capas.

Rescatan a Fiona, que esperaba a un príncipe y no a un ogro. En el viaje de regreso los dos descubren cuánto se parecen y se enamoran. Una noche Shrek oye a Fiona hablar de «una bestia horrible» y cree que se refiere a él. Ella hablaba de sí misma y de la maldición que oculta.

Dolido, Shrek entrega a Fiona y recupera su pantano, pero la soledad que tanto defendía ya no le sirve. Burro le planta cara y le cuenta la verdad. Shrek interrumpe la boda, declara su amor y la Dragona acaba con Farquaad. Con el beso, Fiona conserva para siempre su forma de ogresa. El pantano, antes una fortaleza, se convierte en la casa de todos.`,
    },
    people: [
      ['SHREK', 'Recuperar su pantano y que lo dejen en paz.', 'Dejarse conocer: aceptar que merece compañía y amor.', 'Ataca antes de que lo rechacen. Los carteles de «CUIDADO: OGRO» son su coraza; al final ya no los necesita.'],
      ['BURRO', 'Tener un amigo y un sitio donde quedarse.', 'Que alguien lo elija de verdad, no que solo lo soporte.', 'Hace de mentor sin parecerlo: habla demasiado, pero dice lo que Shrek no quiere oír.'],
      ['FIONA', 'Romper su maldición con el beso de un príncipe.', 'Quererse como es, sin esconder su otra forma.', 'Es el espejo de Shrek: los dos creen que nadie puede querer a un monstruo.'],
      ['LORD FARQUAAD', 'Casarse con una princesa para ser rey.', 'Nada que esté dispuesto a ver: confunde poder con valor.', 'Quiere un reino perfecto y destierra todo lo que no encaja en él.'],
      ['DRAGONA', 'Guardar la torre.', 'Compañía, igual que los demás.', 'Empieza como guardiana del umbral y termina como aliada decisiva. No habla.'],
    ],
    models: [
      { name: 'Shrek: recuperar el pantano', roles: roles(['LORD FARQUAAD', 'su deseo de estar solo'], ['el pantano vacío'], ['SHREK'], ['BURRO'], ['SHREK'], ['LORD FARQUAAD', 'DRAGONA']) },
      { name: 'Fiona: romper la maldición', roles: roles(['la maldición'], ['el beso de amor verdadero'], ['FIONA'], ['SHREK', 'BURRO'], ['FIONA'], ['LORD FARQUAAD', 'la vergüenza de su secreto']) },
    ],
    scenes: [
      ['Shrek disfruta de su pantano y espanta a una turba de aldeanos.', 'Mundo ordinario. Presenta la soledad como algo elegido.', [], { sender: ['su deseo de estar solo'], opponent: ['los aldeanos'], helper: [] }],
      ['Burro choca con Shrek y las criaturas desterradas invaden el pantano.', 'Llamada a la aventura. El problema de otros entra en su casa.', [], { opponent: ['LORD FARQUAAD', 'las criaturas de cuento'] }],
      ['Shrek se niega a marcharse; Burro le hace ver lo que le espera.', 'Rechazo de la llamada. Quedarse también tiene un precio.', [], { opponent: ['su propia terquedad'] }],
      ['Shrek parte hacia Duloc y Burro empieza a cuestionar su coraza.', 'Encuentro con el mentor, que aquí llega disfrazado de estorbo.', [], { opponent: ['su desconfianza'] }],
      ['Shrek gana el torneo y acepta rescatar a Fiona a cambio del pantano.', 'Cruce del primer umbral. El trato lo saca de su mundo.', [], { opponent: ['los caballeros de Duloc'] }],
      ['En el puente sobre la lava, Shrek explica que los ogros tienen capas.', 'Pruebas, aliados y enemigos. Primera grieta en su muro.', [], { opponent: ['el puente sobre la lava'] }],
      ['Burro distrae a la Dragona y Shrek saca a Fiona de la torre.', 'Acercamiento a la caverna. Fiona esperaba a otro.', ['BURRO', 'DRAGONA'], { opponent: ['DRAGONA'] }, { opponent: ['DRAGONA', 'su idea del príncipe'] }],
      ['Shrek y Fiona se enamoran, pero él oye media frase y se cree despreciado.', 'La odisea. La herida del protagonista vuelve a abrirse.', ['SHREK'], { object: ['el amor de Fiona'], helper: ['FIONA'], opponent: ['el malentendido'] }, { opponent: ['la vergüenza de su secreto'] }],
      ['Shrek entrega a Fiona y recibe las escrituras.', 'La recompensa: consigue lo que quería y le sabe a derrota.', ['FIONA'], { helper: [], opponent: ['su orgullo herido'] }, { helper: [], opponent: ['LORD FARQUAAD', 'el malentendido'] }],
      ['Solo en el pantano, Shrek escucha la verdad de boca de Burro.', 'El camino de regreso. Lo que quería ya no es lo que necesita.', [], { sender: ['BURRO'], object: ['el amor de Fiona'], opponent: ['su miedo a que lo rechacen'] }],
      ['Shrek interrumpe la boda; Fiona muestra su otra forma y el beso la fija.', 'La resurrección. Los dos se enseñan tal como son.', ['BURRO', 'LORD FARQUAAD', 'DRAGONA'], { sender: ['el amor'], object: ['el amor de Fiona'], receiver: ['SHREK', 'FIONA'], helper: ['BURRO', 'DRAGONA'], opponent: ['LORD FARQUAAD'] }, { helper: ['SHREK', 'DRAGONA'] }],
      ['El pantano es ahora la casa de todos y la pareja se va de luna de miel.', 'Retorno con el elixir. Imagen contraria a la primera escena.', ['FIONA'], { object: ['un hogar compartido'], receiver: ['SHREK', 'FIONA', 'BURRO'], helper: ['BURRO', 'FIONA'], opponent: [] }],
    ],
  },
  'heroine-journey': {
    story: {
      Storyline:
        'Para salvar a su padre, una joven que no encaja en lo que se espera de ella se hace pasar por soldado. Triunfa con un nombre falso, lo pierde todo cuando la descubren y vence de verdad cuando actúa como ella misma.',
      Argumento: `Mulán intenta agradar a la casamentera y a su familia, pero no se reconoce en el espejo. Cuando el emperador llama a filas a un hombre por hogar, su padre, herido, se dispone a morir en la guerra. Esa noche ella se corta el cabello, toma su armadura y ocupa su lugar.

En el campamento se hace llamar Ping. El capitán Shang la da por perdida, hasta que resuelve con ingenio la prueba que nadie supera por la fuerza. En el paso de montaña provoca la avalancha que sepulta al ejército de Shan Yu y se convierte en la heroína del regimiento.

La herida del combate revela que es una mujer. Shang le perdona la vida y la abandona en la nieve. Sin armadura ni aprobación de nadie, Mulán admite que no se marchó solo por su padre: también quería demostrar que valía algo. Entonces descubre que Shan Yu sigue vivo y va hacia la Ciudad Imperial.

Nadie la cree, así que idea su propio plan con sus amigos, disfrazados con sedas, y vence a Shan Yu con un abanico y su astucia. El emperador se inclina ante ella y le ofrece un puesto en el consejo; Mulán prefiere volver a casa. Su padre deja caer los honores para abrazarla. Ya no hay máscara.`,
    },
    people: [
      ['MULÁN', 'Salvar a su padre y honrar a su familia.', 'Valorarse sin depender de la aprobación de nadie.', 'Su arma es el ingenio, no la fuerza. El reflejo es su imagen: al principio no se reconoce en él.'],
      ['FA ZHOU', 'Cumplir con su deber aunque le cueste la vida.', 'Decirle a su hija que la quiere tal como es.', 'Habla de honor porque no sabe hablar de cariño. En la última escena lo consigue.'],
      ['SHANG', 'Formar un ejército digno y estar a la altura del mando.', 'Reconocer el valor aunque no venga como esperaba.', 'Pasa del rechazo al respeto: es la mirada de la norma que cambia.'],
      ['MUSHU', 'Que lo tomen en serio como guardián.', 'Ayudar a Mulán por ella, no por su propio prestigio.', 'Aporta el humor y celebra el éxito antes de tiempo.'],
      ['EMPERADOR', 'Proteger al pueblo.', 'Reconocer a quien lo ha salvado.', 'Pone en marcha la historia con el reclutamiento y la cierra al inclinarse.'],
      ['SHAN YU', 'Conquistar la Ciudad Imperial.', 'No cambia: representa la fuerza sin escucha.', 'Antagonista. Apenas necesita hablar.'],
    ],
    models: [
      { name: 'Mulán: salvar a su padre', roles: roles(['EMPERADOR', 'el amor por su padre'], ['salvar a su padre'], ['FA ZHOU', 'la familia Fa'], ['MUSHU', 'su ingenio'], ['MULÁN'], ['SHAN YU', 'la norma']) },
      { name: 'Mulán: saber quién es', roles: roles(['su reflejo'], ['ser ella misma'], ['MULÁN'], ['su ingenio', 'sus amigos'], ['MULÁN'], ['la máscara', 'la mirada de los demás']) },
    ],
    scenes: [
      ['Mulán se arregla para la casamentera y no se reconoce en el reflejo.', 'Separación de lo femenino. La máscara impuesta.', [], { sender: ['la tradición'], object: ['honrar a su familia'], helper: [], opponent: ['la norma'] }, { helper: [] }],
      ['Mulán toma la armadura y ocupa el lugar de su padre.', 'Identificación con lo masculino. Cambia una máscara por otra.', ['FA ZHOU'], { helper: ['la armadura'], opponent: ['la norma'] }, { helper: ['la armadura'] }],
      ['Como Ping, fracasa en el entrenamiento hasta que usa el ingenio.', 'El camino de pruebas. Descubre su forma propia de resolver.', ['MULÁN'], { opponent: ['SHANG', 'el agotamiento'] }],
      ['Provoca la avalancha y salva al regimiento.', 'La ilusión del éxito: la celebran con un nombre que no es el suyo.', ['MULÁN', 'SHAN YU', 'SHANG'], { opponent: ['SHAN YU'] }, { opponent: ['el nombre de Ping'] }],
      ['La herida la delata; Shang le perdona la vida y la abandona.', 'Aridez espiritual. El éxito prestado se deshace.', ['MULÁN'], { helper: [], opponent: ['SHANG', 'la norma'] }, { helper: [], opponent: ['SHANG', 'la mirada de los demás'] }],
      ['Sola en la nieve, admite por qué se marchó de verdad.', 'Descenso a la diosa. La verdad aparece cuando no queda nada que fingir.', ['SHAN YU'], { object: ['avisar a la Ciudad Imperial'], receiver: ['el pueblo'], helper: ['su sinceridad'], opponent: ['SHAN YU'] }, { helper: ['su sinceridad'], opponent: ['la vergüenza'] }],
      ['Nadie la escucha, así que organiza su propio plan con sus amigos.', 'Reconexión con lo femenino. Lo que ocultaba es ahora su recurso.', ['EMPERADOR'], { object: ['salvar al emperador'], receiver: ['el pueblo'], helper: ['sus amigos', 'su ingenio'] }],
      ['Vence a Shan Yu con un abanico y los cohetes de Mushu.', 'Sanación de la herida. Gana a su manera, no con la espada pesada.', ['MULÁN', 'SHAN YU', 'MUSHU'], { object: ['salvar al emperador'], receiver: ['el pueblo'], opponent: ['SHAN YU'] }, { opponent: ['SHAN YU'] }],
      ['El emperador se inclina ante ella y Shang reconoce su valor.', 'Sanación del hombre interior. La autoridad la reconoce, pero ya no lo necesita.', ['MULÁN', 'SHANG'], { object: ['volver a casa'], receiver: ['MULÁN'], helper: ['EMPERADOR', 'SHANG'], opponent: [] }, { helper: ['EMPERADOR', 'SHANG'], opponent: [] }],
      ['Su padre suelta los honores para abrazarla.', 'Integración. Fuerza y ternura conviven en la misma persona.', [], { object: ['volver a casa'], receiver: ['MULÁN', 'FA ZHOU'], helper: ['FA ZHOU'], opponent: [] }, { helper: ['FA ZHOU'], opponent: [] }],
    ],
  },
  'three-acts': {
    story: {
      Storyline:
        'Un padre aterrado por todo pierde a su hijo y tiene que cruzar el océano que siempre ha evitado. Para recuperarlo no basta con encontrarlo: tiene que aprender a confiar en él.',
      Argumento: `Marlín perdió a casi toda su familia y desde entonces vigila cada movimiento de Nemo, su único hijo. El primer día de escuela, sus gritos lo avergüenzan ante los compañeros. Nemo nada hasta un bote para demostrar que puede, y un buzo se lo lleva.

Marlín abandona el arrecife y se topa con Dory, que lo olvida casi todo menos las ganas de seguir. Juntos escapan de los tiburones, de un pez linterna y de las medusas. Con las tortugas de Crush, Marlín escucha por primera vez que criar también es soltar. Mientras, la noticia de su viaje llega hasta Sídney y Nemo, en la pecera de un dentista, gana confianza y prepara la fuga.

En la bahía, Marlín ve a Nemo inmóvil en una bolsa y lo da por muerto. Se despide de Dory y se marcha vencido. Pero Nemo ha escapado por el desagüe; Dory lo encuentra, recuerda su misión y reúne a padre e hijo.

Una red atrapa a Dory con un cardumen entero. Nemo sabe cómo liberarlos y pide que lo deje intentarlo. Marlín, que nunca había confiado, le dice que sí. Todos nadan hacia abajo y la red se rompe. De vuelta en el arrecife, Marlín despide a Nemo en la escuela con una sonrisa.`,
    },
    people: [
      ['MARLÍN', 'Encontrar a Nemo y llevarlo a casa.', 'Confiar en su hijo y perder el miedo a que viva.', 'Su arco va de «quédate cerca» a «ve y vive tu aventura».'],
      ['NEMO', 'Demostrar que puede valerse por sí mismo.', 'Creer en su propia fuerza sin tener que desafiar a su padre.', 'Tiene su propia trama en la pecera, paralela a la de Marlín.'],
      ['DORY', 'Ayudar, y no quedarse sola.', 'Alguien que confíe en ella pese a sus olvidos.', 'Hace lo contrario que Marlín: avanza sin saber qué viene.'],
      ['CRUSH', 'Disfrutar de la corriente con los suyos.', 'No cambia: ya vive lo que Marlín tiene que aprender.', 'Modelo de padre que sabe soltar. Dice el tema de la película en el punto medio.'],
    ],
    models: [
      { name: 'Marlín: encontrar a Nemo', roles: roles(['el amor de padre'], ['NEMO'], ['MARLÍN', 'NEMO'], ['DORY', 'CRUSH'], ['MARLÍN'], ['el océano', 'su propio miedo']) },
      { name: 'Nemo: valerse por sí mismo', roles: roles(['su deseo de crecer'], ['la libertad'], ['NEMO'], ['los peces de la pecera'], ['NEMO'], ['MARLÍN', 'el dentista']) },
    ],
    scenes: [
      ['Marlín revisa cada rincón antes del primer día de escuela de Nemo.', 'Mundo cotidiano. El defecto del protagonista en una sola acción.', [], { object: ['que a Nemo no le pase nada'], helper: ['la anémona'] }, { helper: [], opponent: ['MARLÍN'] }],
      ['Nemo desafía a su padre y un buzo se lo lleva.', 'Incidente incitador. El miedo de Marlín provoca lo que quería evitar.', ['NEMO'], { helper: [], opponent: ['el buzo'] }, { helper: [], opponent: ['MARLÍN', 'el buzo'] }],
      ['Marlín deja el arrecife y conoce a Dory.', 'Primer punto de giro. Entra en el mundo que siempre evitó.', ['MARLÍN', 'DORY'], { helper: ['DORY'], opponent: ['su propio miedo'] }],
      ['Tiburones, abismo y medusas: Marlín empieza a necesitar a Dory.', 'Primera mitad del segundo acto. Obstáculos que obligan a cooperar.', ['MARLÍN'], { helper: ['DORY'], opponent: ['los tiburones', 'las medusas', 'su propio miedo'] }],
      ['Crush le enseña que hay que saber soltar a los hijos.', 'Punto medio. La búsqueda exterior se vuelve también interior.', ['MARLÍN', 'DORY'], { helper: ['CRUSH', 'DORY'], opponent: ['su propio miedo'] }],
      ['Nemo prepara la fuga; Marlín lo ve inmóvil y lo cree muerto.', 'Crisis. El protagonista se rinde por una apariencia.', ['NEMO', 'DORY'], { helper: ['DORY'], opponent: ['la apariencia de la muerte'] }, { opponent: ['el dentista'] }],
      ['Nemo escapa y Dory recuerda: padre e hijo se reencuentran.', 'Segundo punto de giro. La memoria de Dory, su punto débil, lo salva todo.', ['MARLÍN', 'NEMO', 'DORY'], { helper: ['DORY'], opponent: ['la desesperanza'] }, { helper: ['DORY'], opponent: ['el dentista'] }],
      ['Nemo entra en la red para salvar a Dory y Marlín confía en él.', 'Clímax. Repite la situación del principio con la decisión contraria.', ['DORY'], { sender: ['NEMO'], object: ['salvar a Dory'], receiver: ['DORY', 'el cardumen'], helper: ['NEMO', 'el cardumen'], opponent: ['la red', 'su propio miedo'] }, { object: ['salvar a Dory'], receiver: ['DORY', 'el cardumen'], helper: ['MARLÍN', 'el cardumen'], opponent: ['la red'] }],
      ['Marlín despide a Nemo en la escuela, tranquilo.', 'Resolución. El mismo lugar del comienzo con un padre distinto.', ['NEMO'], { object: ['que Nemo viva su vida'], receiver: ['NEMO'], opponent: [] }, { helper: ['MARLÍN'], opponent: [] }],
    ],
  },
  'save-the-cat': {
    story: {
      Storyline:
        'Un príncipe se cree culpable de la muerte de su padre y huye de quien es. Años después, el reino que abandonó se muere, y tiene que mirar su pasado de frente para ocupar su lugar.',
      Argumento: `Simba nace para ser rey y está impaciente por serlo. Su padre, Mufasa, le enseña a respetar el ciclo de la vida; su tío Scar, que ambiciona el trono, lo empuja al peligro. Tras el susto del cementerio de elefantes, Mufasa le habla de los reyes que velan desde las estrellas.

Scar provoca una estampida. Mufasa salva a su hijo y muere traicionado por su hermano, que convence al cachorro de que la culpa es suya. Simba huye. Timón y Pumba lo recogen y crece con ellos sin responsabilidades ni pasado.

El reencuentro con Nala lo enamora y lo sacude: bajo el mandato de Scar, el reino pasa hambre. Simba se niega a volver y no confiesa por qué. A solas, se siente indigno de su nombre. Rafiki lo lleva hasta un estanque donde ve en su reflejo a Mufasa, y oye su voz: «Recuerda quién eres».

Simba regresa a la Roca del Rey. Entre las llamas, Scar lo arrincona y le confiesa que él mató a Mufasa. Libre por fin de la culpa, Simba lo derrota y expulsa a las hienas. La lluvia apaga el fuego, la sabana vuelve a florecer y Rafiki presenta a un nuevo cachorro.`,
    },
    people: [
      ['SIMBA', 'Olvidar lo que pasó y vivir sin cargas.', 'Perdonarse y aceptar quién es.', 'De niño quiere el poder sin la responsabilidad; de adulto huye de las dos cosas.'],
      ['MUFASA', 'Preparar a su hijo para reinar.', 'Que Simba entienda que ser rey es servir.', 'Sigue presente después de morir: es la voz que lo devuelve a sí mismo.'],
      ['SCAR', 'Ser rey a cualquier precio.', 'No cambia: quiere el trono, no el reino.', 'Su arma es la palabra: gobierna la culpa de Simba. No tiene diálogo en esta versión.'],
      ['NALA', 'Salvar a su gente del hambre.', 'Que Simba vuelva a ser quien era.', 'Trama B: el amor trae también la obligación.'],
      ['TIMÓN', 'Vivir sin problemas.', 'Comprometerse con alguien.', 'Su filosofía cura a Simba al principio y lo estanca después.'],
      ['PUMBA', 'Comer, descansar y tener amigos.', 'Que lo acepten como es.', 'Siempre junto a Timón; él decide salvar al cachorro.'],
      ['RAFIKI', 'Mantener vivo el ciclo del reino.', 'No cambia: es el sabio que ve antes que los demás.', 'Abre y cierra la película al presentar al cachorro.'],
    ],
    models: [
      { name: 'Simba: ocupar su lugar', roles: roles(['MUFASA'], ['el trono y el reino'], ['el reino'], ['NALA', 'RAFIKI', 'TIMÓN', 'PUMBA'], ['SIMBA'], ['SCAR', 'la culpa']) },
      { name: 'Scar: quedarse con el trono', roles: roles(['la envidia'], ['el trono'], ['SCAR'], ['las hienas', 'la mentira'], ['SCAR'], ['MUFASA', 'SIMBA']) },
    ],
    scenes: [
      ['Presentan a Simba ante todos los animales.', 'Imagen de apertura y tema: el ciclo de la vida.', ['SIMBA', 'RAFIKI'], { helper: ['MUFASA', 'RAFIKI'], opponent: [] }],
      ['Simba sueña con ser rey mientras Scar envidia su lugar.', 'Planteamiento. Quiere el trono sin saber lo que cuesta.', ['SIMBA', 'NALA', 'SCAR'], { helper: ['NALA'], opponent: ['SCAR', 'su impaciencia'] }],
      ['Simba y Nala caen en la trampa de las hienas y Mufasa los salva.', 'Detonante. Scar mueve los hilos por primera vez.', ['SIMBA', 'NALA', 'MUFASA', 'SCAR'], { object: ['demostrar que es valiente'], receiver: ['SIMBA'], helper: ['MUFASA'], opponent: ['SCAR', 'las hienas'] }, { opponent: ['MUFASA'] }],
      ['Mufasa le habla del valor y de los reyes de las estrellas.', 'Debate. Siembra la promesa que se cobrará en la noche oscura.', [], { helper: ['MUFASA'], opponent: ['su idea del valor'] }],
      ['Mufasa muere en la estampida y Simba huye creyéndose culpable.', 'Paso al segundo acto. La mentira de Scar decide su vida.', ['MUFASA', 'SIMBA', 'SCAR'], { object: ['huir de lo ocurrido'], receiver: ['SIMBA'], sender: ['la culpa'], helper: [], opponent: ['SCAR'] }],
      ['Timón y Pumba lo rescatan y le enseñan a olvidar.', 'Trama B. Una familia nueva con una idea opuesta a la de su padre.', ['SIMBA', 'PUMBA'], { sender: ['TIMÓN'], object: ['olvidar el pasado'], receiver: ['SIMBA'], helper: ['TIMÓN', 'PUMBA'], opponent: ['la culpa'] }],
      ['Simba crece libre y sin responsabilidades.', 'Juegos y promesas. La vida que se ha prometido a sí mismo.', ['SIMBA', 'TIMÓN', 'PUMBA'], { sender: ['TIMÓN'], object: ['olvidar el pasado'], receiver: ['SIMBA'], helper: ['TIMÓN', 'PUMBA'], opponent: ['la culpa'] }],
      ['Nala lo encuentra y le cuenta que el reino se muere.', 'Punto medio. El pasado lo alcanza cuando era feliz.', ['SIMBA', 'PUMBA'], { sender: ['NALA'], helper: ['NALA'], opponent: ['la culpa'] }],
      ['Simba discute con Nala y no se atreve a contar por qué.', 'Los malos acechan, y el peor va por dentro.', ['SIMBA', 'NALA'], { sender: ['NALA'], helper: ['NALA'], opponent: ['la culpa', 'el miedo a volver'] }],
      ['Solo ante las estrellas, se siente indigno de su nombre.', 'Todo está perdido. La promesa de su padre parece rota.', ['SIMBA'], { helper: [], opponent: ['la culpa'] }],
      ['Rafiki le muestra a Mufasa en su reflejo: «Recuerda quién eres».', 'Noche oscura del alma. La respuesta estaba en él.', ['SIMBA', 'RAFIKI', 'MUFASA'], { object: ['recordar quién es'], receiver: ['SIMBA'], helper: ['RAFIKI'], opponent: ['la culpa'] }],
      ['Simba corre de vuelta a la Roca del Rey.', 'Paso al tercer acto. Deja de huir.', ['SIMBA'], { helper: ['su memoria'], opponent: ['el miedo a volver'] }],
      ['Scar confiesa, Simba lo derrota y expulsa a las hienas.', 'Final. La verdad lo libera antes que la fuerza.', ['SCAR'], { helper: ['la verdad'], opponent: ['SCAR', 'las hienas'] }, { helper: ['las hienas'], opponent: ['SIMBA', 'la verdad'] }],
      ['La sabana florece y Rafiki presenta a un nuevo cachorro.', 'Imagen final. La misma imagen del principio, con Simba en el lugar de su padre.', ['SIMBA', 'NALA', 'RAFIKI'], { object: ['cuidar del reino'], helper: ['NALA', 'RAFIKI'], opponent: [] }],
    ],
  },
  'story-circle': {
    story: {
      Storyline:
        'Una marioneta puede convertirse en niño si aprende a ser valiente, sincera y generosa. Cada atajo que toma lo aleja de su padre, hasta que deja de pensar en su premio y arriesga la vida por él.',
      Argumento: `Geppetto talla una marioneta y desea que sea un niño de verdad. El Hada Azul le da vida con una condición: tendrá que aprender a ser valiente, sincero y generoso. Pepito Grillo se ofrece a ser su conciencia.

Camino de la escuela, el Zorro y el Gato lo convencen de que la fama es más rápida, y Pinocho acaba en el teatro de Strómboli, encerrado en una jaula. Cuando el Hada le pregunta qué ha pasado, miente, y la nariz lo delata. Promete no volver a hacerlo.

Vuelve a caer. En la Isla de los Juegos cree haber encontrado la libertad, hasta que ve a los niños convertirse en burros. Escapa y llega al taller, pero está vacío: Geppetto salió a buscarlo y una ballena se lo ha tragado.

Pinocho se lanza al fondo del mar. Dentro de la ballena encuentra a su padre y lo saca con vida hasta la orilla, aunque en ello se le va el último aliento. No lo ha hecho para ganar nada, y por eso el Hada Azul cumple su promesa: Pinocho despierta como un niño de verdad.`,
    },
    people: [
      ['PINOCHO', 'Ser un niño de verdad cuanto antes.', 'Aprender a ser sincero y a pensar en los demás.', 'Busca atajos. Cambia cuando actúa sin esperar recompensa.'],
      ['GEPPETTO', 'Tener un hijo.', 'Quererlo como es, de madera o no.', 'Su búsqueda lo lleva al vientre de la ballena: padre e hijo se buscan a la vez.'],
      ['PEPITO GRILLO', 'Guiar a Pinocho por el buen camino.', 'Que él aprenda a decidir sin que se lo digan.', 'Hace de conciencia; al final ya no hace falta.'],
      ['HADA AZUL', 'Que Pinocho se gane su deseo.', 'No cambia: pone la condición y la cumple.', 'Destinadora de la historia. No habla en esta versión.'],
      ['STRÓMBOLI', 'Ganar dinero con la marioneta.', 'No cambia: ve a Pinocho como una cosa.', 'Primera cara del engaño: la fama. Tampoco habla en esta versión.'],
    ],
    models: [
      { name: 'Pinocho: ser un niño de verdad', roles: roles(['HADA AZUL', 'el deseo de Geppetto'], ['ser un niño de verdad'], ['PINOCHO', 'GEPPETTO'], ['PEPITO GRILLO'], ['PINOCHO'], ['STRÓMBOLI', 'las tentaciones', 'la mentira']) },
      { name: 'Geppetto: tener un hijo', roles: roles(['la soledad'], ['PINOCHO'], ['GEPPETTO'], ['HADA AZUL'], ['GEPPETTO'], ['la ballena', 'las tentaciones']) },
    ],
    scenes: [
      ['Geppetto talla a Pinocho y el Hada Azul le da vida.', '1. Tú: el taller como lugar seguro y la condición del deseo.', ['GEPPETTO', 'PINOCHO', 'HADA AZUL'], { helper: ['HADA AZUL'], opponent: [] }, { opponent: [] }],
      ['Pepito Grillo acepta ser su conciencia antes de la escuela.', '2. Necesitas: el deseo, y lo que le falta para lograrlo.', ['PINOCHO'], { opponent: ['su inocencia'] }, { helper: ['PEPITO GRILLO'], opponent: ['la inocencia de Pinocho'] }],
      ['Pinocho deja el camino de la escuela y sube al carro de Strómboli.', '3. Vas: cruza el umbral por la puerta equivocada.', ['PINOCHO', 'STRÓMBOLI'], { sender: ['el Zorro y el Gato'], object: ['la fama'], receiver: ['PINOCHO'], opponent: ['las tentaciones'] }],
      ['Encerrado en una jaula, miente al Hada y le crece la nariz.', '4. Buscas: se adapta mal al mundo nuevo.', ['HADA AZUL', 'STRÓMBOLI'], { object: ['escapar de la jaula'], receiver: ['PINOCHO'], helper: ['HADA AZUL'], opponent: ['STRÓMBOLI', 'la mentira'] }],
      ['En la Isla de los Juegos ve a los niños convertirse en burros.', '5. Encuentras: tiene lo que quería y descubre qué era.', ['PINOCHO'], { object: ['la libertad sin reglas'], sender: ['las tentaciones'], receiver: ['PINOCHO'], helper: ['su propio espanto'], opponent: ['las tentaciones'] }],
      ['Pinocho entra en la ballena para rescatar a su padre.', '6. Pagas: por primera vez arriesga algo suyo.', [], { sender: ['el amor por su padre'], object: ['salvar a Geppetto'], receiver: ['GEPPETTO'], helper: ['su valor'], opponent: ['la ballena'] }, { object: ['que Pinocho se salve'], receiver: ['PINOCHO'], helper: ['PINOCHO'], opponent: ['la ballena'] }],
      ['Lleva a Geppetto hasta la orilla y se queda sin aliento.', '7. Regresas: vuelve con su padre y paga el precio.', ['PINOCHO', 'GEPPETTO'], { sender: ['el amor por su padre'], object: ['salvar a Geppetto'], receiver: ['GEPPETTO'], helper: ['su valor'], opponent: ['el mar'] }, { helper: ['PINOCHO'], opponent: ['el mar'] }],
      ['El Hada Azul cumple su promesa: Pinocho es un niño.', '8. Cambias: el mismo taller, otro Pinocho.', ['PINOCHO', 'GEPPETTO', 'HADA AZUL'], { helper: ['HADA AZUL', 'su generosidad'], opponent: [] }, { helper: ['HADA AZUL', 'PINOCHO'], opponent: [] }],
    ],
  },
  'five-acts': {
    story: {
      Storyline:
        'Dos jóvenes de familias enemigas se aman y se casan en secreto. Cada intento de proteger ese amor los acerca a la muerte, y solo ante sus cuerpos las familias entienden lo que ha costado su odio.',
      Argumento: `En Verona, los Monteco y los Capuleto se pelean en plena plaza y el príncipe amenaza de muerte a quien vuelva a hacerlo. Esa noche, Romeo entra enmascarado en el baile de los Capuleto, conoce a Julieta y los dos se enamoran antes de saber sus apellidos.

En el jardín se prometen amor pese a sus familias. Fray Lorenzo los casa en secreto con la esperanza de que esa unión acabe con el odio.

Pero Teobaldo hiere de muerte a Mercucio y Romeo, ciego de ira, mata a Teobaldo. Lo destierran de Verona. Todo lo que subía empieza a caer.

Obligada a casarse con Paris, Julieta toma una poción que la hace parecer muerta. La carta que explica el plan no llega. Romeo solo recibe la noticia del funeral, compra un veneno y vuelve a Verona de noche.

En la cripta bebe el veneno junto a ella. Julieta despierta, lo encuentra muerto y se quita la vida con su daga. Ante sus hijos, los dos patriarcas hacen por fin las paces.`,
    },
    people: [
      ['ROMEO', 'Vivir su amor con Julieta.', 'Detenerse antes de actuar.', 'Pasa de un extremo a otro en un instante: así ama, así mata y así muere.'],
      ['JULIETA', 'Elegir su propia vida junto a Romeo.', 'Que alguien de su casa la escuche.', 'Es quien piensa el amor y toma las decisiones más arriesgadas.'],
      ['PRÍNCIPE', 'Que haya paz en Verona.', 'Hacerse obedecer antes de que sea tarde.', 'Abre la obra con una amenaza y la cierra con un lamento.'],
      ['FRAY LORENZO', 'Reconciliar a las dos familias.', 'Decir la verdad en lugar de fiarlo todo a un plan.', 'Con buena intención, pone en marcha la tragedia. No habla en esta versión.'],
      ['TEOBALDO', 'Defender el honor de los Capuleto.', 'No cambia: es el odio heredado hecho persona.', 'Su muerte parte la historia en dos.'],
      ['MERCUCIO', 'Divertirse y defender a su amigo.', 'No tomarse la pelea como un juego.', 'Con él muere el tono ligero de la obra.'],
    ],
    models: [
      { name: 'Romeo y Julieta: vivir su amor', roles: roles(['el amor'], ['una vida juntos'], ['ROMEO', 'JULIETA'], ['FRAY LORENZO', 'MERCUCIO'], ['ROMEO', 'JULIETA'], ['TEOBALDO', 'el odio de las familias', 'el azar']) },
      { name: 'Fray Lorenzo: la paz de Verona', roles: roles(['el deseo de paz'], ['la paz entre las familias'], ['Verona'], ['ROMEO', 'JULIETA', 'PRÍNCIPE'], ['FRAY LORENZO'], ['TEOBALDO', 'el odio de las familias']) },
    ],
    scenes: [
      ['Las dos familias se pelean en la plaza y el príncipe amenaza con la muerte.', 'Exposición. El odio y su castigo quedan fijados.', ['PRÍNCIPE'], { helper: [], opponent: ['el odio de las familias'] }, { helper: ['PRÍNCIPE'], opponent: ['el odio de las familias'] }],
      ['Romeo y Julieta se enamoran en el baile antes de saber quiénes son.', 'Exposición. El conflicto toca por fin a dos personas.', ['JULIETA', 'MERCUCIO'], { helper: ['las máscaras'], opponent: ['sus apellidos'] }],
      ['En el jardín deciden casarse pese a sus familias.', 'Acción ascendente. Eligen el amor por encima del nombre.', ['ROMEO'], { helper: ['la noche'], opponent: ['sus apellidos'] }],
      ['Fray Lorenzo los casa en secreto.', 'Acción ascendente. El punto más alto de su esperanza.', ['ROMEO', 'JULIETA', 'FRAY LORENZO'], { helper: ['FRAY LORENZO'], opponent: ['el secreto'] }, { helper: ['ROMEO', 'JULIETA'], opponent: ['el secreto'] }],
      ['Muere Mercucio, Romeo mata a Teobaldo y lo destierran.', 'Clímax. A partir de aquí ya no se puede volver atrás.', ['MERCUCIO', 'TEOBALDO'], { sender: ['la venganza'], object: ['vengar a Mercucio'], receiver: ['MERCUCIO'], helper: [], subject: ['ROMEO'], opponent: ['TEOBALDO', 'su propia ira'] }, { helper: [], opponent: ['TEOBALDO', 'ROMEO'] }],
      ['Julieta toma la poción y la carta no llega a Romeo.', 'Acción descendente. El plan depende de un mensaje.', ['JULIETA'], { helper: ['FRAY LORENZO', 'la poción'], subject: ['JULIETA'], opponent: ['la boda con Paris', 'el azar'] }, { object: ['salvar el matrimonio'], receiver: ['JULIETA', 'ROMEO'], helper: ['JULIETA'], opponent: ['el azar'] }],
      ['Romeo solo recibe la noticia del funeral y compra veneno.', 'Acción descendente. Actúa con media verdad.', ['ROMEO'], { sender: ['la noticia falsa'], object: ['morir junto a Julieta'], receiver: ['ROMEO'], helper: ['el veneno'], subject: ['ROMEO'], opponent: ['el azar'] }],
      ['Romeo bebe el veneno; Julieta despierta y lo sigue.', 'Desenlace. Llegan tarde el uno al otro por unos instantes.', ['ROMEO'], { object: ['estar juntos en la muerte'], helper: ['el veneno', 'la daga'], opponent: ['el azar'] }],
      ['Ante sus hijos muertos, las dos familias hacen las paces.', 'Desenlace. Se cumple lo que Fray Lorenzo quería, al peor precio.', [], { object: ['que su amor no se olvide'], receiver: ['Verona'], helper: ['PRÍNCIPE'], opponent: [] }, { sender: ['el dolor'], opponent: [] }],
    ],
  },
};
