// Live tape SVGs, rebuilt from the Figma geometry
// so name, colour and icons can change. Coordinates are Figma units.

import { getPreset, gradientStops, BLANK } from '../presets.js';

let uidCounter = 0;
const uid = () => `t${++uidCounter}`;

export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export const tapeNumber = (index) => String(index + 1).padStart(2, '0');

// "C25", "C90", or C + minutes for a custom length; null when the tape has no timer.
export const lengthLabel = (tape) => (tape?.lengthMin > 0 ? `C${tape.lengthMin}` : null);

// --- shared parts ---------------------------------------------------------

// Screw from Figma (7.238 units across), placed by centre.
function screw(cx, cy, size, rot = 0) {
  const k = size / 7.238;
  return `<g transform="translate(${cx} ${cy}) rotate(${rot}) scale(${k}) translate(-3.619 -3.619)">
    <circle cx="3.619" cy="3.619" r="3.619" fill="#0E0E0E"/>
    <path d="M3.619 0.905C4.868 0.905 5.881 1.917 5.881 3.166H1.357C1.357 1.917 2.37 0.905 3.619 0.905Z" fill="#292929"/>
    <path d="M3.619 6.333C4.868 6.333 5.881 5.321 5.881 4.071H1.357C1.358 5.321 2.37 6.333 3.619 6.333Z" fill="#292929"/>
  </g>`;
}

// Bottom trapezoid with four holes and a centre screw (135.712 x 24.428 units).
function bottom(x, y, k) {
  return `<g transform="translate(${x} ${y}) scale(${k})">
    <path d="M20.1 0.188H116.036C117.182 0.188 118.26 0.737 118.934 1.664L135.342 24.239H0.376L17.229 1.63C17.904 0.723 18.969 0.189 20.1 0.188Z" fill="#292929" stroke="#0E0E0E" stroke-width="0.377"/>
    <circle cx="21.827" cy="14.815" r="3.732" fill="#FEFEFE"/>
    <circle cx="108.91" cy="14.815" r="3.732" fill="#FEFEFE"/>
    <circle cx="95.79" cy="10.97" r="3.732" fill="#FEFEFE"/>
    <circle cx="37.434" cy="12.554" r="3.732" fill="#FEFEFE"/>
    ${screw(68.309, 5.655, 7.238)}
  </g>`;
}

// Notched white reel (95 units across).
function reel(x, y, size) {
  const k = size / 95;
  return `<g class="reel" transform="translate(${x} ${y}) scale(${k})"><g class="reel-spin"><g class="reel-hub">
    <circle cx="47.5" cy="47.5" r="47.5" fill="#FEFEFE"/>
    <rect x="42" width="12" height="12" fill="#0E0E0E"/>
    <rect x="86.638" y="19.423" width="12" height="12" transform="rotate(62.03 86.638 19.423)" fill="#0E0E0E"/>
    <rect width="12" height="12" transform="matrix(-0.53113 0.84729 0.84729 0.53113 10.441 16.688)" fill="#0E0E0E"/>
    <rect x="42" y="83" width="12" height="12" fill="#0E0E0E"/>
    <rect x="12.333" y="58.351" width="12" height="12" transform="rotate(62.03 12.333 58.351)" fill="#0E0E0E"/>
    <rect width="12" height="12" transform="matrix(-0.53113 0.84729 0.84729 0.53113 81.766 61.771)" fill="#0E0E0E"/>
  </g></g></g>`;
}

