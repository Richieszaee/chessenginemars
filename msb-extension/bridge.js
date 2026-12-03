/* bridge.js — ISOLATED world (v2.6.1).
   Tugas: (1) kirim key + mode AI dari chrome.storage ke halaman via postMessage,
   (2) FETCH PROXY: di situs CSP ketat (google.com dll) fetch dari MAIN world diblok
       halaman → proxy lewat sini (isolated world imun CSP halaman, cukup host_permissions),
   (3) FALLBACK Chrome < 111: content script world:MAIN gak dijalankan Chrome jadul →
       inject content.js manual via <script src> (web_accessible_resources). */
(function () {
    'use strict';

    /* ---- (1) key + mode sync ---- */
    function sendKeys() {
        try {
            chrome.storage.local.get(['groq_key', 'gemini_keys', 'ai_mode', 'ai_backend'], (d) => {
                window.postMessage({
                    type: 'msb_keys',
                    groq: d.groq_key || '',
                    gemini: d.gemini_keys || [],
                    mode: d.ai_mode || '',
                    backend: d.ai_backend || ''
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
            if (opts && opts.binary) {   // 🖼️ v2.8.0: gambar → base64 (isolated world = imun CORS & CSP halaman)
                const buf = await r.arrayBuffer();
                const bytes = new Uint8Array(buf);
                let bin = '';
                const chunk = 0x8000;
                for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
                window.postMessage({ type: 'msb_fetch_result', id, status: r.status, b64: btoa(bin) }, '*');
                return;
            }
            const body = await r.text();
            window.postMessage({ type: 'msb_fetch_result', id, status: r.status, body }, '*');
        } catch (err) {
            window.postMessage({ type: 'msb_fetch_result', id, status: 0, body: '', error: String((err && err.message) || err) }, '*');
        }
    });

    /* ---- (2b) WEB SEARCH RAG relay (v2.9.0): content.js (MAIN world) gak bisa fetch
       google.com (CORS) → minta background service worker (bebas CORS dgn host_permissions) ---- */
    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_search') return;
        const { id, query } = e.data;
        try {
            chrome.runtime.sendMessage({ type: 'msb_bg_search', query }, (res) => {
                if (chrome.runtime.lastError || !res) res = { src: 'none', html: '' };
                try { window.postMessage({ type: 'msb_search_result', id, src: res.src, html: res.html }, '*'); } catch (err) {}
            });
        } catch (err) {
            try { window.postMessage({ type: 'msb_search_result', id, src: 'none', html: '' }, '*'); } catch (e2) {}
        }
    });

    /* ---- (2c) DUCK.AI relay (v3.1.5): AI GRATIS tanpa key via background SW ---- */
    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_duckai') return;
        const { id, prompt } = e.data;
        try {
            chrome.runtime.sendMessage({ type: 'msb_bg_duckai', prompt }, (res) => {
                if (chrome.runtime.lastError || !res) res = { ok: false, error: 'SW gak jawab' };
                try { window.postMessage({ type: 'msb_duckai_result', id, ok: res.ok, text: res.text, model: res.model, error: res.error }, '*'); } catch (err) {}
            });
        } catch (err) {
            try { window.postMessage({ type: 'msb_duckai_result', id, ok: false, error: String(err) }, '*'); } catch (e2) {}
        }
    });

    /* ---- (2d) SCREENSHOT relay (v3.4.0): captureVisibleTab cuma bisa dari
       background SW — bola 📸 di MAIN world minta lewat sini. ---- */
    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_capture') return;
        const { id } = e.data;
        try {
            chrome.runtime.sendMessage({ type: 'msb_bg_capture' }, (res) => {
                if (chrome.runtime.lastError || !res) res = { error: (chrome.runtime.lastError && chrome.runtime.lastError.message) || 'SW gak jawab' };
                try { window.postMessage({ type: 'msb_capture_result', id, dataUrl: res.dataUrl, error: res.error }, '*'); } catch (err) {}
            });
        } catch (err) {
            try { window.postMessage({ type: 'msb_capture_result', id, error: String(err) }, '*'); } catch (e2) {}
        }
    });

    /* ---- (2e) GEMINI-TAB relay (v3.6.0): layar AI Google asli — background
       SW yang buka/pakai tab gemini.google.com (content script gak bisa
       chrome.tabs) → prompt dikirim, jawaban dibalikin ke MAIN world. ---- */
    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_geminitab') return;
        const { id, prompt } = e.data;
        try {
            chrome.runtime.sendMessage({ type: 'msb_bg_geminitab', prompt }, (res) => {
                if (chrome.runtime.lastError || !res) res = { error: (chrome.runtime.lastError && chrome.runtime.lastError.message) || 'SW gak jawab' };
                try { window.postMessage({ type: 'msb_geminitab_result', id, text: res.text, error: res.error }, '*'); } catch (err) {}
            });
        } catch (err) {
            try { window.postMessage({ type: 'msb_geminitab_result', id, error: String(err) }, '*'); } catch (e2) {}
        }
    });

    /* ---- (3) fallback inject buat Chrome jadul ---- */
    function tryInject() {
        try {
            if (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.msbOn) return;
            const s = document.createElement('script');
            s.src = chrome.runtime.getURL('content.js');
            s.onload = () => s.remove();
            (document.head || document.documentElement).appendChild(s);
        } catch (e) {}
    }
    if (document.documentElement) tryInject();
    else document.addEventListener('DOMContentLoaded', tryInject, { once: true });
})();
