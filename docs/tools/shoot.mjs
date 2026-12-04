// Prises de vue réelles de l'application + relevé des coordonnées des éléments annotés.
// Exécuté HORS du projet (sinon le watcher de Vite meurt sur les fichiers temporaires d'ESM).
// Usage : node shoot.mjs "<racine du projet>"
import { connect } from './cdp.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';

const ROOT = process.argv[2] ?? '.';
const S = 2; // device scale factor : les PNG font 2x les pixels CSS
const OUT = `${ROOT}/docs/captures/originals`;
mkdirSync(OUT, { recursive: true });

const api = await connect();
await api.setViewport(1600, 1000, S);
api.on('Page.javascriptDialogOpening', () => { api.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });

const geometry = [];
const failures = [];

/** Garde-fou : refuse de capturer une page d'erreur réseau. */
async function assertApp(where) {
    const info = await api.evaluate(`return { title: document.title, h1: (document.querySelector('h1')?.innerText || '').slice(0, 60) };`);
    if (!/Business Plan/i.test(info.title)) {
        throw new Error(`page inattendue (${where}) : "${info.title}" / "${info.h1}"`);
    }
    return info.title;
}

async function boxOf(spec) {
    return api.evaluate(`
        const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim().toLowerCase();
        const wanted = norm(${JSON.stringify(spec.text || '')});
        const pool = [...document.querySelectorAll(${JSON.stringify(spec.sel || 'button, a, h1, h2, h3, h4, [role="dialog"], input, textarea, select')})];
        const el = ${spec.selector
            ? `document.querySelector(${JSON.stringify(spec.selector)})`
            : `pool.find(e => {
                  if (e.getBoundingClientRect().width === 0) return false;
                  const t = norm(e.innerText || e.textContent);
                  if (wanted && t.includes(wanted)) return true;
                  const v = (e.value !== undefined && e.value !== null) ? norm(String(e.value)) : '';
                  return !!wanted && v.includes(wanted);
              })`};
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return null;
        return { x: r.x, y: r.y, w: r.width, h: r.height };
    `);
}

async function shoot(name, { mode = 'viewport', selector = null, pad = 14, elements = [] } = {}) {
    try {
        await assertApp(name);
        const file = `${OUT}/${name}.png`;
        let origin = { x: 0, y: 0 };

        if (mode === 'element') {
            const el = await api.evaluate(`
                const el = document.querySelector(${JSON.stringify(selector)});
                if (!el) return null;
                el.scrollIntoView({ block: 'center', behavior: 'instant' });
                const r = el.getBoundingClientRect();
                return { x: r.x, y: r.y, w: r.width, h: r.height };
            `);
            if (!el) throw new Error('element introuvable: ' + selector);
            await api.sleep(350);
            const clip = { x: Math.max(0, el.x - pad), y: Math.max(0, el.y - pad), width: el.w + pad * 2, height: el.h + pad * 2, scale: 1 };
            const { data } = await api.send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
            writeFileSync(file, Buffer.from(data, 'base64'));
            origin = { x: clip.x, y: clip.y };
        } else {
            const { data } = await api.send('Page.captureScreenshot', { format: 'png' });
            writeFileSync(file, Buffer.from(data, 'base64'));
        }

        const marks = [];
        for (const spec of elements) {
            const b = await boxOf(spec);
            if (!b) { marks.push({ name: spec.name, missing: true }); continue; }
            marks.push({ name: spec.name, x: Math.round(b.x - origin.x), y: Math.round(b.y - origin.y), w: Math.round(b.w), h: Math.round(b.h) });
        }
        geometry.push({ file, name, mode, scale: S, marks });
        const miss = marks.filter((m) => m.missing).map((m) => m.name);
        console.log('OK    ' + name + (miss.length ? '   [manquants: ' + miss.join(', ') + ']' : ''));
    } catch (e) {
        failures.push({ name, error: String(e.message) });
        console.log('ECHEC ' + name + ' :: ' + e.message);
    }
}

const stepBtn = (n, t) => ({ name: 'Etape ' + n, text: n + ' ' + t, sel: 'button' });
const btn = (text, name) => ({ name: name || text, text, sel: 'button' });
const top = () => api.evaluate(`window.scrollTo({ top: 0, behavior: 'instant' }); return true;`);

