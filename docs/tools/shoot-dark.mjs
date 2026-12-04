// Capture complémentaire : thème sombre (onglet neuf, exécution isolée).
import { connect } from './cdp.mjs';
import { writeFileSync } from 'node:fs';

const ROOT = process.argv[2] ?? '.';
const api = await connect();
await api.setViewport(1600, 1000, 2);
api.on('Page.javascriptDialogOpening', () => { api.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });

await api.goto('http://localhost:8080/', { waitMs: 4000 });
await api.waitFor(`!!document.querySelector('h1')`, { timeoutMs: 25000 });
const before = await api.evaluate(`return document.documentElement.classList.contains('dark') ? 'dark' : 'light';`);
if (before !== 'dark') {
    const hasBtn = await api.evaluate(`return !!document.querySelector('button[title="Passer en mode sombre"]');`);
    if (hasBtn) await api.click('button[title="Passer en mode sombre"]');
    else await api.clickText('Passer en mode sombre', { selector: 'button' });
    await api.sleep(1500);
}
const after = await api.evaluate(`return document.documentElement.classList.contains('dark') ? 'dark' : 'light';`);
const btn = await api.evaluate(`
    const b = [...document.querySelectorAll('button')].find(e => /mode (clair|sombre)/i.test(e.getAttribute('title') || '') );
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, title: b.getAttribute('title') };
`);
const { data } = await api.send('Page.captureScreenshot', { format: 'png' });
writeFileSync(`${ROOT}/docs/captures/originals/19-mode-sombre.png`, Buffer.from(data, 'base64'));
writeFileSync(`${ROOT}/docs/captures/geometry-dark.json`, JSON.stringify({
    scale: 2, theme: after,
    shots: [{ file: `${ROOT}/docs/captures/originals/19-mode-sombre.png`, name: '19-mode-sombre', mode: 'viewport', scale: 2, marks: btn ? [{ name: 'Bouton de theme', ...btn }] : [] }]
}, null, 2), 'utf8');
console.log('theme avant/apres : ' + before + ' -> ' + after);
console.log('bouton : ' + JSON.stringify(btn));
console.log('capture mode sombre OK');
api.close();
