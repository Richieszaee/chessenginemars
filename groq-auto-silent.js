// ==UserScript==
// @name         MSB Groq Auto Silent — Moodle (VERSI KEYLESS — isi KEY dulu, 1 baris)
// @namespace    msb.groq.auto
// @version      2.1.0
// @description  🟢 SILENT TOTAL — nol GUI DITAMBAH sama sekali: refresh → AI jawab DULU (auto-pilih di form). Salah → tanya ulang; bener → beres. Groq only · vision Scout.
// @author       MSB
// @match        *://*/*
// @grant        none
// @run-at       document-end
// ==/UserScript==
/* ⭐⭐ SEBELUM DIPAKAI: edit baris const KEY = 'ISI_KEY_GROQ_LO_DISINI' → ganti jadi key Groq lo (gsk_...). Pasang sekali via TAMPERMONKEY (biar tiap refresh langsung jalan — AI jawab dulu,
      tanpa console keliatan, tanpa GUI): buat userscript baru → paste SEMUA file ini → save.
   Inject console juga bisa (F12 → paste) tapi mati pas halaman ke-refresh.
   TAMPILAN (v2.1.0, user: 'gak boleh ada gui yang di add sama sekali'):
     · NOL panel, NOL kotak, NOL highlight/outline, NOL elemen GUI apapun.
     · Pilihan AI langsung ke-set di form (kayak lo klik sendiri).
     · Tulisan ⏱ time kecil = TEKS POLOS nempel di soal (tanpa kotak/background) —
       bener → ilang; salah → stay + tanya ulang.
   Gak mau ada tulisan itu juga? hapus/ubah fungsi setBadge jadi kosong. */
