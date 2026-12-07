/* ============================================================
   MSB Quiz Helper (Grey Ball) — Chrome Extension (MV3) v4.4.0
   Content script world:MAIN. Key diisi lewat POPUP (chrome.storage
   → bridge.js → postMessage) — berlaku di semua situs (Quizizz/
   Wayground, Extraordinary CBT, Moodle, Google Forms).
   v4.3.0 ⚪ TITIK TRANSPARAN (user: 'tombol abu2 jadi transparan,
   gui-nya segeda titik kayak toggle kecil, tapi hitbox-nya sama
   kayak abu2'):
   - Visual bola = TITIK kecil (9px) SEMI-TRANSPARAN (abu muda;
     ↺ titik merah muda, 📊 titik biru muda) — glyph/emoji ILANG.
   - HITBOX TETAP 28×28 persis bola abu-abu lama (mudah diklik,
     susah keliatan); hover → titik memudar jadi jelas sebentar.
   - Badge counter & semua fungsi (run/undo/poll) gak berubah.
   v4.4.0 🔐 LOGIN-STYLE (user: 'pas di click kayak new tab → login
   google, taro key aja di password gmail, abis itu langsung bisa
   AI tanpa settings, groq only, console jangan keliatan'):
   - Klik icon extension → TAB LOGIN (login.html, gaya sign-in) —
     email + kolom password = tempat naro KEY GROQ. Simpan → beres.
   - NOL SETTINGS: popup dihapus dari manifest; backend DIPAKSA
     'groq' (default + saat key nyampe dari storage) — verifikasi
     silang & fallback lokal tetap.
   - CONSOLE SENYAP: DEBUG default false → log() no-op (msb.debug()
     buat nyalain lagi kalau perlu debug).
   v4.2.0 🟢 GROQ DIBENERIN (user: 'katanya temen groq key-nya bagus —
   yang dulu pake groq aja kayaknya, tapi di benerin'):
   1. 🐛 BUG lama kebongkar: listener msb_keys masih allowlist era lama
      ['google','auto','gemini'] → backend puter/geminitab/groq yang
      dipilih di popup DITOLAK SENYAP & gak pernah disimpan ke
      localStorage (hilang tiap refresh). Sekarang SEMUA backend
      diterima + langsung persist → backend langsung aktif tanpa F5.
   2. Backend 🟢 GROQ (key) balik sebagai opsi popup: Groq DULU buat
      SEMUA soal — teks (Qwen3.8/Kimi/Llama) & gambar (Llama-4 Scout
      vision ✓) — TANPA gpt-oss (dilarang user sejak v2.6.5); mentok
      → Gemini → lokal + verifikasi silang tetap jalan.
   3. 🟢 ANSWER ONLY (user: 'groq answer only gak perlu sumber
      data'): mode groq langsung nanya ke Groq dari teks soal doang —
      TANPA Google Search dulu (hemat ~25 dtk kalau engine mati).
   4. 👁️ GROQ VISION ON (user: 'groq dikasih vision — jadiin soal
      imagenya text abis itu groq nya ngerti'): dulu supportsVision
      false → soal gambar di-skip instan; sekarang Llama-4 Scout/
      Maverick (multimodal) — gambar di-attach ke prompt → Groq
      'ngerti' soal gambar langsung.
   5. popup: opsi 🟢 GROQ di 'Sumber jawaban' + label mode lama yang
      masih nyebut 'gpt-oss dulu' di-update.
   v4.1.0 🟠 PUTER — LAST RESORT (permintaan user: "YAUDAH LAST
   RESORT PUTER tapi ai nya tolong irit dan bagus, aku ada dulu"):
   1. IRIT: Puter DIPANGGIL HANYA kalau SEMUA jalur lain gagal
      (LocalMath → bypass-leak → cache → konsensus keyless → search/
      ensemble → semua key AI → Chrome lokal) + limit 120 panggilan/
      hari (persist, reset ganti hari) + jeda min 1.2 dtk antar
      panggilan + 1 request/soal (nol retry soal yang sama).
   2. BAGUS: gpt-5.4-mini dulu (pintar & murah), gpt-5.4-nano
      cadangan; normalize:true → format jawaban konsisten semua
      provider; vision via URL asli kalau ada (dataURL → teks saja).
   3. SDK js.puter.com/v2 di-inject sekali saat butuh; halaman CSP
      ketat/jaringan blok → gagal cepat & graceful (run lanjut ke
      fallback ⚠). Kena limit/auth → dead + auto-recovery 30 mnt.
   4. AUTO_SAVE += puter (jawaban Puter ke-cache); Diag: 'puter
      last-resort: N/120'; API msb.puter().
   Fitur utuh: auto-recovery Gemini/search (v3.9.0), polling AI,
   GEMINI no-key, konsensus, bypass-page, pelapor nilai, X/C.
   Test 116/116 PASS (puter 15: + vision-dataURL v53 + auth-toast).
   ============================================================ */


