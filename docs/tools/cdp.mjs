// Pilote Chrome DevTools Protocol minimal — Node 24 (WebSocket natif), aucune dépendance.
// Usage : import { connect } from './cdp.mjs'
import { setTimeout as sleep } from 'node:timers/promises';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const HOST = 'http://127.0.0.1:9222';

export async function connect() {
    const list = await (await fetch(`${HOST}/json/list`)).json();
    const stalePages = list.filter((t) => t.type === 'page');
    // Toujours repartir d'un onglet neuf : un onglet laissé dans un état bloqué
    // (erreur réseau, navigation interrompue) rendrait toutes les captures suivantes fausses.
    const created = await fetch(`${HOST}/json/new?about:blank`, { method: 'PUT' });
    const target = await created.json();
    for (const p of stalePages) { fetch(`${HOST}/json/close/${p.id}`).catch(() => {}); }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = () => res(); ws.onerror = (e) => rej(new Error('WS error: ' + e.message)); });

    let id = 0;
    const pending = new Map();
    const listeners = new Set();

    ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && pending.has(msg.id)) {
            const { res, rej } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) rej(new Error(`${msg.error.message} (${JSON.stringify(msg.error.data ?? '')})`));
            else res(msg.result);
        } else if (msg.method) {
            for (const fn of listeners) fn(msg);
        }
    };

    const send = (method, params = {}) => new Promise((res, rej) => {
        const mid = ++id;
        pending.set(mid, { res, rej });
        ws.send(JSON.stringify({ id: mid, method, params }));
    });

    const waitEvent = (method, timeoutMs = 15000) => new Promise((res, rej) => {
        const timer = setTimeout(() => { listeners.delete(fn); rej(new Error('timeout ' + method)); }, timeoutMs);
        const fn = (m) => { if (m.method === method) { clearTimeout(timer); listeners.delete(fn); res(m.params); } };
        listeners.add(fn);
    });

    await send('Page.enable');
    await send('Runtime.enable');
    await send('DOM.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});

    const api = {
        send, sleep, waitEvent,

        /** Abonnement à un événement CDP (ex. Page.javascriptDialogOpening). */
        on(method, fn) {
            const wrapped = (m) => { if (m.method === method) fn(m.params); };
            listeners.add(wrapped);
            return () => listeners.delete(wrapped);
        },

        async setViewport(width = 1600, height = 1000, scale = 2) {
            await send('Emulation.setDeviceMetricsOverride', {
                width, height, deviceScaleFactor: scale, mobile: false,
            });
        },

        async evaluate(expression) {
            const r = await send('Runtime.evaluate', {
                expression: `(async () => { ${expression} })()`,
                awaitPromise: true, returnByValue: true, userGesture: true,
            });
            if (r.exceptionDetails) throw new Error('JS: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
            return r.result.value;
        },

        async goto(url, { waitMs = 1200 } = {}) {
            const loaded = waitEvent('Page.loadEventFired', 20000).catch(() => null);
            await send('Page.navigate', { url });
            await loaded;
            await sleep(waitMs);
        },

        async waitFor(expression, { timeoutMs = 15000, intervalMs = 250 } = {}) {
            const start = Date.now();
            while (Date.now() - start < timeoutMs) {
                const ok = await api.evaluate(`return !!(${expression});`).catch(() => false);
                if (ok) return true;
                await sleep(intervalMs);
            }
            throw new Error('waitFor timeout: ' + expression);
        },

        /** Clique sur le premier élément dont le texte visible contient `text` (attend jusqu'à 12 s). */
        async clickText(text, { selector = 'button, a, [role="button"], [role="tab"], option' } = {}) {
            const start = Date.now();
            while (Date.now() - start < 12000) {
                const found = await api.evaluate(`
                    const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim().toLowerCase();
                    const wanted = norm(${JSON.stringify(text)});
                    const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
                    const el = els.find(e => norm(e.innerText || e.textContent).includes(wanted)
                                           && e.getBoundingClientRect().width > 0);
                    if (!el) return false;
                    el.scrollIntoView({ block: 'center' });
                    el.click();
                    return true;
                `);
                if (found) { await sleep(450); return true; }
                await sleep(400);
            }
            throw new Error('clickText introuvable: ' + text);
        },

        async click(selector) {
            const ok = await api.evaluate(`
                const el = document.querySelector(${JSON.stringify(selector)});
                if (!el) return false;
                el.scrollIntoView({ block: 'center' });
                el.click();
                return true;
            `);
            if (!ok) throw new Error('click introuvable: ' + selector);
            await sleep(300);
        },

        /** Renseigne un champ contrôlé par React (setter natif + événements). */
        async setValue(selector, value) {
            const ok = await api.evaluate(`
                const el = document.querySelector(${JSON.stringify(selector)});
                if (!el) return false;
                const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
                setter.call(el, ${JSON.stringify(String(value))});
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
                return true;
            `);
            if (!ok) throw new Error('setValue introuvable: ' + selector);
            await sleep(120);
        },

        async scrollTo(y) {
            await api.evaluate(`window.scrollTo({ top: ${Number(y)}, behavior: 'instant' }); return true;`);
            await sleep(250);
        },

        async scrollIntoView(selector) {
            await api.evaluate(`
                const el = document.querySelector(${JSON.stringify(selector)});
                if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' });
                return true;
            `);
            await sleep(400);
        },

        /**
         * Capture PNG.
         *  - selector : capture de l'élément seul (+ pad px de marge)
         *  - fullPage : page entière
         *  - sinon : viewport courant
         */
        async shot(file, { selector = null, fullPage = false, pad = 12 } = {}) {
            mkdirSync(dirname(file), { recursive: true });
            let clip;
            if (selector) {
                const box = await api.evaluate(`
                    const el = document.querySelector(${JSON.stringify(selector)});
                    if (!el) return null;
                    el.scrollIntoView({ block: 'center', behavior: 'instant' });
                    const r = el.getBoundingClientRect();
                    return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height };
                `);
                if (!box) throw new Error('shot selector introuvable: ' + selector);
                await sleep(250);
                clip = {
                    x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad),
                    width: box.width + pad * 2, height: box.height + pad * 2, scale: 1,
                };
            } else if (fullPage) {
                const m = await send('Page.getLayoutMetrics');
                const cs = m.cssContentSize ?? m.contentSize;
                clip = { x: 0, y: 0, width: cs.width, height: cs.height, scale: 1 };
            }
            const params = { format: 'png', captureBeyondViewport: !!clip };
            if (clip) params.clip = clip;
            const { data } = await send('Page.captureScreenshot', params);
            writeFileSync(file, Buffer.from(data, 'base64'));
            return file;
        },

        async reload() {
            const loaded = waitEvent('Page.loadEventFired', 20000).catch(() => null);
            await send('Page.reload', { ignoreCache: false });
            await loaded;
            await sleep(1000);
        },

        close() { try { ws.close(); } catch { } },
    };

    return api;
}