// ───────── 1. ACCUEIL ─────────
try {
    await api.goto('http://localhost:8080/', { waitMs: 3500 });
    await api.waitFor(`!!document.querySelector('h1')`, { timeoutMs: 20000 });
    await shoot('01-accueil-hero', {
        elements: [
            { name: 'Navigation', selector: 'nav' },
            btn('Commencer', 'Bouton Commencer'),
            btn('Voir un exemple', 'Bouton Voir un exemple'),
            { name: 'Titre principal', sel: 'h1' },
        ],
    });
    await api.evaluate(`document.querySelector('#features')?.scrollIntoView({block:'start',behavior:'instant'}); return true;`);
    await api.sleep(1000);
    await shoot('02-accueil-fonctionnalites', { elements: [{ name: 'Titre de section', text: 'Tout ce dont vous avez besoin', sel: 'h2' }] });
    await api.evaluate(`document.querySelector('#how-it-works')?.scrollIntoView({block:'start',behavior:'instant'}); return true;`);
    await api.sleep(1000);
    await shoot('03-accueil-processus', { elements: [{ name: 'Titre de section', text: 'Comment ça marche', sel: 'h2' }, { name: 'Etape 01', text: 'Entrez vos informations', sel: 'h3' }] });
} catch (e) { failures.push({ name: 'accueil', error: String(e.message) }); }

// ───────── 2. FORMULAIRE (mode demonstration) ─────────
try {
    await api.goto('http://localhost:8080/', { waitMs: 3000 });
    await api.clickText('Voir un exemple', { selector: 'button' });
    await api.waitFor(`document.querySelectorAll('input,textarea,select').length > 0`, { timeoutMs: 25000 });
    await api.sleep(1800);
    await top(); await api.sleep(400);
    await shoot('04-formulaire-outils', {
        elements: [
            { name: 'Bandeau mode demonstration', text: 'Mode Démonstration actif', sel: 'div' },
            { name: 'Bouton Enregistrer le Projet', text: 'Enregistrer le Projet', sel: 'button' },
            { name: 'Bouton Charger un Projet', text: 'Charger un Projet', sel: 'button' },
            { name: 'Bouton Mode Expert', text: 'Mode Expert', sel: 'button' },
            stepBtn(1, 'Promoteur'),
        ],
    });
} catch (e) { failures.push({ name: '04-formulaire-outils', error: String(e.message) }); }

// ───────── 3. LES 10 ETAPES ─────────
const steps = [
    [1, 'Promoteur', '05-etape1-promoteur', [{ name: 'Informations Personnelles', text: 'Informations Personnelles', sel: 'h3' }, { name: 'Situation & Instruction', text: 'Situation & Instruction', sel: 'h3' }]],
    [2, 'Qualifications', '06-etape2-qualifications', [{ name: 'Diplomes', text: 'Diplôme', sel: 'h3, h4' }]],
    [3, 'Projet', '07-etape3-projet', [{ name: 'Activite & Projet', text: 'Activité & Projet', sel: 'h3' }]],
    [4, 'Crédit', '08-etape4-credit', [{ name: 'Details du credit', text: 'Détails du Crédit Sollicité', sel: 'h3' }]],
    [5, 'Centrale Risque', '09-etape5-centrale-risque', [{ name: 'Centrale des risques', text: 'Centrale des Risques (BCT)', sel: 'h3' }]],
    [6, 'Investissement', '10-etape6-investissement', [{ name: 'Equipements', text: 'Détails des Équipements & Investissements', sel: 'h3' }, { name: 'Plan de financement', text: 'Plan de Financement', sel: 'h3' }, btn('Ajouter Équipement')]],
    [7, 'Marché & Exploitation', '11-etape7-marche', [{ name: 'Etude de marche', text: 'Étude de Marché & Organisation', sel: 'h3' }]],
    [8, 'Rentabilité & Croisière', '12-etape8-rentabilite', [{ name: 'CA previsionnel', text: "1. Chiffre d'Affaires Prévisionnel", sel: 'h3' }, { name: 'Charges de personnel', text: '3. Charges de Personnel', sel: 'h3' }]],
    [9, 'Analyse FFOM', '13-etape9-ffom', [{ name: 'Forces', text: 'Forces', sel: 'h3, h4' }]],
    [10, 'Conclusion', '14-etape10-conclusion', [{ name: 'Conclusion generale', text: 'Conclusion Générale', sel: 'h3' }, btn('Améliorer avec IA')]],
];
for (const [n, title, file, elements] of steps) {
    try {
        await top();
        const sel = `button[title="${title}"]`;
        const hasTitle = await api.evaluate(`return !!document.querySelector(${JSON.stringify(sel)});`);
        if (hasTitle) await api.click(sel);
        else await api.clickText(n + ' ' + title, { selector: 'button' });
        await api.sleep(1300);
        await top(); await api.sleep(400);
        await shoot(file, { elements: [stepBtn(n, title), ...elements] });
    } catch (e) {
        failures.push({ name: file, error: String(e.message) });
        console.log('ECHEC ' + file + ' :: ' + e.message);
    }
}