(async function () {
    'use strict';

    /* 🛡️ TRUSTED TYPES SHIM (v2.5.2) — situs ketat (google.com dll) bikin injeksi HTML
       jadi error & bola gak jadi dibikin. Policy 'default' pasif ini nerima string apa adanya. */
    try { if (window.trustedTypes && window.trustedTypes.createPolicy && !window.trustedTypes.defaultPolicy) window.trustedTypes.createPolicy('default', { createHTML: s => s, createScript: s => s, createScriptURL: s => s }); } catch (e) {}
    /* 🛡️ anti dobel-inject (extension: content.js jalan native world:MAIN + fallback inject dari bridge) */
    if (window.__MSB_LOADED) return;
    window.__MSB_LOADED = true;
    try { if (document.documentElement) document.documentElement.dataset.msbOn = '1'; } catch (e) {}   // marker lintas-world: bridge liat ini, gak inject dobel

    /* =========================================================================
       CONFIG — Backend utama = Gemini (key). Fallback = AI lokal Chrome.
       TANPA Puter.

       CHANGELOG 2.6.2 (GROQ DULU KAYAK DULU — TAPI LEBIH PINTER):
       - Default mode = 'groq': Groq gpt-oss-120b JADI UTAMA lagi (kayak versi lama
         yang diminta), tapi begitu Groq mentok/gagal → fallback PINTAR: Gemini Flash
         → Gemma 3 27B (vision, 14.4k/hari) → flash-lite → lokal. Dulu turunnya ke
         flash-lite (lemah) — sekarang tetap pintar.
       - Semua mode lain (quality/gemma/fast) tetap tersedia di dropdown popup.
       - Groq sendiri tetap pakai otak penuh: prompt tutor Kurikulum Merdeka +
         reasoning medium (sudah sejak v2.5.3).

       CHANGELOG 2.7.4 (AUDIT & BUGFIX — tanpa perubahan perilaku):
       - 🐛 FIX runAll: state.busy gak di-reset kalau ada error di tengah proses
         (bola macet "Proses..." selamanya) → sekarang try/finally.
       - 🐛 FIX fsReposition: pas fullscreen, bola bisa ke-add ulang walau mode
         hidden (tombol C) → sekarang dihormati.
       - 🐛 FIX jawaban AI >500 char kepotong (pilihan dropdown panjang match gagal)
         → limit jadi 2000.
       - 🐛 FIX src gambar opsi RELATIF (/img/a.png) gak ke-resolve → loadImage gagal
         diam-diam. Sekarang di-resolve ke URL absolute.
       - Review: skoring huruf-vs-teks applyAnswer ternyata BUKAN bug (exact text
         menang) — dibiarkan.

       CHANGELOG 2.7.3 (KEY KOSONG GAK DIAM-DIAM LAGI):
       - 🐛 Dulu: key Groq kosong → provider di-skip SENYAP → cuma keliatan "fail"
         tanpa penjelasan (log user: radio 4 opsi terdeteksi tapi gak ada 🔹 coba).
       - FIX: key kosong sekarang jelas di console: "🔑 Groq: key KOSONG — klik ikon
         extension, isi Groq key di popup". Timeout 429/401 juga tetap dicatat.

       CHANGELOG 2.7.2 (OPSI JAWABAN BERUPA GAMBAR — A/B/C/D itu gambar):
       - 🖼️ NEW: soal yang OPSINYA gambar (mis. ikon toolbar, pilihan bergambar) —
         sekarang didukung penuh. Dulu opsi bergambar dianggap "kosong" & dibuang.
       - Gambar tiap opsi dikirim ke AI BERLABEL PER HURUF ("GAMBAR OPSI A", "GAMBAR
         OPSI B", ...) setelah gambar soal → AI lihat & pilih hurufnya.
       - Opsi bisa gabungan teks+gambar; alt-text ikut dipakai.
       - Prompt: urutan gambar opsi dijelaskan + huruf harus sesuai urutan terlampir.

       CHANGELOG 2.7.1 (HIGH-RES VISION — gambar gak dijadiin buram lagi):
       - 🐛 AKAR "KURANG PENGLIHATAN": semua gambar DIGABUNG jadi 1 canvas lalu
         di-scale-down BARENGAN + JPEG turun sampe kualitas 0.5 → teks/angka kecil
         di infografis jadi buram → model "gak bisa liat".
       - FIX: gambar dikirim TERPISAH-PISAH (bukan digabung), masing-masing resolusi
         tinggi (maks 2048px), JPEG gak boleh turun di bawah 0.75, limit per gambar
         1.200KB, MAX_IMAGES 3→4.
       - Gemini: gambar-gambar masuk sebagai beberapa inlineData; Groq Llama-4: beberapa
         image_url (didukung native, maks 5 gambar).
       - Prompt: "gambar dikirim terpisah resolusi tinggi — baca SEMUA teks & angka".

       CHANGELOG 2.7.0 (FOKUS: JAGO GAMBAR + MULTIPLE CHOICE MOODLE/CBT):
       - 👁️ SOAL BERGAMBAR → Gemini Flash DULU (vision terbaik yang gratis) —
         baru Groq Llama-4 Scout (juga vision). Teks doang → tetap Groq dulu.
       - 🔀 VERIFIKASI SILANG: jawaban dari Llama dicek oleh Gemini, jawaban dari
         Gemini dicek oleh Llama (model beda keluarga = salah-nya gak nyebarkan).
       - 📝 Prompt MCQ: huruf jawaban WAJIB cocok salah satu opsi; kalau ada gambar,
         jawaban BERDASARKAN isi gambar.
       - Moodle/CBT: deteksi radio udah aman sejak v2.6.4 (radio gak kebuang,
         Benar/Salah jadi opsi, profile alazhar33 aktif).

       CHANGELOG 2.6.6 (LLAMA 4 ANTI-NGAWUR):
       - Llama 4 (Scout/Maverick) dipaksa mikir DALAM: reasoning_effort = 'high'
         (bukan medium) → nalar bertahap sebelum jawab, akurasi naik signifikan
         di soal logika/PPKn/perhitungan. Kuota masih 1.000/hari — aman.
       - Prompt Llama diperkuat: "verify your answer against the question once
         more before responding" — self-check sebelum output.
       - temperature 0.05 khusus Llama (makin deterministik, gak kreativitas asal).
       - max_tokens 4096 tetap — reasoning high butuh ruang, jawaban gak kepotong.

       CHANGELOG 2.6.5 (GROQ TANPA GPT-OSS — Llama 4 jadi model utama):
       - Model Groq diganti: gpt-oss-120b/20b DILARANG (permintaan user) → utama =
         meta-llama/llama-4-scout (pinter + VISION!), lalu llama-4-maverick →
         groq/compound-mini → qwen. Filter pengaman: gpt-oss gak pernah kepanggil
         walau katalog ngerelin.
       - Bonus: utama sekarang multimodal → soal BERGAMBAR bisa kejawab langsung
         di Groq tanpa fallback ke Gemini.
       - CACHE_VER baru → jawaban era gpt-oss ditanya ulang ke Llama 4.

       CHANGELOG 2.6.4 (FIX REGRESSION DETEKSI — Moodle/alazhar33 & soal Benar-Salah):
       - 🐛 BUG #1 (BIANG KEROK "Options: 0" SEJAK v2.5.7!): filter tombol UI ngebuang
         semua elemen innerText-nya kosong → RADIO INPUT (yang gak punya innerText!)
         kebuang semua → situs radio (Moodle/quiz lama) gak ke-detect. Sekarang
         INPUT (radio/checkbox) GAK PERNAH difilter.
       - 🐛 BUG #2: "Benar"/"Salah" ketudung filter tombol-UI (padahal itu jawaban
         soal TRUE/FALSE Indonesia!) → dibolehin lagi sebagai opsi.
       - 🐛 BUG #3: jalur profile-situs balikin ELEMEN, jalur lain balikin PAIR
         {root, srcOptions} → mismatch bikin situs berprofile error. Sekarang
         SEMUA jalur balikin pair konsisten.
       - NEW profile situs: 'alazhar33' (alazhar33.infinityfree.me & sembarang domain
         alazhar33) → selector Moodle .que/.qtext.

       CHANGELOG 2.6.3 (STABILITY — GROQ AJA, GAK ADA EKSPERIMEN):
       - Rantai default: Groq (1.000/hari) → Gemini Flash → Flash-Lite → lokal.
         GEMMA DIPINGGIRKAN dari rantai default (gak dipanggil kecuali di mode 'gemma').
       - Gak ada fitur baru. Cuma ngestabilin yang udah jalan.

       CHANGELOG 2.6.1 (PILIH AI SENDIRI + GAK CUMA 10 SOAL PINTAR):
       - NEW AI MODE SELECTOR di POPUP (dropdown "Mode AI"):
           · QUALITY (default): Flash (pinter, ~20/hari) → Gemma 3 27B (~14.400/hari,
             PINTAR + VISION) → Flash-Lite → Groq → lokal
           · GEMMA (hemat pintar): Gemma 3 27B duluan — kuota 14k/hari, bisa VISION,
             kecerdasan mendekati Flash → sehari ±7.000 soal berkualitas!
           · FAST: Flash-Lite duluan (gak pinter tapi ngebut & kuota gede)
           · GROQ: Groq gpt-oss dulu (mode lama)
         Bisa juga dari console: msb.useMode('quality'|'gemma'|'fast'|'groq')
       - SOLUSI "jangan cuma 20 soal": Gemma 3 27B = multimodal (vision ✓) dengan
         kecerdasan mendekati Flash, kuota 14.400/hari → setelah Flash habis, jawaban
         TETAP PINTAR sampai ribuan soal, gak langsung turun ke model lemah.
       - Vision di semua lapisan: Flash ✓ · Gemma 27B ✓ · Groq llama-4 ✓ (flash-lite
         dilewati buat soal gambar).
       - Mode tersimpan (localStorage + chrome.storage) → refresh tetap kepake.

       CHANGELOG 2.6.0 (MODE QUALITY — AI YANG PALING PINTAR DULU):
       - Route baru: GEMINI FLASH PENUH (model gratis paling pintar) jadi UTAMA
         buat SEMUA soal — teks & gambar. Pas kuota Flash mentok (~20/hari),
         otomatis turun: Flash-Lite (~500/hari) → Groq gpt-oss (1.000/hari) → lokal.
       - GEMINI_QUALITY_FIRST: true di CONFIG — true = pinter dulu (default),
         false = balik hemat (flash-lite dulu, kuota gede).
       - Alasan: keluhan akurasi = kualitas model, bukan cuma prompt. Flash penuh
         jauh lebih teliti dari gpt-oss-120b & flash-lite di soal nalar/PPKn.

       CHANGELOG 2.5.9 (FIX STRUKTURAL — opsi gak di-deteksi ulang lagi):
       - AKAR MASALAH: opsi yang BERHASIL ke-detect pas mencari soal, gak dibawa
         ke proses jawab — proses jawab nge-deteksi ULANG pakai jalur berbeda yang
         bisa gagal → "unknown | Options: 0" selamanya.
       - FIX: opsi yang MENANGKAP root soal sekarang DIBAWA IKUT (srcOptions) dan
         dipakai LANGSUNG pas dijawab — apapun metodenya (radio/class/huruf/sibling),
         yang ke-detect PASTI dijawab. Log MULAI & inspect sekarang cetak versi
         (v2.5.9) biar ketahuan instan kalau ada yang jalan versi lama.

       CHANGELOG 2.5.8 (FIX "unknown | Options: 0" FINAL — 2 jalur deteksi disinkronkan):
       - AKAR MASALAH: collectOptions (pencari soal) udah punya heuristik huruf+sibling,
         tapi detectQuestionType (penguji opsi pas dijawab) GAK → opsi ketemu tapi
         ditanyain "unknown | Options: 0" → gak pernah nanya AI. Dua fungsi sekarang
         PAKAI SUMBER SAMA (collectOptions) → apapun yang ke-detect, pasti kejawab.
       - TEKS SOAL PENDEK → naik ke induk cari teks soal penuh (root sempit dari
         UI terpisah soal-vs-opsi).
       - Warning "Gak ada key Gemini" gak muncul lagi di mode Groq (cuma kalau
         beneran gak ada backend apapun).

       CHANGELOG 2.5.7 (AKURASI LEVEL 3 — jawaban gak random lagi):
       - 🗑️ CACHE BERACUN DIBUANG: jawaban yang ke-save di era deteksi rusak (v2.5.2-2.5.5)
         masih dipakai ulang → CACHE_VER baru → semua jawaban lama ditanya ulang.
       - 🧹 FILTER TOMBOL UI: tombol non-jawaban (Skip/Next/Lanjut/50-50/Bonus/Submit/
         Lapor dll) gak lagi masuk daftar opsi → AI gak tertipu pilih "tombol game",
         dan klik jawaban gak nyasar ke tombol UI.
       - 📖 TEKS SOAL BERSIH: teks soal sekarang DIKURANGI teks opsi (dulu opsi ikut
         kebawa di teks soal → AI bingung dobel baca, jawabannya keliatan random).
       - 🔍 VERIFY_BELOW 90→95: hampir semua jawaban dicek ulang sebelum diklik.

       CHANGELOG 2.5.6 (FIX "gak dijawab" di Quizizz/Wayground UI baru — opsi di luar kontainer soal):
       - PENYEBAB: UI baru Wayground (Quizizz rebrand) naruh TOMBOL JAWABAN di kontainer
         TERPISAH dari elemen soal → root soal ke-detect tapi isinya gak ada opsi
         (Options: 0 → unknown → gak pernah nanya AI).
       - FIX ROOT EXPANSION: kalau opsi = 0, root dinaikkan bertahap ke induk
         (maks 5 tingkat) sampai opsi ketemu → teks soal + opsi disatukan.
       - Selector opsi nambah pola UI baru: data-testid choice/answer, button[class*=choice],
         aria-label pilih/jawaban.

       CHANGELOG 2.5.5 (FIX "Tipe: unknown | Options: 0" — opsi gak kebaca di situs tertentu):
       - NEW HEURISTIK GRUP SIBLING: kalau semua metode gagal, opsi dicari dari POLA
         VISUAL — 2-6 elemen kembar sejajar (tag & class sama, teks pendek <120,
         isinya beda-beda) di luar nav/header/footer → itu opsi pilihan ganda,
         apapun class-nya. Buat situs quiz/CBT yang render opsi polos total.
       - Guard anti-salah-tangkap: skip di dalam nav/header/footer/menu, skip kalau
         ada input di dalam, skip teks kosong/panjang/duplikat.

       CHANGELOG 2.5.4 (FIX BOLA ILANG PAS GAME QUIZIZZ/WAYGROUND MULAI):
       - PENYEBAB: Quizizz/Wayground masuk MODE FULLSCREEN pas soal mulai muncul.
         Di fullscreen, browser cuma render elemen yang di-fullscreen (root app-nya)
         → bola yang nempel di <body> jadi GAK KELIHATAN (padahal ada di DOM).
       - FIX: pas fullscreen aktif, bola otomatis DIPINDAH ke dalam elemen fullscreen
         (ikut subtree yang dirender) → keliatan lagi di pojok. Keluar fullscreen →
         balik ke <body>. Ditangani juga webkitFullscreenChanged (browser lama).
       - Fallback 1.2s: kalau re-render React ngapus bola lagi, watchdog bangun ulang.

       CHANGELOG 2.5.3 (FIX CRASH QUIZIZZ/WAYGROUND "Oops! Something went wrong #pg-"):
       - PENYEBAB: clickOption ngirim KLIK DOBEL (el.click() + dispatch MouseEvent lagi)
         + ngeset aria-* manual ke DOM React + gak cek elemen masih nempel → React
         Quizizz kacau → crash screen pas main.
       - FIX: klik SEKALI doang, cek isConnected, try/catch, aria-* dihapus.
       - FIX: jeda 600ms antar soal di runAll — SPA (Quizizz/dll) butuh waktu re-render.
       - NEW: domain BARU Quizizz dikenali: wayground.com (rebrand 2025) → profil
         selector sama dengan quizizz.com.
       - 🧠 AI LEBIH PINTAR buat soal pelajaran Indonesia (PPKn dll): prompt jadi
         tutor kurikulum Merdeka — PPKn/PAI dijawab NORMATIF (yang ideal sesuai
         Pancasila/norma, bukan opini), bahasa Indonesia sesuai PUEBI.
         reasoning_effort low→medium + max_tokens 4096 → model mikir lebih dalam.

       CHANGELOG 2.5.2 (BARENG 6 FIX — hasil lapangan):
       - FIX SOAL PANJANG: dulu AI cuma dikirim PARAGRAF PERTAMA soal (getQuestionText
         berhenti di elemen pertama) → jawaban gak nyambung buat soal bacaan panjang.
         Sekarang TEKS PENUH root soal (minus opsi/input) yang dikirim ke AI.
       - UNIVERSAL CBT: deteksi opsi nambah class Indonesia (jawaban/pilihan/opsi/pilgan)
         + opsi polos berhuruf/bernomor ("a. ..." / "1. ...") buat CBT custom tanpa radio;
         root soal kenal kata soal/pertanyaan/butir/ujian → jalan di platform CBT apapun.
       - BOLA DI GOOGLE (Trusted Types): 2 innerHTML diganti DOM API murni + shim policy
         → bola gak lagi crash di google.com & situs dengan CSP ketat.
       - EXTENSION: fetch AI/sync lewat smartFetch — kalau CSP halaman blok (Google),
         otomatis di-proxy lewat bridge.js (isolated world, imun CSP).
       - EXTENSION: all_frames + guard iframe (bola cuma di frame utama / frame ber-soal,
         gak nongol di iframe iklan) + fallback inject via <script> buat Chrome < 111
         (PC sekolah jadul) + web_accessible_resources.
       - VERIFY_BELOW 85 → 90 (verifikasi lebih sering = akurasi naik).
       - CACHE_VER baru → jawaban cache versi lama otomatis dibuang.

       CHANGELOG 2.5.1 (SEMUANYA GROQ):
       - Route dirubah: GROQ DULU untuk SEMUA soal — teks → gpt-oss-120b,
         gambar → llama-4-scout/maverick (vision). Gemini cuma fallback kalau
         Groq mati/kuota habis. Cerebras/GitHub/Pollinations cuma dipake di
         mode 'auto', gak pernah kepanggil di mode groq.

       CHANGELOG 2.5.0 (VISION DIOPTIMALKAN — baca gambar makin andal):
       - Gemini: kalo soal BERGAMBAR, kandidat diurut ulang → model flash PENUH
         (multimodal pasti) diprioritaskan, flash-lite diturunin (lite kadang gak
         support image input) → gambar beneran kebaca, gak buang attempt.
       - NEW Groq VISION: model llama-4 scout/maverick (multimodal) jadi fallback
         kedua buat soal gambar — format image_url OpenAI-compatible.
       - Alur gambar sekarang: Gemini (vision) → Groq llama-4 vision → lokal.
       - Catatan: Cerebras/GitHub/Pollinations text-only — dilewati buat soal gambar.

       CHANGELOG 2.4.1 (AKURASI LEVEL 2 — verifikasi + cache versioning):
       - NEW VERIFICATION PASS: jawaban dengan confidence < 85 otomatis DITANYA ULANG
         ke AI ("periksa independen: jawaban X benar gak?") — kalau hasil verifikasi
         beda, dipakai hasil verifikasi (menangkap banyak jawaban ngawur sebelum
         diklik ke halaman).
       - NEW hint soal jebakan: prompt sekarang ngajar AI soal "kecuali / NOT /
         except / yang BUKAN" = pilih opsi yang TIDAK sesuai (penyebab salah klasik).
       - temperature 0.2 → 0.1 (lebih deterministik/konsisten).
       - NEW CACHE VERSIONING: cache jawaban di-tag versi script — pasang versi baru
         = cache lama (dengan jawaban lama yang salah) otomatis DIBUANG, gak perlu
         msb.clearCache() manual lagi tiap update.
       - Kalau masih ada yang salah: jalankan msb.inspect() di halaman soal itu dan
         kirim hasilnya — biar bisa dibenerin per-kasus.

       CHANGELOG 2.4.0 (AKURASI — fix jawaban "ngawur"):
       - FIX: jawaban lama yang SALAH ke-cache di jsonblob terus dipakai ulang
         → NEW msb.clearCache() buat kosongin cache (jalankan SEKALI setelah update,
         biar semua soal ditanya ulang ke AI dengan logika baru).
       - FIX parser: dulu ambil BARIS PERTAMA balikan AI — kalau model ngobrol dulu
         ("Sure! here is...") yang keambil bukan jawabannya → NGAWUR. Sekarang parser
         cari pola jawaban beneran (baris "b. teks" / "answer: b" / "jawaban: b"),
         buang markdown (bold/backtick), dan confidence diambil dari kata "confidence".
       - FIX prompt dobel huruf: opsi dari label sering udah bawa "a. Jakarta" sendiri
         → di prompt jadi "a. a. Jakarta" → AI salah pilih huruf. Sekarang label
         dibersihin dulu dari penomoran bawaan.
       - FIX output format STRICT: prompt maksa "baris 1 = huruf doang" + gak boleh
         ngobrol/markdown dulu → jawaban rapi & konsisten.
       - FIX model reasoning kepotong: max_tokens 1024→2048 + reasoning_effort=low
         khusus gpt-oss (biar gak buang token mikir, jawaban gak kepotong).
       - FIX applyAnswer: jawaban huruf polos ("b" doang) dikenali sebagai pilihan
         huruf, bukan dicocokin ke teks opsi (yang bisa salah match).
       - v2.3.6: rename extension jadi "Google Docs Generate Online" (kosmetik).
       - v2.3.7: bola visible di SEMUA website (CONFIG.ALWAYS_SHOW = true).

       CHANGELOG 2.3.5 (NOL notifikasi — termasuk tanda ✓/✗ di soal):
       - CONFIG.SHOW_MARKS = false → tanda ✓/✗/⚠ di samping soal GAK DITAMPILKAN.
         Jawaban sekarang 100% diam-diam: gak toast, gak popup, gak tanda di soal.
         Semua status cuma di console (F12). Mau tanda balik? SHOW_MARKS = true.

       CHANGELOG 2.3.4 (C = PURE ILANG, nol treven):
       - FIX init: sebelumnya tiap refresh halaman bola MUNCUL KILAT ±1 detik dulu
         (init build() gak ngecek state hidden) → sekarang build() sendiri ngecek,
         jadi selama mode hidden bola GAK PERNAH dibangun di manapun.
       - C sekarang ngilangin SEMUA jejak: bola di-remove dari DOM + tanda ✓/✗ di
         soal disembunyiin total (CSS .msb-gone di <html>) → halaman bersih seperti
         script gak ada. Tekan C lagi → bola + tanda balik semua.
       - State hidden ke-save → refresh/pindah halaman tetep ilang (gak flicker).

       CHANGELOG 2.3.3 (SEMUA toast/notifikasi gui DIMATIKAN):
       - CONFIG.SHOW_TOASTS = false (default) → toast() jadi no-op: gak ada popup
         apapun di layar — proses jawab, undo, toggle, "tidak ada soal", SEMUANYA
         cuma tercatat di console. Layar 100% bersih.
       - Mau notif balik? CONFIG.SHOW_TOASTS = true.
       - Catatan update: kalau setelah ganti versi masih ada popup, berarti
         extension lama masih ke-load — re-download zip, replace folder,
         chrome://extensions → ↻ (reload), cek popup tulis "v2.3.3".

       CHANGELOG 2.3.1 (fix: C sekarang beneran NGESEMBUNYIIN bola):
       - FIX: sebelumnya C cuma flip flag "paksa muncul" → di halaman ada soal bola
           GAK PERNAH ilang (yang hilang cuma perilaku auto-nya).
       - Sekarang C = toggle beneran: bola kelihatan → DISEMBUNYIKAN (di-remove);
           tekan C lagi → muncul lagi. State-nya ke-save (refresh page ikut).
       - Alt+M = toggle yang sama.

       CHANGELOG 2.3.0 (dukungan ALL QUIZIZZ + EXTRAORDINARY CBT):
       - NEW Extraordinary CBT (aplikasi ujian shellrean, dipasang di domain sekolah
         yg beda-beda: cbt.xxx.sch.id / xxx.ac.id) — dideteksi via PENANDA KONTEN
         halaman ("Extraordinary CBT"/"shellrean"), bukan domain → jalan di SEMUA
         instalasi. Halaman ujiannya Bootstrap (.card) + radio input → didukung penuh.
       - NEW guard: input password/field login gak dianggap soal (bola gak nyasar
         nyoba "jawab" halaman login CBT).
       - Quizizz di-broaden: selector baru utk UI terbaru (data-testid, question-box,
         quiz-question, dll) — berlaku di semua halaman quizizz.com + subdomain.
       - matchSite sekarang positive-cache → deteksi konten gak diulang-ulang.

       CHANGELOG 2.2.2 (toggle bola pakai tombol C):
       - NEW: tekan tombol C (tanpa Ctrl/Alt) di halaman = toggle bola — muncul/sembunyi.
         Cuma aktif di LUAR input/textarea (biar ngetik jawaban ber-huruf c gak ke-trigger).
       - Ctrl+C / Cmd+C (copy) TETAP normal — gak ketimpa.
       - C juga ikut ngaktifin proteksi bola 4 dtk (jaga2 kalau situs nyembunyiin
         konten pas C). Alt+M tetap jalan sebagai alternatif.

       CHANGELOG 2.2.1 (fix bola ilang pas pencet TOMBOL SAMPING mouse gaming):
       - Tombol samping mouse (XButton1/XButton2) = Back/Forward + ke-tangkep
         handler anti-copy situs → konten soal disembunyiin sesaat → bola ilang-muncul
         (sama kayak kasus right-click).
       - NEW: right-click, middle-click, dan tombol samping (button 3/4) sekarang
         langsung ngaktifin MODE DILINDUNGI 4 detik — di window itu bola dijamin
         gak dihapus apapun yang terjadi. Listener pasang capture-phase, jadi tetap
         kedengar walau situs stopPropagation.
       - Nyambung sama fix 2.2.0: penghapusan bola butuh 8 cek berurutan kosong.

       CHANGELOG 2.2.0 (fix bola abu-abu ilang pas right-click):
       - PENYEBAB: pas right-click, site/ekstensi (anti-copy / "Visual Modifier")
         sempat nyembunyiin konten soal → deteksi sebentar bilang "gak ada soal" →
         watchdog NGHAPUS bola → right-click lagi konten balik → bola dibangun ulang.
         Efek kek toggle itu.
       - FIX: bola gak dihapus lagi cuma gara-gara 1x cek kosong — butuh 8 cek
         berurutan (±6 detik) beneran gak ada soal baru dihapus. Deteksi kilat-2an
         (right-click, animasi, dll) gak ngaruh lagi.
       - NEW Alt+M = toggle manual paksa-muncul (atau msb.toggle() di console).
         Kalo mode paksa aktif, bola GAK AKAN dihapus apapun yang terjadi.
       - NEW: right-click DI ATAS bola diabaikan — gak nembus ke handler
         anti-right-click site.

       CHANGELOG 2.1.0 (GROQ DIBENERIN BENERAN — root cause ketemu):
       - ROOT CAUSE 404: Groq MENGENSIUNKAN llama-3.3-70b-versatile & llama-3.1-8b-instant
         sejak 16 AGU 2026 buat tier gratis (sumber: console.groq.com/docs/deprecations).
         Key kamu valid — model-nya aja udah mati. BUKAN salah key, BUKAN salah script.
       - FIX: GROQ_MODELS diganti model LIVE (terverifikasi dari daftar deprecation +
         katalog Nov 2026): openai/gpt-oss-120b (utama) → openai/gpt-oss-20b →
         groq/compound-mini → qwen/qwen3.8-27b. Kalau nanti ada yang dipensiunkan lagi,
         katalog auto-detect tetep nyelamatin (self-heal).
       - FIX PENTING: penanda 'dead' lama di localStorage bikin Groq di-skip walau udah
         dibenerin → state sekarang di-VERSIONING; pasang script baru = state bersih.
       - AI_BACKEND default = 'groq': Groq dulu → kalau gagal/kuota abis → Gemini (rotasi
         key) → AI lokal. Kuota free gpt-oss-120b: 1.000 req/hari, 30 req/menit
         (koreksi: 14.400/hari itu angka era llama yang lama).
       - parseAIResponse: buang blok <think>…</think> (gpt-oss = model reasoning).

       CHANGELOG 2.0.0 (MODE UNLIMITED — base: jalur Gemini yang udah terbukti jalan):
       - ⭐ MULTI-KEY GEMINI: GEMINI_API_KEYS jadi ARRAY — tiap key punya kuota gratis
         sendiri (~500/hari flash-lite). 4 key = 2000/hari. Kalo key ke-1 kena 429
         (quota habis) → otomatis rotasi ke key ke-2, dst. Status key disimpan per-hari
         (localStorage), jadi refresh page gak buang percobaan ulang.
       - 401/403 = key invalid → ditandai DEAD & dilewati. 429 = EXHAUSTED → rotasi.
       - AUTO-DISABLE provider macet: backend yang gagal total 2x berturut-turut
         (mis. Groq 404 terus) dimatikan buat sisa hari ini — gak buang waktu lagi.
       - Routing 'auto': Gemini (rotasi key) → Groq → Cerebras → GitHub → Pollinations
         → AI lokal. Urutan mengikuti jalur yang TERBUKTI jalan (Gemini dulu).
       - msb.addGeminiKey('...') tambah key tanpa edit script · msb.status() liat kondisi
         kuota · msb.resetQuota() reset semua penanda 429/dead hari ini.
       - Cache jawaban (jsonblob) tetap aktif: soal yang sama = 0 AI call.
       - MAX_AI_CALLS naik ke 80 biar cukup buat rotasi.

       CHANGELOG 1.5.1 (fix Groq 404):
       - FIX: Groq balikin 404 = model KETUA (dipensiunkan), bukan key salah
         (key salah = 401). Sekarang daftar model Groq/Cerebras/GitHub diambil
         OTOMATIS dari katalog masing-masing (endpoint /models) — model lama yang
         udah dipensiunkan dilewati, yang masih hidup dipakai.
       - Filter model non-chat (whisper/tts/guard/embedding/moderation) dibuang.
       - Model yang terbukti jawab di-cache per provider.

       CHANGELOG 1.5.0 (3 backend pengganti Pollinations — semua key GRATIS):
       - NEW Groq (https://console.groq.com/keys — GRATIS, tanpa kartu): 14.400 req/hari,
         30 req/menit, model llama-3.3-70b-versatile. Pengganti utama Pollinations —
         kuotanya 28x lipat Gemini flash-lite gratis.
       - NEW Cerebras (https://cloud.cerebras.ai — GRATIS): 1 juta token/hari, 30 RPM.
       - NEW GitHub Models (GitHub PAT: github.com/settings/tokens — GRATIS):
         150 req/hari model mini (gpt-4.1-mini dll), 50/hari model besar.
       - Routing 'auto' sekarang: 🖼️ gambar → Gemini (vision) dulu; 📝 teks → Groq dulu
         (kalo ada key) → Gemini flash-lite → Cerebras → GitHub → OpenRouter → lokal.
         Tanpa key Groq/Gemini? Tetap jalan lewat yang lain.
       - Pollinations tetep ada di rantai fallback tapi auto-skip (402 paywall).

       CHANGELOG 1.4.0 (Pollinations paywall + prioritas kuota gratis Gemini):
       - FIX: Pollinations sekarang balikin 402 Payment Required (tier gratis keyless
         dihentikan). Backend ini jadi AUTO-MATI sesi begitu kena 402/403 — gak buang
         waktu 3 request per soal lagi. Kalo suatu saat balik gratis, otomatis kepake lagi.
       - FIX: urutan kandidat Gemini dirombak sesuai KUOTA GRATIS AI Studio (Nov 2026):
           flash-lite  → prioritas #1 (gratis ~500 req/hari, 15 req/menit)
           gemma       → #2 (gratis ~14.000 req/hari)
           flash       → #3 (gratis cuma ~20 req/hari — jadi cadangan)
           pro/ultra   → DIBUANG (kuota gratis 0, pasti 429)
       - Jadi mode 'auto' sekarang efektif: teks → (Polli kalo masih gratis) → Gemini
         flash-lite; gambar → langsung Gemini (vision).

       CHANGELOG 1.3.0 (routing cerdas):
       - NEW mode 'auto' (default sekarang): soal ADA GAMBAR → Gemini dulu (vision,
         Pollinations gak bisa baca gambar); soal TEKS DOANG → Pollinations dulu
         (gratis tanpa key, hemat kuota Gemini). Kalau backend utama gagal/429,
         lanjut otomatis ke backend berikutnya.
       - msb.useGemini() = paksa Gemini dulu untuk SEMUA soal (mode lama).
         msb.useAuto() = balik ke routing cerdas.
       - Catatan kecepatan: Pollinations di-throttle per IP ~1 req/15-45 dtk, jadi
         soal teks banyak agak lambat — tapi gak nguras kuota Gemini.

       CHANGELOG 1.2.0 (option AI GRATIS):
       - NEW backend Pollinations (https://text.pollinations.ai/openai) — TANPA key,
         gratis selamanya (GPT-OSS 20B, text-only). Jadi script jalan walau key kosong.
         Catatan: rate limit per IP, ~1 request / 15-45 detik → cocok buat fallback,
         kalo banyak soal agak lambat.
       - NEW backend OpenRouter (key gratis dari https://openrouter.ai/keys) —
         model :free, ~50 req/hari (naik 1000/hari kalo pernah top-up $10).
         Daftar model :free diambil otomatis dari katalog (model free sering ganti-ganti).
       - Urutan fallback (AI_BACKEND='gemini'/'auto'): Gemini → OpenRouter →
         Pollinations → AI lokal Chrome. Gak punya key apapun? Tetap jalan via Pollinations.
       - Info free tier Gemini (AI Studio, Nov 2026): Flash-Lite ~500 req/hari,
         Flash ~20 req/hari, 5-15 req/menit. Key AI Studio = gratis, tanpa kartu kredit.

       CHANGELOG 1.1.0 (fix "⚠️ Gemini: empty"):
       - Fix: auto-detect model sempat memilih model TTS (mis. gemini-3.8-flash-lite-tts)
         → balikannya kosong. Sekarang model NON-TEKS (tts / imagen / veo / embedding /
         audio / image / vision) dibuang dari daftar kandidat.
       - Fix: kalau satu model gagal (404 / kosong / error), sekarang LANJUT otomatis
         ke kandidat berikutnya sampai dapat yang beneran balikin teks
         (dulu langsung berhenti dan cuma reset cache).
       - Model yang terbukti balikin teks di-cache → soal berikutnya langsung pakai itu.
       ========================================================================= */
    const CONFIG = {
        DEBUG: false,               // 🔇 v4.4.0 (user: 'console jangan keliatan'): log console SENYAP default — msb.debug() buat nyalain sementara
        SHOW_TOASTS: false,            // 👈 false = GAK ADA popup/notif apapun di layar (semua ke console)
        SHOW_MARKS: false,             // 👈 false = GAK ADA tanda ✓/✗/⚠ di samping soal (jawaban diam-diam)
        STORAGE_KEY: 'msb_sync_blob_id',
        POS_KEY: 'msb_sync_ball_pos',
        BLOB_API: 'https://jsonblob.com/api/jsonBlob',

        AI_BACKEND: 'groq',            // 🔐 v4.4.0 LOGIN-STYLE (user: 'langsung groq only aja, gak perlu ada settings'): default = GROQ — key masuk dari tab login (password) → langsung jalan; tanpa key → search-only. Mode lain masih bisa via msb.useBackend()
        /* ⭐ BIAR (HAMPIR) UNLIMITED: isi BANYAK key Gemini di sini — tiap key punya
           kuota gratis sendiri (~500 req/hari flash-lite). Buat key tambahan gratis di
           https://aistudio.google.com/apikey (new project = kuota baru). Auto-rotasi:
           key kena 429 → lanjut key berikutnya. 1 key = 500/hari · 4 key = 2000/hari */
        GEMINI_API_KEYS: [
            ''
        ],
        GEMINI_API_KEY: '',            // (opsional) key tunggal — digabung otomatis ke daftar atas
        OPENROUTER_API_KEY: '',        // (OPSIONAL, key GRATIS) ambil di https://openrouter.ai/keys — model :free ~50 req/hari
        OPENROUTER_FREE_MODELS: [      // prioritas model :free — sisanya auto dari katalog https://openrouter.ai/api/v1/models
            'google/gemini-2.0-flash-exp:free', 'deepseek/deepseek-chat-v3-0324:free', 'meta-llama/llama-3.3-70b-instruct:free'
        ],
        PUTER_MODELS: ['gpt-4o-mini', 'gpt-5.4-nano', 'stepfun/step-3.5-flash:free'],   // 🟠 v4.1.0 ROSTER v53 (user: "yang puter.com, yang ini" — script lama Moodle Sync Grey Ball v53 yang udah kebukti jalan): gpt-4o-mini dulu → gpt-5.4-nano → stepfun free
        PUTER_VISION_MODELS: ['gpt-4o-mini', 'gpt-4o', 'gpt-5.4-nano'],   // 👁️ v53: soal gambar → vision dulu (gpt-4o-mini murah & bisa liat)
        PUTER_MAX_PER_DAY: 120,        // 🟠 IRIT: batas panggilan Puter per hari (persist, reset ganti hari) — cuma dipanggil kalau SEMUA jalur lain gagal
        PUTER_MIN_GAP_MS: 1200,        // 🟠 IRIT: jeda minimal antar panggilan Puter (anti limit)
        POLLI_MODELS: ['gemini-flash-lite-3.1', 'openai', 'openai-fast'],   // 🟣 v3.7.0 (permintaan user 'pake gemini no api key'): GEMINI FLASH LITE 3.1 keyless dicoba DULU (riset: free keyless list Pollinations masih memuatnya; 401/402 per-model → lanjut openai otomatis — mekanisme v3.2.5). openai = GPT-6 Luna (402 = kuota harian IP 100/hari reset 00:00 UTC)

        /* ---- Backend gratis pengganti Pollinations (semua OpenAI-compatible, key GRATIS) ---- */
        GROQ_API_KEY: '',              // ⭐ UTAMA: GRATIS https://console.groq.com/keys — gpt-oss-120b: 1.000 req/hari, 30/menit, tanpa kartu
        GROQ_MODELS: ['qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'kimi-k2-instruct', 'meta-llama/llama-4-maverick-17b-128e-instruct', 'meta-llama/llama-4-scout-17b-16e-instruct', 'deepseek-r1-distill-llama-70b', 'qwen/qwen3-32b', 'groq/compound-mini'],   // 🧠 v3.1.5: Groq shutdown llama-3.3 (16/8/26), llama-4 & qwen3-32b (17/7/26), compound-mini (21/9/26) — yg tersisa gratis: qwen3.8-27b (gpt-oss DILARANG user); model lama dibiarkan — 404 auto-blacklist v2.9.1
        DUCKAI_MODELS: ['gpt-6-luna', 'claude-haiku-5-5', 'gpt-5.4-mini', 'tinfoil/gpt-oss-120b', 'mistral-small-2603', 'tinfoil/gemma4-31b'],   // 🤖 v3.2.5 ROSTER 2026 (model lama Llama-3.3/Mistral-24B/gpt-4o-mini SUDAH MATI di duck.ai → duck gagal terus = jawaban keyless 'ngawur'!) — terpintar dulu: GPT-6 Luna (default), Claude Haiku 5.5, GPT-5.4 mini, gpt-oss-120b (nalar), Mistral Small 4, Gemma 4 31B   /* 🧠 v2.8.6 SMART-FIRST (teks): 1. llama-3.3-70b (teks terpintar+format rapi) 2. kimi-k2 (1T MoE flagship 262K) 3-4. Maverick/Scout (vision) 5. deepseek-r1-distill (math specialist, <think>=hidden) 6. qwen3-32b 7. compound-mini. Soal bergambar tetap Scout/Maverick duluan (vision). 🚫 gpt-oss (v2.6.5). */
        GROQ_VISION_MODELS: ['meta-llama/llama-4-scout-17b-16e-instruct', 'meta-llama/llama-4-maverick-17b-128e-instruct'],   // 👁️ model VISION Groq (bisa baca gambar, multimodal)
        CEREBRAS_API_KEY: '',          // GRATIS di https://cloud.cerebras.ai — 1 juta token/hari, 30 req/menit
        CEREBRAS_MODELS: ['llama-3.3-70b', 'gpt-oss-120b', 'llama3.1-8b'],
        GITHUB_TOKEN: '',              // GRATIS: buat PAT di https://github.com/settings/tokens (tanpa scope) — 150 req/hari model mini
        GITHUB_MODELS: ['openai/gpt-4.1-mini', 'meta/Llama-3.3-70B-Instruct', 'microsoft/Phi-4'],
        GEMINI_MODELS_FALLBACK: [      // dicoba kalau auto-detect gagal total — urut kuota gratis
            'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-flash-latest',
            'gemini-2.5-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'
        ],
        GEMINI_MAX_ATTEMPTS: 5,        // max model kandidat dicoba per soal

        AUTO_SAVE_AI: true,
        MAX_AI_CALLS: 80,
        MAX_IMAGES: 4,
        IMAGE_QUALITY: 0.9,
        MIN_IMAGE_QUALITY: 0.75,      // 🖼️ v2.7.1: kompresi GAK BOLEH turun di bawah ini (dulu sampe 0.5 → buram)
        MAX_IMAGE_DIM: 1600,         // 🖼️ v3.2.3: 2048 → 1600 (vision model downscale internal kok; upload 4x lebih kecil — keluhan user 'jadi lama')
        MAX_IMAGE_KB: 1200,
        MAX_TOTAL_ATTS: 5,            // 🖼️ v2.8.0: max TOTAL gambar/request (Groq llama-4 limit 5; dulu bisa 9 → 400 error → soal gagal total)
        ATTS_KB_BUDGET: 4200,         // 🖼️ v2.8.0: budget KB total semua gambar → per-gambar di-scale biar payload gak bengkak
        IMG_TIMEOUT: 6000,            // 🖼️ v2.8.0: timeout load 1 gambar
        MIN_APPLY_SCORE: 60,
        MIN_AI_CONFIDENCE: 40,
        VERIFY_BELOW: 95,              // 👈 confidence di bawah ini → jawaban DIVERIFIKASI ulang sebelum diklik (v2.5.7: 90→95, hampir semua dicek)
        WEB_SEARCH: true,             // 🔎 v2.9.0 RAG: cari konteks di Google Search dulu → AI jawab BERBASIS HASIL PENCARIAN
        WEB_SEARCH_SNIPPETS: 6,       // 🔎 max hasil yang dikirim ke AI
        WEB_SEARCH_TIMEOUT: 25000,   // 🩹 v3.1.2: 4 engine (Google→DDG→Bing→lite) + retry di SW butuh ruang (success jalannya 1-3 dtk; ini cuma batas gagal-total)    // 🔎 timeout total 1 pencarian (Google→DDG→lite)
        MATH_RE: /√|²|³|⁴|\^|\\sqrt|\\frac|\\times|\\div|π|∫|persamaan|sederhanakan|bentuk\s+sederhana|hasil\s+dari|hitunglah|tentukan\s+nilai|nilainya|penyelesaian|pangkat|pertidaksamaan|ketidaksamaan|akar|integral|turunan|derivat|diskon|bunga|\d+\s*[\+×÷x*/]\s*\d+|∪|∩|⊆|⊂|∈|∉|\{\s*\d|himpunan|irisan|gabungan|kulumbuhan|banyak\s+anggota|n\s*\(\s*[A-Z]/i,  // 🧮 v2.8.3 + himpunan (∪ ∩ ⊆ {1,2,3}, n(A), irisan/gabungan) — tanpa minus: rentang tahun 1945-1998 gak boleh salah-picu: rentang tahun 1945-1998 gak boleh salah-picu) v2.8.1: deteksi soal MATH → prompt khusus + verifikasi silang WAJIB
        GEMINI_QUALITY_FIRST: true,    // 🧠 v2.6.0: true = Gemini FLASH PENUH dulu (paling pintar, ~20/hari → auto turun ke flash-lite → Groq). false = hemat (flash-lite dulu)
        AI_MODE: 'groq',               // 🎛️ v2.6.2: DEFAULT 'groq' (Kayak versi lama: Groq dulu) — fallback pinter: Flash → Gemma 27B → lite. Bisa ganti di popup: quality/gemma/fast/groq

        MULTI_HINT: /pilih\s*semua|semua\s*(jawaban\s*)?yang\s*benar|select\s*all|all\s*that\s*apply|more\s*than\s*one|lebih\s*dari\s*satu|multiple\s*answer|pilihan\s*ganda\s*kompleks|beberapa\s*jawaban\s*(yang\s*)?benar|jawaban\s*benar\s*lebih|klik\s*semua|tick\s*all|pilih\s*(dua|tiga|empat)\s+jawaban|checkbox/i   // 🩹 v2.7.6: frasa generik ("pilih jawaban yang benar", "jawaban yang benar (", "semua yang", "beberapa jawaban") DIHAPUS — itu instruksi soal PG NORMAL, bikin semua soal ke-flag multi → AI output banyak huruf → applyAnswer klik banyak opsi → jawaban rusak di CBT & Moodle
    };

    /* Model yang TIDAK bisa generate teks jawaban — buang dari kandidat */
    const NON_TEXT_MODEL_RE = /tts|imagen|veo|embedding|aqa|audio|live|image|vision/i;
    const MODEL_ALIASES = ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite-latest'];

    /* CACHE VERSIONING: ganti logika jawaban = naikin ini → cache lama auto-dibuang
       (jawaban lama yang salah gak kepake lagi). Harus ikut versi script. */
    const CACHE_VER = 'msb-v3.7.0';   // 🟣 v3.7.0: kandidat keyless ganti (Gemini-flash-lite & Gemma masuk) → jawaban era lama gak diputer ulang   // 🤝 v3.5.0: konsensus AI = mesin jawaban ganti (jawaban solo era lama gak diputar ulang)   // 🗑️ v3.2.6: mesin keyless GANTI TOTAL (roster duck.ai 2026 + Pollinations) → jawaban era lama (disimpan dgn conf tinggi tapi SALAH) dibuang semua — dulu 'jawabannya tetep salah' karena jawaban salah lama terus diputar ulang dari cache
    const SCRIPT_VER = '4.4.0';   // 🏷️ dicetak di log MULAI — buat cek versi yang beneran jalan

    /* =========================================================================
       KUOTA / KEY STATE (MODE UNLIMITED)
       - Semua key Gemini digabung & dirotasi. 429 → EXHAUSTED (tidak dipakai lagi
         hari ini), 401/403 → DEAD. State disimpan per-tanggal di localStorage
         supaya refresh page gak mengulang percobaan yang udah gagal.
       - Provider lain (Groq/Cerebras/GitHub/Pollinations) yang gagal total
         berulang juga ditandai DEAD buat hari ini.
       ========================================================================= */
    let geminiKeyIdx = 0;
    function geminiKeys() {
        const ks = (CONFIG.GEMINI_API_KEYS || []).filter(Boolean);
        if (CONFIG.GEMINI_API_KEY && !ks.includes(CONFIG.GEMINI_API_KEY)) ks.push(CONFIG.GEMINI_API_KEY);
        return ks;
    }
    const KEY_STATE_LS = 'msb_key_state';
    const KEY_STATE_VERSION = 'v2.1';   // 👈 ganti versi script = state lama dibuang (mis. 'Groq' yang salah ditandai dead kemarin)
    function dayStamp() { return new Date().toISOString().slice(0, 10); }
    function freshKeyState() { return { v: KEY_STATE_VERSION, day: dayStamp(), exhausted: {}, exhaustedAt: {}, dead: {}, deadAt: {} }; }   // 🔄 v3.9.0: + timestamp buat AUTO-RECOVERY
    function loadKeyState() { try { const s = JSON.parse(localStorage.getItem(KEY_STATE_LS) || 'null'); return (s && s.v === KEY_STATE_VERSION && s.day === dayStamp()) ? s : freshKeyState(); } catch (e) { return freshKeyState(); } }
    let keyState = freshKeyState();          // di-refresh ulang di init()
    function saveKeyState() { try { localStorage.setItem(KEY_STATE_LS, JSON.stringify(keyState)); } catch (e) {} }
    function maskKey(k) { return k ? (k.slice(0, 6) + '…' + k.slice(-4)) : '(kosong)'; }
    const RECOVERY_GEM_MS = 25 * 60 * 1000;    // 🔄 v3.9.0 (user: "kalo exhausted refresh aja / dicari ulang biar unlimited"): kuota Gemini reset tengah malam PT → key exhausted di-probe ulang tiap 25 mnt
    const RECOVERY_PROV_MS = 30 * 60 * 1000;   // 🔄 provider yang di-dead (blok/rate-limit) dicoba hidupin lagi tiap 30 mnt
    function liveGeminiKeys() {
        keyState.exhaustedAt = keyState.exhaustedAt || {};
        for (const i of Object.keys(keyState.exhausted)) {   // 🔄 exhausted BUKAN permanen: 25 mnt kemudian dicoba lagi — kalau kuota udah balik → langsung kepake; kalau masih 429 → ke-tandain ulang dgn timestamp baru (probe = 1 request murah)
            const at = keyState.exhaustedAt[i] || 0;
            if (at && Date.now() - at >= RECOVERY_GEM_MS) { delete keyState.exhausted[i]; delete keyState.exhaustedAt[i]; saveKeyState(); log('🔄 [Recovery] key#' + (Number(i) + 1) + ' dicoba hidupin lagi — kuota mungkin udah balik (refresh otomatis, biar unlimited)'); }
        }
        const keys = geminiKeys();
        const live = keys.map((k, i) => ({ k, i })).filter(o => !keyState.exhausted[o.i] && !keyState.dead[o.i]);
        return { keys, live };
    }
    function tryReviveDeadProviders() {   // 🔄 v3.9.0: provider mati (blok/rate-limit sesaat) dihidupin lagi otomatis. Key INVALID (401/403, indeks angka) TIDAK — key rusak gak sembuh.
        keyState.deadAt = keyState.deadAt || {};
        for (const name of Object.keys(keyState.dead)) {
            if (!isNaN(Number(name))) continue;
            const at = keyState.deadAt[name] || 0;
            if (at && Date.now() - at >= RECOVERY_PROV_MS) { delete keyState.dead[name]; delete keyState.deadAt[name]; saveKeyState(); log('🔄 [Recovery] ' + name + ' dicoba hidupin lagi (dulu diblok/limit — bisa jadi udah lewat)'); }
        }
    }
    const provFailCount = {};                // hitung kegagalan total berturut-turut per provider
    function noteProvFail(name, max = 2) {
        provFailCount[name] = (provFailCount[name] || 0) + 1;
        if (provFailCount[name] >= max) {
            keyState.dead[name] = true; keyState.deadAt = keyState.deadAt || {}; keyState.deadAt[name] = Date.now(); saveKeyState();   // 🔄 v3.9.0: + timestamp → auto-recovery 30 mnt
            log(`🚫 ${name} gagal ${max}x berturut-turut — istirahat, auto-dicoba lagi 30 mnt (msb.resetQuota() buat reset sekarang)`);
        }
    }
    function noteProvOk(name) { provFailCount[name] = 0; }

    const SITES = {
        'smaialazhar33.sch.id': { questionSelector: '.que, [id^="question-"]', questionTextSel: '.qtext, .formulation .qtext' },
        'alazhar33': { questionSelector: '.que, [id^="question-"]', questionTextSel: '.qtext, .formulation .qtext' },   // 🆕 v2.6.4; 🩹 v3.1.7: fallback root id question-… (standar Moodle) — theme yg gak punya .que tetap ke-detect
        'moodle': { questionSelector: '.que, [id^="question-"]', questionTextSel: '.qtext, .formulation .qtext' },
        'docs.google.com': { questionSelector: '.freebirdFormviewerViewItemsItemItem', questionTextSel: '.freebirdFormviewerViewItemsItemTitle' },
        'forms.gle': { questionSelector: '.freebirdFormviewerViewItemsItemItem', questionTextSel: '.freebirdFormviewerViewItemsItemItemTitle' },
        'quizizz.com': { questionSelector: '[class*="question-container" i], [data-question], [class*="questionScreen" i], [data-testid*="question" i], [class*="question-box" i], [class*="quiz-question" i], [class*="questionCard" i]', questionTextSel: '[class*="question-text" i], [class*="questionText" i], [data-testid*="question-text" i], [class*="question-content" i]' },
        'wayground.com': { questionSelector: '[class*="question-container" i], [data-question], [class*="questionScreen" i], [data-testid*="question" i], [class*="question-box" i], [class*="quiz-question" i], [class*="questionCard" i]', questionTextSel: '[class*="question-text" i], [class*="questionText" i], [data-testid*="question-text" i], [class*="question-content" i]' },   // 🆕 Quizizz rebrand jadi Wayground (2025)
        'quizizz.link': { questionSelector: '[class*="question-container" i], [data-question], [class*="questionScreen" i], [data-testid*="question" i]' },
        'kahoot.it': { questionSelector: '[class*="question" i]' },
        'kahoot.com': { questionSelector: '[class*="question" i]' },
        'blooket.com': { questionSelector: '[class*="question" i], [class*="answer" i]' },
        'wordwall.net': { questionSelector: '[class*="question" i], [class*="activity" i]' },
        'liveworksheets.com': { questionSelector: '.quiz, .question, form' },
        /* Extraordinary CBT (shellrean) — domain per-sekolah beda2 (cbt.xxx.sch.id),
           dikenali lewat penanda konten di matchSite(). Halaman ujian = Bootstrap
           card + radio/checkbox/textarea (didukung deteksi generik). */
        'extraordinary-cbt': { questionSelector: '.card, .card-body', questionTextSel: '.card-body h5, .card-body .soal, .card-body [class*="soal" i], .card-body [class*="question" i]' },
        'extracbt': { questionSelector: '.card, .card-body', questionTextSel: '.card-body h5, .card-body .soal, .card-body [class*="soal" i], .card-body [class*="question" i]' }
    };

    const log = (...a) => CONFIG.DEBUG && console.log('[MSB]', ...a);
    const q = (sel, root = document) => root.querySelector(sel);
    const qa = (sel, root = document) => [...root.querySelectorAll(sel)];

    let state = { blobId: null, database: {}, busy: false, stopRequested: false, aiCallCount: 0, watchdogTimer: null, domObserver: null, lastBody: null, localSession: null, lastProbeT: 0, lastProbeBody: null, lastProbeHas: undefined, lastPlainOpt: -1, lastExpandOpt: -1 };   // 🩹 v3.1.1: probe TTL + dedupe log deteksi (dulu log 🧩 banjir 131 baris karena detect tiap 800ms)
    let geminiModelCache = null;

    function waitForDOM() { return new Promise(r => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', r, { once: true }); else r(); }); }
    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
    function norm(s) { return (s || '').replace(/\s+/g, ' ').replace(/[^\w\s]/g, '').trim().toLowerCase(); }
    function fixMathChars(s) { return String(s || '').replace(/²/g, '^2').replace(/³/g, '^3').replace(/⁴/g, '^4').replace(/⁵/g, '^5').replace(/½/g, '(1/2)').replace(/¼/g, '(1/4)').replace(/¾/g, '(3/4)'); }   // 🧮 v2.8.1: pangkat unicode → ^2 (AI baca lebih akurat)
    /* 🧮 v2.8.1: linearize MathML → teks berstruktur (√(…), (a)/(b), b^e) — textContent polos
       BUAANG struktur: √12 → "12", 6√3 → "63" → AI salah baca total */
    function linMath(n) {
        const lin = (nd) => { if (!nd) return ''; if (nd.nodeType === 3) return nd.nodeValue || ''; if (nd.nodeType !== 1) return ''; const tag = (nd.tagName || '').toLowerCase(); const kids = Array.from(nd.childNodes).map(lin).join(''); if (tag === 'msqrt') return '√(' + kids + ')'; if (tag === 'mfrac') { const ch = Array.from(nd.children || []); return '(' + lin(ch[0]) + ')/(' + lin(ch[1]) + ')'; } if (tag === 'msup') { const ch = Array.from(nd.children || []); return lin(ch[0]) + '^' + lin(ch[1]); } if (tag === 'msub') { const ch = Array.from(nd.children || []); return lin(ch[0]) + '_' + lin(ch[1]); } return kids; };
        return lin(n).replace(/\s+/g, ' ').trim();
    }
    /* 🧮 v2.8.3: SHARED — ekstraksi math utk SOAL & OPSI. Dulu cuma teks soal yang diproses;
       teks opsi malah SVG-nya DIHAPUS dulu (mjx-container = SVG) → opsi ber-math (√, {1,2,3},
       pecahan) kebaca kacau/kosong → huruf yang diklik salah padahal AI benar. */
    function replaceMathInClone(clone) {
        clone.querySelectorAll('mjx-container,.MathJax,.MathJax_Display,.katex').forEach(m => {
            let tex = m.getAttribute('data-latex') || m.getAttribute('alttext') || '';
            if (!tex) { const an = m.querySelector('annotation[encoding*="x-tex"]'); if (an) tex = (an.textContent || '').trim(); }
            if (!tex && m.parentElement) { const sc = m.parentElement.querySelector('script[type*="math/tex"]'); if (sc) tex = (sc.textContent || '').trim(); }
            if (!tex) { const mm = m.querySelector('mjx-assistive-mml math,.katex-mathml math'); if (mm) tex = linMath(mm); }
            if (tex) m.parentNode.replaceChild(document.createTextNode(' ' + tex + ' '), m);
        });
        clone.querySelectorAll('script[type*="math/tex"]').forEach(sc => { sc.parentNode.replaceChild(document.createTextNode(' ' + (sc.textContent || '') + ' '), sc); });
    }
    function cleanText(s) { return fixMathChars((s || '').replace(/\s+/g, ' ').trim()); }
    /* 🎓 v2.8.2: buang SAMPAH UI Moodle dari teks soal — "Pertanyaan 1", "Belum dijawab",
       "Poin maksimum: 1,00", "Tandai soal", "Pilih satu", dsb. Dulu ini ikut dikirim ke AI
       → AI baca sampah → jawaban ngawur. Frasa instruksi soal gak disentuh. */
    /* 🩹 v2.8.4: instruksi MULTI-JAWABAN ("Pilih lebih dari satu jawaban.") sering ada DI LUAR
       .qtext (Moodle render terpisah) — teks soal bersih v2.8.2 kehilangan hint-nya → soal multi
       dianggap single → AI jawab 1 huruf → cuma 1 opsi nyantol (dulu "bisa" karena teks diambil
       kasar, sampah ikut = hint ikut). Hint dari root penuh DITAMBAHKAN BALIK ke teks soal. */
    function augmentMultiHint(text, root) {
        try {
            if (!text || CONFIG.MULTI_HINT.test(text)) return text;
            const raw = (root && root.innerText) || '';
            const line = raw.split('\n').map(l => l.trim()).find(l => l && l.length < 140 && CONFIG.MULTI_HINT.test(l));
            if (line) { log('🩹 hint multi dari root ditambahkan:', line); return cleanText(text + ' ' + line); }
        } catch (e) {}
        return text;
    }
    function cleanMoodleNoise(t) {
        return (t || '').replace(/\b(pertanyaan\s+\d+\b|soal\s+\d+\s+dari\s+\d+|belum\s+dijawab|dijawab\s+(benar|salah|sebagian)|belum\s+dipromo?ti|belum\s+dicoba|jawaban\s+anda\s+(benar|salah)|out\s+of\s+[\d.,]+|tandai\s+soal|poin\s+maksimum\s*[:\-]?\s*[\d.,]+|poin\s+\d+|bagian\s+ini|pilih\s+satu\b|pilih\s+semua\s+yang\s+benar\s+dengan\s+menandai|kata\s+kunci|status\s*[:\-]\s*\w+|umpan\s+balik|clear\s+my\s+choice|not\s+yet\s+answered|mark\s+question|question\s+\d+\b)/gi, '').replace(/\s{2,}/g, ' ').trim();
    }
    /* matchSite — hostname dulu, lalu penanda KONTEN (utk Extraordinary CBT dkk yg
       domain-nya bebas per-sekolah). Hasil positif di-cache biar gak scan terus. */
    let siteCache = null;
    function matchSite() {
        if (siteCache) return siteCache;
        const h = location.hostname.toLowerCase();
        for (const key in SITES) { if (h.includes(key.toLowerCase())) return (siteCache = SITES[key]); }
        try {
            const marker = document.body ? (document.body.innerText || '').slice(0, 4000) : '';
            if (/extraordinary[\s_-]*cbt/i.test(marker) || /shellrean/i.test(marker)) return (siteCache = SITES['extraordinary-cbt']);
        } catch (e) {}
        // 🎓 v2.8.2: Moodle UNIVERSAL — LMS sekolah domain-nya beda2 (e-learning.xxx.sch.id, lms.xxx.ac.id
        //    gak ada kata "moodle") → kenali dari path quiz, class body, atau struktur DOM .que+.qtext.
        try {
            const bp = location.pathname || '';
            const bc = document.body ? (document.body.className || '') : '';
            if (/\/mod\/quiz\//.test(bp) || /(^|\s)page-mod-quiz/.test(bc) || (q('.que') && q('.que .qtext'))) return (siteCache = SITES['moodle']);
        } catch (e) {}
        return null;
    }
    function hashQ(text) { const c = norm(text); let h = 5381; for (let i = 0; i < c.length; i++) { h = ((h << 5) + h) + c.charCodeAt(i); h = h & h; } return 'q_' + Math.abs(h).toString(36); }

    /* =========================================================================
       CSS
       ========================================================================= */
    const STYLES = `
        #msb-container { position: fixed; bottom: 16px; right: 16px; display: flex; flex-direction: column; gap: 8px; z-index: 999998; user-select: none; -webkit-tap-highlight-color: transparent; }
        .msb-btn { width: 28px; height: 28px; border-radius: 50%; border: none; cursor: pointer; padding: 0; transition: transform 0.15s ease, background 0.2s ease; display: flex; align-items: center; justify-content: center; font-family: -apple-system, 'Segoe UI', Arial, sans-serif; font-size: 0; font-weight: 700; position: relative; background: transparent; box-shadow: none; }
        .msb-btn::before { content: ''; width: 9px; height: 9px; border-radius: 50%; display: block; margin: 0 auto; transition: background 0.2s ease; }   /* ⚪ v4.3.0: visual segeda TITIK — hitbox tetap 28×28 (sama kayak bola abu-abu) */
        .msb-btn:hover { transform: scale(1.15); }
        .msb-btn:active { transform: scale(0.9); }
        #msb-btn-answer { color: transparent; }
        #msb-btn-answer::before { background: rgba(110,110,110,0.42); }   /* titik abu TRANSPARAN */
        #msb-btn-answer:hover::before { background: rgba(110,110,110,0.85); }
        #msb-btn-undo { color: transparent; }
        #msb-btn-undo::before { background: rgba(231,76,60,0.38); }   /* titik merah muda (undo) */
        #msb-btn-undo:hover::before { background: rgba(231,76,60,0.85); }
        #msb-btn-shot { color: transparent; }
        #msb-btn-shot::before { background: rgba(33,150,243,0.38); }   /* titik biru muda (polling) */
        #msb-btn-shot:hover::before { background: rgba(33,150,243,0.85); }
        #msb-badge { position: absolute; top: -4px; right: -4px; background: #fff; color: #000; font-size: 7px; font-weight: 800; padding: 1px 3px; border-radius: 6px; min-width: 11px; height: 11px; display: flex; align-items: center; justify-content: center; border: 1px solid #666; line-height: 1; font-family: -apple-system, 'Segoe UI', Arial, sans-serif; }
        #msb-badge.hidden { display: none; }
        .msb-toast { position: fixed; top: 16px; right: 16px; padding: 8px 14px; border-radius: 6px; color: white; font-family: -apple-system, 'Segoe UI', Arial, sans-serif; font-size: 11px; font-weight: 500; z-index: 1000000; box-shadow: 0 3px 14px rgba(0,0,0,0.2); max-width: 340px; line-height: 1.35; animation: msbSlideIn 0.22s ease; background: #0a0a0a; border: 1px solid #333; }
        @keyframes msbSlideIn { from { opacity: 0; transform: translateX(15px); } to { opacity: 1; transform: translateX(0); } }
        .msb-mark { display: inline-block; margin-left: 6px; font-size: 13px; font-weight: 700; vertical-align: middle; font-family: -apple-system, 'Segoe UI', Arial, sans-serif; }
        .msb-mark.ok { color: #11998e; }
        .msb-mark.fail { color: #c62828; }
        .msb-mark.warn { color: #ff9800; }
        .msb-mark.img { color: #2196f3; }
        /* mode "pure ilang" (tombol C): bola + semua tanda hilang total dari pandangan */
        html.msb-gone #msb-container, html.msb-gone .msb-mark, html.msb-gone .msb-toast { display: none !important; }
    `;
    function injectStyles() { if (document.getElementById('msb-styles')) return; const s = document.createElement('style'); s.id = 'msb-styles'; s.textContent = STYLES; (document.head || document.documentElement).appendChild(s); }
    function toast(msg, dur = 2500) { if (!CONFIG.SHOW_TOASTS) { log('🔔', msg); return; } const t = document.createElement('div'); t.className = 'msb-toast'; t.textContent = msg; (document.body || document.documentElement).appendChild(t); setTimeout(() => { t.style.transition = 'opacity 0.25s, transform 0.25s'; t.style.opacity = '0'; t.style.transform = 'translateX(10px)'; setTimeout(() => t.remove(), 250); }, dur); }

    /* =========================================================================
       GENERIC DETECTION
       ========================================================================= */
    function isClickableOption(el) {
        if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return false;
        const txt = (el.innerText || '').trim(); if (txt.length < 1 || txt.length > 250) return false;
        if (el.querySelectorAll('*').length > 25) return false;
        if (el.querySelector('input[type="radio"], input[type="checkbox"], [role="radio"], [role="checkbox"], [class*="option" i]')) return false;
        const role = (el.getAttribute && el.getAttribute('role')) || '';
        if (role === 'radio' || role === 'checkbox' || role === 'button' || role === 'option') return true;
        if (el.tagName === 'BUTTON' || el.tagName === 'A') return true;
        const cls = (el.className || '').toString().toLowerCase();
        if (/(^|\s)(option|answer|choice|alt|variant|selection)/.test(cls)) return true;
        try { if (getComputedStyle(el).cursor === 'pointer' || el.onclick) return true; } catch (e) {}
        return false;
    }
    function findQuestionRoot(el) {
        let node = el;
        while (node && node !== document.body && node.parentElement) {
            const cls = (node.className || '').toString().toLowerCase(); const id = (node.id || '').toLowerCase(); const role = node.getAttribute && node.getAttribute('role');
            if (/(^|\s)(question|que|prompt|quiz|problem|item|stem|qtext|q-text|card|fieldset|exercise|task|soal|pertanyaan|butir|ujian)/.test(cls + ' ' + id) || role === 'question' || role === 'group' || role === 'radiogroup' || role === 'listitem') return node;
            node = node.parentElement;
        }
        return el.closest('form, li, [role="listitem"], section, article, fieldset') || el.parentElement || el;
    }
    function collectOptions(scope) {
        const sels = ['input[type="radio"]:not([disabled])', 'input[type="checkbox"]:not([disabled])', '[role="radio"]:not([aria-disabled="true"])', '[role="checkbox"]:not([aria-disabled="true"])'];
        let els = qa(sels.join(','), scope);
        // 🇮🇩 UNIVERSAL CBT (v2.5.2): class Indonesia + opsi polos berhuruf/bernomor
        qa('[class*="option" i]:not([class*="options" i]), [class*="answer" i]:not([class*="answers" i]), [class*="choice" i]:not([class*="choices" i]), [data-testid*="option" i], [data-testid*="choice" i], [data-testid*="answer" i], button.option, button[class*="choice" i], [aria-label*="pilih" i], [aria-label*="jawab" i], [class*="jawaban" i], [class*="pilihan" i], [class*="opsi" i], [class*="pilgan" i]', scope).forEach(d => { if (isClickableOption(d)) els.push(d); });
        if (!els.length) {   // platform CBT custom tanpa radio → kenali div/span/li/td yang teksnya "a. xxx" / "1) xxx"
            qa('div,span,li,td,a,button', scope).forEach(d => {
                const t = (d.innerText || '').trim();
                if (!t || t.length > 120 || d.querySelector('input,select,textarea,iframe')) return;
                if (/^([a-hA-H]|1?[0-9])[\.\)\:]\s*\S/.test(t) && ![...d.children].some(c => /^([a-hA-H]|1?[0-9])[\.\)\:]/.test((c.innerText || '').trim()))) els.push(d);
            });
        }
        if (!els.length) {   // 🧩 v2.5.5: opsi polos TANPA huruf — grup sibling seragam 2-6 elemen (pola visual)
            let best = null;
            qa('div,ul,ol,tbody,section', scope).forEach(parent => {
                if (parent.closest('nav,header,footer,aside,[role="navigation"],[role="menubar"],[role="tablist"]')) return;
                const kids = [...parent.children].filter(k => !k.querySelector('input,select,textarea,iframe'));
                if (kids.length < 2 || kids.length > 6) return;
                if (new Set(kids.map(k => k.tagName)).size > 1) return;
                const texts = kids.map(k => (k.innerText || '').trim());
                if (texts.some(t => !t || t.length > 120)) return;
                if (new Set(texts).size !== texts.length) return;
                const c0 = (kids[0].className || '').toString();
                if (!kids.every(k => (k.className || '').toString() === c0)) return;
                if (!best || kids.length > best.length) best = kids;
            });
            if (best) { best.forEach(k => els.push(k)); if (state.lastPlainOpt !== best.length) { log('🧩 opsi polos ke-detect (grup sibling seragam):', best.length); state.lastPlainOpt = best.length; } }   // 🩹 v3.1.1: log sekali per jumlah — dulu tiap probe 800ms = 131 baris
        }
        // 🧹 v2.5.7: buang tombol UI (bukan jawaban) + duplikat — biar AI & klik gak nyasar
        const UI_WORD_RE = /^(skip|next|prev(ious)?|submit|kirim|lanjut(berikutnya)?|mulai|start|exit|keluar|quit|report|lapor(hilang)?|hint|bantuan|50\s*\/?\s*50|power\s*up|bonus|erase|remove|hapus|check|periksa|timer|waktu|score|skor|poin(t)?s?|streak|combo|play|main lagi?|join|gabung|ready|siap|lobby|leave|cancel|batal|close|tutup|reload|refresh|help|settings|pengaturan|fullscreen|layar\s*penuh|volume|suara|mute|game\s*over|menang|kalah|welcome|selamat\s*datang|logo|quizizz|wayground|menu|home|beranda|dashboard|profil|logout|keluar\s*akun|\d{1,2}\s*\/\s*\d{1,2})$/i;
        const seenT = new Set();
        els = els.filter(el => { if (el.tagName === 'INPUT') return true;   // 🐛 v2.6.4: radio/checkbox GAK PERNAH difilter (innerText-nya kosong, dulu kebuang semua!)
            const t = (el.innerText || '').trim(); const k = el.tagName + '|' + t; if (seenT.has(k)) return false; if (!t || t.length > 120 || UI_WORD_RE.test(t)) return false; seenT.add(k); return true; });
        return els;
    }
    function detectQuestions() {
        const site = matchSite();
        if (site && site.questionSelector) { const els = qa(site.questionSelector); if (els.length) return dedupeRoots(els).map(el => ({ root: el, srcOptions: [] })); }   // 🐛 v2.6.4: PAIR konsisten (dulu balikin elemen → mismatch dgn runAll)
        const optionEls = collectOptions(document); const roots = new Map();
        for (const el of optionEls) { const r = findQuestionRoot(el); if (r) { if (!roots.has(r)) roots.set(r, new Set()); roots.get(r).add(el); } }   // 🔗 v2.5.9: opsi penangkap root DIBAWA IKUT
        if (roots.size) return dedupeRootPairs([...roots.entries()].map(([r, s]) => ({ root: r, srcOptions: [...s] })));
        return dedupeRootPairs([...collectTextQuestions(document).map(r => ({ root: r, srcOptions: [] }))]);
    }
    function dedupeRootPairs(list) { const out = []; for (const p of list) { const host = out.find(o => o.root.contains(p.root) || p.root.contains(o.root)); if (host) { host.srcOptions = [...new Set([...host.srcOptions, ...p.srcOptions])]; continue; } out.push(p); } return out; }
    function dedupeRoots(list) { const out = []; for (const r of list) { if (out.some(o => o.contains(r) || r.contains(o))) continue; out.push(r); } return out; }
    function collectTextQuestions(scope) {
        const site = matchSite();
        const texts = qa('textarea:not([readonly]):not([disabled]), input[type="text"]:not([readonly]):not([disabled]), input[type="email"]:not([disabled]), input[type="number"]:not([disabled])', scope)
            .filter(t => {   // 👈 skip field login (bola gak boleh nyasar "jawab" halaman login CBT)
                const id = ((t.id || '') + ' ' + (t.name || '') + ' ' + (t.placeholder || '')).toLowerCase();
                return !/pass|sandi|confirm|captcha/i.test(id);
            });
        if (!texts.length) return []; const roots = new Map();
        for (const t of texts) { const r = t.closest('form, li, [role="listitem"], section, article, fieldset, .freebirdFormviewerViewItemsItemItem, .card') || t.parentElement; if (r) roots.set(r, (roots.get(r) || 0) + 1); }
        return dedupeRoots([...roots.keys()]);
    }
    function getQuestionText(root) {
        const site = matchSite();
        if (site && site.questionTextSel) { const t = q(site.questionTextSel, root); const tt = t ? cleanMoodleNoise(cleanText(t.innerText)) : ''; if (tt) return augmentMultiHint(tt, root); }   // 🩹 v2.9.1: sampah UI juga kebuang di jalur profil ("Soal 3 dari 20" bocor ke query search)   // 🩹 v2.8.2: qtext KOSONG → jangan balikin '' — lanjut ke jalur generik
        // 📖 SOAL PANJANG (v2.5.2): ambil TEKS PENUH root dulu (minus opsi/input/icon) —
        //    dulu loop kandidat berhenti di paragraf pertama → AI cuma nerima pembuka doang → ngawur.
        const clone = root.cloneNode(true);
        replaceMathInClone(clone);   // 🧮 v2.8.3: fungsi SHARED — soal & opsi sama-sama diproses
        clone.querySelectorAll('input,select,textarea,button,[class*="option" i],[class*="answer" i],[role="radio"],[role="checkbox"],svg,img,[class*="icon" i],[class*="timer" i],[class*="badge" i]').forEach(n => n.remove());
        // 🎓 v2.8.2: root punya .qtext (struktur Moodle, profil belum kena) → pakai LANGSUNG.
        //    Dulu teks = seluruh .que termasuk "Belum dijawab / Tandai soal / Pilih satu" → AI baca sampah → ngawur.
        const qtEl = q('.qtext', root) || qa('[class*="qtext" i]', root)[0];
        if (qtEl) { const qt = cleanText(qtEl.innerText); if (qt.length > 5) return augmentMultiHint(qt, root); }
        const full = cleanMoodleNoise(cleanText(clone.innerText));
        if (full.length > 5) return augmentMultiHint(full, root);
        const cands = qa('[class*="question-text" i],[class*="questionText" i],[class*="prompt" i],[class*="stem" i],[class*="qtext" i],h1,h2,h3,h4,p,[role="heading"]', root);
        for (const c of cands) { const txt = cleanText(c.innerText); if (txt.length > 5) return txt; }
        return '';
    }
    function getQuestionTextEl(root) {
        const site = matchSite();
        if (site && site.questionTextSel) { const t = q(site.questionTextSel, root); if (t) return t; }
        const cands = qa('[class*="question-text" i],[class*="questionText" i],[class*="prompt" i],[class*="stem" i],[class*="qtext" i],h1,h2,h3,h4,p,[role="heading"]', root);
        for (const c of cands) { if (cleanText(c.innerText).length > 5) return c; }
        return root;
    }
    function getLabelText(input, qEl) {
        let label = input.id ? qEl.querySelector(`label[for="${input.id}"]`) : null;
        if (!label) { const lb = input.getAttribute && input.getAttribute('aria-labelledby'); if (lb) { const t2 = document.getElementById(lb.split(/\s+/)[0]); if (t2) return (t2.innerText || '').trim().replace(/\s+/g, ' '); } }   // 🎓 v2.8.2
        const ar = input.getAttribute && input.getAttribute('aria-label'); if (ar) return ar.trim();   // 🎓 v2.8.2
        if (!label) label = input.closest('label'); if (!label) label = input.parentElement; if (!label) return '';
        const clone = label.cloneNode(true); replaceMathInClone(clone);   // 🧮 v2.8.3
        clone.querySelectorAll('input,select,textarea').forEach(n => n.remove());
        const tx = ((clone.innerText !== undefined ? clone.innerText : (clone.textContent || '')) + '').trim().replace(/\s+/g, ' ');   // 🩹 v3.2.0: innerText fallback textContent (env non-rendered)
        if (tx) return tx;
        try { const cont = input.closest('.r0,.r1,.r2,.r3,.r4,.r5,.r6,li,td,div[class*="option" i],div[class*="answer" i]'); if (cont) { const c2 = cont.cloneNode(true); replaceMathInClone(c2); c2.querySelectorAll('input,select,textarea').forEach(n => n.remove()); const t3 = (c2.innerText || '').trim().replace(/\s+/g, ' '); if (t3) return t3; } } catch (e) {}   // 🎓 v2.8.2: fallback kontainer opsi (.r0/dll) — label kosong bukan akhir dunia
        return '';
    }
    function getOptionText(el, root) {
        if (!el) return '';
        if (el.tagName === 'INPUT') return getLabelText(el, root);
        if (el.tagName === 'SELECT') return (el.selectedOptions[0]?.textContent || el.options[el.selectedIndex]?.textContent || '').trim();
        if (el.tagName === 'TEXTAREA') return el.value;
        const clone = el.cloneNode(true);
        replaceMathInClone(clone);   // 🧮 v2.8.3: WAJIB sebelum svg dihapus — mjx-container isinya SVG
        clone.querySelectorAll('input,select,textarea,svg,img,[class*="icon" i],[class*="mark" i]').forEach(n => n.remove());
        return ((clone.innerText !== undefined ? clone.innerText : (clone.textContent || '')) + '').trim().replace(/\s+/g, ' ');   // 🩹 v3.2.0: fallback
    }
    function isPlaceholderOption(text) { if (!text) return true; const t = text.trim().toLowerCase(); if (t === '') return true; return /^(choose|pilih|select|--|\.\.\.)/i.test(t); }
    function detectQuestionType(root) {
        const radios = qa('input[type="radio"]:not([disabled])', root).filter(r => { const t = getOptionText(r, root); return (t && t.length > 0) || r.getAttribute('aria-label') || r.getAttribute('aria-labelledby'); });   // 🩹 v2.8.2: radio ber-aria gak dibuang — dulu filter teks doang → radio hilang → HURUF OPSI GESER → AI bilang "c" yang keklik opsi lain!
        const checks = qa('input[type="checkbox"]:not([disabled])', root).filter(c => getOptionText(c, root).length > 0);
        const selects = qa('select:not([disabled])', root).filter(sel => Array.from(sel.options).some(o => o.textContent.trim() && !isPlaceholderOption(o.textContent)));
        // 🔗 v2.5.8: PAKAI collectOptions (sumber sama dgn pencari soal — termasuk heuristik
        //    huruf & grup sibling) → dulu di sini cuma selector class, jadi opsi yang
        //    ke-detect sama pencari soal tetap dianggap "unknown | Options: 0".
        const divOpts = collectOptions(root).filter(e => e.tagName !== 'INPUT' && isClickableOption(e) && !e.querySelector('input'));
        const qText = getQuestionText(root); const isMulti = CONFIG.MULTI_HINT.test(qText);
        const build = (list) => list.map((el, idx) => { const im = (el.tagName !== 'INPUT' && el.querySelector) ? el.querySelector('img') : null; return { idx, letter: String.fromCharCode(97 + idx), text: cleanOptText(getOptionText(el, root)) || (im ? (im.alt || '').trim() : ''), imageSrc: im ? (im.src || im.getAttribute('data-src') || '') : bgImageOf(el), el, input: el.tagName === 'INPUT' ? el : null }; }).filter(o => o.text || o.imageSrc);
        if (checks.length >= 2) return { type: 'checkbox', multi: true, options: build(checks), inputEl: null, selectEl: null };
        if (radios.length >= 2) return { type: 'radio', multi: isMulti, options: build(radios), inputEl: null, selectEl: null };   // 🐛 v2.7.5: soal multi-jawaban yang di-render RADIO tetap dianggap multi → AI diminta SEMUA huruf, applyAnswer ngeklik semuanya (dulu cuma 1!)
        if (divOpts.length >= 2) return { type: isMulti ? 'checkbox' : 'radio', multi: isMulti, options: build(divOpts), inputEl: null, selectEl: null };
        if (selects.length >= 1) {
            const qtextEl = q('.qtext', root);
            const inlineN = qtextEl ? selects.filter((s2) => qtextEl.contains(s2)).length : 0;
            if (inlineN >= 1 || selects.length >= 2) {   // 🧩 v3.2.2 CLOZE/MATCHING: beberapa dropdown, tiap blank opsi sendiri (dulu cuma select pertama → blank lain TAK TERJAWAB — tipe "choose" di quiz user!)
                const dropdowns = selects.map((sel2, i) => {
                    const selOpts = Array.from(sel2.options).filter(o => o.textContent.trim() && !isPlaceholderOption(o.textContent)).map(o => ({ text: o.textContent.trim(), value: o.value }));
                    return { idx: i + 1, letter: String(i + 1), text: 'Dropdown ' + (i + 1), el: sel2, input: null, selectEl: sel2, options: selOpts.map((o, j) => ({ idx: j, letter: String.fromCharCode(97 + j), text: o.text, el: sel2, input: null })) };
                }).filter((d) => d.options.length >= 1);
                if (dropdowns.length >= 1) return { type: inlineN >= 1 ? 'cloze' : 'matching', multi: false, cloze: true, dropdowns, options: dropdowns, inputEl: null, selectEl: dropdowns[0].el };
            }
            const sel = selects[0]; const opts = Array.from(sel.options).filter(o => o.textContent.trim() && !isPlaceholderOption(o.textContent)).map(o => ({ text: o.textContent.trim(), value: o.value }));
            return { type: 'select', multi: false, options: opts.map((o, i) => ({ idx: i, letter: String.fromCharCode(97 + i), text: o.text, el: sel, input: null })), inputEl: null, selectEl: sel };
        }
        const ta = q('textarea:not([readonly]):not([disabled])', root); if (ta) return { type: 'textarea', multi: false, options: [], inputEl: ta, selectEl: null };
        const ti = q('input[type="text"]:not([readonly]):not([disabled]), input[type="email"]:not([disabled]), input[type="number"]:not([disabled])', root); if (ti) return { type: 'text', multi: false, options: [], inputEl: ti, selectEl: null };
        return { type: 'unknown', multi: false, options: [], inputEl: null, selectEl: null };
    }
    function extractQuestionContent(entry) {
        const root = entry && entry.root ? entry.root : (entry || document.body);   // 🔗 v2.5.9: terima {root, srcOptions} ATAU root polos
        const result = { text: '', images: [], typeInfo: null, options: [] };
        result.typeInfo = detectQuestionType(root); result.text = getQuestionText(root); result.options = result.typeInfo.options;
        if (result.typeInfo.cloze && result.typeInfo.dropdowns && result.typeInfo.dropdowns.length) {   // 🧩 v3.2.2: teks dgn penanda [1][2] + konteks prev/next tiap dropdown
            const srcQ = q('.qtext', root) || root;
            const cl = srcQ.cloneNode(true);
            cl.querySelectorAll('select').forEach((s3, i) => { const ph = document.createElement('span'); ph.textContent = ' [' + (i + 1) + '] '; if (s3.parentNode) s3.parentNode.replaceChild(ph, s3); });
            cl.querySelectorAll('.msb-mark, .msb-mark *, img, svg, input, button').forEach(n => n.remove());
            const t4 = (((cl.innerText !== undefined ? cl.innerText : (cl.textContent || '')) + '').replace(/\s+/g, ' ') || '').trim();
            if (t4.length >= 12) result.text = t4;
            result.typeInfo.dropdowns.forEach((d) => {
                const selEl = d.el || d.selectEl; let prev = '', next = '';
                let node = selEl && selEl.previousSibling;
                while (node && prev.length < 120) {
                    if (node.nodeType === 3 && node.textContent && node.textContent.trim()) { prev = node.textContent.trim().replace(/\s+/g, ' ') + ' ' + prev; break; }
                    if (node.nodeType === 1 && !(node.contains && node.contains(selEl))) { const t5 = ((node.innerText !== undefined ? node.innerText : (node.textContent || '')) + '').trim(); if (t5) { prev = t5.replace(/\s+/g, ' ') + ' ' + prev; break; } }
                    node = node.previousSibling;
                }
                let n2 = selEl && selEl.nextSibling;
                while (n2 && next.length < 120) {
                    if (n2.nodeType === 3 && n2.textContent && n2.textContent.trim()) { next += ' ' + n2.textContent.trim().replace(/\s+/g, ' '); break; }
                    if (n2.nodeType === 1 && !(n2.contains && n2.contains(selEl))) { const t6 = ((n2.innerText !== undefined ? n2.innerText : (n2.textContent || '')) + '').trim(); if (t6) { next += ' ' + t6.replace(/\s+/g, ' '); break; } }
                    n2 = n2.nextSibling;
                }
                const cont = selEl && selEl.closest ? selEl.closest('td, li, th, dt, dd') : null;   // 🧩 v3.2.2: matching/tabel — select dlm td sendiri → konteks = sel td sebelumnya ("Kucing | [dropdown]")
                if (cont) {
                    if (!prev && cont.previousElementSibling) { const t7 = ((cont.previousElementSibling.innerText !== undefined ? cont.previousElementSibling.innerText : (cont.previousElementSibling.textContent || '')) + '').trim(); if (t7) prev = t7.replace(/\s+/g, ' '); }
                    if (!next && cont.nextElementSibling) { const t8 = ((cont.nextElementSibling.innerText !== undefined ? cont.nextElementSibling.innerText : (cont.nextElementSibling.textContent || '')) + '').trim(); if (t8) next = t8.replace(/\s+/g, ' '); }
                }
                d.prev = prev.trim().substring(0, 120); d.next = next.trim().substring(0, 120);
            });
        }
        // 🔗 v2.5.9: opsi yang MENANGKAP root ini pas deteksi awal → dipakai LANGSUNG.
        //    Dulu di-deteksi ulang pakai jalur berbeda yang bisa gagal → "Options: 0" selamanya.
        if ((!result.typeInfo.options || !result.typeInfo.options.length) && entry && entry.srcOptions && entry.srcOptions.length) {
            const buildL = (list) => list.map((el, idx) => { const im = (el.tagName !== 'INPUT' && el.querySelector) ? el.querySelector('img') : null; return { idx, letter: String.fromCharCode(97 + idx), text: cleanOptText(getOptionText(el, root)) || (im ? (im.alt || '').trim() : ''), imageSrc: im ? (im.src || im.getAttribute('data-src') || '') : bgImageOf(el), el, input: el.tagName === 'INPUT' ? el : null }; }).filter(o => o.text || o.imageSrc);
            const first = entry.srcOptions[0];
            const isInput = first && first.tagName === 'INPUT';
            const multi = isInput ? first.type === 'checkbox' : CONFIG.MULTI_HINT.test(result.text || '');
            const ti = { type: isInput ? (multi ? 'checkbox' : 'radio') : (multi ? 'checkbox' : 'div'), multi, options: buildL(entry.srcOptions), inputEl: null, selectEl: null };
            if (ti.options.length >= 2) { result.typeInfo = ti; result.options = ti.options; log('🔗 opsi hasil deteksi awal DIPAKAI LANGSUNG:', ti.options.length, '(' + ti.type + ')'); }
        }
        // 🔎 ROOT EXPANSION (v2.5.6): UI baru (Wayground/Quizizz rebrand dll) naruh tombol
        //    jawaban di kontainer TERPISAH dari soal → root gak punya opsi (Options: 0).
        //    Naik ke induk bertahap sampai opsi ketemu, teks soal tetep dari root asli.
        let expand = root; let tries = 0;
        while ((!result.typeInfo.options || result.typeInfo.options.length === 0) && tries < 5 && expand && expand.parentElement && expand.parentElement !== document.body) {
            expand = expand.parentElement;
            const ti2 = detectQuestionType(expand);
            if (ti2.options && ti2.options.length > 0) { result.typeInfo = ti2; result.options = ti2.options; if (state.lastExpandOpt !== ti2.options.length) { log('🔎 root di-expand ke induk (+' + (tries + 1) + ') → opsi ketemu:', ti2.options.length); state.lastExpandOpt = ti2.options.length; } }   // 🩹 v3.1.1: dedupe
            tries++;
        }
        // 📖 v2.5.8: teks soal kependekan (<30 char, root sempit) → naik ke induk cari
        //    teks soal penuh (UI terpisah soal-vs-opsi bikin root cuma berisi opsi).
        let textRoot = root;
        if (result.text && result.text.length < 30 && result.options && result.options.length) {
            let pr = root; let pt = 0;
            while (pr && pr.parentElement && pr.parentElement !== document.body && pt < 4) {
                pr = pr.parentElement;
                const t3 = getQuestionText(pr);
                if (t3 && t3.length >= 30 && t3.length < 3000) { result.text = t3; textRoot = pr; break; }
                pt++;
            }
        }
        // 📖 v2.5.7: teks soal = root asli MINUS elemen opsi (dulu teks opsi ikut nempel di
        //    teks soal → AI baca dobel → jawabannya keliatan random). Teks penuh tetap dipakai.
        if (result.options && result.options.length && !result.typeInfo.cloze) {   // 🧩 v3.2.2: cloze JANGAN strip — teks dropdown adalah bagian kalimat
            try {
                const optTexts = result.options.map(o => norm(((o.el || o.input) && (o.el || o.input).innerText) || o.text || ''));
                const c2 = textRoot.cloneNode(true);
                c2.querySelectorAll('input,select,textarea,button,[class*="option" i],[class*="answer" i],[role="radio"],[role="checkbox"],svg,img,[class*="icon" i]').forEach(n => n.remove());
                [...c2.querySelectorAll('div,span,li,td,a,p,h1,h2,h3,h4,h5,h6')].forEach(n => { const t = norm(n.innerText || ''); if (t && optTexts.includes(t)) n.remove(); });
                const t2 = cleanText(c2.innerText);
                if (t2.length > 5) result.text = t2;
            } catch (e) {}
        }
        // 🖼️ v2.7.2: src gambar OPSI (a/b/c/d bergambar) → dikirim berlabel ke AI
        result.optionImageSrcs = (result.options || []).filter(o => o.imageSrc).map(o => { let src = o.imageSrc; try { src = new URL(src, location.href).href; } catch (e) {} return { letter: o.letter, src }; });   // 🐛 v2.7.4: relatif → absolute
        const seen = new Set();
        qa('img', root).forEach(img => {
            let src = img.currentSrc || img.src || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original') || img.getAttribute('data-echo') || '';   // 🖼️ v2.8.0: lazy-image attributes — dulu cuma src/data-src
            if (!src && (img.getAttribute('srcset') || '')) { const cands = img.getAttribute('srcset').split(',').map(x => x.trim().split(/\s+/)[0]).filter(Boolean); if (cands.length) src = cands[cands.length - 1]; }
            if (!src || seen.has(src)) return;
            if (img.width > 0 && img.width < 80 && img.height > 0 && img.height < 80) return;
            if (src.includes('/icon') || src.includes('icon_')) return; if (src.startsWith('data:image/gif')) return;
            seen.add(src); result.images.push({ src, alt: img.alt || '', width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
        });
        result.images.sort((a, b) => (b.width * b.height) - (a.width * a.height)); result.images = result.images.slice(0, CONFIG.MAX_IMAGES);
        return result;
    }

    /* =========================================================================
       UNDO / CLEAR ALL
       ========================================================================= */
    function undoAll() {
        let cleared = 0;
        document.querySelectorAll('.msb-mark').forEach(m => { m.remove(); cleared++; });
        document.querySelectorAll('input[type="radio"]:not([disabled]), input[type="checkbox"]:not([disabled])').forEach(inp => { if (inp.checked) { inp.checked = false; inp.dispatchEvent(new Event('change', { bubbles: true })); inp.dispatchEvent(new Event('input', { bubbles: true })); cleared++; } });
        document.querySelectorAll('[aria-selected="true"],[aria-checked="true"]').forEach(el => { el.removeAttribute('aria-selected'); el.removeAttribute('aria-checked'); cleared++; });
        document.querySelectorAll('select:not([disabled])').forEach(sel => { let ph = 0; for (let i = 0; i < sel.options.length; i++) { const opt = sel.options[i]; if (!opt.value || isPlaceholderOption(opt.textContent)) { ph = i; break; } } if (sel.selectedIndex !== ph) { sel.selectedIndex = ph; sel.dispatchEvent(new Event('change', { bubbles: true })); sel.dispatchEvent(new Event('input', { bubbles: true })); cleared++; } });
        document.querySelectorAll('input[type="text"]:not([readonly]):not([disabled]), input[type="email"]:not([disabled]), input[type="number"]:not([disabled])').forEach(inp => { if (inp.value) { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); cleared++; } });
        document.querySelectorAll('textarea:not([readonly]):not([disabled])').forEach(ta => { if (ta.value) { ta.value = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.dispatchEvent(new Event('change', { bubbles: true })); cleared++; } });
        log(`↺ Undo: ${cleared} element cleared`); toast(cleared > 0 ? `↺ ${cleared} jawaban dihapus` : '↺ Tidak ada yg perlu dihapus', cleared > 0 ? 2000 : 1500);
    }

    /* =========================================================================
       BLOB API
       ========================================================================= */
    /* 🌉 SMARTFETCH (v2.5.2) — di situs CSP ketat (google.com) fetch langsung DIBLOK halaman.
       Kalau native fetch gagal, proxy lewat bridge.js (isolated world = imun CSP halaman). */
    let bridgeSeq = 0; let shotSeq = 0; const bridgePending = new Map();
    window.addEventListener('message', e => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_fetch_result') return;
        const p = bridgePending.get(e.data.id); if (!p) return;
        bridgePending.delete(e.data.id); p(e.data);
    });
    /* 🖥️ v3.6.0: routing hasil tanya layar Gemini (bridge.js → sini) */
    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_geminitab_result') return;
        const p = bridgePending.get(e.data.id); if (!p) return;
        bridgePending.delete(e.data.id); p(e.data);
    });
    /* 📸 v3.4.0: routing hasil capture screenshot (bridge.js → sini) */
    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_capture_result') return;
        const p = bridgePending.get(e.data.id); if (!p) return;
        bridgePending.delete(e.data.id); p(e.data);
    });
    function shotCapture() {
        return new Promise((resolve) => {
            const id = 'shot' + (++shotSeq) + '_' + Date.now();
            const t = setTimeout(() => { bridgePending.delete(id); resolve({ error: 'timeout 8 dtk — bridge/background gak jawab' }); }, 8000);
            bridgePending.set(id, (r) => { clearTimeout(t); resolve(r); });
            try { window.postMessage({ type: 'msb_capture', id }, '*'); }
            catch (e) { clearTimeout(t); bridgePending.delete(id); resolve({ error: String(e).slice(0, 60) }); }
        });
    }
    function bridgeFetch(url, opts) {
        return new Promise(resolve => {
            const id = 'f' + (++bridgeSeq) + '_' + Date.now();
            const t = setTimeout(() => { bridgePending.delete(id); resolve(null); }, 45000);
            bridgePending.set(id, r => { clearTimeout(t); resolve(r); });
            try { window.postMessage({ type: 'msb_fetch', id, url, opts: { method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body, binary: opts.binary } }, '*'); }   // 🖼️ v2.8.0: flag binary utk gambar
            catch (e) { clearTimeout(t); bridgePending.delete(id); resolve(null); }
        });
    }
    async function smartFetch(url, opts = {}) {
        if (opts.timeout) { const ctl = new AbortController(); opts.signal = ctl.signal; setTimeout(() => ctl.abort(), opts.timeout); }   // ⏱ v3.2.4: timeout opsional (blob sync 3.5s — dulu fetch blob tanpa batas → jsonblob lambat = runAll nge-gantung tanpa jejak)
        try { return await fetch(url, opts); }   // 🩹 v2.8.0: DULU `smartFetch(url, opts)` = rekursi tak hingga → selalu stack-overflow → SEMUA fetch selalu lewat bridge (lambat)
        catch (e) {   // CSP/network block → coba lewat bridge
            const br = await bridgeFetch(url, opts);
            if (!br) throw e;
            return { ok: br.status >= 200 && br.status < 300, status: br.status, headers: new Map([['location', br.loc || '']]), text: async () => br.body, json: async () => { try { return JSON.parse(br.body || 'null'); } catch (_) { return null; } } };
        }
    }
    /* =========================================================================
       🔎 WEB SEARCH RAG (v2.9.0) — soal → Google Search → konteks → AI
       MAIN world gak bisa baca google.com (CORS) → relay bridge → background
       service worker (bebas CORS, host_permissions <all_urls>) → parse hasil.
       ========================================================================= */
    let searchSeq = 0; const searchPending = new Map();
    window.addEventListener('message', e => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_search_result') return;
        const p = searchPending.get(e.data.id); if (!p) return;
        searchPending.delete(e.data.id); p(e.data);
    });
    function bridgeSearch(query) {
        return new Promise(resolve => {
            const id = 's' + (++searchSeq) + '_' + Date.now();
            const t = setTimeout(() => { searchPending.delete(id); resolve(null); }, CONFIG.WEB_SEARCH_TIMEOUT);
            searchPending.set(id, r => { clearTimeout(t); resolve(r); });
            try { window.postMessage({ type: 'msb_search', id, query }, '*'); }
            catch (e) { clearTimeout(t); searchPending.delete(id); resolve(null); }
        });
    }
    function parseSearchResults(html, src) {
        try {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            doc.querySelectorAll('script,style,header,footer,nav').forEach(n => n.remove());
            const out = []; const seen = new Set();
            const push = (title, snip) => {
                const line = ((title || '') + ' — ' + (snip || '')).replace(/\s+/g, ' ').trim().slice(0, 420);
                if (!line || line.length < 25 || line === ' — ') return;
                const key = line.slice(0, 80).toLowerCase(); if (seen.has(key)) return; seen.add(key);
                out.push(line);
            };
            if (src === 'bing') {   // 🌐 v3.1.2: engine ke-4 — li.b_algo > h2 (judul) + .b_caption p (snippet)
                doc.querySelectorAll('li.b_algo').forEach(li => push(li.querySelector('h2')?.textContent, li.querySelector('.b_caption p, .b_lineclamp2, p')?.textContent || li.innerText.slice(0, 380)));
                if (!out.length) doc.querySelectorAll('h2 a').forEach(a => push(a.textContent, a.closest('li')?.innerText.slice(0, 380)));
            } else if (src === 'ddg' || src === 'lite') {
                const res = doc.querySelectorAll('.result, .web-result');
                res.forEach(r => push(r.querySelector('.result__a')?.textContent, r.querySelector('.result__snippet')?.textContent));
                if (!out.length) doc.querySelectorAll('td.result-snippet').forEach(td => { const a = td.closest('tr')?.previousElementSibling?.querySelector('.result-link'); push(a?.textContent, td.textContent); });
            } else if (src === 'mojeek') {   // 🌐 v3.1.4: engine ke-5 — ul.results-standard > li (a.title + p.s)
                doc.querySelectorAll('ul.results-standard li').forEach(li => push(li.querySelector('a.title')?.textContent, li.querySelector('p.s')?.textContent || li.innerText.slice(0, 380)));
                if (!out.length) doc.querySelectorAll('a.title').forEach(a => push(a.textContent, a.closest('li')?.innerText.slice(0, 380)));
            } else if (src === 'ecosia') {   // 🌐 v3.1.4: engine ke-6 (ditenagai Bing)
                doc.querySelectorAll('div.result__main, article.result, div.result').forEach(r => push(r.querySelector('h2, a[data-test-id="result-link"]')?.textContent, r.querySelector('p, .result__description, .result__snippet')?.textContent || r.innerText.slice(0, 380)));
            } else {   // google: pasangkan h3 (judul) + snippet di blok yang sama
                doc.querySelectorAll('h3').forEach(h3 => {
                    let block = h3.closest('div.g, div.MjjYud, div[data-hveid], td') || h3.parentElement;
                    if (!block) return;
                    push(h3.textContent, block.querySelector('.VwiC3b, [data-sncf], .ISZrtb, .st')?.textContent || block.innerText.slice(0, 380));
                });
            }
            if (!out.length) {   // 🌐 v3.1.4: fallback universal — h2 + teks blok (engine apapun)
                doc.querySelectorAll('h2').forEach(h2 => push(h2.textContent, h2.closest('li, article, div')?.innerText.slice(0, 380)));
            }
            if (!out.length) {   // fallback mentah terakhir: potongan teks halaman
                const txt = doc.body.innerText.replace(/\s+/g, ' ').slice(0, 3000);
                txt.split(/\s{2,}/).forEach(chunk => { if (chunk.length > 60 && chunk.length < 420) push('', chunk); });
            }
            return out.slice(0, CONFIG.WEB_SEARCH_SNIPPETS);
        } catch (e) { return []; }
    }
    /* 🤖 DUCK.AI RELAY (v3.1.5) — AI GRATIS tanpa key lewat background SW
       (duckduckgo.com/duckchat: status → token x-vqd-4 → chat SSE). */
    let duckSeq = 0; const duckPending = new Map(); let duckCoolUntil = 0;   // 🩹 v3.1.6: cooldown duck.ai — dulu tiap soal nunggu 20 dtk kalau duck.ai diblok jaringan (multiple choice keliatan mentok)
    window.addEventListener('message', e => {
        if (e.source !== window || !e.data || e.data.type !== 'msb_duckai_result') return;
        const p = duckPending.get(e.data.id); if (!p) return;
        duckPending.delete(e.data.id); p(e.data);
    });
    function bridgeDuckAI(prompt) {
        return new Promise(resolve => {
            const id = 'd' + (++duckSeq) + '_' + Date.now();
            const t = setTimeout(() => { duckPending.delete(id); resolve(null); }, 12000);   // 🩹 v3.1.6: fail-fast 12 dtk (dulu 20)
            duckPending.set(id, r => { clearTimeout(t); resolve(r); });
            try { window.postMessage({ type: 'msb_duckai', id, prompt }, '*'); } catch (e) { clearTimeout(t); duckPending.delete(id); resolve(null); }
        });
    }
    async function webSearchFor(content) {
        try {
            if (!CONFIG.WEB_SEARCH) return '';
            // skip math murni (√/{1,2,3} gak ada di Google; prompt math+verif udah kuat) & soal tanpa teks
            if (CONFIG.MATH_RE.test(content.text || '') && !/(irisan|gabungan|himpunan)/i.test(content.text || '')) return '';
            if (!content.text || content.text.length < 12) return '';
            const keptL = content.text.split('\n').filter(l => !CONFIG.MULTI_HINT.test(l));
            let q = cleanMoodleNoise((keptL.length ? keptL.join(' ') : content.text).replace(/\.{2,}/g, '').trim());   // 🩹 v2.9.1: "Soal 3 dari 20" gak ikut jadi query; 🩹 v3.0.0: semua baris kefilter → pakai teks asli
            q = q.slice(0, 200);
            if (!q) return '';
            const r = await bridgeSearch(q);
            if (!r || r.src === 'none') { log('🔎 [Web] pencarian gagal (semua engine) — lanjut tanpa konteks'); return ''; }
            const results = parseSearchResults(r.html, r.src);
            if (!results.length) { log('🔎 [Web] ' + r.src + ': 0 hasil ke-parse'); return ''; }
            log('🔎 [Web] ' + r.src + ' → ' + results.length + ' hasil utk: "' + q.slice(0, 60) + '"');
            return '=== WEB SEARCH CONTEXT (top ' + results.length + ' results) ===\n' + results.map((x, i) => '[' + (i + 1) + '] ' + x).join('\n') + '\n=== END WEB SEARCH CONTEXT ===';
        } catch (e) { log('🔎 [Web] error:', e); return ''; }
    }

    async function newBlob() { try { const r = await smartFetch(CONFIG.BLOB_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }); const loc = r.headers.get('Location') || r.headers.get('location'); return loc ? loc.split('/').pop() : null; } catch (e) { return null; } }
    async function readDB(id) { if (!id) return {}; try { const r = await smartFetch(`${CONFIG.BLOB_API}/${id}`, { headers: { 'Accept': 'application/json' }, timeout: 3500 }); if (!r.ok) return {}; const d = await r.json(); return d && typeof d === 'object' ? d : {}; } catch (e) { return {}; } }
    async function writeDB(id, data) { if (!id) return false; try { const r = await smartFetch(`${CONFIG.BLOB_API}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(data), timeout: 3500 }); return r.ok; } catch (e) { return false; } }

    /* =========================================================================
       IMAGE HELPERS
       ========================================================================= */
    function loadRawImage(src, withCors) { return new Promise(resolve => { const img = new Image(); if (withCors) { try { img.crossOrigin = 'anonymous'; } catch (e) {} } const timeout = setTimeout(() => resolve(null), CONFIG.IMG_TIMEOUT); img.onload = () => { clearTimeout(timeout); resolve(img); }; img.onerror = () => { clearTimeout(timeout); resolve(null); }; img.src = src; }); }
    function dataUrlFromBlob(blob) { return new Promise(res => { try { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(blob); } catch (e) { res(null); } }); }
    function canvasUsable(img) { try { const c = document.createElement('canvas'); c.width = 2; c.height = 2; c.getContext('2d').drawImage(img, 0, 0, 2, 2); c.toDataURL('image/png'); return true; } catch (e) { return false; } }
    /* 🖼️ v2.8.0 SMART LOADER — 4 tahap: (1) crossOrigin anonymous (canvas aman utk CDN dgn CORS),
       (2) TANPA CORS — server sekolah/CBT gak kasih ACAO pun tetap ke-load (same-origin = canvas gak tainted),
       (3) fetch → blob → dataURL, (4) bridge BINARY (isolated world, imun CSP + CORS).
       Dulu: cross-origin tanpa CORS header → null langsung → gambar GAK PERNAH sampai ke AI. */
    async function loadImage(src) {
        if (src.startsWith('data:')) return loadRawImage(src, false);
        let img = await loadRawImage(src, true);
        if (img && canvasUsable(img)) return img;
        img = await loadRawImage(src, false);
        if (img && canvasUsable(img)) { log('🖼️ loader tahap-2 (no-CORS) OK'); return img; }
        try { const r = await fetch(src); if (r.ok) { const du = await dataUrlFromBlob(await r.blob()); if (du) { const im2 = await loadRawImage(du, false); if (im2 && canvasUsable(im2)) { log('🖼️ loader tahap-3 (fetch→blob) OK'); return im2; } } } } catch (e) {}
        try { const br = await bridgeFetch(src, { binary: true }); if (br && br.b64) { const im3 = await loadRawImage('data:image;base64,' + br.b64, false); if (im3 && canvasUsable(im3)) { log('🖼️ loader tahap-4 (bridge binary) OK'); return im3; } } } catch (e) {}
        if (img) { log('🖼️ gambar ke-load tapi tainted semua (CORS+CSP): ' + src.slice(0, 90)); return img; }
        log('🖼️ gambar GAGAL load total: ' + src.slice(0, 90));
        return null;
    }
    function imgElementToBase64(img, kb) { const KB = kb || CONFIG.MAX_IMAGE_KB; try { let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height; const canvas = document.createElement('canvas'); if (w > CONFIG.MAX_IMAGE_DIM || h > CONFIG.MAX_IMAGE_DIM) { const scale = CONFIG.MAX_IMAGE_DIM / Math.max(w, h); w = Math.floor(w * scale); h = Math.floor(h * scale); } canvas.width = w; canvas.height = h; const ctx = canvas.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, w, h); let q = CONFIG.IMAGE_QUALITY, dataUrl = canvas.toDataURL('image/jpeg', q);   // 🖼️ v3.2.3 FAST-PATH: estimasi kualitas langsung dgn pangkat 0.75 (dulu loop -0.05 = encode berulang 3-4x → soal gambar jadi LAMA); max 2 re-encode
if (dataUrl.length > KB * 1024) { q = Math.max(CONFIG.MIN_IMAGE_QUALITY, q * Math.pow((KB * 1024) / dataUrl.length, 0.75)); dataUrl = canvas.toDataURL('image/jpeg', q); }
if (dataUrl.length > KB * 1024 && q > CONFIG.MIN_IMAGE_QUALITY) { q = CONFIG.MIN_IMAGE_QUALITY; dataUrl = canvas.toDataURL('image/jpeg', q); }
return dataUrl; } catch (e) { return null; } }
    /* 🖼️ v2.7.1: encode SETIAP gambar TERPISAH resolusi tinggi — dulu digabung 1 canvas
       + di-scale barengan → tiap gambar cuma dapat sebagian resolusi → teks kecil buram */
    async function imagesToBase64List(images, kbPer) {
        const out = [];
        for (const imgData of images.slice(0, CONFIG.MAX_IMAGES)) {
            const img = await loadImage(imgData.src); if (!img) continue;
            const d = imgElementToBase64(img, kbPer); if (d) out.push(d);
        }
        return out;
    }
    /* 🖼️ v2.7.2: kumpulin SEMUA gambar buat dikirim ke AI — gambar soal + GAMBAR OPSI berlabel huruf */
    async function buildImageAttachments(content) {
        const atts = [];
        // 🖼️ v2.8.0: cap TOTAL gambar (Groq llama-4 max 5/request — dulu bisa 4 soal + 5 opsi = 9
        //    → API 400 → soal GAGAL TOTAL). Prioritas: gambar soal min 2, opsi dipotong dr huruf akhir.
        //    KB budget total → per-gambar di-scale, payload gak bengkak.
        const qList = (content.images || []).slice(0, 3);
        const oList = (content.optionImageSrcs || []).slice(0, 4);
        let total = qList.length + oList.length;
        while (total > CONFIG.MAX_TOTAL_ATTS && qList.length > 2) { qList.pop(); total--; }
        while (total > CONFIG.MAX_TOTAL_ATTS && oList.length > 0) { const drop = oList.pop(); log('🖼️ gambar opsi ' + (drop.letter || '?').toUpperCase() + ' dipotong (limit ' + CONFIG.MAX_TOTAL_ATTS + ')'); total--; }
        const kbPer = Math.max(450, Math.min(CONFIG.MAX_IMAGE_KB, Math.floor(CONFIG.ATTS_KB_BUDGET / Math.max(1, total))));
        const qImgs = await imagesToBase64List(qList, kbPer);
        qImgs.forEach((d, i) => atts.push({ label: `Gambar soal #${i + 1}`, dataUrl: d }));
        for (const oi of oList) {
            if (!oi.src) continue;
            const img = await loadImage(oi.src); if (!img) { log('🖼️ gagal load gambar opsi ' + oi.letter + ': ' + String(oi.src).slice(0, 90)); continue; }
            const d = imgElementToBase64(img, kbPer); if (!d) continue;
            atts.push({ label: `GAMBAR OPSI ${oi.letter.toUpperCase()}`, dataUrl: d });
        }
        if (qList.length || oList.length) log(`🖼️ gambar: ${qList.length} soal + ${oList.length} opsi → terkirim ${atts.length} (±${kbPer}KB/gambar)`);
        return atts;
    }
    async function combineImagesToBase64(images) {
        if (!images.length) return null;
        try {
            const loaded = []; for (const imgData of images) { const img = await loadImage(imgData.src); if (img) loaded.push(img); } if (!loaded.length) return null;
            if (loaded.length === 1) return imgElementToBase64(loaded[0]);
            const pad = 20, labelH = 24; const maxW = Math.max(...loaded.map(l => l.naturalWidth || l.width)); const totalH = loaded.reduce((s, l) => s + (l.naturalHeight || l.height) + pad, 0);
            const canvas = document.createElement('canvas'); canvas.width = maxW; canvas.height = totalH + loaded.length * labelH; const ctx = canvas.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            let y = 0; loaded.forEach((l, i) => { ctx.fillStyle = '#000'; ctx.font = 'bold 14px Arial'; ctx.fillText(`Image ${i + 1}`, 8, y + 18); y += labelH; ctx.drawImage(l, 0, y); y += (l.naturalHeight || l.height) + pad; });
            let rc = canvas; if (canvas.width > CONFIG.MAX_IMAGE_DIM || canvas.height > CONFIG.MAX_IMAGE_DIM) { const scale = CONFIG.MAX_IMAGE_DIM / Math.max(canvas.width, canvas.height); const nc = document.createElement('canvas'); nc.width = Math.floor(canvas.width * scale); nc.height = Math.floor(canvas.height * scale); const nctx = nc.getContext('2d'); nctx.fillStyle = '#ffffff'; nctx.fillRect(0, 0, nc.width, nc.height); nctx.drawImage(canvas, 0, 0, nc.width, nc.height); rc = nc; }
            let q = CONFIG.IMAGE_QUALITY, dataUrl = rc.toDataURL('image/jpeg', q);   // 🖼️ v3.2.3 FAST-PATH: estimasi langsung (dulu loop -0.1 sampe 0.5 → buram + lambat)
if (dataUrl.length > CONFIG.MAX_IMAGE_KB * 1024) { q = Math.max(CONFIG.MIN_IMAGE_QUALITY, q * Math.pow((CONFIG.MAX_IMAGE_KB * 1024) / dataUrl.length, 0.75)); dataUrl = rc.toDataURL('image/jpeg', q); }
if (dataUrl.length > CONFIG.MAX_IMAGE_KB * 1024 && q > CONFIG.MIN_IMAGE_QUALITY) { q = CONFIG.MIN_IMAGE_QUALITY; dataUrl = rc.toDataURL('image/jpeg', q); }
return dataUrl;
        } catch (e) { log('❌ Combine error:', e); return null; }
    }

    /* =========================================================================
       PROMPT / PARSE — v2.4.0 (akurasi):
       - label opsi dibersihin dari penomoran bawaan ("a. Jakarta" → "Jakarta")
         biar di prompt gak dobel huruf ("a. a. Jakarta" bikin AI salah pilih)
       - output format STRICT: baris 1 = huruf/jawaban doang, gak boleh ngobrol
       - parser: cari POLA jawaban (bukan asal baris pertama), buang markdown,
         confidence dari kata "confidence" dulu baru angka
       ========================================================================= */
    function cleanOptText(s) { return String(s || '').replace(/^\s*([a-hA-H]\s*[\.\)\:\-]|[\(\[]?[a-hA-H][\)\.\]][\s]*)/, '').replace(/^\s*\d{1,2}\s*[\.\)\:]\s*/, '').trim(); }   // buang "a." / "(a)" / "1." di depan label
    function bgImageOf(el) { try { const b = getComputedStyle(el).backgroundImage || ''; const m = b.match(/url\(["']?([^"')]+)["']?\)/); return m ? m[1] : ''; } catch (e) { return ''; } }   // 🖼️ v2.8.0: opsi bergambar via CSS background (gaya Quizizz) — dulu bocor total
    function buildPrompt(content) {
        const t = content.typeInfo; const hasImg = content.images.length > 0;
        let p = `You are an expert exam solver. Answer ACCURATELY based on your knowledge. If truly uncertain, still pick the MOST LIKELY option.\n\n`;
        if (hasImg) p += `⚠️ ${content.images.length} image(s) attached. READ THE IMAGES CAREFULLY first.\n\n`;
        if (CONFIG.MATH_RE.test(content.text || '')) p += `🧮 MATH PROBLEM — work through it STEP BY STEP before answering:\n- Radicals: √a·√b = √(ab). Simplify by extracting perfect squares (example: 3√2 × √6 = 3√12 = 3·2√3 = 6√3 — the radical STAYS, never drop it at the end).\n- Follow the order of operations. Handle exponents, fractions, and negative signs carefully.\n- SETS (∪ ∩ ⊆ {…}): ∩ = intersection = elements in BOTH sets only; ∪ = union = ALL elements from both, NO duplicates; check inclusion/element membership carefully. Compare the resulting set against EVERY option EXACTLY (same elements, same order/format).
- After computing, compare your result with EVERY option's value. If asked for "bentuk sederhana" (simplest form), pick the fully simplified option.\n\n`;
        if (content.searchContext) p += content.searchContext + '\nINSTRUCTION: The WEB SEARCH CONTEXT above is REAL search results fetched for this question. Use it as the PRIMARY source when it directly answers the question; combine it with your knowledge when it is incomplete; IGNORE it if clearly irrelevant. Do not mention the search results in your answer — just answer.\n\n';
        p += `=== QUESTION TEXT ===\n${content.text || '(no text — see image)'}\n`;
        p += `\n=== TIPS ===\n- Read ALL options first, eliminate the obviously wrong ones.\n- If the question contains "NOT", "kecuali", "except", "yang BUKAN", "salah" → choose the option that does NOT fit.\n- Beware of options that are true statements but do NOT answer the question.
- Soal teori bahasa/struktur teks Indonesia (jenis paragraf, "bagian mana", ide pokok, kalimat efektif): pakai DEFINISI kaidah yang diminta soal, bukan kemiripan kata permukaan.\n- Multiple choice: your answer letter MUST correspond to exactly ONE listed option. Re-check the mapping before answering.\n- Images are sent SEPARATELY at high resolution, each labeled: "Gambar soal #N" = question image, "GAMBAR OPSI X" = option image. Look at EVERY image completely before answering.
- Read ALL text, numbers, axis labels, units, legends, map keys, and table cells in every image — zoom mentally into small labels and handwriting.
- GRAPHS: identify the axes, their scale/units, and the plotted values. MAPS: read place labels, symbols, and the legend. TABLES: read row AND column headers before matching cells. DIAGRAMS/GEOMETRY: note side lengths, angles, and markings.
- If an image is attached, base your answer on what is VISIBLE in the image, combined with the question text.
- OPTIONS MAY BE IMAGES: option images are attached labeled "GAMBAR OPSI A", "GAMBAR OPSI B", ... IN ORDER. Compare them visually and answer with the LETTER of the correct one.`;
        const strictTail = `\n\n=== OUTPUT FORMAT (STRICT) ===\nLine 1: "ANALISIS:" + MAKSIMAL 1 kalimat PENDek (≤12 kata) alasan memilih — jangan panjang\nLine berikutnya: "JAWABAN:" + HANYA jawaban (huruf opsi — atau teks pilihan PERSIS utk dropdown) — TANPA penjelasan, TANPA teks lain di baris itu (kalau benar, cukup jawabannya — user gak butuh dijelaskan)\nBaris terakhir: "CONFIDENCE: <0-100>"\nRules: NO sapaan, NO markdown (**, *, backticks). Contoh PERSIS:\nANALISIS: Ibu kota Jawa Barat faktualnya Bandung; Semarang itu ibu kota Jawa Tengah.\nJAWABAN: a\nCONFIDENCE: 95\n`;
        if (t.type === 'radio' || t.type === 'div') {
            p += `\n=== TYPE: SINGLE CHOICE — pick exactly ONE ===\nOPTIONS:\n`;
            t.options.forEach(o => p += `${o.letter}. ${o.text || (o.imageSrc ? "[GAMBAR - lihat gambar terlampir]" : "")}\n`);
            p += strictTail;
        } else if (t.type === 'checkbox') {
            p += `\n=== TYPE: MULTIPLE ANSWERS — pick ALL correct ===\nOPTIONS:\n`;
            // (cabang multi-rendered-as-radio ditangani di bawah)
            t.options.forEach(o => p += `${o.letter}. ${o.text || (o.imageSrc ? "[GAMBAR - lihat gambar terlampir]" : "")}\n`);
            p += strictTail;
        } else if (t.type === 'radio' && t.multi) {
            // 🐛 v2.7.5: multi-jawaban yang di-render radio — tetap minta SEMUA huruf
            p += `\n=== TYPE: MULTIPLE ANSWERS (rendered as radio buttons, but MULTIPLE answers are correct) — output ALL correct letters, comma separated ===\nOPTIONS:\n`;
            t.options.forEach(o => p += `${o.letter}. ${o.text || (o.imageSrc ? "[GAMBAR - lihat gambar terlampir]" : "")}\n`);
            p += strictTail;
        } else if (t.type === 'cloze' || t.type === 'matching') {   // 🧩 v3.2.2
            p += `\n=== TYPE: ${t.type === 'cloze' ? 'CLOZE — ISI SEMUA BLANK/DROPDOWN' : 'MATCHING — JODOHKAN SEMUA ITEM'} ===\n`;
            p += `Teks soal (blank ditandai [1], [2], ...):\n${content.text || '(lihat konteks di bawah)'}\n`;
            (t.dropdowns || []).forEach((d) => {
                p += `\n[BLANK ${d.idx}]\n`;
                if (d.prev) p += `  Konteks sebelum: "...${d.prev}"\n`;
                if (d.next) p += `  Konteks sesudah: "${d.next}..."\n`;
                p += `  Choices: ${d.options.map(o => '"' + o.text + '"').join(' | ')}\n`;
            });
            p += `\nOUTPUT FORMAT (STRICT) — SATU BARIS PER BLANK, urut:\n1: <pilihan PERSIS dari Choices blank 1>\n2: <pilihan PERSIS dari Choices blank 2>\n...dst...\nCONFIDENCE: <0-100>\nRules: teks pilihan HARUS persis salah satu dari Choices blank itu (copy exact, termasuk tanda bacanya). NO markdown, NO penjelasan.\n`;
        } else if (t.type === 'select') {
            const opts = t.options.map(o => o.text);
            p += `\n=== TYPE: DROPDOWN — pick exactly ONE ===\nChoices:\n`; opts.forEach((o, i) => p += `${String.fromCharCode(97 + i)}. ${o}\n`);
            p += `\nJAWABAN harus teks pilihan PERSIS (copy exact, termasuk tanda baca/kutip).` + strictTail;
        } else if (t.type === 'text') {
            p += `\n=== SHORT ANSWER ===\nLine 1 = the answer only (short, no sentence).` + strictTail;
        } else if (t.type === 'textarea') {
            p += `\n=== ESSAY ===\nLine 1 = the core answer (1-2 sentences). Line 2 = confidence. Line 3+ = supporting reason.` + strictTail;
        } else {
            p += `\n=== TYPE: UNKNOWN ===\nOPTIONS:\n` + t.options.map(o => `${o.letter}. ${o.text}\n`).join('') + `\nLine 1 = the best answer (letter or text).` + strictTail;
        }
        if (content.__verify) p += `\n\n=== VERIFICATION TASK ===\nAnother assistant answered: "${content.__verify}". Independently RE-CHECK the question. If that answer is correct, reply with the SAME answer. If it is wrong, reply with the CORRECTED answer. Be decisive.\n`;
        return p;
    }
    function parseAIResponse(rawText, typeInfo) {   // 🧩 v3.2.2: terima typeInfo (cloze/matching di-parse per-blank)
        // buang blok reasoning <think> (gpt-oss/qwen) + markdown bold/italic/backtick
        let t = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/\*\*/g, '').replace(/(^|[^*])\*([^*]+)\*/g, '$1$2').replace(/`/g, '').trim();
        let answer = '', confidence = 50, reasoning = '';
        const lines = t.split('\n').map(l => l.trim()).filter(l => l); if (!lines.length) return { error: 'empty' };
        const ansPrefixRe = /^(?:final\s*answer|answer|jawaban|jawab|the answer is|pilihan|option|opsi)\s*[:\-]?\s*/i;
        const optLineRe = /^([a-hA-H])\s*[\.\)\:\-]\s*\S+/;
        const isCloze = !!(typeInfo && (typeInfo.type === 'cloze' || typeInfo.type === 'matching' || typeInfo.cloze));
        if (isCloze) {   // 🧩 v3.2.2: jawaban cloze = "1: teks\n2: teks" (baris) ATAU "1: a, 2: b" (1 baris)
            const parts = {};
            { const re2 = /(\d+)\s*[:.)]\s*([^0-9\n]+?)(?=\s*\d+\s*[:.)]|$)/g; const one = lines.join(' ').replace(/,?\s*confidence\s*[:\-]\s*\d{0,3}\s*%?/gi, ''); let m3; while ((m3 = re2.exec(one))) { const v = m3[2].trim().replace(/^["'`]+|["'`]+$/g, '').replace(/[,;.]+$/, '').trim(); if (v) parts[parseInt(m3[1], 10)] = v; } }   // 🧩 v3.2.2: multi-blank (1 baris ATAU multi-baris) — frasa CONFIDENCE dibuang SEBELUM regex (dulu nempel di blank terakhir → blank hilang)
            if (!Object.keys(parts).length) { lines.forEach((l) => { const m = l.match(/^(\d+)\s*[:.)]\s*(.+)$/); if (m) parts[parseInt(m[1], 10)] = m[2].trim().replace(/^["'`]+|["'`]+$/g, ''); }); }
            if (!Object.keys(parts).length) return { error: 'empty' };
            for (const l of lines) { const mc = l.match(/confidence\s*[:\-]?\s*(\d{1,3})/i); if (mc) { confidence = Math.min(100, parseInt(mc[1])); break; } }
            const maxIdx = Math.max.apply(null, Object.keys(parts).map(Number));
            const answerC = Array.from({ length: maxIdx }, (_, k) => (k + 1) + ': ' + (parts[k + 1] || '')).join('\n');
            log('🧩 parse cloze/matching:', Object.keys(parts).length, '/', maxIdx, 'blank terisi');
            return { answer: answerC, confidence, reasoning: '' };
        }
        // 1) baris yang eksplisit bilang "answer/jawaban: ..." — AMBIL TERAKHIR (dulu first-match; kini ANALISIS muncul sebelum JAWABAN)
        { let lastPref = -1;
          for (let li = 0; li < Math.min(lines.length, 25); li++) { const cand = lines[li].replace(ansPrefixRe, '').trim(); if (lines[li] !== cand && cand.length <= 80) { answer = cand; lastPref = li; } }
          if (lastPref >= 0) { const rest = lines.filter((l, ii) => ii !== lastPref && !/^(jawaban|answer|final answer|confidence)\s*[:\-]/i.test(l) && l !== answer).join(' '); reasoning = rest.substring(0, 200); } }
        // 2) baris pertama yang berpola opsi "b. teks" / "c) teks" (ABAIKAN baris pembuka obrolan)
        if (!answer) { for (const l of lines.slice(0, 10)) { if (optLineRe.test(l)) { answer = l; break; } } }
        // 3) baris pertama yang cuma huruf ("b")
        if (!answer) { for (const l of lines.slice(0, 6)) { if (/^[a-hA-H]$/.test(l)) { answer = l; break; } } }
        // 4) fallback: baris pertama apa adanya
        if (!answer) answer = lines[0];
        answer = answer.replace(ansPrefixRe, '').replace(/^(?:\*\*|__)?\s*([a-hA-H])\s*[\.\)\:\-]\s*/, '$1. ').replace(/^["'`]+|["'`]+$/g, '').trim();
        // confidence: cari kata "confidence" dulu; kalau gak ada, angka 0-100 di baris ke-2/3 (hindari tahun/angka teks)
        for (const l of lines.slice(0, 8)) { const mc = l.match(/confidence\s*[:\-]?\s*(\d{1,3})/i); if (mc) { confidence = Math.min(100, parseInt(mc[1])); break; } }
        if (confidence === 50) { for (let i = 1; i < Math.min(lines.length, 4); i++) { const m = lines[i].match(/^(\d{1,3})\s*%?$/); if (m && parseInt(m[1]) <= 100) { confidence = parseInt(m[1]); break; } } }
        if (!reasoning) reasoning = lines.slice(2).join(' ').substring(0, 200); if (answer.length > 2000) answer = answer.substring(0, 2000);
        return { answer, confidence, reasoning };
    }

    /* =========================================================================
       BACKEND 1: GEMINI CLOUD (key)
       — Auto-detect HANYA model teks (bukan TTS/imagen/veo/embedding).
       — Kalau satu model gagal/404/balikan kosong → lanjut kandidat berikutnya.
       — Model yang terbukti jalan di-cache (geminiModelCache).
       ========================================================================= */
    function scoreGeminiModel(name, hasImg) {
        // 🎛️ v2.6.1: MODE-AWARE — urutan kandidat tergantung AI_MODE:
        //   quality: Flash dulu (pinter) → Gemma 3 27B (pinter+vision, 14.4k/hari) → lite
        //   gemma:   Gemma 3 27B duluan (pinter, kuota 14.4k/hari, ±7k soal/hari)
        //   fast:    Flash-Lite duluan (gak pinter tapi ngebut, kuota 500/hari)
        let s = 0;
        const v = name.match(/gemini-(\d+)(?:[.-](\d+))?/);
        if (v) s += parseFloat(`${v[1]}.${v[2] || 0}`) * 10;
        const isFlash = /flash/.test(name) && !/lite/.test(name);
        const isLite = /flash-lite/.test(name);
        const isGemma27 = /gemma/.test(name) && /27b/i.test(name);
        const isGemmaSmall = /gemma/.test(name) && !isGemma27;
        const mode = CONFIG.AI_MODE || 'quality';
        if (mode === 'gemma') { if (isGemma27) s += 70; if (isFlash) s += 25; if (isLite) s += 10; }
        else if (mode === 'fast') { if (isLite) s += 60; if (isGemma27) s += 30; if (isFlash) s += 25; }
        else { if (isFlash) s += 60; if (isLite) s += 25; if (isGemma27) s -= 10; }   // quality/default (v2.6.3): flash → lite → gemma (gemma dipinggirkan, kadang gak tersedia di semua akun)
        if (isGemmaSmall) s -= 20;                              // gemma kecil (12b/4b/1b) → kurang pinter
        if (hasImg || mode !== 'fast') {                        // 👁️ vision: flash & gemma27 multimodal
            if (isFlash) s += 60;
            if (isGemma27) s += 55;
            if (isLite) s -= 30;                                // lite kadang gak support image
        }
        if (/(pro|ultra)/.test(name)) s -= 1000;                // kuota gratis 0 → skip total
        if (/(preview|exp|thinking)/.test(name)) s -= 15;       // eksperimental → discount dikit
        if (MODEL_ALIASES.includes(name)) s += 30;
        return s;
    }
    async function getGeminiModelCandidates(hasImages) {
        if (geminiModelCache) return [geminiModelCache];   // ✅ sudah ketemu yang jalan
        const { keys } = liveGeminiKeys();
        if (!keys.length) return [];
        // pakai key yang masih hidup buat fetch katalog
        const k0 = (liveGeminiKeys().live[0] || { k: keys[0] }).k;
        let fromApi = [];
        try {
            const res = await smartFetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(k0)}`);
            if (res.ok) {
                const json = await res.json();
                fromApi = (json.models || [])
                    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
                    .map(m => (m.name || '').replace(/^models\//, ''))
                    .filter(n => n && !NON_TEXT_MODEL_RE.test(n));   // 👈 buang TTS/imagen/veo/embedding/audio dll.
            }
        } catch (e) { log('⚠️ Gagal fetch daftar model:', e); }
        const seen = new Set(); const out = [];
        fromApi.sort((a, b) => scoreGeminiModel(b, hasImages) - scoreGeminiModel(a, hasImages)).forEach(n => { if (!seen.has(n)) { seen.add(n); out.push(n); } });
        for (const m of CONFIG.GEMINI_MODELS_FALLBACK) { if (!seen.has(m)) { seen.add(m); out.push(m); } }
        log('🤖 Kandidat model (urut prioritas):', out.slice(0, 6).join(', '), out.length > 6 ? `+${out.length - 6} lagi` : '');
        return out;
    }
    async function askAIGemini(content) {
        const { keys, live } = liveGeminiKeys();
        if (!keys.length) return { error: 'GEMINI_API_KEY kosong' };
        if (!live.length) return { error: 'Semua key Gemini exhausted/dead hari ini — lanjut provider lain' };
        if (state.aiCallCount >= CONFIG.MAX_AI_CALLS) return { error: 'Batas AI call' };
        const prompt = buildPrompt(content);
        const hasImages = content.images.length > 0;
        const atts = (hasImages || (content.optionImageSrcs && content.optionImageSrcs.length)) ? await buildImageAttachments(content) : [];
        log('🖼️ Gemini terima', atts.length, 'gambar (soal + opsi) high-res');
        const candidates = await getGeminiModelCandidates(hasImages);   // 👁️ urutan menyesuaikan: gambar → flash penuh duluan

        // rotasi round-robin: mulai dari key berikutnya yang terakhir dipakai
        const start = geminiKeyIdx % live.length;
        const ordered = live.slice(start).concat(live.slice(0, start));

        let lastErr = 'unknown';
        for (const { k, i } of ordered) {
            const models = (geminiModelCache ? [geminiModelCache] : candidates.slice(0, CONFIG.GEMINI_MAX_ATTEMPTS));
            for (const model of models) {
                if (state.aiCallCount >= CONFIG.MAX_AI_CALLS) break;
                const parts = [{ text: prompt }];
                atts.forEach(a => { parts.push({ text: a.label + ':' }); const m = a.dataUrl.match(/^data:(.+?);base64,(.+)$/); if (m) parts.push({ inlineData: { mimeType: m[1], data: m[2] } }); });
                state.aiCallCount++;
                try {
                    log(`🤖 [Gemini] key#${i + 1} ${maskKey(k)} → ${model}${hasImages ? ' 👁️' : ''} [${state.aiCallCount}/${CONFIG.MAX_AI_CALLS}]`);
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(k)}`;
                    const res = await smartFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0.1, maxOutputTokens: 2048 } }) });
                    if (res.status === 429) {   // kuota key ini habis → tandai & ROTASI ke key berikutnya
                        keyState.exhausted[i] = true; keyState.exhaustedAt[i] = Date.now(); saveKeyState();   // 🔄 v3.9.0: + timestamp → auto-recovery 25 mnt
                        lastErr = `key#${i + 1} kuota habis (429) — ${Object.keys(keyState.exhausted).length} key exhausted (auto-refresh tiap 25 mnt)`;
                        log('⚠️ Gemini', lastErr);
                        break;   // keluar loop model → lanjut key berikutnya
                    }
                    if (res.status === 401 || res.status === 403) {   // key invalid → DEAD
                        keyState.dead[i] = true; saveKeyState();
                        lastErr = `key#${i + 1} invalid (${res.status}) — dilewati`;
                        log('⚠️ Gemini', lastErr);
                        break;
                    }
                    if (!res.ok) {
                        const tb = await res.text();
                        if (res.status === 404 && geminiModelCache === model) geminiModelCache = null;   // model pensiun → reset cache
                        lastErr = `${model}: HTTP ${res.status} ${tb.substring(0, 90)}`;
                        log('❌', lastErr);
                        continue;
                    }
                    const json = await res.json();
                    const cand = json?.candidates?.[0];
                    const text = (cand?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
                    if (!text.trim()) {
                        const why = json?.promptFeedback?.blockReason || cand?.finishReason || 'empty';
                        lastErr = `${model}: balikan kosong (${why})`;
                        log('⚠️', lastErr);
                        continue;
                    }
                    geminiModelCache = model; geminiKeyIdx = i + 1;   // ✅ key berikutnya mulai dari sini (beban merata)
                    log('✅ Model aktif:', model, '| key#' + (i + 1));
                    const parsed = parseAIResponse(text, content && content.typeInfo); if (parsed.error) return parsed;
                    return { ...parsed, model: 'gemini:' + model };
                } catch (e) { lastErr = `${model}: ${String(e).slice(0, 80)}`; log('❌', lastErr); }
            }
        }
        return { error: 'Gemini gagal — ' + lastErr };
    }

    /* =========================================================================
       BACKEND 2: OPENROUTER (key GRATIS) — model :free, auto dari katalog
       Ambil key gratis: https://openrouter.ai/keys (tanpa kartu kredit)
       Limit: 20 req/menit, 50 req/hari (naik 1000/hari kalo pernah top-up $10 sekali)
       ========================================================================= */
    let openRouterModelsCache = null;
    async function getOpenRouterFreeModels() {
        if (openRouterModelsCache) return openRouterModelsCache;
        try {
            const res = await smartFetch('https://openrouter.ai/api/v1/models');
            if (res.ok) {
                const json = await res.json();
                const free = (json.data || []).map(m => m.id).filter(id => id && id.endsWith(':free'));
                const prefer = CONFIG.OPENROUTER_FREE_MODELS.filter(m => free.includes(m));
                const rest = free.filter(m => !prefer.includes(m)).sort();
                openRouterModelsCache = [...prefer, ...rest];
                log('🟣 OpenRouter model :free tersedia:', openRouterModelsCache.length);
                return openRouterModelsCache;
            }
        } catch (e) { log('⚠️ Gagal fetch katalog OpenRouter:', e); }
        openRouterModelsCache = CONFIG.OPENROUTER_FREE_MODELS.slice();
        return openRouterModelsCache;
    }
    async function askAIOpenRouter(content) {
        if (!CONFIG.OPENROUTER_API_KEY) return { error: 'OPENROUTER_API_KEY kosong' };
        if (state.aiCallCount >= CONFIG.MAX_AI_CALLS) return { error: 'Batas AI call' };
        const prompt = buildPrompt(content);
        const models = (await getOpenRouterFreeModels()).slice(0, CONFIG.GEMINI_MAX_ATTEMPTS);
        if (!models.length) return { error: 'gagal tentukan model OpenRouter' };
        let lastErr = 'unknown';
        for (const model of models) {
            state.aiCallCount++;
            try {
                log(`🟣 [OpenRouter] coba ${model} [${state.aiCallCount}/${CONFIG.MAX_AI_CALLS}]`);
                const res = await smartFetch('https://openrouter.ai/api/v1/chat/completions', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + CONFIG.OPENROUTER_API_KEY },
                    body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.2, max_tokens: 1024 })
                });
                if (!res.ok) { lastErr = `${model}: HTTP ${res.status}`; log('❌', lastErr); continue; }
                const json = await res.json();
                const text = json?.choices?.[0]?.message?.content || '';
                if (!text.trim()) { lastErr = `${model}: balikan kosong`; log('⚠️', lastErr); continue; }
                openRouterModelsCache = [model];   // ✅ cache model yang jalan
                const parsed = parseAIResponse(text, content && content.typeInfo); if (parsed.error) return parsed;
                return { ...parsed, model: 'openrouter:' + model };
            } catch (e) { lastErr = `${model}: ${String(e).slice(0, 80)}`; log('❌', lastErr); }
        }
        return { error: 'Semua model :free gagal — ' + lastErr };
    }

    /* =========================================================================
       BACKEND UNIVERSAL: OpenAI-compatible (Groq / Cerebras / GitHub Models)
       Ketiganya key GRATIS tanpa kartu kredit — tinggal isi CONFIG di atas.
       Daftar model AUTO-DETECT dari katalog provider (model lama sering dipensiunkan
       → 404 kalau di-hardcode; katalog selalu update).
       ========================================================================= */
    const providerModelCaches = {};   // per-provider cache daftar/model aktif
    const model404 = new Set();   // 🩹 v2.9.1: model yang ketahuan 404 — di-skip sisa sesi
    const NON_CHAT_MODEL_RE = /whisper|tts|guard|embed|safety|moderation|speech|distil|prompt-/i;
    function scoreChatModel(name) {
        // prefer model gede/baru: 70b/120b/llama-4 dulu, 8b kecil di belakang
        let s = 0;
        const p = name.match(/-(\d+)(?:\.(\d+))?b/);
        if (p) s += parseFloat(`${p[1]}.${p[2] || 0}`);
        if (/llama-4|maverick|scout/.test(name)) s += 20;
        if (/kimi|k2/.test(name)) s += 55;   // 🆕 v2.8.6: Kimi K2 = flagship 1T MoE Groq → dulu skor 15 (nyaris terakhir), sekarang #2 di urutan smart-first
        if (/gpt-oss-120b|qwen|k2|deepseek/.test(name)) s += 10;
        if (/versatile|instruct|latest/.test(name)) s += 5;
        return s;
    }
    async function getProviderModels(name, catalogUrl, apiKey, fallbackModels) {
        if (providerModelCaches[name]) return providerModelCaches[name];
        let list = [];
        try {
            const res = await smartFetch(catalogUrl, { headers: { 'Authorization': 'Bearer ' + apiKey, 'Accept': 'application/json' } });
            if (res.ok) {
                const json = await res.json();
                const arr = Array.isArray(json) ? json : (json.data || json.models || []);
                list = arr.map(m => m.id || m.name).filter(n => n && !NON_CHAT_MODEL_RE.test(n))
                          .sort((a, b) => scoreChatModel(b) - scoreChatModel(a));
            } else log(`⚠️ ${name} katalog: HTTP ${res.status} — pakai daftar bawaan`);
        } catch (e) { log(`⚠️ ${name} katalog gagal:`, e); }
        const seen = new Set(); const out = [];
        [...list, ...fallbackModels].forEach(n => { if (!seen.has(n)) { seen.add(n); out.push(n); } });
        if (!out.length) return [];
        log(`🔹 ${name} kandidat model:`, out.slice(0, 5).join(', '), out.length > 5 ? `+${out.length - 5} lagi` : '');
        return (providerModelCaches[name] = out);
    }
    async function askOpenAICompat(name, endpoint, catalogUrl, fallbackModels, apiKey, content, supportsVision) {
        if (keyState.dead[name]) return { error: name + ' dimatikan hari ini (gagal berulang)' };
        if (!apiKey) return { error: name + ': key kosong' };
        if (state.aiCallCount >= CONFIG.MAX_AI_CALLS) return { error: 'Batas AI call' };
        if (content.images.length > 0 && !supportsVision) { log('🖼️ [' + name + '] text-only (2026 vision udah deprecated) → soal gambar di-SKIP INSTAN (isi GEMINI key gratis di popup utk soal gambar)'); return { error: name + ': no-vision' }; }   // 🖼️ v3.2.4: dulu 400 berulang di semua model = LAMA + tetap gagal
        const prompt = buildPrompt(content);
        const hasImg = content.images.length > 0;
        const atts = (hasImg || (content.optionImageSrcs && content.optionImageSrcs.length)) ? await buildImageAttachments(content) : [];
        if (atts.length) log(`👁️ [${name}] attach ${atts.length} gambar (soal + opsi) high-res`);
        const visionRe = /llama-4|scout|maverick|vision|pixtral|molmo|qvq|gemma-3/i;
        let models = await getProviderModels(name, catalogUrl, apiKey, hasImg ? CONFIG.GROQ_VISION_MODELS : fallbackModels);
        if (hasImg) {   // 👁️ kalo ada gambar: HANYA model vision yang dipake (gpt-oss = text-only, pasti gagal)
            const vis = models.filter(n => visionRe.test(n));
            if (vis.length) models = vis;
        }
        models = models.filter(n => !/gpt-oss/i.test(n));   // 🚫 v2.6.5: gpt-oss DILARANG muncul di Groq (permintaan user) — walau katalog ikut ngerelin
        models = models.filter(n => !model404.has(n));   // 🩹 v2.9.1: model yang pernah 404 di-skip sesi ini (gak dicoba terus)
        if (content.__skipModel && models.length > 1) { const f = models.filter(n => n !== content.__skipModel); if (f.length) models = f; }   // 🩹 v2.9.1: verify → pakai model BERBEDA
        if (!models.length) return { error: name + (hasImg ? ': gak ada model vision' : ': gagal tentukan model') };
        let lastErr = 'unknown'; let consec429 = 0;   // 🧯 v3.1.4: hitung 429 beruntun
        for (const model of models.slice(0, CONFIG.GEMINI_MAX_ATTEMPTS)) {
            state.aiCallCount++;
            try {
                log(`🔹 [${name}] coba ${model}${hasImg ? ' 👁️' : ''} [${state.aiCallCount}/${CONFIG.MAX_AI_CALLS}]`);
                // OpenAI-compatible vision: content = array [{text}, {image_url}]
                const imgParts = atts.length ? [{ type: 'text', text: prompt }, ...atts.flatMap(a => [{ type: 'text', text: a.label + ':' }, { type: 'image_url', image_url: { url: a.dataUrl } }])] : null;   // 🖼️ v2.7.2: gambar soal + GAMBAR OPSI berlabel huruf
                const body = (imgParts && visionRe.test(model)) ? {
                    model,
                    messages: [{ role: 'user', content: imgParts }],
                    temperature: 0.1, max_tokens: 4096
                } : { model, messages: [{ role: 'user', content: prompt }], temperature: 0.1, max_tokens: 4096 };
                // 🧠 v2.6.6 ANTI-NGAWUR: Llama 4 mikir DALAM (high) + self-check + sangat deterministik
                if (/llama-4/i.test(model)) {
                    body.reasoning_effort = 'high';                                  // nalar bertahap sebelum jawab — akurasi > kecepatan
                    body.temperature = 0.05;                                         // makin deterministik
                    body.messages[0].content = body.messages[0].content + '\n\nBefore responding, silently VERIFY your answer against the question once more: does it directly answer what is asked? Then output in the required format.';
                } else if (/llama-3\.3-70b|kimi-k2/i.test(model)) { body.temperature = 0.05; body.messages[0].content = body.messages[0].content + '\n\nBefore responding, silently VERIFY your answer against the question once more: does it directly answer what is asked? Then output in the required format.'; } else if (/deepseek-r1/i.test(model)) { body.temperature = 0.05; body.reasoning_format = 'hidden'; } else if (!hasImg && /gpt-oss/.test(model)) body.reasoning_effort = 'medium';   // 🆕 v2.8.6: R1 mikir di <think> → reasoning_format hidden biar content bersih & parse line1 gak rusak   // 🆕 v2.8.5: llama-3.3 kayak llama-4 (deterministik + self-check) TANPA reasoning_effort (gak disupport → 400)   // (gpt-oss udah difilter, ini sisa pengaman)
                const res = await smartFetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
                    body: JSON.stringify(body)
                });
                if (res.status === 429) {   // 🧯 v3.1.4: pacing — hormati retry-after, cooldown, jangan kesedot semua model dalam 2 dtk
                    const ra = parseInt((res.headers && res.headers.get && res.headers.get('retry-after')) || '0', 10) || 3;
                    const wait = Math.min(ra + 1, 8); consec429++;
                    if (consec429 >= 3) { lastErr = 'rate limit — cooldown (tunggu ±1 menit lalu run lagi)'; log('🧯 429 3x beruntun — berhenti, jangan buang kuota:', lastErr); break; }
                    lastErr = `${model}: rate limit (429) — tunggu ${wait} dtk`; log('⏳', lastErr); await sleep(wait * 1000); continue;
                }
                if (!res.ok) { if (res.status === 404) model404.add(model); consec429 = 0; lastErr = `${model}: HTTP ${res.status}${res.status === 404 ? ' (model ketua — lewati)' : ''}`; log('❌', lastErr); continue; }
                const json = await res.json();
                const text = json?.choices?.[0]?.message?.content || ''; consec429 = 0;
                if (!text.trim()) { lastErr = `${model}: kosong`; log('⚠️', lastErr); continue; }
                providerModelCaches[name] = [model];   // ✅ model terbukti jawab — pakai terus
                const parsed = parseAIResponse(text, content && content.typeInfo); if (parsed.error) return parsed;
                noteProvOk(name);
                log(`✅ ${name} jawab via ${model} (confidence ${parsed.confidence}%)`);
                return { ...parsed, model: name.toLowerCase() + ':' + model };
            } catch (e) { lastErr = `${model}: ${String(e).slice(0, 80)}`; log('❌', lastErr); }
        }
        noteProvFail(name);   // gagal total → hitung; 2x berturut-turut = auto-mati
        return { error: `${name} gagal — ${lastErr}` };
    }
    async function askAIGroq(content) {
        return askOpenAICompat('Groq', 'https://api.groq.com/openai/v1/chat/completions', 'https://api.groq.com/openai/v1/models', CONFIG.GROQ_MODELS, CONFIG.GROQ_API_KEY, content, true);   // 👁️ v4.2.0 VISION ON (user): Llama-4 Scout/Maverick multimodal — gambar di-attach → Groq 'ngerti' soal gambar; dulu false = soal gambar di-skip instan   // ⏱ v3.2.4
    }
    async function askAICerebras(content) {
        return askOpenAICompat('Cerebras', 'https://api.cerebras.ai/v1/chat/completions', 'https://api.cerebras.ai/v1/models', CONFIG.CEREBRAS_MODELS, CONFIG.CEREBRAS_API_KEY, content, false);
    }
    async function askAIGithub(content) {
        return askOpenAICompat('GitHub', 'https://models.github.ai/inference/chat/completions', 'https://models.github.ai/catalog/models', CONFIG.GITHUB_MODELS, CONFIG.GITHUB_TOKEN, content, true);
    }

    /* =========================================================================
       BACKEND 3: POLLINATIONS (pernah gratis, sekarang 402 paywall) — auto-skip
       ========================================================================= */
    async function askAIPollinations(content) {
        if (keyState.dead['Pollinations']) return { error: 'Pollinations dimatikan (paywall)' };
        const prompt = buildPrompt(content);
        const noImgNote = content.images.length > 0 ? '\n\n(Catatan: ada gambar di soal asli, tapi backend ini text-only — jawab dari teks yang ada.)' : '';
        let lastErr = 'unknown'; let p402 = 0;
        for (const model of CONFIG.POLLI_MODELS) {
            try {
                log(`🟢 [Pollinations] coba ${model} (tanpa key)`);
                const res = await smartFetch('https://text.pollinations.ai/openai', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt + noImgNote }], temperature: 0.2, private: true })
                });
                if (res.status === 402) { keyState.dead['Pollinations'] = true; saveKeyState(); log('🚫 [Pollinations] kuota harian IP habis (100/hari per IP, reset 00:00 UTC) — dimatikan s/d reset'); return { error: 'Pollinations: kuota harian (402)' }; }   // 🟢 v3.2.9: 402 = KUOTA HARIAN per IP (aturan baru 26 Nov) → stop instan, ngetes model lain gak nolong
                if (res.status === 403) { p402++; lastErr = `${model}: premium (HTTP 403)`; log(`🚫 [Pollinations] ${model} premium → lanjut model berikutnya`); continue; }
                if (res.status === 429) { lastErr = `${model}: rate limit (tunggu ~30-60 dtk)`; log('⚠️ Pollinations', lastErr); continue; }
                if (!res.ok) { lastErr = `${model}: HTTP ${res.status}`; log('⚠️ Pollinations', lastErr); continue; }
                const json = await res.json();
                const text = json?.choices?.[0]?.message?.content || '';
                if (!text.trim()) { lastErr = `${model}: kosong`; log('⚠️ Pollinations', lastErr); continue; }
                const parsed = parseAIResponse(text, content && content.typeInfo); if (parsed.error) return parsed;
                log('🟢 [Pollinations] model lane anonymous = KECIL (rawan ngasal — keluhan user) → conf di-cap 55 + low-trust: search dgn bukti secuil apapun bakal menang atasnya');
                return { ...parsed, model: 'pollinations:' + model, confidence: Math.min(parsed.confidence || 50, 55), trust: 'low' };   // 🟢 v3.2.10 LOW-TRUST
            } catch (e) { lastErr = `${model}: ${String(e).slice(0, 80)}`; log('⚠️ Pollinations', lastErr); }
        }
        if (p402 >= CONFIG.POLLI_MODELS.length) { keyState.dead['Pollinations'] = true; keyState.deadAt = keyState.deadAt || {}; keyState.deadAt['Pollinations'] = Date.now(); saveKeyState(); log('🚫 [Pollinations] kuota IP habis → lane istirahat (auto-dicoba lagi 30 mnt / reset 00:00 UTC)'); }   // 🟢 v3.2.5: blacklist hanya kalau SEMUA 402
        return { error: 'Pollinations gagal — ' + lastErr };
    }

    /* 🟣 askAILLM7 (v3.2.9): AI GRATIS via api.llm7.io — TANPA signup sama sekali.
       Riset Nov 2026: anonymous key = literal "unused", 30 req/menit (paling longgar
       di antara gateway keyless), OpenAI-compatible. Model di-fetch live dari /v1/models. */
    async function askAILLM7(content) {
        if (keyState.dead['LLM7']) return { error: 'LLM7 dimatikan hari ini' };
        if (state.aiCallCount >= CONFIG.MAX_AI_CALLS) return { error: 'Batas AI call' };
        const prompt = buildPrompt(content);
        const noImgNote = content.images.length > 0 ? '\n\n(Catatan: ada gambar di soal asli, tapi backend ini text-only — jawab dari teks yang ada.)' : '';
        let models = providerModelCaches['LLM7'];
        if (!models || !models.length) {
            try {
                const res = await smartFetch('https://api.llm7.io/v1/models', { headers: { 'Authorization': 'Bearer unused', 'Accept': 'application/json' }, timeout: 6000 });
                if (res.ok) { const j = await res.json(); const ids = (j && j.data ? j.data : (Array.isArray(j) ? j : [])).map((m) => (typeof m === 'string' ? m : (m && m.id) || '')).filter(Boolean); if (ids.length) providerModelCaches['LLM7'] = ids; }
            } catch (e) {}
            models = providerModelCaches['LLM7'] || ['gemma4:31b', 'gpt-oss:20b'];   // 🟣 v3.7.0 fallback: katalog live dulu; kalau gak kebaca → gemma4:31b (Google) → gpt-oss:20b (turbo keyless)
        }
        models = models.filter((m) => !/embed|whisper|tts|moderation|guard|image|dall|flux|rerank/i.test(m));
        const prefer = models.filter((m) => /gemma|gemini|gpt-oss|gpt-4\.1-mini|gpt-4o|gpt-5|gpt-6|qwen|deepseek|llama|mistral/i.test(m));   // 🟣 v3.7.0: model GOOGLE (gemma4:31b — keluarga Gemini — & gemini kalau muncul) diprioritaskan, gpt-oss turbo (keyless terkonfirmasi) disusul
        const list = (prefer.length ? prefer : models).slice(0, 3);
        let lastErr = 'unknown'; let authErrs = 0;   // 🟣 v3.7.0: hitung auth-error per model
        for (const model of list) {
            state.aiCallCount++;
            try {
                log(`🟣 [LLM7] ${model} (tanpa key)`);
                const res = await smartFetch('https://api.llm7.io/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer unused' }, body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt + noImgNote }], temperature: 0.2 }) });
                if (res.status === 401 || res.status === 402 || res.status === 403) { authErrs++; lastErr = model + ': HTTP ' + res.status; log('⚠️ [LLM7] ' + model + ' butuh key/dibatasi (HTTP ' + res.status + ') → coba model lain'); continue; }   // 🟣 v3.7.0: dulu SEKALI 401 bunuh seluruh lane LLM7 — padahal tier beda-beda (model pro gagal ≠ turbo keyless mati)
                if (res.status === 429) { lastErr = model + ': rate limit (anonymous shared bucket)'; log('⚠️ [LLM7]', lastErr); continue; }
                if (!res.ok) { lastErr = model + ': HTTP ' + res.status; log('⚠️ [LLM7]', lastErr); continue; }
                const json = await res.json();
                const text = json?.choices?.[0]?.message?.content || '';
                if (!text.trim()) { lastErr = model + ': kosong'; log('⚠️ [LLM7]', lastErr); continue; }
                const parsed = parseAIResponse(text, content && content.typeInfo); if (parsed.error) return parsed;
                return { ...parsed, model: 'llm7:' + model };
            } catch (e) { lastErr = model + ': ' + String(e).slice(0, 80); log('⚠️ [LLM7]', lastErr); }
        }
        if (authErrs >= list.length && list.length) { keyState.dead['LLM7'] = true; keyState.deadAt = keyState.deadAt || {}; keyState.deadAt['LLM7'] = Date.now(); saveKeyState(); log('🚫 [LLM7] SEMUA model butuh key → lane istirahat (auto-dicoba lagi 30 mnt)'); }   // 🟣 v3.7.0 + 🔄 v3.9.0
        return { error: 'LLM7 gagal — ' + lastErr };
    }

    /* 🤖 askAIDuckAI (v3.1.5): AI GRATIS via duck.ai — tanpa key sama sekali.
       Dicoba di mode GOOGLE-ONLY sebelum search scoring, dan di ujung chain
       askAI (setelah semua provider) sebagai penyelamat terakhir keyless. */
    async function askAIDuckAI(content) {
        if (keyState.dead['DuckAI']) return { error: 'DuckAI dimatikan hari ini (gagal berulang) — msb.resetQuota() buat reset' };
        if (Date.now() < duckCoolUntil) return { error: 'duck.ai cooldown 3 menit (baru saja gagal — di-skip instan, gak buang waktu tiap soal)' };   // 🩹 v3.1.6
        const prompt = buildPrompt(content);
        const r = await bridgeDuckAI(prompt);
        if (!r || !r.ok || !r.text) { duckCoolUntil = Date.now() + 180000; log('🤖 duck.ai gak balas (' + ((r && r.error) || 'timeout/blok jaringan') + ') → cooldown 3 menit, jawab lewat search/AI dulu'); return { error: 'duck.ai gak balas (' + ((r && r.error) || 'timeout/blok jaringan') + ')' }; }
        duckCoolUntil = 0;   // sukses → cooldown dicabut
        const parsed = parseAIResponse(r.text, content && content.typeInfo); if (parsed.error) return parsed;
        return { ...parsed, model: 'duckai:' + (r.model || 'duck') };
    }

    /* =========================================================================
       BACKEND 4: AI LOKAL CHROME (fallback gratis, tanpa key)
       ========================================================================= */
    function getLocalAIFactory() { if (typeof window.LanguageModel !== 'undefined') return window.LanguageModel;   // 🟣 v3.7.0: API Prompt modern (Chrome 138+) — GEMINI NANO built-in Chrome, tanpa key & tanpa internet
        if (!window.ai) return null; if (window.ai.languageModel) return window.ai.languageModel; if (window.ai.assistant) return window.ai.assistant; return null; }
    function localAIReady() { return !!getLocalAIFactory(); }
    async function askAILocal(content) {
        const factory = getLocalAIFactory(); if (!factory) return { error: 'window.ai tidak ada' };
        try {
            if (typeof factory.availability === 'function') { const avail = await factory.availability(); if (avail === 'unavailable') return { error: 'AI lokal unavailable' }; }
            if (!state.localSession) { try { state.localSession = await factory.create({ temperature: 0.2, topK: 1 }); } catch (e) { state.localSession = await factory.create(); } }
            const prompt = buildPrompt(content); const hasImages = content.images.length > 0; let text = '';
            if (hasImages && factory.supportsImageInput === true) { const img = await combineImagesToBase64(content.images); try { text = await state.localSession.prompt([{ type: 'text', value: prompt }, { type: 'image', value: img }]); } catch (e) { text = await state.localSession.prompt(prompt); } }
            else { if (hasImages) log('⚠️ AI lokal gak support gambar — teks saja'); text = await state.localSession.prompt(prompt); }
            if (!text || !String(text).trim()) return { error: 'empty' };
            const parsed = parseAIResponse(text, content && content.typeInfo); if (parsed.error) return parsed;
            return { ...parsed, model: 'local:gemma' };
        } catch (e) { return { error: 'local AI: ' + (e?.message || e) }; }
    }

    /* Dispatcher — MODE UTAMA 'groq':
       Groq (gpt-oss-120b, 1.000 req/hari) → kalau gagal/kuota abis → Gemini (rotasi key) → AI lokal.
       Provider lain tetep ada di mode 'auto'. Yang kedeteksi mati (dead) di-skip otomatis. */
    async function askAI(content) {
        tryReviveDeadProviders();   // 🔄 v3.9.0: provider mati dihidupin lagi kalau udah lewat 30 mnt (biar unlimited)
        const hasImg = content.images.length > 0;
        // 🔎 v2.9.0 RAG: konteks Google Search sekali per soal (verify ikut bawa — object sama)
        if (!content.__verify && content.searchContext === undefined && CONFIG.AI_BACKEND !== 'groq') {
            content.searchContext = await webSearchFor(content);
        }   // 🟢 v4.2.0 GROQ = ANSWER ONLY (user: 'groq answer only, gak perlu sumber data') — langsung ke Groq TANPA search → cepat (hemat ~25 dtk kalau engine mati)
        const mk = (label, fn, needKey) => async () => {
            if (keyState.dead[label]) { log('⛔ ' + label + ' dimatikan hari ini (gagal berulang) — msb.resetQuota() buat reset'); return null; }
            if (needKey && !needKey()) { log('🔑 ' + label + ': key KOSONG — klik ikon extension, isi key di popup, lalu refresh halaman'); return null; }
            const r = await fn(content);
            if (r && !r.error) return r;
            log('⚠️', label + ':', r?.error); return null;
        };
        const tryGemini = mk('Gemini', askAIGemini, () => geminiKeys().length > 0);
        const tryGroq = mk('Groq', askAIGroq, () => CONFIG.GROQ_API_KEY);
        const tryCerebras = mk('Cerebras', askAICerebras, () => CONFIG.CEREBRAS_API_KEY);
        const tryGithub = mk('GitHub', askAIGithub, () => CONFIG.GITHUB_TOKEN);
        const tryOpenRouter = mk('OpenRouter', askAIOpenRouter, () => CONFIG.OPENROUTER_API_KEY);
        const tryPolli = async () => {
            if (keyState.dead['Pollinations']) return null;
            const p = await askAIPollinations(content);
            if (p && !p.error) return p;
            log('⚠️ Pollinations:', p?.error); return null;
        };
        const tryLocal = async () => {
            if (!localAIReady()) return null;
            const l = await askAILocal(content);
            if (l && !l.error) return l;
            log('⚠️ Local:', l?.error); return null;
        };

        /* 🔍 VERIFICATION PASS — jawaban confidence < VERIFY_BELOW ditanya ulang
           secara independen; kalau hasil verifikasi beda → pakai hasil verifikasi. */
        const maybeVerify = async (c, r) => {
            if (!r || !r.answer) return r;
            const mathQ = CONFIG.MATH_RE.test((c && c.text) || '');
            const multiQ = !!(c && c.typeInfo && (c.typeInfo.type === 'checkbox' || c.typeInfo.multi));   // 🩹 v2.8.4: multi-jawaban = rawan "AI jawab 1 huruf padahal banyak yang benar" → wajib dicek
            if (!mathQ && !multiQ && (r.confidence || 50) >= CONFIG.VERIFY_BELOW) return r;   // 🧮 v2.8.1: soal MATH selalu dicek ulang — dulu jawaban confident tapi salah (3√2×√6 → "6") lolos tanpa verifikasi
            if (!mathQ && !multiQ && (c && c.images && c.images.length) && (r.confidence || 50) >= 45) return r;   // 🖼️ v3.2.3: soal gambar gak di-verify dobel (dobel call vision = keluhan user 'jadi lama') — kecuali conf < 45
            if (state.aiCallCount >= CONFIG.MAX_AI_CALLS) return r;
            await sleep(800);   // 🩹 v2.9.1: jeda sebelum verify — 2 call beruntun kena 429 RPM (log user)
            const vc = { ...c, __verify: r.answer, __skipModel: r.model };   // 🩹 v2.9.1: verify pakai model BERBEDA — dulu qwen→qwen dobel call tanpa nilai tambah
            log(mathQ ? `🧮 Soal math — verifikasi silang WAJIB: cek ulang jawaban "${r.answer}"` : multiQ ? `☑️ Soal multi-jawaban — verifikasi silang: cek ulang jawaban "${r.answer}"` : `🔍 Verifikasi (confidence ${r.confidence} < ${CONFIG.VERIFY_BELOW}): cek ulang jawaban "${r.answer}"`);
            // 🔀 VERIFIKASI SILANG (v2.7.0): pakai keluarga model BERBEDA dari yang menjawab
            const fromGroq = r.model && /llama|groq|qwen|compound/i.test(r.model);
            const v = fromGroq ? (await tryGemini(vc) || await tryGroq(vc) || await tryCerebras(vc) || await tryGithub(vc))
                               : (await tryGroq(vc) || await tryGemini(vc) || await tryCerebras(vc) || await tryGithub(vc));
            if (v && v.answer && norm(String(v.answer)) !== norm(String(r.answer))) {
                log(`⚠️ Verifikasi BEDA: "${r.answer}" → "${v.answer}" (dipakai hasil verifikasi)`);
                return { ...r, answer: v.answer, confidence: Math.max(r.confidence || 50, v.confidence || 75), verified: true };
            }
            if (v && v.answer) { log(`✅ Verifikasi cocok: "${r.answer}"`); r.confidence = Math.max(r.confidence || 50, v.confidence || 80); }
            return r;
        };

        if (CONFIG.AI_BACKEND === 'groq') {
            // 🟢 MODE GROQ (v4.2.0 dibenerin — user: 'yang dulu pake groq aja tapi di benerin'):
            //    Groq DULU buat SEMUA soal — teks (Qwen3.8/Kimi/Llama) & gambar (Llama-4
            //    Scout vision ✓) — TANPA gpt-oss; mentok → Gemini (fallback) → lokal;
            //    verifikasi silang tetap jalan.
            const mode = CONFIG.AI_MODE || 'groq';
            log('🟢 Route [GROQ · ANSWER ONLY]: jawab langsung dari soal TANPA search' + (hasImg ? ' — 👁️ gambar di-attach ke Llama-4 Scout/Maverick (vision)' : ' (Llama-4/Qwen — tanpa gpt-oss)') + ' → mentok Gemini → lokal + verifikasi silang');
            let r = await tryGroq() || await tryGemini();
            if (!r) r = await tryLocal();
            r = await maybeVerify(content, r);
            if (!r) { log('❌ Groq & fallback gagal total — lanjut jalur penyelamat (puter/heuristik)'); return null; }   // 🩹 v4.2.0: dulu balikin {error} (truthy) → runAll kira udah dijawab → heuristik & Puter penyelamat KE-SKIP
            return r;
        }
        if (CONFIG.AI_BACKEND === 'cerebras') return await askAICerebras(content);
        if (CONFIG.AI_BACKEND === 'github') return await askAIGithub(content);
        if (CONFIG.AI_BACKEND === 'pollinations') return await askAIPollinations(content);
        if (CONFIG.AI_BACKEND === 'openrouter') return await askAIOpenRouter(content);
        if (CONFIG.AI_BACKEND === 'local') { const l = await askAILocal(content); if (l && !l.error) return l; return l; }

        const { live } = liveGeminiKeys();
        log(hasImg ? `🖼️ Ada gambar → route: Gemini (vision, ${live.length} key hidup) → Groq → lokal`
                   : `📝 Teks → route: Gemini (${live.length} key hidup) → Groq → Cerebras → GitHub → Polli → lokal`);
        let r = null;
        if (CONFIG.AI_BACKEND === 'gemini') {
            // paksa Gemini dulu untuk SEMUA soal
            r = await tryGemini() || await tryGroq() || await tryCerebras() || await tryGithub() || await tryOpenRouter() || await tryPolli() || (await askAIDuckAI(content)) || await tryLocal() || (await puterLast(content));   // 🟠 v4.0.0: Puter = LAST RESORT paling belakang (error → null)   // 🤖 v3.1.5: DuckAI gratis sbg penyelamat keyless
        } else if (hasImg) {
            r = await tryGemini() || await tryGroq() || await tryCerebras() || await tryGithub() || await tryOpenRouter() || await tryPolli() || (await askAIDuckAI(content)) || await tryLocal() || (await puterLast(content));   // 🟠 v4.0.0: Puter = LAST RESORT paling belakang (error → null)   // 🤖 v3.1.5: DuckAI gratis sbg penyelamat keyless
        } else {
            r = await tryGemini() || await tryGroq() || await tryCerebras() || await tryGithub() || await tryOpenRouter() || await tryPolli() || (await askAIDuckAI(content)) || await tryLocal() || (await puterLast(content));   // 🟠 v4.0.0: Puter = LAST RESORT paling belakang (error → null)   // 🤖 v3.1.5: DuckAI gratis sbg penyelamat keyless
        }
        r = await maybeVerify(content, r);
        return r || { error: 'Semua backend gagal' };
    }

    /* =========================================================================
       APPLY ANSWER
       ========================================================================= */
    function clickOption(o) {
        // 🩹 v2.5.3: KLIK SEKALI doang + elemen harus masih nempel (isConnected).
        //    Dulu: click() + dispatch MouseEvent LAGI (klik dobel!) + set aria-* manual
        //    → React Quizizz/Wayground kacau → "Oops! Something went wrong #pg-".
        try {
            if (!o) return;
            if (o.input) { if (!o.input.checked && o.input.isConnected) o.input.click(); if (o.input.isConnected) { o.input.checked = true; o.input.dispatchEvent(new Event('change', { bubbles: true })); } }
            else if (o.el && o.el.isConnected) o.el.click();   // klik native doang — JANGAN dispatch dobel
        } catch (e) { log('❌ clickOption:', e); }
    }
    function setNativeSelect(sel, targetText) {
        const cleanTarget = targetText.toLowerCase().trim().replace(/["'`\.]+$/g, ''); let bestOpt = null, bestScore = 0;
        Array.from(sel.options).forEach(opt => { const optText = opt.textContent.toLowerCase().trim(); if (isPlaceholderOption(optText)) return; let sc = 0; if (optText === cleanTarget) sc = 100; else if (optText.includes(cleanTarget) || cleanTarget.includes(optText)) sc = Math.min(optText.length, cleanTarget.length) / Math.max(optText.length, cleanTarget.length) * 100; if (sc > bestScore) { bestScore = sc; bestOpt = opt; } });
        if (bestOpt && bestScore >= 70) { sel.value = bestOpt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('blur', { bubbles: true })); return true; } return false;
    }
    function applyAnswer(root, answer, typeInfo) {
        if (!answer) return false; const clean = String(answer).trim().replace(/^\s*(?:jawaban|answer|final\s*answer)\s*[:\-]\s*/i, '').trim(); const opts = typeInfo.options || [];   // 🧩 v3.2.2: prefix JAWABAN dibuang (kata "JAWABAN" nyemprot deteksi huruf a/b dari 'JAWABAN: b'!)
        try {
            if (typeInfo.type === 'checkbox' || typeInfo.multi) {
                let letters = ((clean.split('\n')[0] || '').match(/[a-hA-H](?=[.\)\,\s]|$)/g) || []).map(l => l.toLowerCase()); if (!letters.length) letters = (clean.match(/[a-hA-H](?=[.\)\,\s]|$)/g) || []).map(l => l.toLowerCase());   // 🩹 v2.7.6: huruf dari BARIS 1 (jawaban) doang — penjelasan ("Because a benar") gak nyemprot opsi lain; baris 1 kosong → baru seluruh teks
                const targets = [...new Set(letters)]; const cleanText = clean.toLowerCase(); let clicked = 0;
                opts.forEach(o => { const byLetter = targets.includes(o.letter.toLowerCase()); const ct = (o.text || '').toLowerCase(); const byText = ct && (cleanText.includes(ct) || ct.includes(cleanText.replace(/^[a-h][\.\)]\s*/i, ''))); if (byLetter || byText) { clickOption(o); clicked++; } });
                return clicked > 0;
            }
            if (typeInfo.type === 'cloze' || typeInfo.type === 'matching') {   // 🧩 v3.2.2: isi SEMUA dropdown dgn mapping "N: teks"
                const parts = {};
                { const re3 = /(\d+)\s*[:.)]\s*([^0-9\n]+?)(?=\s*\d+\s*[:.)]|$)/g; const one = String(clean).replace(/\n/g, ' ').replace(/,?\s*confidence\s*[:\-]\s*\d{0,3}\s*%?/gi, ''); let m4; while ((m4 = re3.exec(one))) { const v = m4[2].trim().replace(/^["'`]+|["'`]+$/g, '').replace(/[,;.]+$/, '').trim(); if (v) parts[parseInt(m4[1], 10)] = v; } }
                if (!Object.keys(parts).length) { String(clean).split('\n').forEach((l) => { const m = l.match(/^\s*(\d+)\s*[:.)]\s*(.+)$/); if (m) parts[parseInt(m[1], 10)] = m[2].trim(); }); }
                let filled = 0;
                (typeInfo.dropdowns || []).forEach((d) => { const v = parts[d.idx]; if (v && setNativeSelect(d.el || d.selectEl, v)) filled++; });
                log('🧩 apply cloze/matching:', filled, '/', (typeInfo.dropdowns || []).length, 'dropdown terisi');
                return filled > 0;
            }
            if (typeInfo.type === 'select') return setNativeSelect(typeInfo.selectEl, clean);
            if (typeInfo.type === 'radio' || typeInfo.type === 'div' || typeInfo.type === 'unknown') {
                // 🐛 v2.7.5: soal MULTI-JAWaban (multi=true) → klik SEMUA huruf yang disebut AI,
                //    bukan cuma yang pertama! (kasus 14/20: benar = A+B+C tapi cuma 1 keklik)
                const letterMatch = clean.match(/^([a-hA-H])([\.\)\:\s]|$)/); const targetLetter = letterMatch ? letterMatch[1].toLowerCase() : null; const cleanText = clean.toLowerCase().replace(/^[a-h][\.\)]\s*/i, '').trim();
                if (typeInfo.multi) {
                    let letters = ((clean.split('\n')[0] || '').match(/[a-hA-H](?=[.\)\,\s]|$)/g) || []).map(l => l.toLowerCase()); if (!letters.length) letters = (clean.match(/[a-hA-H](?=[.\)\,\s]|$)/g) || []).map(l => l.toLowerCase());   // 🩹 v2.7.6: baris 1 dulu (huruf jawaban) → penjelasan gak nyemprot
                    const valid = new Set(opts.map(o => o.letter.toLowerCase()));
                    const uniqLetters = [...new Set(letters)].filter(l => valid.has(l)).slice(0, opts.length);   // 🩹 v2.7.6: buang huruf gak ada di opsi + cap jumlah
                    if (uniqLetters.length > 1) {
                        // 🩹 v2.7.6: radio ASLI satu grup saling uncheck (klik ke-2 matiin ke-1,
                        //    last-click wins) → lepas atribut name SEMENTARA pas klik semua,
                        //    balikin habis itu → semua opsi tetap terpilih bersamaan.
                        const stripped = [];
                        opts.forEach(o => { if (o.input && o.input.tagName === 'INPUT' && o.input.name) { stripped.push([o.input, o.input.name]); o.input.removeAttribute('name'); } });
                        let clicked = 0;
                        opts.forEach(o => { if (uniqLetters.includes(o.letter.toLowerCase())) { clickOption(o); clicked++; } });
                        stripped.forEach(pr => pr[0].setAttribute('name', pr[1]));
                        if (clicked > 0) { log('✅ multi-jawaban: ' + clicked + ' opsi diklik (' + uniqLetters.join(', ') + ')'); return true; }
                    }
                }
                let best = null, bestScore = 0; opts.forEach(o => { let sc = 0; const ct = (o.text || '').toLowerCase().trim(); if (ct === cleanText) sc = 100; else if (ct.includes(cleanText) || cleanText.includes(ct)) sc = Math.min(ct.length, cleanText.length) / Math.max(ct.length, cleanText.length) * 100; if (targetLetter && o.letter.toLowerCase() === targetLetter) sc = Math.max(sc, 95); if (sc > bestScore) { bestScore = sc; best = o; } });
                if (best && bestScore >= CONFIG.MIN_APPLY_SCORE) { clickOption(best); return true; } return false;
            }
            if (typeInfo.type === 'text') { if (!typeInfo.inputEl) return false; typeInfo.inputEl.value = clean.replace(/^["'`]+|["'`]+$/g, '').trim(); typeInfo.inputEl.dispatchEvent(new Event('input', { bubbles: true })); typeInfo.inputEl.dispatchEvent(new Event('change', { bubbles: true })); return true; }
            if (typeInfo.type === 'textarea') { if (!typeInfo.inputEl) return false; typeInfo.inputEl.value = clean; typeInfo.inputEl.dispatchEvent(new Event('input', { bubbles: true })); typeInfo.inputEl.dispatchEvent(new Event('change', { bubbles: true })); return true; }
        } catch (e) { log('❌ Apply error:', e); }
        return false;
    }

    /* =========================================================================
       MARKS
       ========================================================================= */
    function addMark(root, type) { if (!CONFIG.SHOW_MARKS) { log('📍 mark (tidak ditampilkan):', type); return; } root.querySelectorAll('.msb-mark').forEach(m => m.remove()); const mark = document.createElement('span'); mark.className = `msb-mark ${type}`; mark.textContent = type === 'ok' ? '✓' : type === 'warn' ? '⚠' : type === 'img' ? '👁' : '✗'; const el = getQuestionTextEl(root); el.appendChild(mark); }
    function clearMarksOnly() { document.querySelectorAll('.msb-mark').forEach(m => m.remove()); }

    /* =========================================================================
       UI / WIDGET
       ========================================================================= */
    function build() {
        if (ballHidden()) return;   // 👈 mode hidden: JANGAN bangun bola di manapun (termasuk pas init/refresh)
        const root = document.body || document.documentElement; if (!root) return; if (document.getElementById('msb-container')) return;
        const container = document.createElement('div'); container.id = 'msb-container';
        const btnAnswer = document.createElement('button'); btnAnswer.id = 'msb-btn-answer'; btnAnswer.className = 'msb-btn'; btnAnswer.title = 'Jawab semua soal (Groq)'; { const bd = document.createElement('span'); bd.id = 'msb-badge'; bd.className = 'hidden'; bd.textContent = '0'; btnAnswer.appendChild(bd); }   // 🛡️ Trusted Types-safe (v2.5.2, gak pake innerHTML)
        btnAnswer.addEventListener('click', async () => { if (container.dataset.dragged === '1') { container.dataset.dragged = '0'; return; } await runAll(); });
        const btnUndo = document.createElement('button'); btnUndo.id = 'msb-btn-undo'; btnUndo.className = 'msb-btn'; btnUndo.title = 'Hapus semua jawaban (undo)'; btnUndo.textContent = '↺';   // 🛡️ Trusted Types-safe
        btnUndo.addEventListener('click', () => { if (container.dataset.dragged === '1') { container.dataset.dragged = '0'; return; } undoAll(); });
        const btnShot = document.createElement('button'); btnShot.id = 'msb-btn-shot'; btnShot.className = 'msb-btn'; btnShot.title = '📊 Polling AI — abcd kebaca, terbanyak menang (screenshot pindah ke popup)'; btnShot.textContent = '📊';   // 📊 v3.8.0: tombol foto gak guna → polling AI (Trusted Types-safe)
        btnShot.addEventListener('click', () => { if (container.dataset.dragged === '1') { container.dataset.dragged = '0'; return; } runPolling(); });
        container.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });   // right-click di bola = jangan nembus ke anti-right-click site
        container.appendChild(btnAnswer); container.appendChild(btnShot); container.appendChild(btnUndo); root.appendChild(container); makeDraggable(container); restorePos(container); updateBadge();
    }
    let noQuizStreak = 0;
    function ensureWidget() {
        if (!document.body) return;
        // 🙈 mode disembunyikan (tombol C) → bola di-remove & GAK dibangun ulang
        // 🪟 IFRAME GUARD (v2.5.2, extension all_frames): di dalam iframe, bola cuma dibikin
        //    kalau frame itu PUNYA soal (biar gak nongol di iframe iklan/script pihak ketiga).
        const isTop = window === window.top;
        if (ballHidden()) { const eb = document.getElementById('msb-container'); if (eb) eb.remove(); noQuizStreak = 0; return; }
        const probeQuiz = () => {   // 🩹 v3.1.1: deteksi di-cache 5 dtk — dulu ensureWidget (tiap 800ms) re-detect + log terus di iframe quiz
            const now = Date.now();
            if (state.lastProbeBody === document.body && state.lastProbeHas !== undefined && now - state.lastProbeT < 5000) return state.lastProbeHas;
            state.lastProbeT = now; state.lastProbeBody = document.body;
            state.lastProbeHas = detectQuestions().length > 0 || location.search.includes('msb=on');
            return state.lastProbeHas;
        };
        // 👁️ ALWAYS_SHOW = true → bola tampil di SEMUA website (lewati cek soal).
        //    false → perilaku lama: cuma muncul di halaman yang ke-detect ada soal.
        if (!isTop) {   // 🪟 iframe: bola cuma kalau frame ini ada soal (ALWAYS_SHOW gak berlaku di iframe, anti iframe iklan)
            const hasQuiz = probeQuiz();   // 🩹 v3.1.1: TTL probe
            if (!hasQuiz) {
                if (++noQuizStreak >= 8 && Date.now() > protectUntil) { const eb = document.getElementById('msb-container'); if (eb) eb.remove(); }
                return;
            }
            noQuizStreak = 0;
        } else if (!CONFIG.ALWAYS_SHOW) {
            const hasQuiz = probeQuiz();   // 🩹 v3.1.1: TTL probe
            if (!hasQuiz) {
                // 👇 JANGAN langsung hapus! Situs/ekstensi kadang nyembunyiin konten sesaat
                //    (right-click / tombol samping mouse / animasi) → deteksi kosong kilat-2an.
                //    Baru dihapus kalau 8 cek berurutan (±6 dtk) kosong DAN gak lagi di-window proteksi klik.
                if (++noQuizStreak >= 8 && Date.now() > protectUntil) { const eb = document.getElementById('msb-container'); if (eb) eb.remove(); }
                return;
            }
            noQuizStreak = 0;
        }
        if (state.lastBody !== document.body) { state.lastBody = document.body; setTimeout(() => { injectStyles(); build(); attachBodyObserver(); }, 100); return; }
        if (!document.getElementById('msb-container')) { injectStyles(); build(); } if (!document.getElementById('msb-styles')) injectStyles();
    }
    function attachBodyObserver() { if (state.domObserver) state.domObserver.disconnect(); if (!document.body) return; state.domObserver = new MutationObserver((mutations) => { for (const m of mutations) { for (const node of m.removedNodes) { if (node.id === 'msb-container' || (node.querySelector && node.querySelector('#msb-container'))) { setTimeout(ensureWidget, 100); return; } } } }); state.domObserver.observe(document.body, { childList: true, subtree: true }); }
    function setupWatchdog() {
        if (state.watchdogTimer) clearInterval(state.watchdogTimer); state.watchdogTimer = setInterval(ensureWidget, 800);
        const rootObserver = new MutationObserver(() => { if (document.body && state.lastBody !== document.body) ensureWidget(); }); rootObserver.observe(document.documentElement, { childList: true, subtree: false }); attachBodyObserver();
        // 🖱️ klik spesial (capture-phase: tetap kedengar walau situs stopPropagation)
        //    → right-click (contextmenu) · middle (1) · tombol samping Back/Forward (3/4)
        const specialClick = (e) => { if (e.button === 1 || e.button === 3 || e.button === 4) protectBall(); };
        document.addEventListener('contextmenu', (e) => { protectBall(); }, true);
        document.addEventListener('mousedown', specialClick, true);
        document.addEventListener('mouseup', specialClick, true);
        document.addEventListener('auxclick', specialClick, true);
        window.addEventListener('pageshow', () => setTimeout(ensureWidget, 100));
        // 🖥️ FULLSCREEN FIX (v2.5.4): pas game Quizizz/Wayground mulai, app-nya fullscreen
        //    → elemen di luar subtree fullscreen GAK dirender browser → bola "ilang".
        //    Solusi: pindahin bola ke dalam elemen fullscreen, balikin pas keluar.
        const fsReposition = () => {
            if (ballHidden()) { const b = document.getElementById('msb-container'); if (b) b.remove(); return; }   // 🐛 v2.7.4: mode hidden dihormati di fullscreen
            const fs = document.fullscreenElement || document.webkitFullscreenElement || null;
            const ball = document.getElementById('msb-container');
            if (!ball) { setTimeout(ensureWidget, 150); setTimeout(fsReposition, 500); return; }   // kehapus saat transisi → bangun ulang lalu coba lagi
            try {
                if (fs && ball.parentElement !== fs && !fs.contains(ball)) fs.appendChild(ball);          // masuk fullscreen → ikut di dalam
                else if (!fs && ball.parentElement !== document.body && document.body) document.body.appendChild(ball);   // keluar → balik ke body
            } catch (e) {}
            setTimeout(() => { const b = document.getElementById('msb-container'); if (fs && b && !fs.contains(b)) { try { fs.appendChild(b); } catch (e) {} } }, 1200);   // re-check: React kadang ngapus ulang
        };
        document.addEventListener('fullscreenchange', fsReposition);
        document.addEventListener('webkitfullscreenchange', fsReposition);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(ensureWidget, 100); });
        window.addEventListener('hashchange', () => setTimeout(ensureWidget, 100));
        window.addEventListener('popstate', () => { protectBall(); setTimeout(ensureWidget, 100); });   // Back/Forward via keyboard/spa juga diproteksi
        window.addEventListener('keydown', (e) => {
            if (e.altKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); toggleBall(); return; }
            const t = e.target;
            const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
            // ⌨️ v3.4.0 hotkey ala computer-use (permintaan user): tekan X = GUI
            // muncul, tekan X lagi = gak muncul (toggle); tekan C = BERENTI di
            // tengah run. Ctrl/Cmd+X/C & ngetik 'x'/'c' di input TIDAK ke-trigger.
            if ((e.key === 'x' || e.key === 'X') && !e.ctrlKey && !e.metaKey && !e.altKey) {
                protectBall();
                if (!typing) toggleBall();
                return;
            }
            if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey && !e.altKey) {
                if (!typing) requestStop();
            }
        });
    }
    function updateBadge() { const bd = document.getElementById('msb-badge'); if (!bd) return; const n = Object.keys(state.database).filter(k => k.startsWith('q_')).length; if (n > 0) { bd.classList.remove('hidden'); bd.textContent = n > 99 ? '99+' : n; } else bd.classList.add('hidden'); }
    function makeDraggable(el) { let dragging = false, moved = false, sx, sy, ox, oy; el.addEventListener('mousedown', (e) => { dragging = true; moved = false; sx = e.clientX; sy = e.clientY; const r = el.getBoundingClientRect(); ox = r.left; oy = r.top; }); document.addEventListener('mousemove', (e) => { if (!dragging) return; const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true; el.style.left = (ox + dx) + 'px'; el.style.top = (oy + dy) + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto'; }); document.addEventListener('mouseup', () => { if (!dragging) return; dragging = false; if (moved) { el.dataset.dragged = '1'; const r = el.getBoundingClientRect(); localStorage.setItem(CONFIG.POS_KEY, JSON.stringify({ left: r.left, top: r.top })); } }); }
    function restorePos(el) { try { const s = JSON.parse(localStorage.getItem(CONFIG.POS_KEY) || 'null'); if (s) { el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.left = s.left + 'px'; el.style.top = s.top + 'px'; } } catch (e) {} }

    /* ⏹ v3.4.0 requestStop — tombol C ala computer-use (semacam Claude yang bisa
       di-interrupt): run yang lagi jalan berhenti SETELAH soal yang sedang
       diproses selesai (fetch AI gak bisa di-abort aman → stop = flag yang
       dicek di awal tiap soal di runAll & shotAnswer). */
    function requestStop() {
        if (!state.busy) { log('⏹ Gak ada proses yang lagi jalan'); toast('⏹ Gak ada proses jalan', 1200); return; }
        state.stopRequested = true;
        log('⏹ [STOP] tombol C ditekan — berhenti setelah soal yang lagi diproses selesai');
        toast('⏹ Berenti setelah soal ini…', 1500);
    }
    /* Toggle bola via tombol X / Alt+M: sembunyi ↔ muncul (state ke-save).
       Mode hidden = PURE ILANG: bola di-remove dari DOM, semua tanda ✓/✗
       disembunyiin via class html.msb-gone → gak ada treven apapun di layar. */
    function ballHidden() { try { return localStorage.getItem('msb_ball_hidden') === '1'; } catch (e) { return false; } }
    function applyGoneClass() { try { document.documentElement.classList.toggle('msb-gone', ballHidden()); } catch (e) {} }
    function toggleBall() {
        const nowHidden = !ballHidden();   // kalau lagi kelihatan → sembunyikan
        try { localStorage.setItem('msb_ball_hidden', nowHidden ? '1' : '0'); } catch (e) {}
        applyGoneClass();
        log(nowHidden ? '🙈 Bola PURE ILANG (bola + tanda ✓✗ disembunyiin — X lagi buat balikin)' : '👁️ Bola + tanda muncul lagi');
        noQuizStreak = 0; setTimeout(ensureWidget, 50);
    }

    /* PROTEKSI KLIK SPESIAL: right-click / middle-click / tombol samping mouse (3/4)
       → situs anti-copy biasanya nyembunyiin konten sesaat → bola jangan disentuh! */
    let protectUntil = 0;
    function protectBall(ms = 4000) { protectUntil = Date.now() + ms; noQuizStreak = 0; }

    /* =========================================================================
       RUN
       ========================================================================= */
    /* =========================================================================
       🌐 GOOGLE-ONLY SOLVER (v3.0.0) — jawab dari hasil search TANPA api key.
       Fase 1: 1 query (teks soal) → kalau tepat 1 opsi muncul di hasil → jawab.
       Fase 2 ("prompt masing2"): tiap opsi punya query sendiri (kata-penting
       soal + teks opsi) → skor = kepadatan kata SOAL di judul/snippet hasil.
       Margin tipis / skor lemah → gak dijawab (biar gak ngawur).
       Math murni & opsi gambar → null (butuh AI; google gak bisa ngitung).
       ========================================================================= */
    /* 🧮 LOCAL MATH (v3.1.3): solver persamaan/pertidaksamaan linier 1 variabel —
       deterministik, TANPA AI & tanpa network. Motivasi: log user 9/10 — no.1 salah
       karena snippet "soal kembar" (2x+3 < 7 → x < 2) lebih banyak muncul di hasil
       Google ketimbang jawaban bener. Kelas soal ini bisa dihitung PERSIS di browser.
       Hanya jawab kalau: teks berisi TEPAT 1 tanda perbandingan, kedua ruas bisa
       di-parse bersih sebagai linier x, dan hasil PERSIS cocok dgn satu opsi.
       Selain itu → null (lanjut search/AI seperti biasa). */
    function mflat(t) { return String(t).replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/\s+/g, ''); }   // 🧮 v3.1.8: normalisasi buat pencocokan persis
    function fmtNum(n) { const r = Math.round(n * 10000) / 10000; return String(r); }
    function tryLocalMathCompound(tokens, cmpIdx, opts, log) {
        try {   // bentuk: A cmp1 x cmp2 C (tengah = x saja, A & C konstanta) — "-2 ≤ x < 2"
            const i1 = cmpIdx[0], i2 = cmpIdx[1];
            const mid = tokens.slice(i1 + 1, i2);
            if (mid.length !== 1 || !/^[xX]$/.test(mid[0])) return null;
            const num = (ts, fromLeft) => {   // nilai konstanta dari run token math (tanpa x) — 🩹 v3.1.8: run urutan ASLI → '-2' gak kebalik jadi +2
                const scan = fromLeft ? ts.slice().reverse() : ts.slice();
                const arr0 = [];
                for (const t of scan) { if (/^\d+\.?\d*$/.test(t) || t === '+' || t === '-' || t === '*') arr0.push(t); else break; }
                const arr = fromLeft ? arr0.reverse() : arr0;
                let sign = 1, pend = null; const kTerms = [];   // 🩹 v3.1.8: semantik term ('-2' → -2, '-1 + 3' → +2)
                for (const t of arr) {
                    if (t === '+' || t === '-') { if (pend !== null) { kTerms.push(sign * pend); pend = null; } sign = t === '-' ? -1 : 1; }
                    else if (t === '*') { continue; }
                    else if (/^\d+\.?\d*$/.test(t)) { pend = parseFloat(t); }
                    else return null;
                }
                if (pend !== null) kTerms.push(sign * pend);
                return kTerms.reduce((a, b) => a + b, 0);
            };
            const kA = num(tokens.slice(0, i1), true), kC = num(tokens.slice(i2 + 1), false);
            if (kA === null || kC === null || kA > kC) return null;
            const c1 = tokens[i1], c2 = tokens[i2];
            const flip = (o) => o === '<' ? '>' : o === '>' ? '<' : o === '<=' ? '>=' : '<=';
            const bound = `${fmtNum(kA)} ${c1} x ${c2} ${fmtNum(kC)}`;   // format standar: -2 <= x < 2
            const xfirst = `x ${flip(c1)} ${fmtNum(kA)} dan x ${c2} ${fmtNum(kC)}`;
            const hits = [];
            for (const o of opts) { const f = mflat(o.text); if (f === mflat(bound) || f === mflat(xfirst)) hits.push(o); }
            if (hits.length === 1) { log('🧮 [LocalMath] compound: ' + bound + ' — persis opsi ' + hits[0].letter.toUpperCase()); return { answer: hits[0].letter, confidence: 92, model: 'msb-math-local', searches: 0 }; }
            return null;
        } catch (e) { return null; }
    }

    function tryLocalMath(content, opts) {
        try {
            const dec2 = (t) => t.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
            let txt = dec2(content.text || '');
            if (/√|\^|[²³⁴]|(?:[^a-z]|^)[yz](?:[^a-z]|$)/i.test(txt)) return null;   // akar/pangkat/variabel lain → bukan linier sederhana
            txt = txt.replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[×·]/g, '*').replace(/−/g, '-');
            const tokens = txt.match(/[a-zA-Z]+|\d+\.?\d*|[<>]=?|[=]|[+\-*]|\S/g) || [];
            const cmpIdx = [];
            tokens.forEach((t, i) => { if (/^(>=|<=|>|<|=)$/.test(t)) cmpIdx.push(i); });
            if (cmpIdx.length === 2) return tryLocalMathCompound(tokens, cmpIdx, opts, log);   // 🧮 v3.1.8: compound (a < x ≤ b) dihitung lokal — dulu di-skip → search malah salah tanda (No.10 kuis user)
            if (cmpIdx.length !== 1) return null;   // tanpa tanda perbandingan / compound lebih dari 2 → skip
            const ci = cmpIdx[0], opRaw = tokens[ci];
            const setM = (opts || []).filter((o) => /^\s*\{.*\}\s*$/.test(String(o.text || '')));   // 🧮 v3.1.8: opsi berbentuk himpunan
            const flat = (t) => mflat(t);
            const okTok = (t) => /^\d+\.?\d*$/.test(t) || /^[xX]$/.test(t) || /^[+\-*]$/.test(t);
            const side = (ts, fromLeft) => {   // kiri: trailing run token math; kanan: leading run (buang kata "adalah"/"untuk" dll) — 🩹 v3.1.8: run diurutkan ASLI lalu di-parse natural → '-2x + 4' & minus-depan gak kebalik lagi
                const scan = fromLeft ? ts.slice().reverse() : ts.slice();
                const run = [];
                for (const t of scan) { if (okTok(t)) run.push(t); else break; }
                if (fromLeft) run.reverse();
                if (!run.length) return null;
                let c = 0, sign = 1, pend = null, sawX = false; const kTerms = [];   // 🩹 v3.1.8: semantik term — operator BINER reset tanda absolut ('-2x + 4' → c=-2, k=+4)
                for (const t of run) {
                    if (t === '+' || t === '-') { if (pend !== null) { kTerms.push(sign * pend); pend = null; } sign = t === '-' ? -1 : 1; }
                    else if (t === '*') { continue; }   // pending number menunggu 'x' ("2*x")
                    else if (/^\d+\.?\d*$/.test(t)) { pend = parseFloat(t); }
                    else if (/^[xX]$/.test(t)) { c += sign * (pend !== null ? pend : 1); sawX = true; pend = null; }
                    else return null;
                }
                if (pend !== null) kTerms.push(sign * pend);
                const k = kTerms.reduce((a, b) => a + b, 0);
                return { c, k, sawX };
            };
            const L = side(tokens.slice(0, ci), true), R = side(tokens.slice(ci + 1), false);
            if (!L || !R || (!L.sawX && !R.sawX)) return null;
            const cd = L.c - R.c; if (Math.abs(cd) < 1e-12) return null;
            const val = (R.k - L.k) / cd;
            let op = opRaw;
            if (cd < 0 && /^[<>]/.test(op)) op = op === '>' ? '<' : op === '<' ? '>' : op === '>=' ? '<=' : '>=';   // kali negatif → tanda berbalik (🩹 v3.1.8: >= dan <= ikut dibalik — dulu cuma > <, -2x + 4 ≥ 8 jadi x > -2 SALAH)
            const v = Math.round(val * 10000) / 10000;
            if ((opRaw === '<' || opRaw === '<=') && setM.length >= Math.max(2, opts.length - 1)) {   // 🧮 v3.1.8: himpunan enumerasi ("x bilangan asli dan x < 4" → {1, 2, 3}) — dulu search salah pilih (No.5)
                const consM = txt.match(/bilangan\s+(asli|bulat|cacah|ganjil|genap|prima)/i);
                if (consM) {
                    const d = consM[1].toLowerCase();
                    const seq = d === 'prima' ? [2, 3, 5, 7, 11, 13, 17, 19, 23] : d === 'ganjil' ? [1, 3, 5, 7, 9, 11, 13, 15] : d === 'genap' ? [2, 4, 6, 8, 10, 12, 14, 16] : d === 'cacah' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
                    const nIn = seq.filter((n) => opRaw === '<' ? n < v : n <= v);
                    if (nIn.length) {
                        const target = '{' + nIn.join(',') + '}';
                        const hits = opts.filter((o) => flat(o.text) === target);
                        if (hits.length === 1) { log('🧮 [LocalMath] himpunan: x ' + opRaw + ' ' + v + ', ' + d + ' → ' + target + ' — persis opsi ' + hits[0].letter.toUpperCase()); return { answer: hits[0].letter, confidence: 92, model: 'msb-math-local', searches: 0 }; }
                    }
                }
            }
            const res = 'x ' + op + ' ' + String(v);
            const nrm = (t) => String(t).replace(/>=/g, '≥').replace(/<=/g, '≤').replace(/\s+/g, '').toLowerCase();
            const resN = nrm(res);
            const matches = opts.filter(o => { const on = nrm(o.text); return on && (on === resN || (resN.length >= 4 && (resN.endsWith(on) || on.endsWith(resN)))); });
            let pick = null;
            if (matches.length === 1) pick = matches[0];
            else if (opRaw === '=' && !matches.length) { const vm = opts.filter(o => nrm(o.text) === String(v)); if (vm.length === 1) pick = vm[0]; }   // "2x = 6" → opsi "3" polos
            if (!pick) return null;
            log('🧮 [LocalMath] dihitung lokal: ' + res + ' — persis opsi ' + pick.letter.toUpperCase() + ' (tanpa AI/search, selalu benar)');
            return { answer: pick.letter, confidence: 92, model: 'msb-math-local', searches: 0 };
        } catch (e) { return null; }
    }

    async function solveBySearch(content) {
        const dec = (t) => t.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');   // 🩹 v3.0.1: &gt; &lt; di DOM situs → decode dulu
        const txt = dec(content.text || '');
        const preOpts = (content.options || []).map(o => ({ letter: o.letter, text: dec(o.text || '') })).filter(o => o.text && o.text.length >= 1).slice(0, 6);
        const isMulti = !!(content.typeInfo && (content.typeInfo.multi || content.typeInfo.type === 'checkbox'));   // 🩹 v3.1.8: checkbox selalu multi (dideklarasi awal — dipakai hook duck.ai)
        const isCloze = !!(content.typeInfo && (content.typeInfo.type === 'cloze' || content.typeInfo.type === 'matching'));   // 🧩 v3.2.2
        const noKeyS = !CONFIG.GROQ_API_KEY && !(typeof geminiKeys === 'function' && geminiKeys().length) && !CONFIG.OPENROUTER_API_KEY && !CONFIG.CEREBRAS_API_KEY && !CONFIG.GITHUB_TOKEN && !(typeof localAIReady === 'function' && localAIReady());   // 🖼️ v3.2.3
        const lm = (!isCloze) && tryLocalMath(content, preOpts); if (lm) return lm;   // 🧮 v3.1.3: linier sederhana dijawab deterministik dulu (murah & selalu benar)
        let daMulti = null; let daSingle = null; let rSearch = null;   // 🤝 v3.2.1 ENSEMBLE + 🤝 v3.5.0 KONSENSUS: jawaban AI keyless WAJIB dicek dulu
        if (!content.__verify && !(content.images || []).length) {
            /* 🤝 v3.5.0 KONSENSUS AI (permintaan user: "AI yang paling cepet jangan
               langsung jawab, check dulu minimal sama 2 AI setuju"):
               - kandidat tercepat (DuckAI → LLM7 → Pollinations) di-CROSS-CHECK ke
                 AI LAIN di pool gratis SEBELUM dipakai;
               - minimal 2 AI sepakat (jawaban dinormalisasi sama; multi-huruf
                 di-sort biar "a,c"="c,a") → SAH jawab: conf 80, kalau 3 AI semua
                 sepakat → conf 85 → langsung return (search gak perlu — hemat waktu);
               - beda pendapat semua / cuma 1 AI yang jawab → kandidat DIBUANG
                 (dulu: langsung dipakai = biang "ngawur") → search yang mutusin;
                 ensemble: AI×search sepakat tetap sah (2 sumber independen),
                 kandidat solo tanpa bukti search → DITOLAK. */
            const KEYLESS = [
                { n: 'DuckAI', f: askAIDuckAI },
                { n: 'LLM7', f: askAILLM7 },
                { n: 'Pollinations', f: askAIPollinations }
            ];
            const consKey = (a) => { const s = String(Array.isArray(a) ? a.join(',') : (a == null ? '' : a)).toLowerCase().replace(/[,;]/g, ' ').replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim(); return /^[a-h]( [a-h])*$/.test(s) ? s.split(' ').sort().join(',') : s; };
            const votes = [];
            const topGroup = () => { const g = {}; let best = null; for (const v of votes) { g[v.k] = g[v.k] || []; g[v.k].push(v); if (!best || g[v.k].length > best.length) best = g[v.k]; } return best; };
            for (const a of KEYLESS) {
                let r = null; try { r = await a.f(content); } catch (e) {}
                if (!r || !r.answer || r.error) continue;
                if (!isMulti) daSingle = { ...r, searches: 0, trust: r.trust || 'solo' }; else daMulti = Array.isArray(r.answer) ? r.answer.slice() : String(r.answer).split(/[,\s]+/).filter((l) => /^[a-h]$/i.test(l)).map((l) => l.toLowerCase());
                log('🤝 [Konsensus] kandidat ' + a.n + ':', String(Array.isArray(r.answer) ? r.answer.join(',') : r.answer).toUpperCase().substring(0, 30), '→ dicek dulu ke AI lain (jangan langsung jawab)');
                votes.push({ ans: r.answer, by: a.n, k: consKey(r.answer) });
                for (const b of KEYLESS) {   // cross-check: AI LAIN dulu → berhenti begitu ada 2 sepakat (hemat kuota & waktu)
                    if (b.n === a.n) continue;
                    let rv = null; try { rv = await b.f(content); } catch (e) {}
                    if (!rv || !rv.answer || rv.error) { log('🤝 [Konsensus]', b.n, 'gak bisa jawab (mati/limit)'); continue; }
                    votes.push({ ans: rv.answer, by: b.n, k: consKey(rv.answer) });
                    const tgx = topGroup();
                    if (tgx && tgx.length >= 2) break;
                }
                break;   // kandidat = AI tercepat yang berhasil jawab (urutan chain lama)
            }
            const tg = topGroup();
            if (tg && tg.length >= 2) {
                const ans = tg[0].ans, conf = tg.length >= 3 ? 85 : 80;
                log('🤝 [Konsensus] ' + tg.length + ' AI SEPAKAT (' + tg.map(v => v.by).join(' + ') + '):', String(Array.isArray(ans) ? ans.join(',') : ans).toUpperCase().substring(0, 30), '→ SAH (conf ' + conf + ')' + (tg.length >= 3 ? ' — SEMUA ✓' : ' — minimal 2 ✓'));
                if (isMulti) return { answer: Array.isArray(ans) ? ans.slice() : String(ans).split(/[,\s]+/).filter((l) => /^[a-h]$/i.test(l)).map((l) => l.toLowerCase()), confidence: conf, model: 'msb-consensus' + tg.length, searches: 0 };
                return { answer: ans, confidence: conf, model: 'msb-consensus' + tg.length, searches: 0 };
            }
            if (votes.length > 1) log('🤝 [Konsensus] GAGAL — AI beda pendapat semua (' + votes.map(v => v.by + '=' + String(Array.isArray(v.ans) ? v.ans.join('') : v.ans).toUpperCase().substring(0, 6)).join(', ') + ') → kandidat DIBUANG, search yang mutusin');
            else if (votes.length === 1) log('🤝 [Konsensus] cuma 1 AI jawab (' + votes[0].by + ') — gak ada yang nyekong → kandidat DIBUANG (jangan langsung jawab)');
        }

        if (isCloze) { if (daSingle && /^msb-consensus/.test(String(daSingle.model || ''))) { log('🧩 [Cloze] konsensus AI utk semua dropdown (search per-blank gak akurat):'); return daSingle; } if (daSingle) log('🧩 [Cloze] kandidat cuma 1 AI (gak ke-konfirmasi) → DITOLAK (konsensus v3.5.0) → fallback ⚠'); return null; }   // 🧩 v3.2.2 + 🤝 v3.5.0: cloze = AI-only TAPI wajib konsensus 2 AI
        if (CONFIG.MATH_RE.test(txt) && !/himpunan|irisan|gabungan|kulumbuhan|union/i.test(txt)) return null;
        const fileWords = (src) => { try { const f = decodeURIComponent((new URL(src, location.href).pathname.split('/').pop() || '')); return f.replace(/\.[a-z0-9]{2,5}$/i, '').split(/[^a-zA-Z0-9]+/).filter(w => w.length >= 3 && !/^(img|image|images|soal|gambar|photo|foto|download|thumb|thumbnail|media|asset|assets|question|quiz|no|opt|opsi)$/i.test(w)).slice(0, 5); } catch (e) { return []; } };   // 🖼️ v3.1.0: kata bermakna dari nama file gambar
        let opts = (content.options || []).filter(o => (o.text && o.text.length >= 2) || o.imageSrc).slice(0, 6);   // 🖼️ v3.1.0: opsi GAMBAR ikut (Quizizz/Moodle opsi berupa gambar)
        opts.forEach(o => { o.text = dec(o.text); });
        opts.forEach(o => { if ((!o.text || o.text.trim().length < 2) && o.imageSrc) { const fw = fileWords(o.imageSrc); if (fw.length) o.text = fw.join(' '); } });   // 🖼️ v3.1.0: opsi gambar tanpa teks → pakai kata dari nama file/alt-nya buat query & skor
        if (opts.length < 2) return null;
        const kept = txt.split('\n').filter(l => !CONFIG.MULTI_HINT.test(l));
        let q0 = (kept.length ? kept.join(' ') : txt).replace(/\.{2,}/g, '').trim();
        for (const o of opts) { const t = o.text.trim(); if (t.length >= 2) q0 = q0.split(t).join(' '); }   // 🩹 v3.0.1: teks opsi yang nempel di teks soal ("…adalah jawaban. Ax > 2Bx < 2…") dibuang dari query
        q0 = q0.replace(/(?:^|\s)[A-Ha-h](?=\s|$)/g, ' ').replace(/\s*(?:jawaban|answer)\s*\.?\s*$/i, ' ').replace(/\s+/g, ' ').trim();   // 🩹 v3.0.1: sisa huruf opsi + kata "jawaban" ikut kebuang
        let qBase = cleanMoodleNoise(q0).substring(0, 180);   // 🩹 kalau SEMUA baris kefilter ("Pilih semua planet…" 1 baris) → pakai teks asli
        if (qBase.length < 12 && (content.images || []).length) {   // 🖼️ v3.1.0: soal gambar — teks pendek/kosong → pakai alt + kata dari nama file gambar soal
            const imTok = (content.images || []).map(im => (((im.alt || '') + ' ' + fileWords(im.src || '').join(' ')).trim())).filter(Boolean);
            if (imTok.length) qBase = cleanMoodleNoise(imTok.join(' ')).substring(0, 180);
        }
        if (qBase.length < 12) { log('🖼️ [GoogleOnly] soal gambar murni tanpa teks/alt — butuh AI vision (isi key di popup buat soal ini)'); return null; }
        const norm = (s) => s.toLowerCase().replace(/[^a-z0-9\u00C0-\u024F\u4E00-\u9FFF\s]/gi, ' ').replace(/\s+/g, ' ').trim();
        const STOP = new Set('yang dari adalah ada dan atau untuk dengan ini itu merupakan soal dalam oleh pada jika maka karena tidak bukan juga akan telah sudah pernah semua setiap berapakah manakah berikan sebutkan jelaskan disebut sebagai nomor the of and or is are what which for with that this from was were has have'.split(' '));
        const qWords = norm(qBase).split(' ').filter(w => w.length >= 3 && !STOP.has(w));
        log('🌐 [GoogleOnly] mulai (tanpa api key):', qBase.substring(0, 70));
        const scores = {}; let searchCount = 0, emptyCount = 0;

        // FASE 1 — 1 query: teks soal doang
        const r1 = await bridgeSearch(qBase); searchCount++;
        const res1 = r1 && r1.src && r1.src !== 'none' ? parseSearchResults(r1.html, r1.src) : [];
        if (res1.length) {
            const raw1 = res1.join('\n');
            const evRe = (t) => { const e = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*').trim(); return e.length < 2 ? null : new RegExp(e, 'gi'); };   // 🌐 peka tanda: 'x > 2' ≠ 'x < 2' (norm dulu ngebuang > < → padahal ITU inti soal math)
            let bestO = null, bestN = 0, ties = 0;
            for (const o of opts) { const re = evRe(o.text); if (!re) continue; const n = Math.min((raw1.match(re) || []).length, 5); if (n > bestN) { bestN = n; bestO = o; ties = 0; } else if (n === bestN && n > 0) ties++; }
            if (bestO && bestN > 0 && ties === 0 && !isMulti) {
                log('🌐 [GoogleOnly] fase-1 EVIDENCE: opsi', bestO.letter.toUpperCase(), 'muncul', bestN, 'x persis di hasil search');
                rSearch = { answer: bestO.letter, confidence: 85, model: 'google-only-f1', searches: searchCount };
            }
            const body = norm(raw1);
            for (const o of opts) { const ot = norm(o.text); scores[o.letter] = ot.length >= 3 && body.includes(ot.substring(0, Math.min(60, ot.length))) ? 2 : 0; }
            const best = Math.max.apply(null, opts.map(o => scores[o.letter] || 0));
            const winners = opts.filter(o => scores[o.letter] === best && best > 0);
            if (winners.length === 1 && !isMulti) {
                log('🌐 [GoogleOnly] fase-1: opsi', winners[0].letter.toUpperCase(), 'muncul di hasil search');
                rSearch = { answer: winners[0].letter, confidence: 85, model: 'google-only-f1', searches: searchCount };
            }
        }
        // FASE 2 — tiap opsi query sendiri (skip kalau fase-1 udah unik / soal gambar keyless)
        if (!rSearch && !(noKeyS && (content.images || []).length && !opts.some((o) => o.imageSrc))) {   // 🖼️ v3.2.3: gambar soal + tanpa key + opsi teks → fase-2 PERCUMA (search gak bisa baca gambar) → skip 5-6 search + pacing = 'jadi lama' hilang
        log('🌐 [GoogleOnly]' + (res1.length ? ' fase-1 ambigu (' + res1.length + ' hasil) →' : ' fase-1 KOSONG (halaman hasil gak ke-parse / engine diblok) →') + ' fase-2 per-opsi (' + opts.length + ' query)');
        for (const o of opts) {
            const optWords = norm(o.text).split(' ').filter(w => w.length >= 2).slice(0, 12);
            const oq = (qWords.join(' ') + ' ' + optWords.join(' ')).trim().substring(0, 200);
            const r = await bridgeSearch(oq); searchCount++;
            await sleep(500 + Math.floor(Math.random() * 400));   // 🌐 v3.1.4: pacing acak anti-throttle (pola mesin = diblok)
            const res = r && r.src && r.src !== 'none' ? parseSearchResults(r.html, r.src) : [];
            if (!res.length) { emptyCount++; continue; }
            const body = norm(res.join('\n'));
            const optText = norm(o.text);
            let sc = 0;
            for (const w of qWords) { if (optText.includes(w)) continue; const occ = body.split(w).length - 1; if (occ) sc += 2 * Math.min(occ, 4); }   // 🌐 makin banyak kata soal muncul = makin relevan (cap 4/kata)
            scores[o.letter] = (scores[o.letter] || 0) + sc;
        }
        }   // 🤝 v3.2.1: akhir skip fase-2
        const sorted = opts.slice().sort((a, b) => (scores[b.letter] || 0) - (scores[a.letter] || 0));
        const top = sorted[0], second = sorted[1];
        const tS = scores[top.letter] || 0, sS = scores[second ? second.letter : '_'] || 0;
        if (isMulti) {
            let picks = opts.filter(o => (scores[o.letter] || 0) >= 2).map(o => o.letter);
            if (daMulti && daMulti.length) picks = [...new Set([...daMulti, ...picks])].filter((l) => opts.some((o) => o.letter === l));   // 🤝 v3.1.8: UNION duck.ai ∪ search — multi gak lengkap = pasti salah → union max recall (No.13/14 kuis user)
            if (!picks.length) { const bs = opts.slice().sort((x, y) => (scores[y.letter] || 0) - (scores[x.letter] || 0))[0]; if ((scores[bs.letter] || 0) >= 1) picks = [bs.letter]; }   // 🌐 v3.1.0: berani (user: "jangan takut ngawur") — minimal opsi teratas ikut
            if (!picks.length) { log('🌐 [GoogleOnly] multi: nol bukti di semua opsi'); return null; }
            log('🌐 [GoogleOnly] multi pilih:', picks.join(', ').toUpperCase());
            return { answer: picks, confidence: 55, model: 'google-only-multi', searches: searchCount };
        }
        if (!rSearch) {
            if (tS < 2) { log('🌐 [GoogleOnly] nol bukti (skor ' + tS + ' vs ' + sS + ')' + (emptyCount === searchCount ? ' — SEMUA search balik kosong: engine diblok/halaman gak ke-parse (coba run lagi — kadang Google ngeblok sesaat)' : ' — gak ada kata soal yang muncul di hasil')); if (!daSingle) return null; }   // 🌐 v3.1.0 berani; 🤝 v3.2.1: kalau ada kandidat DuckAI → lanjut ensemble
            else { const conf = Math.max(45, Math.min(88, 55 + Math.round((tS - sS) * 2))); log('🌐 [GoogleOnly] fase-2 menang:', top.letter.toUpperCase(), '(skor ' + tS + ' vs ' + sS + ', ' + searchCount + ' search)'); rSearch = { answer: top.letter, confidence: conf, model: 'google-only-f2', searches: searchCount }; }
        }
        // 🤝 v3.2.1 ENSEMBLE — DuckAI × search: sepakat = boost; beda = nilai bukti
        if (daSingle) {
            const dL = String(daSingle.answer).toLowerCase().trim();
            if (!rSearch) { log('🤝 [Ensemble] search gak punya bukti & kandidat cuma 1 AI (gak ke-konfirmasi) → DITOLAK (v3.5.0 konsensus: gak jawab sendirian)'); return null; }
            const sL = String(rSearch.answer).toLowerCase().trim();
            if (sL === dL) { log('🤝 [Ensemble] DuckAI & search SEPAKAT →', dL.toUpperCase(), '(confidence 88)'); return { ...daSingle, confidence: 88, searches: searchCount }; }
            const sScore = scores[sL] || 0, dScore = scores[dL] || 0;
            const strong = rSearch.model === 'google-only-f1' || (sScore >= 6 && sScore >= 2 * Math.max(dScore, 1)) || (daSingle.trust === 'low' && sScore >= 2 && sScore > dScore);   // 🟢 v3.2.10: jawaban low-trust (Pollinations gpt-oss-20b) — bukti search secuil 2 poin & unggul doang langsung menang
            log('🤝 [Ensemble] BEDA: AI=' + dL.toUpperCase() + ' vs search=' + sL.toUpperCase() + ' (skor ' + sScore + ' vs ' + dScore + ')' + (strong ? ' → bukti search jauh lebih kuat → pakai search' : ' → kandidat gak ke-konfirmasi AI lain + search lemah → DITOLAK (⚠ fallback)'));
            return strong ? { ...rSearch, searches: searchCount } : null;   // 🤝 v3.5.0: dulu "tetap DuckAI" (jawab sendirian) → sekarang gak sah; AI×search SEPAKAT (di atas) tetap sah = 2 sumber
        }
        return rSearch;
    }

    /* =========================================================================
       🔓 BYPASS-PAGE (v3.3.0) — jawaban dibongkar LANGSUNG dari halaman (TANPA AI):
       1. scanPageLeak: penanda "benar" yang bocor di attempt (feedback immediate,
          marker .correct CBT, hint guru) → dicocokkan ke opsi → wajib TEPAT 1.
       2. harvestReview: halaman REVIEW Moodle (.rightanswer) → jawaban benar
          di-PANEN ke database (blob, bisa berbagi antar perangkat) → attempt
          BERIKUTNYA soal yang sama dijawab INSTAN 100% benar dari cache.
       ========================================================================= */
    function scanPageLeak(root, content) {
        if (!content || !content.typeInfo || !content.options || content.options.length < 2) return null;
        const nrm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
        const opts = content.options;
        // A) penanda correct MENEMPEL pada elemen opsi (CBT bocor: class correct/right di baris opsi)
        const MARKED = '[class*="correct"], [class*="right-answer"], [class*="rightanswer"], [data-correct]';
        const markedEls = Array.from(root.querySelectorAll(MARKED));
        for (const o of opts) {
            const el = o.el || o.input;
            if (!el) continue;
            const hit = markedEls.some((m) => m === el || (m.contains && m.contains(el)) || (el.contains && el.contains(m)));
            if (hit) { log('🔓 [Bypass] penanda correct menempel di opsi', o.letter.toUpperCase(), '(class bocor) → jawab TANPA AI'); return { answer: o.letter, confidence: 96, model: 'msb-page-leak' }; }
        }
        // B) node teks penanda jawaban benar (feedback/hint) → strip prefix → cocokkan ke opsi
        const nodes = Array.from(root.querySelectorAll('.correctanswer, .rightanswer, .correctanswerfull, [class*="rightanswer"], [class*="correct-answer"]'));
        const texts = [];
        nodes.forEach((n) => { const t = String(n.innerText !== undefined ? n.innerText : (n.textContent || '')).trim(); if (t && t.length > 2 && t.length < 400) texts.push(t); });
        for (const raw of texts) {
            let t = raw.replace(/jawaban\s*(yang\s*)?benar|kunci\s*jawaban|correct\s*answer(ing)?|the\s*correct\s*answer\s*is|right\s*answer|jawaban\s*benar\s*adalah\s*/ig, '').replace(/^[;:.\-\s]+|[;:.\-\s]+$/g, '').trim();
            if (!t) continue;
            const lm = t.match(/^([a-hA-H])[\.\)\:\s]\s*(.+)$/);
            if (lm) { const L = lm[1].toLowerCase(); if (opts.some((o) => o.letter === L)) { log('🔓 [Bypass] feedback bocor: huruf', L.toUpperCase(), 'dari "' + raw.substring(0, 50) + '" → jawab TANPA AI'); return { answer: L, confidence: 96, model: 'msb-page-leak' }; } }
            const matches = opts.filter((o) => { const ot = nrm(o.text); return ot && ot.length >= 3 && (ot === nrm(t) || (nrm(t).includes(ot) && ot.length / nrm(t).length > 0.4)); });
            if (matches.length === 1) { log('🔓 [Bypass] feedback bocor: "' + t.substring(0, 50) + '" = opsi', matches[0].letter.toUpperCase(), '→ jawab TANPA AI'); return { answer: matches[0].letter, confidence: 96, model: 'msb-page-leak' }; }
        }
        return null;
    }
    function reviewAnswerText(qEl) {
        const n = qEl.querySelector('.rightanswer, .correctanswer, .correctanswerfull');
        return n ? String(n.innerText !== undefined ? n.innerText : (n.textContent || '')).trim() : '';
    }
    async function harvestReview() {
        const rows = Array.from(document.querySelectorAll('.que, [id^="question-"]'));
        const nrm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9\s]/gi, '').trim();
        const out = [];
        for (const qEl of rows) {
            const qt = qEl.querySelector('.qtext');
            const qText = String((qt ? (qt.innerText !== undefined ? qt.innerText : qt.textContent) : qEl.innerText) || '').replace(/\s+/g, ' ').trim();
            if (qText.length < 12) continue;
            const hash = hashQ(qText);
            let answer = null;
            const raw = reviewAnswerText(qEl);
            const selects = Array.from(qEl.querySelectorAll('select')).filter((sl) => Array.from(sl.options).some((o) => o.textContent.trim() && !isPlaceholderOption(o.textContent)));
            if (selects.length >= 1 && raw) {   // cloze/matching review → parse "1: x 2: y"
                const parts = {}; const one = raw.replace(/jawaban\s*(yang\s*)?benar\s*:|correct\s*answer\s*:|right\s*answer\s*:/ig, ' ').replace(/,?\s*confidence\s*[:\-]\s*\d{0,3}\s*%?/gi, '');
                const re2 = /(\d+)\s*[:.)]\s*([^0-9\n]+?)(?=\s*\d+\s*[:.)]|$)/g; let m; while ((m = re2.exec(one))) { const v = m[2].trim().replace(/^["'`]+|["'`]+$/g, '').trim(); if (v) parts[parseInt(m[1], 10)] = v; }
                if (Object.keys(parts).length) answer = Array.from({ length: Math.max.apply(null, Object.keys(parts).map(Number)) }, (_, k) => (k + 1) + ': ' + (parts[k + 1] || '')).join('\n');
            }
            if (!answer && raw) {   // MC review → strip prefix → cocokkan ke label opsi
                let t = raw.replace(/jawaban\s*(yang\s*)?benar|kunci\s*jawaban|correct\s*answer(ing)?|the\s*correct\s*answer\s*is|right\s*answer|jawaban\s*benar\s*adalah\s*/ig, '').replace(/^[;:.\-\s]+|[;:.\-\s]+$/g, '').trim();
                const lm = t.match(/^([a-hA-H])[\.\)\:\s]\s*(.+)$/);
                const inputs = Array.from(qEl.querySelectorAll('input[type="radio"], input[type="checkbox"]'));
                let letters = inputs.map((inp) => getLabelText(inp, qEl).trim()).filter(Boolean);
                if (!letters.length) letters = Array.from(qEl.querySelectorAll('.answer label')).map((lb) => String(lb.innerText !== undefined ? lb.innerText : lb.textContent || '').replace(/\s+/g, ' ').replace(/^\s*[a-hA-H][.)]\s*/, '').trim()).filter(Boolean);
                const nt = nrm(t);
                let idx = letters.findIndex((lt) => nrm(lt) === nt);
                if (idx < 0 && lm) idx = lm[1].toLowerCase().charCodeAt(0) - 97;
                if (idx < 0) idx = letters.findIndex((lt) => { const ln = nrm(lt); return ln && ln.length >= 3 && (nt.includes(ln) && ln.length / nt.length > 0.4); });
                if (idx >= 0 && idx < 8) answer = String.fromCharCode(97 + idx);
            }
            if (answer) {
                out.push({ hash, answer, text: qText.substring(0, 200) });
                state.database[hash] = { answer, votes: 1, source: 'msb-harvest', confidence: 99, type: selects.length >= 1 ? 'cloze' : 'radio', model: 'msb-harvest', text: qText.substring(0, 200), updatedAt: Date.now() };   // ⛏️ jawaban BENAR dari review — dibenerin di attempt berikutnya
            }
        }
        if (out.length && state.blobId) { const merged = { ...state.database, __ver: CACHE_VER }; if (await writeDB(state.blobId, merged)) log('📥 [Harvest] ' + out.length + ' jawaban tersimpan ke DB bersama'); }
        return out;
    }

    /* =========================================================================
       📸 SHOT-VISION (v3.4.0) — permintaan user: "screenshot aja page nya,
       abis itu nanti AI liat jawab". Bukan parsing DOM yang ribet:
       (1) capture viewport via chrome.tabs.captureVisibleTab (bridge →
           background SW — MAIN world gak bisa panggil chrome API);
       (2) downscale ke MAX_IMAGE_DIM + JPEG (hemat upload);
       (3) 1 foto ke AI vision — Gemini key kalau ada; tanpa key → Pollinations
           vision (gratis, model 'openai');
       (4) AI nulis jawaban per nomor ("1: b") → di-parse → diterapkan ke soal.
       AI NGLIHAT halamannya langsung — diagram/gambar ikut kebaca.
       Tombol: 📸 di bola · popup "📸 AI LIAT & JAWAB" · msb.shot().
       Tombol C (requestStop) juga berlaku di tengah-tengah.
       ========================================================================= */
    async function shotDownscale(dataUrl) {
        return new Promise((resolve) => {
            try {
                const img = new Image();
                img.onload = () => {
                    try {
                        let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                        if (!w || !h) return resolve(null);
                        if (w > CONFIG.MAX_IMAGE_DIM || h > CONFIG.MAX_IMAGE_DIM) { const sc = CONFIG.MAX_IMAGE_DIM / Math.max(w, h); w = Math.floor(w * sc); h = Math.floor(h * sc); }
                        const c = document.createElement('canvas'); c.width = w; c.height = h;
                        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
                        resolve(c.toDataURL('image/jpeg', 0.85));
                    } catch (e) { resolve(null); }
                };
                img.onerror = () => resolve(null);
                img.src = dataUrl;
            } catch (e) { resolve(null); }
        });
    }
    async function shotReencode(dataUrl, maxDim, q) {
        return new Promise((resolve) => {
            try {
                const img = new Image();
                img.onload = () => {
                    try {
                        let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                        if (!w || !h) return resolve(null);
                        if (w > maxDim || h > maxDim) { const sc = maxDim / Math.max(w, h); w = Math.floor(w * sc); h = Math.floor(h * sc); }
                        const c = document.createElement('canvas'); c.width = w; c.height = h;
                        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
                        resolve(c.toDataURL('image/jpeg', q));
                    } catch (e) { resolve(null); }
                };
                img.onerror = () => resolve(null);
                img.src = dataUrl;
            } catch (e) { resolve(null); }
        });
    }
    const SHOT_POLLI_BUDGET = 46000;   // 📸 v3.4.1: Pollinations POST /openai nolak body kegedean (413 Content Too Large di screenshot 93KB) → padatkan SEBELUM kirim
    async function shotToBudget(dataUrl, budget) {
        const steps = [[1100, 0.7], [850, 0.6], [640, 0.5], [480, 0.4]];   // ladder: makin kecil makin gepeng sampe muat
        let cur = dataUrl;
        for (const [d, q] of steps) {
            if (cur.length <= budget) return cur;
            const nxt = await shotReencode(cur, d, q);
            if (nxt && nxt.length < cur.length) cur = nxt; else break;
        }
        return cur.length <= budget ? cur : null;
    }
    function shotPrompt(n) {
        return 'Kamu melihat screenshot halaman quiz/LMS (Moodle/Quizizz/CBT). Terlihat ' + n + ' soal berurutan dari atas ke bawah (nomor 1..' + n + '). Untuk SETIAP soal tulis jawaban yang benar. Pilihan ganda: HURUF opsi saja (contoh: b); kalau benar lebih dari satu, pisah koma (contoh: a,c). Dropdown/isian/jodohkan: isian tiap blank dipisah tanda | (contoh: bulu | terbang). Output WAJIB polos tanpa penjelasan tanpa markdown, satu baris per soal, format persis:\n1: <jawaban>\n2: <jawaban>\ndst. Soal yang gak terlihat jelas di screenshot: tulis tanda ? di barisnya.';
    }
    function parseShotAnswers(text, n) {
        const out = new Array(n).fill(null);
        String(text || '').split(/\r?\n/).forEach((line) => {
            const m = line.match(/^\s*(\d{1,2})\s*[:.)\-]\s*(.+?)\s*$/);
            if (!m) return;
            const idx = parseInt(m[1], 10) - 1;
            if (idx < 0 || idx >= n) return;
            const a = m[2].trim();
            if (a && a !== '?' && a !== '-' && a !== '—') out[idx] = a;
        });
        return out;
    }
    function normShotAnswer(ans, typeInfo) {
        const a = String(ans || '').trim();
        if (!a) return a;
        const cloze = typeInfo && (typeInfo.type === 'cloze' || typeInfo.type === 'matching');
        if (!cloze || a.indexOf('|') < 0) return a;
        return a.split('|').map((p) => p.trim()).filter(Boolean).map((p, i) => {
            const m = p.match(/^(\d+)\s*[:.)]\s*(.*)$/);
            return m ? (m[1] + ': ' + m[2]) : ((i + 1) + ': ' + p);
        }).join('\n');
    }
    async function geminiVision(prompt, dataUrl) {
        const { keys, live } = liveGeminiKeys();
        if (!live.length) return { error: 'gak ada Gemini key hidup (isi di popup)' };
        const m = dataUrl.match(/^data:(.+?);base64,(.+)$/);
        if (!m) return { error: 'dataUrl screenshot rusak' };
        const candidates = await getGeminiModelCandidates(true);
        const start = geminiKeyIdx % live.length;
        const ordered = live.slice(start).concat(live.slice(0, start));
        let lastErr = 'unknown';
        for (const { k, i } of ordered) {
            const models = (geminiModelCache ? [geminiModelCache] : candidates.slice(0, 2));
            for (const model of models) {
                if (state.stopRequested) return { error: 'stop' };
                try {
                    log('📸 [Gemini vision] key#' + (i + 1) + ' ' + maskKey(k) + ' → ' + model);
                    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(k);
                    const res = await smartFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: m[1], data: m[2] } }] }], generationConfig: { temperature: 0.1, maxOutputTokens: 2048 } }) });
                    if (res.status === 429) { keyState.exhausted[i] = true; keyState.exhaustedAt[i] = Date.now(); saveKeyState(); lastErr = 'key#' + (i + 1) + ' kuota habis (429) — auto-refresh 25 mnt'; break; }
                    if (res.status === 401 || res.status === 403) { keyState.dead[i] = true; saveKeyState(); lastErr = 'key#' + (i + 1) + ' invalid (' + res.status + ')'; break; }
                    if (!res.ok) { lastErr = model + ': HTTP ' + res.status; continue; }
                    const json = await res.json();
                    const cand = json && json.candidates && json.candidates[0];
                    const text = ((cand && cand.content && cand.content.parts) || []).filter((pp) => pp.text && !pp.thought).map((pp) => pp.text).join('');
                    if (text.trim()) { geminiModelCache = model; return { ok: true, text: text.trim() }; }
                    lastErr = model + ': balikan kosong';
                } catch (e) { lastErr = String((e && e.message) || e).slice(0, 80); }
            }
        }
        return { error: lastErr };
    }
    async function polliVision(prompt, dataUrl) {
        if (keyState.dead['Pollinations']) return { error: 'Pollinations off' };
        try {
            let body = dataUrl;
            if (body.length > SHOT_POLLI_BUDGET) {   // 📸 v3.4.1: 413 Content Too Large (log user: 93 KB ditolak) → padatkan dulu via ladder
                const shr = await shotToBudget(body, SHOT_POLLI_BUDGET);
                if (!shr) return { error: 'screenshot gak bisa dipadatkan cukup kecil buat Pollinations — isi Gemini key gratis di popup (shot jalan mulus)' };
                log('📸 [Pollinations] foto dipadatkan ' + Math.round(dataUrl.length / 1024) + ' KB → ' + Math.round(shr.length / 1024) + ' KB (guard 413)');
                body = shr;
            }
            for (let attempt = 0; attempt < 2; attempt++) {
                log('📸 [Pollinations vision] coba openai (tanpa key, gratis)' + (attempt ? ' — foto digecilkan ekstra' : '') + ' [' + Math.round(body.length / 1024) + ' KB]');
                const res = await smartFetch('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'openai', messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: body } }] }] }) });
                if (res.status === 413 && attempt === 0) {   // masih kegedean → gepengin ekstra sekali lagi
                    const smaller = await shotReencode(body, 420, 0.35);
                    if (smaller && smaller.length < body.length) { body = smaller; continue; }
                    return { error: 'Pollinations nolak screenshot (413) walau udah digecilkan — isi Gemini key gratis di popup (aistudio.google.com)' };
                }
                if (res.status === 402 || res.status === 429) return { error: 'Pollinations kuota/rate-limit (HTTP ' + res.status + ')' };
                if (!res.ok) return { error: 'Pollinations HTTP ' + res.status };
                const j = await res.json();
                const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
                return (text && String(text).trim()) ? { ok: true, text: String(text).trim() } : { error: 'Pollinations balikan kosong' };
            }
            return { error: 'Pollinations gagal' };
        } catch (e) { return { error: String((e && e.message) || e).slice(0, 80) }; }
    }
    /* =========================================================================
       📊 POLLING AI (v3.8.0) — permintaan user: "dari pada tombol foto gak
       guna, setiap aku teken itu abcd nya keliatan yang paling banyak
       jawab". Tombol 📸 diganti 📊: tiap ditekan, SEMUA AI gratis divote
       barengan (DuckAI + LLM7-Gemma + Pollinations-Gemini-flash-lite) plus
       1 suara dari bukti Google Search → tally di-tampilin di halaman
       (a=0 b=2 c=1 …, 🏆 = paling banyak suara) → yang terbanyak dijawab
       (≥2 suara = yakin ✓, 1 suara = ⚠). msb.poll() / popup 📊.
       ========================================================================= */
    function normVoteKey(ans) {
        const s = String(Array.isArray(ans) ? ans.join(',') : (ans == null ? '' : ans)).toLowerCase().replace(/[,;]/g, ' ').replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
        return /^[a-h]( [a-h])*$/.test(s) ? s.split(' ').sort().join(',') : s;   // "a,c"="c,a"
    }
    async function searchVote(content) {
        try {   // 1 suara dari bukti Google: TEPAT 1 opsi yang teksnya muncul di hasil
            const txt = String(content.text || '').trim().substring(0, 160);
            if (!txt || (content.images || []).length) return null;
            const r = await bridgeSearch(txt);
            const res = r && r.src && r.src !== 'none' ? parseSearchResults(r.html, r.src) : [];
            if (!res.length) return null;
            const body = norm(res.join('\n'));
            const hits = (content.options || []).filter((o) => { const ot = norm(o.text); return ot.length >= 3 && body.includes(ot.substring(0, Math.min(60, ot.length))); }).slice(0, 6);
            return hits.length === 1 ? hits[0].letter : null;
        } catch (e) { return null; }
    }
    function tallyVotes(votes) {
        const counts = {}, order = [];
        votes.forEach((v) => { if (!counts[v.k]) { counts[v.k] = 0; order.push(v.k); } counts[v.k]++; });
        let winner = null, best = 0;
        for (const k of order) if (counts[k] > best) { best = counts[k]; winner = k; }   // seri → yang datang duluan (AI tercepat)
        return { counts, order, winner, best, total: votes.length };
    }
    function pollOverlayText(t, content) {
        const isSingleMC = content.typeInfo && content.typeInfo.type === 'radio' && !content.typeInfo.multi;
        const letters = isSingleMC ? (content.options || []).map((o) => o.letter) : [];
        const keys = [...new Set([...letters, ...t.order])];
        const lines = ['📊 Polling AI — ' + t.total + ' suara'];
        for (const k of keys) lines.push(k + ' = ' + (t.counts[k] || 0) + (k === t.winner ? '  ← 🏆 paling banyak' : ''));
        if (!t.winner) lines.push('— gak ada yang menang (semua gagal/beda semua) → fallback ⚠');
        return lines.join('\n');
    }
    async function pollQuestion(content) {
        const KEYLESS = [ { n: 'DuckAI', f: askAIDuckAI }, { n: 'LLM7', f: askAILLM7 }, { n: 'Pollinations', f: askAIPollinations } ];
        const isMulti = !!(content.typeInfo && (content.typeInfo.multi || content.typeInfo.type === 'checkbox'));
        const jobs = KEYLESS.map((a) => (async () => { try { const r = await a.f(content); return (r && r.answer && !r.error) ? { by: a.n, raw: r.answer, k: normVoteKey(r.answer) } : null; } catch (e) { return null; } })());
        const votes = (await Promise.all(jobs.concat([searchVote(content).then((L) => L ? { by: 'Search', raw: L, k: String(L).toLowerCase() } : null)]))).filter(Boolean);
        const t = tallyVotes(votes);
        let answer = null;
        if (t.winner) {
            const wv = votes.find((v) => v.k === t.winner);
            if (isMulti) answer = Array.isArray(wv.raw) ? wv.raw.slice() : String(wv.raw).split(/[,;\s]+/).filter((l) => /^[a-h]$/i.test(l)).map((l) => l.toLowerCase());
            else answer = String(wv.raw).trim();
        }
        const text = pollOverlayText(t, content);
        log('📊 [Polling] ' + text.replace(/\n/g, ' | '));
        return { answer, best: t.best, total: t.total, text };
    }
    function showPollOverlay(root, text) {
        const el = document.createElement('div'); el.className = 'msb-poll';   // 🛡️ Trusted Types-safe (textContent)
        el.style.cssText = 'position:relative;z-index:2147480000;margin:6px 0;padding:8px 10px;background:rgba(10,12,20,0.85);color:#eee;font:12px/1.6 ui-monospace,Menlo,monospace;border:1px solid rgba(77,163,255,0.5);border-radius:6px;white-space:pre-wrap;max-width:440px;pointer-events:none';
        el.textContent = text;
        (getQuestionTextEl(root) || root).appendChild(el);
        setTimeout(() => { try { el.remove(); } catch (e) {} }, 9000);
    }
    async function runPolling() {
        if (state.busy) { toast('Proses...', 1000); return; }
        const qs = detectQuestions();
        if (!qs.length) { toast('Gak ada soal ke-detect — buka halaman soal dulu', 3000); return; }
        if (/\/mod\/quiz\/(review|summary)\.php/.test(location.href)) return runAll();   // review → panen
        state.busy = true; state.stopRequested = false; state.lastSummary = [];
        try {
            const t0 = Date.now();
            log('📊 === POLLING AI === ' + qs.length + ' soal — semua AI divote barengan, abcd terbanyak menang');
            let ok = 0, warn = 0, fail = 0; const newAI = {};
            for (let i = 0; i < qs.length; i++) {
                if (state.stopRequested) { log('⏹ polling dihentikan user di soal ' + (i + 1)); break; }   // ⌨️ tombol C tetap jalan
                const content = extractQuestionContent(qs[i]);
                const poll = await pollQuestion(content);
                showPollOverlay(qs[i].root, poll.text);
                const hash = content.text ? hashQ(content.text) : null;
                let ans = poll.answer;
                if (!ans) {   // nol suara → fallback terpanjang (kayak runAll)
                    if ((content.typeInfo.type === 'cloze' || content.typeInfo.type === 'matching') && (content.typeInfo.dropdowns || []).length) {
                        ans = content.typeInfo.dropdowns.map((d) => d.idx + ': ' + ((d.options.slice().sort((a, b) => (b.text || '').length - (a.text || '').length)[0] || {}).text || '')).join('\n');
                    } else if ((content.options || []).length) {
                        ans = content.options.slice().sort((a, b) => (b.text || '').length - (a.text || '').length)[0].letter;
                    }
                }
                if (ans && applyAnswer(qs[i].root, ans, content.typeInfo)) {
                    if (poll.best >= 2) { addMark(qs[i].root, 'ok'); ok++; if (hash && CONFIG.AUTO_SAVE_AI) newAI[hash] = { answer: ans, votes: poll.best, source: 'msb-poll', confidence: 78, type: content.typeInfo.type, model: 'msb-poll', text: content.text.substring(0, 200), updatedAt: Date.now() }; }
                    else if (poll.best === 1) { addMark(qs[i].root, 'warn'); warn++; }
                    else { addMark(qs[i].root, 'warn'); warn++; }
                } else { addMark(qs[i].root, 'fail'); fail++; }
                state.lastSummary.push('[' + (i + 1) + '] ' + content.typeInfo.type + ' → 📊 ' + String(ans || '✗').replace(/\n/g, ' | ').substring(0, 40) + ' (' + poll.total + ' suara, terbanyak ' + (poll.best || 0) + ')');
            }
            if (Object.keys(newAI).length && CONFIG.AUTO_SAVE_AI) { const merged = { ...state.database, ...newAI, __ver: CACHE_VER }; if (await writeDB(state.blobId, merged)) state.database = merged; }
            log('=== POLLING SELESAI === ' + ((Date.now() - t0) / 1000).toFixed(1) + ' dtk → ✓ ' + ok + ' · ⚠ ' + warn + ' · ✗ ' + fail);
            toast('📊 Polling: ' + ok + ' paling-banyak-suara ✓ · ' + warn + ' tipis ⚠ · ' + fail + ' ✗', 3000);
        } finally { state.busy = false; updateBadge(); }
    }
    /* =========================================================================
       🟠 PUTER — LAST RESORT (v4.0.0, permintaan user: "YAUDAH LAST RESORT
       PUTER tapi ai nya tolong irit dan bagus, aku ada dulu"):
       Dipanggil HANYA kalau SEMUA jalur lain gagal (LocalMath/bypass-leak/
       cache/konsensus keyless/search/semua key AI/lokal) — dan dijaga biar
       IRIT: batas 120 panggilan/hari (persist + reset ganti hari) + jeda
       min 1.2 dtk antar panggilan. Model BAGUS & murah: gpt-5.4-mini
       (gpt-5.4-nano cadangan), normalize:true → format jawaban konsisten.
       Soal gambar: vision via URL asli kalau ada (http); dataURL → teks
       saja (irit). SDK di-inject sekali (js.puter.com/v2); jaringan sekolah
       yang blok puter → gagal cepat & graceful (error, run lanjut).
       Diag: 'puter last-resort: N/120'. API: msb.puter().
       ========================================================================= */
    function puterUsage() {
        try {
            const today = dayStamp();
            const u = JSON.parse(localStorage.getItem('msb_puter_usage') || 'null');
            if (!u || u.day !== today) return { day: today, n: 0 };
            return u;
        } catch (e) { return { day: dayStamp(), n: 0 }; }
    }
    function puterCountInc() {
        const u = puterUsage(); u.n++;
        try { localStorage.setItem('msb_puter_usage', JSON.stringify(u)); } catch (e) {}
        return u;
    }
    let lastPuterAt = 0;
    function ensurePuter() {   // 🟠 v4.1.0: pola loadPuter v53 user — <script src> dulu; gagal (CSP) → FETCH kode SDK → inline (textContent); jaringan/CSP blok dua-duanya → false
        return new Promise((resolve) => {
            try {
                if (window.puter && window.puter.ai && window.puter.ai.chat) return resolve(true);
                const pollReady = (to) => { let n = 0; const iv = setInterval(() => { if (++n > 50) { clearInterval(iv); resolve(false); } else if (window.puter && window.puter.ai && window.puter.ai.chat) { clearInterval(iv); resolve(true); } }, 100); if (to) setTimeout(() => { clearInterval(iv); resolve(false); }, to); };
                if (document.getElementById('msb-puter-sdk')) return pollReady(10000);
                const sc = document.createElement('script'); sc.id = 'msb-puter-sdk'; sc.src = 'https://js.puter.com/v2/';
                pollReady(12000);   // 🩹 v4.1.0: poll MULAI SEKARANG (bukan nunggu onload) — onload gak fire di jsdom/edge-case → dulu promise gak pernah resolve = run nge-gantung (ketahuan test end-to-end)
                sc.onload = () => {};
                sc.onerror = () => {   // CSP halaman blok src → fetch + inline (cara v53)
                    fetch('https://js.puter.com/v2/').then((r) => r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))).then((code) => {
                        const inl = document.createElement('script'); inl.textContent = code;
                        (document.head || document.documentElement).appendChild(inl);
                    }).catch(() => {});
                };
                (document.head || document.documentElement).appendChild(sc);
            } catch (e) { resolve(false); }
        });
    }
    function preloadPuter() {   // 🟠 v4.1.0: SDK ke-load DI AWAL (mode puter / ada soal) — panggilan pertama gak nunggu load
        if (state.puterLoadP) return state.puterLoadP;
        state.puterLoadP = ensurePuter().then((ok) => { if (ok) log('✅ Puter ready (preload ala v53)'); return ok; });
        return state.puterLoadP;
    }
    function isPuterVision(model) {   // 👁️ v53 VISION_CAPABLE
        if (!model) return false;
        const m = String(model).toLowerCase();
        return ['gpt-4o', 'gpt-5.4', 'gpt-5.5', 'gpt-5-nano', 'claude', 'gemini'].some((v) => m.includes(v));
    }
    async function askAIPuter(content) {
        if (keyState.dead['Puter']) return { error: 'Puter dihentikan (limit/auth) — auto-dicoba lagi 30 mnt' };
        if (state.aiCallCount >= CONFIG.MAX_AI_CALLS) return { error: 'Batas AI call' };
        const u = puterUsage();
        if (u.n >= CONFIG.PUTER_MAX_PER_DAY) { log('🟠 [Puter] limit harian (irit) habis — ' + u.n + '/' + CONFIG.PUTER_MAX_PER_DAY + ' panggilan'); return { error: 'Puter limit harian habis (' + u.n + '/' + CONFIG.PUTER_MAX_PER_DAY + ')' }; }
        const gap = CONFIG.PUTER_MIN_GAP_MS - (Date.now() - lastPuterAt);
        if (gap > 0) await sleep(gap);
        log('🟠 [Puter] puter.ai (' + ((content.images || []).length ? CONFIG.PUTER_VISION_MODELS[0] + ' 👁️' : CONFIG.PUTER_MODELS[0]) + ') [' + (u.n + 1) + '/' + CONFIG.PUTER_MAX_PER_DAY + ' hari ini]');
        const okSdk = await (state.puterLoadP || preloadPuter());
        if (!okSdk) { log('🟠 [Puter] SDK gak ke-load (CSP halaman/jaringan sekolah blok js.puter.com) — lanjut tanpa Puter'); return { error: 'puter: SDK gak ke-load' }; }
        const prompt = buildPrompt(content);
        const hasImgP = (content.images || []).length > 0;   // 👁️ v4.1.0 ala v53: gambar di-encode DATAURL (canvas, MAX_DIM/KB) → puter.ai.chat(prompt, dataUrl, {model}) — vision gpt-4o-mini dulu
        const imgDataP = hasImgP ? await combineImagesToBase64(content.images) : null;
        const modelListP = hasImgP ? CONFIG.PUTER_VISION_MODELS : CONFIG.PUTER_MODELS;
        state.aiCallCount++;
        for (const model of modelListP) {
            if (hasImgP && !isPuterVision(model)) { log('🟠 [Puter] ' + model + ' bukan vision → skip'); continue; }
            try {
                lastPuterAt = Date.now();
                const opts = { model, normalize: true };
                const r = (hasImgP && imgDataP) ? await window.puter.ai.chat(prompt, imgDataP, opts) : await window.puter.ai.chat(prompt, opts);
                let text = (r && r.message && typeof r.message.content === 'string') ? r.message.content
                    : (r && r.message && Array.isArray(r.message.content)) ? r.message.content.filter((c) => c.type === 'text').map((c) => c.text || '').join('')
                    : (typeof r === 'string') ? r : (r && r.error ? '' : String((r && r.text) || ''));
                if (r && r.error) text = '';
                if (!text || !String(text).trim()) { log('🟠 [Puter] ' + model + ' balikan kosong/error → coba model cadangan'); continue; }
                puterCountInc();
                log('🟠 [Puter] ' + model + ' jawab:', String(text).replace(/\s+/g, ' ').substring(0, 60));
                const parsed = parseAIResponse(text, content && content.typeInfo); if (parsed.error) return parsed;
                return { ...parsed, model: 'puter:' + model };
            } catch (e) {
                const msg = String((e && e.message) || e);
                if (/auth|login|sign/i.test(msg)) {   // 🟠 v4.1.0 v53: belum login → pesan jelas (bukan di-dead selamanya; recovery 30 mnt tetap)
                    keyState.dead['Puter'] = true; keyState.deadAt = keyState.deadAt || {}; keyState.deadAt['Puter'] = Date.now(); saveKeyState();
                    toast('Login ke puter.com dulu!', 5000);
                    log('🟠 [Puter] belum login — buka tab mana aja, login akun Puter lo, balik ke sini');
                    return { error: 'puter: belum login (Login ke puter.com dulu)' };
                }
                if (/usage|limit|quota|credit|throttl/i.test(msg)) { keyState.dead['Puter'] = true; keyState.deadAt = keyState.deadAt || {}; keyState.deadAt['Puter'] = Date.now(); saveKeyState(); log('🟠 [Puter] kena limit (' + msg.substring(0, 60) + ') → istirahat (auto-dicoba 30 mnt)'); return { error: 'puter: ' + msg.substring(0, 80) }; }
                log('🟠 [Puter] ' + model + ' error: ' + msg.substring(0, 80) + ' → coba model cadangan');
            }
        }
        return { error: 'puter: semua model gagal' };
    }
    async function puterLast(content) {   // 🟠 v4.0.0 wrapper: askAIPuter balikin {error} → null biar fallback heuristik tetap jalan (dulu error object dianggap result → ✗ GAGAL tanpa fallback)
        try { const r = await askAIPuter(content); return (r && r.answer && !r.error) ? r : null; } catch (e) { return null; }
    }
    async function shotAnswer() {
        if (state.busy) { toast('Proses...', 1000); return; }
        const qs = detectQuestions();
        if (!qs.length) { toast('Gak ada soal ke-detect — buka halaman soal dulu', 3000); return; }
        if (/\/mod\/quiz\/(review|summary)\.php/.test(location.href)) return runAll();   // halaman review → panen (logika runAll v3.3.0)
        state.busy = true; state.stopRequested = false; state.lastSummary = [];
        try {
            const t0 = Date.now();
            toast('📸 Screenshot halaman…', 1200);
            const cap = await shotCapture();
            if (!cap || !cap.dataUrl) { log('📸 capture gagal:', cap && cap.error); toast('📸 Gagal capture (' + ((cap && cap.error) || '?') + ') — coba dari POPUP (klik ikon extension dulu)', 5000); return; }
            const shot = await shotDownscale(cap.dataUrl);
            if (!shot) { toast('📸 Screenshot gak bisa diproses (canvas diblok situs ini)', 4000); return; }
            log('📸 screenshot OK — ' + Math.round(shot.length / 1024) + ' KB (' + ((Date.now() - t0) / 1000).toFixed(1) + ' dtk) → kirim ke AI vision, ' + qs.length + ' soal');
            const prompt = shotPrompt(qs.length);
            let r = geminiKeys().length ? await geminiVision(prompt, shot) : { error: 'no-key' };
            if (!r || !r.ok) {   // 🩹 v3.4.1: dulu toast 'no-key' padahal yang gagal terakhir Pollinations → tampilin error TERAKHIR yang bener
                const rp = await polliVision(prompt, shot);
                if (rp.ok) r = rp;
                else { r = { error: rp.error }; log('📸 fallback pollinations gagal:', rp.error); if (!geminiKeys().length) log('🔑 tips: isi Gemini key di popup (aistudio.google.com — GRATIS) → shot-vision paling akurat & tanpa batas ukuran'); }
            }
            if (!r || !r.ok) { log('📸 vision gagal:', r && r.error); toast('📸 AI gak bisa liat: ' + ((r && r.error) || '?'), 5000); return; }
            const ans = parseShotAnswers(r.text, qs.length);
            log('📸 AI liat & jawab → ' + r.text.split(/\r?\n/).slice(0, 10).join(' | '));
            let ok = 0, fail = 0, miss = 0; const newAI = {};
            for (let i = 0; i < qs.length; i++) {
                if (state.stopRequested) { log('⏹ shot dihentikan user di soal ' + (i + 1)); break; }
                const a = ans[i];
                if (!a) { miss++; continue; }
                const content = extractQuestionContent(qs[i]);
                const norm = normShotAnswer(a, content.typeInfo);
                const hash = content.text ? hashQ(content.text) : null;
                if (applyAnswer(qs[i].root, norm, content.typeInfo)) {
                    addMark(qs[i].root, 'ok'); ok++;
                    if (hash) newAI[hash] = { answer: norm, votes: 1, source: 'msb-shot-vision', confidence: 60, type: content.typeInfo.type, model: 'msb-shot-vision', text: content.text.substring(0, 200), updatedAt: Date.now() };
                    state.lastSummary.push('[' + (i + 1) + '] ' + content.typeInfo.type + ' → 📸 ' + String(norm).replace(/\n/g, ' | ').substring(0, 40) + ' (msb-shot-vision, conf 60)');
                } else { addMark(qs[i].root, 'fail'); fail++; }
            }
            if (Object.keys(newAI).length && CONFIG.AUTO_SAVE_AI) { const merged = { ...state.database, ...newAI, __ver: CACHE_VER }; if (await writeDB(state.blobId, merged)) state.database = merged; }
            log('=== SHOT SELESAI === ' + ((Date.now() - t0) / 1000).toFixed(1) + ' dtk → ✓ ' + ok + (miss ? ' · ' + miss + ' gak kebaca di screenshot (scroll lalu klik 📸 lagi)' : '') + (fail ? ' · ✗ ' + fail : ''));
            toast('📸 AI liat: ' + ok + ' kejawab' + (miss ? ' · ' + miss + ' gak kebaca' : '') + (fail ? ' · ✗ ' + fail : ''), 4000);
        } finally { state.busy = false; updateBadge(); }
    }
    /* =========================================================================
       🖥️ GEMINI-TAB (v3.6.0) — permintaan user: "mendingan buka layar AI
       (gemini.google.com asli, gratis pake akun Google), kalo click abu-abu
       layar AI kebuka & otomatis tulis jawab; click abu-abu lagi layar AI
       GAK ilang; X abu-abunya ilang":
       1. Klik ▶ → tab Gemini kebuka (dipakai terus, GAK ditutup — tiap soal
          keketik otomatis di layar, user bisa nonton AI nulis);
       2. Jawaban AI dibaca balik dari tab → diparse → diterapkan ke soal;
       3. X tetap sembunyiin bola (v3.4.0). TANPA API KEY sama sekali.
       Rute: content (MAIN) → bridge → background SW →
       chrome.tabs.create/capture DOM gemini.google.com → balik.
       ========================================================================= */
    let tabSeq = 0;
    function tabAsk(prompt) {
        return new Promise((resolve) => {
            const id = 'tab' + (++tabSeq) + '_' + Date.now();
            const t = setTimeout(() => { bridgePending.delete(id); resolve({ error: 'timeout — layar Gemini gak selesai jawab dalam 110 dtk' }); }, 115000);
            bridgePending.set(id, (r) => { clearTimeout(t); resolve(r); });
            try { window.postMessage({ type: 'msb_geminitab', id, prompt }, '*'); }
            catch (e) { clearTimeout(t); bridgePending.delete(id); resolve({ error: String(e).slice(0, 60) }); }
        });
    }
    function buildTabPrompt(content) {
        const ti = content.typeInfo || {};
        const cloze = ti.type === 'cloze' || ti.type === 'matching';
        const multi = !!(ti.multi || ti.type === 'checkbox');
        let p = 'Jawab soal ujian berikut. ';
        if (cloze) p += 'Ini soal isian ber-blank. Jawab dgn format persis "1: jawaban | 2: jawaban" (angka blank), tanpa penjelasan.';
        else if (multi) p += 'Ini pilih beberapa. Jawab HANYA huruf semua opsi yang benar, dipisah koma (contoh: a,c), tanpa penjelasan.';
        else p += 'Jawab HANYA huruf opsi yang benar (contoh: b), tanpa penjelasan.';
        p += '\n\n' + String(content.text || '').trim().substring(0, 1500);
        const opts = (content.options || []).filter((o) => (o.text || '').trim()).slice(0, 6);
        if (opts.length && !cloze) p += '\n\nOpsi:\n' + opts.map((o) => o.letter.toUpperCase() + '. ' + String(o.text || '').substring(0, 120)).join('\n');
        if (cloze && (ti.dropdowns || []).length) p += '\n\nBlank:\n' + ti.dropdowns.slice(0, 10).map((d) => d.idx + '. pilihan: ' + ((d.options || []).map((o) => (o && o.text) ? o.text : String(o)).slice(0, 8).join(' / '))).join('\n');
        return p.substring(0, 3000);
    }
    function parseTabAnswer(text, typeInfo) {
        const t = String(text || '').trim();
        if (!t) return null;
        const ti = typeInfo || {};
        const cloze = ti.type === 'cloze' || ti.type === 'matching';
        if (cloze) return normShotAnswer(t, ti);   // "1: x | 2: y" / multiline → format applyAnswer
        const multi = !!(ti.multi || ti.type === 'checkbox');
        const letters = (t.toLowerCase().match(/(?:^|[^a-h])([a-h])(?![a-z])/g) || []).map((x) => x.replace(/[^a-h]/g, '')).filter(Boolean);
        if (!letters.length) return null;
        return multi ? [...new Set(letters)] : letters[letters.length - 1];   // single: huruf terakhir ('jawaban: b' → b)
    }
    async function geminiTabSolve(content) {
        log('🖥️ [GeminiTab] buka/pakai layar Gemini → ketik soal & kirim otomatis…');
        toast('🖥️ Buka layar Gemini — AI nulis jawab di situ, jawaban balik ke halaman ini…', 3000);
        const r = await tabAsk(buildTabPrompt(content));
        if (!r || r.error || !r.text) { log('🖥️ [GeminiTab] gagal:', r && r.error); return null; }
        const a = parseTabAnswer(r.text, content.typeInfo);
        log('🖥️ [GeminiTab] Gemini jawab:', String(r.text).replace(/\s+/g, ' ').substring(0, 60), '→', a !== null && a !== undefined ? String(Array.isArray(a) ? a.join(',') : a).toUpperCase() : '(gak ke-parse)');
        if (a === null || a === undefined || (Array.isArray(a) && !a.length)) return null;
        return { answer: a, confidence: 70, model: 'gemini-tab' };
    }
    /* =========================================================================
       📊 PELAPOR NILAI & JAWABAN (v3.7.1) — dari snippet user (baca nilai quiz
       "8.00 out of 10.00" → persen) + hitung BERAPA BANYAK soal yang udah
       dijawab. Bisa di-ON/OFF-kan: msb.toggleGrades() atau popup "📊 Nilai &
       jawaban" (persist di localStorage). Default OFF (aturan NOL notifikasi);
       kalau ON → otomatis muncul di halaman review/summary + tiap selesai run.
       Manual kapan aja: msb.grades().
       ========================================================================= */
    function gradeReportOn() { try { return localStorage.getItem('msb_grade_report') === '1'; } catch (e) { return false; } }
    function toggleGradeReport() {
        const on = !gradeReportOn();
        try { localStorage.setItem('msb_grade_report', on ? '1' : '0'); } catch (e) {}
        log(on ? '📊 Pelapor nilai & jawaban: ON — otomatis di halaman review/summary + tiap selesai run' : '📊 Pelapor nilai & jawaban: OFF');
        toast(on ? '📊 Pelapor nilai: ON' : '📊 Pelapor nilai: OFF', 1500);
        return on ? '📊 Pelapor nilai & jawaban: ON — otomatis di halaman review/summary & selesai run (msb.grades() buat lapor sekarang)' : '📊 Pelapor nilai & jawaban: OFF (msb.toggleGrades() lagi buat nyalain)';
    }
    function parseQuizGrade(root) {
        const els = Array.from((root || document).querySelectorAll('.quizreviewsummary .grade, .quiz-review-summary .grade, table.quizreviewsummary .grade, .gradeoutof, [class*="grade"]'));
        for (const el of els) {
            const t = String(el.innerText !== undefined ? el.innerText : (el.textContent || '')).replace(/\s+/g, ' ').trim();
            const m = t.match(/([\d.,]+)\s*(?:out of|of|dari|\/)\s*([\d.,]+)/i);   // "8.00 out of 10.00" / "8,5 dari 10.00" / "7.50/10.00"
            if (m) {
                const got = parseFloat(m[1].replace(',', '.')), max = parseFloat(m[2].replace(',', '.'));
                if (isFinite(got) && isFinite(max) && max > 0) return { got, max, percent: Math.round(got / max * 10000) / 100, raw: t };
            }
        }
        return null;
    }
    function countAnswered(root) {
        const scope = root || document;
        const ques = scope.querySelectorAll('.que, [id^="question-"]');
        const list = ques.length ? Array.from(ques) : [scope];
        let answered = 0, total = 0;
        for (const q of list) {
            total++;
            const inputs = q.querySelectorAll('input[type="radio"], input[type="checkbox"], select, input[type="text"], input[type="number"], input[type="email"], textarea, [contenteditable="true"]');
            let has = false;
            for (const el of inputs) {
                if (el.type === 'radio' || el.type === 'checkbox') { if (el.checked) { has = true; break; } }
                else if (el.tagName === 'SELECT') { const o = el.selectedOptions && el.selectedOptions[0]; if (o && String(o.value || '').trim() && String(o.value) !== '0' || (o && String(o.textContent || '').trim() && String(o.value || '') !== '')) { has = true; break; } }   // review: select disabled tapi option terpilih tetap kehitung
                else if (String(el.value || '').trim() || (el.isContentEditable && String(el.textContent || '').trim())) { has = true; break; }
            }
            if (has) answered++;
        }
        return { answered, total };
    }
    function gradeReportStr() {
        const g = parseQuizGrade(document);
        const c = countAnswered(document);
        const lines = ['📊 === NILAI & JAWABAN ==='];
        lines.push(g ? ('Nilai: ' + g.got + ' / ' + g.max + ' = ' + g.percent.toFixed(2) + '%') : 'Nilai: gak ketemu di halaman ini (bukan halaman skor/review)');
        lines.push('Soal terjawab: ' + c.answered + ' dari ' + c.total);
        const rep = lines.join('\n');
        log(rep.replace(/\n/g, ' | '));
        if (gradeReportOn()) toast('📊 ' + (g ? g.percent.toFixed(1) + '%' : 'nilai gak ketemu') + ' · jawab ' + c.answered + '/' + c.total, 3000);
        return rep;
    }
    async function runAll() {
        if (state.busy) { toast('Proses...', 1000); return; }
        const qs = detectQuestions(); if (!qs.length) {
            const siteM = matchSite();
            toast(siteM ? 'Gak ada soal ke-detect (profile LMS aktif) — pastikan udah di halaman ATTEMPT soal (klik "Attempt quiz / Mulai ujian" dulu), bukan halaman intro. Cek: msb.diag()' : 'Tidak ada soal terdeteksi', 4000);
            log('⚠️ 0 soal | MSB v' + SCRIPT_VER + ' | profile:', siteM ? 'match' : 'gak match', '| .que:', document.querySelectorAll('.que').length, '| id question-…:', document.querySelectorAll('[id^="question-"]').length, '| radio/checkbox:', document.querySelectorAll('input[type=radio],input[type=checkbox]').length, '→ klik 🩺 Diag di popup / msb.diag()');
            return;
        }
        if (!geminiKeys().length && !CONFIG.GROQ_API_KEY && !CONFIG.OPENROUTER_API_KEY && !localAIReady() && CONFIG.AI_BACKEND !== 'google' && CONFIG.AI_BACKEND !== 'geminitab' && CONFIG.AI_BACKEND !== 'puter') toast('Gak ada backend → isi Groq key / Gemini key', 5000);   // 🩹 v3.0.1: mode GOOGLE-ONLY emang gak butuh key → jangan di-toast   // v2.5.8: gak nyesek mode Groq lagi
        state.busy = true; state.stopRequested = false; state.aiCallCount = 0;
        let ok = 0, fail = 0, warn = 0, imgOK = 0; const newAI = {};   // 🩹 v2.9.1: DI LUAR try — dulu di dalam try → setelah finally `ok is not defined` (error tiap selesai run)
        const noKey = !CONFIG.GROQ_API_KEY && !geminiKeys().length && !CONFIG.OPENROUTER_API_KEY && !CONFIG.CEREBRAS_API_KEY && !CONFIG.GITHUB_TOKEN && !localAIReady();   // 🌐 v3.0.0: gak ada key sama sekali → mode GOOGLE-ONLY
        const t0All = Date.now();   // 🩹 v3.6.0: DI LUAR try — dulu di dalam → log '=== SELESAI ===' (di luar finally) selalu crash 't0All is not defined' di akhir tiap run normal
        try {
        state.lastSummary = [];
        log('=== MULAI v' + SCRIPT_VER + ' ===  Total soal:', qs.length, '| backend:', (CONFIG.AI_BACKEND === 'google' || noKey) ? CONFIG.AI_BACKEND === 'puter' ? '🟠 PUTER ONLY (akun lo — irit 120/hari)' : '🌐 NO-KEY SMART (DuckAI + Gemma + GEMINI-flash-lite + search)' : CONFIG.AI_BACKEND === 'groq' ? '🟢 GROQ (answer only — Llama-4/Qwen, vision gambar)' : CONFIG.AI_BACKEND, '| gemini keys:', geminiKeys().length, `(hidup: ${liveGeminiKeys().live.length})`, '| groq:', CONFIG.GROQ_API_KEY ? 'ADA' : 'kosong', '| openrouter:', CONFIG.OPENROUTER_API_KEY ? 'ada' : 'kosong', '| local:', localAIReady());
        if (CONFIG.GEMINI_API_KEY) await getGeminiModelCandidates();
        state.database = await readDB(state.blobId);
        const reviewMode = /\/mod\/quiz\/(review|summary)\.php/.test(location.href) || (!!document.querySelector('.que .rightanswer, .que .correctanswer') && !document.querySelector('.que input[type="radio"]:not([disabled]), .que input[type="checkbox"]:not([disabled]), .que select:not([disabled])'));   // 🔓 v3.3.0: halaman review (jawaban benar keliatan) → PANEN, bukan jawab
        if (reviewMode) {
            const hv = await harvestReview();
            log('📥 [Harvest] review terdeteksi — ' + hv.length + ' jawaban benar di-panen ke DB' + (hv.length ? ' → attempt berikutnya soal yang sama dijawab INSTAN 100% benar (🔓 bypass, tanpa AI)' : ''));
            toast(hv.length ? ('📥 ' + hv.length + ' jawaban benar di-panen — attempt berikutnya instan benar') : '📥 review terdeteksi, tapi gak ada jawaban yang kebaca', 4000);
            if (gradeReportOn()) gradeReportStr();   // 📊 v3.7.1: nilai + jumlah terjawab di halaman review/summary
            return;
        }
        for (let i = 0; i < qs.length; i++) {
        if (state.stopRequested) { log('⏹ Dihentikan user — ' + i + '/' + qs.length + ' soal udah diproses'); toast('⏹ Dihentikan (' + i + ' soal diproses)', 2500); break; }   // ⌨️ v3.4.0: tombol C ala computer-use
        const root = qs[i].root; const content = extractQuestionContent(qs[i]); const hash = content.text ? hashQ(content.text) : null; const hasImg = content.images.length > 0;
            log(`[${i + 1}/${qs.length}] Tipe: ${content.typeInfo.type} | Options: ${content.options.length} | Imgs: ${content.images.length}`);
            if (content.typeInfo.type === 'unknown') { const cd = root.querySelectorAll('[role="combobox"],[role="listbox"],[class*="select2"],[class*="chosen"],[data-toggle="dropdown"]').length; log('✗ [' + (i + 1) + '] tipe unknown' + (cd ? ' — ' + cd + ' custom dropdown (select2/combobox) ketemu: kirim 🩺 Diag ke dev' : ' — kirim 🩺 Diag ke dev')); state.lastSummary.push('[' + (i + 1) + '] ' + content.typeInfo.type + ' → ✗ TIDAK KEDETECT (kirim Diag)'); addMark(root, 'fail'); fail++; continue; }   // ⏱ v3.2.4: diagnosable
            if (hash && state.database[hash]) { const d = state.database[hash]; if (applyAnswer(root, d.answer, content.typeInfo)) { addMark(root, 'ok'); ok++; log('💾 [' + (i + 1) + '/' + qs.length + '] dari cache →', String(d.answer).toUpperCase()); state.lastSummary.push('[' + (i + 1) + '] ' + content.typeInfo.type + ' → 💾 cache: ' + String(d.answer).substring(0, 30)); continue; }
                log('⚠️ [' + (i + 1) + '/' + qs.length + '] jawaban cache gak bisa diterapkan (opsi berubah?) → jawab ulang'); delete state.database[hash]; }   // 🩹 v3.1.1: dulu instant fail tanpa retry — sekarang fall-through ke solver
            const leak = scanPageLeak(root, content);   // 🔓 v3.3.0 BYPASS: penanda bocor di halaman → jawab TANPA AI, TANPA search
            if (leak && leak.answer && applyAnswer(root, leak.answer, content.typeInfo)) {
                addMark(root, 'ok'); ok++;
                state.lastSummary.push('[' + (i + 1) + '] ' + content.typeInfo.type + ' → 🔓 BOCOR HALAMAN: ' + String(leak.answer).replace(/\n/g, ' | ').substring(0, 30) + ' (msb-page-leak, conf 96)');
                if (hash && CONFIG.AUTO_SAVE_AI) newAI[hash] = { answer: leak.answer, votes: 1, source: 'msb-page-leak', confidence: 96, type: content.typeInfo.type, model: 'msb-page-leak', text: content.text.substring(0, 200), updatedAt: Date.now() };
                continue;
            }
            const goOnly = CONFIG.AI_BACKEND === 'google' || noKey;   // 🌐 v3.0.0: GOOGLE-ONLY — jawab langsung dari hasil Google Search (tanpa api key)
            const t0Q = Date.now();
            let result = null;
            if (CONFIG.AI_BACKEND === 'geminitab') result = await geminiTabSolve(content);   // 🖥️ v3.6.0: layar AI Google asli — tab kebuka & auto-tanya (bypass leak/cache di atas tetap jalan duluan)
            else if (CONFIG.AI_BACKEND === 'puter') result = await puterLast(content);   // 🟠 v4.0.1 PUTER ONLY (user: 'mana puter only?'): akun Puter langsung jadi solver utama (bocor/cache di atas tetap duluan = irit); gagal → fallback ⚠
            else { result = goOnly ? await solveBySearch(content) : null; if (!result && !noKey) result = await askAI(content); }   // search gak yakin & ada key → AI lanjut (search gak bisa math/soal gambar)
            if (result && !result.answer) result = null;   // 🩹 v4.2.0: {error} dari lane AI dianggap jawaban → heuristik & Puter penyelamat ke-skip (bug era 'groq aja') — normalisasi ke null
            if (!result && CONFIG.AI_BACKEND !== 'puter') result = await puterLast(content);   // 🟠 v4.0.0 LAST RESORT: SEMUA gagal → Puter (irit: limit harian + gap; PUTER ONLY gak dobel-call)
            if (Date.now() - t0Q > 12000) log('🐢 [' + (i + 1) + '/' + qs.length + '] LAMA ' + ((Date.now() - t0Q) / 1000).toFixed(1) + ' dtk — kirim log ini ke dev');   // ⏱ v3.2.4: keluhan 'lama' jadi TERUKUR
            if (!result && content.typeInfo && (content.typeInfo.type === 'radio' || content.typeInfo.type === 'div') && !content.typeInfo.multi && (content.options || []).length) {   // 🎲 v3.1.8 + 🆘 v3.2.7: fallback ⚠ utk SEMUA single MC (dulu keyless/gambar doang — dengan key semua AI gagal = ✗ terus tanpa jawaban)
                const ho = content.options.slice().sort((a, b) => (b.text || '').length - (a.text || '').length)[0];
                log('🎲 [' + (i + 1) + '/' + qs.length + '] semua metode gagal → fallback heuristik opsi terpanjang:', ho.letter.toUpperCase(), '(mark ⚠, bukan yakin)');
                result = { answer: ho.letter, confidence: 30, model: 'msb-heuristic' };
                if (content.images.length && !noKey) log('🖼️ soal gambar: key Groq punya vision (Llama-4 Scout) / key Gemini / 🟠 PUTER vision');   // 🩹 v4.2.0: teks lama salah — Groq Llama-4 = vision ✓
            }
            if (!result && content.typeInfo && (content.typeInfo.type === 'cloze' || content.typeInfo.type === 'matching') && (content.typeInfo.dropdowns || []).length) {   // 🆘 v3.2.7: choose/jodohkan tanpa AI (duck diblok sekolah + pollinations gagal) → SEMUA dropdown tetap diisi dgn pilihan terpanjang ⚠ — dulu ✗ kosong sama sekali = 'di choose AI nya gak bisa'
                const clozeAns = content.typeInfo.dropdowns.map((d) => d.idx + ': ' + ((d.options.slice().sort((a, b) => (b.text || '').length - (a.text || '').length)[0] || {}).text || '')).join('\n');
                log('🎲 [' + (i + 1) + '/' + qs.length + '] AI gak tersedia → fallback cloze: pilihan terpanjang per dropdown (mark ⚠, bukan yakin)');
                result = { answer: clozeAns, confidence: 25, model: 'msb-heuristic' };
            }
            if (result && result.answer) {
                const conf = result.confidence || 50; const lowConf = conf < CONFIG.MIN_AI_CONFIDENCE;
                if (applyAnswer(root, result.answer, content.typeInfo)) { if (lowConf) { addMark(root, 'warn'); warn++; } else { addMark(root, hasImg ? 'img' : 'ok'); if (hasImg) imgOK++; else ok++; } }
                else { addMark(root, 'fail'); fail++; }
                if (CONFIG.AUTO_SAVE_AI && hash && !lowConf && /gemini|groq|pollinations|duckai|cerebras|github|openrouter|local|msb-page-leak|msb-harvest|msb-shot|msb-consensus|msb-poll|puter/i.test(String(result.model || ''))) { newAI[hash] = { answer: result.answer, votes: 1, source: result.model || 'gemini', confidence: conf, type: content.typeInfo.type, model: result.model, text: content.text.substring(0, 200), updatedAt: Date.now() }; }   // 🗑️ v3.2.6: hanya jawaban AI/ensemble yang di-cache — search-only (google-only-f1/f2) gak dipercaya buat diputer ulang (sumber 'jawabannya tetep salah')
            } else { addMark(root, 'fail'); fail++; }
            state.lastSummary.push('[' + (i + 1) + '] ' + content.typeInfo.type + (hasImg ? ' 🖼' : '') + ' → ' + (result && result.answer ? String(result.answer).replace(/\n/g, ' | ').substring(0, 40) : '✗ GAGAL') + ' (' + ((result && result.model) || '?') + ', conf ' + ((result && result.confidence) || '-') + ')' + (result && (result.confidence || 0) < 40 ? ' ⚠' : ''));   // 🩺 v3.2.6: riwayat jawaban per soal → Diag nunjukin SALAHNYA dari siapa
            if (i < qs.length - 1) await sleep(600);   // 🩹 v2.5.3: jeda antar soal — SPA butuh re-render, klik kilat bikin crash
        }
        if (Object.keys(newAI).length > 0) { const merged = { ...state.database, ...newAI, __ver: CACHE_VER }; if (await writeDB(state.blobId, merged)) state.database = merged; }
        } finally { state.busy = false; updateBadge(); }   // 🐛 v2.7.4: busy SELALU ke-reset walau ada error di tengah
        log('=== SELESAI ===  total ' + ((Date.now() - t0All) / 1000).toFixed(1) + ' dtk (' + qs.length + ' soal)');
        let msg = `✓ ${ok}`; if (imgOK > 0) msg += ` · 👁 ${imgOK}`; if (warn > 0) msg += ` · ⚠ ${warn}`; if (fail > 0) msg += ` · ✗ ${fail}`;
        log('Hasil:', msg);   // v2.3.2: gak ada toast — hasil cuma di console + tanda di soal
        if (gradeReportOn()) gradeReportStr();   // 📊 v3.7.1: nilai + jumlah terjawab tiap selesai run
    }

    /* =========================================================================
       INIT
       ========================================================================= */
    async function init() {
        try { const m = localStorage.getItem('msb_ai_mode'); if (m && ['quality', 'gemma', 'fast', 'groq'].includes(m)) CONFIG.AI_MODE = m; } catch (e) {}
        try { const b = localStorage.getItem('msb_backend'); if (b && ['google', 'auto', 'gemini', 'geminitab', 'puter', 'groq'].includes(b)) CONFIG.AI_BACKEND = b; } catch (e) {}   // 🌐 v3.0.0 (+groq v4.2.0)
        await waitForDOM(); injectStyles(); applyGoneClass(); build(); state.lastBody = document.body;   // applyGoneClass dulu → refresh pas mode hidden = gak ada flicker
        keyState = loadKeyState(); saveKeyState();
        state.blobId = localStorage.getItem(CONFIG.STORAGE_KEY); if (!state.blobId) { const id = await newBlob(); if (id) { state.blobId = id; localStorage.setItem(CONFIG.STORAGE_KEY, id); } }
        state.database = await readDB(state.blobId);
        if (state.database.__ver !== CACHE_VER) { const n = Object.keys(state.database).filter(k => k !== '__ver').length; state.database.__ver = CACHE_VER; if (state.blobId) await writeDB(state.blobId, state.database); log('💾 Cache lama (' + n + ' jawaban) DIPERTAHANKAN (v3.1.1) — refresh gak bikin jawaban ilang lagi'); }   // 🩹 v3.1.1: dulu di-purge tiap naik versi → jawaban yang udah kejawab hilang
        updateBadge(); setupWatchdog();
        try { if (CONFIG.AI_BACKEND === 'puter' || detectQuestions().length) preloadPuter(); } catch (e) {}   // 🟠 v4.1.0: SDK Puter ke-load DI AWAL ala @require v53 (gak nunggu panggilan pertama)
        const { keys, live } = liveGeminiKeys();
        if (!keys.length && !localAIReady()) log('⚠️ Isi GEMINI_API_KEYS di CONFIG (atau enable AI lokal Chrome)');
        else log('✅ Backend siap — Gemini keys:', keys.length, `(hidup: ${live.length}, exhausted: ${Object.keys(keyState.exhausted).length}, dead: ${Object.keys(keyState.dead).length})`, '| local:', localAIReady());
    }

    // Public API:
    //   msb.run() / msb.undo() / msb.clearMarks()
    //   msb.addGeminiKey('key') ← tambah key (kuota nambah) / msb.status() / msb.resetQuota()
    //   msb.useGemini() / msb.useAuto() / msb.useGroq('key') / msb.useCerebras('key') / msb.useGithub('token')
    //   msb.useOpenRouter('key') / msb.usePollinations() / msb.useLocal() / msb.models()
    //   msb.testGemini() / msb.testGroq() / msb.testCerebras() / msb.testGithub() / msb.testPollinations() / msb.testLocal()
    window.msb = {
        run: runAll, undo: undoAll, clearMarks: clearMarksOnly, toggle: toggleBall, harvest: harvestReview, shot: shotAnswer, poll: runPolling, stop: requestStop, puter: async () => { const q = detectQuestions()[0]; if (!q) { log('🟠 [Puter] gak ada soal ke-detect'); return '🟠 Gak ada soal ke-detect — buka halaman soal dulu'; } return await askAIPuter(extractQuestionContent(q)); },   // 🟠 v4.0.0: msb.puter() = jawab soal pertama via last-resort
        grades: gradeReportStr, toggleGrades: toggleGradeReport,
        useMode: (m) => {   // 🎛️ v2.6.1: pilih AI dari console — msb.useMode('quality'|'gemma'|'fast'|'groq')
            if (!['quality', 'gemma', 'fast', 'groq'].includes(m)) return 'mode gak dikenal: ' + m + ' (pilihan: quality/gemma/fast/groq)';
            CONFIG.AI_MODE = m; geminiModelCache = null; try { localStorage.setItem('msb_ai_mode', m); } catch (e) {}
            log('🎛️ Mode AI:', m); toast('🎛️ AI: ' + m, 1500); return 'mode AI = ' + m;
        },
        debug: () => { CONFIG.DEBUG = !CONFIG.DEBUG; return 'log ' + (CONFIG.DEBUG ? 'ON' : 'OFF'); },   // 🔇 v4.4.0: nyalain log console sementara kalau perlu debug
        useBackend: (b) => {   // 🌐 v3.0.0: msb.useBackend('google') = jawab pakai Google Search doang TANPA api key / 'auto' = balik normal
            if (!['google', 'auto', 'gemini', 'geminitab', 'puter', 'groq'].includes(b)) return 'backend gak dikenal (pilihan: google/auto/gemini/geminitab/puter/groq)';
            CONFIG.AI_BACKEND = b; try { localStorage.setItem('msb_backend', b); } catch (e) {}
            log('🌐 Backend:', b === 'google' ? 'GOOGLE ONLY (tanpa api key — soal faktual)' : b === 'geminitab' ? '🖥️ LAYAR GEMINI (tab gemini.google.com asli — gratis akun Google; klik ▶ → buka & auto-jawab; klik lagi layar tetap)' : b === 'puter' ? '🟠 PUTER ONLY (akun Puter lo — pintar gpt-5.4-mini; irit 120/hari; bocor/cache/panen tetap dicheck dulu)' : b === 'groq' ? '🟢 GROQ (key — answer only: jawab langsung tanpa search; Llama-4/Qwen, vision gambar; tanpa gpt-oss; mentok → Gemini → lokal)' : 'auto (AI dulu; tanpa key → google-only)');
            toast('🌐 Backend: ' + b, 1500); return 'backend = ' + b;
        },
        addGeminiKey: (k) => {
            if (!k) return console.log('❌ kasih key-nya: msb.addGeminiKey("AQ.Ab8...")');
            CONFIG.GEMINI_API_KEYS.push(k);
            const idx = geminiKeys().indexOf(k);
            delete keyState.exhausted[idx]; delete keyState.dead[idx]; saveKeyState();
            log('🔑 Gemini key #' + (idx + 1) + ' ditambah (' + maskKey(k) + ') — kuota nambah ~500 req/hari');
            toast('✅ Key #' + (idx + 1) + ' ditambah — total ' + geminiKeys().length + ' key', 2500);
            return 'total key: ' + geminiKeys().length;
        },
        status: () => {
            const { keys, live } = liveGeminiKeys();
            console.log('📊 === STATUS MSB v2.0 (unlimited) ===');
            console.log('🔐 Gemini keys:', keys.length, '| hidup:', live.length);
            keys.forEach((k, i) => console.log(`   key#${i + 1} ${maskKey(k)} → ${keyState.dead[i] ? '🔴 DEAD (invalid)' : keyState.exhausted[i] ? '🟡 EXHAUSTED (429)' : '🟢 OK'}`));
            console.log('🚫 Provider mati hari ini:', Object.keys(keyState.dead).filter(n => isNaN(n)).join(', ') || 'tidak ada');
            console.log('📌 Model Gemini aktif:', geminiModelCache || 'belum ada');
            console.log('🧠 AI calls sesi ini:', state.aiCallCount, '| backend:', CONFIG.AI_BACKEND);
            console.log('💾 Jawaban ter-cache (blob):', Object.keys(state.database).length);
            return keyState;
        },
        resetQuota: () => {
            keyState = freshKeyState(); saveKeyState(); geminiModelCache = null;
            Object.keys(provFailCount).forEach(k => delete provFailCount[k]);
            log('🔄 Semua penanda exhausted/dead direset — semua key & provider aktif lagi');
            toast('🔄 Kuota & provider direset', 2000);
            return '🔄 Semua key & provider diaktifin lagi (exhausted/dead direset)';   // 🔄 v3.9.0: string → tampil di popup
        },
        clearCache: async () => {
            state.database = { __ver: CACHE_VER };
            if (state.blobId) await writeDB(state.blobId, state.database);
            updateBadge();
            log('🗑️ Cache jawaban DIKOSONGKAN — semua soal akan ditanya ulang ke AI (jawaban lama/salah gak dipakai lagi)');
            toast('🗑️ Cache jawaban dikosongkan', 2000);
            return 'cache cleared';
        },
        setGeminiKey: (key) => { if (key) { CONFIG.GEMINI_API_KEYS = [key]; CONFIG.GEMINI_API_KEY = ''; keyState = freshKeyState(); saveKeyState(); } geminiModelCache = null; log('🔑 Gemini key diset (daftar di-reset ke 1 key)'); toast('Gemini key diset', 1500); },
        useGemini: (key) => { if (key) { CONFIG.GEMINI_API_KEY = key; geminiModelCache = null; } CONFIG.AI_BACKEND = 'gemini'; log('🔁 -> gemini dulu untuk SEMUA soal'); toast('Backend: Gemini (semua soal)', 2000); },
        useAuto: () => { CONFIG.AI_BACKEND = 'auto'; log('🔁 -> auto UNLIMITED (Gemini rotasi key → Groq → Cerebras → GitHub → Polli → lokal)'); toast('Backend: Auto (unlimited)', 2000); },
        useGroqFirst: () => { CONFIG.AI_BACKEND = 'groq'; log('🔁 -> GROQ UTAMA (gpt-oss-120b, fallback Gemini)'); toast('Backend: Groq utama', 2000); },
        useOpenRouter: (key) => { if (key) { CONFIG.OPENROUTER_API_KEY = key; openRouterModelsCache = null; } CONFIG.AI_BACKEND = 'openrouter'; log('🔁 -> openrouter'); toast('Backend: OpenRouter (:free)', 2000); },
        usePollinations: () => { CONFIG.AI_BACKEND = 'pollinations'; log('🔁 -> pollinations (kemungkinan 402 paywall)'); toast('Backend: Pollinations', 2000); },
        useGroq: (key) => { if (key) { CONFIG.GROQ_API_KEY = key; } CONFIG.AI_BACKEND = 'groq'; log('🔁 -> groq (14k req/hari, gratis)'); toast('Backend: Groq', 2000); },
        useCerebras: (key) => { if (key) { CONFIG.CEREBRAS_API_KEY = key; } CONFIG.AI_BACKEND = 'cerebras'; log('🔁 -> cerebras'); toast('Backend: Cerebras', 2000); },
        useGithub: (token) => { if (token) { CONFIG.GITHUB_TOKEN = token; } CONFIG.AI_BACKEND = 'github'; log('🔁 -> github models'); toast('Backend: GitHub Models', 2000); },
        useLocal: () => { CONFIG.AI_BACKEND = 'local'; state.localSession = null; log('🔁 -> local'); toast('Backend: AI lokal', 2000); },
        models: async () => {
            const cands = await getGeminiModelCandidates();
            console.log('🤖 Kandidat Gemini (urut prioritas):', cands);
            console.log('📌 Cached (model terbukti jalan):', geminiModelCache || 'belum ada');
            return cands;
        },
        testGemini: async () => {
            if (!CONFIG.GEMINI_API_KEY) return console.log('❌ Isi Gemini key dulu');
            const cands = await getGeminiModelCandidates();
            if (!cands.length) return console.log('❌ Gagal tentukan model');
            for (const m of cands.slice(0, CONFIG.GEMINI_MAX_ATTEMPTS)) {
                try {
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(CONFIG.GEMINI_API_KEY)}`;
                    const res = await smartFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: 'Jawab singkat: ibu kota Indonesia?' }] }] }) });
                    if (!res.ok) { console.log(`❌ ${m}: HTTP ${res.status}`); continue; }
                    const j = await res.json();
                    const text = (j?.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
                    if (!text.trim()) { console.log(`⚠️ ${m}: kosong (${j?.candidates?.[0]?.finishReason || j?.promptFeedback?.blockReason || '?'})`); continue; }
                    geminiModelCache = m;
                    console.log('✅ Gemini (' + m + ') ->', text.trim());
                    return;
                } catch (e) { console.log('❌ ' + m + ':', e); }
            }
            console.log('❌ Semua kandidat model gagal');
        },
        testLocal: async () => { if (!localAIReady()) return console.log('❌ window.ai gak ada'); try { const s = await getLocalAIFactory().create({ temperature: 0.2 }); console.log('✅ Local (Gemma 4) ->', await s.prompt('Ibu kota Indonesia?')); } catch (e) { console.log('❌ Local error:', e); } },
        testPollinations: async () => {
            try {
                const res = await smartFetch('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: CONFIG.POLLI_MODELS[0], messages: [{ role: 'user', content: 'Jawab singkat: ibu kota Indonesia?' }], temperature: 0.2, private: true }) });
                if (res.status === 402 || res.status === 403) return console.log('🚫 Pollinations kena paywall (HTTP ' + res.status + ') — pakai Groq/Cerebras/GitHub aja');
                if (!res.ok) return console.log('❌ Pollinations: HTTP', res.status);
                const j = await res.json();
                console.log('✅ Pollinations (' + CONFIG.POLLI_MODELS[0] + ') ->', j?.choices?.[0]?.message?.content || JSON.stringify(j).slice(0, 100));
            } catch (e) { console.log('❌', e); }
        },
        testGroq: async () => {
            if (!CONFIG.GROQ_API_KEY) return console.log('❌ Isi GROQ_API_KEY dulu (GRATIS: https://console.groq.com/keys)');
            await askAIGroq({ text: 'Jawab singkat: ibu kota Indonesia?', images: [], typeInfo: { type: 'text', options: [] }, options: [] });
            console.log('(cek log di atas — sukses = jawaban Jakarta)');
        },
        testCerebras: async () => {
            if (!CONFIG.CEREBRAS_API_KEY) return console.log('❌ Isi CEREBRAS_API_KEY dulu (GRATIS: https://cloud.cerebras.ai)');
            await askAICerebras({ text: 'Jawab singkat: ibu kota Indonesia?', images: [], typeInfo: { type: 'text', options: [] }, options: [] });
            console.log('(cek log di atas — sukses = jawaban Jakarta)');
        },
        testGithub: async () => {
            if (!CONFIG.GITHUB_TOKEN) return console.log('❌ Isi GITHUB_TOKEN dulu (GRATIS: buat PAT di https://github.com/settings/tokens, tanpa scope)');
            await askAIGithub({ text: 'Jawab singkat: ibu kota Indonesia?', images: [], typeInfo: { type: 'text', options: [] }, options: [] });
            console.log('(cek log di atas — sukses = jawaban Jakarta)');
        },
        testOpenRouter: async () => {
            if (!CONFIG.OPENROUTER_API_KEY) return console.log('❌ Isi OPENROUTER_API_KEY dulu (gratis: https://openrouter.ai/keys)');
            const models = await getOpenRouterFreeModels();
            console.log('🟣 Model :free tersedia:', models.length);
            for (const m of models.slice(0, CONFIG.GEMINI_MAX_ATTEMPTS)) {
                try {
                    const res = await smartFetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + CONFIG.OPENROUTER_API_KEY }, body: JSON.stringify({ model: m, messages: [{ role: 'user', content: 'Jawab singkat: ibu kota Indonesia?' }], temperature: 0.2, max_tokens: 256 }) });
                    if (!res.ok) { console.log(`❌ ${m}: HTTP ${res.status}`); continue; }
                    const j = await res.json();
                    const text = j?.choices?.[0]?.message?.content || '';
                    if (!text.trim()) { console.log(`⚠️ ${m}: kosong`); continue; }
                    openRouterModelsCache = [m];
                    console.log('✅ OpenRouter (' + m + ') ->', text.trim());
                    return;
                } catch (e) { console.log('❌ ' + m + ':', e); }
            }
            console.log('❌ Semua model :free gagal');
        },
        copyRoom: () => { navigator.clipboard.writeText(state.blobId); toast('Room ID dicopy!', 1500); },
        rebuild: () => { state.lastBody = null; ensureWidget(); },
        webSearch: async (query) => { if (!query) return console.log('pakai: msb.webSearch("pertanyaanmu")'); const r = await bridgeSearch(query); if (!r || r.src === 'none') return console.log('🔎 gagal semua engine'); const res = parseSearchResults(r.html, r.src); console.log('🔎 [' + r.src + '] ' + res.length + ' hasil:'); res.forEach((x, i) => console.log('[' + (i + 1) + '] ' + x)); return res; },
        diag: () => {   // 🩹 v3.1.7: laporan deteksi satu perintah — kirim output ini kalau ada situs yang gak kejawab
            const siteM = matchSite();
            const rows = [
                '=== MSB DIAG v' + SCRIPT_VER + ' ===',
                'host/path: ' + location.hostname + location.pathname,
                'profile situs: ' + (siteM ? (SITES['smaialazhar33.sch.id'] === siteM ? 'smaialazhar33' : 'match') : 'TIDAK match'),
                'backend: ' + CONFIG.AI_BACKEND + ' | busy: ' + state.busy + ' | stop: ' + (state.stopRequested ? 'REQ' : '-') + ' | pelapor nilai: ' + (gradeReportOn() ? 'ON' : 'OFF') + ' | gemini exhausted: ' + Object.keys(keyState.exhausted).length + ' (auto-refresh 25 mnt)' + ' | provider mati: ' + (Object.keys(keyState.dead).filter(k => isNaN(Number(k))).join(',') || '-') + ' (auto 30 mnt) | puter last-resort: ' + puterUsage().n + '/' + CONFIG.PUTER_MAX_PER_DAY + ' | duck.ai cooldown: ' + (Date.now() < duckCoolUntil ? 'AKTIF s/d ' + new Date(duckCoolUntil).toISOString().substring(11, 16) + ' UTC' : 'tidak'),
                'marks di halaman: ' + document.querySelectorAll('.msb-mark').length + ' (ok:' + document.querySelectorAll('.msb-mark.ok').length + ' fail:' + document.querySelectorAll('.msb-mark.fail').length + ' warn:' + document.querySelectorAll('.msb-mark.warn').length + ')',
                '🔓 bypass: node rightanswer/correctanswer = ' + document.querySelectorAll('.que .rightanswer, .que .correctanswer').length + ' | halaman review: ' + (/\/mod\/quiz\/(review|summary)\.php/.test(location.href) ? 'YA (klik bola ▶ buat PANEN jawaban)' : 'bukan') + ' | DB: ' + Object.keys(state.database || {}).filter((k) => k[0] !== '_').length + ' jawaban',
                '.que: ' + document.querySelectorAll('.que').length + ' | [id^=question-]: ' + document.querySelectorAll('[id^="question-"]').length,
                '.qtext: ' + document.querySelectorAll('.qtext').length + ' | input radio/checkbox: ' + document.querySelectorAll('input[type=radio],input[type=checkbox]').length,
                'label opsi: ' + document.querySelectorAll('label').length + ' | iframe: ' + window.frames.length + ' (top: ' + (window === window.top) + ')',
                'soal terdeteksi: ' + detectQuestions().length
            ];
            const qs2 = detectQuestions();
            if (qs2.length) { const c = extractQuestionContent(qs2[0]); rows.push('soal#1: tipe=' + c.typeInfo.type + ' | opsi=' + c.options.length + ' | teks=' + c.text.substring(0, 80)); }
            if (state.lastSummary && state.lastSummary.length) { rows.push('--- riwayat run terakhir (jawaban dari siapa) ---'); state.lastSummary.slice(-40).forEach((r2) => rows.push(r2)); }
            rows.forEach((r) => console.log(r));
            return rows.join('\n');
        },
        inspect: () => { const qs = detectQuestions(); console.log('=== INSPECT v' + SCRIPT_VER + ' ===  Soal:', qs.length, '| backend:', CONFIG.AI_BACKEND, '| key:', CONFIG.GEMINI_API_KEY ? 'ada' : 'kosong', '| local:', localAIReady()); if (!qs.length) return 'no questions'; const c = extractQuestionContent(qs[0]); console.log('Tipe:', c.typeInfo.type, '| Options:', c.options.length, '| Images:', c.images.length); console.log('Teks:', c.text.substring(0, 200)); return c; }
    };

    /* Sinkron key dari extension popup (chrome.storage → bridge.js → postMessage).
       Di userscript ini jadi no-op (gak ada yang ngirim pesan ini). */
    window.addEventListener('message', (e) => {
        const d = e && e.data;
        if (!d || d.type !== 'msb_keys' || e.source !== window) return;
        try {
            if (typeof d.groq === 'string' && d.groq && d.groq !== CONFIG.GROQ_API_KEY) { CONFIG.GROQ_API_KEY = d.groq; providerModelCaches['Groq'] = null; CONFIG.AI_BACKEND = 'groq'; try { localStorage.setItem('msb_backend', 'groq'); } catch (e3) {} log('🔑 Groq key diterima → GROQ ONLY aktif'); }   // 🔐 v4.4.0: key nyampe → GROQ ONLY dipaksa + selalu persist (default udah groq pun, biar reload tetap groq)
            if (Array.isArray(d.gemini)) {
                const incoming = d.gemini.filter(Boolean);
                if (incoming.length && JSON.stringify(incoming) !== JSON.stringify(geminiKeys())) {
                    CONFIG.GEMINI_API_KEYS = incoming; keyState = freshKeyState(); saveKeyState(); geminiModelCache = null; log('🔑', incoming.length, 'Gemini key diterima dari popup');
                    let savedB = null; try { savedB = localStorage.getItem('msb_backend'); } catch (e) {}
                    /* v4.4.0: auto-switch ke Gemini dihentikan — user minta LANGSUNG GROQ ONLY tanpa settings */
                }
            }
            if (d.mode && ['quality', 'gemma', 'fast', 'groq'].includes(d.mode) && d.mode !== CONFIG.AI_MODE) { CONFIG.AI_MODE = d.mode; geminiModelCache = null; log('🎛️ Mode AI diterima dari popup:', d.mode); }
            if (d.backend && ['google', 'auto', 'gemini', 'geminitab', 'puter', 'groq'].includes(d.backend) && d.backend !== CONFIG.AI_BACKEND) { CONFIG.AI_BACKEND = d.backend; try { localStorage.setItem('msb_backend', d.backend); } catch (e2) {} log('🌐 Sumber jawaban diterima dari popup:', d.backend === 'google' ? 'GOOGLE ONLY' : d.backend === 'gemini' ? '🧠 GEMINI UTAMA (▶ kirim semua soal ke Gemini)' : d.backend === 'groq' ? '🟢 GROQ (key — Llama-4/Qwen, tanpa gpt-oss)' : d.backend === 'puter' ? '🟠 PUTER ONLY' : d.backend === 'geminitab' ? '🖥️ LAYAR GEMINI' : 'AI'); toast('🌐 Backend: ' + d.backend, 1800); }   // 🩹 v4.2.0: allowlist lama cuma google/auto/gemini → puter/geminitab/groq dari popup DITOLAK & gak persist (backend balik 'auto' tiap refresh); sekarang semua diterima + disimpan
        } catch (err) {}
    });

    init();

})();
