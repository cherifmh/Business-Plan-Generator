// Recapture des vues du formulaire avec repérage des zones à masquer (données personnelles).
import { connect } from './cdp.mjs';
import { writeFileSync } from 'node:fs';

const ROOT = process.argv[2] ?? '.';
const OUT = `${ROOT}/docs/captures/originals`;
const api = await connect();
await api.setViewport(1600, 1000, 2);
api.on('Page.javascriptDialogOpening', () => { api.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });

async function box(spec) {
    return api.evaluate(`
        const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim().toLowerCase();
        const wanted = norm(${JSON.stringify(spec.text)});
        const pool = [...document.querySelectorAll(${JSON.stringify(spec.sel || 'input, textarea')})];
        const el = pool.find(e => {
            if (e.getBoundingClientRect().width === 0) return false;
            const v = (e.value !== undefined && e.value !== null) ? norm(String(e.value)) : '';
            const t = norm(e.innerText || e.textContent);
            return (!!wanted && v.includes(wanted)) || (!!wanted && t.includes(wanted));
        });
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
    `);
}

// Champs dont la valeur ne doit pas être diffusée (données de démonstration, mais identifiants personnels).
const MASKS = [
    ['MASK:CIN', '08123456'],
    ['MASK:Telephone', '98765432'],
    ['MASK:Email', 'ahmed.bensalah@email.com'],
    ['MASK:Adresse', '15 Rue de la République'],
];

await api.goto('http://localhost:8080/', { waitMs: 3500 });
await api.clickText('Voir un exemple', { selector: 'button' });
await api.waitFor(`document.querySelectorAll('input').length > 0`, { timeoutMs: 25000 });
await api.sleep(2000);
await api.evaluate(`window.scrollTo({ top: 0, behavior: 'instant' }); return true;`);
await api.sleep(500);

const masksFound = [];
for (const [name, value] of MASKS) {
    const b = await box({ text: value });
    if (b) masksFound.push({ name, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) });
    else console.log('masque introuvable: ' + name);
}

const shots = [];
for (const name of ['04-formulaire-outils', '05-etape1-promoteur']) {
    const { data } = await api.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64'));
    shots.push({ file: `${OUT}/${name}.png`, name, mode: 'viewport', scale: 2, masks: masksFound, marks: [] });
    console.log('recapture OK : ' + name + ' (' + masksFound.length + ' zones masquees)');
}

writeFileSync(`${ROOT}/docs/captures/geometry-patch.json`, JSON.stringify({ scale: 2, shots }, null, 2), 'utf8');
api.close();
