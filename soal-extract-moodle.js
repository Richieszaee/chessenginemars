// ==UserScript==
// @name         MSB Soal Extract — Moodle (inject / Tampermonkey)
// @namespace    msb.soal.extract
// @version      1.0.0
// @description  📄 Extract soal ujian Moodle: semua soal + opsi + jawaban lo (✓ benar/✗ salah) + kunci (kalau halaman review) → otomatis download soal-ujian.txt. Tanpa GUI. Alt+E = copy semua soal ke clipboard.
// @author       MSB
// @match        *://*/*
// @grant        none
// @run-at       document-end
// ==/UserScript==
/* 📄 CARA PAKAI: Tampermonkey → paste semua file ini → Save → buka halaman soal/review Moodle.
   Tiap halaman kebuka → soal-soal di halaman itu di-EXTRACT otomatis & di-akumulasi (localStorage)
   → otomatis download "soal-ujian.txt" (isinya SEMUA soal yang pernah dilewati).
   Alt+E = copy semua ke clipboard. Alt+R = hapus hasil akumulasi (mulai dari 0).
   NOL GUI — hasilnya cuma file .txt / clipboard. Debug: __msbSoal.text() / __msbSoal.data() */
(function () {
    'use strict';
    if (window.__msbSoalExtract) return;
    window.__msbSoalExtract = true;
    const LS = 'msb_soal_extract';
    const VER = '1.0.0';

    /* ---------- PARSE ---------- */
    function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return String(h); }
    function typeLabel(que) {
        const m = (que.className.match(/qtype-([a-z_]+)/) || [])[1];
        const map = { multichoice: 'Pilihan Ganda', truefalse: 'Benar/Salah', shortanswer: 'Isian Pendek', essay: 'Esai', matching: 'Menjodohkan', numerical: 'Numerik', ddwtos: 'Isi ke Tempat Kosong', ddmarker: 'Tandai Gambar', gapselect: 'Pilih Gap' };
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
        const options = []; const selects = []; const textInputs = [];
        Array.from(scope.querySelectorAll('input[type=radio], input[type=checkbox]')).forEach((el) => {
            if (!/answer/i.test(el.name || '')) return;
            const lab = el.closest('label') || document.querySelector('label[for="' + el.id + '"]') || el.parentElement;
            options.push({ el, checked: !!el.checked, label: ((lab && lab.innerText) || '').replace(/\s+/g, ' ').trim() });
        });
        Array.from(scope.querySelectorAll('select')).forEach((sel) => {
            if (!/answer|choose|sub/i.test(sel.name || sel.id || '')) return;
            selects.push(sel);
            Array.from(sel.options).forEach((o, k) => { const t = o.text.trim(); if (t && !/choose|pilih|^\s*$/i.test(t)) options.push({ el: sel, optIndex: k, checked: sel.selectedIndex === k, label: t }); });
        });
        Array.from(scope.querySelectorAll('input[type=text]')).forEach((el) => { if (/answer/i.test(el.name || '')) textInputs.push({ el, value: el.value || '' }); });
        const correct = que.classList.contains('correct');
        const wrong = que.classList.contains('incorrect') || que.classList.contains('partiallycorrect');
        const feedback = ((que.querySelector('.rightanswer') && que.querySelector('.rightanswer').innerText) || '').replace(/\s+/g, ' ').trim();
        return { text, imgs, options, selects, textInputs, correct, wrong, feedback, type: typeLabel(que) };
    }
    function fmtQuestion(idx, q) {
        let t = '[' + idx + '] (' + q.type + ')\n' + q.text + '\n';
        const opts = q.options.filter(o => o.label);
        if (opts.length) t += opts.map((o, i) => String.fromCharCode(65 + i) + '. ' + o.label + (o.checked ? '  ←(dipilih)' : '')).join('\n') + '\n';
        q.textInputs.forEach((ti, i) => { if (ti.value) t += 'Isian ' + (i + 1) + ': ' + ti.value + '\n'; });
        if (q.correct || q.wrong) t += 'Status: ' + (q.correct ? '✓ BENAR' : q.wrong ? '✗ SALAH' : '-') + '\n';
        if (q.feedback) t += 'Kunci: ' + q.feedback.replace(/^Jawaban yang benar adalah:?\s*/i, '').replace(/^The correct answer is:?\s*/i, '') + '\n';
        if (q.imgs.length) t += 'Gambar: ' + q.imgs.join(' | ') + '\n';
        return t;
    }

    /* ---------- EXTRACT + AKUMULASI ---------- */
    function extractAll() {
        const out = [];
        Array.from(document.querySelectorAll('.que')).forEach((que) => {
            const q = parseQuestion(que);
            if (!q || !q.text) return;
            out.push({ h: hash(q.text), s: fmtQuestion(out.length + 1, q) });
        });
        return out;
    }
    function loadStore() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; } }
    function saveStore(st) { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} }
    function mergedText() {
        const st = loadStore();
        const keys = Object.keys(st).sort((a, b) => st[a].n - st[b].n);
        if (!keys.length) return '';
        const head = '=== SOAL UJIAN — ' + (document.title || 'Moodle').replace(/\s+/g, ' ').trim() + ' ===\n(' + keys.length + ' soal terkumpul · di-extract ' + new Date().toLocaleString('id-ID') + ' · MSB Soal Extract v' + VER + ')\n\n';
        return head + keys.map((k, i) => st[k].s + '\n').join('');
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
        catch (e) { return txt; }   // clipboard diblok → teks balik (tinggal paste manual)
    }
    function reset() { try { localStorage.removeItem(LS); } catch (e) {} return 'hasil extract dihapus'; }

    document.addEventListener('keydown', (e) => {
        if (e.altKey && (e.key === 'e' || e.key === 'E')) { copyAll(); }
        if (e.altKey && (e.key === 'r' || e.key === 'R')) { reset(); }
    });

    function start() {
        setTimeout(run, 800);   // extract otomatis tiap halaman soal/review kebuka
        window.__msbSoal = { extract: run, text: mergedText, copy: copyAll, download: download, reset: reset, data: () => loadStore(), count: () => Object.keys(loadStore()).length };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
