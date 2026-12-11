/* pdfprint.js — suite Google Docs PDF Export v1.0.0 (cetak website → PDF, tanpa AI). */
const fs = require('fs');
const { JSDOM } = require('jsdom');
const SRC_BG = fs.readFileSync('/home/user/chessenginemars/pdf-ext/background.js', 'utf8');
const HTML_POP = fs.readFileSync('/home/user/chessenginemars/pdf-ext/popup.html', 'utf8');
const SRC_POP = fs.readFileSync('/home/user/chessenginemars/pdf-ext/popup.js', 'utf8');
const MANIFEST = fs.readFileSync('/home/user/chessenginemars/pdf-ext/manifest.json', 'utf8');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function mkDom() {
    const dom = new JSDOM('<!DOCTYPE html><body></body>', { url: 'https://ext.test/', runScripts: 'outside-only' });
    const w = dom.window;
    global.window = w; global.document = w.document;
    global.DOMParser = w.DOMParser;
    const handlers = [];
    let tabCreated = 0;
    w.chrome = {
        runtime: { onMessage: { addListener: (fn) => handlers.push(fn) }, sendMessage: () => {} },
        tabs: {
            create: () => { tabCreated++; throw new Error('stub: tab diblokir buat test'); },
            onUpdated: { addListener: () => {}, removeListener: () => {} },
            remove: () => {}
        },
        debugger: { attach: () => {}, sendCommand: () => {}, detach: () => {} },
        downloads: { download: () => {} },
        action: { setBadgeText: () => {} }
    };
    w.eval(SRC_BG);
    return { w, handlers, tabCreated: () => tabCreated };
}
function sendToBg(h, msg) {
    return new Promise((res) => {
        let got = false;
        h.handlers.forEach((fn) => { got = true; fn(msg, {}, res); });
        if (!got) res(undefined);
    });
}

let passed = 0;
const t = async (name, fn) => { try { await fn(); passed++; } catch (e) { console.log('❌ ' + name); console.log(e.message || e); process.exitCode = 1; } };

