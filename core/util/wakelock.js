/*
 * KasmVNC: keep the viewer's screen awake while a session is connected.
 *
 * A phone or tablet locks its screen after a short idle time even while a
 * session is open, because the page plays no video. The Screen Wake Lock API
 * holds it awake the way a video player does. The browser drops the lock
 * whenever the page is hidden (screen locked, tab or app switched), so it is
 * taken again each time the page becomes visible while still wanted.
 *
 * Where the API is missing, or the page isn't allowed it (a cross-origin
 * iframe without `allow="screen-wake-lock"`), nothing happens beyond one
 * console message.
 */

import * as Log from './logging.js';

export default class WakeLock {
    constructor(nav = (typeof navigator !== 'undefined' ? navigator : null),
                doc = (typeof document !== 'undefined' ? document : null)) {
        this._nav = nav;
        this._doc = doc;
        this._wanted = false;
        this._sentinel = null;
        this._pending = null;
        this._failed = false;
        this._onVisibility = () => {
            if (this._wanted && this._doc.visibilityState === 'visible') this._acquire();
        };
    }

    get supported() {
        return !!(this._nav && this._nav.wakeLock && typeof this._nav.wakeLock.request === 'function');
    }

    // Whether the screen is being held awake now.
    get held() {
        return !!this._sentinel && !this._sentinel.released;
    }

    // enable: hold the screen awake from now on, taking the lock again after
    // the page is hidden and shown.
    enable() {
        if (this._wanted || !this.supported) return;
        this._wanted = true;
        if (this._doc) this._doc.addEventListener('visibilitychange', this._onVisibility);
        this._acquire();
    }

    // disable: stop holding the screen awake.
    disable() {
        if (!this._wanted) return;
        this._wanted = false;
        if (this._doc) this._doc.removeEventListener('visibilitychange', this._onVisibility);
        const s = this._sentinel;
        this._sentinel = null;
        if (s && !s.released) s.release().catch(() => {});
    }

    _acquire() {
        if (this.held || this._pending) return;
        if (this._doc && this._doc.visibilityState !== 'visible') return;
        this._pending = this._nav.wakeLock.request('screen')
            .then((s) => {
                this._pending = null;
                if (!this._wanted) {
                    s.release().catch(() => {});
                    return;
                }
                this._sentinel = s;
                this._failed = false;
            })
            .catch((e) => {
                this._pending = null;
                if (!this._failed) Log.Info("Screen wake lock not available: " + (e && e.message));
                this._failed = true;
            });
    }
}
