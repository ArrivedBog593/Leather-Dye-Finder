// Parses what a player types into 0xRRGGBB, or null.
// Accepts: #A6352D, A6352D, #A63 (shorthand needs the #), "166, 53, 45",
// "166 53 45", rgb(166, 53, 45). Case and surrounding spaces don't matter.

const HEX6 = /^#?([0-9a-f]{6})$/;
const HEX3 = /^#([0-9a-f]{3})$/;
const RGB = /^(?:rgb\s*\(\s*)?(\d{1,3})\s*(?:,\s*|\s+)(\d{1,3})\s*(?:,\s*|\s+)(\d{1,3})\s*\)?$/;

export function parseColor(input) {
  const text = String(input ?? '').trim().toLowerCase();
  let match = HEX6.exec(text);
  if (match) return parseInt(match[1], 16);
  match = HEX3.exec(text);
  if (match) return parseInt(match[1].replace(/./g, '$&$&'), 16);
  match = RGB.exec(text);
  if (match) {
    const [r, g, b] = match.slice(1).map(Number);
    if (r <= 255 && g <= 255 && b <= 255) return (r << 16) | (g << 8) | b;
  }
  return null;
}
