// Regenerates icons.js from img/classifications/*.png (raw bytes, no re-encode,
// so badges that did not change keep byte-identical data URIs).
//   node tools/embed-icons.js
const fs = require('fs');
const ROOT = '/home/user/chessenginemars/';
const DIR = ROOT + 'img/classifications/';

// chess.com's fills, sampled from their own review screens
const COLOR = {
  brilliant: '#19beef',
  great: '#6990b5',      // flat steel blue (was a dull #50708a)
  tricky: '#7a66f4',     // purple
  best: '#80b54b',
  excellent: '#81b64c',
  good: '#77915f',
  book: '#d29e75',
  inaccuracy: '#f7c631',
  mistake: '#ffa459',
  blunder: '#fa412d',
  miss: '#fe7668',
  forced: '#95af8c',
  none: '#6f7e8a'
};
const ORDER = ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book',
  'inaccuracy', 'mistake', 'blunder', 'miss', 'forced'];

const data = ORDER.filter((k) => fs.existsSync(DIR + k + '.png')).map((k) => {
  const b64 = fs.readFileSync(DIR + k + '.png').toString('base64');
  return '    ' + k + ": '" + b64 + "'";
});

const head = `// Bossfrommars — move-classification icons.
// chess.com's own "Move Classification" badge artwork, embedded as inline PNG
// data URIs (72×72, lanczos-downscaled from the originals). Nothing to fetch,
// nothing for chess.com's CSP to block, crisp at every size we draw.
// Source art: img/classifications/*.png
// great.png and tricky.png are drawn by tools/gen-badges.js; run
// tools/embed-icons.js after changing any of them.
(function () {
  // disc colour sampled from each badge, for square tints and accents
  const COLOR = {
`;

const mid = `  };

  const DATA = {
`;

const tail = `  };

  function color(key) { return COLOR[key] || COLOR.none; }
  function src(key) { return DATA[key] ? 'data:image/png;base64,' + DATA[key] : ''; }

  // <img> — panel, pop-up and recent-moves strip
  function img(key, cls) {
    if (!DATA[key]) return '';
    return '<img class="bfm-ic' + (cls ? ' ' + cls : '') + '" src="' + src(key) +
      '" alt="" draggable="false" decoding="async">';
  }

  // the badge as a standalone element
  function disc(key, cls) {
    return '<span class="bfm-disc" data-q="' + key + '" style="--q:' + color(key) + '">' +
      img(key) + '</span>';
  }

  // inside the board's own <svg>: <image> keeps it crisp at any size
  function boardBadge(key, cx, cy, size) {
    if (!DATA[key]) return '';
    return '<image class="bfm-badge-mark" href="' + src(key) + '" x="' + (cx - size / 2) +
      '" y="' + (cy - size / 2) + '" width="' + size + '" height="' + size +
      '" preserveAspectRatio="xMidYMid meet"/>';
  }

  // chess.com tints the squares of the graded move
  function squareTint(key, xy, size, strength) {
    return '<rect x="' + xy[0] + '" y="' + xy[1] + '" width="' + size + '" height="' + size +
      '" fill="' + color(key) + '" opacity="' + (strength || .5) + '"/>';
  }

  window.BFMIcons = { COLOR, DATA, color, src, img, disc, boardBadge, squareTint };
})();
`;

const colors = Object.entries(COLOR).map(([k, v]) => "    " + k + ": '" + v + "'").join(',\n');
fs.writeFileSync(ROOT + 'icons.js', head + colors + '\n' + mid + data.join(',\n') + '\n' + tail);
console.log('icons.js rewritten with', data.length, 'badges');
