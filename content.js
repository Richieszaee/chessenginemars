// Bossfrommars Analysis — content script for chess.com
// Live arrows, eval bar and chess.com-style move labels (Brilliant, Great, Best, Blunder…)
(function () {
  const Chess = window.BFMChess;
  const R = window.BFMReview;
  const I = window.BFMIcons;

  const DEFAULTS = {
    on: true, moves: 3, depth: 20, evalbar: 1, min: false, x: null, y: null, bgImage: '',
    labels: true, popup: true, boardBadge: true, book: true, force: false,
    evalOnly: false
  };
  const S = Object.assign({}, DEFAULTS);

  let pageFen = null, pageFlipped = null, pageOver = false;
  let port = null, lastFen = null, lines = [], linesFen = null;
  let state = 'idle', nps = 0, engineName = '', loadingText = '';
  let pendingCheck = null;      // move waiting to be classified
  let chain = [];               // [{fen, san}] positions we have walked through
  // header glyphs as SVG — immune to page fonts / missing symbols
  const ICO = {
    gear: '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="8" cy="8" r="2.35"/>' +
      '<path d="M8 1.6v1.7M8 12.7v1.7M14.4 8h-1.7M3.3 8H1.6M12.5 3.5l-1.2 1.2M4.7 11.3l-1.2 1.2M12.5 12.5l-1.2-1.2M4.7 4.7 3.5 3.5"/></svg>',
    min: '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round"><path d="M4 8h8"/></svg>',
    plus: '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round"><path d="M8 4v8M4 8h8"/></svg>',
    dot: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.4" ' +
      'fill="none" stroke="currentColor" stroke-width="1.5" opacity=".55"/></svg>'
  };

  let lastRecord = null;        // most recently labelled move
  let moveLog = [];             // labelled moves for the recent strip
  let hoverIdx = -1;
  let graded = [];              // every graded move this session, for the summary
  let labelsLost = false;       // couldn't grade a move because we had no prior eval
  let archivePage = false;      // finished-game / archive page (stepping through a score)
  let panel = null, bar = null, toastEl = null, toastTimer = 0;
  const MIN_DEPTH = 11;         // label once the new position has some depth
  // Bullet/blitz produce a new position every second or two. When that happens
  // we ask the engine to return a usable evaluation almost immediately instead
  // of holding the label until depth 11, which otherwise made it look like the
  // extension was playing the moves itself.
  const QUICK_DEPTH = 6;        // enough for a label, not enough to stall
  const QUICK_MS = 900;         // a move inside this window counts as "fast"
  let lastMoveAt = 0, quick = false;

  // ---------- settings ----------
  // Boot from a task, never inline: the panel reads module state that is
  // declared further down this file, and a storage implementation that answers
  // synchronously would otherwise hit a temporal-dead-zone error mid-build
  // (a half-built panel with no working switches).
  const boot = () => { buildPanel(); renderAll(); };
  try {
    chrome.storage.local.get('bfm', (r) => {
      const v = (r && r.bfm) || {};
      for (const k in S) if (k in v) S[k] = v[k];
      setTimeout(boot, 0);
    });
  } catch (e) { setTimeout(boot, 0); }
  function save() { try { chrome.storage.local.set({ bfm: S }); } catch (e) {} }
  function applyPanelBackground() {
    if (!panel) return;
    if (S.bgImage) panel.style.setProperty('--bfm-user-bg', `url("${S.bgImage}")`);
    else panel.style.removeProperty('--bfm-user-bg');
    const clear = panel.querySelector('.bfm-bg-clear');
    if (clear) clear.hidden = !S.bgImage;
  }

  // ---------- data from the page world ----------
  window.addEventListener('message', (e) => {
    if (!e.data || e.data.__bfm !== 'pos') return;
    if (e.source && e.source !== window) return;
    pageFen = e.data.fen || null;
    pageFlipped = typeof e.data.flipped === 'boolean' ? e.data.flipped : null;
    pageOver = !!e.data.over;
  });

  // ---------- engine port ----------
  function getPort() {
    if (port) return port;
    try {
      port = chrome.runtime.connect({ name: 'tab' });
      port.onMessage.addListener(onEngine);
      port.onDisconnect.addListener(() => {
        port = null;
        if (lastFen) { const f = lastFen; lastFen = null; setTimeout(() => request(f), 200); }
      });
    } catch (e) { port = null; }
    return port;
  }
  function request(fen) {
    lastFen = fen; lines = []; linesFen = fen; state = 'thinking'; loadingText = '';
    // in quick mode stop early so a label lands before the next move
    const depth = quick ? Math.min(S.depth, QUICK_DEPTH) : S.depth;
    const p = getPort();
    if (p) p.postMessage({ type: 'go', fen, multipv: S.moves, depth, engine: 'lite' });
    renderAll();
  }
  function stop() {
    if (lastFen && port) { try { port.postMessage({ type: 'stop' }); } catch (e) {} }
    lastFen = null; lines = []; linesFen = null; state = 'idle'; pendingCheck = null;
  }
  function onEngine(m) {
    if (m.type === 'error') { state = 'error'; renderPanel(); return; }
    if (m.type === 'status') { if (m.fen === lastFen && !lines[0]) { loadingText = m.text; renderPanel(); } return; }
    if (m.fen !== lastFen) return;
    if (m.engine) engineName = m.engine;
    if (m.type === 'info') {
      lines[m.mpv - 1] = m;
      if (m.mpv === 1) nps = m.nps;
      if (m.mpv === 1 && state === 'done') state = 'thinking';
      maybeFinalize();
      schedule();
    } else if (m.type === 'done') {
      state = 'done';
      maybeFinalize();
      schedule();
    }
  }
  let raf = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderAll(); }); }

  // ---------- board reading ----------
  function boardEl() {
    // Prefer chess.com's own board element. Any element carrying a "board"
    // class is considered only as a fallback, and a candidate must look like a
    // board (roughly square, at least 8 pieces) — a loose [class*="board"]
    // match can otherwise resolve to a page-wide layout wrapper, which put the
    // eval bar at the far edge of the window.
    const strict = document.querySelectorAll(
      'wc-chess-board, chess-board, #board-single, #board-play-computer, #board-vs-personalities');
    for (const b of strict) if (looksLikeBoard(b)) return b;
    const loose = document.querySelectorAll('.board, [class*="board"]');
    for (const b of loose) if (looksLikeBoard(b, true)) return b;
    return null;
  }
  function looksLikeBoard(b, strictish) {
    if (!b.querySelector || !b.querySelector('.piece')) return false;
    const r = b.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) {
      const ratio = r.width / r.height;
      // a board is square; a page wrapper is not
      if (ratio < 0.66 || ratio > 1.5) return false;
      if (strictish && r.width > innerHeight) return false;
    }
    return true;
  }
  function sqOf(el) { for (const c of el.classList) { const m = /^square-(\d)(\d)$/.exec(c); if (m) return [+m[1] - 1, +m[2] - 1]; } return null; }
  function domFen(b) {
    const g = Array.from({ length: 8 }, () => Array(8).fill(null));
    let n = 0;
    b.querySelectorAll('.piece').forEach((p) => {
      let t = null; for (const c of p.classList) if (/^[wb][prnbqk]$/.test(c)) t = c;
      const s = sqOf(p); if (!t || !s) return;
      g[7 - s[1]][s[0]] = t[0] === 'w' ? t[1].toUpperCase() : t[1]; n++;
    });
    if (n < 2) return null;
    // ----.highlight is chess.com's last-move marker, but it is also used for
    // hover / selected squares. Prefer the specific hint class and only accept a
    // marker on a square that really holds a piece of the side that just moved.
    let turn = null;
    const marks = b.querySelectorAll('.highlight, .highlight-hint, [class*="last-move"]');
    for (const h of marks) {
      const s = sqOf(h); if (!s) continue;
      const pc = g[7 - s[1]][s[0]];
      if (!pc) continue;
      const specific = h.classList.contains('highlight-hint') || /last-move/.test(h.className);
      const t = pc === pc.toUpperCase() ? 'b' : 'w';
      if (specific) { turn = t; break; }
      if (turn === null) turn = t;
    }
    if (turn === null) turn = 'w';
    const place = g.map((r) => { let o = '', e = 0; for (const c of r) { if (!c) e++; else { if (e) o += e; e = 0; o += c; } } return o + (e || ''); }).join('/');
    let cs = '';
    if (g[7][4] === 'K') { if (g[7][7] === 'R') cs += 'K'; if (g[7][0] === 'R') cs += 'Q'; }
    if (g[0][4] === 'k') { if (g[0][7] === 'r') cs += 'k'; if (g[0][0] === 'r') cs += 'q'; }
    let fen = `${place} ${turn} ${cs || '-'} - 0 1`;
    if (!legalFen(fen)) { fen = `${place} ${turn === 'w' ? 'b' : 'w'} ${cs || '-'} - 0 1`; if (!legalFen(fen)) return null; }
    return fen;
  }
  const fenMemo = new Map();
  function memo(key, fn) {
    if (fenMemo.has(key)) return fenMemo.get(key);
    const v = fn();
    if (fenMemo.size > 400) fenMemo.clear();
    fenMemo.set(key, v);
    return v;
  }
  function legalFen(fen) { return memo('L' + fen, () => legalFenRaw(fen)); }
  function legalFenRaw(fen) {
    try {
      const c = new Chess();
      if (!c.validate_fen(fen).valid) return false;
      c.load(fen);
      const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-';
      const o = new Chess(p.join(' '));
      if (o.in_check()) return false;
      const b = c.board().flat().filter(Boolean);
      return b.filter((x) => x.type === 'k' && x.color === 'w').length === 1 &&
             b.filter((x) => x.type === 'k' && x.color === 'b').length === 1;
    } catch (e) { return false; }
  }
  function currentFen(b) {
    if (pageFen && legalFen(pageFen)) return pageFen;
    return domFen(b);
  }
  // Orientation must come from how the board is actually painted, not from
  // chess.com's option object: on archive/replay pages getOptions() reports the
  // default while the board is drawn from White's view, which mirrored every
  // arrow. A square's on-screen position is authoritative.
  //
  //   not flipped: a-file on the left, rank 1 at the bottom (a1 bottom-left)
  //   flipped:     h-file on the left, rank 1 at the top    (a1 top-right)
  function domFlipped(b) {
    const br = b.getBoundingClientRect();
    if (!br || br.width < 40) return undefined;
    const midX = br.left + br.width / 2, midY = br.top + br.height / 2;
    const els = b.querySelectorAll('[class*="square-"]');
    let votesFlip = 0, votesNorm = 0;
    for (let i = 0; i < els.length; i++) {
      const s = sqOf(els[i]);
      if (!s) continue;
      const r = els[i].getBoundingClientRect();
      if (!r || r.width < 2) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const rightHalf = x > midX, bottomHalf = y > midY;
      // file 0 (a-file) sits on the left when not flipped, on the right when flipped
      if (s[0] === 0) { if (rightHalf) votesFlip++; else votesNorm++; }
      else if (s[0] === 7) { if (rightHalf) votesNorm++; else votesFlip++; }
      // rank 1 sits at the bottom when not flipped, at the top when flipped
      if (s[1] === 0) { if (bottomHalf) votesNorm++; else votesFlip++; }
      else if (s[1] === 7) { if (bottomHalf) votesFlip++; else votesNorm++; }
    }
    if (votesFlip === 0 && votesNorm === 0) return undefined;
    return votesFlip > votesNorm;
  }

  // The playing area (the 8x8 of squares), which is NOT always the board
  // element: chess.com puts rank/file coordinates and sometimes promotion or
  // status strips inside it. Measuring the element instead put the eval bar far
  // off to the left of the page and drew arrows outside the board.
  // Returns null while the board is not measurable, so callers can fall back.
  function playRect(b) {
    const r = boardRect(b);
    if (r) return r;
    const bx = b.getBoundingClientRect();
    if (!bx || bx.width < 40) return null;
    return { left: bx.left, top: bx.top, width: bx.width, height: bx.height, approx: true };
  }

  function isFlipped(b) {
    const dom = domFlipped(b);
    if (dom !== undefined) return dom;
    if (b.classList.contains('flipped')) return true;
    return pageFlipped !== null ? pageFlipped : false;
  }

  function allowedHere() {
    if (S.force) return 'ok';
    const p = location.pathname;
    if (/^\/analysis(\/|$)/.test(p)) return 'ok';
    if (/^\/(play\/)?(computer|bots?)(\/|$)/.test(p)) return 'ok';
    if (/^\/game\/(computer|bot)(\/|$)/.test(p)) return 'ok';
    if (/^\/play(\/|$)/.test(p)) return 'ok';
    if (/^\/game(\/|$)/.test(p)) return 'ok';
    // finished games / archives — e.g. a World Championship game page at
    // /events/2026-fide-chess-world-championship/08/Gukesh_D-Sindarov_Javokhir
    // Arrows, eval and move labels all work here.
    if (/^\/(events|live|tournaments?|games?)(\/|$)/.test(p)) return 'ok';
    return 'off';
  }
  function boardKey(fen) { return fen.split(' ').slice(0, 2).join(' '); }
  function moveBetween(fromFen, toFen) {
    try {
      const target = boardKey(toFen);
      const c = new Chess(fromFen);
      for (const m of c.moves({ verbose: true })) {
        const t = new Chess(fromFen);
        const r = t.move({ from: m.from, to: m.to, promotion: m.promotion });
        if (r && boardKey(t.fen()) === target) return { from: r.from, to: r.to, san: r.san, piece: r.piece, color: r.color, flags: r.flags, promotion: r.promotion, before: fromFen, after: toFen };
      }
    } catch (e) {}
    return null;
  }
  function sideToMove(fen) { return (fen.split(' ')[1] || 'w'); }
  function gameOverFen(fen) { return memo('O' + fen, () => { try { return new Chess(fen).game_over(); } catch (e) { return false; } }); }

  // ---------- move labels ----------
  function keyOf(fen) { return fen.split(' ').slice(0, 2).join(' '); }

  function samePos(a, b) { return !!a && !!b && keyOf(a) === keyOf(b); }

  // record a new position; keeps the SAN chain so the opening book works
  let plyBase = 0;              // plies trimmed off the front of the chain
  function visit(fen, prevFen) {
    // keep the move chain in sync even before the user enables labels
    if (!chain.length) {
      chain.push({ fen, san: null, ply: plyBase });
      return;
    }
    const last = chain[chain.length - 1];
    if (samePos(last.fen, fen)) { last.fen = fen; return; }
    if (prevFen && samePos(prevFen, last.fen)) {
      const mv = moveBetween(last.fen, fen);
      if (mv) {
        chain.push({ fen, san: mv.san, ply: last.ply + 1 });
        if (chain.length > 48) { chain.shift(); plyBase = Math.max(plyBase, chain[0].ply); }
        return;
      }
    }
    // jumped (new game, page swapped, user rewound) — restart the chain
    chain = [{ fen, san: null, ply: 0 }];
    plyBase = 0;
    moveLog = [];
    lastRecord = null;
    labelsLost = false;
  }

  function noteTransition(prevFen, prevLines, newFen) {
    pendingCheck = null;
    if (!S.labels) return;
    const bestLine = prevLines && prevLines[0];
    const mv = moveBetween(prevFen, newFen);
    if (!mv) return;
    if (!bestLine || !bestLine.pv || !bestLine.pv[0]) {
      // no reference evaluation (page loaded mid-game, or analysis was off for a moment)
      if (S.labels && sanSequence().length) labelsLost = true;
      return;
    }
    const cur = chain.length ? chain[chain.length - 1].ply : 0;
    pendingCheck = { prevFen, prevLines: prevLines.slice(), mv, at: Date.now(), seqBefore: sanSequence(), plyBefore: cur };
  }

  function sanSequence() {
    return chain.filter((c) => c.san).map((c) => c.san);
  }

  function commit(rec) {
    lastRecord = rec;
    graded.push(rec);
    if (graded.length > 300) graded.shift();
    moveLog.push(rec);
    if (moveLog.length > 24) moveLog.shift();
    pendingCheck = null;
    if (S.popup && !S.evalOnly && rec.label !== 'forced' && rec.label !== 'none') showToast(rec);
    renderAll();
  }

  function buildRecord(playedCp, bestCp, secondCp, opts) {
    const pc = pendingCheck;
    const turn = sideToMove(pc.prevFen);
    const wpFor = (v) => (turn === 'w' ? R.winProb(v) : 1 - R.winProb(v));
    const gap = secondCp === null || secondCp === undefined ? null : (wpFor(bestCp) - wpFor(secondCp)) * 100;
    const bestUci = pc.prevLines[0].pv[0];
    const playedUci = pc.mv.from + pc.mv.to + (pc.mv.promotion || '');
    const facts = R.facts(pc.prevFen, pc.mv, bestUci, gap);
    // did the engine's own choice create the same kind of threat? if so the
    // position was simply like that and the move is not "tricky"
    const bestThreat = (() => {
      try {
        const c = new Chess(pc.prevFen);
        const b = c.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] });
        return b ? R.threatOf(pc.prevFen, b) : null;
      } catch (e) { return null; }
    })();
    const seq = (pc.seqBefore || []).concat([pc.mv.san]);
    const book = !!(S.book && R.isBook(seq));
    const label = R.classify({
      fen: pc.prevFen, playedUci, bestUci, bestCp, secondCp, playedCp,
      book, facts, bestThreat, forced: facts.onlyMove, mateAfter: !!(opts && opts.mated)
    });
    // chess.com's DOM exposes no move counter, so number moves from the ply we
    // have counted since the game started: 1. / 1… / 2. / 2… …
    const moveNo = Math.max(1, Math.floor(((pc.plyBefore || 0) + 1) / 2) + 1);
    return {
      san: pc.mv.san, label, drop: R.clamp((wpFor(bestCp) - wpFor(playedCp)) * 100, 0, 100),
      cp: playedCp, bestCp, to: pc.mv.to, from: pc.mv.from, color: pc.mv.color,
      moveNo, ply: seq.length, fenAfter: opts && opts.fenAfter ? opts.fenAfter : lastFen, book,
      bestSan: (() => { try { const c = new Chess(pc.prevFen);
        const b = c.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] });
        return b ? b.san : ''; } catch (e) { return ''; } })()
    };
  }

  function maybeFinalize() {
    if (!pendingCheck || !lastFen) return;
    const overNow = state === 'over' || gameOverFen(lastFen);
    const cur = lines[0];
    const bestCp = (() => { const b = pendingCheck.prevLines[0]; return b ? R.evalOf(b) : null; })();
    if (bestCp === null) { pendingCheck = null; return; }
    let playedCp = cur ? R.evalOf(cur) : null;
    if (playedCp === null) {
      if (!overNow) return;
      playedCp = sideToMove(lastFen) === 'w' ? -(R.MATE - 100) : (R.MATE - 100);
    }
    const needDepth = quick ? QUICK_DEPTH : MIN_DEPTH;
    if (cur && !overNow && cur.depth < needDepth && state !== 'done') return;
    const secondCp = pendingCheck.prevLines[1] ? R.evalOf(pendingCheck.prevLines[1]) : null;
    commit(buildRecord(playedCp, bestCp, secondCp, { fenAfter: lastFen }));
  }

  // a checkmate delivered on the board: no engine lines needed
  function finalizeMate() {
    if (!pendingCheck) return;
    const bestLine = pendingCheck.prevLines[0];
    const bestCp = bestLine ? R.evalOf(bestLine) : null;
    if (bestCp === null) { pendingCheck = null; return; }
    const overFen = pendingCheck.mv.after;
    const playedCp = sideToMove(overFen) === 'w' ? -(R.MATE - 100) : (R.MATE - 100);
    commit(buildRecord(playedCp, bestCp, null, { fenAfter: overFen, mated: true }));
  }

  // ---------- arrows ----------
  // chess.com Game Review colours: green for the best move, blue for the rest
  const BEST = '#81b64c', ALT = '#4a90d9', RED = '#ca3431';
  const D = window.BFMDraw;
  function xy(sq, flip) { const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1; return flip ? [7 - f + .5, r + .5] : [f + .5, 7 - r + .5]; }

  function arrowFor(u, flip, color, opts) {
    const [ax, ay] = xy(u.slice(0, 2), flip), [bx, by] = xy(u.slice(2, 4), flip);
    const fx = Math.abs(bx - ax), fy = Math.abs(by - ay);
    const knight = (fx === 1 && fy === 2) || (fx === 2 && fy === 1);
    return D.arrow(ax, ay, bx, by, color, Object.assign({ knight }, opts || {}));
  }
  function svgFor(b) {
    // Exactly one overlay may exist. chess.com re-renders the board and can
    // clone our <svg> along with its own children; the clone is stale (it keeps
    // the CSS inset:0 box instead of the measured squares), so leaving it in
    // place drew every arrow and badge twice, a gutter apart.
    let s = null;
    for (const el of document.querySelectorAll('svg.bfm-svg')) {
      if (!s && el.parentNode === b) { s = el; continue; }
      el.remove();
    }
    if (!s) {
      s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('class', 'bfm-svg'); s.setAttribute('viewBox', '0 0 8 8');
      s.setAttribute('preserveAspectRatio', 'none');
      b.appendChild(s);
    }
    // The CSS default is inset:0, which is exactly right whenever the board
    // element IS the 8x8 area (it is on chess.com: the pieces are positioned in
    // element space). Only re-pin when the measured squares disagree with the
    // element by more than a couple of pixels - otherwise a bad measurement
    // drags the arrows off the board entirely.
    const r = boardRect(b);
    const bs = b.getBoundingClientRect();
    const sameAsElement = !r || (bs && Math.abs(r.left - bs.left) < 3 && Math.abs(r.top - bs.top) < 3 &&
      Math.abs(r.width - bs.width) < 4 && Math.abs(r.height - bs.height) < 4);
    if (r && !sameAsElement && bs) {
      const bs = b.getBoundingClientRect();
      const st = s.style;
      // order matters: clear the insets first, then set the box we measured
      st.inset = 'auto';
      st.position = 'absolute';
      st.left = (r.left - bs.left) + 'px';
      st.top = (r.top - bs.top) + 'px';
      st.width = r.width + 'px';
      st.height = r.height + 'px';
    }
    return s;
  }
  // The 8x8 area of the board, measured from the square cells only.
  // Pieces must NOT be used: they carry square-NN classes too, and the union of
  // the *occupied* squares is not the board, which would shrink and offset the
  // whole overlay. If there are no square cells, the board element itself is
  // the 8x8 area (that is where chess.com positions its pieces), so we leave the
  // CSS inset:0 in place.
  function boardRect(b) {
    const br = b.getBoundingClientRect();
    let l = Infinity, t = Infinity, rr = -Infinity, bb = -Infinity, n = 0;
    const els = b.querySelectorAll('[class*="square-"]');
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (isPiece(el)) continue;
      if (!/^square-\d\d$/.test(squareClass(el))) continue;
      const q = el.getBoundingClientRect();
      if (!q || q.width < 2 || q.height < 2) continue;
      n++;
      if (q.left < l) l = q.left;
      if (q.top < t) t = q.top;
      if (q.right > rr) rr = q.right;
      if (q.bottom > bb) bb = q.bottom;
    }
    // need a plausible full board before trusting the measurement
    if (n < 32 || !isFinite(l)) return null;
    const w = rr - l, h = bb - t;
    if (w < 60 || Math.abs(w - h) > Math.max(w, h) * .12) return null;
    if (br && (w > br.width * 1.02 || h > br.height * 1.02)) return null;
    return { left: l, top: t, width: w, height: h };
  }
  function isPiece(el) { return el.classList.contains('piece'); }
  function squareClass(el) {
    const cl = el.classList;
    for (let i = 0; i < cl.length; i++) if (/^square-\d\d$/.test(cl[i])) return cl[i];
    return '';
  }
  // chess.com's own Game Review paints its classification badge inside the
  // board. Putting ours next to it looks like a double icon, so if the site has
  // already graded this move we keep our tints and arrows and drop the badge.
  function siteOwnBadge(b) {
    if (!b) return false;
    return !!(b.querySelector('[class*="classif"]') || b.querySelector('[class*="Classif"]') ||
      b.querySelector('img[src*="classif"]') || b.querySelector('img[src*="Classif"]'));
  }
  function badgeMarkup(rec, flip) {
    const info = R.info(rec.label);
    if (!info.label) return '';
    if (siteOwnBadge(boardEl())) return '';
    const [bx, by] = xy(rec.to, flip);
    return I.boardBadge(rec.label, bx + .34, by - .34, .3);
  }

  // the squares of the graded move, tinted chess.com style
  function tintMarkup(flip) {
    if (!S.boardBadge || !lastRecord || !lastRecord.to) return '';
    const c = I.color(lastRecord.label);
    // xy() gives a square's CENTRE (that is what arrows want). A tint is a
    // 1x1 rectangle, so its corner is the centre minus half a square — without
    // this the highlight lands half a square right and down of the move.
    const corner = (sq) => { const [cx, cy] = xy(sq, flip); return [cx - .5, cy - .5]; };
    const [tx, ty] = corner(lastRecord.to);
    const [fx, fy] = lastRecord.from ? corner(lastRecord.from) : [tx, ty];
    return '<rect class="bfm-tint-from" x="' + fx + '" y="' + fy + '" width="1" height="1" fill="' + c + '" opacity=".16"/>' +
      '<rect class="bfm-tint-to" x="' + tx + '" y="' + ty + '" width="1" height="1" fill="' + c + '" opacity=".3"/>';
  }

  function drawArrows() {
    const b = boardEl(); if (!b) return;
    const s = svgFor(b);
    // Evaluation only: the score and the bar are the whole point, so nothing is
    // drawn on the board — no arrows, no numbers, no tints, no badges.
    if (!S.on || S.evalOnly || allowedHere() !== 'ok' || linesFen !== lastFen) { s.innerHTML = ''; return; }
    const flip = isFlipped(b);
    let h = tintMarkup(flip), nums = '', badges = '';
    const n = Math.min(S.moves, lines.filter(Boolean).length);
    for (let i = n - 1; i >= 0; i--) {   // best move drawn last = on top
      const L = lines[i]; if (!L || !L.pv || !L.pv[0]) continue;
      const dim = hoverIdx >= 0 && hoverIdx !== i;
      const op = dim ? .1 : (i === 0 ? .9 : .38);
      h += arrowFor(L.pv[0], flip, i === 0 ? BEST : ALT, {
        width: i === 0 ? .165 : .118,
        headW: i === 0 ? .46 : .33,
        headL: i === 0 ? .42 : .36,
        bendR: .36,
        opacity: op
      });
      if (!dim && n > 1 && hoverIdx < 0) {
        const [bx, by] = xy(L.pv[0].slice(2, 4), flip);
        nums += D.numberDisc(bx + .27, by - .27, .14, i + 1, i === 0 ? BEST : ALT);
      }
    }
    if (S.boardBadge && lastRecord && !S.min) badges = badgeMarkup(lastRecord, flip);
    s.innerHTML = h + nums + badges;
  }

  // ---------- formatting ----------
  function fmtVal(v) {
    if (v === null || v === undefined) return '–';
    if (R.isMate(v)) return (v > 0 ? 'M' : '-M') + R.mateIn(v);
    const p = v / 100;
    return (p > 0 ? '+' : '') + p.toFixed(1);
  }
  function evalOfLine(L) {
    if (!L) return null;
    if (L.mate !== null && L.mate !== undefined) return R.mateScore(L.mate);
    if (L.cp === null || L.cp === undefined) return null;
    return L.cp;
  }
  function fmtLine(L) { return fmtVal(evalOfLine(L)); }
  function barPct(v) {
    if (v === null || v === undefined) return 50;
    if (R.isMate(v)) return v > 0 ? 100 : 0;
    const cp = Math.max(-1500, Math.min(1500, v));
    return Math.max(3, Math.min(97, 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)));
  }
  function verdict(v) {
    if (v === null || v === undefined) return 'Analysing…';
    if (R.isMate(v)) return `${v > 0 ? 'White' : 'Black'} mates in ${R.mateIn(v)}`;
    const a = Math.abs(v), side = v > 0 ? 'White' : 'Black';
    if (a < 35) return 'Equal position';
    if (a < 100) return `${side} is slightly better`;
    if (a < 250) return `${side} is better`;
    if (a < 500) return `${side} is winning`;
    return `${side} is completely winning`;
  }
  function sanFor(L) {
    try {
      const c = new Chess(linesFen); const u = L.pv[0];
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      return m ? m.san : u;
    } catch (e) { return L.pv[0]; }
  }
  function npsText(v) { if (!v) return ''; return v >= 1e6 ? (v / 1e6).toFixed(1) + ' Mn/s' : Math.round(v / 1000) + ' kn/s'; }

  let placedOnce = false;
  function placePanelDefault(force) {
    if (!panel) return;
    // never fight a position the user dragged the panel to
    if (S.x !== null || S.y !== null) return;
    if (placedOnce && !force) return;
    const b = boardEl();
    const area = b ? playRect(b) : null;
    // the element rect is good enough for a leftover gap (only the arrow
    // overlay needs exact squares), so accept the approximate area here
    if (!area) return;                  // board not rendered yet — retried from tick()
    const col = area.left + area.width;
    placedOnce = true;
    const w = panel.offsetWidth || 322;
    const roomRight = innerWidth - col - 24;      // free space beside the board
    const roomLeft = area.left - 24;
    panel.style.top = '76px';
    panel.style.maxHeight = 'calc(100vh - 92px)';
    if (roomRight >= 280) {
      // tuck into the gap between the board and chess.com's sidebar
      panel.style.left = Math.round(col + 14) + 'px';
      panel.style.right = 'auto';
      panel.style.width = Math.min(322, roomRight) + 'px';
    } else if (roomLeft >= 280) {
      panel.style.left = Math.round(area.left - 14 - w) + 'px';
      panel.style.right = 'auto';
      panel.style.width = Math.min(322, roomLeft) + 'px';
    } else {
      // no room either side: sit over the lower-left of the board, which is
      // where chess.com puts nothing, and let it scroll
      panel.style.left = '14px';
      panel.style.right = 'auto';
      panel.style.top = 'auto';
      panel.style.bottom = '16px';
      panel.style.maxHeight = Math.min(innerHeight - 120, 420) + 'px';
      panel.style.width = '300px';
    }
  }

  // ---------- panel ----------
  function buildPanel() {
    if (panel) return;
    panel = document.createElement('div');
    panel.className = 'bfm-panel';
    panel.innerHTML = `
      <div class="bfm-head">
        <span class="bfm-logo" aria-hidden="true"></span>
        <div class="bfm-brand"><b>Bossfrommars</b><span>LIVE ANALYSIS</span></div>
        <span class="bfm-live" title="Engine status"><i></i></span>
        <button class="bfm-tg" role="switch" aria-label="Toggle analysis" title="Analysis on/off (Alt+A)"></button>
        <button class="bfm-ib bfm-gear" aria-label="Settings" title="Settings (Alt+S)">${ICO.gear}</button>
        <button class="bfm-ib bfm-min" aria-label="Minimise panel" title="Minimise (Alt+M)">${ICO.min}</button>
      </div>
      <div class="bfm-body">
        <div class="bfm-evalrow">
          <div class="bfm-score">–</div>
          <div class="bfm-evalmeta">
            <div class="bfm-bar"><div class="bfm-barw"></div></div>
            <div class="bfm-verdict">Waiting for board…</div>
          </div>
        </div>

        <div class="bfm-lastcard" data-q="none">
          <span class="bfm-qi">${ICO.dot}</span>
          <div class="bfm-lasttext"><b>Last move</b><small>Play a move to get a label</small></div>
          <span class="bfm-qdelta"></span>
        </div>

        <div class="bfm-turn"></div>
        <div class="bfm-list"></div>
        <div class="bfm-recent"></div>
        <div class="bfm-summary"></div>
        <div class="bfm-foot"></div>

        <div class="bfm-set">
          <div class="bfm-setgroup">
            <div class="bfm-setrow bfm-setrow-lead"><span>Evaluation only<small>Score and bar, nothing on the board (Alt+E)</small></span><button class="bfm-sw" data-k="evalOnly" role="switch" title="Evaluation only (Alt+E)"></button></div>
            <div class="bfm-setrow"><span>Move labels</span><button class="bfm-sw" data-k="labels" role="switch"></button></div>
            <div class="bfm-setrow"><span>Label pop-up</span><button class="bfm-sw" data-k="popup" role="switch"></button></div>
            <div class="bfm-setrow"><span>Badge on board</span><button class="bfm-sw" data-k="boardBadge" role="switch"></button></div>
            <div class="bfm-setrow"><span>Opening book</span><button class="bfm-sw" data-k="book" role="switch"></button></div>
            <div class="bfm-setrow"><span>Show on every page</span><button class="bfm-sw" data-k="force" role="switch"></button></div>
          </div>
          <div class="bfm-setgroup">
            <label class="bfm-setrow">Eval bar<select data-k="evalbar"><option value="1">Left of board</option><option value="2">Right of board</option><option value="0">Off</option></select></label>
            <label class="bfm-setrow">Arrows shown<select data-k="moves"><option>1</option><option>2</option><option>3</option><option>4</option></select></label>
            <label class="bfm-setrow">Engine depth<select data-k="depth"><option value="14">14 · fast</option><option value="18">18</option><option value="20">20 · normal</option><option value="24">24 · strong</option><option value="99">∞ · infinite</option></select></label>
          </div>
          <div class="bfm-bg-setting">
            <span class="bfm-bg-label">Panel background</span>
            <div class="bfm-bg-actions">
              <label class="bfm-upload">Choose image<input class="bfm-bg-file" type="file" accept="image/*" aria-label="Upload a panel background image"></label>
              <button class="bfm-bg-clear" type="button">Remove</button>
            </div>
            <small>Stays on this device. Dark images work best.</small>
          </div>
        </div>
      </div>`;
    document.documentElement.appendChild(panel);
    placePanelDefault();
    if (S.x !== null && S.y !== null) {
      const w = panel.offsetWidth || 322, h = panel.offsetHeight || 420;
      S.x = Math.max(8, Math.min(Math.max(8, innerWidth - w - 8), S.x));
      S.y = Math.max(8, Math.min(Math.max(8, innerHeight - Math.min(h, 260)), S.y));
      panel.style.left = S.x + 'px'; panel.style.top = S.y + 'px'; panel.style.right = 'auto';
    }

    panel.querySelectorAll('select').forEach((sel) => {
      sel.value = String(S[sel.dataset.k]);
      sel.onchange = () => {
        S[sel.dataset.k] = +sel.value; save();
        if (sel.dataset.k !== 'evalbar') { const f = lastFen; lastFen = null; pendingCheck = null; if (f) request(f); }
        renderAll();
      };
    });
    panel.querySelectorAll('.bfm-sw').forEach((sw) => {
      const k = sw.dataset.k;
      sw.onclick = () => {
        S[k] = !S[k]; save(); syncSwitches();
        if (k === 'labels' && !S[k]) { labelsLost = false; pendingCheck = null; }
        renderAll();
      };
    });
    syncSwitches();

    const bgFile = panel.querySelector('.bfm-bg-file');
    bgFile.onchange = () => {
      const file = bgFile.files && bgFile.files[0];
      if (!file) return;
      const note = panel.querySelector('.bfm-bg-setting small');
      if (!file.type.startsWith('image/')) { note.textContent = 'Please choose an image file.'; bgFile.value = ''; return; }
      if (file.size > 20 * 1024 * 1024) { note.textContent = 'That image is too large (max 20 MB).'; bgFile.value = ''; return; }
      note.textContent = 'Preparing your image…';
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        try {
          const max = 1200, scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          S.bgImage = canvas.toDataURL('image/webp', .78);
          save(); applyPanelBackground();
          note.textContent = 'Saved on this device. Dark images work best.';
        } catch (e) { note.textContent = 'Could not use that image. Try another.'; }
        URL.revokeObjectURL(url); bgFile.value = '';
      };
      img.onerror = () => { note.textContent = 'Could not read that image. Try another.'; URL.revokeObjectURL(url); bgFile.value = ''; };
      img.src = url;
    };
    panel.querySelector('.bfm-bg-clear').onclick = () => {
      S.bgImage = ''; save(); applyPanelBackground();
      panel.querySelector('.bfm-bg-setting small').textContent = 'Stays on this device. Dark images work best.';
    };
    applyPanelBackground();

    panel.querySelector('.bfm-tg').onclick = toggle;
    panel.querySelector('.bfm-min').onclick = () => { S.min = !S.min; save(); renderPanel(); };
    panel.querySelector('.bfm-gear').onclick = () => panel.classList.toggle('bfm-showset');

    const list = panel.querySelector('.bfm-list');
    list.addEventListener('mouseover', (e) => { const r = e.target.closest('.bfm-mv'); const i = r ? +r.dataset.i : -1; if (i !== hoverIdx) { hoverIdx = i; drawArrows(); } });
    list.addEventListener('mouseleave', () => { hoverIdx = -1; drawArrows(); });

    const head = panel.querySelector('.bfm-head');
    head.addEventListener('pointerdown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      const r = panel.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        const pw = panel.offsetWidth, ph = panel.offsetHeight;
        S.x = Math.max(8, Math.min(Math.max(8, innerWidth - pw - 8), ev.clientX - ox));
        S.y = Math.max(8, Math.min(Math.max(8, innerHeight - ph - 8), ev.clientY - oy));
        panel.style.left = S.x + 'px'; panel.style.top = S.y + 'px'; panel.style.right = 'auto';
      };
      const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); save(); };
      head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up);
    });

    document.addEventListener('keydown', onKey);
    renderPanel();
  }
  function onKey(e) {
    if (!e.altKey) return;
    const k = (e.key || '').toLowerCase();
    if (k === 'a') { toggle(); e.preventDefault(); }
    else if (k === 'm') { S.min = !S.min; save(); renderPanel(); e.preventDefault(); }
    else if (k === 's') { panel.classList.toggle('bfm-showset'); e.preventDefault(); }
    else if (k === 'e') { S.evalOnly = !S.evalOnly; save(); syncSwitches(); renderAll(); e.preventDefault(); }
  }
  function syncSwitches() {
    if (!panel) return;
    panel.querySelectorAll('.bfm-sw').forEach((sw) => {
      const on = !!S[sw.dataset.k];
      sw.classList.toggle('on', on);
      sw.setAttribute('aria-checked', String(on));
    });
    const tg = panel.querySelector('.bfm-tg');
    tg.classList.toggle('on', !!S.on);
    tg.setAttribute('aria-checked', String(!!S.on));
  }
  function toggle() {
    S.on = !S.on; save();
    if (!S.on) { stop(); hideToast(); }
    syncSwitches(); renderAll();
  }
  function message(icon, title, sub, keepCard) {
    const q = (s) => panel.querySelector(s);
    const sc = q('.bfm-score');
    sc.textContent = icon; sc.className = 'bfm-score muted';
    q('.bfm-barw').style.width = '50%';
    q('.bfm-verdict').textContent = title;
    q('.bfm-turn').textContent = sub || '';
    q('.bfm-list').innerHTML = '';
    q('.bfm-foot').textContent = '';
    if (keepCard && lastRecord) return renderLastCard();
    q('.bfm-lastcard').className = 'bfm-lastcard';
    q('.bfm-lastcard').dataset.q = 'none';
    q('.bfm-lastcard .bfm-qi').innerHTML = ICO.dot;
    q('.bfm-lastcard .bfm-lasttext').innerHTML = '<b>Last move</b><small>Play a move to get a label</small>';
    q('.bfm-lastcard .bfm-qdelta').textContent = '';
    q('.bfm-lastcard .bfm-qdelta').className = 'bfm-qdelta';
  }

  // the "last move" card on its own, so every screen can show it
  function renderLastCard() {
    const card = panel.querySelector('.bfm-lastcard');
    if (!lastRecord) {
      card.className = 'bfm-lastcard'; card.dataset.q = 'none';
      card.querySelector('.bfm-qi').innerHTML = I.disc('none');
      card.querySelector('.bfm-lasttext').innerHTML = '<b>Last move</b><small>' +
        (labelsLost ? 'Reload the page to grade moves from here' : 'Play a move to get a label') + '</small>';
      const d0 = card.querySelector('.bfm-qdelta');
      d0.textContent = ''; d0.className = 'bfm-qdelta';
      return;
    }
    const info = R.info(lastRecord.label);
    card.dataset.q = lastRecord.label;
    card.querySelector('.bfm-qi').innerHTML = I.disc(lastRecord.label);
    const better = lastRecord.bestSan && lastRecord.bestSan !== lastRecord.san
      ? ` · better was ${lastRecord.bestSan}` : '';
    card.querySelector('.bfm-lasttext').innerHTML =
      `<b>${info.label || 'Move'} · ${lastRecord.san}</b><small>${
        ['inaccuracy', 'mistake', 'blunder', 'miss'].indexOf(lastRecord.label) >= 0 && better
          ? (info.blurb || '') + better
          : (info.blurb || '')
      }</small>`;
    const d = card.querySelector('.bfm-qdelta');
    if (['inaccuracy', 'mistake', 'blunder', 'miss'].indexOf(lastRecord.label) >= 0) {
      d.textContent = '−' + lastRecord.drop.toFixed(0) + '%';
      d.className = 'bfm-qdelta bad';
    } else if (lastRecord.label === 'brilliant' || lastRecord.label === 'great' ||
      lastRecord.label === 'tricky') {
      d.textContent = '!'; d.className = 'bfm-qdelta good';
    } else { d.textContent = ''; d.className = 'bfm-qdelta'; }
  }
  function renderPanel() {
    if (!panel) return;
    const here = allowedHere(), b = boardEl();
    panel.classList.toggle('bfm-hidden', here === 'off');
    panel.classList.toggle('bfm-minimised', !!S.min);
    panel.classList.toggle('bfm-evalonly', !!S.evalOnly);
    panel.querySelector('.bfm-min').innerHTML = S.min ? ICO.plus : ICO.min;
    panel.querySelector('.bfm-min').setAttribute('aria-label', S.min ? 'Expand panel' : 'Minimise panel');
    const live = panel.querySelector('.bfm-live');
    live.classList.toggle('thinking', S.on && (state === 'thinking' || state === 'idle'));

    if (here === 'ok' && !b) return message('…', 'Looking for the board…', '', true);
    if (!S.on) return message('Off', 'Analysis is off', 'Click the switch or press Alt+A');
    if (state === 'error') return message('!', 'Engine failed to load', 'Try reloading the page');
    if (state === 'over' && !lines[0]) {
      const turnOver = sideToMove(lastFen || '');
      return message('#', 'Game over', lastRecord && lastRecord.label === 'best' && /#/.test(lastRecord.san) ? 'Checkmate — well played' : 'No moves left in this position', true);
    }

    const fresh = linesFen === lastFen && lines[0];
    if (!fresh) return message('…', lastFen ? (loadingText || 'Thinking…') : 'Waiting for board…', '', true);

    const best = lines[0];
    const bestCp = evalOfLine(best);
    const sc = panel.querySelector('.bfm-score');
    sc.textContent = fmtLine(best);
    sc.className = 'bfm-score' + (bestCp !== null && bestCp < 0 ? ' neg' : '');
    panel.querySelector('.bfm-barw').style.width = barPct(bestCp) + '%';
    panel.querySelector('.bfm-verdict').textContent = verdict(bestCp);

    // last move card
    renderLastCard();

    const turn = sideToMove(linesFen);
    panel.querySelector('.bfm-turn').innerHTML =
      `<span class="bfm-pawn ${turn}"></span><span>${turn === 'w' ? 'White' : 'Black'} to move</span>` +
      `<span class="bfm-topn">top ${Math.min(S.moves, lines.filter(Boolean).length)}</span>`;

    let h = '';
    for (let i = 0; i < S.moves; i++) {
      const M = lines[i];
      if (!M || !M.pv[0]) { h += `<div class="bfm-mv empty"><span class="bfm-num">${i + 1}</span><b>…</b></div>`; continue; }
      const v = evalOfLine(M);
      h += `<div class="bfm-mv${i === 0 ? ' top' : ''}" data-i="${i}">
        <span class="bfm-num">${i + 1}</span>
        <b>${sanFor(M)}</b>
        <span class="bfm-pv">${pvText(M)}</span>
        <span class="bfm-e${v !== null && v < 0 ? ' neg' : ''}">${fmtVal(v)}</span>
      </div>`;
    }
    panel.querySelector('.bfm-list').innerHTML = h;

    // recent labelled moves
    const recent = moveLog.slice(-3);
    panel.querySelector('.bfm-recent').innerHTML = recent.length
      ? recent.map((r) => {
        const num = r.moveNo + (r.color === 'w' ? '.' : '…');
        return `<span class="bfm-rm" data-q="${r.label}" title="${R.info(r.label).label}"><i>${num}</i>${r.san}${I.img(r.label, 'bfm-rmi')}</span>`;
      }).join('')
      : '';
    renderSummary();

    panel.querySelector('.bfm-foot').innerHTML =
      `<span class="bfm-dot"></span>${engineName || 'Stockfish 19'} · depth ${best.depth}` +
      (nps ? ` · ${npsText(nps)}` : '') + (state === 'done' ? ' · ready' : ' · thinking') +
      (archivePage ? ' · <span title="Finished/archive game: step through the moves ' +
        'and every position is analysed.">review</span>' : '');
  }
  // chess.com's accuracy curve: a move's score falls with the win-probability
  // it gave up, which is why a 2-point slip still reads as ~91%.
  function moveAccuracy(drop) {
    const d = Math.max(0, Math.min(100, drop || 0));
    const a = 103.1668 * Math.exp(-0.04354 * d) - 3.1669;
    return Math.max(0, Math.min(100, a));
  }
  const SUM_ORDER = ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good',
    'book', 'inaccuracy', 'mistake', 'blunder', 'miss', 'forced'];

  function summary() {
    const counts = {}, acc = { w: [], b: [] };
    for (const r of graded) {
      counts[r.label] = (counts[r.label] || 0) + 1;
      // book and forced moves say nothing about how well someone played
      if (r.label === 'book' || r.label === 'forced' || r.label === 'none') continue;
      if (!r.color) continue;
      acc[r.color].push(moveAccuracy(r.drop));
    }
    const mean = (a) => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
    return { counts, moves: graded.length, white: mean(acc.w), black: mean(acc.b) };
  }
  function renderSummary() {
    if (!panel) return;
    const el = panel.querySelector('.bfm-summary');
    if (!el) return;
    const st = summary();
    if (st.moves < 3) { el.innerHTML = ''; el.classList.remove('show'); return; }
    const chips = SUM_ORDER.filter((k) => st.counts[k])
      .map((k) => `<span class="bfm-sumchip" data-q="${k}" title="${R.info(k).label}">` +
        `${I.img(k, 'bfm-sumi')}<i>${st.counts[k]}</i></span>`).join('');
    const acc = [];
    if (st.white !== null) acc.push(`<span>White <b>${st.white}%</b></span>`);
    if (st.black !== null) acc.push(`<span>Black <b>${st.black}%</b></span>`);
    el.innerHTML =
      `<div class="bfm-sumhead"><span class="bfm-sumname">Session · ${st.moves} moves</span>` +
      `<span class="bfm-sumacc">${acc.join('<i>·</i>') || ''}</span></div>` +
      `<div class="bfm-sumchips">${chips}</div>`;
    el.classList.add('show');
    el.title = 'Accuracy of every graded move. Click to reset.';
    el.onclick = () => { graded = []; renderSummary(); };
  }

  function pvText(M) {
    // a short continuation, rendered in a tiny monospace line
    const pv = (M.pv || []).slice(1, 4);
    if (!pv.length) return '';
    try {
      const c = new Chess(linesFen);
      c.move({ from: M.pv[0].slice(0, 2), to: M.pv[0].slice(2, 4), promotion: M.pv[0][4] });
      const out = [];
      for (const u of pv) {
        const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        if (!m) break;
        out.push(m.san);
      }
      return out.join(' ');
    } catch (e) { return ''; }
  }

  // ---------- pop-up ----------
  function ensureToast() {
    if (toastEl) return toastEl;
    toastEl = document.createElement('div');
    toastEl.className = 'bfm-toast';
    toastEl.innerHTML = '<span class="bfm-ti"></span><div class="bfm-tt"><b></b><small></small></div>';
    document.documentElement.appendChild(toastEl);
    return toastEl;
  }
  function showToast(rec) {
    const info = R.info(rec.label);
    if (!info.label) { hideToast(); return; }
    const el = ensureToast();
    el.dataset.q = rec.label;
    el.querySelector('.bfm-ti').innerHTML = I.disc(rec.label);
    el.querySelector('.bfm-tt b').textContent = info.label;
    const better = rec.bestSan && rec.bestSan !== rec.san && ['inaccuracy','mistake','blunder','miss'].indexOf(rec.label) >= 0
      ? ' · better was ' + rec.bestSan : '';
    el.querySelector('.bfm-tt small').textContent = rec.san + ' — ' + (info.blurb || '') + better;
    positionToast();
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 3800);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    if (toastEl) toastEl.classList.remove('show');
  }
  function positionToast() {
    if (!toastEl) return;
    const b = boardEl();
    if (!b) { toastEl.style.left = ''; toastEl.style.top = ''; toastEl.style.bottom = '24px'; return; }
    const r = b.getBoundingClientRect();
    const w = 300;
    const left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
    const top = Math.max(12, Math.min(innerHeight - 96, r.top + r.height - 88));
    toastEl.style.left = left + 'px';
    toastEl.style.top = top + 'px';
    toastEl.style.bottom = 'auto';
  }

  // ---------- eval bar ----------
  function buildBar() {
    bar = document.createElement('div');
    bar.className = 'bfm-evalbar';
    bar.innerHTML = '<div class="bfm-eb-w"></div><div class="bfm-eb-mid"></div><span class="bfm-eb-l"></span>';
    document.documentElement.appendChild(bar);
  }
  function renderBar() {
    if (!bar) buildBar();
    const b = boardEl();
    const fresh = linesFen === lastFen && lines[0];
    const show = b && S.on && S.evalbar && allowedHere() === 'ok' && (fresh || state === 'over' || state === 'thinking');
    if (!show) { bar.style.display = 'none'; return; }
    const r = playRect(b);
    if (!r || r.width < 50) { bar.style.display = 'none'; return; }
    const w = Math.max(16, Math.round(r.width * 0.042)), gap = 8;
    // prefer the requested side; if that would fall off screen, use the other
    // side, and if neither fits sit just inside the board edge
    const leftPos = r.left - gap - w, rightPos = r.left + r.width + gap;
    let bx = S.evalbar === 2 ? rightPos : leftPos;
    if (bx < 2) bx = rightPos + w < innerWidth - 2 ? rightPos : r.left + gap;
    else if (bx + w > innerWidth - 2) bx = leftPos > 2 ? leftPos : r.left + r.width - gap - w;
    Object.assign(bar.style, {
      display: 'block', width: w + 'px', height: r.height + 'px',
      top: Math.max(0, r.top) + 'px',
      left: Math.max(2, Math.min(innerWidth - w - 2, bx)) + 'px'
    });
    const flip = isFlipped(b);
    bar.classList.toggle('flip', flip);
    let pct = 50, txt = '', whiteAhead = true;
    if (fresh) {
      const v = evalOfLine(lines[0]);
      pct = barPct(v);
      whiteAhead = v === null ? true : v >= 0;
      txt = v === null ? '' : (R.isMate(v) ? 'M' + R.mateIn(v) : Math.abs(v / 100).toFixed(1));
    } else if (state === 'over') {
      try {
        const c = new Chess(lastFen);
        if (c.in_checkmate()) { whiteAhead = c.turn() === 'b'; pct = whiteAhead ? 100 : 0; txt = whiteAhead ? '1-0' : '0-1'; }
        else txt = '½';
      } catch (e) {}
    }
    bar.querySelector('.bfm-eb-w').style.height = pct + '%';
    const l = bar.querySelector('.bfm-eb-l');
    l.textContent = txt;
    const atBottom = whiteAhead !== flip;
    l.className = 'bfm-eb-l ' + (atBottom ? 'bot' : 'top') + (whiteAhead ? ' onw' : ' onb');
    l.style.fontSize = Math.max(9, Math.round(w * 0.42)) + 'px';
  }
  addEventListener('scroll', () => { renderBar(); positionToast(); }, { passive: true, capture: true });
  addEventListener('resize', () => {
    if (panel && (S.x !== null || S.y !== null)) {
      const w = panel.offsetWidth, h = panel.offsetHeight;
      S.x = Math.max(8, Math.min(Math.max(8, innerWidth - w - 8), S.x === null ? panel.offsetLeft : S.x));
      S.y = Math.max(8, Math.min(Math.max(8, innerHeight - h - 8), S.y === null ? panel.offsetTop : S.y));
      panel.style.left = S.x + 'px'; panel.style.top = S.y + 'px'; panel.style.right = 'auto';
    }
    renderBar(); positionToast();
  });

  function renderAll() { drawArrows(); renderPanel(); renderBar(); }

  // ---------- main loop ----------
  function tick() {
    const b = boardEl();
    const here = allowedHere();
    archivePage = /^\/(events|live|tournaments?|games?)(\/|$)/.test(location.pathname);
    if (!b || !S.on || here !== 'ok' || document.visibilityState !== 'visible') {
      if (lastFen) stop();
      renderAll();
      return;
    }
    placePanelDefault();          // no-op once placed, and after a user drag
    let fen = currentFen(b);
    if (!fen) { renderAll(); return; }

    if (!lastFen) {
      lastFen = fen; linesFen = fen; visit(fen, null);
      if (gameOverFen(fen)) { lines = []; state = 'over'; pendingCheck = null; }
      else request(fen);
      renderAll(); return;
    }

    if (fen === lastFen) { visit(fen, fen); drawArrows(); renderBar(); return; }

    // ---- the position changed ----
    if (samePos(fen, lastFen)) {
      // only the side to move / counters differ: same position, refresh quietly
      lastFen = fen; linesFen = fen; visit(fen, fen);
      request(fen); return;
    }

    if (gameOverFen(fen)) {
      const prevFen = lastFen, prevLines = lines.slice();
      stop();
      lastFen = fen; lines = []; linesFen = fen; state = 'over';
      visit(fen, prevFen);
      noteTransition(prevFen, prevLines, fen);
      finalizeMate();
      renderAll();
      return;
    }

    // a normal move (or a rewind) — the previous search becomes the reference
    const now = Date.now();
    quick = !!(lastMoveAt && now - lastMoveAt < QUICK_MS);
    lastMoveAt = now;
    const prevFen = lastFen, prevLines = lines.slice();
    noteTransition(prevFen, prevLines, fen);
    visit(fen, prevFen);
    request(fen);
    renderAll();
  }
  setInterval(tick, 280);
})();
