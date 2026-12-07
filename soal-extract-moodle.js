// ==UserScript==
// @name         MSB Soal Extract UNIVERSAL (inject / Tampermonkey)
// @namespace    msb.soal.extract
// @version      2.0.0
// @description  📄 Extract soal ujian DARI SITUS APAPUN (Moodle/CBT/Google Forms/Quizizz/web gak standar): semua soal + opsi + jawaban lo + kunci → auto download soal-ujian.txt. Nol GUI. Alt+E copy · Alt+R reset.
// @author       MSB
// @match        *://*/*
// @grant        none
// @run-at       document-end
// ==/UserScript==
/* 📄 v2.0.0 UNIVERSAL (user: 'soal extract 0 quiz — just extract everything bro'):
   1. Moodle klasik (.que) — persis dulu.
   2. SITUS APAPUN: grup radio/checkbox/dropdown di-group by NAME → tiap grup = 1 soal
      (Google Forms [role=listitem], CBT custom div, Quizizz, web apapun).
   3. TEKS MENTAH: halaman tanpa form pun di-extract — baris bernomor "1. / 2." + opsi "A. B. C."
      dianggap soal ("just extract everything").
   Semua ke-akumulasi antar halaman → otomatis download soal-ujian.txt. Debug: __msbSoal.count() */
