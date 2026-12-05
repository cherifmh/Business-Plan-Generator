# Capture et montage vidéo sous Windows 11

La démonstration technique ouvre l’accueil de Business Plan Generator, met en évidence le lien **Guide utilisateur**, puis ouvre le guide. Playwright pilote Chrome dans un profil vierge, prend deux captures PNG et enregistre un WebM natif en 1920 × 1080. Le scénario limite les requêtes réseau à l’origine locale `http://127.0.0.1:4287` et bloque les service workers.

## Inventaire du poste

| Outil | Situation après vérification |
| --- | --- |
| Node.js et npm | 24.21.0 et 11.19.0, déjà disponibles. |
| Playwright | 1.62.1, réutilisé depuis le runtime Codex. L’auxiliaire d’enregistrement Playwright v1011 et son utilitaire Windows sont dans le cache vidéo dédié. |
| Chromium | Chrome 158.0.8127.108, déjà installé et utilisé comme navigateur Chromium. Le Chromium fourni séparément par Playwright n’était pas présent. |
| Playwright MCP | Paquet Microsoft `@playwright/mcp@0.0.86`, installé dans un préfixe npm isolé et enregistré dans Codex. |
| FFmpeg et FFprobe | Version 9.1 Essentials de Gyan, extraite dans le dossier utilisateur après vérification SHA-256. |
| Narration | Voix Windows Microsoft Hortense, français de France, via System.Speech en local. |

L’outillage installé se trouve sous `%LOCALAPPDATA%\BPG-Video`. Le serveur utilise les dépendances déjà installées de l’application. Ses exclusions de surveillance s’appliquent uniquement au lancement vidéo et évitent les profils Chrome temporaires verrouillés par Windows.

## Refaire la démonstration

Depuis la racine du projet, dans deux terminaux PowerShell.

```powershell
# Terminal 1
node docs/video/serve.mjs

# Terminal 2
node docs/video/demo.mjs
```

Chaque exécution affiche son dossier `.tmp-video\demo-*`. Il contient le MP4, le WebM source, les deux PNG, la voix au format WAV, le texte de narration, le SRT en UTF-8 et le rapport FFprobe. Le dossier `.tmp-video` est déjà couvert par la règle Git `.tmp-*/`. Arrêter le serveur avec **Ctrl+C** après usage.

Le montage recadre la durée à partir du chargement de l’accueil, encadre le lien avec `drawbox`, intègre les sous-titres avec `subtitles`, applique des fondus d’entrée et de sortie avec `fade` et cale les deux prises de voix avec `adelay` et `amix`. `loudnorm` vise −16 LUFS avec un plafond de −1,5 dBTP. Le MP4 utilise H.264 à 30 i/s, CRF 17, `yuv420p`, AAC à 48 kHz et `faststart`.

Le test du 4 décembre 2026 a produit un MP4 de 14,23 s et 1,17 Mo. Le décodage complet a réussi. Les images extraites à 2,5 s, 7,1 s et 10,5 s ont servi à contrôler l’accueil, le cadre bleu et les sous-titres. Le niveau intégré mesuré est de −16,6 LUFS, avec une crête vraie de −1,5 dBTP.

## Installation reproductible

Lancer uniquement les blocs correspondant aux composants manquants. Les commandes utilisent des chemins utilisateur et ne nécessitent aucun accès administrateur.

```powershell
$kit = Join-Path $env:LOCALAPPDATA 'BPG-Video'
New-Item -ItemType Directory -Force $kit | Out-Null
$node = (Get-Command node.exe).Source
$pw = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules\playwright'
node (Join-Path $pw 'cli.js') --version

# Si le module Playwright est indisponible dans le runtime Codex
npm.cmd install --prefix (Join-Path $kit 'capture') --save-exact --no-audit --no-fund playwright@1.62.1
$pw = Join-Path $kit 'capture\node_modules\playwright'
$env:BPG_PLAYWRIGHT_MODULE = $pw

# Auxiliaire Playwright requis pour l’enregistrement avec Chrome
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $kit 'pw-cache'
node (Join-Path $pw 'cli.js') install ffmpeg
```

`BPG_PLAYWRIGHT_MODULE` peut aussi pointer vers un autre module Playwright déjà installé. Si FFmpeg et FFprobe sont déjà disponibles dans un autre dossier, indiquer leur répertoire via `$env:BPG_FFMPEG_BIN`.

