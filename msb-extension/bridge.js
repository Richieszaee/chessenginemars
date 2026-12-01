/* bridge.js — ISOLATED world (v2.5.2).
   Tugas: (1) kirim key dari chrome.storage ke halaman via postMessage,
   (2) FETCH PROXY: di situs CSP ketat (google.com dll) fetch dari MAIN world diblok
       halaman → proxy lewat sini (isolated world imun CSP halaman, cukup host_permissions),
   (3) FALLBACK Chrome < 111: content script world:MAIN gak dijalankan Chrome jadul →
       inject content.js manual via <script src> (web_accessible_resources). */
(function () {
    'use strict';

    /* ---- (1) key sync ---- */
    function sendKeys() {
        try {
            chrome.storage.local.get(['groq_key', 'gemini_keys'], (d) => {
                window.postMessage({
                    type: 'msb_keys',
                    groq: d.groq_key || '',
                    gemini: d.gemini_keys || []
                }, '*');
            });
        } catch (e) { /* storage gak tersedia (mis. halaman khusus) */ }
    }
    try { chrome.storage.onChanged.addListener((_c, area) => { if (area === 'local') sendKeys(); }); } catch (e) {}
    sendKeys();

    /* ---- (2) fetch proxy (CSP bypass) ---- */
    window.addEventListener('message', async (e) => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_fetch') return;
        const { id, url, opts } = e.data;
        try {
            const r = await fetch(url, opts);
            const body = await r.text();
            window.postMessage({ type: 'msb_fetch_result', id, status: r.status, body }, '*');
        } catch (err) {
            window.postMessage({ type: 'msb_fetch_result', id, status: 0, body: '', error: String((err && err.message) || err) }, '*');
        }
    });

    /* ---- (3) fallback inject buat Chrome jadul ----
       Kalau content.js belum jalan di dunia manapun (marker DOM belum dipasang),
       inject via <script src> → jalan di MAIN world di semua versi Chrome.
       Marker DOM (data-msb-on) dipakai karena isolated world gak bisa liat window MAIN. */
    function tryInject() {
        try {
            if (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.msbOn) return;   // sudah jalan di suatu dunia
            const s = document.createElement('script');
            s.src = chrome.runtime.getURL('content.js');
            s.onload = () => s.remove();
            (document.head || document.documentElement).appendChild(s);
        } catch (e) { /* gak bisa inject (halaman khusus) */ }
    }
    if (document.documentElement) tryInject();
    else document.addEventListener('DOMContentLoaded', tryInject, { once: true });
})();
