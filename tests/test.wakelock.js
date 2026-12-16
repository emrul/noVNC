const expect = chai.expect;

import WakeLock from '../core/util/wakelock.js';

// A fake navigator.wakeLock and document: request() resolves a sentinel the
// test can release as the browser does when the page is hidden.
function fakes({ fail = false } = {}) {
    const listeners = {};
    const doc = {
        visibilityState: 'visible',
        addEventListener: (n, fn) => { (listeners[n] ??= []).push(fn); },
        removeEventListener: (n, fn) => { listeners[n] = (listeners[n] || []).filter(f => f !== fn); },
        show() { this.visibilityState = 'visible'; (listeners.visibilitychange || []).forEach(f => f()); },
        hide() { this.visibilityState = 'hidden'; (listeners.visibilitychange || []).forEach(f => f()); },
        listeners,
    };
    const sentinels = [];
    const nav = { wakeLock: { request: (type) => {
        if (fail) return Promise.reject(new Error('NotAllowedError'));
        const s = { type, released: false, release() { this.released = true; return Promise.resolve(); } };
        sentinels.push(s);
        return Promise.resolve(s);
    } } };
    return { nav, doc, sentinels };
}
const tick = () => new Promise(r => setTimeout(r, 0));

describe('Screen wake lock', function () {
    it('holds the screen while enabled and lets go on disable', async function () {
        const { nav, doc, sentinels } = fakes();
        const w = new WakeLock(nav, doc);
        w.enable();
        await tick();
        expect(sentinels).to.have.length(1);
        expect(sentinels[0].type).to.equal('screen');
        expect(w.held).to.be.true;
        w.disable();
        expect(sentinels[0].released).to.be.true;
        expect(w.held).to.be.false;
        expect(doc.listeners.visibilitychange).to.have.length(0);
    });

    it('takes the lock again when the page is shown after an unlock', async function () {
        const { nav, doc, sentinels } = fakes();
        const w = new WakeLock(nav, doc);
        w.enable();
        await tick();
        sentinels[0].released = true; // the browser drops it when hidden
        doc.hide();
        await tick();
        expect(sentinels).to.have.length(1);
        doc.show();
        await tick();
        expect(sentinels).to.have.length(2);
        expect(w.held).to.be.true;
    });

    it('does not ask while the page is hidden, and not twice', async function () {
        const { nav, doc, sentinels } = fakes();
        const w = new WakeLock(nav, doc);
        doc.visibilityState = 'hidden';
        w.enable();
        await tick();
        expect(sentinels).to.have.length(0);
        doc.show();
        doc.show();
        await tick();
        expect(sentinels).to.have.length(1);
    });

    it('releases a lock granted after disable', async function () {
        const { nav, doc, sentinels } = fakes();
        const w = new WakeLock(nav, doc);
        w.enable();
        w.disable();
        await tick();
        expect(sentinels).to.have.length(1);
        expect(sentinels[0].released).to.be.true;
    });

    it('does nothing without the API, and survives a refusal', async function () {
        const w0 = new WakeLock({}, fakes().doc);
        w0.enable();
        expect(w0.supported).to.be.false;
        expect(w0.held).to.be.false;
        const { nav, doc } = fakes({ fail: true });
        const w = new WakeLock(nav, doc);
        w.enable();
        await tick();
        expect(w.held).to.be.false;
        w.disable();
    });
});
