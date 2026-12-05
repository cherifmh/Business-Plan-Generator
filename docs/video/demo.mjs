import { spawnSync } from 'node:child_process';
import { access, mkdir, mkdtemp, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const kit = join(process.env.LOCALAPPDATA, 'BPG-Video');
const origin = 'http://127.0.0.1:4287';
const viewport = { width: 1920, height: 1080 };
const copy = [
  'Voici l’espace de travail de Business Plan Generator.',
  'Le guide utilisateur s’ouvre depuis le menu principal.',
];

function run(executable, args, cwd) {
  const result = spawnSync(executable, args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${executable} (${result.status})\n${result.stderr}`);
  }
  return result.stdout;
}

function timestamp(seconds) {
  return new Date(seconds * 1000).toISOString().slice(11, 23).replace('.', ',');
}

const binaries = process.env.BPG_FFMPEG_BIN ??
  join(kit, 'ffmpeg', 'ffmpeg-9.1-essentials_build', 'bin');
const ffmpeg = join(binaries, 'ffmpeg.exe');
const ffprobe = join(binaries, 'ffprobe.exe');
await Promise.all([access(ffmpeg), access(ffprobe)]);

const require = createRequire(import.meta.url);
process.env.PLAYWRIGHT_BROWSERS_PATH ??= join(kit, 'pw-cache');
const playwright = process.env.BPG_PLAYWRIGHT_MODULE ?? join(homedir(), '.cache',
  'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'node', 'node_modules', 'playwright');
const { chromium } = require(playwright);

const artifacts = fileURLToPath(new URL('../../.tmp-video/', import.meta.url));
await mkdir(artifacts, { recursive: true });
const dir = await mkdtemp(join(artifacts, 'demo-'));
console.log(dir);

await writeFile(join(dir, 'narration.txt'), copy.join('\n'), 'utf8');
run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', String.raw`
  $ErrorActionPreference = 'Stop'
  Add-Type -AssemblyName System.Speech
  $speech = New-Object System.Speech.Synthesis.SpeechSynthesizer
  try {
    $speech.SelectVoiceByHints('NotSet', 'NotSet', 0, [Globalization.CultureInfo]'fr-FR')
    if ($speech.Voice.Culture.Name -ne 'fr-FR') { throw 'Voix locale fr-FR indisponible.' }
    $speech.Rate = -1
    $index = 0
    foreach ($line in Get-Content -Encoding UTF8 -LiteralPath narration.txt) {
      $index++
      $speech.SetOutputToWaveFile((Join-Path (Get-Location).Path "voix-$index.wav"))
      $speech.Speak($line)
      $speech.SetOutputToNull()
    }
  } finally {
    $speech.Dispose()
  }
`], dir);
const audioLengths = copy.map((_, index) => Number(run(ffprobe, [
  '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `voix-${index + 1}.wav`,
], dir)));
if (audioLengths.some(length => !Number.isFinite(length) || length <= 0)) {
  throw new Error('La durée de la narration est invalide.');
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const context = await browser.newContext({
    locale: 'fr-FR', colorScheme: 'light', viewport, deviceScaleFactor: 1,
    serviceWorkers: 'block', recordVideo: { dir, size: viewport },
  });
  let video;
  let start;
  let homeAt;
  let guideAt;
  let highlightAt;
  let highlight;
  try {
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    const page = await context.newPage();
    video = page.video();
    start = performance.now();
    const response = await page.goto(origin, { timeout: 20_000 });
    if (!response?.ok()) throw new Error('Le serveur local ne répond pas correctement.');
    const guide = page.getByRole('banner').getByRole('link', { name: 'Guide utilisateur' });
    await guide.waitFor();
    await page.evaluate(() => document.fonts.ready);
    homeAt = (performance.now() - start) / 1000;
    await page.screenshot({ path: join(dir, '01-accueil.png') });
    await wait((audioLengths[0] + 1.2) * 1000);

    await guide.hover();
    const { x, y, width, height } = await guide.boundingBox();
    highlight = [x - 6, y - 4, width + 12, height + 8].map(Math.round);
    highlightAt = (performance.now() - start) / 1000 - homeAt;
    await wait(920);
    await guide.click();
    await page.waitForURL(`${origin}/guide`);
    await page.getByRole('heading', {
      level: 1, name: 'Guide utilisateur de Business Plan Generator',
    }).waitFor();
    guideAt = (performance.now() - start) / 1000 - homeAt;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(dir, '02-guide.png') });
    await wait((audioLengths[1] + 1.4) * 1000);
  } finally {
    await context.close();
  }
  await rename(await video.path(), join(dir, 'capture.webm'));

  const voiceStarts = [1, Math.ceil((guideAt + 0.35) * 100) / 100];
  const duration = Number(run(ffprobe, [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'capture.webm',
  ], dir)) - homeAt;
  const srt = copy.map((line, index) => {
    const end = voiceStarts[index] + audioLengths[index];
    return `${index + 1}\n${timestamp(voiceStarts[index])} --> ${timestamp(end)}\n${line}\n`;
  }).join('\n');
  await writeFile(join(dir, 'sous-titres.srt'), srt, 'utf8');

  const filters = [
    `trim=start=${homeAt.toFixed(3)}`,
    'setpts=PTS-STARTPTS',
    'fps=30',
    `drawbox=x=${highlight[0]}:y=${highlight[1]}:w=${highlight[2]}:h=${highlight[3]}:` +
      `color=0x1675e8:t=4:enable='between(t,${highlightAt.toFixed(3)},${(highlightAt + 0.85).toFixed(3)})'`,
    "subtitles=sous-titres.srt:force_style='FontName=Arial,FontSize=12,Outline=1,BorderStyle=3,OutlineColour=&H20101A24,MarginV=10'",
    'fade=t=in:d=0.35',
    `fade=t=out:st=${(duration - 0.55).toFixed(3)}:d=0.5`,
  ];
  const [first, second] = voiceStarts.map(seconds => Math.round(seconds * 1000));
  const graph = [
    `[0:v]${filters.join(',')}[v]`,
    `[1:a]adelay=${first}:all=1[a1]`,
    `[2:a]adelay=${second}:all=1[a2]`,
    '[a1][a2]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[a]',
  ].join(';');
  const mp4 = 'business-plan-generator-demo-1080p.mp4';
  run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-n', '-i', 'capture.webm',
    '-i', 'voix-1.wav', '-i', 'voix-2.wav', '-filter_complex', graph, '-map', '[v]', '-map', '[a]',
    '-shortest', '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-movflags', '+faststart', mp4], dir);
  const media = run(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', mp4], dir);
  await writeFile(join(dir, 'ffprobe.json'), media);
  const result = JSON.parse(media);
  const picture = result.streams.find(stream => stream.codec_type === 'video');
  const sound = result.streams.find(stream => stream.codec_type === 'audio');
  if (picture?.codec_name !== 'h264' || picture.width !== viewport.width ||
      picture.height !== viewport.height || sound?.codec_name !== 'aac') {
    throw new Error('Les flux du MP4 ne correspondent pas au format attendu.');
  }
  run(ffmpeg, ['-v', 'error', '-xerror', '-i', mp4, '-f', 'null', '-'], dir);
  console.log(join(dir, mp4));
} finally {
  await browser.close();
}
