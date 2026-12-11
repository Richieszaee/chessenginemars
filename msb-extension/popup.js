/* Popup Google Docs Generate Online — manajemen key (chrome.storage) + kontrol halaman. */
function show(msg) {
    const el = document.getElementById('msg') || (() => { const d = document.createElement('div'); d.id = 'msg'; document.body.appendChild(d); return d; })();
    el.textContent = typeof msg === 'string' ? msg : JSON.stringify(msg);
}

/* ---------- KEY MANAGEMENT ---------- */
const groqInput = document.getElementById('k-groq');
const geminiInput = document.getElementById('k-gemini');
const statusEl = document.getElementById('key-status');

function refreshStatus() {
    chrome.storage.local.get(['groq_key', 'gemini_keys'], (d) => {
        groqInput.value = d.groq_key || '';
        geminiInput.value = (d.gemini_keys || []).join('\n');
        const ok = !!(d.groq_key || (d.gemini_keys || []).length);
        statusEl.textContent = ok
            ? '✅ Key tersimpan — berlaku di semua situs (halaman lama: refresh sekali)'
            : '⚠️ Tanpa key = mode 🌐 GOOGLE ONLY (soal faktual). Math & soal gambar butuh key (gratis: console.groq.com/keys)';
        statusEl.style.color = ok ? '#9fdca4' : '#ffcc55';
    });
}

document.getElementById('k-save').addEventListener('click', () => {
    const gemini = geminiInput.value.split('\n').map(s => s.trim()).filter(Boolean);
    chrome.storage.local.set({ groq_key: groqInput.value.trim(), gemini_keys: gemini }, () => {
        refreshStatus();
        show('🔑 Key disimpan — refresh halaman soal kalau lagi kebuka');
    });
});

/* ---------- AI MODE SELECTOR ---------- */
const modeSel = document.getElementById('ai-mode');
if (modeSel) {
    chrome.storage.local.get(['ai_mode'], (d) => { modeSel.value = d.ai_mode || 'groq'; });
    modeSel.addEventListener('change', () => {
        chrome.storage.local.set({ ai_mode: modeSel.value }, () => {
            show('🎛️ Mode AI: ' + modeSel.value + ' — halaman soal langsung kepake (tanpa refresh)');
        });
    });
}


/* ---------- SUMBER JAWABAN (AI / GOOGLE ONLY) ---------- */
const backendSel = document.getElementById('ai-backend');
if (backendSel) {
    chrome.storage.local.get(['ai_backend'], (d) => { backendSel.value = d.ai_backend || 'auto'; });
    backendSel.addEventListener('change', () => {
        chrome.storage.local.set({ ai_backend: backendSel.value }, () => {
            show(backendSel.value === 'groq' ? '🟢 GROQ aktif (ANSWER ONLY) — jawab langsung dari soal tanpa search; soal gambar dibaca vision Llama-4 Scout. Isi key Groq (gsk_…) di atas kalau belum → 💾 Simpan. Langsung kepake tanpa refresh' : backendSel.value === 'puter' ? '🟠 PUTER ONLY aktif — akun Puter lo jadi solver utama (tetap irit 120/hari; bocor/cache/panen tetap dicek dulu). Halaman lama: refresh sekali' : backendSel.value === 'geminitab' ? '🖥️ LAYAR GEMINI aktif — klik ▶ → tab gemini.google.com kebuka & AI otomatis nulis jawaban; klik ▶ lagi layar AI tetap kebuka (gak ditutup). Pertama kali: LOGIN dulu di tab Gemini.' : backendSel.value === 'google'
                ? '🌐 GOOGLE ONLY aktif — jawab dari hasil Google Search, tanpa api key (halaman lama: refresh sekali)'
                : backendSel.value === 'gemini'
                ? '🧠 GEMINI UTAMA aktif — tombol abu-abu kirim semua soal ke Gemini, baca gambar juga (halaman lama: refresh sekali)'
                : '🤖 AI + Google Search aktif (halaman lama: refresh sekali)');
        });
    });
}

refreshStatus();

/* ---------- KONTROL HALAMAN ---------- */
async function callMSB(fnName) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;
    try {
        const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            world: 'MAIN',   // penting: window.msb hidup di MAIN world (page context)
            func: (name) => {
                if (!window.msb) return { error: 'Bola gak ada di halaman ini — buka halaman soal dulu' };
                try {
                    const out = window.msb[name] && window.msb[name]();
                    if (name === 'inspect') return out && typeof out === 'object'
                        ? { type: out.typeInfo?.type, options: out.options?.length, images: out.images?.length, text: (out.text || '').slice(0, 120) }
                        : out;
                    if (typeof out === 'string') return out;   // 🩹 v3.7.1: diag/grades/toggleGrades balikin STRING — dulu dibuang (cuma {ok:name}) → laporan gak pernah tampil di popup
                    return { ok: name };
                } catch (e) { return { error: String(e) }; }
            },
            args: [fnName]
        });
        const r = results?.[0]?.result;
        if (r && r.error) show(r.error);
        else if (typeof r === 'string') { show(r); try { await navigator.clipboard.writeText(r); show(r + '\n\n✅ Copy ke clipboard — paste ke chat'); } catch (e) {} }   // 🩺 v3.1.9: diag → tampil di popup + auto-copy
        else if (r && r.type) show(`Tipe: ${r.type} · opsi: ${r.options} · img: ${r.images}`);
        else if (fnName === 'inspect') show('Tidak ada soal terdeteksi di halaman ini');
        else show({ run: '▶ Menjawab semua soal...', shot: '📸 Screenshot halaman → AI liat & jawab…', poll: '📊 Polling AI — semua AI divote, abcd terbanyak menang…', undo: '↺ Jawaban dihapus', toggle: '👁 Bola di-toggle', clearCache: '🗑️ Cache jawaban dikosongkan — soal ditanya ulang', resetQuota: '🔄 Semua key & provider diaktifin lagi' }[fnName] || 'OK');
    } catch (e) {
        show('Gagal: ' + (e?.message || e) + ' (halaman sistem chrome:// gak bisa diinject)');
    }
}

document.getElementById('b-run').addEventListener('click', () => { callMSB('run'); window.close(); });
document.getElementById('b-shot').addEventListener('click', () => { callMSB('shot'); window.close(); });
document.getElementById('b-poll').addEventListener('click', () => { callMSB('poll'); window.close(); });
document.getElementById('b-undo').addEventListener('click', () => { callMSB('undo'); window.close(); });
document.getElementById('b-toggle').addEventListener('click', () => { callMSB('toggle'); window.close(); });
document.getElementById('b-insp').addEventListener('click', () => callMSB('inspect'));
document.getElementById('b-diag').addEventListener('click', () => callMSB('diag'));
document.getElementById('b-grades').addEventListener('click', () => callMSB('grades'));
document.getElementById('b-gradetoggle').addEventListener('click', () => callMSB('toggleGrades'));
document.getElementById('b-clrcache').addEventListener('click', () => callMSB('clearCache'));
document.getElementById('b-reset').addEventListener('click', () => callMSB('resetQuota'));