(async () => {
    const HTML1 = '<html><body>'
        + '<a href="/hal-a">A</a>'
        + '<a href="https://situs-lain.test/x">X</a>'
        + '<a href="#bagian">anchor</a>'
        + '<a href="mailto:orang@test.mil">mail</a>'
        + '<a href="javascript:void(0)">js</a>'
        + '<a href="/hal-b">B</a>'
        + '<a href="hal-a">A lagi</a>'
        + '<a href="/hal-a#frag">A + hash</a>'
        + '</body></html>';

    /* T1 — extract: situs sama aja, dedupe, hash dibuang, base & noise dibuang */
    await t('T1 extract link situs sama', async () => {
        const h = mkDom();
        const links = h.w.__pdfx.extractLinks(HTML1, 'https://a.test/halaman', { sameSite: true });
        if (links.length !== 2) throw new Error('dapat ' + links.length + ' → ' + JSON.stringify(links));
        if (!links[0].includes('hal-a') || !links[1].includes('hal-b')) throw new Error('urutan/isi salah: ' + JSON.stringify(links));
        if (links.some((l) => l.includes('situs-lain') || l.includes('#') || l.includes('mailto'))) throw new Error('ada bocor noise');
    });

    /* T2 — maxPages cap */
    await t('T2 maxPages', async () => {
        const h = mkDom();
        let html = '<html><body>';
        for (let i = 1; i <= 8; i++) html += '<a href="/p' + i + '">p' + i + '</a>';
        html += '</body></html>';
        const links = h.w.__pdfx.extractLinks(html, 'https://a.test/', { sameSite: true, maxPages: 3 });
        if (links.length !== 3) throw new Error('dapat ' + links.length + ', harus 3');
    });

    /* T3 — sameSite false → external ikut */
    await t('T3 sameSite off', async () => {
        const h = mkDom();
        const links = h.w.__pdfx.extractLinks(HTML1, 'https://a.test/', { sameSite: false, maxPages: 50 });
        if (!links.some((l) => l.includes('situs-lain'))) throw new Error('external gak masuk: ' + JSON.stringify(links));
        if (links.length !== 3) throw new Error('jumlah salah: ' + links.length + ' → ' + JSON.stringify(links));
    });

    /* T4 — sanitizeName: bersih, ada urutan, tanpa karakter ilegal */
    await t('T4 sanitizeName', async () => {
        const h = mkDom();
        const n = h.w.__pdfx.sanitizeName('https://LMS.Test/mod/quiz/view.php?id=831&x=1', 4);
        if (!n.startsWith('05-')) throw new Error('urutan salah: ' + n);
        if (!n.toLowerCase().includes('lms-test')) throw new Error('host ilang: ' + n);
        if (/[^A-Za-z0-9.\-_]/.test(n.slice(3))) throw new Error('karakter ilegal: ' + n);
        if (n.length > 64) throw new Error('kepanjangan: ' + n.length);
        const root = h.w.__pdfx.sanitizeName('https://a.test/', 0);
        if (!root.includes('index')) throw new Error('root gak jadi index: ' + root);
    });

    /* T5 — state: __pdfx_state balas snapshot; job gagal → failed naik, running balik false */
    await t('T5 state + antrean gagal gracefully', async () => {
        const h = mkDom();
        const st = await sendToBg(h, { type: '__pdfx_state' });
        if (!st || st.running !== false || !Array.isArray(st.log)) throw new Error('state rusak: ' + JSON.stringify(st));
        const r = await sendToBg(h, { type: '__pdfx_print', urls: ['https://a.test/x'], opts: {} });
        if (!r || r.ok !== true) throw new Error('job gak diterima: ' + JSON.stringify(r));
        const t0 = Date.now();
        while (Date.now() - t0 < 3000) { const s = await sendToBg(h, { type: '__pdfx_state' }); if (s && !s.running) { if (s.failed !== 1) throw new Error('failed ' + s.failed + ', harus 1'); return; } await sleep(40); }
        throw new Error('antrean gak selesai');
    });

    /* T6 — job invalid: URL non-http ditolak */
    await t('T6 filter URL non-http', async () => {
        const h = mkDom();
        const r = await sendToBg(h, { type: '__pdfx_print', urls: ['chrome://settings', 'javascript:x'], opts: {} });
        if (!r || r.ok !== false) throw new Error('harusnya ditolak: ' + JSON.stringify(r));
        if (h.tabCreated() !== 0) throw new Error('malah buka tab');
    });

    /* T7 — popup: wiring lengkap, samaran, NOL jejak AI */
    await t('T7 popup wiring + zero-trace', async () => {
        for (const id of ['url', 'maxn', 'samesite', 'bg', 'delayn', 'btn-one', 'btn-all', 'btn-folder', 'err', 'prog', 'bar', 'vlog']) {
            if (!HTML_POP.includes('id="' + id + '"')) throw new Error('id ' + id + ' gak ada');
        }
        if (!SRC_POP.includes('chrome.tabs.query') || !SRC_POP.includes('__pdfx_print') || !SRC_POP.includes('__pdfx_state')) throw new Error('wiring popup kurang');
        if (!SRC_POP.includes('extractLinks') || !SRC_POP.includes('fetch(url)')) throw new Error('crawl gak di-wire');
        if (!SRC_POP.includes('showDefaultFolder') || !SRC_POP.includes('renderDelayMs')) throw new Error('v1.1.0 wiring kurang');
        const all = SRC_BG + SRC_POP + HTML_POP + MANIFEST;
        if (/groq|gsk_|api\.groq/i.test(all)) throw new Error('jejak AI nongol');
        if (!HTML_POP.includes('Google Docs PDF Export')) throw new Error('judul samaran hilang');
    });

    /* T8 — manifest: permissions debugger/tabs/downloads + popup */
    await t('T8 manifest permissions', async () => {
        const m = JSON.parse(MANIFEST);
        ['debugger', 'tabs', 'downloads'].forEach((p) => { if (!m.permissions.includes(p)) throw new Error('permission ' + p + ' gak ada'); });
        if (m.action.default_popup !== 'popup.html') throw new Error('popup gak ke-set');
        if (!m.host_permissions.includes('<all_urls>')) throw new Error('host_permissions kurang');
        if (m.version !== '1.1.0') throw new Error('versi ' + m.version + ', harus 1.1.0');
    });

    /* T9 — v1.1.0 hardening: settle render delay, uniquify, pesan debugger bentrok */
    await t('T9 v1.1.0 hardening', async () => {
        if (!SRC_BG.includes('settleMs || 1500')) throw new Error('settle delay gak ada');
        if (!SRC_BG.includes("conflictAction: 'uniquify'")) throw new Error('uniquify gak ada');
        if (!SRC_BG.includes('tutup DevTools/Inspeksi')) throw new Error('pesan debugger bentrok gak ada');
        if (!SRC_BG.includes("opts.renderDelayMs")) throw new Error('renderDelayMs gak diteruskan ke waitLoad');
        if (!SRC_BG.includes("'📄 '") && !SRC_BG.includes('KB → Downloads')) throw new Error('log ukuran PDF gak ada');
    });

    console.log(passed === 9 ? 'SEMUA 9 TEST PDF-EXPORT PASS ✅' : 'GAGAL: ' + passed + '/9 — ada test merah di atas ❌');
    process.exit(passed === 8 ? 0 : 1);
})();
