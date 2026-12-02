/* background.js — SERVICE WORKER (v2.9.0, diperkuat v3.1.2).
   Tugas: WEB SEARCH RAG — fetch Google Search utk konteks soal +
   solver GOOGLE-ONLY. Service worker dgn host_permissions
   <all_urls> BEBAS CORS (beda dgn content script). Fallback:
   DuckDuckGo html → lite (keyless).
   v3.1.1 RELIABILITY (dari log user "kadang bisa kadang enggak"):
   - VALIDASI hasil: halaman >500 char bisa aja consent/captcha →
     hasil ASLI wajib punya marker (<h3> utk google, result__ utk
     ddg html, result-link/snippet utk lite) → kalau gak ada,
     engine dianggap gagal → lanjut engine berikutnya.
   - TIMEOUT per-fetch 3.5 dtk (AbortController) — dulu fetch bisa
     nge-gantung tanpa batas.
   - RETRY: kalau seluruh chain gagal → sekali lagi setelah 900ms
     (blok sementara Google/DDG biasanya lewat di coba ke-2). */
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
    function looksReal(src, html) {   // 🩹 v3.1.1: wajib ada marker hasil beneran
        if (src === 'google') return /<h3[\s>]/i.test(html);
        if (src === 'ddg') return /result__/i.test(html);
        if (src === 'bing') return /class="b_algo"/i.test(html);
        if (src === 'lite') return /result-link|result-snippet/i.test(html);
        return false;
    }
    async function search(query) {
        const q = encodeURIComponent(query.slice(0, 300));
        // 1) Google (index terbaik; dari SW bebas CORS)
        const g = await tryFetch('https://www.google.com/search?q=' + q + '&num=8&hl=id&gl=id');
        if (g && !/consent\.google\.com|enablejsafsct/.test(g.slice(0, 4000)) && looksReal('google', g)) return { src: 'google', html: g };
        // 2) DuckDuckGo html (keyless)
        const d = await tryFetch('https://html.duckduckgo.com/html/?q=' + q);
        if (d && looksReal('ddg', d)) return { src: 'ddg', html: d };
        // 3) Bing (engine ke-4, v3.1.2 — cadangan kalau Google & DDG diblok jaringan)
        const b = await tryFetch('https://www.bing.com/search?q=' + q + '&setlang=id&cc=ID');
        if (b && looksReal('bing', b)) return { src: 'bing', html: b };
        // 4) DuckDuckGo lite
        const l = await tryFetch('https://lite.duckduckgo.com/lite/?q=' + q);
        if (l && looksReal('lite', l)) return { src: 'lite', html: l };
        return { src: 'none', html: '' };
    }
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (!msg || msg.type !== 'msb_bg_search' || !msg.query) return false;
        search(msg.query).then(r => {
            if (r && r.src !== 'none') return sendResponse(r);
            // 🩹 v3.1.1: chain gagal total → coba SEKALI lagi (blok sementara biasanya lewat)
            setTimeout(() => {
                search(msg.query).then(r2 => sendResponse(r2 && r2.src !== 'none' ? r2 : { src: 'none', html: '' }))
                    .catch(() => sendResponse({ src: 'none', html: '' }));
            }, 900);
        }).catch(() => sendResponse({ src: 'none', html: '' }));
        return true;   // async sendResponse
    });
})();