```powershell
# Distribution Windows FFmpeg et FFprobe
$archive = Join-Path $kit 'ffmpeg-9.1-essentials_build.7z'
curl.exe --fail --location --output $archive https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.7z
if ($LASTEXITCODE) { throw 'Le téléchargement FFmpeg a échoué.' }
$sha256 = '835B9A733445BA7A56A37A26CF7BDE84E2F3CE7DA2A8EC984276BB2ABB1B922C'
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $sha256) {
    throw 'Somme SHA-256 FFmpeg inattendue.'
}
$destination = Join-Path $kit 'ffmpeg'
New-Item -ItemType Directory -Force $destination | Out-Null
tar.exe -xf $archive -C $destination
if ($LASTEXITCODE) { throw 'L’extraction FFmpeg a échoué.' }
$bin = Join-Path $destination 'ffmpeg-9.1-essentials_build\bin'
& (Join-Path $bin 'ffmpeg.exe') -version
& (Join-Path $bin 'ffprobe.exe') -version
```

```powershell
# Serveur MCP Microsoft pour Codex
$prefix = Join-Path $kit 'mcp'
npm.cmd install --prefix $prefix --save-exact --no-audit --no-fund @playwright/mcp@0.0.86
$mcp = Join-Path $prefix 'node_modules\@playwright\mcp\cli.js'
$out = Join-Path $kit 'mcp-output'
New-Item -ItemType Directory -Force $out | Out-Null
codex mcp add playwright -- $node $mcp --browser chrome --headless --isolated --block-service-workers --allowed-origins 'http://127.0.0.1:4287' --output-dir $out
codex mcp get playwright
```

Utiliser une nouvelle session Codex pour charger le serveur ajouté. L’entrée enregistrée a été vérifiée directement en STDIO avec l’initialisation MCP, la liste des outils et une navigation vers le guide local. `codex mcp remove playwright` retire l’entrée de configuration.

## Commandes de montage et de contrôle

Depuis le dossier d’une prise, définir le chemin de la distribution puis utiliser les commandes correspondant au besoin.

```powershell
$bin = Join-Path $env:LOCALAPPDATA 'BPG-Video\ffmpeg\ffmpeg-9.1-essentials_build\bin'
if ($env:BPG_FFMPEG_BIN) { $bin = $env:BPG_FFMPEG_BIN }
$ffmpeg = Join-Path $bin 'ffmpeg.exe'
$ffprobe = Join-Path $bin 'ffprobe.exe'
$mp4 = 'business-plan-generator-demo-1080p.mp4'

# Couper et compresser une séquence. Ajuster -ss, -t et -crf.
& $ffmpeg -n -ss 1 -i capture.webm -t 5 -vf fps=30 -c:v libx264 -crf 17 -pix_fmt yuv420p -movflags +faststart extrait.mp4

# Mettre une narration WAV sur un extrait de cinq secondes et normaliser le niveau
& $ffmpeg -n -i extrait.mp4 -i voix-1.wav -map 0:v:0 -map 1:a:0 -c:v copy -af 'loudnorm=I=-16:TP=-1.5:LRA=11,apad' -c:a aac -shortest -movflags +faststart extrait-narre.mp4

# Contrôler les flux, le décodage complet, la lisibilité d’une image et le niveau audio
& $ffprobe -v error -show_streams -show_format -of json $mp4
& $ffmpeg -v error -xerror -i $mp4 -f null NUL
& $ffmpeg -v error -n -ss 10 -i $mp4 -frames:v 1 controle-guide.png
& $ffmpeg -hide_banner -i $mp4 -af 'ebur128=peak=true' -vn -f null NUL
```

Les repères du SRT suivent le MP4 monté. Recaler le SRT si les coupes changent.

Pour appliquer un fondu enchaîné de 0,5 seconde entre deux extraits vidéo de cinq secondes, utiliser `xfade` à 4,5 secondes. Les deux extraits doivent avoir les mêmes dimensions, cadence, format de pixels et base de temps.

```powershell
& $ffmpeg -n -i extrait-a.mp4 -i extrait-b.mp4 -filter_complex '[0:v][1:v]xfade=transition=fade:duration=0.5:offset=4.5[v]' -map '[v]' -c:v libx264 -crf 17 -pix_fmt yuv420p transition.mp4
```

## Sources

- [Playwright, enregistrement vidéo](https://playwright.dev/docs/videos)
- [Microsoft Playwright MCP](https://github.com/microsoft/playwright-mcp)
- [Configuration MCP de Codex](https://developers.openai.com/codex/mcp/)
- [Téléchargements référencés par FFmpeg](https://ffmpeg.org/download.html) et [distribution Gyan pour Windows](https://www.gyan.dev/ffmpeg/builds/)