// Concentric-circle pattern of the centre window (Figma tile: 160 x 80 viewBox).
function windowPattern(id, x, y, w, h) {
  const tile = `<rect width="100" height="100" rx="50" fill="#FEFEFE"/>
    <circle cx="50" cy="50" r="50" fill="#0E0E0E"/><circle cx="50" cy="50" r="40" fill="#FEFEFE"/>
    <circle cx="50" cy="50" r="30" fill="#0E0E0E"/><circle cx="50" cy="50" r="20" fill="#FEFEFE"/>
    <circle cx="50" cy="50" r="10" fill="#0E0E0E"/>`;
  const offsets = [
    [-80, -120],
    [0, -160],
    [80, -120],
    [-80, -40],
    [0, -80],
    [80, -40],
    [-80, 40],
    [0, 0],
    [80, 40],
  ];
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 160 80" preserveAspectRatio="none">
    ${offsets.map(([dx, dy]) => `<g transform="translate(${dx} ${dy})">${tile}</g>`).join('')}
  </pattern>`;
}

// Grain: fractal noise thresholded into speckles, tinted, clipped to the shape.
function grain(id, freq, colors) {
  const layers = colors
    .map(
      (c, i) => `
      <feComponentTransfer in="alpha" result="mask${i}"><feFuncA type="discrete" tableValues="${i ? '0 0 0 1 1 1' : '1 1 1 0 0 0'}"/></feComponentTransfer>
      <feFlood flood-color="${c}"/><feComposite operator="in" in2="mask${i}"/><feComposite operator="in" in2="SourceGraphic" result="g${i}"/>`,
    )
    .join('');
  return `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="7" stitchTiles="stitch"/>
    <feColorMatrix type="luminanceToAlpha" result="alpha"/>
    ${layers}
    <feMerge><feMergeNode in="SourceGraphic"/>${colors.map((_, i) => `<feMergeNode in="g${i}"/>`).join('')}</feMerge>
  </filter>`;
}

function gradient(id, preset, x1, x2) {
  const stops = gradientStops(preset)
    .map((s) => `<stop offset="${s.offset}" stop-color="${s.color}"/>`)
    .join('');
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="0" x2="${x2}" y2="0">${stops}</linearGradient>`;
}

// Shelf and case show a tape with no items in the reserved grey.
function presetFor(tape, { forceColour = false } = {}) {
  if (!tape) return BLANK;
  if (!forceColour && (!tape.items || tape.items.length === 0)) return BLANK;
  return getPreset(tape.preset);
}

// --- colour band (760 x 147) -------------------------------------------------

// The middle band of a tape: the colour (with grain) and the black pill-shaped reel window
// holding two notched reels and the patterned centre window, outlined in the colour's accent.
// One component for the big tape and the Colour tab's swatches, so they always match.
// Geometry is the Figma "colour options" strip (762 x 150) / the big tape's band (760 x 147).
export const BAND = { w: 760, h: 147 };

// opts.grain: noise frequency in band units (the big tape's 2; smaller when drawn small, so the
// grain stays visible). opts.hairline: thin strokes that don't scale with the strip (swatches).
export function colourBand(preset, { id = uid(), grain: freq = 2, hairline = false } = {}) {
  const line = (units, px) =>
    hairline ? `stroke-width="${px}" vector-effect="non-scaling-stroke"` : `stroke-width="${units}"`;
  return `<g class="colour-band">
    <defs>
      ${grain(`${id}-gc`, freq, ['rgba(0,0,0,0.14)', 'rgba(255,255,255,0.14)'])}
      ${gradient(`${id}-grad`, preset, 0, BAND.w)}
      ${windowPattern(`${id}-pat`, 350.5, 37, 96, 48)}
    </defs>
    <rect class="colour" width="${BAND.w}" height="${BAND.h}" fill="url(#${id}-grad)" filter="url(#${id}-gc)"/>
    <g class="reels">
      <rect x="121" y="14" width="518" height="118" rx="59" fill="#0E0E0E" stroke="#FEFEFE" ${line(2, 1)}/>
      <rect x="289" y="41" width="183" height="52" rx="7" fill="url(#${id}-pat)" stroke="${preset.accent}" ${line(2, 0.9)}/>
      ${reel(138, 25, 95)}
      ${reel(528, 25, 95)}
    </g>
  </g>`;
}

// A colour band on its own, e.g. a Colour tab swatch.
export function colourStripSvg(presetId) {
  const preset = getPreset(presetId);
  return `<svg class="tape-strip" viewBox="0 0 ${BAND.w} ${BAND.h}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${colourBand(preset, { grain: 0.5, hairline: true })}
  </svg>`;
}

// --- shelf tape (191 x 100) -----------------------------------------------