(function () {
    'use strict';
    if (window.__msbGroqAuto) return;
    window.__msbGroqAuto = true;

    /* ================= KONFIG ================= */
    const KEY = 'ISI_KEY_GROQ_LO_DISINI';   // ⭐⭐ WAJIB: ganti teks ini jadi key Groq lo (gratis: console.groq.com/keys, bentuknya gsk_...) — key GAK dibake di versi GitHub (dilarang masuk git publik)
    const API = 'https://api.groq.com/openai/v1/chat/completions';
    const MODELS = ['qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'kimi-k2-instruct', 'meta-llama/llama-4-maverick-17b-128e-instruct', 'meta-llama/llama-4-scout-17b-16e-instruct', 'deepseek-r1-distill-llama-70b', 'groq/compound-mini'];   // 🚫 tanpa gpt-oss
    const VISION = ['meta-llama/llama-4-scout-17b-16e-instruct', 'meta-llama/llama-4-maverick-17b-128e-instruct'];   // 👁️ multimodal
    const GAP_MS = 1500;
    const MAX_CALLS = 150;
    const VER = '2.1.0';

    const S = { calls: 0, lastCall: 0, cache: new Map(), inflight: null, cur: null, wrong: new Map(), dead: new Set(), t0: 0 };

    /* ================= TULISAN TIME (jejak satu-satunya — inline di soal, BUKAN GUI) ================= */
    function quizTimeLeft() {   // sisa waktu quiz Moodle (element .timer / #quiz-timer)
        const el = document.querySelector('#quiz-timer, .timer');
        if (!el) return null;
        const m = ((el.innerText || el.textContent || '')).match(/(\d{1,2}:)?\d{1,2}:\d{2}/);
        return m ? m[0] : null;
    }
    function badgeEl(que, make) {
        let b = que.querySelector('.msb-time');
        if (!b && make) {
            const host = que.querySelector('.qtext') || que.querySelector('.formulation');
            b = document.createElement('span');
            b.className = 'msb-time';
            b.style.cssText = 'font:600 11px/1.4 system-ui,Segoe UI,Arial;vertical-align:middle;white-space:nowrap';   // v2.1.0: TEKS POLOS — nol kotak/background/padding (bukan GUI)
            if (host && host.insertAdjacentElement) host.insertAdjacentElement('afterend', b); else que.appendChild(b);   // 🩹 v2.0.1: SIBLING sesudah .qtext — dulu DI DALAM .qtext → badge kebaca bagian soal → hash gak stabil (cache meleset, konteks salah gak nempel)
        }
        return b || null;
    }
    function setBadge(que, html, bad) {
        const b = badgeEl(que, true);
        if (!b) return;
        b.innerHTML = html;
        b.style.display = '';
        b.style.color = bad ? '#b3432e' : '';   // v2.1.0: salah = merah polos; normal = ikut warna halaman (nol styling GUI)
    }
    function hideBadge(que) { const b = badgeEl(que, false); if (b) b.style.display = 'none'; }
    /* v2.1.0: BENER → tulisan time aja yang ilang (pilihan di form tetap ke-set, tanpa highlight). */
    function tickBadge() {   // ⏱ update tiap detik: sisa waktu Moodle, atau lama AI jawab
        const que = S.cur;
        if (!que || !que.querySelector) return;
        const b = badgeEl(que, false);
        if (!b || b.style.display === 'none') return;
        const t = quizTimeLeft();
        if (t) b.dataset.time = t; else if (!b.dataset.time && S.t0) b.dataset.time = ((Date.now() - S.t0) / 1000).toFixed(0) + ' dtk';
        const ans = b.dataset.ans ? ' · 🅐 <b>' + b.dataset.ans + '</b>' : '';
        const warn = b.dataset.warn ? ' ' + b.dataset.warn : '';
        b.innerHTML = '⏱ ' + (b.dataset.time || '…') + ans + warn;
    }
    setInterval(tickBadge, 1000);

    /* ================= PARSER SOAL MOODLE ================= */
    function parseQuestion(queEl) {
        if (!queEl) return null;
        const qtext = queEl.querySelector('.qtext') || queEl.querySelector('.formulation');
        let text = '';
        if (qtext) {
            const tmp = qtext.cloneNode(true);
            tmp.querySelectorAll('.msb-time').forEach(x => x.remove());   // 🩹 v2.0.1: badge GAK ikut kebaca soal
            text = (tmp.innerText || tmp.textContent || '').replace(/\s+/g, ' ').trim().substring(0, 1200);
        } else text = (queEl.innerText || '').replace(/\s+/g, ' ').trim().substring(0, 1200);
        if (!text) return null;
        const images = Array.from(queEl.querySelectorAll('.qtext img, .formulation img')).map(i => i.src || i.getAttribute('src')).filter(Boolean).filter(s => !s.startsWith('data:')).slice(0, 3);
        const scope = queEl.querySelector('.formulation') || queEl;
        const options = []; const textInputs = [];
        Array.from(scope.querySelectorAll('input[type=radio], input[type=checkbox]')).forEach((el) => {
            if (!/answer/i.test(el.name || '')) return;
            const lab = el.closest('label') || document.querySelector('label[for="' + el.id + '"]') || el.parentElement;
            options.push({ el, type: el.type === 'radio' ? 'radio' : 'check', label: ((lab && lab.innerText) || '').replace(/\s+/g, ' ').trim() });
        });
        Array.from(scope.querySelectorAll('select')).forEach((sel) => {
            if (!/answer|choose|sub/i.test(sel.name || sel.id || '')) return;
            Array.from(sel.options).forEach((o, k) => { const t = o.text.trim(); if (t && !/choose|pilih|^\s*$/i.test(t)) options.push({ el: sel, type: 'select', label: t, optIndex: k }); });
        });
        Array.from(scope.querySelectorAll('input[type=text]')).forEach((el) => { if (/answer/i.test(el.name || '')) textInputs.push(el); });
        if (!options.length && !textInputs.length) return { text, images, options: [], textInputs: [], open: true };
        return { text, images, options, textInputs, open: false };
    }

    /* ================= GAMBAR → DATAURL (vision) ================= */
    async function imgToDataUrl(src) {
        try {
            const r = await fetch(src); if (!r.ok) return null;
            const buf = await r.arrayBuffer(); if (buf.byteLength > 4 * 1024 * 1024) return null;
            const bytes = new Uint8Array(buf); let bin = '';
            for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            const type = (r.headers && r.headers.get && r.headers.get('content-type')) || 'image/png';
            return 'data:' + (/png|jpe?g|gif|webp/i.test(type) ? type : 'image/png') + ';base64,' + btoa(bin);
        } catch (e) { return null; }
    }

    /* ================= GROQ (answer only) ================= */
    function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return String(h); }
    function buildPrompt(q) {
        let p = 'Kamu asisten ujian. Jawab HANYA: huruf opsi (contoh: B) untuk pilihan ganda / dropdown, jawaban pendek untuk isian. Multi-jawaban: semua huruf dipisah koma (contoh: A,C). Tanpa penjelasan.\n\nSOAL:\n' + q.text;
        const opts = q.options.filter(o => o.label).slice(0, 26);
        if (opts.length) p += '\n\nOPSI:\n' + opts.map((o, i) => String.fromCharCode(65 + i) + '. ' + o.label).join('\n');
        if (q.images.length) p += '\n\n(Ada ' + q.images.length + ' gambar soal ter-attach — lihat & pahami gambarnya.)';
        const wrongL = S.wrong.get(hash(q.text));
        if (wrongL && wrongL.length) p += '\n\nPENTING: jawaban ' + wrongL.join(', ') + ' SUDAH TERBUKTI SALAH oleh feedback Moodle — jawab opsi LAIN.';
        return p;
    }
    async function askGroq(q) {
        const err = (m) => ({ error: m });
        if (!KEY || /ISI_KEY_GROQ_LO_DISINI/.test(KEY)) return err('KEY belum diisi — edit baris paling atas script, ganti ISI_KEY_GROQ_LO_DISINI jadi key lo (gsk_...)');
        if (S.calls >= MAX_CALLS) return err('batas ' + MAX_CALLS + ' panggilan');
        if (Date.now() - S.lastCall < GAP_MS) await new Promise(r => setTimeout(r, GAP_MS - (Date.now() - S.lastCall)));
        const models = q.images.length ? VISION : MODELS;
        const prompt = buildPrompt(q);
        for (const model of models) {
            if (S.dead.has(model)) continue;
            S.calls++; S.lastCall = Date.now();
            try {
                let content = prompt;
                if (q.images.length) {
                    const parts = [{ type: 'text', text: prompt }];
                    for (const src of q.images) { const du = await imgToDataUrl(src); if (du) parts.push({ type: 'image_url', image_url: { url: du } }); }
                    if (parts.length > 1) content = parts;
                }
                const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + KEY }, body: JSON.stringify({ model, messages: [{ role: 'user', content }], temperature: 0.1, max_tokens: 60 }) });
                if (res.status === 429) { await new Promise(r => setTimeout(r, 2500)); continue; }
                if (!res.ok) { if (res.status === 404 || res.status === 400) S.dead.add(model); continue; }
                const json = await res.json();
                const txt = ((json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '').trim();
                if (!txt) continue;
                return { answer: txt.replace(/^["'\s]+|["'\s]+$/g, ''), model };
            } catch (e) { /* lanjut model berikutnya */ }
        }
        return err('semua model Groq gagal');
    }

    /* ================= TERAPKAN (set form langsung — tanpa jejak visual) ================= */
    function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
    function lettersOf(ans, q) {
        const m = String(ans).toUpperCase().match(/\b[A-Z]\b/g);
        const L = m ? m.slice(0, 8) : [];
        return L.map(l => l.charCodeAt(0) - 65).filter(i => i >= 0 && i < q.options.length);
    }
    /* v2.1.0: NOL outline/highlight — pilihan cukup ke-set di form, tanpa jejak visual tambahan */
    function applyAnswer(q, ans) {
        let hit = lettersOf(ans, q);
        if (!hit.length) {
            const na = norm(ans); const best = { i: -1, sc: 0 };
            q.options.forEach((o, i) => { const no = norm(o.label); if (!no) return; const sc = no === na ? 100 : (no.includes(na) || na.includes(no)) ? Math.min(no.length, na.length) / Math.max(no.length, na.length) * 80 : 0; if (sc > best.sc) { best.sc = sc; best.i = i; } });
            if (best.sc >= 50) hit = [best.i];
        }
        if (q.open || (!q.options.length && q.textInputs.length)) {
            const el = q.textInputs[0]; if (!el) return false;
            el.value = String(ans).replace(/^[A-Z][.,)]\s*/i, '').trim();
            el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        if (!hit.length) return false;
        let okAny = false;
        hit.forEach((i) => {
            const o = q.options[i]; if (!o) return;
            if (o.type === 'select') { o.el.selectedIndex = Math.max(1, o.optIndex || 0); o.el.dispatchEvent(new Event('change', { bubbles: true })); }
            else if (!o.el.checked) { o.el.click(); o.el.checked = true; o.el.dispatchEvent(new Event('change', { bubbles: true })); }
            okAny = true;
        });
        return okAny;
    }

    /* ================= SOLVE (silent — tanpa panel, tanpa console) ================= */
    async function solve(queEl, force) {
        const q = parseQuestion(queEl);
        if (!q || !q.text) return;
        const h = hash(q.text);
        queEl.__msbHash = h;
        if (queEl.classList.contains('correct')) { hideBadge(queEl); queEl.__msbDone = true; return; }
        if (S.inflight === h && !force) return;
        const cached = S.cache.get(h);
        if (cached && !force) {
            queEl.__msbDone = true;
            applyAnswer(q, cached);
            setBadge(queEl, '', false);
            const b = badgeEl(queEl, true); if (b) { b.dataset.ans = esc(String(cached).substring(0, 24)); b.dataset.time = quizTimeLeft() || 'cache'; tickBadge(); }
            return;
        }
        S.inflight = h; S.cur = queEl; S.t0 = Date.now();
        setBadge(queEl, '', false);
        const b0 = badgeEl(queEl, true); if (b0) { b0.dataset.time = quizTimeLeft() || '…'; delete b0.dataset.ans; tickBadge(); }
        const r = await askGroq(q);
        S.inflight = null;
        if (r && r.answer && !r.error) {
            S.cache.set(h, r.answer); queEl.__msbDone = true;
            applyAnswer(q, r.answer);
            const b = badgeEl(queEl, true);
            if (b) { b.dataset.ans = esc(String(r.answer).substring(0, 24)); b.dataset.warn = ''; b.dataset.time = quizTimeLeft() || ((Date.now() - S.t0) / 1000).toFixed(1) + ' dtk'; tickBadge(); }
        } else {
            const b = badgeEl(queEl, true);
            if (b) { b.dataset.warn = '⚠ ' + esc((r && r.error) || 'gagal'); b.dataset.time = quizTimeLeft() || '…'; tickBadge(); }   // tetap stay
        }
    }
    function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

    /* ================= WATCHER: refresh/load → jawab dulu; salah → stay; bener → ilang ================= */
    function pickCurrent() {
        const ques = Array.from(document.querySelectorAll('.que'));
        if (!ques.length) return null;
        let best = null, bestVis = -1;
        ques.forEach((q) => { const r = q.getBoundingClientRect(); if (r.height <= 0) return; const vis = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); if (vis > bestVis) { bestVis = vis; best = q; } });
        return best || ques.find(q => !q.__msbDone) || ques[0];
    }
    let tickTimer = 0;
    function tick() {
        const cur = pickCurrent();
        if (!cur) return;
        if (cur !== S.cur) {
            S.cur = cur;
            if (cur.classList.contains('correct')) { hideBadge(cur); cur.__msbDone = true; return; }
            if (cur.classList.contains('incorrect') || cur.classList.contains('partiallycorrect')) return;   // salah → badge tetap stay (dihandle MO)
            if (!cur.__msbDone) solve(cur);   // soal (baru) → AI jawab dulu
            else if (S.cache.get(cur.__msbHash)) solve(cur);
        }
    }
    function debounceTick(ms) { clearTimeout(tickTimer); tickTimer = setTimeout(tick, ms); }
    const mo = new MutationObserver((muts) => {
        for (const m of muts) {
            const que = m.target && m.target.closest && m.target.closest('.que');
            if (!que) continue;
            if (m.type === 'attributes' && m.attributeName === 'class') {
                if (que.classList.contains('correct')) { que.__msbDone = true; S.cur = que; hideBadge(que); }   // ✅ bener → tulisan time aja yang ilang (highlight tetap)
                else if (que.classList.contains('incorrect') || que.classList.contains('partiallycorrect')) {   // ❌ salah → TETAP STAY + tanya ulang
                    const h = que.__msbHash; const prev = S.cache.get(h);
                    if (prev) {
                        const q = parseQuestion(que) || { options: [] };
                        const wl = lettersOf(prev, q).map(i => String.fromCharCode(65 + i));
                        S.wrong.set(h, wl); S.cache.delete(h);
                    }
                    const b = badgeEl(que, true);
                    if (b) { b.dataset.warn = '❌ salah — tanya ulang…'; tickBadge(); }
                    setTimeout(() => { if (S.cur === que || !S.cur) solve(que, true); }, 400);
                }
            } else if (m.type === 'childList') {
                const added = m.addedNodes && Array.from(m.addedNodes).find(n => n.classList && n.classList.contains('que'));
                if (added || (m.target.closest && m.target.closest('.que'))) debounceTick(200);   // soal baru muncul → muncul lagi cepet
            }
        }
    });

    function start() {
        let t = 0;
        window.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(tick, 250); }, { passive: true });
        document.addEventListener('click', (e) => { if (e.target.closest && (e.target.closest('.qbtn') || e.target.closest('.qn') || e.target.closest('.quiznavbutton'))) debounceTick(350); });
        mo.observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true, childList: true, characterData: false });
        debounceTick(400);   // refresh/load → AI jawab dulu
        window.__msbGroq = { parse: parseQuestion, solve, ask: askGroq, apply: applyAnswer, tick, state: () => ({ ver: VER, calls: S.calls, cache: S.cache.size, dead: Array.from(S.dead), cur: !!S.cur, wrong: Array.from(S.wrong.keys()).length }) };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
