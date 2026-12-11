/* content.js — Google Classroom Tools v1.0.0 (ADMIN VIEW)
   Icon toolbar → toggle: SEMUA elemen yang di-hide di halaman kebuka
   (display:none, visibility:hidden, opacity:0, atribut hidden, details kekupat,
   collapse max-height:0+overflow, shadow DOM ikut). Klik lagi → balik semula.
   View doang — tanpa AI, tanpa login, tanpa server. Console senyap. */
(function () {
    if (window.__GCT_LOADED) return;
    window.__GCT_LOADED = true;
    'use strict';

    const VER = '1.0.0';
    const DEBUG = false;
    const log = (...a) => { if (DEBUG) console.log('[GCT]', ...a); };

    const CLS = 'gct-rv';
    const CSS = '.' + CLS + '{display:revert!important;visibility:visible!important;opacity:1!important;max-height:none!important;height:auto!important;overflow:visible!important;position:revert!important;inset:auto!important;pointer-events:auto!important;clip-path:none!important;transform:none!important;filter:none!important;content-visibility:visible!important;}';

    let on = false, count = 0, observer = null, toastEl = null, toastTimer = null;
    const mem = [];   // snapshot buat restore: {el, hiddenAttr, open}

    /* ---------- deteksi tersembunyi (computed style) ---------- */
    function skipEl(el) {
        const t = el.tagName;
        return t === 'SCRIPT' || t === 'STYLE' || t === 'LINK' || t === 'TEMPLATE' || t === 'HEAD' || t === 'META' || t === 'TITLE';
    }
    function hiddenNow(el) {
        if (el.tagName === 'INPUT' && el.type === 'hidden') return false;   // gak bisa dirender browser
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return false; }
        if (!cs) return false;
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
        if (parseFloat(cs.opacity || '1') === 0) return true;
        const mh = parseFloat(cs.maxHeight || 'none');
        const ov = String(cs.overflow || '') + String(cs.overflowY || '');
        if (!isNaN(mh) && mh === 0 && /hidden|clip/.test(ov)) return true;
        return false;
    }

    /* ---------- reveal ---------- */
    function revealOne(el) {
        if (el.__gctDone || skipEl(el) || !(el instanceof Element)) return false;
        el.__gctDone = true;
        const rec = { el, hiddenAttr: el.hasAttribute('hidden'), open: el.tagName === 'DETAILS' ? !el.open : false };
        let did = false;
        if (rec.hiddenAttr) { el.removeAttribute('hidden'); el.classList.add(CLS); did = true; }
        if (hiddenNow(el)) { el.classList.add(CLS); did = true; }
        if (rec.open) { el.setAttribute('open', ''); did = true; }
        if (did) { mem.push(rec); return true; }
        return false;
    }
    function revealRoot(root) {
        let n = 0;
        const walk = (node) => {
            if (!node) return;
            if (node instanceof Element && revealOne(node)) n++;
            if (node.querySelectorAll) node.querySelectorAll('*').forEach((el) => { if (revealOne(el)) n++; });
            if (node.shadowRoot) walk(node.shadowRoot);
        };
        walk(root);
        return n;
    }
    function enable() {
        try { const st = document.createElement('style'); st.id = 'gct-style'; st.textContent = CSS; (document.head || document.documentElement).appendChild(st); } catch (e) {}
        count = revealRoot(document);
        observer = new MutationObserver((muts) => {
            let add = 0;
            muts.forEach((m) => { m.addedNodes.forEach((nd) => { add += revealRoot(nd); }); });
            if (add) { count += add; toast('👁 ' + count + ' elemen kebuka'); }
        });
        try { observer.observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
        log('admin view ON,', count, 'elemen');
    }
    function disable() {
        if (observer) { try { observer.disconnect(); } catch (e) {} observer = null; }
        mem.forEach((r) => {
            try {
                r.el.classList.remove(CLS);
                r.el.__gctDone = false;
                if (r.hiddenAttr) r.el.setAttribute('hidden', '');
                if (r.open) r.el.removeAttribute('open');
            } catch (e) {}
        });
        mem.length = 0; count = 0;
        const s = document.getElementById('gct-style'); if (s && s.parentElement) s.parentElement.removeChild(s);
        log('admin view off, restore');
    }
    function toggle() {
        on = !on;
        if (on) { enable(); toast('👁 ' + count + ' elemen kebuka'); }
        else { disable(); toast('Admin view off'); }
        return on;
    }

    /* ---------- toast minimal (auto-ilang) ---------- */
    function toast(t) {
        try {
            if (!toastEl || !toastEl.parentElement) {
                toastEl = document.createElement('div');
                toastEl.id = 'gct-toast';
                toastEl.setAttribute('style', 'position:fixed;left:24px;bottom:24px;z-index:2147483647;background:#188038;color:#fff;padding:10px 18px;border-radius:24px;font:13px Roboto,"Segoe UI",Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.25);transition:opacity .3s;pointer-events:none;');
                (document.body || document.documentElement).appendChild(toastEl);
            }
            toastEl.textContent = t;
            toastEl.style.opacity = '1';
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => { try { toastEl.style.opacity = '0'; } catch (e) {} }, 2200);
        } catch (e) {}
    }

    /* ---------- pesan dari background ---------- */
    try {
        chrome.runtime.onMessage.addListener((msg, _s, send) => {
            if (msg && msg.type === '__gct_toggle') { toggle(); send({ ok: true, on, count }); }
        });
    } catch (e) {}

    /* API buat test/debug */
    window.__gctView = { toggle, state: () => ({ on, count, ver: VER }) };
})();
