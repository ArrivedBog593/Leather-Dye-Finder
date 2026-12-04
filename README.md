# Leather armor dyes (Minecraft Java)

*Versión en español: ver la sección «Español» al final.*

A static web page that tells you which dyes to combine with leather armor in the crafting table to get a specific color. Type a color in hex (`#A6352D`) or RGB (`166, 53, 45`) and the tool gives you:

- **The exact one-craft recipe**, when there is one: which dyes and how many of each.
- **An exact 2-step recipe** (dye the piece, then dye it again) when no one-craft recipe exists, listing the dyes of each step separately. Next to it is the closest one-craft option with its color difference (ΔE) and total dye count, so you can decide whether the extra dyes are worth it.
- **The 5 closest reachable colors** when the color can't be made.
- **A cheaper recipe** when one gives an almost identical color: if a one-craft recipe with fewer dyes is less than 0.5 ΔE further from the requested color than the most precise one, and its color is less than 1 ΔE from the most precise one's (so the two look alike), it is shown first, with how many dyes it saves, and the most precise one stays available as an alternative. For exact colors it is offered next to the exact recipe when it saves at least 2 dyes.

Each step says whether it fits the 2×2 inventory grid (up to 3 dyes) or needs a crafting table. The interface is available in Spanish and English, with a language switch at the top right (see [Languages](#languages)).

Optionally, it shows each color **on the game's own textures**, read from your Minecraft (see [Texture preview](#texture-preview)).

## Versions and items

- **Minecraft: Java Edition 1.21.1 to 26.3.** The formula, the 16 dye colors and the recipe are identical across those versions. Earlier versions are not verified.
- Works for the four **leather armor** pieces, **leather horse armor** and **wolf armor** (they all use the same recipe).
- Not verified for Bedrock Edition.

In game the armor looks darker than the flat swatch: the color is multiplied by the gray leather texture, so no pixel has exactly the recipe color. To check the exact color, turn on advanced tooltips with **F3+H**: the item tooltip shows `Color: #RRGGBB`.

## Texture preview

The page ships no game textures (they belong to Mojang). Instead, **Load textures from my Minecraft** lets you pick your client `.jar` (for example `%APPDATA%\.minecraft\versions\1.21.1\1.21.1.jar`) or a resource pack `.zip`. The file is read in the browser and never uploaded: a small zip reader (`app/zip.js`, using `DecompressionStream`) reads only the central directory and the leather armor entries, and `app/png.js` decodes them to exact RGBA values. Only those textures are kept, in IndexedDB, so they survive a reload; **Remove textures** deletes them. The page says which file and version were loaded (from the jar's `version.json`).

With textures loaded, every result (exact recipe, the intermediate color of 2-step recipes, and suggestions) shows the dyed inventory icons of the cap, tunic, pants, boots and horse armor, and the main options also show a flat front view of the worn armor. The game draws them like this:

- Each piece has a gray base layer tinted per channel: pixel = round(texture × color / 255). An `_overlay` layer goes on top undyed, composited with its alpha.
- Icons: `textures/item/leather_{helmet,chestplate,leggings,boots,horse_armor}.png` plus `_overlay.png`. A missing overlay is skipped (1.21.1 has no horse armor overlay: its whole texture, brown parts included, is dyed). Icons are drawn without shading in the inventory, so they match the game. In a 26.3 screenshot, 14 of the 18 channel values of the cap's 6 grays were identical and 4 were 1 lower, where the product's fraction is just above .5.
- Worn armor: `textures/models/armor/leather_layer_{1,2}.png` in 1.21.1 and `textures/entity/equipment/humanoid{,_leggings}/leather.png` from 1.21.2, each with its overlay. The path is detected automatically. The front view is **approximate**: in the world, lighting makes the armor darker depending on the angle and the light level.
- Between 1.21.1 and 26.3 the cap, tunic, pants, boots and worn armor textures are identical; the horse armor ones changed (1.21.5 still has the old one, 26.1.2 the new one).

Wolf armor is not previewed: its dyed layer is the overlay, not the base.

## How the game computes the color

With the piece and 1 to 8 dyes in the crafting grid:

1. It adds up red, green and blue of every entry separately, plus the highest channel of each one. If the piece is already dyed, its color counts as one more entry; undyed leather's brown does not count.
2. It averages each channel with integer division (truncating).
3. It rescales brightness in **32-bit float**: each channel is multiplied by the average of the maxima, divided by the highest averaged channel, then truncated.

Dye order within a craft does not matter. Between steps it does: the previous color counts as a single dye, so the dyes of the last step weigh more.

On undyed armor there are **735,470 combinations** of 1 to 8 dyes and **606,315 distinct colors**. Doing the rescale in double would give 606,317, which is not what the game does.

## Layout

| Path | Contents |
|---|---|
| `index.html`, `app/` | Interface: page, styles, logic and texts (`app/locales/es.js`, `app/locales/en.js`). |
| `app/zip.js`, `app/png.js`, `app/game-textures.js`, `app/texture-store.js` | Texture preview: zip reader, PNG decoder, texture loading from a jar or pack, and IndexedDB storage. |
| `app/dye-texture.js` | Dyeing and compositing of the texture layers, and the worn armor front view. |
| `src/leather-dye.js` | The game's formula (`mix`) and the one-craft recipe table. |
| `src/nearest.js` | Nearest-color search in OKLab with a k-d tree. |
| `src/two-step.js` | Exact search for 2-step recipes. |
| `src/engine.js`, `src/worker.js`, `src/client.js` | Full engine, the Web Worker that runs it, and the page-side client. |
| `test/` | Node tests, reference cases (`test/fixtures/`) and a Worker test page. |
| `tools/` | Java oracles that generate the reference cases, and a measurement script. |

No dependencies and no build step.

## Running it locally

Browsers don't load JavaScript modules from a local file, so **it does not work by double-clicking `index.html`**. Serve the project root with any static server, for example:

```
python -m http.server 8000
```

and open `http://localhost:8000/`. IntelliJ's open-in-browser button works too.

It needs a browser with module Web Workers: Chrome or Edge 80+, Safari 15+ or Firefox 114+.

## Tests

They need Node (tested with Node 26):

```
npm test
```

They take about 20 seconds and check, among other things:

- that `mix` reproduces the game's formula bit for bit on 650 cases generated by the Java oracle;
- the reference counts: 735,470 combinations and 606,315 colors;
- that the k-d tree returns exactly the same as an exhaustive search;
- the 2-step search against 466 colors computed by brute force (minimum dye count, every tied recipe and, for 40 of them, the total number of solutions);
- that the cheaper option is the cheapest recipe within both ΔE margins, compared with a scan of every color, and that a color equally far from the request but unlike the precise one (#B5D92B for #00FF00) is not offered;
- the interface's color parser, that every language has the same texts, and that the texts in the HTML match `app/locales/es.js`;
- texture compositing (each dyed pixel against the formula, overlays with and without alpha, the worn front view), the zip reader and PNG decoder on synthetic files, and path detection for 1.21.1 and 1.21.2+. If `%APPDATA%\.minecraft\versions` (or `MC_VERSIONS_DIR`) has `1.21.1.jar` and `26.3.jar`, they are read too; otherwise those two tests are skipped. No texture is copied into the repository.

The page `test/browser/worker.html` (served as above) checks in the browser that the engine runs in the Worker without blocking the page.

To measure memory and timing in Node: `npm run measure`.

## Regenerating the reference cases

The files in `test/fixtures/` are generated by two Java tools (JDK 17 or later; tested with JDK 26). Both are independent reimplementations of the formula and contain no game code. Run them from the project root:

```
java tools/GoldenVectors.java                # test/fixtures/golden.json, a few seconds
java -Xmx8g tools/TwoStepOracle.java         # test/fixtures/two-step.json, ~7 min on 12 cores
```

(or `npm run golden` and `npm run oracle`).

`TwoStepOracle` brute-forces the ~4.5 × 10¹¹ two-step combinations and keeps only a fixed sample of about 470 colors. It uses a fixed seed, so regenerating it produces the same file.

## The `ref/` folder is not included

During development the formula was checked against the decompiled code of Minecraft 1.21.1 (`DyedItemColor`, `DyeColor` and `ArmorDyeRecipe`), kept in a local `ref/` folder. That code belongs to Mojang, so `ref/` is in `.gitignore` and **must never be published**. Neither the tool nor the tests need it.

## Publishing on GitHub Pages

1. Push the repository to GitHub.
2. In **Settings → Pages**, choose **Deploy from a branch**, the main branch and the **/ (root)** folder.
3. After a couple of minutes it is live at `https://<your-user>.github.io/<repo-name>/`.

The `.nojekyll` file makes GitHub Pages serve the files as they are.

## Languages

The interface is available in Spanish and English. The switch at the top right changes the language without reloading and keeps the typed color and the result. The language is chosen in this order:

1. `?lang=` in the URL, so a shared link opens in its language;
2. the choice saved in the browser (`localStorage`) the last time the switch was used;
3. the browser's languages, falling back to Spanish.

Using the switch saves the choice and updates `?lang=` in the URL.

To add a language, copy `app/locales/en.js`, translate the texts and register it in `LOCALES` in `app/i18n.js`; the switch shows a button for each registered language. The fallback message in `index.html` (shown only when the page cannot load) has its own short texts.

## Limitations

- It searches 1- and 2-step recipes, not 3 or more. In the measured samples, for colors that are not exact in 2 steps, the closest color in 1 or 2 steps is already about ΔE 0.2 away (median), so a third step would add little.
- When there is no exact recipe, suggestions come from a single craft.
- ΔE is the OKLab distance × 100; thresholds such as "imperceptible" and the 0.5 and 1 ΔE margins for the cheaper option are approximate.

## License

[MIT](LICENSE).

## Disclaimer

Unofficial tool, not affiliated with Mojang or Microsoft. The repository and the page include no game textures; the preview uses the ones from your own copy of Minecraft.

---

<details>
<summary><strong>Español</strong></summary>

## Tintes para armadura de cuero (Minecraft Java)

Página web estática que te dice qué tintes combinar con una armadura de cuero en la mesa de crafteo para obtener un color concreto. Escribes un color en hex (`#A6352D`) o RGB (`166, 53, 45`) y la herramienta te da:

- **La receta exacta en un crafteo**, si existe: qué tintes y cuántos de cada uno.
- **Una receta exacta en 2 pasos** (teñir la pieza y volver a teñirla) cuando no hay receta de un crafteo, con los tintes de cada paso por separado. Al lado aparece la opción más parecida en un solo crafteo, con su diferencia de color (ΔE) y su total de tintes, para que decidas si te compensa gastar más tintes.
- **Los 5 colores alcanzables más parecidos** cuando el color no se puede conseguir.
- **Una receta más barata** cuando da un color casi igual: si una receta de un crafteo con menos tintes queda a menos de 0.5 de ΔE más del color pedido que la más precisa, y su color está a menos de 1 de ΔE del de la más precisa (para que las dos se vean iguales), se muestra primero, con cuántos tintes ahorra, y la más precisa queda disponible como alternativa. Con colores exactos se ofrece junto a la receta exacta cuando ahorra al menos 2 tintes.

En cada paso indica si cabe en la cuadrícula 2×2 del inventario (hasta 3 tintes) o si hace falta la mesa de crafteo. La interfaz está en español e inglés, con un selector de idioma arriba a la derecha.

De forma opcional, muestra cada color **sobre las texturas del propio juego**, leídas de tu Minecraft (ver «Vista previa con texturas»).

### Versiones y objetos

- **Minecraft: Java Edition 1.21.1 a 26.3.** La fórmula, los 16 colores de los tintes y la receta son idénticos en esas versiones. Las versiones anteriores no están verificadas.
- Sirve para las cuatro piezas de **armadura de cuero**, la **armadura de cuero para caballo** y la **armadura de lobo** (todas usan la misma receta).
- No está verificada para Bedrock Edition.

En el juego la armadura se ve más oscura que la muestra plana: el color se multiplica por la textura gris del cuero, así que ningún píxel tiene exactamente el color de la receta. Para comprobar el color exacto, activa los consejos avanzados con **F3+H**: el tooltip de la pieza muestra `Color: #RRGGBB`.

### Vista previa con texturas

La página no incluye texturas del juego (son de Mojang). En su lugar, **Cargar texturas de mi Minecraft** te deja elegir el `.jar` de tu cliente (por ejemplo `%APPDATA%\.minecraft\versions\1.21.1\1.21.1.jar`) o un paquete de recursos `.zip`. El archivo se lee en el navegador y no se sube a ningún sitio: un lector de zip propio (`app/zip.js`, con `DecompressionStream`) lee solo el directorio central y las entradas de la armadura de cuero, y `app/png.js` las decodifica a valores RGBA exactos. Solo esas texturas se guardan, en IndexedDB, para que sigan ahí al recargar; **Borrar texturas** las elimina. La página indica qué archivo y qué versión se cargaron (según el `version.json` del jar).

Con texturas cargadas, cada resultado (receta exacta, color intermedio de las recetas de 2 pasos y sugerencias) muestra los íconos del inventario teñidos del gorro, la túnica, los pantalones, las botas y la armadura de caballo, y las opciones principales muestran además una vista plana de frente de la armadura puesta. El juego los dibuja así:

- Cada pieza tiene una capa base gris que se tiñe canal por canal: píxel = round(textura × color / 255). Encima va una capa `_overlay` sin teñir, compuesta con su alfa.
- Íconos: `textures/item/leather_{helmet,chestplate,leggings,boots,horse_armor}.png` y su `_overlay.png`. Si falta el overlay se omite (1.21.1 no tiene overlay de la armadura de caballo: se tiñe toda su textura, también las partes marrones). En el inventario se dibujan sin sombreado, así que coinciden con el juego. En una captura de 26.3, de los 18 valores de canal de los 6 grises del gorro, 14 salieron idénticos y 4 con 1 menos, justo donde el producto tiene decimales apenas por encima de .5.
- Armadura puesta: `textures/models/armor/leather_layer_{1,2}.png` en 1.21.1 y `textures/entity/equipment/humanoid{,_leggings}/leather.png` desde 1.21.2, cada una con su overlay. La ruta se detecta automáticamente. La vista de frente es **aproximada**: en el mundo la iluminación oscurece la armadura según el ángulo y la luz.
- Entre 1.21.1 y 26.3 las texturas del gorro, la túnica, los pantalones, las botas y la armadura puesta son idénticas; las de la armadura de caballo cambiaron (1.21.5 aún tiene la antigua y 26.1.2 la nueva).

La armadura de lobo no tiene vista previa: en ella la capa teñida es el overlay, no la base.

### Cómo calcula el juego el color

Con la pieza y de 1 a 8 tintes en la mesa de crafteo:

1. Suma por separado el rojo, el verde y el azul de cada entrada, y también el canal más alto de cada una. Si la pieza ya estaba teñida, su color cuenta como una entrada más; el marrón del cuero sin teñir no cuenta.
2. Promedia cada canal con división entera (trunca).
3. Reescala el brillo en **float de 32 bits**: cada canal se multiplica por el promedio de los máximos y se divide entre el canal más alto del promedio, y luego se trunca.

El orden de los tintes dentro de un crafteo no importa. Entre pasos sí: el color anterior cuenta como un solo tinte, así que los tintes del último paso pesan más.

Con armadura sin teñir hay **735,470 combinaciones** de 1 a 8 tintes y **606,315 colores distintos**. Si el reescalado se hiciera en double saldrían 606,317, que no es lo que hace el juego.

### Estructura

| Ruta | Contenido |
|---|---|
| `index.html`, `app/` | Interfaz: página, estilos, lógica y textos (`app/locales/es.js`, `app/locales/en.js`). |
| `app/zip.js`, `app/png.js`, `app/game-textures.js`, `app/texture-store.js` | Vista previa: lector de zip, decodificador de PNG, carga de texturas desde un jar o paquete, y guardado en IndexedDB. |
| `app/dye-texture.js` | Teñido y composición de las capas de textura, y vista de frente de la armadura puesta. |
| `src/leather-dye.js` | Fórmula del juego (`mix`) y tabla de recetas de un crafteo. |
| `src/nearest.js` | Búsqueda del color más cercano en OKLab con un k-d tree. |
| `src/two-step.js` | Búsqueda exacta de recetas de 2 pasos. |
| `src/engine.js`, `src/worker.js`, `src/client.js` | Motor completo, Web Worker que lo ejecuta y cliente para la página. |
| `test/` | Pruebas de Node, casos de referencia (`test/fixtures/`) y una página de prueba del Worker. |
| `tools/` | Oráculos en Java que generan los casos de referencia y un script de medición. |

El código no tiene dependencias ni paso de compilación.

### Probarla en local

Los navegadores no cargan los módulos de JavaScript desde un archivo local, así que **no funciona abriendo `index.html` con doble clic**. Sírvela con cualquier servidor estático desde la raíz del proyecto, por ejemplo:

```
python -m http.server 8000
```

y abre `http://localhost:8000/`. También sirve el botón de abrir en navegador de IntelliJ.

Necesita un navegador con Web Workers de tipo módulo: Chrome o Edge 80+, Safari 15+ o Firefox 114+.

### Tests

Requieren Node (probados con Node 26):

```
npm test
```

Tardan unos 20 segundos. Comprueban, entre otras cosas:

- que `mix` reproduce bit a bit la fórmula del juego en 650 casos generados por el oráculo de Java;
- los conteos de referencia: 735,470 combinaciones y 606,315 colores;
- que el k-d tree da exactamente lo mismo que una búsqueda exhaustiva;
- la búsqueda de 2 pasos contra 466 colores calculados por fuerza bruta (mínimo de tintes, todas las recetas empatadas y, en 40 de ellos, el número total de soluciones);
- que la opción más barata sea la receta con menos tintes dentro de los dos márgenes de ΔE, comparando con un recorrido de todos los colores, y que no se ofrezca un color igual de lejos del pedido pero distinto de la más precisa (#B5D92B para #00FF00);
- el lector de colores de la interfaz, que todos los idiomas tengan los mismos textos y que los textos del HTML coincidan con `app/locales/es.js`;
- la composición de texturas (cada píxel teñido contra la fórmula, overlays con y sin alfa, la vista de frente), el lector de zip y el decodificador de PNG con archivos sintéticos, y la detección de rutas de 1.21.1 y 1.21.2+. Si `%APPDATA%\.minecraft\versions` (o `MC_VERSIONS_DIR`) tiene `1.21.1.jar` y `26.3.jar`, también los lee; si no, esos dos tests se omiten. Ninguna textura se copia al repositorio.

La página `test/browser/worker.html` (servida como arriba) comprueba en el navegador que el motor corre en el Worker sin bloquear la página.

Para medir memoria y tiempos en Node: `npm run measure`.

### Regenerar los casos de referencia

Los archivos de `test/fixtures/` los generan dos herramientas en Java (JDK 17 o superior; probadas con JDK 26). Ambas son reimplementaciones propias de la fórmula y no contienen código del juego. Se ejecutan desde la raíz del proyecto:

```
java tools/GoldenVectors.java                # test/fixtures/golden.json, unos segundos
java -Xmx8g tools/TwoStepOracle.java         # test/fixtures/two-step.json, ~7 min en 12 núcleos
```

(o `npm run golden` y `npm run oracle`).

`TwoStepOracle` evalúa por fuerza bruta las ~4.5 × 10¹¹ combinaciones de 2 pasos y guarda solo una muestra fija de unos 470 colores. Usa una semilla fija, así que regenerarlo da el mismo archivo.

### La carpeta `ref/` no se incluye

Durante el desarrollo, la fórmula se verificó contra el código descompilado de Minecraft 1.21.1 (`DyedItemColor`, `DyeColor` y `ArmorDyeRecipe`), guardado en una carpeta local `ref/`. Ese código es de Mojang, así que `ref/` está en `.gitignore` y **no debe subirse nunca**. Ni la herramienta ni los tests lo necesitan.

### Publicar en GitHub Pages

1. Sube el repositorio a GitHub.
2. En **Settings → Pages**, elige **Deploy from a branch**, la rama principal y la carpeta **/ (root)**.
3. En un par de minutos estará en `https://<tu-usuario>.github.io/<nombre-del-repo>/`.

El archivo `.nojekyll` hace que GitHub Pages sirva los archivos tal cual.

### Idiomas

La interfaz está en español e inglés. El selector de arriba a la derecha cambia el idioma sin recargar y conserva el color escrito y el resultado. El idioma se elige en este orden:

1. `?lang=` en la URL, para que un enlace compartido se abra en su idioma;
2. la elección guardada en el navegador (`localStorage`) la última vez que se usó el selector;
3. los idiomas del navegador, con el español como respaldo.

Al usar el selector se guarda la elección y se actualiza `?lang=` en la URL.

Para agregar otro idioma, copia `app/locales/en.js`, traduce los textos y regístralo en `LOCALES` en `app/i18n.js`; el selector muestra un botón por cada idioma registrado. El mensaje de respaldo de `index.html` (solo aparece si la página no puede cargar) tiene sus propios textos cortos.

### Limitaciones

- Busca recetas de 1 y 2 pasos, no de 3 o más. En las muestras medidas, para los colores que no salen exactos en 2 pasos, el más cercano en 1 o 2 pasos ya queda a ΔE ~0.2 de mediana, así que un tercer paso aportaría poco.
- Las sugerencias cuando no hay receta exacta salen de un solo crafteo.
- La diferencia ΔE es la distancia en OKLab × 100; los umbrales de «imperceptible» y los márgenes de 0.5 y 1 de ΔE para la opción más barata son orientativos.

### Licencia

[MIT](LICENSE).

### Aviso

Herramienta no oficial, sin relación con Mojang ni Microsoft. El repositorio y la página no incluyen texturas del juego; la vista previa usa las de tu propia copia de Minecraft.

</details>
