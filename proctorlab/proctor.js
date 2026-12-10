/* proctor.js — ProctorLab v1.0.0: ENGINE pengawas ujian buatan sendiri (demo belajar).
   UI-free: semua kejadian dikirim lewat callback (onWarning/onPenalty/onViolation/onPenaltyTick),
   jadi bisa dipasang di UI manapun. Teknik yang dipakai (semua standar web):
   1. visibilitychange  → deteksi pindah tab/window (MDN Page Visibility API)
   2. blur/focus        → deteksi window kehilangan fokus (desktop)
   3. fullscreenchange  → paksa fullscreen; keluar = pelanggaran (Fullscreen API)
   4. copy/cut/paste/contextmenu → blokir copy-paste & klik kanan
   5. keydown           → blokir shortcut devtools (F12, Ctrl+Shift+I/J/C, Ctrl+U)
   6. heartbeat 1 detik → kalau gap antar-tick > 5s berarti device sleep (diabaikan,
                          gak dihitung pelanggaran — sama kayak teknik anti-false-positive)
   Pelanggaran → warning berjajar (default 3) → penalti eskalasi (60/90/120/300 detik).
   State disimpan di localStorage (ketahanan refresh), bisa di-reset lewat reset(). */
(function (global) {
    'use strict';

    const DEFAULTS = {
        examKey: 'proctorlab-default',   // key localStorage (1 ujian = 1 key)
        warningsBeforePenalty: 3,        // warning ke-1..3, ke-4 langsung penalti
        penalties: [60, 90, 120, 300],   // detik — makin sering makin lama
        gracePeriodMs: 4000,             // N detik pertama diabaikan (biar gak false positif pas load)
        debounceMs: 3000,                // pelanggaran beruntun < N ms dihitung SATU
        minHiddenMs: 600,                // pindah tab kilat < N ms diabaikan (alt-tab tak sengaja)
        sleepThresholdMs: 60000          // di-background > N ms dianggap sleep → dimaafkan
    };

    class Proctor {
        constructor(opts = {}) {
            this.cfg = Object.assign({}, DEFAULTS, opts);
            this.onWarning = opts.onWarning || function () {};
            this.onPenalty = opts.onPenalty || function () {};
            this.onViolation = opts.onViolation || function () {};
            this.onPenaltyTick = opts.onPenaltyTick || function () {};
            /* toggle fitur (UI bisa matiin/nyalain per fitur) */
            this.enabled = Object.assign({ tab: true, fullscreen: true, clipboard: true, devtools: true }, opts.enabled);
            this.state = this._load();                 // {violationCount, warningCount, penaltyCount, penaltyUntil, lastViolationAt}
            this._hiddenAt = null;
            this._startAt = Date.now();
            this._lastBeat = Date.now();
            this._wasSleeping = false;
            this._examStarted = false;
            this._destroyed = false;
            this._bind();
            this._timer = setInterval(() => this._tick(), 1000);
        }

        /* ---------- persistence ---------- */
        _load() {
            try {
                const raw = global.localStorage.getItem(this.cfg.examKey);
                if (raw) return JSON.parse(raw);
            } catch (e) {}
            return { violationCount: 0, warningCount: 0, penaltyCount: 0, penaltyUntil: 0, lastViolationAt: 0 };
        }
        _save() {
            try { global.localStorage.setItem(this.cfg.examKey, JSON.stringify(this.state)); } catch (e) {}
        }
        reset() {
            this.state = { violationCount: 0, warningCount: 0, penaltyCount: 0, penaltyUntil: 0, lastViolationAt: 0 };
            this._save();
        }

        /* ---------- lifecycle ---------- */
        setStarted(on) { this._examStarted = !!on; this._startAt = Date.now(); }  // panggil pas ujian mulai
        penaltyRemaining() { return Math.max(0, Math.ceil((this.state.penaltyUntil - Date.now()) / 1000)); }
        isUnderPenalty() { return this.state.penaltyUntil > Date.now(); }
        destroy() {
            this._destroyed = true;
            clearInterval(this._timer);
            const D = global.document;
            D.removeEventListener('visibilitychange', this._visFn);
            global.removeEventListener('blur', this._blurFn);
            global.removeEventListener('focus', this._focusFn);
            D.removeEventListener('fullscreenchange', this._fsFn);
            D.removeEventListener('contextmenu', this._ctxFn);
            ['copy', 'cut', 'paste'].forEach((t) => D.removeEventListener(t, this._clipFn));
            D.removeEventListener('keydown', this._keyFn);
            this._save();
        }

        /* ---------- pemasangan listener ---------- */
        _bind() {
            const D = global.document;
            this._visFn = () => this._onVisibility(D.hidden);
            this._blurFn = () => { this._lastBlur = Date.now(); };
            this._focusFn = () => {
                if (this._lastBlur && Date.now() - this._lastBlur > 1000 && Date.now() - this._lastBlur < 30000) {
                    this._register('Window kehilangan fokus', 'focus');
                }
                this._lastBlur = 0;
            };
            this._fsFn = () => {
                if (this.enabled.fullscreen && this._examStarted && !D.fullscreenElement) {
                    this._register('Keluar dari fullscreen', 'fullscreen');
                }
            };
            this._ctxFn = (e) => {
                if (this.enabled.clipboard && this._examStarted) { e.preventDefault(); this._register('Klik kanan diblokir', 'context'); }
            };
            this._clipFn = (e) => {
                if (this.enabled.clipboard && this._examStarted) { e.preventDefault(); this._register('Copy/paste diblokir', 'clipboard'); }
            };
            this._keyFn = (e) => {
                if (!this.enabled.devtools || !this._examStarted) return;
                const k = (e.key || '').toLowerCase(), c = e.ctrlKey, s = e.shiftKey;
                if (k === 'f12' || (c && s && (k === 'i' || k === 'j' || k === 'c')) || (c && k === 'u')) {
                    e.preventDefault();
                    this._register('Shortcut developer tools', 'devtools');
                }
            };
            D.addEventListener('visibilitychange', this._visFn);
            global.addEventListener('blur', this._blurFn);
            global.addEventListener('focus', this._focusFn);
            D.addEventListener('fullscreenchange', this._fsFn);
            D.addEventListener('contextmenu', this._ctxFn);
            ['copy', 'cut', 'paste'].forEach((t) => D.addEventListener(t, this._clipFn));
            D.addEventListener('keydown', this._keyFn);
        }

        /* ---------- deteksi pindah tab ---------- */
        _onVisibility(hidden) {
            const now = Date.now();
            if (hidden) {
                this._hiddenAt = now;
                return;
            }
            if (this._hiddenAt == null) return;
            const dur = now - this._hiddenAt;
            this._hiddenAt = null;
            if (this._wasSleeping) { this._wasSleeping = false; return; }   // device sleep → dimaafkan
            if (dur < this.cfg.minHiddenMs) return;                          // terlalu singkat
            if (dur >= this.cfg.sleepThresholdMs) return;                    // kelamaan → asumsi sleep
            if (this.enabled.tab) this._register('Pindah tab/window', 'tab', dur);
        }

        /* ---------- jantung: penalty ticker + deteksi sleep ---------- */
        _tick() {
            const now = Date.now();
            if (now - this._lastBeat > 5000) this._wasSleeping = true;   // JS bebas = device tidur
            this._lastBeat = now;
            if (this.isUnderPenalty()) this.onPenaltyTick(this.penaltyRemaining());
        }

        /* ---------- pipeline pelanggaran ---------- */
        _register(reason, kind, durMs) {
            const now = Date.now();
            if (!this._examStarted) return;                                  // belum mulai → abaikan
            if (now - this._startAt < this.cfg.gracePeriodMs) return;        // masa gracia
            if (now - this.state.lastViolationAt < this.cfg.debounceMs) return; // debounce
            this._apply(reason, kind, durMs, now);
        }
        _apply(reason, kind, durMs, now) {
            now = now || Date.now();
            this.state.violationCount++;
            this.state.lastViolationAt = now;
            let phase, level;
            if (this.state.warningCount < this.cfg.warningsBeforePenalty) {
                this.state.warningCount++;
                phase = 'warning'; level = this.state.warningCount;
                this.onWarning(level, this.cfg.warningsBeforePenalty, reason);
            } else {
                this.state.penaltyCount++;
                const sec = this.cfg.penalties[this.state.penaltyCount - 1] || this.cfg.penalties[this.cfg.penalties.length - 1];
                this.state.penaltyUntil = now + sec * 1000;
                phase = 'penalty'; level = this.state.penaltyCount;
                this.onPenalty(level, sec, reason);
            }
            this._save();
            this.onViolation({ reason, kind, durMs: durMs || 0, phase, level, at: now, state: Object.assign({}, this.state) });
        }
    }

    global.ProctorLab = Proctor;
})(typeof window !== 'undefined' ? window : this);
