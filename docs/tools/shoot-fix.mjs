// Rattrapage : thème sombre (19) + graphiques de l'étape 8 (15).
import { connect } from './cdp.mjs';
import { writeFileSync } from 'node:fs';

const ROOT = process.argv[2] ?? '.';
const OUT = `${ROOT}/docs/captures/originals`;
const api = await connect();
await api.setViewport(1600, 1000, 2);
api.on('Page.javascriptDialogOpening', () => { api.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });
const shots = [];

const capture = async (name) => {
    const { data } = await api.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, 'base64'));
    return `${OUT}/${name}.png`;
};
const box = async (selector) => api.evaluate(`
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0) return null;
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
`);

// ── 19. Thème sombre ──
try {
    await api.goto('http://localhost:8080/', { waitMs: 4000 });
    await api.waitFor(`!!document.querySelector('h1')`, { timeoutMs: 25000 });
    const isDark = await api.evaluate(`return document.documentElement.classList.contains('dark');`);
    if (!isDark) {
        const has = await api.evaluate(`return !!document.querySelector('button[title="Passer en mode sombre"]');`);
        if (has) await api.click('button[title="Passer en mode sombre"]');
        await api.sleep(1600);
    }
    const themeBtn = await box('button[title="Passer en mode clair"]');
    if (themeBtn) { themeBtn.title = 'Passer en mode clair'; }
    const file = await capture('19-mode-sombre');
    shots.push({ file, name: '19-mode-sombre', mode: 'viewport', scale: 2, marks: themeBtn ? [{ name: 'Bouton de theme', x: themeBtn.x, y: themeBtn.y, w: themeBtn.w, h: themeBtn.h }] : [] });
    console.log('OK 19-mode-sombre (theme=' + (await api.evaluate(`return document.documentElement.classList.contains('dark') ? 'dark' : 'light';`)) + ')');
    // retour au thème clair
    if (await api.evaluate(`return !!document.querySelector('button[title="Passer en mode clair"]');`)) {
        await api.click('button[title="Passer en mode clair"]');
        await api.sleep(900);
    }
} catch (e) { console.log('ECHEC 19 :: ' + e.message); }

// ── 15. Graphiques de l'étape 8 ──
try {
    await api.goto('http://localhost:8080/', { waitMs: 3500 });
    await api.clickText('Voir un exemple', { selector: 'button' });
    await api.waitFor(`document.querySelectorAll('input').length > 0`, { timeoutMs: 25000 });
    await api.sleep(1800);
    await api.click('button[title="Rentabilité & Croisière"]');
    await api.sleep(1600);
    // défiler jusqu'au titre de la section graphiques
    const scrolled = await api.evaluate(`
        const cands = [...document.querySelectorAll('h3, h2, h4, p, span, div')];
        const el = cands.find(e => (e.innerText || '').trim().toUpperCase().startsWith('ANALYSE DU SEUIL DE RENTABILIT'));
        if (!el) return false;
        el.scrollIntoView({ block: 'start', behavior: 'instant' });
        window.scrollBy(0, -80);
        return true;
    `);
    console.log('graphiques : titre trouve = ' + scrolled);
    await api.sleep(1800);
    const chart = await box('.recharts-wrapper');
    const card = await box('.recharts-surface');
    const file = await capture('15-etape8-graphiques');
    const marks = [];
    if (chart) marks.push({ name: 'Graphique point mort', x: chart.x, y: chart.y, w: chart.w, h: chart.h });
    if (card) marks.push({ name: 'Courbes', x: card.x, y: card.y, w: card.w, h: card.h });
    shots.push({ file, name: '15-etape8-graphiques', mode: 'viewport', scale: 2, marks });
    console.log('OK 15-etape8-graphiques (marques=' + marks.length + ')');
} catch (e) { console.log('ECHEC 15 :: ' + e.message); }

writeFileSync(`${ROOT}/docs/captures/geometry-fix.json`, JSON.stringify({ scale: 2, shots }, null, 2), 'utf8');
api.close();
