// English texts. Dye names are the game's official English item names.

const dyes = (n) => (n === 1 ? '1 dye' : `${n} dyes`);

export default {
  lang: 'en',
  name: 'English',
  short: 'EN',

  dyes: {
    white: 'White Dye',
    orange: 'Orange Dye',
    magenta: 'Magenta Dye',
    light_blue: 'Light Blue Dye',
    yellow: 'Yellow Dye',
    lime: 'Lime Dye',
    pink: 'Pink Dye',
    gray: 'Gray Dye',
    light_gray: 'Light Gray Dye',
    cyan: 'Cyan Dye',
    purple: 'Purple Dye',
    blue: 'Blue Dye',
    brown: 'Brown Dye',
    green: 'Green Dye',
    red: 'Red Dye',
    black: 'Black Dye',
  },

  strings: {
    'app.documentTitle': 'Leather armor dyes · Minecraft Java',
    'app.description': 'Type a color and find out which dyes to combine with leather armor in Minecraft Java to get it.',
    'app.title': 'Leather armor dyes',
    'app.lead': 'Type a color and I will tell you which dyes to combine with leather armor in the crafting table to get it.',
    'app.scope': 'Minecraft Java 1.21.1 to 26.3 · leather armor, Leather Horse Armor and Wolf Armor',
    'lang.label': 'Language',

    'search.title': 'Find a color',
    'search.label': 'Color (hex or RGB)',
    'search.placeholder': '#A6352D or 166, 53, 45',
    'search.picker': 'Pick a color',
    'search.submit': 'Search',
    'search.help': 'Examples: #A6352D, A6352D, #A63, 166 53 45 or rgb(166, 53, 45).',
    'examples.label': 'Try:',
    'examples.oneStep': 'one craft',
    'examples.twoSteps': 'two steps',
    'examples.unreachable': 'unreachable',

    'error.empty': 'Type a color.',
    'error.invalid': "I don't recognize that color. Use a 6-digit hex (#A6352D) or three numbers from 0 to 255 (166, 53, 45).",

    'status.loading': 'Getting the search ready… (takes a moment the first time)',
    'status.searching': 'Looking for recipes…',
    'status.error': ({ detail }) => `The search could not run in this browser${detail ? `: ${detail}` : '.'}`,

    'compare.requested': 'Requested',
    'compare.obtained': 'Result',

    'dyes.count': ({ count }) => dyes(count),
    'grid.inventory': 'No table needed: fits the 2×2 inventory grid',
    'grid.table': 'Needs a crafting table',

    'delta.exact': 'exact',
    'delta.value': 'ΔE {value} · {label}',
    'delta.imperceptible': 'imperceptible',
    'delta.barely': 'barely noticeable',
    'delta.noticeable': 'noticeable side by side',
    'delta.clear': 'clearly different',

    'tag.saves': ({ count }) => `Saves ${dyes(count)}`,
    'tag.cheaper': 'Cheapest',
    'tag.precise': 'Most precise',
    'precise.summary': ({ count, delta }) => `Show the most precise: ${dyes(count)} · ${delta}`,

    'step.single': 'Dye the undyed piece with',
    'step.first': 'Step 1 · dye the undyed piece with',
    'step.second': 'Step 2 · dye that piece again with',
    'step.gives': 'Gives',

    'result.exact.title': 'Exact in one craft',
    'result.exact.lead': ({ count }) => `One craft with ${dyes(count)} is enough.`,
    'option.exact': 'Exact recipe',
    'option.cheaper': 'Almost the same, fewer dyes',

    'result.twoStep.title': 'Exact only in 2 steps',
    'result.twoStep.lead': "This color can't be made exactly in one craft, but it can by dyeing the piece and then dyeing it again. Pick what suits you:",
    'option.twoStep': 'Exact in 2 steps',
    'option.oneStep': 'Closest in 1 craft',
    'verdict.saves': ({ saved, delta }) => `The 1-craft option saves ${dyes(saved)} and differs by ${delta}.`,
    'verdict.twoStepCheaper': ({ delta }) => `The exact 2-step recipe uses no more dyes than the 1-craft one, which also differs by ${delta}.`,
    'alternatives.summary': ({ count, total }) => `${count === 1 ? 'Another 2-step recipe' : `${count} more 2-step recipes`} with ${dyes(total)}`,

    'result.unreachable.title': "This color can't be made exactly",
    'result.unreachable.lead': 'Neither in one craft nor by dyeing the piece again once. These are the closest colors that one craft can make:',

    'notes.title': 'Notes',
    'notes.texture': 'In game the armor looks somewhat different from these swatches, because the leather texture is blended with the color.',
    'notes.tooltip': 'To check the exact color, turn on advanced tooltips with F3+H: the item tooltip shows "Color: #RRGGBB".',
    'notes.order': 'Where the dyes go in the grid does not matter. In 2-step recipes, which step each dye goes in does matter.',
    'notes.grid': 'Up to 3 dyes fit the 2×2 inventory grid; 4 to 8 need a crafting table.',
    'notes.delta': 'ΔE measures how different a color looks from the one you asked for (OKLab distance × 100). Below 2 the difference is hard to notice.',
    'notes.cheaper': 'When a recipe with fewer dyes gives a color almost identical to the most precise one (less than 1 ΔE from it, and less than 0.5 ΔE further from the requested color), it is shown first and the most precise one is kept as an alternative.',
    'notes.steps': 'The tool searches recipes of up to 2 steps. With 3 or more steps a few more shades can be made, but they are an imperceptible difference away from 2-step colors and usually take more dyes. Very dark or very saturated colors (such as #000000 or #00FF00) cannot be made in any number of steps.',
    'notes.version': 'Valid for Minecraft: Java Edition 1.21.1 to 26.3. Earlier versions are not verified.',
    'notes.items': 'Works for the four leather armor pieces, Leather Horse Armor and Wolf Armor.',

    'footer.disclaimer': 'Unofficial tool, not affiliated with Mojang or Microsoft. Dyes are shown as flat colors, not with game textures.',
  },
};
