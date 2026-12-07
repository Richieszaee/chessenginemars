/* login.js — 🔐 v4.4.0 LOGIN-STYLE: email + password(=key Groq) → chrome.storage → GROQ ONLY.
   Nol settings: satu-satunya UI. Key gak pernah keluar dari browser (cuma ke API Groq dari content.js). */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const viewLogin = $('view-login'), viewAktif = $('view-aktif');
    const emailEl = $('email'), pwdEl = $('pwd'), errEl = $('err');

    const st = { saved: null, email: '' };   // state buat UI & test

    function stGet(keys) {
        return new Promise((res) => {
            try { chrome.storage.local.get(keys, res); } catch (e) { res({}); }
        });
    }
    function stSet(obj) {
        return new Promise((res) => {
            try { chrome.storage.local.set(obj, res); } catch (e) { res(); }
        });
    }
    function stRm(keys) {
        return new Promise((res) => {
            try { chrome.storage.local.remove(keys, res); } catch (e) { res(); }
        });
    }

    function maskKey(k) { return k.length > 12 ? k.substring(0, 6) + '…' + k.substring(k.length - 4) : '•••'; }

    function showAktif(key, email) {
        st.saved = key; st.email = email;
        $('chip-mail').textContent = (email || 'akun') + ' · key ' + maskKey(key);
        viewLogin.classList.add('hidden');
        viewAktif.classList.remove('hidden');
    }
    function showLogin(email) {
        st.saved = null;
        emailEl.value = email || 'imcoolsimcools@gmail.com';
        pwdEl.value = '';
        errEl.textContent = '';
        viewAktif.classList.add('hidden');
        viewLogin.classList.remove('hidden');
        setTimeout(() => { try { pwdEl.focus(); } catch (e) {} }, 60);
    }

    async function submit() {
        const email = (emailEl.value || '').trim();
        const key = (pwdEl.value || '').trim();
        errEl.textContent = '';
        if (!key) { errEl.textContent = 'Password (key Groq) masih kosong.'; return 'kosong'; }
        if (!/^gsk_[A-Za-z0-9]{16,}$/.test(key)) { errEl.textContent = 'Key Groq bentuknya gsk_… ( gratis: console.groq.com/keys ).'; return 'format'; }
        await stSet({ groq_key: key, msb_email: email, ai_backend: 'groq' });
        showAktif(key, email);
        return 'ok';
    }
    async function ganti() {
        const d = await stGet(['msb_email']);
        showLogin(d.msb_email);
        return 'ganti';
    }
    async function hapus() {
        await stRm(['groq_key', 'msb_email', 'ai_backend']);
        showLogin('');
        return 'hapus';
    }

    $('btn-masuk').addEventListener('click', submit);
    pwdEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    $('peek').addEventListener('click', () => { pwdEl.type = pwdEl.type === 'password' ? 'text' : 'password'; });
    $('btn-ganti').addEventListener('click', ganti);
    $('btn-hapus').addEventListener('click', hapus);

    (async function init() {
        const d = await stGet(['groq_key', 'msb_email']);
        if (d.groq_key) showAktif(d.groq_key, d.msb_email);
        else showLogin(d.msb_email);
    })();

    /* handle buat test/debug */
    window.__msbLogin = { submit, ganti, hapus, state: () => ({ saved: st.saved, email: st.email, loginShown: !viewLogin.classList.contains('hidden'), aktifShown: !viewAktif.classList.contains('hidden'), err: errEl.textContent }) };
})();