export function shelfTapeSvg(tape, index = 0, opts = {}) {
  const id = uid();
  const preset = presetFor(tape, opts);
  const name = tape ? tape.name || 'Untitled tape' : '';
  const num = tape ? tapeNumber(index) : '';
  const content = 'M0 11.4415L8.85965 0.753957H159.695L168.333 11.3095V64.0873H0V11.4415Z';
  return `<svg class="tape tape--shelf" viewBox="0 -1 191.25 100" xmlns="http://www.w3.org/2000/svg" aria-label="${esc(num + ' ' + name)}">
    <defs>
      ${grain(`${id}-gb`, 2.65, ['rgba(95,95,95,0.25)'])}
      ${grain(`${id}-gc`, 2.4, ['rgba(0,0,0,0.14)', 'rgba(255,255,255,0.14)'])}
      ${gradient(`${id}-grad`, preset, 11.667, 180)}
      ${windowPattern(`${id}-pat`, 88.43, 50.43, 17.72, 8.86)}
    </defs>
    <rect x="0.352" y="-0.874" width="190.676" height="99.522" rx="2.262" fill="#292929" filter="url(#${id}-gb)"/>
    <g class="colour">
      <path transform="translate(11.667 7.492)" d="${content}" fill="#0E0E0E"/>
      <path transform="translate(11.667 8.246)" d="${content}" fill="url(#${id}-grad)" filter="url(#${id}-gc)"/>
    </g>
    ${screw(185.83, 3.65, 7.238)}
    ${screw(5.2, 93.45, 7.238, 180)}
    ${screw(5.1, 4.1, 7.238, -49.56)}
    ${screw(186.15, 93.9, 7.238, 130.44)}
    ${bottom(27.495, 74.446, 1)}
    ${lengthBadgeShelf(tape)}
    <g class="band">
      <rect x="11.667" y="20" width="168.333" height="22" fill="#FEFEFE"/>
      ${tape ? `<text class="band-text" x="95.83" y="38.4" text-anchor="middle"><tspan class="tape-num">${num} </tspan><tspan class="tape-name">${esc(name)}</tspan></text>` : ''}
    </g>
    <g class="reels">
      <rect x="46.06" y="46.185" width="95.631" height="21.785" rx="10.892" fill="#0E0E0E" stroke="#FEFEFE" stroke-width="0.369"/>
      <rect x="77.075" y="51.17" width="33.785" height="9.6" rx="1.292" fill="url(#${id}-pat)" stroke="${preset.accent}" stroke-width="0.369"/>
      <circle class="pack pack-l" cx="57.97" cy="56.99" r="0" fill="#3B2A20" stroke="#0E0E0E" stroke-width="0.3"/>
      <circle class="pack pack-r" cx="129.97" cy="56.99" r="0" fill="#3B2A20" stroke="#0E0E0E" stroke-width="0.3"/>
      ${reel(49.2, 48.22, 17.538)}
      ${reel(121.2, 48.22, 17.538)}
    </g>
  </svg>`;
}

// --- detailed tape (843 x 442) --------------------------------------------

// Clickable regions for the editor preview, in viewBox units.
export const DETAILED_VIEWBOX = { x: -1.5, y: 0, w: 843, h: 442 };
export const DETAILED_REGIONS = {
  name: { x: 100, y: 42, w: 637, h: 74 },
  colour: { x: 39, y: 121, w: 760, h: 147 },
  reels: { x: 156, y: 131, w: 526, h: 126 },
  slots: { x: 40, y: 270, w: 196, h: 51 },
};

