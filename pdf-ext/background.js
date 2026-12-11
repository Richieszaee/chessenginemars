/* background.js — Google Docs PDF Export v1.0.0
   Engine cetak: buka tab di belakang → tunggu load → pasang debugger →
   Page.printToPDF (Chrome DevTools Protocol) → unduh ke folder DocsExport/.
   Antarrebaran SEQUENTIAL biar gak berat. Console senyap. */
'use strict';

const PDFX = { running: false, total: 0, done: 0, failed: 0, current: '', log: [] };

function log(t) { PDFX.log.unshift(t); if (PDFX.log.length > 120) PDFX.log.length = 120; }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/* ---- nama file: host-path bersih (tanpa karakter ilegal), max 60 char ---- */
PDFX.sanitizeName = function (url, idx) {
    let s;
    try {
        const u = new URL(url);
        s = u.host.replace(/^www\./, '') + (u.pathname === '/' ? '/index' : u.pathname);
    } catch (e) { s = 'halaman-' + (idx + 1); }
    s = s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (s.length > 60) s = s.slice(0, 60).replace(/-+$/, '');
    return String(idx + 1).padStart(2, '0') + '-' + s;
};

/* ---- extract link dari HTML (dipakai via test & salinan popup) ---- */
PDFX.extractLinks = function (html, base, opts) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    let baseHost = '';
    try { baseHost = new URL(base).host; } catch (e) {}
    const out = [], seen = new Set();
    try { const b = new URL(base); b.hash = ''; seen.add(b.toString()); } catch (e) {}
    doc.querySelectorAll('a[href]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        if (!href || /^(mailto:|tel:|javascript:|data:|#)/i.test(href)) return;
        let u;
        try { u = new URL(href, base); } catch (e) { return; }
        if (!/^https?:$/.test(u.protocol)) return;
        if (opts && opts.sameSite !== false && u.host !== baseHost) return;
        u.hash = '';
        const s = u.toString();
        if (seen.has(s)) return;
        seen.add(s);
        out.push(s);
    });
    if (opts && opts.maxPages) return out.slice(0, opts.maxPages);
    return out;
};

/* ---- tunggu tab selesai load + jeda render ---- */
function waitLoad(tabId, settleMs, timeout) {
    const lim = timeout || 25000;
    return new Promise((res) => {
        let fin = false;
        const done = () => { if (fin) return; fin = true; try { chrome.tabs.onUpdated.removeListener(fn); } catch (e) {} res(); };
        const fn = (id, info) => { if (id === tabId && info.status === 'complete') setTimeout(done, settleMs || 1500); };
        try { chrome.tabs.onUpdated.addListener(fn); } catch (e) { return done(); }
        setTimeout(done, lim + (settleMs || 1500));
    });
}

/* ---- cetak satu URL → PDF → unduh ---- */
async function printUrl(url, opts, idx) {
    const tab = await chrome.tabs.create({ url: url, active: false });
    await waitLoad(tab.id, opts && opts.renderDelayMs);
    await sleep(150);
    const target = { tabId: tab.id };
    try { await chrome.debugger.attach(target, '1.3'); }
    catch (e) { throw new Error(/another debugger|devtools/i.test(String(e && e.message || e)) ? 'debugger bentrok — tutup DevTools/Inspeksi dulu, coba lagi' : 'attach gagal: ' + (e && e.message || e)); }
    try {
        await chrome.debugger.sendCommand(target, 'Page.enable');
        const res = await chrome.debugger.sendCommand(target, 'Page.printToPDF', {
            printBackground: !!(opts && opts.printBackground)
        });
        if (!res || !res.data) throw new Error('printToPDF kosong');
        const nm = PDFX.sanitizeName(url, idx);
        await chrome.downloads.download({
            url: 'data:application/pdf;base64,' + res.data,
            filename: 'DocsExport/' + nm + '.pdf',
            conflictAction: 'uniquify',
            saveAs: false
        });
        log('📄 ' + Math.round(res.data.length * 3 / 4 / 1024) + ' KB → Downloads/DocsExport/' + nm + '.pdf');
    } finally {
        try { await chrome.debugger.detach(target); } catch (e) {}
        try { await chrome.tabs.remove(tab.id); } catch (e) {}
    }
}

/* ---- antrean sequential ---- */
async function runQueue(urls, opts) {
    PDFX.running = true; PDFX.total = urls.length; PDFX.done = 0; PDFX.failed = 0;
    PDFX.log = []; PDFX.current = '';
    log('🚀 Mulai — ' + urls.length + ' halaman diantri');
    for (let i = 0; i < urls.length; i++) {
        PDFX.current = urls[i];
        try { await printUrl(urls[i], opts, i); PDFX.done++; log('✅ ' + PDFX.sanitizeName(urls[i], i) + '.pdf'); }
        catch (e) { PDFX.failed++; log('❌ gagal: ' + urls[i] + ' (' + (e && e.message || e) + ')'); }
        try { chrome.action.setBadgeText({ text: (PDFX.done + PDFX.failed) + '/' + PDFX.total }); } catch (e) {}
    }
    log('🏁 Beres — ' + PDFX.done + ' sukses, ' + PDFX.failed + ' gagal. Cek folder Downloads/DocsExport');
    PDFX.running = false; PDFX.current = '';
    try { setTimeout(() => chrome.action.setBadgeText({ text: '' }), 4000); } catch (e) {}
}

/* ---- pesan dari popup ---- */
chrome.runtime.onMessage.addListener((msg, _s, send) => {
    if (msg && msg.type === '__pdfx_print') {
        if (PDFX.running) return send({ ok: false, error: 'masih ada antrean jalan' });
        const urls = (msg.urls || []).filter((u) => /^https?:/i.test(u));
        if (!urls.length) return send({ ok: false, error: 'gak ada URL valid' });
        PDFX.opts = msg.opts || {};
        runQueue(urls, PDFX.opts);
        return send({ ok: true, total: urls.length });
    }
    if (msg && msg.type === '__pdfx_state') {
        return send({ running: PDFX.running, total: PDFX.total, done: PDFX.done, failed: PDFX.failed, current: PDFX.current, log: PDFX.log.slice(0, 40) });
    }
});

/* hook buat test */
globalThis.__pdfx = PDFX;
