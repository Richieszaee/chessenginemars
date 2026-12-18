// Draws the move-classification badges we generate ourselves, in chess.com's
// flat style: one solid disc, one bold white glyph, no gradient.
// Runs at 8x and is lanczos-downscaled to the 72px the extension embeds.
//   node tools/gen-badges.js
//
// Proportions are taken from chess.com's own artwork so these sit correctly
// beside the badges that ship as-is:
//   single "?" 26x48, "?!" 40x42, single "!" ~8x41, all centred in a 72px disc.
const sharp = require('/home/user/chessenginemars/.devcheck/node_modules/sharp');
const fs = require('fs');
const ROOT = '/home/user/chessenginemars/';
const S = 8, SIZE = 72, C = SIZE / 2, R = C - 1.5;

// "!" — rounded bar and a dot, centred on the origin, `h` tall for the bar
function bang(barW, barH, dotR, gap) {
  const top = -(barH + gap + dotR * 2) / 2;
  return `<rect x="${-barW / 2}" y="${top}" width="${barW}" height="${barH}" rx="${barW / 2}"/>` +
    `<circle cx="0" cy="${top + barH + gap + dotR}" r="${dotR}"/>`;
}

// "?" — a fat hook that curves into a stem, plus the dot. Stroke 10 units, so
// the ink box lands at about 26 x 48 like chess.com's.
function query(stroke) {
  const sw = stroke || 10;
  return `<path d="M -8.35 -6.0 A 8.5 8.5 0 1 1 5.4 -3.6
      C 3.2 0.2, 0.9 2.4, 0.9 6.2 L 0.9 9.4"
      fill="none" stroke="#fff" stroke-width="${sw}"
      stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="0.9" cy="16.4" r="4.5"/>`;
}

function svgFor(fill, glyph, scale) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE * S}" height="${SIZE * S}"
    viewBox="0 0 ${SIZE} ${SIZE}">
    <circle cx="${C}" cy="${C}" r="${R}" fill="${fill}"/>
    <circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="rgba(0,0,0,.15)" stroke-width=".9"/>
    <g transform="translate(${C},${C}) scale(${scale || 1})" fill="#fff">${glyph}</g>
  </svg>`;
}

const BADGES = {
  // chess.com paints Great as a flat steel blue with a chunky "!". The old art
  // here was a dull slate gradient, which is what looked wrong beside the rest.
  great: { fill: '#6990b5', glyph: bang(8.4, 28.5, 4.7, 2.2) },
  // chess.com's Tricky: purple disc, white "?!" filling the disc like the rest
  tricky: {
    fill: '#7a66f4',
    glyph: `<g transform="translate(4.03,0) scale(1.03)">` +
      `<g transform="translate(-9.4,0)">${query(11.4)}</g>` +
      `<g transform="translate(11.6,0.3)">${bang(7.6, 27, 4.4, 2.0)}</g></g>`,
    scale: 1
  }
};

(async () => {
  const outDir = ROOT + 'img/classifications/';
  for (const [name, b] of Object.entries(BADGES)) {
    const big = await sharp(Buffer.from(svgFor(b.fill, b.glyph, b.scale))).png().toBuffer();
    const small = await sharp(big).resize(SIZE, SIZE, { kernel: 'lanczos3' }).png().toBuffer();
    fs.writeFileSync(outDir + name + '.png', small);
    fs.writeFileSync('/tmp/badge-' + name + '.png', await sharp(big).resize(144, 144).png().toBuffer());
    console.log('wrote', name + '.png', small.length, 'bytes');
  }
  // contact sheet against the badges that ship as-is
  const order = ['great', 'tricky', 'brilliant', 'inaccuracy', 'mistake', 'blunder', 'best', 'excellent', 'good', 'miss'];
  const tiles = [];
  for (const n of order) {
    tiles.push(await sharp(outDir === ROOT + 'img/classifications/' && !['great', 'tricky'].includes(n)
      ? outDir + n + '.png' : '/tmp/badge-' + n + '.png').resize(144, 144).png().toBuffer());
  }
  await sharp({ create: { width: 5 * 150, height: 2 * 150, channels: 4, background: '#3a3a3a' } })
    .composite(tiles.map((t, i) => ({ input: t, left: (i % 5) * 150, top: Math.floor(i / 5) * 150 })))
    .png().toFile('/tmp/badges-row.png');
})();