// Graphiques de l'etape 8
try {
    await top();
    await api.click('button[title="Rentabilité & Croisière"]');
    await api.sleep(1400);
    await api.evaluate(`document.querySelector('#chart-breakeven')?.scrollIntoView({block:'start',behavior:'instant'}); return true;`);
    await api.sleep(1600);
    await shoot('15-etape8-graphiques', { elements: [{ name: 'Graphique seuil de rentabilite', selector: '#chart-breakeven' }, { name: 'Graphique evolution point mort', selector: '#chart-evolution' }] });
} catch (e) { failures.push({ name: '15-etape8-graphiques', error: String(e.message) }); }

// Baseline : dossier complet
try {
    await top();
    await api.click('button[title="Conclusion"]');
    await api.sleep(1400);
    await api.evaluate(`window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }); return true;`);
    await api.sleep(900);
    await shoot('16-dossier-complet', { elements: [{ name: 'Audit et conseils experts', text: 'Audit & Conseils Experts', sel: 'h4' }, btn('Évaluation du Business Plan'), btn('Export PDF'), btn('Export DOCX')] });
} catch (e) { failures.push({ name: '16-dossier-complet', error: String(e.message) }); }

// ───────── 4. MODE EXPERT ─────────
try {
    await top();
    await api.clickText('Mode Expert', { selector: 'button' });
    await api.waitFor(`document.querySelector('[role="dialog"]')`, { timeoutMs: 10000 });
    await api.sleep(800);
    await shoot('17-mode-expert', {
        mode: 'element', selector: '[role="dialog"]', pad: 6,
        elements: [
            { name: 'Titre', text: 'Configuration Expert ANETI', sel: 'h2' },
            { name: 'Option Groq', text: 'Groq (Par défaut)', sel: 'label' },
            { name: 'Option Gemini', text: 'Google Gemini', sel: 'label' },
            { name: 'Option Puter', text: 'Puter.js', sel: 'label' },
            btn('Enregistrer la configuration'),
        ],
    });
    await api.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }).catch(() => {});
    await api.sleep(700);
} catch (e) { failures.push({ name: '17-mode-expert', error: String(e.message) }); }

// ───────── 5. AUDIT ─────────
try {
    await api.evaluate(`window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }); return true;`);
    await api.sleep(600);
    await api.clickText('Évaluation du Business Plan', { selector: 'button' });
    await api.waitFor(`document.querySelector('[role="dialog"]')`, { timeoutMs: 15000 });
    await api.sleep(1500);
    await shoot('18-audit', { mode: 'element', selector: '[role="dialog"]', pad: 6 });
} catch (e) { failures.push({ name: '18-audit', error: String(e.message) }); }

// ───────── 6. MODE SOMBRE ─────────
try {
    await api.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }).catch(() => {});
    await api.sleep(700);
    await api.goto('http://localhost:8080/', { waitMs: 3000 });
    try { await api.waitFor(`!!document.querySelector('h1')`, { timeoutMs: 10000 }); }
    catch { await api.reload(); await api.waitFor(`!!document.querySelector('h1')`, { timeoutMs: 20000 }); }
    await api.clickText('Passer en mode sombre', { selector: 'button' });
    await api.sleep(1400);
    await shoot('19-mode-sombre', { elements: [{ name: 'Bouton de theme', text: 'Passer en mode clair', sel: 'button' }] });
    await api.clickText('Passer en mode clair', { selector: 'button' }).catch(() => {});
} catch (e) { failures.push({ name: '19-mode-sombre', error: String(e.message) }); }

writeFileSync(`${ROOT}/docs/captures/geometry.json`, JSON.stringify({ scale: S, shots: geometry, failures }, null, 2), 'utf8');
console.log('\n--- BILAN ---');
console.log('captures OK : ' + geometry.length);
console.log('echecs      : ' + failures.length);
if (failures.length) console.log(JSON.stringify(failures, null, 1));
api.close();
