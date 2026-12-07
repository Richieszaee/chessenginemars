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
     (1.4 dtk) — blok sementara biasanya lewat di coba ke-2.
   v3.1.5: DUCK.AI — AI GRATIS tanpa key (duckduckgo.com/duckchat):
   GET /duckchat/v1/status → token header x-vqd-4 → POST /chat
   (SSE, token di field "message"); vqd di-cache 4 menit; 403 →
   refresh token sekali; model dicoba berurutan sampai ada jawaban. */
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
    /* ---------- 🔄 v3.9.0 RECOVERY + RE-DISCOVERY (user: "kalo exhausted
       refresh aja atau dicari ulang lagi google nya biar unlimited") ----------
       - Engine gagal 3x berturut-turut → cooldown 10 mnt (gak buang 3 dtk
         timeout tiap query) → OTOMATIS dicoba lagi setelah itu (blok
         Google/CAPTCHA biasanya sementara = "refresh aja").
       - SEMUA engine gagal → CARI ULANG: kandidat engine baru (Brave, Yahoo,
         SearXNG, MetaGer, Startpage) di-probe — yang jalan MASUK PERMANEN ke
         rotasi → satu diblok, ganti lainnya = praktis unlimited. ---------- */
    const engineFail = {};
    const ENGINE_COOLDOWN_MS = 10 * 60 * 1000;
    const DISCOVERY = [
        { id: 'brave', url: (q) => 'https://search.brave.com/search?q=' + q, ok: (h) => /snippet[data-]|class="result/i.test(h) },
        { id: 'yahoo', url: (q) => 'https://search.yahoo.com/search?p=' + q, ok: (h) => /class="algo|searchCenterMiddle/i.test(h) },
        { id: 'searx', url: (q) => 'https://searx.be/search?q=' + q, ok: (h) => /class="result/i.test(h) },
        { id: 'privau', url: (q) => 'https://priv.au/search?q=' + q, ok: (h) => /class="result|results-wrapper/i.test(h) },
        { id: 'metager', url: (q) => 'https://metager.de/meta/meta.ger3?eingabe=' + q, ok: (h) => /class="result/i.test(h) },
        { id: 'startpage', url: (q) => 'https://www.startpage.com/sp/search?query=' + q, ok: (h) => /class="result|w-gl__result/i.test(h) }
    ];
    async function discover(query) {
        for (const e of DISCOVERY) {
            if (ENGINES.some((x) => x.id === e.id)) continue;
            const h = await tryFetch(e.url(query));
            if (h && e.ok(h)) { ENGINES.push(e); lastGood = e.id; console.log('[MSB bg] 🔄 engine baru ketemu & masuk rotasi permanen:', e.id); return { src: e.id, html: h }; }
        }
        return null;
    }
    async function search(query) {
        const q = encodeURIComponent(query.slice(0, 300));
        const now = Date.now();
        let chain = ENGINES.filter((e) => !(engineFail[e.id] && engineFail[e.id].until > now));   // engine yang lagi cooldown di-skip
        if (!chain.length) chain = ENGINES.slice();   // semua ke-cooldown → coba semuanya lagi (recovery)
        if (lastGood) {
            const gi = chain.findIndex((e) => e.id === lastGood);
            if (gi > 0) chain = [chain[gi]].concat(chain.slice(0, gi), chain.slice(gi + 1));   // engine terakhir-sukses → depan
        }
        for (const e of chain) {
            const h = await tryFetch(e.url(q));
            if (h && (!e.bad || !e.bad(h)) && e.ok(h)) { lastGood = e.id; delete engineFail[e.id]; return { src: e.id, html: h }; }
            const f = engineFail[e.id] || (engineFail[e.id] = { n: 0, until: 0 });
            f.n++;
            if (f.n >= 3) { f.until = Date.now() + ENGINE_COOLDOWN_MS; console.log('[MSB bg] 🔄', e.id, 'gagal ' + f.n + 'x → istirahat 10 mnt (auto-dicoba lagi)'); }
        }
        const d = await discover(query);   // 🔄 semua engine lama gagal → cari ulang engine baru
        if (d) return d;
        return { src: 'none', html: '' };
    }
    /* ---------- 🤖 DUCK.AI (AI gratis tanpa key) ---------- */
    const DUCK_MODELS = ['gpt-6-luna', 'claude-haiku-5-5', 'gpt-5.4-mini', 'tinfoil/gpt-oss-120b', 'mistral-small-2603', 'tinfoil/gemma4-31b'];   // 🤖 v3.2.5 ROSTER 2026 — model lama SUDAH MATI di duck.ai (biang kerok jawaban keyless ngawur)
    let vqd = '', vqdT = 0;
    async function duckFetch(url, init, timeout) {
        try {
            const c = new AbortController();
            const t = setTimeout(() => c.abort(), timeout || 8000);
            try {
                const r = await fetch(url, Object.assign({ signal: c.signal }, init || {}));
                if (!r.ok) return { err: r.status };
                return { text: await r.text(), hdr: (n) => r.headers.get(n) };
            } finally { clearTimeout(t); }
        } catch (e) { return { err: String(e).slice(0, 60) }; }
    }
    async function getVqd(force) {
        if (vqd && !force && Date.now() - vqdT < 240000) return vqd;
        const r = await duckFetch('https://duckduckgo.com/duckchat/v1/status', { headers: { 'x-vqd-accept': 'Chat/1.0' } }, 4000);
        const t = r && r.hdr && r.hdr('x-vqd-4');
        if (t) { vqd = t; vqdT = Date.now(); return t; }
        return '';
    }
    async function duckAI(prompt) {
        for (const model of DUCK_MODELS) {
            for (let attempt = 0; attempt < 2; attempt++) {
                const tok = await getVqd(attempt > 0);
                if (!tok) break;
                const r = await duckFetch('https://duckduckgo.com/duckchat/v1/chat', {
                    method: 'POST',
                    headers: { 'x-vqd-4': tok, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] })
                }, 9000);
                if (r.err) { if (attempt === 0 && (r.err === 403 || r.err === 401)) continue; break; }   // 403 → token mati → refresh sekali
                let out = '';
                for (const line of (r.text || '').split('\n')) {
                    const d = line.startsWith('data: ') ? line.slice(6).trim() : '';
                    if (!d || d === '[DONE]') continue;
                    try { const j = JSON.parse(d); if (typeof j.message === 'string') out += j.message; else if (typeof j.content === 'string') out += j.content; } catch (e) {}
                }
                if (out.trim()) return { ok: true, text: out.trim(), model };
            }
        }
        return { ok: false, error: 'semua model duck.ai gagal/blok jaringan' };
    }

    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (!msg || msg.type !== 'msb_bg_duckai' || !msg.prompt) return false;
        duckAI(msg.prompt).then((r) => sendResponse(r)).catch(() => sendResponse({ ok: false, error: 'exception' }));
        return true;
    });

    /* ---------- 📸 SCREENSHOT (v3.4.0): captureVisibleTab → dataUrl ----------
       Permintaan dari bola 📸 (bridge.js). host_permissions <all_urls> =
       capture sah di semua situs tanpa prompt. ---------- */
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (!msg || msg.type !== 'msb_bg_capture') return false;
        try {
            const wid = (sender && sender.tab && typeof sender.tab.windowId === 'number') ? sender.tab.windowId : (chrome.windows && chrome.windows.WINDOW_ID_CURRENT);
            chrome.tabs.captureVisibleTab(wid, { format: 'png' }, (dataUrl) => {
                const err = chrome.runtime.lastError && chrome.runtime.lastError.message;
                if (err || !dataUrl) sendResponse({ error: err || 'capture kosong' });
                else sendResponse({ dataUrl });
            });
        } catch (e) { sendResponse({ error: String((e && e.message) || e) }); }
        return true;
    });

    /* ---------- 🖥️ GEMINI-TAB DRIVER (v3.6.0): layar AI Google asli ----------
       Buka/pakai tab gemini.google.com (GAK ditutup — "klik abu-abu lagi
       layar AI gak ilang"), ketik prompt otomatis, kirim, bungkus jawaban.
       chrome.scripting + host_permissions <all_urls> = boleh inject. ---------- */
    function gemWait(ms) { return new Promise((r) => setTimeout(r, ms)); }
    async function gemTabId() {
        const tabs = await chrome.tabs.query({ url: 'https://gemini.google.com/*' });
        if (tabs.length) return tabs[0].id;
        const t = await chrome.tabs.create({ url: 'https://gemini.google.com/app', active: true });   // layar AI kebuka di depan
        return t.id;
    }
    async function gemWaitComplete(tabId, deadline) {
        for (;;) {
            if (Date.now() > deadline) return false;
            try { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') return true; } catch (e) { return false; }
            await gemWait(500);
        }
    }
    async function gemExec(tabId, func, args) {
        try {
            const results = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args: args || [] });
            return results && results[0] && results[0].result;
        } catch (e) { return null; }
    }
    function gemAskFn(promptText) {   // jalan di TAB Gemini (world MAIN)
        const editor = document.querySelector('div.ql-editor[contenteditable="true"], rich-textarea [contenteditable="true"], [contenteditable="true"].textarea');
        if (!editor) return { error: 'no-editor' };
        editor.focus();
        document.execCommand('insertText', false, promptText);
        const btn = Array.from(document.querySelectorAll('button')).find((b) => /kirim|send/i.test(b.getAttribute('aria-label') || '') && !b.disabled);
        if (btn) btn.click();
        else editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        return { sent: true };
    }
    function gemReadFn() {   // baca balikan model terakhir + status generating
        const blocks = document.querySelectorAll('model-response, .model-response-text, message-content');
        const last = blocks.length ? blocks[blocks.length - 1] : null;
        return { count: blocks.length, text: last ? String(last.innerText || last.textContent || '').trim() : '', generating: !!document.querySelector('button[aria-label*="stop" i], .stop-button, [data-generating="true"]') };
    }
    async function driveGemini(prompt) {
        const deadline = Date.now() + 115000;
        let tabId;
        try { tabId = await gemTabId(); } catch (e) { return { error: 'gak bisa buka tab Gemini: ' + String(e).slice(0, 60) }; }
        if (!tabId) return { error: 'gak bisa buka tab Gemini' };
        try { const t = await chrome.tabs.get(tabId); if (t && typeof t.windowId === 'number') await chrome.windows.update(t.windowId, { focused: true }); } catch (e) {}   // 🖥️ v3.6.2: window tab Gemini difokusin (beda window pun muncul)
        try { await chrome.tabs.update(tabId, { active: true }); } catch (e) {}   // 🖥️ v3.6.2: teken abu-abu → tab Gemini MUNCUL di depan (tab yang udah ada pun di-activate lagi — 'kalo teken abu2 nya muncul tab nya')
        await gemWaitComplete(tabId, deadline);
        await gemWait(1200);   // UI Gemini hydrate
        const pre = await gemExec(tabId, gemReadFn, []);
        const preCount = (pre && pre.count) || 0;
        let sent = null;
        for (let i = 0; i < 3 && !sent; i++) {
            if (i) await gemWait(2000);
            const r = await gemExec(tabId, gemAskFn, [prompt]);
            if (r && r.sent) sent = true;
        }
        if (!sent) return { error: 'editor Gemini gak ketemu — buka tab Gemini & LOGIN pakai akun Google lo dulu, lalu klik ▶ lagi' };
        let prev = '', stable = 0;
        while (Date.now() < deadline) {
            await gemWait(1600);
            const r = await gemExec(tabId, gemReadFn, []);
            if (!r) continue;
            if (r.count > preCount && !r.generating && r.text && r.text === prev) { stable++; if (stable >= 2) return { ok: true, text: r.text }; }
            else { stable = 0; if (r.text) prev = r.text; }
        }
        return { error: 'timeout — Gemini terlalu lama jawab (tab tetap kebuka — cek layarnya)' };
    }
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (!msg || msg.type !== 'msb_bg_geminitab' || !msg.prompt) return false;
        driveGemini(String(msg.prompt)).then((r) => sendResponse(r || { error: 'unknown' })).catch((e) => sendResponse({ error: String((e && e.message) || e) }));
        return true;
    });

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

    /* ---- 🔐 v4.4.0 LOGIN-STYLE: klik icon → tab login (password = key Groq) ---- */
    function openLogin() { try { chrome.tabs.create({ url: chrome.runtime.getURL('login.html') }); } catch (e) {} }
    chrome.action.onClicked.addListener(openLogin);
    chrome.runtime.onInstalled.addListener(() => { try { chrome.storage.local.get(['groq_key'], (r) => { if (!r.groq_key) openLogin(); }); } catch (e) {} });
})();