(function () {
    'use strict';
    if (window.__msbSoalExtract) return;
    window.__msbSoalExtract = true;
    const LS = 'msb_soal_extract';
    const VER = '2.0.0';

    /* ---------- PARSE MOODLE KLASIK ---------- */
    function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return String(h); }
    function typeLabel(que) {
        const m = (que.className.match(/qtype-([a-z_]+)/) || [])[1];
        const map = { multichoice: 'Pilihan Ganda', truefalse: 'Benar/Salah', shortanswer: 'Isian Pendek', essay: 'Esai', matching: 'Menjodohkan', numerical: 'Numerik', ddwtos: 'Isi ke Tempat Kosong', gapselect: 'Pilih Gap' };
        return map[m] || (m ? m.replace(/_/g, ' ') : 'Soal');
    }
    function parseQuestion(que) {
        const qtext = que.querySelector('.qtext') || que.querySelector('.formulation');
        const tmp = qtext ? qtext.cloneNode(true) : null;
        if (tmp) tmp.querySelectorAll('.msb-time,script,style').forEach(x => x.remove());
        const text = ((tmp && (tmp.innerText || tmp.textContent)) || que.innerText || '').replace(/\s+/g, ' ').trim().substring(0, 2000);
        if (!text) return null;
        const imgs = Array.from(que.querySelectorAll('.qtext img, .formulation img')).map(i => i.src).filter(Boolean).slice(0, 5);
        const scope = que.querySelector('.formulation') || que;
        const options = []; const textInputs = [];
        Array.from(scope.querySelectorAll('input[type=radio], input[type=checkbox]')).forEach((el) => {
            if (!/answer/i.test(el.name || '')) return;
            const lab = el.closest('label') || document.querySelector('label[for="' + el.id + '"]') || el.parentElement;
            options.push({ el, checked: !!el.checked, label: ((lab && lab.innerText) || '').replace(/\s+/g, ' ').trim() });
        });
        Array.from(scope.querySelectorAll('select')).forEach((sel) => {
            if (!/answer|choose|sub/i.test(sel.name || sel.id || '')) return;
            Array.from(sel.options).forEach((o, k) => { const t = o.text.trim(); if (t && !/choose|pilih|^\s*$/i.test(t)) options.push({ el: sel, optIndex: k, checked: sel.selectedIndex === k, label: t }); });
        });
        Array.from(scope.querySelectorAll('input[type=text]')).forEach((el) => { if (/answer/i.test(el.name || '')) textInputs.push({ el, value: el.value || '' }); });
        const correct = que.classList.contains('correct');
        const wrong = que.classList.contains('incorrect') || que.classList.contains('partiallycorrect');
        const feedback = ((que.querySelector('.rightanswer') && que.querySelector('.rightanswer').innerText) || '').replace(/\s+/g, ' ').trim();
        return { text, imgs, options, textInputs, correct, wrong, feedback, type: typeLabel(que) };
    }

    /* ---------- DETEKSI UNIVERSAL (situs apapun) ---------- */
    function isNoiseName(n) { return /search|cari|login|email|pass|filter|comment|komentar|captcha|newsletter|subscribe|otp/i.test(n || ''); }
    function labelForInput(el) {
        const lab = el.closest('label') || (el.id && document.querySelector('label[for="' + el.id + '"]')) || el.parentElement;
        return ((lab && (lab.innerText || lab.textContent)) || '').replace(/\s+/g, ' ').trim();
    }
    function containerFor(els) {
        const SEL = '[role=listitem],[id^="question-"],.que,[class*="question" i],[class*="soal" i],[class*="pertanyaan" i]';
        for (const el of els) {
            let c = el.closest ? el.closest(SEL) : null;
            while (c) {
                if (els.every(e => c.contains(e)) && c.querySelectorAll('input,select').length <= els.length + 8) return c;
                c = c.parentElement ? c.parentElement.closest(SEL) : null;
            }
        }
        let c = els[0];
        while (c.parentElement && !els.every(e => c.contains(e))) c = c.parentElement;
        return c;
    }
    function cleanText(el) {
        const tmp = el.cloneNode(true);
        tmp.querySelectorAll('.msb-time,script,style,select,input,button,textarea').forEach(x => x.remove());
        return ((tmp.innerText || tmp.textContent || '')).replace(/\s+/g, ' ').trim();
    }
    function universalQuestions() {
        const groups = new Map();
        Array.from(document.querySelectorAll('input[type=radio],input[type=checkbox],select,input[type=text]')).forEach((el) => {
            if (el.disabled) return;
            const name = el.name || el.id || '';
            if (!name || isNoiseName(name)) return;
            const key = (el.tagName === 'SELECT' || el.type === 'text' ? 'S|' : 'C|') + name;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(el);
        });
        const out = [];
        groups.forEach((els, key) => {
            const first = els[0];
            const options = []; const textInputs = [];
            if (first.tagName === 'SELECT') {
                if (els.length > 3) return;   // banyak dropdown sama nama = bukan soal (filter tabel dll)
                Array.from(first.options).forEach((o, k) => { const t = o.text.trim(); if (t && !/choose|pilih|^\s*$/i.test(t)) options.push({ el: first, type: 'select', label: t, optIndex: k, checked: first.selectedIndex === k }); });
                if (options.length < 2) return;
            } else if (first.type === 'text') {
                els.forEach(el => textInputs.push({ el, value: el.value || '' }));
            } else {
                if (els.length < 2) return;   // radio/checkbox 1 opsi = bukan soal
                els.forEach(el => options.push({ el, type: el.type === 'radio' ? 'radio' : 'check', label: labelForInput(el), checked: !!el.checked }));
            }
            const container = containerFor(els);
            if (!container) return;
            const labels = options.map(o => o.label).filter(l => l && l.length > 3);
            let t = cleanText(container);
            labels.forEach(l => { const i = t.indexOf(l); if (i >= 0 && i < 500) t = t.substring(0, i) + ' ' + t.substring(i + l.length); });   // teks opsi jangan ikut jadi soal
            t = t.replace(/\s+/g, ' ').trim().substring(0, 1200);
            if (!t || t.length < 6) return;
            out.push({ container, text: t, options, textInputs, imgs: Array.from(container.querySelectorAll('img')).map(i => i.src).filter(Boolean).slice(0, 5), open: textInputs.length > 0 && !options.length, type: 'Soal (auto)' });
        });
        return out;
    }
    function textQuestions() {   // "just extract everything": halaman tanpa form → baris bernomor = soal
        const host = document.querySelector('main, article, #page-content, .region-content, .content, body') || document.body;
        const raw = ((host.innerText || host.textContent || ''));
        const flat = raw
            .replace(/\s+(\d{1,3}[.)]\s)/g, '\n$1').replace(/\s+([A-Ha-h][.)]\s)/g, '\n$1')
            .replace(/([^\n\s])(\d{1,3}[.)]\s)/g, '$1\n$2').replace(/([^\n\s])([A-Ha-h][.)]\s)/g, '$1\n$2');   // v2.0.0: pecah baris bernomor — termasuk yang NENGPEL (innerText kadang tanpa newline/spasi: 'Soeharto2. 12')
        const lines = flat.split(/\n+/).map(s => s.trim()).filter(Boolean);
        const out = []; let cur = null;
        for (const ln of lines) {
            if (/^\d{1,3}[.)]\s+\S/.test(ln)) { cur = { text: ln.replace(/^\d{1,3}[.)]\s+/, '').substring(0, 1000), options: [] }; out.push(cur); }
            else if (cur && /^[A-Ha-h][.)]\s+\S/.test(ln)) cur.options.push(ln.replace(/^[A-Ha-h][.)]\s+/, ''));
            else if (cur && !cur.options.length && ln.length < 220) cur.text = (cur.text + ' ' + ln).trim().substring(0, 1000);
            else cur = null;
        }
        return out.filter(q => q.text.length > 8 && (q.options.length >= 2 || /\?/.test(q.text))).map(q => ({ text: q.text, options: q.options.map(o => ({ label: o, checked: false })), textInputs: [], imgs: [], open: false, type: 'Teks (tanpa form)' }));
    }

    /* ---------- FORMAT ---------- */
    function fmtQuestion(idx, q) {
        let t = '[' + idx + '] (' + q.type + ')\n' + q.text + '\n';
        const opts = (q.options || []).filter(o => o.label);
        if (opts.length) t += opts.map((o, i) => String.fromCharCode(65 + i) + '. ' + o.label + (o.checked ? '  ←(dipilih)' : '')).join('\n') + '\n';
        (q.textInputs || []).forEach((ti, i) => { if (ti.value) t += 'Isian ' + (i + 1) + ': ' + ti.value + '\n'; });
        if (q.correct || q.wrong) t += 'Status: ' + (q.correct ? '✓ BENAR' : q.wrong ? '✗ SALAH' : '-') + '\n';
        if (q.feedback) t += 'Kunci: ' + q.feedback.replace(/^Jawaban yang benar adalah:?\s*/i, '').replace(/^The correct answer is:?\s*/i, '') + '\n';
        if (q.imgs && q.imgs.length) t += 'Gambar: ' + q.imgs.join(' | ') + '\n';
        return t;
    }

    /* ---------- EXTRACT + AKUMULASI ---------- */
    function extractAll() {
        const out = [];
        const ques = Array.from(document.querySelectorAll('.que'));
        if (ques.length) {
            ques.forEach((que) => { const q = parseQuestion(que); if (q && q.text) out.push({ h: hash(q.text), s: fmtQuestion(out.length + 1, q) }); });
            return out;
        }
        universalQuestions().forEach((q) => { if (q.text) out.push({ h: hash(q.text), s: fmtQuestion(out.length + 1, q) }); });
        if (out.length) return out;
        textQuestions().forEach((q) => out.push({ h: hash(q.text), s: fmtQuestion(out.length + 1, q) }));
        return out;
    }
    function loadStore() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; } }
    function saveStore(st) { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} }
    function mergedText() {
        const st = loadStore();
        const keys = Object.keys(st).sort((a, b) => st[a].n - st[b].n);
        if (!keys.length) return '';
        const head = '=== SOAL UJIAN — ' + (document.title || 'Moodle').replace(/\s+/g, ' ').trim() + ' ===\n(' + keys.length + ' soal terkumpul · di-extract ' + new Date().toLocaleString('id-ID') + ' · MSB Soal Extract v' + VER + ')\n\n';
        return head + keys.map((k) => st[k].s + '\n').join('');
    }
    function run() {
        const found = extractAll();
        if (!found.length) return 0;
        const st = loadStore();
        found.forEach((f, i) => { if (!st[f.h]) st[f.h] = { n: (Math.max(0, ...Object.values(st).map(x => x.n))) + i + 1, s: f.s }; });
        saveStore(st);
        download();
        return found.length;
    }

    /* ---------- OUTPUT: download + clipboard (NOL GUI) ---------- */
    function download() {
        try {
            const txt = mergedText();
            if (!txt) return;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
            a.download = 'soal-ujian.txt';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        } catch (e) {}
    }
    async function copyAll() {
        const txt = mergedText();
        try { await navigator.clipboard.writeText(txt); return '✅ ' + txt.length + ' karakter ke-copy (Alt+E)'; }
        catch (e) { return txt; }
    }
    function reset() { try { localStorage.removeItem(LS); } catch (e) {} return 'hasil extract dihapus'; }

    document.addEventListener('keydown', (e) => {
        if (e.altKey && (e.key === 'e' || e.key === 'E')) { copyAll(); }
        if (e.altKey && (e.key === 'r' || e.key === 'R')) { reset(); }
    });

    function start() {
        setTimeout(run, 800);
        window.__msbSoal = { extract: run, text: mergedText, copy: copyAll, download: download, reset: reset, data: () => loadStore(), count: () => Object.keys(loadStore()).length };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
