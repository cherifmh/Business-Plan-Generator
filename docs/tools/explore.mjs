// Inventaire fonctionnel réel : parcours de démonstration + passage sur les 10 étapes.
import { connect } from './cdp.mjs';
import { writeFileSync } from 'node:fs';

const api = await connect();
await api.setViewport(1600, 1000, 2);
const out = {};

const dump = async (label) => api.evaluate(`
    const txt = (el) => (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    return {
        label: ${JSON.stringify(label)},
        headings: [...document.querySelectorAll('h1,h2,h3,h4')].filter(vis).map(e => e.tagName + ' :: ' + txt(e)).slice(0, 40),
        cards: [...document.querySelectorAll('[class*="CardTitle"], [data-slot="card-title"]')].filter(vis).map(txt).slice(0, 40),
        buttons: [...document.querySelectorAll('button')].filter(vis).map(txt).filter(Boolean).slice(0, 60),
        inputs: document.querySelectorAll('input,textarea,select').length,
        alerts: [...document.querySelectorAll('[role="alert"], .border-destructive, [class*="destructive"]')].filter(vis).map(txt).slice(0, 10)
    };
`);

// 1. Accueil déjà connue. 2. Mode démonstration
await api.goto('http://localhost:8080/', { waitMs: 2500 });
await api.clickText('Voir un exemple');
await api.waitFor(`document.querySelectorAll('input,textarea,select').length > 0`, { timeoutMs: 15000 });
await api.sleep(1500);
out.demoEntry = await dump('formulaire-demo');

// 3. Inventaire du sélecteur d'étapes
out.stepNav = await api.evaluate(`
    const txt = (el) => (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    const btns = [...document.querySelectorAll('button')].filter(e => e.getBoundingClientRect().width > 0);
    return btns.map(b => ({ text: txt(b), title: b.getAttribute('title') || '', aria: b.getAttribute('aria-label') || '' }))
              .filter(b => b.text || b.title || b.aria).slice(0, 40);
`);

// 4. Parcours des 10 étapes par le sélecteur
const stepTitles = ['Promoteur', 'Qualifications', 'Projet', 'Crédit', 'Centrale Risque', 'Investissement', 'Marché & Exploitation', 'Rentabilité & Croisière', 'Analyse FFOM', 'Conclusion'];
out.steps = [];
for (const t of stepTitles) {
    try {
        await api.clickText(t, { selector: 'button' });
        await api.sleep(900);
        const d = await dump('etape-' + t);
        out.steps.push(d);
    } catch (e) {
        out.steps.push({ label: 'etape-' + t, error: String(e.message) });
    }
}

writeFileSync('docs/sources/ui-inventory.json', JSON.stringify(out, null, 2), 'utf8');
console.log('inventaire ecrit — etapes:', out.steps.length);
console.log(JSON.stringify(out.demoEntry.headings, null, 1));
console.log('--- navigation etapes ---');
console.log(JSON.stringify(out.stepNav.slice(0, 25), null, 1));
console.log('--- resume par etape ---');
for (const s of out.steps) console.log((s.label || '?') + ' | cards=' + (s.cards?.length ?? '-') + ' inputs=' + (s.inputs ?? '-') + ' btns=' + (s.buttons?.length ?? '-'));
api.close();
