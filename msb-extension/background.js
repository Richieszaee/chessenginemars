/* background.js — SERVICE WORKER (v2.9.0 → v3.1.4 UNLIMITED-READY).
   Tugas: WEB SEARCH RAG + solver GOOGLE-ONLY. Service worker dgn
   host_permissions <all_urls> BEBAS CORS (beda dgn content script).
   v3.1.4 (dari keluhan user "kebanyakan jadi gak bisa"):
   - 6 ENGINE + ROTASI: engine yang terakhir sukses dicoba DULUAN
     buat query berikutnya → bebar tersebar ke semua engine, gak
     selalu nempel Google (yang paling gampang blok).
     Google → DDG html → Bing → Mojeek → Ecosia → DDG lite.
   - Validasi marker hasil asli (consent/captcha ditolak).
   - Timeout per-fetch 3 dtk; chain gagal total → retry sekali
     (1.4 dtk) — blok sementara biasanya lewat di coba ke-2. */
(function () {
    'use strict';
    async function tryFetch(url) {
        try {
            const c = new AbortController();
            const t = setTimeout(() => c.abort(), 3000);
            try {
                const r = await fetch(url, { signal: c.signal });
                if (!r.ok) return null;
                const html = await r.text();
                if (html && html.length > 500) return html;
                return null;
            } finally { clearTimeout(t); }
        } catch (e) { return null; }
    }
    let lastGood = '';   // 🌐 v3.1.4: rotasi — engine terakhir yang sukses duluan berikutnya
    const ENGINES = [
        { id: 'google', url: (q) => 'https://www.google.com/search?q=' + q + '&num=8&hl=id&gl=id', ok: (h) => /<h3[\s>]/i.test(h), bad: (h) => /consent\.google\.com|enablejsafsct/.test(h.slice(0, 4000)) },
        { id: 'ddg', url: (q) => 'https://html.duckduckgo.com/html/?q=' + q, ok: (h) => /result__/i.test(h) },
        { id: 'bing', url: (q) => 'https://www.bing.com/search?q=' + q + '&setlang=id&cc=ID', ok: (h) => /class="b_algo"/i.test(h) },
        { id: 'mojeek', url: (q) => 'https://www.mojeek.com/search?q=' + q, ok: (h) => /results-standard|class="title"/i.test(h) },
        { id: 'ecosia', url: (q) => 'https://www.ecosia.org/search?q=' + q, ok: (h) => /result__title|data-test-id="result"/i.test(h) },
        { id: 'lite', url: (q) => 'https://lite.duckduckgo.com/lite/?q=' + q, ok: (h) => /result-link|result-snippet/i.test(h) }
    ];
    async function search(query) {
        const q = encodeURIComponent(query.slice(0, 300));
        let chain = ENGINES.slice();
        if (lastGood) {
            const gi = chain.findIndex((e) => e.id === lastGood);
            if (gi > 0) chain = [chain[gi]].concat(chain.slice(0, gi), chain.slice(gi + 1));   // engine terakhir-sukses → depan
        }
        for (const e of chain) {
            const h = await tryFetch(e.url(q));
            if (h && (!e.bad || !e.bad(h)) && e.ok(h)) { lastGood = e.id; return { src: e.id, html: h }; }
        }
        return { src: 'none', html: '' };
    }
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (!msg || msg.type !== 'msb_bg_search' || !msg.query) return false;
        search(msg.query).then((r) => {
            if (r && r.src !== 'none') return sendResponse(r);
            // chain gagal total → coba SEKALI lagi (blok sementara biasanya lewat)
            setTimeout(() => {
                search(msg.query).then((r2) => sendResponse(r2 && r2.src !== 'none' ? r2 : { src: 'none', html: '' }))
                    .catch(() => sendResponse({ src: 'none', html: '' }));
            }, 1400);
        }).catch(() => sendResponse({ src: 'none', html: '' }));
        return true;   // async sendResponse
    });
})();
