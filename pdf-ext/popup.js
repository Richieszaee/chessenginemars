/* popup.js — Google Docs PDF Export v1.0.0
   Ambil tab aktif → 2 tombol: (1) cetak halaman ini, (2) fetch HTML → kumpulin
   semua link (situs sama, maks N) → antrean cetak di background.
   Progress di-poll tiap 500ms. */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const BAD = /^(chrome|edge|about|devtools|chrome-extension|view-source):/i;
    let pollT = null;

    function opts() {
        const n = Math.max(1, Math.min(50, parseInt(($('maxn').value || '15'), 10) || 15));
        const d = Math.max(0, Math.min(10, parseFloat($('delayn').value) || 0));
        return { maxPages: n, sameSite: $('samesite').checked, printBackground: $('bg').checked, renderDelayMs: d * 1000 };
    }

    /* salinan extractLinks (popup punya DOMParser; SW gak punya) */
    function extractLinks(html, base, o) {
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
            if (o.sameSite !== false && u.host !== baseHost) return;
            u.hash = '';
            const s = u.toString();
            if (seen.has(s)) return;
            seen.add(s);
            out.push(s);
        });
        return out.slice(0, o.maxPages || 15);
    }

    function render(s) {
        $('prog').style.display = 'block';
        const ok = s.done, tot = Math.max(1, s.total);
        $('bar').style.width = Math.round(((ok + s.failed) / tot) * 100) + '%';
        $('stat').textContent = s.running
            ? ('Mencetak ' + (ok + s.failed + 1) + '/' + s.total + ' — ' + (s.current || ''))
            : ('🏁 ' + s.done + ' sukses' + (s.failed ? ', ' + s.failed + ' gagal' : '') + ' — cek Downloads/DocsExport');
        $('vlog').innerHTML = '';
        (s.log || []).forEach((t) => {
            const li = document.createElement('li');
            li.textContent = t;
            $('vlog').appendChild(li);
        });
        if (!s.running) { clearInterval(pollT); pollT = null; setBtns(true); }
    }
    function setBtns(on) { $('btn-one').disabled = !on; $('btn-all').disabled = !on; }
    function startPoll() {
        setBtns(false);
        $('err').textContent = '';
        clearInterval(pollT);
        const tick = () => chrome.runtime.sendMessage({ type: '__pdfx_state' }, (s) => { if (s) render(s); });
        tick();
        pollT = setInterval(tick, 500);
    }

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const t = tabs && tabs[0];
        if (t && t.url && !BAD.test(t.url)) $('url').value = t.url;
    });

    $('btn-one').addEventListener('click', () => {
        const url = $('url').value.trim();
        if (!/^https?:/i.test(url) || BAD.test(url)) { $('err').textContent = 'Buka halaman web biasa (http/https) dulu.'; return; }
        chrome.runtime.sendMessage({ type: '__pdfx_print', urls: [url], opts: opts() }, (r) => {
            if (r && r.ok) startPoll(); else $('err').textContent = (r && r.error) || 'gagal mulai';
        });
    });

    $('btn-all').addEventListener('click', () => {
        const url = $('url').value.trim();
        if (!/^https?:/i.test(url) || BAD.test(url)) { $('err').textContent = 'Buka halaman web biasa (http/https) dulu.'; return; }
        $('err').textContent = 'Ngambil daftar link…';
        fetch(url).then((r) => r.text()).then((html) => {
            const links = extractLinks(html, url, opts());
            if (!links.length) { $('err').textContent = 'Gak ada link lain di halaman ini — pakai "Cetak halaman ini".'; return; }
            chrome.runtime.sendMessage({ type: '__pdfx_print', urls: [url].concat(links), opts: opts() }, (r) => {
                if (r && r.ok) startPoll(); else $('err').textContent = (r && r.error) || 'gagal mulai';
            });
        }).catch(() => { $('err').textContent = 'Gagal ngambil halaman — coba "Cetak halaman ini" aja.'; });
    });

    $('btn-folder').addEventListener('click', () => { try { chrome.downloads.showDefaultFolder(); } catch (e) {} });
})();
