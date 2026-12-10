/* proctor.js — suite ProctorLab v1.0.0 (engine pengawas, tanpa AI). */
const fs = require('fs');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync('/home/user/chessenginemars/proctorlab/proctor.js', 'utf8');
const HTML = fs.readFileSync('/home/user/chessenginemars/proctorlab/index.html', 'utf8');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ORIG_N = 0;
function mkDom(fast) {
    ORIG_N++;
    const dom = new JSDOM('<!DOCTYPE html><html lang="id"><body></body></html>', { url: 'https://proctor-' + ORIG_N + '.test/', runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    global.window = w; global.document = w.document;
    Object.defineProperty(w.document, 'hidden', { configurable: true, get() { return !!w.__hidden; } });
    w.eval(SRC);
    const mk = (opts = {}) => {
        const calls = { warning: [], penalty: [], tick: [], violation: [] };
        const p = new w.ProctorLab(Object.assign({
            gracePeriodMs: fast ? 0 : 4000,
            debounceMs: fast ? 0 : 3000,
            minHiddenMs: fast ? 0 : 600,
            onWarning: (l, t, r) => calls.warning.push({ l, t, r }),
            onPenalty: (l, s, r) => calls.penalty.push({ l, s, r }),
            onPenaltyTick: (s) => calls.tick.push(s),
            onViolation: (v) => calls.violation.push(v)
        }, opts));
        return { p, calls };
    };
    const vis = (hidden) => { w.__hidden = hidden; w.document.dispatchEvent(new w.Event('visibilitychange')); };
    return { w, mk, vis };
}

let passed = 0;
const t = async (name, fn) => { try { await fn(); passed++; } catch (e) { console.log('❌ ' + name); console.log(e.message || e); process.exitCode = 1; } };

(async () => {
    /* P1 — pindah tab → warning, counter naik, callback jalan */
    await t('P1 pindah tab → warning 1', async () => {
        const h = mkDom(true);
        const warm = h.mk().p; warm.setStarted(true); warm.destroy();
        const { p, calls } = h.mk();
        p.setStarted(true);
        h.vis(true); await sleep(40); h.vis(false);
        if (p.state.violationCount !== 1) throw new Error('violation ' + p.state.violationCount + ', harus 1');
        if (p.state.warningCount !== 1 || calls.warning.length !== 1) throw new Error('warning gak kebukti');
        if (calls.violation[0].reason !== 'Pindah tab/window') throw new Error('reason: ' + calls.violation[0].reason);
        p.destroy();
    });

    /* P2 — debounce: pelanggaran beruntun < 3s dihitung satu */
    await t('P2 debounce pelanggaran beruntun', async () => {
        const h = mkDom(false);
        const { p, calls } = h.mk({ gracePeriodMs: 0, debounceMs: 3000 });
        p.setStarted(true);
        p._apply('x', 'tab', 0);           // pelanggaran 1
        p._register('y', 'tab');           // beruntun < 3s → harus ke-debounce
        if (p.state.violationCount !== 1) throw new Error('debounce gak jalan: ' + p.state.violationCount);
        p.state.lastViolationAt = Date.now() - 4000;   // ubah biar lewat debounce
        p._register('z', 'tab');
        if (p.state.violationCount !== 2) throw new Error('setelah lewat debounce gak nambah');
        p.destroy();
    });

    /* P3 — grace period: N detik pertama diabaikan */
    await t('P3 grace period', async () => {
        const h = mkDom(false);   // grace 4000ms
        const { p } = h.mk();
        p.setStarted(true);
        h.vis(true); await sleep(30); h.vis(false);
        if (p.state.violationCount !== 0) throw new Error('grace gak jalan: ' + p.state.violationCount);
        p.destroy();
    });

    /* P4 — minHidden + sleep forgive */
    await t('P4 minHidden + heartbeat forgive', async () => {
        const h = mkDom(true);
        const { p } = h.mk({ minHiddenMs: 600 });
        p.setStarted(true);
        p._hiddenAt = Date.now() - 100;            // cuma 100ms → diabaikan
        p._onVisibility(false);
        if (p.state.violationCount !== 0) throw new Error('minHidden gak jalan');
        p._wasSleeping = true;                     // device sleep → dimaafkan
        p._hiddenAt = Date.now() - 5000;
        p._onVisibility(false);
        if (p.state.violationCount !== 0) throw new Error('sleep forgive gak jalan');
        p._hiddenAt = Date.now() - 5000;
        p._onVisibility(false);
        if (p.state.violationCount !== 1) throw new Error('normal violation hilang');
        p.destroy();
    });

    /* P5 — eskalasi: 3 warning → penalti 60 → 90 → 120 → 300 */
    await t('P5 eskalasi warning→penalti', async () => {
        const h = mkDom(true);
        const { p, calls } = h.mk();
        p.setStarted(true);
        for (let i = 0; i < 3; i++) p._apply('w' + i, 'tab');
        if (p.state.warningCount !== 3 || calls.penalty.length) throw new Error('warning phase gak bener');
        p._apply('p1', 'tab');
        if (calls.penalty[0].s !== 60) throw new Error('penalti pertama ' + calls.penalty[0].s + ', harus 60');
        if (!p.isUnderPenalty() || p.penaltyRemaining() <= 55) throw new Error('penaltyRemaining gak wajar: ' + p.penaltyRemaining());
        for (let i = 0; i < 2; i++) p._apply('p', 'tab');
        if (calls.penalty[2].s !== 120) throw new Error('penalti ke-3 ' + calls.penalty[2].s + ', harus 120');
        p._apply('p', 'tab'); p._apply('p', 'tab');
        if (calls.penalty[4].s !== 300) throw new Error('penalti max ' + calls.penalty[4].s + ', harus 300');
        p.destroy();
    });

    /* P6 — persist: state selamat lintas instance (refresh-proof) */
    await t('P6 persist localStorage', async () => {
        const h = mkDom(true);
        const a = h.mk().p;
        a.setStarted(true);
        a._apply('x', 'tab'); a._apply('y', 'tab');
        a.destroy();
        const b = h.mk().p;   // instance baru, localStorage sama
        if (b.state.violationCount !== 2 || b.state.warningCount !== 2) throw new Error('state hilang: ' + JSON.stringify(b.state));
        b.reset();
        const c = h.mk().p;
        if (c.state.violationCount !== 0) throw new Error('reset gak jalan');
        c.destroy();
    });

    /* P7 — blokir klik kanan + devtools; toggle off = dibiarkan lewat */
    await t('P7 clipboard/devtools + toggle', async () => {
        const h = mkDom(true);
        const { p, calls } = h.mk();
        p.setStarted(true);
        const e1 = new h.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        h.w.document.dispatchEvent(e1);
        if (!e1.defaultPrevented || p.state.violationCount !== 1) throw new Error('klik kanan gak keblokir');
        const e2 = new h.w.KeyboardEvent('keydown', { key: 'F12', bubbles: true, cancelable: true });
        h.w.document.dispatchEvent(e2);
        if (!e2.defaultPrevented || p.state.violationCount !== 2) throw new Error('F12 gak keblokir');
        p.enabled.clipboard = false; p.enabled.devtools = false;
        const e3 = new h.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        h.w.document.dispatchEvent(e3);
        if (e3.defaultPrevented || p.state.violationCount !== 2) throw new Error('toggle off gak jalan');
        p.destroy();
    });

    /* P8 — destroy: listener + interval keberesin, gak ada pelanggaran baru */
    await t('P8 destroy bersih', async () => {
        const h = mkDom(true);
        const { p, calls } = h.mk();
        p.setStarted(true);
        p.destroy();
        h.vis(true); await sleep(30); h.vis(false);
        const e = new h.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        h.w.document.dispatchEvent(e);
        if (calls.violation.length !== 0) throw new Error('masih ngawas setelah destroy');
        if (e.defaultPrevented) throw new Error('masih ngeblokir setelah destroy');
    });

    /* P9 — halaman demo: tanpa jejak AI/key, ada ProctorLab wiring + tombol reset */
    await t('P9 halaman demo bersih & wired', async () => {
        if (/groq|gsk_|api\.groq/i.test(HTML)) throw new Error('jejak AI nongol di halaman demo');
        if (!HTML.includes('proctor.js')) throw new Error('proctor.js gak ke-load');
        if (!HTML.includes('btn-start') || !HTML.includes('btn-reset') || !HTML.includes('btn-submit')) throw new Error('tombol demo kurang');
        if (!HTML.includes('requestFullscreen')) throw new Error('fullscreen gak di-wire');
        if (!HTML.includes('ProctorLab({')) throw new Error('engine gak di-wire ke UI');
    });

    console.log(passed === 9 ? 'SEMUA 9 TEST PROCTORLAB PASS ✅' : 'GAGAL: ' + passed + '/9 — ada test merah di atas ❌');
    if (passed !== 9) process.exitCode = 1;
})();