export function detailedTapeSvg(tape, index, icons = {}, opts = {}) {
  const id = uid();
  const preset = presetFor(tape, { forceColour: true });
  const name = tape.name || '';
  const placeholder = !name && opts.placeholder;
  const content = 'M0 51.25L40 4H721L760 50.6667V284H0V51.25Z';
  const items = tape.items || [];
  const slots = [];
  const shown = items.length > 4 ? 3 : items.length;
  for (let i = 0; i < shown; i++) slots.push(slot(items[i], i, icons));
  if (items.length > 4) {
    const x = 45.556 + 48 * 3;
    slots.push(`<g class="slot"><rect x="${x}" y="275.5" width="40" height="40" rx="8" fill="#0E0E0E"/>
      <text class="slot-more" x="${x + 20}" y="302" text-anchor="middle">+${items.length - 3}</text></g>`);
  }
  return `<svg class="tape tape--detailed" viewBox="-1.5 0 843 442" xmlns="http://www.w3.org/2000/svg">
    <defs>
      ${grain(`${id}-gb`, 0.5, ['rgba(95,95,95,0.25)'])}
      <clipPath id="${id}-slotclip"><rect width="40" height="40" rx="8"/></clipPath>
    </defs>
    <rect x="-1.444" y="0.556" width="843" height="440" rx="12" fill="#292929" filter="url(#${id}-gb)"/>
    <path transform="translate(38.556 32.556)" d="${content}" fill="#0E0E0E"/>
    <path transform="translate(38.556 36.556)" d="${content}" fill="#FEFEFE"/>
    ${screw(818.56, 20.56, 32)}
    ${screw(20, 417.56, 32, 180)}
    ${screw(19.56, 22.56, 32, -49.56)}
    ${screw(820, 419.56, 32, 130.44)}
    ${bottom(118.556, 333.556, 4.4211)}
    <g transform="translate(39 121)">${colourBand(preset, { id: `${id}-band` })}</g>
    <line x1="114.556" y1="103.556" x2="722.556" y2="103.556" stroke="#0E0E0E" stroke-width="2"/>
    <text class="label-name${placeholder ? ' is-placeholder' : ''}" x="418.5" y="96" text-anchor="middle">${esc(name || opts.placeholder || '')}</text>
    <g class="icon-slots">${slots.join('')}</g>
    <text class="label-number" x="794.556" y="313" text-anchor="end">${tapeNumber(index)}</text>
    ${lengthLabel(tape) ? `<g class="length-badge" data-right="794.556"><rect x="0" y="279" width="0" height="32" rx="7" fill="#0E0E0E"/><text x="0" y="301.5" text-anchor="middle">${lengthLabel(tape)}</text></g>` : ''}
  </svg>`;

  function slot(item, i) {
    const x = 45.556 + 48 * i;
    const icon = icons[item.id];
    if (opts.missing?.has(item.id)) {
      return `<g class="slot"><rect x="${x}" y="275.5" width="40" height="40" rx="8" fill="#0E0E0E"/>
        <g transform="translate(${x + 8} 283.5)" fill="none" stroke="#FF4F1E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 3l10 17H2z"/><path d="M12 10v4M12 17v.01"/></g></g>`;
    }
    // Favicons are often dark, so links sit on a white tile.
    const inner =
      icon && item.type === 'link'
        ? `<rect x="${x + 3}" y="278.5" width="34" height="34" rx="6" fill="#FEFEFE"/>
         <image href="${esc(icon)}" x="${x + 8}" y="283.5" width="24" height="24" preserveAspectRatio="xMidYMid meet"/>`
        : icon
          ? `<image href="${esc(icon)}" x="${x + 2}" y="277.5" width="36" height="36" preserveAspectRatio="xMidYMid meet"/>`
          : item.type === 'link'
            ? `<g transform="translate(${x + 8} 283.5)" fill="none" stroke="#FEFEFE" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
             <path d="M10 14a5 5 0 0 0 7.07 0l4-4a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 10a5 5 0 0 0-7.07 0l-4 4a5 5 0 0 0 7.07 7.07l1.5-1.5"/></g>`
            : '';
    return `<g class="slot"><rect x="${x}" y="275.5" width="40" height="40" rx="8" fill="#0E0E0E"/>${inner}</g>`;
  }
}

function lengthBadgeShelf(tape) {
  const label = tape && tape.items?.length !== undefined ? lengthLabel(tape) : null;
  if (!label) return '';
  const w = 6.2 + label.length * 4.1;
  const x = 172 - w;
  return `<g class="length-badge length-badge--shelf"><rect x="${x.toFixed(2)}" y="10.6" width="${w.toFixed(2)}" height="7.4" rx="1.6" fill="#0E0E0E"/>
    <text x="${(x + w / 2).toFixed(2)}" y="16.15" text-anchor="middle">${label}</text></g>`;
}

// Size and place the big tape's length badge just left of the tape number.
export function placeLengthBadge(svg) {
  const g = svg?.querySelector('.length-badge:not(.length-badge--shelf)');
  if (!g) return;
  const num = svg.querySelector('.label-number');
  const text = g.querySelector('text');
  const rect = g.querySelector('rect');
  const padX = 10;
  const w = text.getComputedTextLength() + padX * 2;
  const right = Number(g.dataset.right) - num.getComputedTextLength() - 14;
  rect.setAttribute('x', (right - w).toFixed(1));
  rect.setAttribute('width', w.toFixed(1));
  text.setAttribute('x', (right - w / 2).toFixed(1));
}

// Shrink long names on the shelf band until they fit, ending with "…".
export function fitShelfNames(root) {
  for (const text of root.querySelectorAll('.band-text')) {
    const nameEl = text.querySelector('.tape-name');
    const full = nameEl.textContent;
    let n = full.length;
    while (text.getComputedTextLength() > 160 && n > 1) {
      n--;
      nameEl.textContent = full.slice(0, n).trimEnd() + '…';
    }
  }
}

export function fitDetailedName(svg) {
  const el = svg.querySelector('.label-name');
  if (!el) return;
  const full = el.textContent;
  let n = full.length;
  while (el.getComputedTextLength() > 600 && n > 1) {
    n--;
    el.textContent = full.slice(0, n).trimEnd() + '…';
  }
}
