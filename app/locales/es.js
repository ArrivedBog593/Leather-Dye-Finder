// Spanish texts. To add a language, copy this file (e.g. fr.js), translate the
// values and register it in app/i18n.js. Values are plain strings with
// {placeholders}, or functions when the text depends on a number.

const dyes = (n) => (n === 1 ? '1 tinte' : `${n} tintes`);

export default {
  lang: 'es',
  name: 'Español',
  short: 'ES',

  dyes: {
    white: 'blanco',
    orange: 'naranja',
    magenta: 'magenta',
    light_blue: 'azul claro',
    yellow: 'amarillo',
    lime: 'verde lima',
    pink: 'rosa',
    gray: 'gris',
    light_gray: 'gris claro',
    cyan: 'cian',
    purple: 'morado',
    blue: 'azul',
    brown: 'café',
    green: 'verde',
    red: 'rojo',
    black: 'negro',
  },

  strings: {
    'app.documentTitle': 'Tintes para armadura de cuero · Minecraft Java',
    'app.description': 'Escribe un color y descubre qué tintes combinar con la armadura de cuero en Minecraft Java para obtenerlo.',
    'app.title': 'Tintes para armadura de cuero',
    'app.lead': 'Escribe un color y te digo qué tintes combinar con la armadura de cuero en la mesa de crafteo para obtenerlo.',
    'app.scope': 'Minecraft Java 1.21.1 a 26.3 · armadura de cuero, armadura de cuero para caballo y armadura de lobo',
    'lang.label': 'Idioma',

    'search.title': 'Buscar un color',
    'search.label': 'Color (hex o RGB)',
    'search.placeholder': '#A6352D o 166, 53, 45',
    'search.picker': 'Elegir un color',
    'search.submit': 'Buscar',
    'search.help': 'Ejemplos: #A6352D, A6352D, #A63, 166 53 45 o rgb(166, 53, 45).',
    'examples.label': 'Prueba:',
    'examples.oneStep': 'un crafteo',
    'examples.twoSteps': 'dos pasos',
    'examples.unreachable': 'inalcanzable',

    'error.empty': 'Escribe un color.',
    'error.invalid': 'No reconozco ese color. Usa un hex de 6 cifras (#A6352D) o tres números de 0 a 255 (166, 53, 45).',

    'status.loading': 'Preparando el buscador… (la primera vez tarda un momento)',
    'status.searching': 'Buscando recetas…',
    'status.error': ({ detail }) => `No se pudo usar el buscador en este navegador${detail ? `: ${detail}` : '.'}`,

    'compare.requested': 'Pedido',
    'compare.obtained': 'Resultado',

    'textures.title': 'Vista previa con las texturas del juego',
    'textures.lead': 'Elige el .jar de tu versión de Minecraft (por ejemplo %APPDATA%\\.minecraft\\versions\\1.21.1\\1.21.1.jar) o un paquete de recursos .zip para ver la armadura teñida como en el juego. El archivo se lee en tu navegador y no se sube a ningún sitio; solo se guardan las texturas de la armadura de cuero.',
    'textures.load': 'Cargar texturas de mi Minecraft',
    'textures.replace': 'Cargar otro archivo',
    'textures.clear': 'Borrar texturas',
    'textures.reading': ({ file }) => `Leyendo ${file}…`,
    'textures.loadedJar': ({ version, file }) => `Texturas de Minecraft ${version} (${file}).`,
    'textures.loadedPack': ({ file }) => `Texturas del paquete de recursos ${file}.`,
    'textures.layout.legacy': 'Armadura puesta con las rutas de 1.21.1.',
    'textures.layout.modern': 'Armadura puesta con las rutas de 1.21.2 o posterior.',
    'textures.layout.none': 'No trae texturas de armadura puesta.',
    'textures.notSaved': 'No se pudieron guardar en este navegador: tendrás que cargarlas otra vez en la próxima visita.',
    'textures.error.notZip': 'Ese archivo no es un .jar ni un .zip válido.',
    'textures.error.noTextures': 'No encontré texturas de armadura de cuero en ese archivo. Elige el .jar de tu versión (en la carpeta versions) o un paquete de recursos que las incluya.',
    'textures.error.unsupported': 'Este navegador no puede descomprimir el archivo. Prueba con uno actualizado.',
    'textures.error.other': ({ detail }) => `No se pudo leer el archivo: ${detail}`,

    'preview.label': 'Así se ve en el juego',
    'preview.icon': ({ piece, color }) => `${piece}, ${color}`,
    'preview.worn': 'Puesta · aproximada',
    'preview.wornLabel': ({ color }) => `Armadura de cuero puesta, vista de frente aproximada, ${color}`,
    'preview.wornHint': 'Vista plana de frente. En el mundo la luz y la sombra la oscurecen.',
    'piece.helmet': 'Gorro de cuero',
    'piece.chestplate': 'Túnica de cuero',
    'piece.leggings': 'Pantalones de cuero',
    'piece.boots': 'Botas de cuero',
    'piece.horse_armor': 'Armadura de cuero para caballo',

    'dyes.count': ({ count }) => dyes(count),
    'grid.inventory': 'Sin mesa: cabe en el inventario 2×2',
    'grid.table': 'Necesita mesa de crafteo',

    'delta.exact': 'exacto',
    'delta.value': 'ΔE {value} · {label}',
    'delta.imperceptible': 'imperceptible',
    'delta.barely': 'casi imperceptible',
    'delta.noticeable': 'se nota al compararlos',
    'delta.clear': 'claramente distinto',

    'tag.saves': ({ count }) => `Ahorra ${dyes(count)}`,
    'tag.cheaper': 'Más barata',
    'tag.precise': 'Más precisa',
    'precise.summary': ({ count, delta }) => `Ver la más precisa: ${dyes(count)} · ${delta}`,

    'step.single': 'Tiñe la pieza sin teñir con',
    'step.first': 'Paso 1 · tiñe la pieza sin teñir con',
    'step.second': 'Paso 2 · vuelve a teñir esa pieza con',
    'step.gives': 'Queda',

    'result.exact.title': 'Exacto en un crafteo',
    'result.exact.lead': ({ count }) => `Basta un crafteo con ${dyes(count)}.`,
    'option.exact': 'Receta exacta',
    'option.cheaper': 'Casi igual, con menos tintes',

    'result.twoStep.title': 'Exacto solo en 2 pasos',
    'result.twoStep.lead': 'Este color no sale exacto en un crafteo, pero sí tiñendo la pieza y volviéndola a teñir. Elige qué te conviene:',
    'option.twoStep': 'Exacto en 2 pasos',
    'option.oneStep': 'Lo más parecido en 1 crafteo',
    'verdict.saves': ({ saved, delta }) => `La opción de 1 crafteo ahorra ${dyes(saved)} y se diferencia en ${delta}.`,
    'verdict.twoStepCheaper': ({ delta }) => `La receta exacta de 2 pasos no gasta más tintes que la de 1 crafteo, que además se diferencia en ${delta}.`,
    'alternatives.summary': ({ count, total }) => `${count === 1 ? 'Otra receta' : `Otras ${count} recetas`} de 2 pasos con ${dyes(total)}`,

    'result.unreachable.title': 'Este color no se puede conseguir exacto',
    'result.unreachable.lead': 'Ni en un crafteo ni volviendo a teñir la pieza una vez. Estos son los colores más parecidos que sí salen en un crafteo:',

    'notes.title': 'Notas',
    'notes.texture': 'En el juego la armadura se ve más oscura que estas muestras planas: el color se multiplica por la textura gris del cuero, así que ningún píxel tiene exactamente el color de la receta. Carga las texturas de tu Minecraft para verla como en el juego.',
    'notes.preview': 'Los íconos del inventario se calculan como en el juego: cada píxel gris × color / 255, con la capa _overlay encima sin teñir. La armadura puesta es aproximada, porque en el mundo la iluminación la oscurece. La armadura de caballo cambió de textura en versiones recientes, así que se ve distinta según la versión que cargues.',
    'notes.tooltip': 'Para comprobar el color exacto, activa los consejos avanzados con F3+H: el tooltip de la pieza muestra «Color: #RRGGBB».',
    'notes.order': 'La posición de los tintes en la cuadrícula no importa. En las recetas de 2 pasos sí importa en qué paso va cada tinte.',
    'notes.grid': 'Hasta 3 tintes caben en la cuadrícula 2×2 del inventario; de 4 a 8 hace falta la mesa de crafteo.',
    'notes.delta': 'ΔE mide qué tan distinto se ve un color del que pediste (distancia OKLab × 100). Por debajo de 2 la diferencia es difícil de notar.',
    'notes.cheaper': 'Si una receta con menos tintes da un color casi igual al de la más precisa (a menos de 1 de ΔE de él, y a menos de 0,5 de ΔE más del color pedido), se muestra primero y la más precisa queda como alternativa.',
    'notes.steps': 'La herramienta busca recetas de hasta 2 pasos. Con 3 o más pasos se pueden lograr algunos tonos más, pero quedan a una diferencia imperceptible de los de 2 pasos y normalmente gastan más tintes. Los colores muy oscuros o muy saturados (como #000000 o #00FF00) no se pueden lograr con ningún número de pasos.',
    'notes.version': 'Válido para Minecraft: Java Edition 1.21.1 a 26.3. Las versiones anteriores no están verificadas.',
    'notes.items': 'Sirve para las cuatro piezas de armadura de cuero, la armadura de cuero para caballo y la armadura de lobo.',

    'footer.disclaimer': 'Herramienta no oficial, sin relación con Mojang ni Microsoft. La página no incluye texturas del juego: la vista previa usa las de tu propia copia de Minecraft.',
  },
};
