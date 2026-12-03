// Tape colour presets. Values come from the Figma "colour options" frame (node 12:461),
// in the frame's order (it's also the Colour tab's 2 × 6 grid, row by row).
// `accent` is the outline of the centre reel window. Add a preset by appending to PRESETS.

export const PRESETS = [
  // Row 1
  { id: 'sunset', name: 'Sunset', type: 'gradient', colors: ['#FFDD57', '#FF7091'], accent: '#FFDD57' },
  { id: 'mustard', name: 'Mustard', type: 'solid', colors: ['#FFEDA5'], accent: '#FFEDA5' },
  { id: 'lagoon', name: 'Lagoon', type: 'gradient', colors: ['#00EEFF', '#6738AA'], accent: '#00EEFF' },
  { id: 'violet', name: 'Violet', type: 'solid', colors: ['#9B32B3'], accent: '#9B32B3' },
  { id: 'ember', name: 'Ember', type: 'gradient', colors: ['#FF4F1E', '#FF003C'], accent: '#FF4F1E' },
  { id: 'moss', name: 'Moss', type: 'solid', colors: ['#316336'], accent: '#316336' },
  // Row 2
  { id: 'lime', name: 'Lime', type: 'gradient', colors: ['#BFFF00', '#068290'], accent: '#BFFF00' },
  { id: 'silver', name: 'Silver', type: 'solid', colors: ['#FFFFFF'], accent: '#FFFFFF' },
  { id: 'sage', name: 'Sage', type: 'gradient', colors: ['#82C873', '#FF7A56'], accent: '#70B161' },
  { id: 'denim', name: 'Denim', type: 'solid', colors: ['#004988'], accent: '#004988' },
  { id: 'bloom', name: 'Bloom', type: 'gradient', colors: ['#FF7091', '#B970CA'], accent: '#FF7091' },
  { id: 'coral', name: 'Coral', type: 'solid', colors: ['#FF575A'], accent: '#FF575A' },
];

// Earlier names for the same colours, so tapes saved before the rename still match.
export const RENAMED = { butter: 'mustard', chalk: 'silver', cherry: 'coral' };

// Reserved grey for empty tapes. Never selectable.
export const BLANK = { id: 'blank', name: 'Blank', type: 'reserved', colors: ['#8A8A8A'], accent: '#8A8A8A' };

export const DEFAULT_PRESET = 'bloom';

export function getPreset(id) {
  if (id === 'blank') return BLANK;
  id = RENAMED[id] || id;
  return PRESETS.find((p) => p.id === id) || PRESETS.find((p) => p.id === DEFAULT_PRESET);
}

// SVG gradients can't interpolate in OKLCH, so precompute stops along the OKLCH path.
export function gradientStops(preset, count = 7) {
  const [a, b] = preset.colors;
  if (!b)
    return [
      { offset: 0, color: a },
      { offset: 1, color: a },
    ];
  const A = toOklch(a);
  const B = toOklch(b);
  let dh = B[2] - A[2];
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  const stops = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const lch = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + dh * t];
    stops.push({ offset: t, color: fromOklch(lch) });
  }
  return stops;
}

// --- OKLCH helpers (sRGB <-> OKLab, Björn Ottosson's matrices) ---

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function toOklch(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}

function fromOklch([L, C, H]) {
  const A = C * Math.cos((H * Math.PI) / 180);
  const B = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return (
    '#' +
    rgb
      .map((c) =>
        Math.round(Math.min(1, Math.max(0, fromLinear(c))) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
