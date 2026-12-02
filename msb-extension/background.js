/* background.js — SERVICE WORKER (v2.9.0).
   Tugas: WEB SEARCH RAG — fetch Google Search utk konteks soal.
   Service worker dgn host_permissions <all_urls> BEBAS CORS (beda
   dgn content script) → bisa baca hasil google.com yang gak ngirim
   CORS header. Fallback: DuckDuckGo html → lite (keyless). */
(function () {
    'use strict';
    async function tryFetch(url, init) {
        try {
            const r = await fetch(url, init || {});
            if (!r.ok) return null;
            const html = await r.text();
            if (html && html.length > 500) return html;
            return null;
        } catch (e) { return null; }
    }
    async function search(query) {
        const q = encodeURIComponent(query.slice(0, 300));
        // 1) Google (index terbaik; dari SW bebas CORS)
        const g = await tryFetch('https://www.google.com/search?q=' + q + '&num=8&hl=id&gl=id');
        if (g && !/consent\.google\.com|enablejsafsct/.test(g.slice(0, 4000))) return { src: 'google', html: g };
        // 2) DuckDuckGo html (keyless)
        const d = await tryFetch('https://html.duckduckgo.com/html/?q=' + q);
        if (d) return { src: 'ddg', html: d };
        // 3) DuckDuckGo lite
        const l = await tryFetch('https://lite.duckduckgo.com/lite/?q=' + q);
        if (l) return { src: 'lite', html: l };
        return { src: 'none', html: '' };
    }
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (!msg || msg.type !== 'msb_bg_search' || !msg.query) return false;
        search(msg.query).then(r => sendResponse(r)).catch(() => sendResponse({ src: 'none', html: '' }));
        return true;   // async sendResponse
    });
})();
