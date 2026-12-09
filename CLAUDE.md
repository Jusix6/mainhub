# MAINHUB – Jusis persönliche Website

Persönlicher Hub für Jusi (Justin), Kreativer aus der Schweiz (Apps, Games, Musik, Videos,
digitale Produkte, Experimente). Die Seite ist Portfolio, Verkaufs-Einstieg
(App Store, Gumroad, Streaming) und Content-Hub (YouTube, Twitch, Devlog) in einem.

Auf der Website heisst er überall **Jusi**, nie Justin (Name, vCard, OG-Bild,
Dateinamen). Der Name kommt aus `src/data/site.ts` und `scripts/og-default.mjs`.

Sprache der Website: **Englisch**. Sprache der Zusammenarbeit im Chat: Deutsch.
Kommentare und Code auf Englisch.

## Stack und feste Entscheidungen

- **Astro 5**, statischer Output (`output: 'static'`), TypeScript strict.
- **Content Layer**: Projekte und Updates sind Markdown-Dateien in Content
  Collections, Schema in `src/content.config.ts` mit Zod. Der Build muss bei
  fehlerhaftem Frontmatter scheitern.
- **Kein UI-Framework** (kein React/Vue/Svelte). Interaktives (Filter, Menü,
  Kartendrehung) sind kleine Vanilla-Scripts in `<script>`-Tags der Komponenten.
- **Eigenes CSS mit Design-Tokens** in `src/styles/tokens.css`. Kein Tailwind,
  keine CSS-Frameworks. Scoped Styles in `.astro`-Dateien, globale Regeln nur in
  `src/styles/global.css`.
- **Fonts selbst gehostet** über `@fontsource`-Pakete. Keine Google-Fonts-Requests.
- **Bilder** liegen in `src/assets/` und laufen durch Astros `<Image>` bzw. den
  `image()`-Schema-Helper. Nichts Grosses in `public/`.
- **View Transitions** über Astros `<ClientRouter />` für Seitenwechsel.
- **Keine externen Requests zur Laufzeit**, ausser eingebettete YouTube-Player
  (nur über `youtube-nocookie.com`) und dem Thumbnail eines nach dem Build
  hochgeladenen Videos (`i.ytimg.com`). Den YouTube-Feed liest der Build und
  der Worker-Cron, nie der Browser.
- **Kein Tracking-Script.** Falls Statistik gewünscht: Cloudflare Web Analytics,
  sonst nichts.
- **Deployment**: Cloudflare Workers mit Static Assets, kein Adapter. Der
  einzige Server-Code ist `worker.js` (Apex-Redirect, sonst Durchreichen an
  die Assets). Git-Integration mit `Jusix6/mainhub`, Push auf `main` = Deploy.
  Build `npm run build`, Deploy `npx wrangler deploy`, Konfig in `wrangler.jsonc`.
  Details und Checkliste in `DEPLOY.md`. **Nie `astro add cloudflare`
  ausführen**, die Seite bleibt statisch.
- **Domain**: `https://www.jxsi.ch` (kanonisch, in `astro.config.mjs`,
  `src/data/site.ts` und `worker.js`). Beide Hosts stehen als `routes` mit
  `custom_domain: true` in `wrangler.jsonc`; Wrangler legt DNS und Zertifikat
  beim Deploy an. Apex `jxsi.ch` → www macht `worker.js` per 301. `_redirects`
  kann das nicht (Workers erlauben dort nur relative Ziele).
- Paketmanager: **npm**. Lockfile committen.

## Befehle

```bash
npm install          # Abhängigkeiten
npm run dev          # Dev-Server auf http://localhost:4321
npm run build        # astro check, astro build, dann scripts/csp.mjs (CSP-Hashes in dist/_headers)
npm run preview      # dist/ lokal ansehen
npm run og           # Standard-OG-Bild neu erzeugen (nach Änderung von Name/Tagline)
npm run shots -- <steps.json>   # Screenshots für Update-Einträge (headless Chrome, siehe scripts/screenshots.mjs)
npm run deploy       # Build + direkter Upload in den Cloudflare Worker (braucht `npx wrangler login`)
npm run fun          # Worker + Durable Object lokal (wrangler dev) als fun.jxsi.ch auf http://localhost:8787, braucht vorher `npm run build`
npm run fun:www      # dasselbe als www.jxsi.ch (zum Prüfen der /fun- und /library-Weiterleitung)
npm run library      # dasselbe als library.jxsi.ch
npx astro check      # Typen und Content-Schemas prüfen
```

`npm run dev` und `npm run preview` kennen weder den Worker noch die API: die
Fun-Spiele zeigen dort "counter unreachable". Alles mit `/api/*` oder dem
Fun-Host wird mit `npm run fun` geprüft (Daten liegen lokal in `.wrangler/state`).
Wrangler läuft als `node.exe` weiter und startet `workerd` neu: zum Stoppen die
`node`-Prozesse mit `wrangler` in der Kommandozeile beenden, nicht nur `workerd`.

Vor jedem "fertig" muss `npm run build` ohne Fehler und ohne Warnungen laufen.
Einzige bekannte Ausnahme: `[WARN] Failed to revalidate cached remote image
https://i.ytimg.com/... The request was redirected.` bei wiederholten lokalen
Builds. Astro 5.18 wertet die 304-Antwort von YouTube fälschlich als Redirect
(`astro/dist/assets/build/remote.js`), nutzt dann den Cache und baut korrekt
weiter. Auf Cloudflare tritt sie nie auf (kein Cache). Verschwindet lokal mit
`rm -rf node_modules/.astro`.

Node wird über **fnm** verwaltet (installiert per winget, Node 24 LTS, siehe
`.node-version`). In neuen PowerShell-Fenstern lädt das Profil fnm automatisch.
Falls `node` in einer Shell fehlt: `fnm env --use-on-cd | Out-String | Invoke-Expression`.
Absoluter Pfad als Notnagel: `%APPDATA%\fnm\node-versions\v24.21.0\installation`.

npm blockiert Install-Skripte neuer Pakete standardmässig. Nach `npm install`
die Warnung prüfen und mit `npm install-scripts approve <paket>` freigeben,
dann `npm rebuild <paket>` (bereits freigegeben: sharp, esbuild, workerd).
Nach jedem Update: `npm audit` muss sauber sein.

## Ordnerstruktur

```
F:\MAINHUB\
├─ public/                    # favicon.svg (Logo als SVG nachgebaut), apple-touch-icon.png, _headers (Cloudflare), sonst nichts
├─ wrangler.jsonc             # Cloudflare Worker: Assets aus dist/, Custom Domains
├─ worker.js                  # Apex-Redirect jxsi.ch → www, sonst Assets
├─ DEPLOY.md                  # Deploy-Anleitung und Checkliste
├─ scripts/og-default.mjs     # erzeugt src/assets/og-default.png
├─ scripts/logo-icons.mjs     # erzeugt src/assets/logo.png (Nav-Logo) und public/apple-touch-icon.png aus der Logo-Masterdatei
├─ scripts/cover-from-icon.mjs # 16:10-Cover aus einem quadratischen App-Icon
├─ scripts/fun-thumbs.mjs     # zeichnet die 16:9-Thumbnails der Spieleliste auf fun.jxsi.ch
├─ scripts/library-og.mjs     # Vorschaubilder der Bibliothek (Regal, Flaggen-Buch) in src/assets/library/
├─ scripts/tiny-island-art.mjs   # Vorschaubild + Thumbnail von Tiny Island aus dem echten Spielcode
├─ scripts/import-world-flags.mjs # 203 Flaggen nach src/assets/flags/ plus world-flags.json und library/flags.json
├─ scripts/music-import.mjs   # `npm run music`: music-inbox/ → MP3s, Cover, src/data/music.json, neue records/*.md
├─ music-inbox/               # nicht in Git: Jusis Roh-Audio (WAV) und Cover, ein Ordner pro Platte
├─ src/
│  ├─ content.config.ts       # Collections: projects, updates
│  ├─ content/
│  │  ├─ projects/            # eine .md pro Projekt, Dateiname = slug
│  │  ├─ updates/             # eine .md pro Devlog-Eintrag, YYYY-MM-DD-slug.md
│  │  ├─ legal/               # Rechtstexte je App, Dateiname = slug unter /privacy/
│  │  ├─ records/             # eine .md pro Platte (Single/EP/Album) für /music
│  ├─ assets/
│  │  ├─ projects/<slug>/     # cover.png + Galeriebilder je Projekt
│  │  └─ updates/             # optionale Cover für Devlog-Einträge
│  ├─ data/
│  │  ├─ site.ts              # Name, Bio, Kontakt, Socials, YouTube-Channel-ID
│  │  ├─ categories.ts        # Kategorien: slug, label, Farbe, Icon
│  │  ├─ statuses.ts          # Status: slug, label, Farbe
│  │  ├─ linkTypes.ts         # Link-Typen: slug, label, Icon, Farbe
│  │  └─ ui.ts                # alle UI-Strings (vorbereitet für spätere DE-Version)
│  ├─ components/             # ProjectCard, FilterBar, LinkButton, StatusBadge,
│  │                          # BusinessCard, Sticker, Nav, Footer ...
│  ├─ layouts/
│  │  ├─ Base.astro           # <head>, Nav, Footer, Skip-Link
│  │  └─ Bare.astro           # ohne Nav/Footer, für /card
│  ├─ pages/
│  │  ├─ index.astro          # Startseite = Visitenkarte (CardScreen)
│  │  ├─ hub.astro            # Der Hub (ehemalige Startseite)
│  │  ├─ projects/index.astro # Übersicht mit Filter
│  │  ├─ projects/[slug].astro
│  │  ├─ updates/index.astro
│  │  ├─ updates/[slug].astro
│  │  ├─ links.astro          # Linktree-Ersatz + Kontakt
│  │  ├─ card.astro           # Alias von / für gedruckte QR-Codes
│  │  ├─ contact.vcf.ts       # vCard aus site.ts
│  │  ├─ rss.xml.ts
│  │  ├─ robots.txt.ts       # Sitemap-URL aus `site` in astro.config
│  │  └─ 404.astro
│  ├─ lib/                    # youtube.ts (Feed beim Build), helpers
│  └─ styles/
│     ├─ tokens.css           # Design-Tokens (siehe unten)
│     └─ global.css           # Reset, Basis-Typo, Utilities
├─ astro.config.mjs
├─ CLAUDE.md
└─ package.json
```

**Grundregel:** Neues Projekt = neue Markdown-Datei + Bilderordner. Neue Kategorie,
neuer Status oder neuer Link-Typ = ein Eintrag in `src/data/`. Layout- und
Komponenten-Code wird dafür nie angefasst.

## Routen

| Route              | Inhalt |
|--------------------|--------|
| `/`                | Startseite = die Visitenkarte im Vollbild (Bare-Layout, JSON-LD Person), "Explore the site" → `/hub` auf der Kartenrückseite. Gruss bei `?src=print` |
| `/hub`             | Der Hub: Karte als Hero, Kategorien, Featured-Projekte, drei Fun-Karten (Color Hunter, Paint the Flag, The Button → fun.jxsi.ch), letzte 2 Updates, YouTube-Video, Twitch. "Home" in der Nav zeigt hierhin |
| `/projects`        | alle Projekte, Filter nach Kategorie und Status, Zustand in der URL (`?cat=games&status=released`) |
| `/projects/[slug]` | Cover, Tagline, Status, Body, Galerie, Link-Buttons, zugehörige Updates |
| `/updates`         | Devlog chronologisch, optional `?project=slug` |
| `/updates/[slug]`  | Einzelner Eintrag |
| `/links`           | alle Social- und Shop-Links + Kontakt |
| `/music`           | Jusis Beats als Platten (Plan «Plattenspieler-Seite», Phasen A–G; A fertig: Plattenliste + Player ohne 3D, bleibt später der Rückfall unter dem 3D-Raum). Wellenform zum Springen (Pfeiltasten, Ziehen), Platte gleitet aus der Hülle und das Label dreht mit 33⅓ (1.8 s pro Umdrehung, nur beim Abspielen, nicht bei reduced motion). Audio-Logik ohne UI in `src/lib/music-player.ts` (Events track/state/time/end/error, ein `<audio>`-Element, streamt), Daten in `src/lib/music.ts`. Phase B: der Plattenspieler entsteht per Code in Blender (`scripts/turntable/build_turntable.py`, Blender 5.2 über das Blender-MCP: `exec(open(...).read())`, baut die Collection «Turntable» jedes Mal neu; echte Masse in Metern, 12-Zoll-Platte, Tonarm 236 mm effektiv mit 15 mm Überhang und 22° Kröpfung; Hierarchie für die Animation: `Platter` dreht um Z, `Tonearm` (Gier, Ursprung im Drehpunkt) → `TonearmLift` (Rotation X) → Rohr/Headshell, `DustCover` Ursprung auf der Scharnierachse; Label-UV: 100-mm-Label = ganzes Cover). `scripts/turntable/studio.py` baut Hohlkehle, Licht und 7 Kameras und rendert mit `shot(name)` (Cycles OptiX, AgX) nach `music-3d/renders/`; `music-3d/` (.blend, Renders) ist nicht in Git. Phase C: `scripts/turntable/build_room.py` baut den Hörraum (Collections «Room» + «RoomRig», baut den Plattenspieler mit und stellt ihn aufs Sideboard; lädt build_turntable.py mit `__name__='lib'` nur für die Helfer): Nussbaum-Sideboard mit offenem Plattenfach, Verstärker, zwei Regallautsprecher, Wandleiste mit Jusis Platten frontal (`Sleeve_<slug>`, Cover per planarer UV), Bilderleuchte, Stehlampe, Pflanze, Fenster links. `shot(name)` (room/setup/ledge/crate/turntable) blendet «Studio» und Blenders Default-«Collection» (1000-W-Licht!) aus und schreibt `music-3d/renders/room-<name>.png`. Nussbaum-Maserung hängt an Objektkoordinaten: für Flächen in anderer Richtung die Varianten WalnutH/V/Y nehmen, sonst fleckig. Phase D (3D im Browser): `scripts/turntable/export_web.py` (im Blender-MCP ausführen) fügt die statischen Teile zu Gruppen zusammen (floor/walls/sideboard/records/speakers/amp/ledge/decor/deck), wickelt sie ab und backt Cycles-DIFFUSE (Licht + Farbe) je Gruppe in `bake-<gruppe>.png` (Strahlung ÷ 2, sRGB), rendert `env.hdr` (360° vom Plattenspieler aus) und exportiert `room.glb` ohne Bilder (CSP bleibt streng: die Seite lädt jede Textur selbst) nach `music-3d/web/`; danach `npm run music:room` → WebP + GLB + HDR + Poster nach `src/assets/music/room/` (per `?url` gehasht in /_astro/). `src/lib/music-room.ts` (per import() geladen): gebackene Gruppen = schwarze Basis + emissiveMap×2 + Spiegelung aus env, Metalle und alles Bewegliche (Platter dreht um lokales Y, Tonarm, `Sleeve_*`-Slots auf der Leiste, neueste Platte links) nur über env.hdr; Kamera = Blender-Kamera `RoomCam_room` (schmal: `RoomCam_setup`), horizontales Blickfeld bleibt, leichte Maus-Parallaxe, Loop schläft wenn nichts sich bewegt. **Interaktion (Phase E):** Klick auf ein Cover auf der Leiste (oder in der Liste) = Arm parkt, alte Platte zurück in die Hülle und auf die Leiste, neue Hülle kommt vor den Plattenspieler, Platte raus und auf den Teller, Hülle lehnt hinter dem Plattenspieler an der Wand, Arm schwenkt ein und senkt sich, erst dann Ton (ca. 3 s bis Ton, Wechsel ca. 6 s). Klick auf Teller/Platte oder die lehnende Hülle = Pause/weiter (Arm hebt sich, Teller läuft aus). Tonarm folgt dem Fortschritt (Radius 146→64 mm, Winkel per Kosinussatz `yawFor`), Ende = Arm parkt. Tonhöhe: `music-player.ts` `preservesPitch=false` + `ramp()` (Anlauf 0.45→1 in 900 ms, Auslauf →0.25 in 850 ms). Steuerung in music.astro: `run()` reiht Bewegungen nacheinander, ein neuer Klick ersetzt wartende; `unlock()` im Klick für iOS. Reduced Motion: alle Tweens sofort, kein Tonhöhen-Effekt. Lokal: `window.musicRoom` (state(), look(), at()) zum Testen. **Alben (Phase F):** Tracks haben eine Seite (`side: A|B` im Record, sonst teilt `music.ts` `splitSides` in zwei etwa gleich lange Seiten; Singles nur A); die Liste zeigt «Side A/B» als Zwischentitel (ein Zähler über beide `ol`). Tonarm-Position = Track auf der Seite + Anteil (`Needle`), Rillen-Layout `layout()` in music-room.ts: ganze Seite von 146 bis 64 mm, Tracks nach Länge, dazwischen 1,6 mm glatte Bänder (Ringe aus `RingGeometry` mit Spiegel-Material, Seite A oben, B unten auf der Platte, plus Ein- und Auslaufrille; Vinyl selbst Rauheit 0.3). Label = Canvas aus Cover + «SIDE A/B» + «33⅓ RPM». Seitenende: `MusicPlayer.holdAt` hält vor dem ersten Track der anderen Seite und meldet `side` → Arm parkt, Platte wird angehoben (9 cm, sonst taucht die Kante beim Drehen in den Teller), um die Welt-X-Achse zur Kamera hin umgedreht (Label wechselt hochkant), abgelegt, Arm senkt sich. Ohne 3D-Raum spielt das Album einfach durch. Klick auf einen Track / Zurück / Weiter mit Raum = `cue()`: Nadel hoch (Stille, Teller dreht weiter), Arm schwenkt zum Band, Nadel runter, Ton ohne Anlauf; andere Seite = umdrehen; mehrfach Weiter zählt mehrfach (`aim`). **Feinschliff (Phase G):** `src/lib/music-sfx.ts` = Vinyl-Geräusch per Web Audio ohne Dateien (Knistern als 4-s-Puffer in Schleife, `playbackRate` und Lautstärke folgen der Tellerdrehzahl; Plopp beim Aufsetzen, Tick beim Abheben; der Raum meldet es über `opts.sound`; Schalter «Vinyl crackle» unter dem Player, erst sichtbar mit Raum, `localStorage` `jxsi_music_vinyl`; `unlock()` in jedem Klickpfad). Media Session (Titel, Cover, Play/Pause/Vor/Zurück/Seek, Position). Hinweis «Turning the record over…» im Stage-Status (aria-live). Lampenschirm = Vertex-Farben nach Höhe und Blickwinkel (`glowShade`, an poster.png angeglichen). Kleinere Downloads: `npm run music:room` schickt room.glb durch `@gltf-transform` (Dev-Abhängigkeit; dedup/weld/prune mit `keepAttributes`, sonst verschwinden die UVs, weil die Datei keine Texturen hat; Normalen 8 bit; UVs innerhalb 0..1 selbst als uint16 normalisiert, keine Textur-Transformation nötig; Positionen bleiben float, damit kein Knoten eine Skalierung bekommt) und env.hdr ist 512×256 (export_web.py; sah gleich aus wie 1024): Raum zusammen 2,6 statt 4,1 MB. OG-Bild `src/assets/music/music-og.jpg`, Update-Post `2026-12-05-music` (URL /updates/music) mit Bildern aus `npm run shots` (Stage per JS auf Vollbild, Klick per `dispatchEvent` auf das Canvas, `media` no-preference). Lokal zusätzlich `window.musicRoom.api` (die Room-Methoden) und `window.musicVinyl`. AgX ohne «Medium High Contrast» in three → CSS `filter: contrast()` auf dem Canvas. Poster = Cycles-Render, bleibt ohne WebGL2; bei Save-Data erst auf Knopfdruck. Music-Kachel im Hub und auf /creative/tiles führt hierhin (`href` in categories.ts), der Music-Filter auf /projects zeigt einen Hinweis-Link. JSON-LD `MusicPlaylist` Verbesserungen danach: Lautstärke-Regler im Deck (`MusicPlayer.volume`, Quadrat-Kurve, localStorage `jxsi_music_volume`, auch VinylSound.setVolume; auf iOS versteckt, `volumeWorks`). Platte gleitet seitlich (lokal +X) aus der Hülle, eine Clipping-Plane (`cutAt`) schneidet den Teil in der Hülle weg. Pflanze = Bogenhanf (`build_plant`/`mat_leaf`). Nach dem Backen liegt die Collection «Web» über dem Raum: vor `shot()` ausschliessen, sonst Z-Fighting im Poster. Dev: `musicRoom.slow(k)` (Zeitlupe), `musicRoom.slide(k)` (Platte halb aus der Hülle). Der Browser-Pane rendert im Hintergrund nicht: Animations-Checks per `npm run shots`. Neue Platte: Ordner in music-inbox/ (Alben: Dateien nummerieren, «01 Name.wav»), `npm run music -- <Ordner>`, dann die .md in src/content/records/ von Hand (kind single/ep/album/soundtrack, `project:` verlinkt die Projektseite). Die Leiste: `build_room.py` liest die Reihenfolge selbst aus den records/*.md (neueste links, wie die Seite); mehr als 4 Hüllen überlappen, dann Leiste/Abstand anpassen. Danach Raum neu backen: geht auch ohne offenes Blender im Hintergrund (`blender.exe -b music-3d/turntable.blend --python <skript>`, das export_web.py mit `__name__="lib"` lädt, `run()`, «Web» ausschliessen, `g["shot"]("room")`, speichern; ~2 min), dann `npm run music:room`. |
| `/tv`              | JXSI TV (Plan in Chat, Phasen 1–6, Option A: YouTube-Player im 3D-Röhrenfernseher, nichts über dem Player, CRT-Effekte nur wenn kein Video läuft). Phase 1: 3 Sender = 3 Playlists (`npm run tv` → `scripts/tv-import.mjs` liest die öffentliche Playlist-Seite ohne API-Schlüssel, ytInitialData `lockupViewModel`, prüft jedes Video per oEmbed, schreibt `src/data/tv.json`, eine Zeile pro Video; mehr als 100 Videos pro Playlist bricht ab, Fortsetzung fehlt). Programm aus der Uhr (`src/lib/tv-schedule.ts`: Zyklen ab 2026-01-01 UTC, pro Zyklus gemischt mit Seed Kanal+Zyklus, nie dasselbe Video über die Naht), Tests mit `npm test` (node --test, Node liest das .ts selbst). `src/lib/tv-player.ts` steuert youtube-nocookie über postMessage (kein iframe_api-Script, CSP unverändert); das iframe entsteht erst im Klick «Switch on» (allow=autoplay → Ton), weitere Videos per loadVideoById ins selbe iframe; Abweichung > 4 s → seekTo. Bildschirm 4:3 (hält den Player auch bei 360 px ≥ 200 px hoch, YouTube-Regel). Dev-Hook `window.tv.toEnd(s)` / `tv.state()`. Phase 2: der Fernseher per Code in Blender, `scripts/tv/build_tv.py` (nutzt die Helfer/Materialien von build_turntable.py als Lib mit `L["COL"]="TV"`; Collection «TV», eigene Datei `tv-3d/tv.blend`, Renders `tv-3d/renders/`, gitignored). 20-Zoll-4:3-Röhre in Nussbaum-Hülle, Bedienfeld rechts, Zimmerantenne; Namen fürs Web: `TV_Glass` (gewölbte Röhre), `TV_ScreenRect` (Empty mit width/height/radius = wo der Player hinkommt), `TV_KnobChannel` (Rastungen CHANNEL_ANGLES, dreht um lokales Z), `TV_KnobVolume`, `TV_PowerButton` (Prop press), `TV_PowerLed` (Material TV_Led). Läuft auch ohne offenes Blender: `blender.exe -b --python <skript>`, das build_tv.py mit `__name__="__main__"` ausführt und `shot(name, screen=True)` aufruft (~4 s pro Bild). Blenders Startszene (2-m-Würfel!) wird in build() entfernt. Phase 3: die Ecke drumherum, `scripts/tv/build_tv_room.py` (andere Ecke derselben Wohnung wie /music: nutzt build_room.py als Lib mit eigenem WALL_Y/ROOM_X/WIN, Collection «TVRoom»; Nussbaum-TV-Möbel mit offenem Fach, Videorekorder «12:00», VHS, Pilzlampe, Fernbedienung, Teppich, Bogenhanf, Stehlampe, Testbild-Print; «TVRig» mit Licht und Kameras `TVCam_main`/`TVCam_watch` fürs Web, `_vcr`/`_wide` nur Renders). Web-Export `blender -b --python scripts/tv/export_tv_web.py [-- samples]` (lädt export_web.py als Lib mit `NO_ROOM`, ersetzt GROUPS/members/env_map/export; baut, backt 6 Gruppen nach `tv-3d/web/`, env.hdr vor dem Bildschirm, room.glb mit Extras, Poster `tv-3d/renders/room-main.png`; GPU-Bake bei 768 Samples ist einmal nach «decor» abgestürzt (Exit 4), dann neu starten), dann `npm run tv:room` → `src/assets/tv/room/` (dasselbe music-room.mjs mit Argumenten). Nicht gebacken (eigenes Material): Glas, beide Knöpfe, Power-Taste+LED, Antenne, TV_ScreenRect. Die gejointen Kopien behalten ihre eigenen UVs als «Orig» (Render-UV fürs Backen: Testbild und Blattbänder sind UV-basiert), vor dem glb gelöscht. Phase 4: `src/lib/tv-room.ts` (wie music-room.ts: Bakes als Emissive, Metalle/Glas mit env.hdr; Metall-Bakes sind schwarz, darum bleiben die Namen in `METAL` echtes Metall). Das Bild ist kein WebGL: dasselbe `[data-screen]`-Element (mit dem iframe) liegt über dem Canvas und wird per CSS `matrix3d` (Viereck-Abbildung `quadMatrix`) auf die vier Ecken von TV_ScreenRect gelegt, jeden Frame; das iframe wird nie im DOM verschoben (würde neu laden). Eingeschaltet fährt die Kamera frontal vor den Bildschirm (Bild 80 % der Höhe, auf schmalen 92 % der Breite → bei 360 px 296×222, YouTube-Regel ≥ 200 px); Elementgröße = Bildgröße in dieser Ansicht. Ecke: Kamera TVCam_main wie das Poster (object-fit cover, 16:10, mobil 4:5), Parallax nur dort. Klick auf den Fernseher schaltet ein, auf die Power-Taste auch aus. `data-mode` flat|3d: flat ohne WebGL 2, bei Fehler, mit Save-Data bis zum Button. Dev-Hook `window.tvRoom`. Phase 5: Bedienung. Senderknopf (dreht in die Rastung, Klick = nächster Sender), Lautstärkeknopf (Klick links/rechts der Mitte = ±10), Power-Taste fährt rein, alles auch im 3D anklickbar; in der Nahansicht ist auf breiten Canvas das Bedienfeld mit im Bild (solange das Bild ≥ 62 % der Höhe hat). Leiste: Sender, Lautstärke-Slider + Stumm (`jxsi_tv_volume` in localStorage), Ein/Aus. Tasten 1–3, P, + −, M. `src/lib/tv-sfx.ts` (Web Audio: Klacken + Entmagnetisier-Brummen an, Pop + Zap aus, Rastklick, Rauschen), `src/lib/tv-static.ts` (Schnee auf Canvas im Bildschirm-Element, mind. 450 ms beim Umschalten, Zusammenfallen zum Punkt beim Ausschalten). Während Schnee ist der Player nur `opacity: 0`, NICHT visibility:hidden (Chrome drosselt versteckte Cross-Origin-iframes → YouTube startet das nächste Video nie). Bleibt der Player hängen (Tipp nötig), wird er trotzdem gezeigt. Phase 6 (Launch): in der Sitemap, Videos-Kachel führt hierhin (`href: '/tv'` in categories.ts), der Videos-Filter auf /projects zeigt einen Hinweis-Link (FilterBar: alle Kategorien mit eigener Seite). OG-Bild `src/assets/tv/tv-og.jpg` (Blender-Render der Ecke mit eingeschaltetem Bildschirm, `tv-3d/renders/room-main-on.png`, 1200×630 zugeschnitten), JSON-LD BreadcrumbList + CollectionPage mit den 3 Playlists, Update-Post `2026-12-08-jxsi-tv` (Bilder per `npm run shots`, Bühne per JS auf Vollbild; `"mobile": false` in steps.json, weil YouTube mit Handy-Emulation oft einen Tipp will). Poster-Fehler behoben: env_map() schaltete `TV_ScreenCutter` danach sichtbar → weisser Bildschirm im Poster; nur das Poster neu: `blender -b tv-3d/tv.blend --python scripts/tv/export_tv_web.py -- --poster`, dann `npm run tv:room`. Neue Videos kommen nur mit `npm run tv` + Build ins Programm. |
| `/privacy/[slug]`  | Rechtstexte aus der `legal`-Collection, z. B. `/privacy/forgot` |
| `/card`            | Alias der Startseite (gleiche `CardScreen`-Komponente, Canonical → `/`), damit gedruckte QR-Codes auf `/card?src=print` weiter funktionieren |
| `/fun`, `/fun/*`   | Nur im Build: Quelle für `fun.jxsi.ch` (siehe unten). Auf www leitet der Worker nach `fun.jxsi.ch/*` um |
| `/library`, `/library/*` | Nur im Build: Quelle für `library.jxsi.ch` (siehe unten). Auf www leitet der Worker nach `library.jxsi.ch/*` um |
| `/contact.vcf`     | vCard-Download |
| `/rss.xml`         | Feed der Updates |
| `/robots.txt`      | generiert, Sitemap-Link aus `site` |

**SEO/Social:** Jede Seite hat Canonical, OG- und Twitter-Tags (`Head.astro`).
OG-Bild: Projekt-Cover auf Detailseiten, Update-Cover falls vorhanden, sonst
`src/assets/og-default.png`. Startseite trägt JSON-LD `Person`. Cover-Bilder
morphen per `transition:name="cover-<slug>"` von der Karte zur Detailseite.

Alle Routen auf Englisch, kleingeschrieben, keine Trailing-Slashes.

### Fun-Subdomain `fun.jxsi.ch`

Browser-Spiele ohne Account. Die Seiten liegen unter `src/pages/fun/` (Layout
`src/layouts/Fun.astro`, eigener kleiner Header, kein Hauptmenü) und landen im
Build unter `dist/fun*`. `worker.js` bedient den Host `fun.jxsi.ch` aus genau
diesen Dateien: `fun.jxsi.ch/` → `dist/fun.html`, `fun.jxsi.ch/the-button` →
`dist/fun/the-button.html`; `/_astro/*`, `favicon.svg` und `apple-touch-icon.png` sind geteilt.
`www.jxsi.ch/fun/*` leitet nach `fun.jxsi.ch/*` um, die Sitemap lässt `/fun`
aus (Filter in `astro.config.mjs`), Canonical ist die Fun-URL (`SITE.fun.url`).
Erreichbar von der Hauptseite über den Nav-Punkt "Fun" (absolute URL) und die
Teaser-Karten auf `/hub` (Color Hunter, Paint the Flag, The Button). Links zwischen Fun-Seiten sind **relativ** (`the-button`, `./`), damit sie auf
beiden Hosts stimmen; zurück zur Hauptseite absolut (`SITE.url`).

| Route (fun-Host)  | Inhalt |
|-------------------|--------|
| `/`               | Liste der Spiele (`src/pages/fun/index.astro`) im Stil eines Video-Feeds: Filter-Chips (All/Daily/Everyone together/Quick, per `data-tags`), 2 Spalten ab 760px, grosse 16:9-Thumbnails mit Eck-Badge (Daily/Live/0:10, «New» für das neueste Spiel), darunter Logo-Avatar, Titel, Tagline, Meta-Zeile ("JXSI · … · 5 days ago", relatives Datum clientseitig aus `added`). The Button zeigt die Live-Klickzahl aus `/api/the-button`. Thumbnails `src/assets/fun/thumbs/*.png` (1280×720) zeichnet `scripts/fun-thumbs.mjs` (SVG → PNG mit sharp, Systemschrift Arial Black); neues Spiel = Eintrag in `games` plus Thumbnail im Skript, Ecke unten rechts und oben rechts frei lassen (Badges) |
| `/colors`         | Color Hunter (alle 4 Phasen, Plan im Doc "Color Hunter – Umsetzungsplan"): Vollbild-Layout (Fun-Layout mit `bare`: ohne Kopf/Fuss, eigene kompakte Leiste mit FUN-Link, Fortschritt, Modus und Main-Site-Link; Seite genau 100dvh, nur die Farbliste scrollt; Knopf für Browser-Vollbild, wo `document.fullscreenEnabled`), Spielfläche im Stil von Infinite Craft, Farben aus der Seitenliste auf das Brett ziehen (oder antippen), einen Tropfen auf einen anderen fallen lassen, beide verschmelzen; Doppelklick kopiert, zurück in die Liste ziehen entfernt, Brett wird gespeichert. Gemischt wird wie Malfarbe (`spectral.js`, MIT, Kubelka-Munk). Die Mischung zählt für die nächste benannte Farbe, wenn sie innerhalb deren Toleranz `tol` liegt (OKLab-ΔE), sonst landet sie in der Palette (8 Plätze, älteste fliegt raus). Seltenheit aus den Mindest-Mischschritten ab den 5 Startfarben (Common 1–2, Uncommon 3–4, Rare 5–7, Legendary 8+), Toleranz nach Stufe 0.06/0.04/0.025/0.015, vom Build-Skript nur so weit gelockert, dass jede Farbe mit allen Freischaltungen treffbar ist. Sammelbuch mit Familien, «???»-Feldern (Rahmenfarbe = Seltenheit), Detailansicht und Hinweisen (alle 10 gemischten Funde einer, deckt eine verschwommene Vorschau auf). Meilensteine: 25 +4 Plätze, 75 Mischverhältnis 1:1/1:2/1:3, 150 Magenta, 250 Cyan, 400 Heiss/Kalt-Thermometer, 600 +8 Plätze. Farbliste `src/data/colors.json` aus `scripts/build-colors.mjs` (Quelle `scripts/data/xkcd-colors.txt`, CC0; Fäkal-Namen gefiltert; 7 Neontöne fliegen raus, weil keine Pigmentmischung sie trifft; 927 Farben). Abweichung vom Plan: keine 45-%-Nachbarregel, weil die xkcd-Farben im Median nur ΔE 0.015 auseinanderliegen; stattdessen gewinnt immer die nächste Farbe. **Daily** (Umschalter Collect/Daily, `?mode=daily`): eine Zielfarbe für alle (`dailyPick` aus `src/lib/daily.ts`, Tag 1 = 2026-11-13, Wechsel Mitternacht Zürich), Common/Uncommon, montags eine Rare; nur Farben, die das Build-Skript in höchstens drei Mischebenen aus den Startfarben trifft (`daily` in colors.json, 589 + 80 Montags-Kandidaten). Start nur mit den 5 Grundfarben, alle Verhältnisse, eigene Tagesmischungen; Anzeige «87 % match» (97 % = Toleranz der Zielfarbe), Emoji-Reihe pro Mischung, beim Treffer Name, Eintrag ins Sammelbuch, Teilen-Text, Streak und Bestwert. Kleine synthetische Sounds per Web Audio (Mischen, Fund, Meilenstein), Stummschalter. Export/Import des Spielstands als Code `CH1:…` (Base64-JSON, beim Import gefiltert). Vorschaubild `src/assets/fun/colors-og.png`. Verlinkt in der Spieleliste und als Karte auf `/hub`. Spielstand in `localStorage` (`jxsi_colors_v1`, `jxsi_colors_daily`, `jxsi_colors_daily_stats`, `jxsi_colors_sound`). Paint the Flag nutzt dieselben Tages-Helfer aus `src/lib/daily.ts`. Kurzlink `jxsi.ch/colors` |
| `/flag`           | Paint the Flag, ein Daily-Game: jeden Tag vier Flaggen, eine pro Stufe, für alle gleich (`dailyFlag` in `src/data/flags.ts`, Tageswechsel Mitternacht Zürich, Tag 1 = 2026-11-08, jede Stufe läuft eine gemischte Reihenfolge ohne Wiederholung durch). Pro Stufe und Tag ein gewerteter Versuch, Ergebnis samt Bild in `localStorage` (`jxsi_flag_daily`), Serie in `jxsi_flag_streak`. Practice-Modus unbegrenzt, `?f=<code>` öffnet eine Flagge dort. Stufen richten sich zuerst danach, wie bekannt eine Flagge ist, erst dann nach dem Malaufwand: **Easy** kennt jeder, Streifen und Kreuze (Japan, Schweiz, Frankreich, Deutschland); **Medium** bekannt, aber mehr zu malen oder etwas weniger berühmt (Norwegen, Griechenland, Chile, Vietnam); **Hard** komplizierte Flaggen (UK, USA, China) und solche, die man wirklich kennen muss (Mali, Gabun, Katar, Seychellen); diese drei von Hand als Formen, nur Palettenfarben, exakte Kopie = 100 %. **Impossible** = alle 197 Länder (UN + Vatikan, Palästina, Taiwan, Kosovo) als echte SVGs in `src/assets/flags`, importiert mit `scripts/import-world-flags.mjs` (gemeinfrei, Quelle npm `svg-country-flags`, nur zum Import mit `--no-save` installieren); exakte Kopie ≥ 95 %, weil echte Farben ausserhalb der Palette liegen; nicht rechteckige Flaggen (Nepal) bekommen ihren echten Umriss. Bewertung `scorePainting`: pro Farbfläche der echten Flagge der Anteil in dieser Farbe (ähnliche Farben Teilpunkte, Ungemaltes falsch), Flächen gleich gewichtet; bei SVG-Flaggen zählen Palettenfarben ab 1,5 % Fläche. Teilen: 1200×630-Bild "Mine vs. echt", Text mit Daily-Nummer und Stufe, Kurzlink `jxsi.ch/flag`. Neue Flaggen in einer Stufe mischen deren künftige Tage neu |
| `/tiny-island`    | Tiny Island (alle 6 Phasen, Plan im Doc "Tiny Island – Umsetzungsplan"; in der Spieleliste als neuestes Spiel ohne Badge, das Fun-Layout kann mit `noIndex` Seiten im Bau verstecken): Insel-Simulation zum Zuschauen im Stil von WorldBox (eigene Umsetzung). Vollbild-Canvas (Fun-Layout `bare`), Code in `src/lib/tiny-island/` (TypeScript statt Vanilla JS wie im Plan): `rng.ts` (Seed → Zufall, FNV-1a + `mulberry32` aus `daily.ts`), `noise.ts` (eigenes Simplex-Rauschen), `world.ts` (160×100 Kacheln à 8 px: tiefes/seichtes Wasser, Sand, Gras, Wald, Berg; Inselgenerator mit Abfall zum Rand, Pinsel, Wald breitet sich auf Gras mit ≥ 2 Waldnachbarn aus), `sim.ts` (feste Ticks 10/s × Tempo 0/1/3/10, 1 Tag = 10 s, 1 Jahr = 30 s, Dunkelheit für die Nacht), `camera.ts` (Ziehen, Mausrad/Pinch, Zoom 1–6×, auf kleinen Schirmen auch darunter), `render.ts` (Karte als Pixelpuffer im Offscreen-Canvas, nur geänderte Kacheln neu, Bäume/Berge als 8×8-Sprites, Schaum an Küsten, Schnee innen in Gebirgen, Nacht-Overlay), `ui.ts` (seit dem UI-Update eine Leiste unten wie in Sandbox-Spielen: Build/Rules/World/Chronicle öffnen je ein Fenster, nur eines zugleich, nochmal klicken, × oder Esc schliesst, Tasten B/R/W/C; Build mit Reitern Shape/Life/Characters, Rules nur noch Regler, World als grosses Fenster mit Reitern Relations/Kingdoms/Leagues/Wonders/Inventions/Culture/Population (Diagramm + Todesursachen), die Chronik ist nur noch die Liste rechts; alles, was unten als «Rules-Reiter» oder «Chronik-Leiste» steht, liegt jetzt im World-Fenster; Reiter wirken nur innerhalb ihres `[data-tabset]`, ist Build zu, zeigt die Leiste den Pinsel in der Hand (Klick legt ihn weg); auf dem Handy schliesst ein Fenster Chronik und Profil und umgekehrt; Pinsel S/M/L, Tempo, Tasten Leertaste = Pause bzw. gedrückt verschieben, 1/2/3, +/−), `main.ts` (Frame-Schleife), `path.ts` (A* mit 8 Richtungen, Menschen waten durch seichtes Wasser, Tiere nur an Land, Cache pro `world.version`), `agents.ts` (Menschen, Schafe, Hühner, Wölfe, Grabsteine, Staubwölkchen; Bewegung entlang des Pfads), `ai.ts` (Utility AI der Bewohner: alle 0,5 s Punkte pro Aktion aus der Tabelle `SCORES`, Gefahr zuerst: zurückschlagen oder fliehen; Aktionen essen, Nahrung holen = Beeren/Fischen/Jagen je nach Nähe, schlafen, plaudern, schlendern), `animals.ts` (Schafe/Hühner grasen, fliehen, vermehren sich bis `CAPS`; Wölfe jagen ab Hunger < 45, sehr hungrig auch einzelne Menschen, fliehen vor 3+ Menschen; die letzten 3 einer Art werden nicht gejagt), `names.ts`, `social.ts` (Charakterzüge je 2, Punkte-Boni in `TRAIT_MODS`, Kinder erben mit 50 % je einen Zug pro Elternteil; Beziehungen −100…+100 pro bekannter Person, Plaudern erhöht, Streit senkt, ab +50 Freund, ab −50 Rivale, Rivalen prügeln sich (nie tödlich, stoppt bei 40 LP); Anziehung pro Person (meist anderes Geschlecht, einige gleiches oder beide), Paar ab +70 gegenseitig, bekommt ein Zuhause; Mann + Frau bekommen Kinder (Mutter 18–45, satt, Abstand 1,2 Jahre, max. 5, weniger je voller die Insel), andere Paare adoptieren Waisen; Witwen trauern 1 Jahr), `chronicle.ts` (max. 200 Einträge als Daten: Paar, Geburt bei Lieblingen, Adoption, Tod, Prügelei; Sätze kommen aus `UI.fun.tinyIsland.chronicle`), `panels.ts` (Steckbrief links: Klick mit Move-Werkzeug auf eine Person; Züge, Bedürfnisse, Partner, Eltern, Kinder, Freunde, Rivalen, Lebensgeschichte, Folgen, Stern = Liebling; Chronik rechts, Klick springt hin; auf dem Handy nur eines offen). Gedankenblasen: Herz, Schwert, Träne (Trauer), Essen (hungrig), z (schlafen). `villages.ts` (Phase 4): 4 Leute desselben Volks ohne Dorf in der Nähe gründen ein Dorf (Name aus `names.ts` passend zum Volk, Dorfplatz mit Feuer, Lager Nahrung/Holz/Stein); Dorflose desselben Volks in 12 Kacheln treten bei; Paare leben im selben Dorf. Jede Sekunde: Mitglieder, Anführer (ältester Erwachsener mit wise/brave, Nachfolge in der Chronik), Bedarf (Nahrung = Mitglieder × 2,5, Holz/Stein für das nächste Haus), Bauplan (Zelt 2 Holz → Holzhaus 6 Holz → Steinhaus 2 Holz + 6 Stein, Berg 30 % weniger Stein), fertige Häuser gehen an Paare, dann an Singles; über 20 Leute zieht eine Gruppe junger Erwachsener (16–32, mit Partnern) mindestens 22 Kacheln weg und gründet ein neues Dorf; ohne Bewohner wird das Dorf zur Ruine, Neugründungen in der Nähe ziehen hinein. Neue Aktionen in `ai.ts`: work (je nach Bedarf zufällig gewichtet Beeren/Fische, Holz – 30 % der Bäume fallen dabei – oder Stein am Bergfuss holen und zum Platz tragen), build (auf der Baustelle arbeiten), Essen aus dem Lager (ab 2 Vorrat). Völker-Vorteile in `PERKS` (agents.ts): Coast fischt doppelt so schnell, Forest fällt doppelt so schnell, Mountain 130 LP und Stein schneller, Steppe läuft 20 % schneller und schlägt 40 % härter. Zeichnung: Zelte/Häuser in der Volksfarbe, Baustelle mit Gerüst, Ruinen grau, Lagerhaufen, Fahne, Namensschild über dem Platz (in Bildschirm-Pixeln), Krone über dem Anführer, Last auf dem Rücken, nachts leuchten Fenster und Feuer. `war.ts` (Phase 5): Stimmung pro Völkerpaar −100…+100 (`sim.mood`, Schlüssel "a|b"); pro Sekunde −(0,05 + Grenzdruck) × Aggression (Grenzdruck = Summe über Dorfpaare von (1 − Abstand/60) × 0,2) und +0,04 Frieden, +0,3 bei gemeinsamem Feind; Streit −4, Prügelei −6, Sammeln/Jagen/Arbeiten in 16 Kacheln um ein fremdes Dorf −0,6 (alle Senkungen × Aggression), Paar über Völkergrenzen +15. Unter −60 erklärt der Anführer des nächstgelegenen Dorfs den Krieg (`sim.wars`). Krieger = erwachsen, brave/warlike oder Dorfanführer, nicht cowardly: Aktion raid (70 Punkte) zum nächsten Feinddorf, schlafen unterwegs; Erwachsene kämpfen gegen feindliche Krieger in 8 Kacheln (tödlich, `task.lethal`), Feige, Kinder und Alte fliehen, unter 35 % LP geht es heim. Dorf mit Angreifern auf dem Platz und ohne Verteidiger in 12 Kacheln wird erobert: Volksfarbe und Volk der Bewohner wechseln. Frieden nach 10 Jahren, wenn eine Seite mehr als die Hälfte ihrer Krieger verloren hat oder ein Volk keine Dörfer mehr hat; danach Stimmung −10. Reiter Rules: Regler Aggression 0–2 (`sim.rules`), Beziehungen pro Völkerpaar mit Balken und Kriegsanzeige. Zeichnung: rote Kriegsflagge mit gekreuzten Schwertern neben dem Dorfbanner, kleines Schwert bei Kriegern, Schwerthiebe als weisse Striche plus Staubwölkchen (kein Blut). Bei Aggression 1 in Tests Kriege nach rund 100–140 Jahren, bei 2 ab rund 30 Jahren, bei 0 nie. Phase 6: Regeln Births/Lifespan/Food (0,3–2 / 0,6–1,4 / 0,4–2, wirken auf Geburtschance, Lebensdauer und Nachwachsen von Beeren/Fischen); `stats.ts` Einwohner pro Volk pro Jahr (`sim.history`, max. 240 Punkte) als SVG-Linien oben in der Chronik-Leiste, Völkerfarben plus Strichmuster und Namen am Linienende (die Farben allein sind für Rot-Grün-Schwäche zu ähnlich, laut Validator), Legende nur mit vorhandenen Völkern, Tooltip beim Überfahren; Effekte: Kaminrauch an Holz-/Steinhäusern, Konfetti bei Paaren, Fussspuren im Sand (8 s); `save.ts` speichert alles in `localStorage` (`jxsi_tiny_island_v1`, rund 100 KB bei 30 Jahren) alle 60 s, bei `pagehide` und beim Verstecken der Seite, ohne Aufgaben/Pfade; Startbildschirm über der laufenden Insel: Continue (Jahr, Anzahl), Random island, Empty island (`world.generateEmpty`, Seed `empty`), bei `?world=<seed>` zusätzlich "Play shared world" (der Parameter verschwindet danach); "Share world" kopiert `fun.jxsi.ch/tiny-island?world=<seed>` (die Startinsel, nicht der Spielstand); Seed steht nicht mehr dauernd in der URL. `tiles.ts` = Kachel-Zeichnung ohne Canvas (Renderer und Bildskript teilen sie). Leistung gemessen: 500 Wesen ≈ 0,7 ms pro Tick, bei 10× ≈ 1,2 ms Simulation + 3,7 ms Zeichnen pro Bild. Vorschaubild und Thumbnail per `node scripts/tiny-island-art.mjs [seed]` (bündelt world.ts + tiles.ts mit esbuild, zeichnet die echte Insel, Standard-Seed `jusi`). Nur lokal (`import.meta.env.DEV`) hängt `window.tinyIsland` für Tests am Fenster (Simulation vorspulen). Bedürfnisse Hunger/Energie/Gesellschaft 0–100, Beerenbüsche auf Gras (`world.bush`, wachsen nach) und Fische pro Wasserkachel (`world.fish`). 1 Jahr = 30 s; Kind 0–15, erwachsen bis 60, alt danach, Tod durch Alter (ab 70 zufällig), Hunger oder Angriff, Grabstein bleibt 2 Jahre. Reiter Life: Person (Volk Coast/Forest/Mountain/Steppe), Schaf, Huhn, Wolf per Klick setzen; Zähler oben, Info-Schild beim Überfahren (Name, Volk, Alter, Tätigkeit). Startinsel: 2 Völker à 2 Männer + 2 Frauen, 10 Schafe, 8 Hühner, 3 Wölfe (geseedet). Leistung: 424 Wesen ≈ 0,5 ms pro Tick. Seed in der URL (`?seed=…`), gleicher Link = gleiche Startinsel. Entscheidungen: niedliche Kämpfe (Staub, Sternchen), keine neuen Pakete. Kurzlink `jxsi.ch/tiny-island`. Phase 7 (Erweiterung, Plan im Doc-Reiter "Erweiterung (Phase 7–12)"): `jobs.ts` verteilt alle 5 s Berufe nach Bedarf und Umgebung (Wasser/Wald/Berg im Umkreis 16): Baumeister, Bauer (~30 %), Fischer, Holzfäller, Steinmetz, Bergmann, Schmied (ab 8 Erwachsenen), Künstler (ab 10), Soldat (1 pro 8); Wahl nach Volk und Charakterzügen, wer seinen Beruf hat, behält ihn eher; ohne Beruf hilft man wie bisher nach Bedarf. Arbeitslust pro Beruf in `jobUrge` (Grundwert unter freier Zeit, steigt mit dem Bedarf, damit Singles noch losziehen). Neuer Boden `T.FIELD` mit `world.crop` 0–4: Bauern pflügen (Gras, sonst Wald roden, +2 Holz) bis etwa ein Feld pro zwei Leute, säen, Getreide wächst über drei Stufen (×Nahrungsregel), Ernte 6 Nahrung. Neue Ressource Erz (Bergmann am Bergfuss, langsamer als Stein) und Werkzeug (Schmied macht 1 aus 1 Erz, Holz für den Griff wenn vorhanden; mit Werkzeug geht Arbeit 25 % schneller, 1,5 % Verschleiss pro Ladung). Künstler musizieren auf dem Platz (Noten-Blase, Gesellschaft der Umstehenden +4), Soldaten halten Wache und zählen im Krieg als Krieger. Im Krieg eilen Erwachsene in 30 Kacheln heim, wenn feindliche Krieger in 14 Kacheln ums eigene Dorf stehen; Eroberung braucht 2 Angreifer; Gebietsverletzung nur noch in 12 Kacheln und −0,3. Werkzeug je Beruf in der Hand, Beruf im Info-Schild und Steckbrief, Überfahren des Dorfplatzes zeigt Lager und Felder. Alte Spielstände laden (fehlende Felder/Erz = 0). Phase 8: `town.ts` – Stufen Dorf → Kleinstadt (13 Leute und 5 Häuser) → Stadt (30 Leute mit Rathaus, Markt und Tempel), Chronik "grew into a town"/"became a city". Sondergebäude über die normale Baustelle (`Site.kind`), nach den nötigen Häusern und vor den Ausbauten: Kornspeicher (ab Dorf mit 6 Leuten; Vorräte über 10 verderben ohne ihn, Ernte +2), Markt (jährlicher Handel mit dem nächsten nicht verfeindeten Markt, gleicht grosse Unterschiede zu einem Viertel aus, Stimmung +3 zwischen Völkern), Schmiede (Werkzeug in 2,5 statt 4 s, halber Verschleiss), Tempel (Gesellschaft sinkt langsamer, halb so viele Prügeleien), Rathaus (Auswandern erst ab 40 statt 30), Stadtmauer (Stadt; Eroberung braucht 4 Angreifer, Verteidiger in 12 Kacheln schlagen 30 % härter). Ohne Berge in der Nähe werden Gebäude mit fehlendem Stein übersprungen. Stadthäuser (Stufe 3, zweistöckig) nur in Städten; Auswandern ab 22 (Dorf), 30/40 (Kleinstadt ohne/mit Rathaus), 70 (Stadt). Angefangene Arbeit hat Vorrang (`commitment` in ai.ts: +45 beim Sammeln/Tragen, +25 unterwegs), unterbrochene Lasten kommen beim nächsten Arbeitsgang zuerst ins Lager – ohne das kam praktisch kein Holz an. Zeichnung: Sprites für alle Gebäude, Mauer als Steinring mit vier Toren (nur auf Land), Trampelpfade vom Platz zu allen Gebäuden, drei Holz- und Steintöne für Häuser, grösserer Platz und grösseres Schild mit Stufe in Städten, nachts leuchten Rathaus, Tempel, Schmiede. Tests: in 150 Jahren 2 bis 4 Städte, bis 190 Bewohner. Phase 9: `inventions.ts` – jedes Volk erforscht dieselbe Kette (`sim.tech`): Werkzeug 60 → Landwirtschaft 100 → Rad 160 → Mauerbau 240 → Bronze 340 → Schrift 460 → Eisen 620 → Boote 800 Punkte. Punkte pro Sekunde: 0,03 pro Erwachsenem im Dorf, +0,15 wenn weise, +0,4 pro Schmiede, +0,3 pro Rathaus, +0,5 pro Stadt, mit Schrift ×1,5. Wirkungen: Schmied erst mit Werkzeug; neue Felder pflügen erst mit Landwirtschaft (vorher nur sammeln); Rad = Holz/Stein/Erz doppelt pro Gang auf einem Karren; Steinhäuser, Stadthäuser und Stadtmauer erst mit Mauerbau; Bronze = Kriegsschwerter ×1,2 und Werkzeug 25 % schneller; Eisen = ×1,4 und halber Werkzeugverschleiss; Boote = Fischer sitzen im Boot, +1 Fang, Fischen zählt nicht mehr als weiter. Erfinder = ältester weiser Erwachsener (sonst ältester), Chronik "invented …" und Lebensgeschichte. Reiter Rules: pro Volk Symbole der Erfindungen, Balken zur nächsten und Knopf "🎁 Gift" (Götter-Gabe, sofort die nächste). Seit 2026-11-20 sind die Symbole Knöpfe (`data-inv="volk:erfindung"`): darunter öffnet sich eine Karte mit grossem Symbol, Name, Zeitalter, Wirkung und Status (erfunden im Jahr … von Person (Profil-Link, sonst "† Name") und Dorf; Göttergeschenk; "Known since before anyone wrote it down" bei alten Spielständen; in Arbeit mit %; noch nicht), "⭐ The first on the island!" wenn das Volk sie nachweislich zuerst hatte, und welche anderen Völker sie kennen (mit Jahr). Dafür merkt `Tech.by` pro Erfindung `{ y, h, n, v }` bzw. `{ y, g: 1 }` (`invent(sim, p, inv, gifted)`); `save.ts` lädt `by` und jetzt auch `level` mit (ging vorher beim Laden verloren). Texte `UI…rules.techInfo`. Schwertklinge Feuerstein/Bronze/Eisen gefärbt. Alte Spielstände ohne `tech` bekommen die Kette bis zum Benutzten (Werkzeug, Felder, Steinhäuser/Mauer). Tests: Werkzeug um Jahr 5–17, Landwirtschaft 13–31, Mauerbau 33–53, ganze Kette um Jahr 73–93; Bevölkerung wie ohne Sperren. Phase 10: `war.ts` neu – Kriege haben Seiten (`sideOf`): zwischen Völkern (Schlüssel "a|b") oder als Fehde zwischen zwei Orten desselben Volks (Schlüssel "v1|v2", `va`/`vb`); `atWar`, `isEnemy`, `isWarrior` arbeiten pro Person/Ort. Fehden: Stimmung pro Ortspaar (`sim.vmood`) im Umkreis 35, sinkt bei zwei Orten ab 8 Leuten um (0,05 + Nähe × 0,1) × Aggression pro s, +0,02 Erholung, rivalisierende Anführer −0,15, Prügelei zwischen den Orten −3, Handel +1; unter −60 Fehde (5 Jahre). Wer eine Fehde gewinnt, nimmt dem Verlierer die Hälfte der Vorräte, dessen Anführer muss gehen. Bündnisse (`sim.alliances`) ab Stimmung +60, Ende unter +20; Verbündete treten Kriegen bei (Chronik "joined their allies"). Kriegsende → Friedensvertrag 15 Jahre (`sim.treaties`, Stimmung bleibt über −40), geschlagene Seite zahlt ein Fünftel der Vorräte an den grössten Ort der Sieger. Armeen (`sim.armies`): Ort im Krieg mit ≥ 3 bereiten Kriegern sammelt sie 12 s auf dem Platz, General (Anführer, sonst Mutigster) geht mit Banner voran (langsamer), die anderen folgen; vor einer intakten Stadtmauer Belagerung (jeder Krieger 7–14 Kacheln vom Platz −0,4 Mauer-LP/s, `WALL_HP` 100, Mauer mit Lücken gezeichnet), danach Bruch (Mauer weg, Chronik) und Sturm; ummauerte Städte fallen nur nach dem Bruch. 20 s Pause bis zur nächsten Armee. Krieger ohne Armee verteidigen zu Hause. Waffen: Schmied (jetzt auch ohne Berge) macht nach Werkzeug-Notstand Waffen für Soldaten (im Krieg für alle Krieger): Keule (2 Holz), mit Bronze/Eisen Bronze-/Eisenschwert (1 Erz), ab Bronze Rüstung (1 Erz), dann bessere Waffen, dann Werkzeug (`smithTask` in jobs.ts); Lager `v.arms`, Soldaten rüsten sich bei der Berufsverteilung aus, Krieger beim Aufbruch der Armee. Schlagkraft ×1 / 1,15 / 1,35 / 1,6, Rüstung ×0,7 Schaden (`WEAPON_POWER`, `ARMOR`); das Wissen allein macht nicht mehr stärker. Zeichnung: Keule, Bronze- und Eisenklinge, Helm, Banner. Steckbrief zeigt Waffe/Rüstung, Dorfschild das Waffenlager, Rules zeigt 🤝/📜 und Fehden. Tests (4 Inseln): bei Aggression 1 in 150 Jahren 1–2 Kriege und 0–2 Fehden pro Insel, Armeen bis 11 Krieger, bei Aggression 2 auch Belagerungen und Mauerbrüche; 255 Wesen ≈ 0,9 ms pro Tick. Phase 11: `kingdoms.ts` – ein Königreich pro Volk (`sim.kingdoms`), sobald es eine Stadt hat (oder eine Kleinstadt und mindestens 3 Orte): gekrönt wird der Anführer der Stadt, sonst ein weiser/mutiger Ältester; dessen Ort ist die Hauptstadt (immer der Ort des Königs, Schild mit ♛), alle anderen Orte des Volks sind Vasallen und zahlen jährlich ein Zehntel der Vorräte an die Hauptstadt (gieriger König ein Fünftel). Thronfolge: ältestes Kind des Königs ab 10 Jahren (Haus "House of <Gründer>" bleibt), sonst wird jemand aus der Hauptstadt gekrönt und gründet ein neues Haus; Auslöser: Tod, Volkswechsel durch Eroberung, Sturz. Treue pro Vasall (`v.loyalty`, ohne Wert 60) driftet höchstens 0,1/s gegen 45 + Königswert (Charakterzüge, Kind −20, über 65 −10, verlorene Kriege −20, langsam abklingend) + Laune des Orts (−10…+10 aus der Id) + Tempel 10 − 10 über 40 Kacheln Abstand − 3 pro Vasall über 3. Unter 25 (ab 6 Leuten, 2 %/s) Aufstand: Ort wird `free` und führt eine Fehde gegen die Hauptstadt (`startFeud` in war.ts); erobern die Rebellen die Hauptstadt, stürzt der König und ihr Anführer wird König (neues Haus, ihr Ort Hauptstadt), verlieren sie, kehren sie zurück; freie Orte mit Treue ≥ 60 kehren von selbst zurück. Eroberte Orte werden Vasallen mit Treue 35. Kriege erklärt der König aus der Hauptstadt. Götter-Gaben im Steckbrief: "👑 Crown" (jeder Erwachsene mit Ort; ohne Königreich wird eines gegründet; Kind des alten Königs behält das Haus) und "Depose" beim König (das Haus fällt, Kinder sind ausgeschlossen). Zeichnung: grosse Krone mit Rubin für Könige, Steckbrief mit Titel und Haus, Dorfschild mit capital/loyalty/risen up, Rules-Übersicht pro Königreich (Herrscher, Haus, Hauptstadt, Vasallen mit mittlerer Treue, Aufständische). Steckbrief wird nur noch bei Änderungen neu gezeichnet und nie, während eine Taste darauf gedrückt ist (höchstens 1 s) – vorher konnten Klicks auf Follow/Favorite verloren gehen. Tests (5 Inseln, 150 Jahre, Aggression 1): Königreiche ab etwa Jahr 50–100, mehrere Thronfolgen und neue Häuser, Aufstände auf etwa der Hälfte der Inseln. Phase 12: `culture.ts` – Künstler sammeln pro Sekunde Musizieren Inspiration (am Fest doppelt, nur tagsüber, angefangene Kunst hat Vorrang wie Arbeit), nach 24 s entsteht ein Werk (`sim.works`, max. 300, alte Lieder werden zuerst vergessen): Lied, Wandbild an einem Holz-/Steinhaus (bunte Pixel an der Wand) oder Statue neben dem Platz (3 Stein, Mauerbau, max. 3 pro Ort, `v.art`). Titel aus Bausteinen (Vorlage + Held/Ort + Adjektiv/Nomen des Volks), alle Wörter in `UI.fun.tinyIsland.culture`; die Chronik speichert eine Kopie des Werks. Werke heben die Treue zum König (+2 pro Werk, max. +10). Legenden (`sim.legends`): wer stirbt und Grosses tat, wird Legende: König ≥ 15 Jahre (the Great), ≥ 6 / ≥ 3 besiegte Feinde (the Fearless / the Brave, `h.kills`), ≥ 2 Erfindungen (the Wise), ≥ 2 Wölfe (the Wolf-Slayer, `h.wolves`); Künstler singen Balladen und meisseln Statuen über sie. Feste: jeder Ort ab 6 Leuten alle ~8 Jahre (mit Tempel ~4) im Frieden (Ernte- oder Mittsommerfest), dazu Siegesfest der Gewinner und Krönungsfest; 12 s lang tanzen alle auf dem Platz (Choice `festival`, 62 Punkte, kleiner Hüpfer), Konfetti, Wimpel rund um den Platz, Gesellschaft +8/s, Treue +5. Götter-Gaben im Rules-Reiter (Abschnitt Culture, pro Volk): "🎉 Festival" und "🏛️ Donate" (für die Hauptstadt bzw. den grössten Ort: laufende Baustelle fertig, sonst nächstes Sondergebäude, sonst eines das fehlt, sonst eine Statue). Culture zeigt Werke pro Art, die letzten Legenden und die neuesten Werke; Dorfschild 🎨 Anzahl und 🎉; Lebensgeschichte "Made “…”". Tests (6 Inseln, 150 Jahre): 5–13 Werke und 2–8 Legenden pro Insel, Feste alle paar Jahre. Stand: Phase 12 – Erweiterung abgeschlossen. Eigener Look (nicht der der Website): Holz & Pergament, im Seiten-CSS werden die Site-Tokens (`--ink`, `--surface`, `--font-display` …) auf `.ti` umgebogen (`--ti-parch`, `--ti-wood`, `--ti-gold` …), Panels sind Pergament im Holzrahmen, Knöpfe Holz (aktiv golden), Reiter wie Lesezeichen; Schrift Pixelify Sans (`@fontsource-variable/pixelify-sans`, nur auf dieser Seite geladen) für Titel, Knöpfe und Zahlen, eine Buchschrift aus dem System (Palatino/Georgia) für Text; die globale Lesebreite `p, li { max-width: 65ch }` ist in `.ti` aufgehoben. Ortsschilder auf der Karte sind Pergamentschilder mit Holzrand und Volkspunkt (Canvas, Pixelify). Dorf-Steckbrief (`village-panel.ts`): Klick auf ein Ortsschild (`renderer.villageAt`, Mauszeiger wird zur Hand), auf den Dorfplatz oder auf einen Ortsnamen in Chronik, Steckbrief oder Rules öffnet links das Profil des Orts (Schild golden): Volk, Stufe, Gründungsjahr, Königreich (Hauptstadt / Vasall mit Treuebalken / aufständisch), Anführer, Einwohner nach Alter, Häuser nach Stufe, Nahrung mit Ampel (Vorrat gegen 2,5 pro Kopf), Hungrige, Felder, Lager inkl. Waffen/Rüstung, Berufe, laufende Erfindung, Gebäude und Mauerzustand, Krieg (gegen welches Volk / Fehde mit welchem Ort seit wann, eigene und anrückende Armeen, Belagerung, Bündnisse, Friedensverträge), Kultur (Werke, Fest jetzt oder nächstes), die letzten Ereignisse des Orts, Knöpfe Show / 🎉 Festival / 🏛️ Donate für genau diesen Ort. Update 2 (Plan im Doc "Tiny Island – Update 2", Phasen A–H, Entscheidungen: Smite-Gabe, Zeitalter bis Industrie, alte Welten bleiben klein, Götter-Gaben Peace/Ally): Balance-Zahlen zentral in `balance.ts`; Spielstand hat jetzt eine Versionsnummer (`VERSION` in save.ts, `migrate` Schritt für Schritt, aktuell v2). Phase A: Bäume haben ein Lebensende (`world.treeEnd`, 60–120 Jahre, Startwälder 1–120), wachsen nur bis 30 % der Landfläche (`world.forestShare`), nie im Umkreis 6 um Dorfplätze (Ruinen 4) und neben Häusern/Gebäuden/Baustellen (`world.noTree`, jede Sekunde von der Sim gesetzt); Ausbreitung 0,09 statt 0,12 (die im Plan genannten 5× langsamer liessen den Wald mit sterbenden Bäumen auf 2 % fallen, gemessen); Holzfäller holen Bäume im Dorfgebiet zuerst und roden sie ganz. Hunger (`hunger.ts`): `foodYears` = Vorrat / (Leute × 2,1 pro Jahr); unter 2 Jahren 1,5× Bauern und Fischer, unter 1 Jahr gibt das Lager nur 1 Portion aus, Geburten stoppen nur bei echter Not (`famished`: unter 1 Jahr, ab 6 Leuten, ein Viertel hungrig – reine Lager-Regel bremste junge Dörfer zu stark), Essen ab Hunger 50 (+15 Punkte), Proviant ab 12 Kacheln Weg, Hilfslieferungen von Orten desselben Volks oder Verbündeten mit über 3 Jahren Vorrat (alle 3 Jahre, Chronik ab 10), Auswandern bei Hungersnot (unter 0,3 Jahren, ≥ 3 Hungernde, alle 5 Jahre) an einen Ort mit vielen Beeren/Fischen. Todesursachen (`sim.deaths`, gesamt und letzte 50 Jahre) als Balken in der Chronik-Leiste. Storyteller (`storyteller.ts`): 15 Jahre ohne grosses Ereignis → Kind des Schicksals (brave + wise, Favorit), Fremder am Strand (manchmal neues Volk), Thronanwärter (Aufstand per Fehde), reicher Erzfund (+30). Ruinen-Schilder erst ab Zoom 3. Tests (4 Inseln, 300 Jahre): Bevölkerung wächst stetig auf 207–239, Wald 17–30 %, Hungertote 5–12 % (letzte 50 Jahre 4–9 %), Alter 61–75 %, Kämpfe 17–27 %. Phase B: alle Bewohner haben 5 Werte 1–10 (`stats`: strength, intelligence, charisma, courage, health; `rollStats` in agents.ts, halb von den Eltern, Züge schieben einzelne Werte; v3-Migration würfelt sie für alte Stände aus dem Seed). Wirkung: Stärke = Schlagkraft 0,8 + 0,04/Punkt und schnelleres Holz/Stein/Erz, Intelligenz = Forschung pro Kopf, Schmied- und Bautempo, Charisma = schnellere Freundschaften und Anführerwahl, Mut = kämpfen statt fliehen (ab 3), Krieger ab 8, Soldatenwahl, General = Mut + Intelligenz, Gesundheit = 4 % LP und 2 Jahre Leben pro Punkt (`sim.applyHealth`). 15 neue Charakterzüge (smart, dumb, charismatic, shy, ambitious, loyal, scheming, jealous, vengeful, kind, cruel, curious, pious, artistic, lucky; Gegensätze in `OPPOSITE`), Punkte in `TRAIT_MODS`, kind/cruel ändern Prügeleien, artistic musizieren auch ohne Künstlerberuf. Charakter-Editor (`editor.ts`, `characters.ts`): Reiter Life → "✦ Create Character" öffnet einen Dialog mit Live-Vorschau (`paintPreview` in render.ts, gleiche Sprite- und Look-Funktionen wie im Spiel: `personSprite`, `drawLook`): Name, Geschlecht, Alter (Knöpfe oder Regler 0–90), Volk, Anziehung, Haut, Haarfarbe, Frisur, Bart, Kopfbedeckung, Kleidungsfarbe, Werte, beliebig viele Züge, Beruf (fest, `fixedJob`) und Spezialkräfte (immortal, invincible, eternalYouth, giantStrength = Stärke 20 und 1,5× LP, genius = Volk forscht 3×, magnetic, fertile, wolfWhisperer, lucky = 50 % Überleben tödlicher Treffer). "Place on the map" → nächster Klick auf Land setzt ihn (`placeCharacter`), danach fest; ✦ über dem Kopf, automatisch Favorit, Chronik-Zeilen mit ✦ hellblau. "My Characters" (localStorage `jxsi_tiny_island_chars`, max. 24): Klick setzt erneut, ✎ öffnet im Editor, × löscht. Steckbrief zeigt die 5 Werte als Balken, Kräfte und "⚡ Smite" (Götter-Gabe, tötet jeden, auch Invincible; Todesursache "The gods"). Tests (4 Inseln, 300 Jahre): Bevölkerung 191–247, Hunger 5–7 %, Kämpfe 13–28 %, Werte im Mittel stabil um 5–6; Kräfte einzeln geprüft (Invincible überlebt 20 tödliche Treffer, Immortal 208 Jahre hungernd, Genius ×3,00). Phase C (`drama.ts`): Familiennamen (`surname`, `familyName` in names.ts; Kinder vom Vater, sonst von der Mutter; ein Paar aus einer Familie ab 10 Lebenden gründet mit 40 % einen Zweig mit neuem Namen, sonst gäbe es nach 300 Jahren nur 2–4 Familien). Erinnerungen (`memories`, max. 20, Stärke −100…+100, verblassen jährlich um 4 %, starke ab |70| nur 0,5 %, verschieben die Beziehung um die Hälfte): killedKin (Verwandte eines Getöteten, mit "father/sister …"), savedMe (wer den Angreifer tötet), beatMe (Prügelei verloren), leftMe, jealous, teacher/student, avenged; der Steckbrief zeigt die 5 stärksten (Groll rot, Dank grün). Ein Mord lässt die ganze Familie des Täters nicht mehr gemocht werden; vengeful (und cruel) Bewohner jagen den Täter tödlich (`revengeTarget`, auch Jahre später), eine Rache zwischen zwei Familien startet eine Blutfehde (`sim.bloodFeuds`), danach dürfen sie jedes erwachsene Mitglied angreifen; Ende wenn eine Familie ausstirbt oder ein kind/pious Mitglied vergibt (8 %/Jahr). Eifersucht (jealous gegen sehr enge Freunde des Partners, evtl. Prügelei), Trennung (Beziehung unter 15/40), Mentor (alter wise/smart ab Intelligenz 7 nimmt Jugendlichen 12–22: +1/+2 Intelligenz, evtl. ein Zug; in der Chronik nur bei Favoriten, eigenen Charakteren, Königsblut), verbotene Liebe nur bei echtem Krieg: Königskinder/Anführer oder 35 % beenden den Krieg (`makePeace` in war.ts), sonst fliehen beide ohne Dorf. Heiratsdiplomatie: alle 4 Jahre, pro Königreich höchstens alle 8 Jahre, verheiratet ein Herrscher ein lediges Kind (16–40) mit einem passenden Kind eines anderen Herrschers (im Krieg erst ab 3 Jahren Dauer): das Kind des kleineren Reichs zieht um mit Mitgift (ein Zehntel der Vorräte), Stimmung +40, Bündnis ab 60, Krieg endet; liebt eines jemand anderen, flieht es zu 50 % mit dieser Person. Königsblut (`royal`) erbt sich; fehlt einem Thron der Erbe und regiert anderswo jemand mit diesem Blut, gibt es bei Stimmung ≥ 40 eine Personalunion (`k.union`, Hauptstadt bleibt), sonst einen Erbfolgekrieg (`declareWar`). Spielstand v4. Tests (4 Inseln, 300 Jahre): 35–41 Familien, Bevölkerung 193–248, Hunger 5–8 %, Kämpfe 11–25 %, 4–15 Blutfehden mit Vergebungen, 1–2 Königshochzeiten pro Insel; verbotene Liebe, Personalunion (15 Jahre stabil) und Erbfolgekrieg gezielt ausgelöst. Phase D: `leagues.ts` – Kleinstädte/Städte gründen Bünde (`sim.leagues`, einmal pro Jahr): Zuneigung (`affinity`: gleiches Volk 50 + Ortsstimmung/2, sonst Volksstimmung, Krieg/Fehde 0) ab 60 und höchstens 45 Kacheln Abstand gründet, ab 50 im Mittel tritt bei, unter 20 tritt aus, unter 2 Mitgliedern Ende. Name "League of the Coast/Woods/Mountains/Plains" (gleiches Volk, sonst nach der ersten Stadt), Bannerfarbe als Wimpel unter der Dorffahne, Rat = Anführer der Mitglieder. Mitglieder: nie Krieg/Fehde untereinander (`sharedLeague`), +2 Stimmung pro Jahr, Handel bevorzugt und zu einem Drittel statt einem Viertel, Kriegserklärung erst nach Ratsabstimmung (`councilVote`: gleiches Volk ja, andere nur bei Stimmung unter −30 zum Feind; Mehrheit nötig, sonst Veto, bei Ja ziehen die anderen Völker mit), Verteidigung (`defenders`). Paare aus zwei Orten eines Volks +5 Ortsstimmung. Fusion: zwei Orte eines Volks höchstens 26 Kacheln auseinander mit Ortsstimmung ≥ 40 über 10 Jahre verschmelzen (`fuse`, kleinerer in grösseren, Name aus beiden via `fuseNames`), der alte Ort ist `merged` (unsichtbar). `plots.ts`: schemende/ehrgeizige Erwachsene ab Intelligenz 6 schmieden mit 1,5 % pro Jahr eine Intrige (Spionage nur im Krieg: +40 Forschung; Sabotage: Vorräte halbiert, Baustelle zurück; Putsch gegen Anführer oder König (`usurp`); Bündnisbruch eines Herrschers, dessen Verbündeter im Krieg ist; Bestechung eines Vasallen eines anderen Königreichs: Treue 10). Nach 2–5 Jahren: Erfolg 30 % + 7 %/Intelligenzpunkt über 6 (+10 % scheming), sonst meist aufgeflogen (Verbannung, Familie in Ungnade, Fehde, Krieg), selten fallengelassen; erst dann Chronik. Rules: Abschnitt Leagues (Bünde mit Mitgliedern als Links, darunter aufgeflogene/gelungene Intrigen), in Relations die Götter-Gaben "🕊️ Peace" (Krieg mit Vertrag beenden) und "🤝 Ally" (Bündnis, Stimmung mindestens 60); Ortssteckbrief zeigt die Bundesmitgliedschaft. Tests (4 Inseln, 300 Jahre): 1–3 Bünde, 3–9 Fusionen, 10–20 Intrigen pro Insel (vorher bei 6 %/Jahr bis 55 Spionagefälle), Bevölkerung 153–258; Bündnisbruch, Bestechung, Ratsveto und Peace/Ally gezielt geprüft. Phase E: sechs Zeitalter (`AGES` in inventions.ts: stone, bronze, iron, medieval, renaissance, industry; `ageIndex` = Zeitalter der neuesten Erfindung), neun neue Erfindungen mit sichtbarer Folge: windmill (Gebäude mit drehenden Flügeln, Ernte +2), castle (Mauer mit vier Türmen, doppelte Mauer-LP via `wallMax`), chainmail (graue Ringe auf der Brust, Rüstung 0,55 statt 0,7), navigation (Boot mit Mast und Segel, +1 Fisch), printing (Gebäude library, +1,5 Forschung), gunpowder (Muskete als Waffe 1,9, vom Schmied; Kanonen = Mauerschaden ×2), banking (Goldmünzen am Markt, Handel ein Viertel mehr), steam (Gebäude factory mit Rauch: Schmied ×0,5 Zeit, Bergleute +1 Erz), railway (Schienen zur nächsten Stadt desselben Volks bis 60 Kacheln, Handel zweimal pro Jahr). Neue Gebäude kommen über `WANTED` nur mit ihrer Erfindung (`NEEDS`, `nextBuilding(v, sim)`). Zeitalterwechsel: Chronik "✨ The … people entered the …" und Fest in der Hauptstadt (Festart newAge); Auswandern erst bei 15 % mehr Leuten pro Zeitalter (`crowdedAt(v, sim)`). Nach der letzten Erfindung endlose Progress-Stufen (`progressCost`: 15000 + 4000 pro Stufe, `t.level`, je 2 % schnellere Arbeit bis 30 %, Chronik). Rules zeigt das Zeitalter pro Volk und den Balken zur nächsten Erfindung bzw. Progress-Stufe. Kosten gemessen (Forschung ab Jahr 100 etwa 100–800 Punkte pro Jahr): führendes Volk Mittelalter um Jahr 95–105, Renaissance 160–200, Industrie 210–240, dann alle 20–30 Jahre eine Stufe; langsame Völker ein Zeitalter oder mehr zurück. Phase F (grössere Armeen, `armies.ts`): Aufgebot `muster` (Krieger plus Erwachsene mit Mut ≥ 4, nicht feige, bis 55 Jahre, bis 35 % der Erwachsenen, max. 150; im Krieg zwischen Völkern auch aus Nachbarorten desselben Volks bis 35 Kacheln, die dann 40 s kein eigenes Heer stellen; grösste Orte zuerst), zehn Einheiten `UNIT` (club, spear ×2 gegen Reiter, archer/crossbow (durch Rüstung)/musketeer schiessen auf 5–6 Kacheln, sword, rider/knight beritten, catapult/cannon Reichweite 8–9 und Mauerschaden 5/10) je nach Zeitalter, Reiter nur mit Pferden im Stall (`v.horses`, höchstens 20 % des Heers); Nahkampf = Waffe × Einheit, Schüsse fliegen sichtbar (`sim.shots`, 0,45 s, Pfeil/Bolzen/Stein im Bogen/Kugel/Musketenfeuer mit Rauch). Formation (`h.slot` f/r relativ zum General, `army.dir` zum Ziel bzw. gegnerischen General): Nahkämpfer vorn, Schützen dahinter, Reiter an den Flanken, Belagerungsgerät hinten; Nachzügler laufen 30 % schneller; tagsüber hat Marschieren Vorrang (raid 90, nachts 55), Marschierende lassen sich nicht in Gespräche ziehen. Heere haben Namen (`army.name` → "Iron Host of Bram", Tag `army:Zeitalter:Grösse:General` in der Chronik) und Moral (Verluste kosten anteilig ×150, Tod des Generals −30, erholt sich 0,5/s); Schlacht (`findBattles`), wenn zwei Generäle einer Kriegspartei ≤ 12 Kacheln: "Battle of <nächster Ort>", Generäle rücken bis 5 Kacheln vor; unter 25 % Moral flieht das Heer (Chronik rout, `h.fleeHome` 20 s); Überlebende werden Veteranen (+1 Mut, Profilzeile, Lebenslauf, unter 60 % LP "the Scarred"). Kriegsziele (`war.goal`): Rache, wenn der Erklärende den letzten Krieg verlor (`sim.grudges`, gespeichert), Eroberung des nächsten Orts bei 1,2× Grösse, sonst Tribut; Frieden, wenn erreicht (Ort erobert / 2 gewonnene Schlachten oder 30 % bzw. 25 % Verluste beim Gegner) oder nach 3 verlorenen Schlachten des Angreifers. Kaserne (barracks, braucht Bronze, in Städten nach dem Rathaus): Soldaten = Erwachsene/5 statt /8, gedrillt ×1,15. Pferde als neues Tier (`CAPS` 16, Life-Werkzeug 🐎, Zähler), Orte zähmen jedes Jahr eins in 15 Kacheln und züchten bis Einwohner/4, Herden kommen nach, wenn weniger als 4 wild sind. Rules zeigt unter Relations die Heere mit Moralbalken, Grösse und Tätigkeit sowie das Kriegsziel. Tests (4 Inseln, 300 Jahre): 21–32 Heere, im Schnitt 7–14, grösste 20–29, 3–7 Schlachten, 1–4 Fluchten, Ziele gemischt, Bevölkerung 158–277, keine Fehler. Phase G (Seefahrt): Weltgrösse pro Welt (`world.w/h`, `resize`; W/H = 160×100 für alte Spielstände und Empty island, neue Random islands `BIG_W/BIG_H` 320×200), alle Module rechnen mit `world.w` (Pfad-Puffer, Sim-Raster, Kartenpuffer, Kamera `setWorld`, `frame(focus)` auf die Hauptinsel). `generate`: Hauptinsel in Grösse der alten Insel plus 3–6 Nebeninseln mit Namen (`world.islands`, `islandName`) und tiefem Wasser dazwischen; Nebel `world.fog` (alles ausser Hauptinsel), `reveal`, `seen`; Landmassen `landAt`/`sameLand`/`landSize` (Land + seichtes Wasser, neu bei Terrainänderung); Gold/Gewürze `world.deposit` auf Nebeninseln (Kachelmalerei in tiles.ts). Menschen (nicht Islanders) lüften den Nebel im Umkreis 5, Schiffe 6–9; Inseln gelten als entdeckt, sobald Land darauf sichtbar ist (Chronik mit Kapitän). Unter Nebel wird nichts gezeichnet, Chronik-Einträge dort bleiben verborgen. Fünftes Volk `islanders` (orange, in `PEOPLES`; Auswahllisten nutzen `PLAYABLE`), manchmal 7 auf einer Nebeninsel; segeln nicht aus (nur Handel), schliessen sich einem Volk an, das auf ihrer Insel lebt (Stimmung > −20) oder per Schiff befreundet ist (≥ 40), 4 Jahre ohne Krieg (`colonies.ts`), sonst Krieg/Eroberung. Hafen (`harbor`, braucht Bootsbau, nur mit Küstenplatz `coastSpot` + tiefem Wasser, sonst `v.coast = false`; Steg zur Anlegestelle `dockOf`). `ships.ts`: Schiffe fahren mit Mover 'ship' (nur Wasser), an Bord (`h.aboard`) ist man von der Karte, wird versorgt; ab Mittelalter Entdecker (Kapitän, Ziel nächste unentdeckte Insel), Siedlerschiff (6 junge Leute samt kleinen Kindern, Kolonie `foundColony` auf entdeckter Insel ohne Ort im Umkreis 16), Handelsschiff (zwischen Häfen verschiedener Inseln, Nahrung, Stimmung, Kolonietreue +4); ab Renaissance Kriegsschiffe: Patrouille gegen feindliche Häfen und Truppentransport (`shipArmy`, 20 pro Schiff, max. 4; Heer im Zustand `sail`, `army.sea/landed`, Heimfahrt `ferryHome`); Seeschlacht bis 7 Kacheln (Pfeile 9 bzw. Kanonen 18 Schaden), Wrack 3 Jahre, Tote Ursache 'sea'. Spielstand lädt Kurse neu (`ship.goal`). Kolonien (`colonies.ts`, jährlich): Tribut ein Zehntel der Vorräte und halbes Gold/Gewürz an den Mutterort, Treue −1/Jahr (−1 über 25 Leute, −1 im Krieg), unter 25 bei 15+ Leuten Unabhängigkeitserklärung = Fehde (`rebelOf`; gewinnt der Mutterort, wieder Kolonie, sonst frei). Gold (+15 Forschung), Gewürze (+4 Nahrung) je Vorkommen im Umkreis 9 jährlich, Schatz im Ortsprofil. Völker ohne Kontakt (keine gemeinsame Insel, kein Hafen bei sichtbaren Orten) haben keine Stimmungsdrift und keine Kriege; Heere suchen Ziele auf derselben Landmasse, über See nur mit Kriegsschiffen; Markthandel nur über Land; Abspaltungen, Fusionen und Anschlüsse nur auf derselben Insel; wer von seinem Ort getrennt ist (`strays`), schliesst sich einem Ort seines Volks auf seiner Insel an oder wird heimatlos. Geburtenbremse auf grossen Welten pro Landmasse (Landkacheln × 0,06 statt 350 gesamt). Rules zeigt gefundene Inseln und Schiffe auf See; Ortsprofil zeigt Insel, Kolonie mit Treue, Rebellion, Schiffe auf See, Gold/Gewürze; Profil zeigt «On board the …». Spielstand v5 (Grösse, Nebel, Vorkommen, Inseln, Schiffe, Wracks; v4 → v5 = alte 160×100-Insel ohne Nebel). scripts/tiny-island-art.mjs malt den Ausschnitt um die Hauptinsel. Tests (4 Welten, 300 Jahre): alle Inseln entdeckt, 6–26 Kolonien, 1–4 Unabhängigkeitskriege, bis 16 Flotten, bis 14 Truppentransporte, bis 5 versenkte Schiffe, Islanders 1× friedlich angeschlossen, Bevölkerung 135–212, keine Fehler; gefundene Fehler unterwegs: Passagiere verhungerten auf langen Fahrten, Kinder von Siedlern blieben zurück, Inselvolk wuchs ohne Grenze. Phase H (Weltwunder, `wonders.ts`, Zeichnung `wonder-art.ts`): Im World-Fenster (Reiter Wonders) stehen seit 2026-11-20 nur gebaute Wunder (nach Baujahr, ohne Ruinen), je mit kleinem Bild (`drawWonder` fertig in den Farben des Volkes auf ein 40×46-Canvas, doppelt so gross angezeigt, `image-rendering: pixelated`); Wunder im Bau nur als "Something great is rising in {Ort} · n %" ohne Namen, keine Spoiler; vorher keine Zeile. acht Wunder je einmal pro Welt (`WONDERS`, ab Zeitalter `WONDER_AGE`): gardens (Bronze; Nahrung beim Abliefern ×1,3, Leben ×1,1), library (Bronze; Forschung ×1,5), colosseum (Eisen; jährliche Spiele = Fest 'games', halb so viele Raufereien, Soldaten/Einheiten ×1,15), lighthouse (Mittelalter, nur mit Hafen; Schiffe ×1,3 schneller, +4 Sicht, beim Fertigstellen Nebel im Umkreis 45 weg), cathedral (Mittelalter; keine Aufstände, Vasallen +3 Treue/Jahr), wall (Mittelalter; Orte fallen nur, wenn Katapulte/Kanonen dabei sind, `wallHolds`), observatory (Renaissance; Forschung ×1,35), colossus (Industrie; Bronzestatue des grössten Helden, +3 Stimmung/Jahr bei allen Völkern). Baubeschluss jährlich 15 % in Städten oder Towns ab 30 Einwohnern (mindestens 20) mit Nahrung für 2 Jahre, ein Projekt pro Volk, neueste Wunder bevorzugt; Baustelle 4×4 (`siteFor`, 5–13 Kacheln vom Platz, Bäume weg, `onWonder` hält Häuser fern). Arbeit 1500 + 250 × Zeitalter Personensekunden: jede Sekunde ein halber Punkt je wachem Bauarbeiter im Umkreis 25 (`wonderWork`) plus Hände an der Baustelle (Bauarbeiter laufen mit Stein/Holz auf der Schulter hin, Bau-Punkte 70 tagsüber), mehr Bauarbeiter (Erwachsene/6); jährlich 3 Holz (+3 Stein bei Fels), sonst halbes Tempo, die Leute sammeln dann gezielt Holz/Stein. Sichtbar in fünf Stufen mit Gerüst und Kran; wer zuerst fertig ist, gewinnt, die anderen behalten eine graue Ruine und −20 Stimmung zum Sieger; aufgegeben unter 10 Einwohnern oder nach 80 Jahren. Fertig: Fest 'wonder', Name nach König/Königin oder Ortsleiter (Koloss: Held einer Legende), Tag `wonder:<kind>:<rank>:<name>` in der Chronik; bei Eroberung geht es an den Sieger (Chronik wonderTaken). Rules-Tab «World wonders» mit Stand jedes Wunders, Ortsprofil zeigt das Wunder. Feinschliff: Wege-Cache mit `world.uid` im Schlüssel (mehrere Welten in einer Seite teilten Wege), Siedlerschiffe nur aus vollen Orten bzw. zu zwei Dritteln besiedelten Inseln (sonst bluteten kleine Völker aus). Tests (4 Welten, 500 Jahre): alle 8 Wunder in drei Welten (Jahr 84–414), Bauzeit 23–67 Jahre, Wettrennen mit Ruinen, Übernahme durch Eroberung, Bevölkerung 129–291 (eine Welt mit wenig Paaren bei ~20), keine Fehler. Update 3 (Plan im Doc «Tiny Island – Update 3», Phasen A–G, je mit 300-Jahre-Lauf bei 10× getestet): Phase A = keine Nacht mehr (`sim.darkness`/`isNight` entfernt, nur noch die Jahreszahl in der Uhr, Fenster und Feuer flackern leicht, der Leuchtturm blinkt ab und zu), Energie sinkt 4× langsamer (`BALANCE.sleep`), Müde machen ein Nickerchen von 2–3 s zuhause oder am Dorffeuer, wenn das ≤ 5 Kacheln weg ist, sonst am Ort bzw. im Feldlager, ein begonnenes Nickerchen wird fertig geschlafen; Beerenbüsche (`BALANCE.bushes`) nur noch an Waldrändern ausserhalb von `noTree`, höchstens 3 % des Grases, leben 10–20 Jahre (`world.bushEnd`, nicht gespeichert), Völker mit Landwirtschaft zählen Beeren als doppelt so weit weg; Holzfäller und Bauleute fällen nichts mehr ab 250 Holz im Lager (`BALANCE.trees.woodStock`, sonst holzten die fleissigeren Bewohner den Wald für Lager von 2000 ab); Speicherformat v6: alte Stände räumen beim Laden einmal überzählige Büsche (> 3 %) und Wald (> 30 %) weg (`world.trimNature`). Phase B = Landbesitz (`territory.ts`): `world.owner` (Int32 pro Kachel = Orts-ID, −1 frei, gespeichert ab v7, `ownerVersion` für die Karte), jede Sekunde `claimLand` (Umkreis nach Grösse aus `BALANCE.land.radius`, Dorf 8/Stadt 12/City 16 + `v.landBonus` für Burgen in Phase C, nur gleiche Landmasse; freies Land an den nächsten Ort, Land desselben Volks an den näheren, fremdes nie; Ruinen verlieren Land nach 20 Jahren via `v.ruinYear`), einmal im Jahr `territoryTick`: Landhunger pro Königreich (`k.landHunger`, Dichte gegenüber `crowded`, leere Lager, ambitious/greedy König), Anspruch erst wenn Siedler keinen freien Bauplatz mehr finden (`roomToSettle`, gleiche Suche wie `farSpot`), Ziel = fremder Ort mit der längsten gemeinsamen Grenze, Kreis-Gebiet (`sim.claims`, Schraffur), −30 Stimmung, nach 5 Jahren Krieg mit Ziel `land` (`declareLandWar`), ausser Bündnis oder Personalunion; gewonnen mit 2 Schlachten, 30 % Verlusten, Einnahme des Orts oder 45 s Halten des Gebiets (`war.held`), dann `handOver` (Chronik `landWon`). Landnahme: `split` findet keinen freien Platz → mit 35 % auf fremdem Land (`farSpot(…, true)`, `landGrab`): −50 Stimmung, Ultimatum 3 Jahre, dann Abzug (Ruine, `withdrew`) oder Krieg `expel`; verlieren die Siedler, werden sie vertrieben. Karte: `Renderer.drawLand` (Tönung als 1-px-pro-Kachel-Canvas, Grenzen als Path2D in Volksfarbe auf dunklem Rand, dunkle dicke Linie zwischen Völkern, Grenzsteine ab Zoom 1,6, Schraffur), nur neu gebaut bei Änderung; Knopf «Borders» unten und Taste G schalten normal → stark → aus (localStorage `jxsi_tiny_island_borders`). World-Fenster: Reiter Territory (Landanteil, Landhunger, freies Land, Ansprüche und Ultimaten). `TENSION` in `chronicle.ts` = Spannungswert pro neuem Chronik-Typ für den Kinomodus. Phase C = Ortsbau: `roads.ts` (Strassenraster alle 4 Kacheln um den Platz, `gridSpot` setzt neue Häuser/Gebäude neben eine Strasse, `layStreet` legt beim Fertigbau die Gasse zur Tür bis zum Platz; Ringe: Kern ≤ 4,5 (Markt, Rathaus, Tempel, Palast, Kathedrale, Totem, Altar, Brunnen), Wohnring bis `livingRadius` (Dorf 6/Stadt 8/City 11, Mauer bei +1), Felder/Höfe/Gehege/Burg draussen; `world.road` 1 Pfad/2 Schotter (Rad)/3 Pflaster (Mauerbau), auf seichtem Wasser Brücke (nur mit Mauerbau), `world.cost` teilt durch `BALANCE.roads.speed`, Strassen werden jährlich mit dem Wissen besser; Fernstrassen per A* zum nächsten Ort desselben Volks ≤ 70 Kacheln, Kachel für Kachel gebaut (`sim.highways`); Eisenbahn zwischen den nächsten Städten mit Bahnhof (`sim.railways`, `world.rail`), danach fährt ein Zug (`sim.trains`, beim Laden aus den fertigen Linien neu), Chronik `railway`; Strassen, Brücken und Schienen sind Teil der Karte in `tiles.ts`). Felder in eingezäunten Parzellen 4 × 3 (`v.plots`, `jobs.ts` `planPlot`) ausserhalb des Wohnrings mit einem Bauernhof (`farm`) für bis zu 3 Parzellen, ohne Platz wie früher Einzelfelder am Platz; Feldziel nach Grösse (`BALANCE.fields.max`). Neue Gebäude (`town.ts`, `AGE_NEEDED`/`NEEDS`/`allowed`, `COMFORT` gegen Einsamkeit): Totem, Räucherhütte (Lager verdirbt halb so schnell), Brunnen (+10 % Grösse), Altar, Lagerhaus (nichts verdirbt, doppeltes Holzlager), Taverne, Burg (5 × 5 auf einem Hügel nahe Berg/Grenze, nur Hauptstadt oder Grenzort, max. 3 pro Volk, +6 Landreichweite, Mauer ×1,5, Kriegsziel; Platz wird erst gesucht, wenn Holz/Stein da sind, sonst neuer Versuch in 20 Jahren `v.castleAt`), Kathedrale, Marktstände ab Mittelalter, Palast (nur Hauptstadt, Vasallen +8 Loyalität), Universität/Sternwarte (Forschung), Theater, Museum, Bahnhof, Leuchtturm (an der Küste), Park; `SPECIAL` werden nicht von Göttern geschenkt; `HALF_SIZE` für 5 × 5 in `taken`/`occupied`. Mauern nach Zeitalter: Palisade (Steppe immer), Stein mit Türmen (Eisenzeit), Burgmauer mit Zinnen und Torhäusern (Burgenbau), Ring bei Wohnradius + 1 mit Toren an den Hauptstrassen, Belagerung im Ring ±3, jährliche Reparatur. Baustil: Steppe Jurten, Wald Moosdächer und Holz, Berg Stein, Küste Pfahlbauten am Wasser. Gehege (`pens.ts`): ab Landwirtschaft und 8 Leuten, 5 × 5 ausserhalb, je eine Art (Schaf, Huhn, Kuh, Pferd), Beruf Hirte (`herdWork`: Wolf am Holzzaun verjagen, wilde Tiere einfangen ohne die letzten 3, sonst hüten, Task `herd`), jährlich Junge bis 8, Rest geschlachtet, Eier/Milch/Wolle als Nahrung, Pferde in den Stall, mit Mauerbau Steinmauer gegen Wölfe; neues Gehege erst wenn alle bestehenden belegt sind; eingesperrte Tiere (`animal.pen`) bleiben drin und werden nicht gejagt. Neue Tierart Kuh (wild, jagbar, Life-Werkzeug, Zähler oben). Neue Orte aus einer Hungerflucht haben 5 Jahre Schonfrist (sonst Ketten von Gründungen). Speicherformat v8: alte Stände legen beim Laden einmal alle Gassen (`layAllStreets`). Phase D = Religionen (`religion.ts`, Zahlen in `BALANCE.religion`): Propheten selten (pious, Charisma ≥ 8, Intelligenz ≥ 6, < 60 Jahre, 4 %/Jahr pro Kandidat, mehr nach Kriegsjahren, mind. 12 Jahre Abstand, max. 6 Glauben) oder sofort mit der neuen Kraft Prophet; `foundReligion`: erfundener Name (Formen × Nomen, eindeutig), Symbol (Textzeichen ☀ ☾ ≈ ♨ ♣ ✦ ◉ ▲, auch auf dem Ortsschild), Farbe, 2 Lehren aus peace/holyWar/nature/ancestors/knowledge/sea/fertility/poverty, Ort der Vision heilig, Familie + 30 % des Orts folgen; Prophet mit Heiligenschein predigt (Choice/Task `preach`, Lichtblase `light`), Grab wird heiliger Ort (Schrein), Legende «the Prophet». Pro Mensch `faith`/`devotion`/`prophet`/`pilgrimAt`; jährlich `religionTick`: Glaube verblasst 3/Jahr, Tempel/Altar/Kathedrale +3, Priester +10, Glaubenslose übernehmen den Ortsglauben, Kinder den der Mutter; Ortsglaube = ≥ 40 % (bleibt bis < 30 %, Chronik `converted`), Volksglaube ≥ 35 % (`sim.peopleFaith`), Staatsreligion = Glaube des Königs (`k.stateFaith`, Vasallen anderen Glaubens −10 Loyalität); Berufe Priester (Ort mit Tempel/Altar/Kathedrale) und Missionar (Städte mit fremdgläubigen Orten in 45 Kacheln), früh in `wanted` vergeben; Pilger mit Hingabe ≥ 70 etwa alle 25 Jahre zu einem heiligen Ort; Spaltung bei ≥ 60 Gläubigen und ≥ 40 Jahren (4 %/Jahr, «Reformed/True/New/Free …», eindeutig); Stimmung pro Sekunde gleicher Glaube +0,08, Zweige −0,08, fremd −0,03; heiliger Krieg (Kriegsziel `faith`, auch übers Meer mit Hafen) 4 %/Jahr × Aggression, Sieger bekehrt 40 % der Verlierer; Lehren: Frieden (Krieg erst 15 Stimmung später), heiliger Krieg (Moral sinkt langsamer), Natur (halb so viele Holzfäller, keine Jagd), Ahnen (Alte ≥ 70 Jahre werden «the Revered»), Wissen (Forschung ×1,25), Meer (+1 Fisch), Fruchtbarkeit (Geburten ×1,2), Armut (Raufereien halb, Arbeit ×1,05). World-Reiter Religions mit Glaubenskarte (`renderer.faithView`, Knopf `data-faith-map` in main.ts), Profile und Ortsprofil zeigen den Glauben. World-Fenster jetzt 920 px breit (9 Reiter). Phase E = Kultur und Laune (`society.ts`, Zahlen in `BALANCE.culture`): viertes Bedürfnis `h.culture` (verblasst 0,25/s, Kunst im Ort bremst, Feste füllen), Laune `h.mood` = gewichtete Bedürfnisse (geglättet, `moodTick` jede Sekunde), Gesicht über dem Kopf bei ≥ 90 oder ≤ 25, Balken Culture/Mood im Profil. Rollen (`h.role`, jährlich neben dem Beruf): Philosoph (wise + Intelligenz ≥ 8, Universität bildet max. 2 pro Ort aus) schreibt Bücher (`sim.books`, max. 1 pro Ort in 6 Jahren; «On Tolerance» halbiert 30 Jahre lang Glaubensstreit und heilige Kriege, `sim.tolerance`), Musiker (artistic, nicht Künstler), Dorftrottel (1 pro Ort ab 8 Leuten: dumm+freundlich, sonst dumm, sonst einfach+freundlich; Narrenkappe; Streiche in der Chronik `fool` mit Ursache, «etwas Weises» schreibt ein Philosoph als «The Sayings of …» auf; in der Hauptstadt Hofnarr `jester`; stirbt er, trauert der Ort ab 12 Leuten `foolDied`), Schauspieler (Renaissance + Theater, 2 pro Theater, Stücke über echte Chronik-Ereignisse `play`). Auftritte (Choice/Task `perform` an Taverne/Theater/Bibliothek/Platz) und Besuche (`visit` bei Kultur < 30) nur satt und mit vollem Lager (`need.food < 0,4`). Kulturpunkte pro Ort (Gebäude, Rollen, Künstler, Werke, Bücher) → Stufen 0–4 Primitive/Simple/Educated/Cultured/Enlightened bei 0/5/11/18/26 Punkten (Sterne auf dem Schild ab Stufe 2, Chronik `cultureLevel` ab Cultured): Simple −20 % Raufereien, Educated +0,5 Forschung, Cultured +2 Landreichweite und zieht 2 Junge pro Jahr aus armen unzufriedenen Orten an, Enlightened +15 Loyalität und Bewunderung (+0,05 Stimmung/s). 5 Jahre Laune < 35 → Abwanderung (`discontent`) und −10 Loyalität. Bibliothek schon ab Schrift (+0,6 Forschung, mit Buchdruck +1,5, +0,1 pro Buch), Museum zeigt Werke und Kriegstrophäen (`v.trophies`, nach gewonnenen Kriegen). Felder (Fix): Bauern pflügen bei zu wenig Feldern zu 35 % zuerst (sonst kamen sie vor lauter Ernten nie dazu), Parzellen, Gehege und Burgen dürfen auch auf Land anderer Orte desselben Volks liegen. Phase F = Katastrophen (`disasters.ts`, Zahlen in `BALANCE.disasters`): Regel `sim.rules.disasters` 0–3 (Off/Rare/Normal/Chaos, Faktor `often`, Regler in Stufen mit Wort `data-rule-out`/`data-words`), Knopf 🌋 Disasters (Taste D) mit Werkzeugen Blitz/Vulkan/Hurrikan/Regen (Klick auf die Karte, `onDisaster` in main.ts) und Hitzewelle-Knopf. Blitz (`strike`): Gewitter 0,25/Jahr nahe einem Ort, entzündet Wald/Holzhaus, trifft Menschen (15 % tödlich, Chronik `struck`). Feuer (`sim.fires` Kachel → Sekunden, nicht gespeichert): brennt 8 s, springt auf Wald/Holzhäuser/Felder (in Hitzewellen auch Gras) über, verbrannte Holzhäuser fallen weg, Brandnarben (`sim.scorched`), Bewohner löschen (Choice/Task `douse`, Wert 85, mit Brunnen doppelt so schnell), ab 6 Kacheln benannt (`fire`, ab 25 «The Great Fire of Year N»), nach 30 Löschungen «the Firebreaker» (Chronik + Legende). Vulkan (`wakeVolcano`, nur Berg): 2 Jahre Rauch (`volcanoWakes`, von Göttern 6 s), dann 18 s Ausbruch (`eruption`) mit 3–5 Lavaströmen (2–3 breit, töten, zerstören Häuser, entzünden), Lava kühlt nach 40 s zu Fels, nach 12 Jahren fruchtbares Gras (`world.fertile`, Ernte ×1,6). Hurrikan (`hurricane`, «Hurricane Ada»): vom Meer quer übers Land, Radius 6, deckt Dächer ab, entwurzelt Bäume, versenkt Schiffe, Leuchtturm im Umkreis 40 halbiert den Schaden. Hitzewelle (`heatwave`, «The Long Summer of Year N»): 1–3 Jahre, Wachstum halbiert, Orte ohne Kornspeicher verlieren 10 % Vorrat pro Jahr, warmer Bildschirmton. Regen (Götterkraft, `godRain`): löscht alles im Umkreis 10, verkürzt Hitzewelle. Treibhaus: `sim.temperature` jährlich +0,003 pro Fabrik +0,002 pro Zug −0,008 bei Wald > 22 % −0,004 pro Volk mit Naturglauben −0,02 bei Bewegung (Philosoph ab 1°, `movement`, 50 Jahre), Kurve `sim.tempHistory` im Population-Reiter (`data-temp`), mehr Hitzewellen/Hurrikane, ab 1,5° Schnee weg (`world.melted`), ab 2° (nur Normal/Chaos) Meer steigt (`seaRises`, Sand zuerst, Häuser/Gebäude gehen verloren). Nach Katastrophen: Hingabe +15 (10 % verlieren Glauben), Propheten 10 Jahre doppelt so wahrscheinlich (`sim.disasterYear`). Neue Todesursachen fire/lava/storm/lightning. Phase G = Kinomodus (`cinema.ts`, Knopf 🎬 Cinema in der Leiste, Taste K, Esc/Klick beendet): Klasse `is-cinema` blendet die Oberfläche aus, Overlay `[data-cinema-view]` mit schwarzen Balken (11vh), Vignette, Untertitel (Serif kursiv), Kapitelkarte, «Clean screen» (`data-cine-clean`, ohne Balken/Untertitel). Regisseur: Kandidaten aus neuen Chronik-Einträgen (Spannung aus `TENSION` bzw. `BASE` für ältere Typen, +20 für Favoriten/eigene Figuren, ≤ 20 ignoriert, 25 s gültig) und Live-Szenen (Schlacht 90, Belagerung 90, Ausbruch 95/Rauch 55, Hurrikan 95, grosses Feuer 80, Fest 60), sonst ruhige Szene (Spannung 10, folgt einer Person, Zeit läuft 3×); Szene 6–20 s, nie dieselbe zweimal nacheinander, besserer Kandidat (+5) schneidet nach 6 s; Kamera gleitet (weit bei Schlachten/Katastrophen 1,7, nah bei Hochzeit/Krönung/Personen 4, sonst 2,8) und folgt Bewegtem; Zeitlupe 2 s auf 0,3× bei breach/eruption/fall/overthrown/conquest (`cinema.update` liefert den Zeitfaktor für `sim.advance`); Kapitelkarte «Chapter {n} – {Zeitalter}» bei einem neuen höchsten Zeitalter; Untertitel aus `T.cinema.lines[kind]` (3 Varianten pro Typ, `live_*` für Live-Szenen, `calm`/`calmWild`), sonst die Chronikzeile als Klartext. Musik (`music.ts`): Web Audio, 5 Stimmungen peace/war/festival/grief/disaster (Akkorde, Bass, wandernde Melodie, Rauschtrommel; Vorausplanung 0,4 s), 2 s Überblendung; Stimmung im Kino nach Szenentyp (`MOOD_OF`), sonst nach Weltlage (`Cinema.worldMood`); Rules-Fenster «Cinema & music»: Musik an/aus (`data-music`, wird beim ersten Kino automatisch an), Lautstärke (`data-volume`); Leiste unter 420 px nur Symbole. Dev-Hook `window.tinyIsland` hat jetzt auch `cinema` und `music`; Achtung: das Test-Browserfenster ohne Fokus läuft nur mit ~3 fps (kein Fehler des Spiels). Nebel (Wunsch des Nutzers 2026-11-20): nicht mehr gezeichnet, Orte/Figuren/Schilder/Chronik werden nie mehr wegen Nebel versteckt, der Spieler sieht immer die ganze Welt; `world.fog` bleibt nur als unsichtbares Wissen der Völker (Entdecker, «discovered», Kolonien nur auf gefundenen Inseln, Kontakt übers Meer). Kleine Verbesserungen danach: Life-Reiter ohne Völkerwahl, `sim.place(kind, x, y)` nimmt `sim.peopleAt(x, y)` (Volk des Landbesitzers → nächster Ort auf derselben Landmasse → nächster Mensch → zufällig). Mauern (`render.ts` `wall()`): ein Block wird nur gezeichnet, wenn alle vier Ecken auf eigenem/freiem Land ohne Berg liegen, die Kachel darunter kein Berg ist und er nicht im Ring (`livingRadius + 1.5`) eines anderen Ortes liegt, so kreuzen sich Mauern nie. Gebäude-Profile (`building-panel.ts`): `buildingAt(sim, x, y)` (Mauern ausgenommen, `HALF_SIZE` für Burg/Gehege, Wunder 4×4) und `buildingHtml()` für Haus (Bewohner, Kinder, Ausbau), Gebäude (Text aus `T.building.does` plus Details je Art), Baustelle, Wunder; Klick in `main.ts` nach dem Menschen-Treffer, `panels.selectBuilding`, goldener Rahmen `renderer.drawSelectedBuilding`. Kinomodus spannender: passiert nichts Grosses, läuft ein Zeitraffer (Szene `calm`, Tempo 10, Kamera driftet 5 s über einen Ort, lieber grosse und noch nicht gezeigte, zur Hälfte feiernde, Schild `[data-cine-ff]` «▶▶ Year»), Chronik-Einträge erst ab Spannung 35 (`WORTH`, Feste 30), ein Zeitraffer weicht sofort, eine gleiche Szenenart in den letzten 45 s zählt 20 weniger, Szenen 4–12 s (Schlachten/Belagerungen/Katastrophen ab 80 solange sie laufen, max. 25 s), unter 60 auf 3×; Feste keine eigene Live-Szene mehr, neue Live-Szene ziehende Armee (`army`, 65, folgt dem General, Zeilen `live_army`); Erzähler: fehlt `q`, steht der Gegner in `p` (Kriegserklärung). Bewohner-Erzähler: kleine Momente (`Moment` in chronicle.ts; Chronik-Einträge unter `WORTH` mit Zeilen in `cinema.moments`, jede Geburt über `sim.moments` (nicht gespeichert, max. 30), Einwohner-Marken 10/25/50/75/100/150/200/300 aus `live()`) landen im `feed` (3 Jahre, max. 30, Rang `MOMENT_PRIO`); der Zeitraffer fliegt zum wichtigsten neuen Moment und erzählt ihn, nach 2,6 s eine zweite Zeile (weiterer Moment des Ortes oder `about()`: Einwohner, Anführer, Älteste, Paar, Kinder, Beruf, Jüngste, Zeilen `cinema.about`). Nur ab 60 (`BIG`) wird ein Zeitraffer-Bild unterbrochen, nach zwei Szenen in Folge (`streak`) kommt ein Bewohner-Bild, wenn nichts ab 60 wartet. Erster Tod der Insel = Szene `firstDeath` (60). Eigene Erzählzeilen auch für overthrown, newDynasty, army, landGrab, discontent, colony, stateFaith, foolDied, converted, movement, tier, withdrew, jester, cultureLevel; Fallback «Year {y}.» + Chroniktext. Update 4 «Look und Geschichten» (Plan im Doc, Phasen A–E Look, F–H Geschichten; Vorher/Nachher-Bilder nach jeder Look-Phase): Phase A = eine feste Palette Resurrect 64 in `palette.ts` (`PALETTE`, benannte Einträge `P`, `pal()` rastet jede Farbe per OKLab auf die nächste ein, auch gespeicherte Farben aus alten Ständen beim Zeichnen, `darker()`/`lighter()` gehen entlang der Palette, `pixel()` für ImageData); alle Farbliterale der übrigen Dateien sind auf die Palette eingerastet. `atlas.ts` = Sprite-Atlas (OffscreenCanvas 1024², Regal-Packer, leert sich wenn voll), `render.figure()` zeichnet jede Buchstaben-Figur per drawImage aus dem Atlas. `tiles.ts` neu: pro Welt gecachte Look-Felder (WeakMap, neu bei `world.shape`-Änderung: Distanzen zum Land/Meer/Fuss/Schelf, Tiefe, Höhe, Fels-Rauschen, Trocken/Nass → Biome Wiese/Steppe/Sumpf nur optisch, Steppe erst ab 4 Kacheln landeinwärts), Auto-Tiling mit Ebenen Wasser<Sand<Boden<Wald<Fels und runden Ecken, Felder zwischen Kachelmitten gemischt mit Bayer-Dithering, Berge mit Licht von oben links und Schnee ab Höhe 2,95, je 4 Baumvarianten pro Biom, Deko (Blumen, Steine, Büschel, Pilze, Muscheln, Schilf). `water.ts` = bewegtes Wasser: Maske + 128²-Wellen/Glitzer-Muster auf einem Overlay nur für den sichtbaren Bereich, Schaum-Atlas pro Küstenkachel mit 4 Frames (Pingpong, versetzte Phase), springende Fische und ab und zu Wale, alles in Echtzeit. `world.shape` zählt Formänderungen, `set()` markiert jetzt 5×5 Kacheln dirty. Eine Formänderung kostet ~4–5 ms, eine Kachel ~12 µs. Phase B = Licht, Schatten, Wetter: `atlas.sprite(rows, colors, flip, shadow)` backt einen Schlagschatten (Silhouette nach rechts unten, rgba ink 0.32) mit ein, `render.figure(…, SMALL|BIG)` für Figuren/Tiere/Gräber (1,1) und Gebäude/Häuser (2,1); Bäume und Büsche bekommen in `tiles.ts` einen Pixel-Schatten auf dem Boden der eigenen Kachel (`shade()` = eine Palettenstufe dunkler). `weather.ts` (Simulation, nicht gespeichert): Wind (`angle`, `strength`, dreht langsam, meist von Westen) und Fronten `rain`/`fog`/`storm` (Kreis in Kacheln, blenden 6 s ein und aus, ziehen mit dem Wind, Nebel langsamer); Regen entsteht irgendwo, Nebel über Sumpf oder flachem Land am Wasser, ein Gewitter (`sim.storm`) bringt eine Sturmfront und starken Wind; Wirkung: Regen löscht Feuer (30 %/s) und lässt Felder schneller reifen, Sturm bremst Schiffe (`sailFactor` in ships.ts). `sky.ts` (Darstellung): Wolkenschatten (kachelbare 1024²-Textur, 1-px-Dithering, driftet mit dem Wind in Echtzeit), pro Front eine pixelgenaue Scheibe (innen voll, Rand gedithert) zum Abdunkeln bzw. als Nebelbank, schräge Regentropfen (erst ab Zoom 0,9), Schnee wo sie auf Berge fallen, Pfützen ab Zoom 1,5, Blitz-Flash; Lichthöfe (3 Grössen, Ringe, `lighter`) für Feuer/Lava (nur jede 3.–4. Kachel), Schmiede, Schreine, Leuchttürme, Fenster nur bei dunklem Wetter (`lights` sind jetzt `[x, y, size]`); Farbstimmung nach dem weitesten lebenden Volk (`MOODS`: Steinzeit warm per soft-light, Mittelalter satter per `saturation`, Industrie entsättigt + Dunst), gleitet über Sekunden. Im Renderer: Bäume wiegen sich ab Zoom 1,5 in Böen (Overlay `leaning()` der oberen 3 Zeilen aus dem Atlas, `treeOf()` aus tiles.ts), Fahnen fliegen in Windrichtung und flattern je nach Stärke, Rauch wird vom Wind umgebogen; ab Zoom 3 Blumenkästen, Türknauf und heller Dachfirst an Häusern (`houseDetails`), unter Zoom 1 keine Blasen, Werkzeuge, Fussspuren und Kaminrauch. Kosten (headless): Weltansicht ~5–6 ms, Zoom 2 ~2,4 ms. **Update 4 Phase C (Figuren):** neues `figures.ts` setzt Menschen aus Schichten zusammen: `composeFigure(spec)` (Alter, Geschlecht, Körperbau 0 normal/1 kräftig/2 klein, Frisur short/long/bald/bun/spiky/braid, Bart, Kopfbedeckung, Muster, Werkzeug, Pose stand/walk/work/dance/raise, Frame) liefert ein 14×14-Raster (Erwachsene innen 6×8, mit 1-px-Umrandung 8×10; Kinder kleiner, Alte gebeugt mit grauem Haar und Stock), pro Kombination einmal gebaut und als dieselbe Zeilen-Instanz gecacht (Atlas jetzt 2048²); Werkzeuge sind Mini-Bilder mit `H` als Hand (Ruhe + 2 Arbeitsframes) und werden mitumrandet. In render.ts: `baseSpec()` (Muster nach Volk: Küste Streifen, Wald Umhang, Berge Fell, Steppe Leder, Inselvolk Leinen; Priester/Missionar/Prophet Robe, Kettenhemd bei Rüstung; Hüte nach Volk/Rang: Krone König, Reif Dorfoberhaupt, Helm, Narrenkappe, Strohhut Bauern, eigene Figuren behalten ihr Look; Körperbau/Frisur aus `looksHash(id)`, nicht gespeichert), `activity()` (Werkzeug und Pose aus der Aufgabe: Holz Axt, Stein/Erz Spitzhacke, Feld Hacke, Fisch Angel, Bauen/Schmieden Hammer, Kunst Pinsel, Musiker Laute, Predigt Buch/Arme hoch, Fest Tanz, Kampf Schwert/Keule/Muskete schlagen; Last auf dem Rücken = keine Hand frei), 4-Bild-Laufzyklus, Wippen im Stand. Hauptfiguren (Könige, Propheten, Favoriten, eigene, Generäle, Helden mit ≥6 Siegen oder Feuerretter) haben eine helle Umrandung und ab Zoom 3 ihren Namen (`heroNames`, in `drawLabels`), die Auswahl einen pulsierenden Goldring am Boden. `sim.addHuman` vererbt Haar (85 %) und Haut (zwischen den Eltern). `paintPreview` (Editor) nutzt den Baukasten inkl. Job-Werkzeug. Grösse (Nutzerwunsch: nicht hausgross): Figuren werden mit `FIGURE_SCALE` 0,5 gezeichnet (eine Figuren-Pixel = halbes Welt-Pixel, ganze Menschen-Zeichnung inkl. Overlays/Blasen per `ctx.scale` um die Füsse, `fineHuman`), also ~4×5 Welt-Pixel, halb so hoch wie ein Haus; unter Zoom 2 (`FINE_ZOOM`) einfache 4×5-Figuren (`farHuman`, `FAR_*`). Kamera-Maximum jetzt 8×. Kosten: ~500 Leute im Bild Zoom 1 ~3 ms. **Update 4, Phase D (Städte und Gebäude):** neues `house-art.ts` baut Häuser aus Teilen (Dach von schräg oben + Vorderwand, Licht von links oben, Schatten vom Atlas): pro Volk eigenes Material (`MATERIAL`/`WALLS`: Küste weisses Fachwerk + blauer Schiefer, Wald Blockhaus + Moosdach, Berge Feldstein + grauer Schiefer, Steppe Jurten (Stufe 0–1) dann Lehm mit Flachdach/Kuppel und Stoffvordach, Inselvolk Flechtwände + Strohdach auf Stelzen) und Dachform pro Variante (`ROOF_SHAPES`: side/hip/gable/thatch/flat/dome), 3 Varianten pro Stufe (Tür, Fenster, Kamin, Läden in Volksfarbe, Blumenkästen, Gauben), gecacht → stabile Zeilen + Farbobjekte (`Atlas.sprite(..., stable)` merkt sich den Slot pro Farbobjekt ohne Schlüssel-String); `ruinArt` (3 Ruinen mit Moos); eigene Silhouetten `TOWNHALL` (Uhrturm), `CAPITAL_HALL` (Hauptstadt ohne Burg/Palast: Turm 2 Stockwerke höher + goldene Fahne), `TEMPLE` (Glockenturm), `SMITHY` (Esse mit Glut, Funken + Rauch in `render.ts`), `TAVERN` (Fachwerk, Schild mit Krug), `PALACE` (Kuppel, Ecktürme mit Fahnen); andere Gebäude bekommen Holz/Stein ihres Volkes (`paletteOf`). Wichtige Gebäude (`RAISED`) stehen auf einem Steinsockel mit Treppe. Gebäude und Häuser eines Orts werden nach y sortiert gezeichnet, Häuser ±1 px versetzt. Burg der Hauptstadt mit hohem Turm und Fahnen auf den Ecktürmen. Neues `town-deco.ts` (nur Optik, pro Ort gecacht, Schlüssel = Häuser/Stufen/Gebäude/Tier/Jahr): Gemüsegärten mit Zaun, Blumengärten mit Hecke (Stein-/Stadthäuser), Wäscheleinen, Holzstapel, Fässer/Kisten/Karren an Taverne, Schmiede, Markt, Speicher, Hafen; Laternen an Strassenkreuzungen + 2 Bänke in Towns/Cities (ab Zoom 1,5); Towns/Cities haben einen gepflasterten Platz (Atlas-Bild) mit Baum/Statue bzw. Brunnen statt Feuer; Felder: Vogelscheuchen (wachsend) und Heuballen (abgeerntet, `drawFields` ab Zoom 1,5). Reiche/arme Viertel: Upgrades nehmen das Haus nächst dem Platz (`nearestHouse`), Stadthäuser nur bis `BALANCE.roads.richQuarter` (0,55) des Wohnradius, Steinhäuser bis `stoneQuarter` (0,8, Berge überall). Strassen folgen weiter dem Raster (nicht dem Gelände). Kosten: 300 Jahre, ganze Welt ~11–13 ms (davon Gebäude ~1,2 ms, Häuser ~0,9 ms), 500 Leute Zoom 1 ~5 ms. **Update 4, Phase E (Bewegung und Juice):** neues `effects.ts` (`Renderer.effects`): ein gemeinsamer Partikel-Pool mit Obergrenze `MAX_PARTICLES` 2000 (Typed Arrays, Entfernen per Tausch mit dem letzten), nichts wird ausserhalb des Bildschirms erzeugt, was ihn verlässt fällt weg. Eigene Uhr in Echtzeit (Effekte sehen bei jedem Tempo gleich aus, dt höchstens 0,05 s), steht still bei `sim.speed === 0` (nicht an `sim.time` messen: die Sim tickt in festen Schritten, manche Frames ohne Tick). Umgebung: Vogelschwärme im V über den Schirm (ab Zoom 0,7, alle 7–16 s), Möwen kreisen über seichtem Wasser (ab 1,5, Schatten auf dem Wasser), Schmetterlinge über Wiese-Biom (ab 2, nicht bei Regen), Glühwürmchen über Sumpf oder bei dunklem Wetter (`Sky.dark`), fallende Blätter aus Wald mit dem Wind, Kielwasser hinter fahrenden Schiffen, Staub an den Füssen Laufender (ab Zoom 2); Rauch/Funken/Fahnen gab es schon (Phasen B/D). Ereignisse: die Sim schiebt `sim.fx` (`Fx` in agents.ts, nicht gespeichert, max. 200 ohne Renderer) bei Geburt (Herz), Hochzeit (Konfetti in beiden Volksfarben + 2 Herzen, ersetzt den alten bunten Puff), fertigem Haus/Gebäude (Staub, fallende Bretter, `effects.hop()` lässt es ~0,35 s aufhüpfen), echtem Schlag Mensch gegen Mensch (`clash`: Funken) und Tod einer Hauptfigur (`sim.isMain`: Geist steigt auf); dazu liest der Renderer neue Chronik-Einträge per id-Wasserzeichen (kein Nachspielen nach Laden): kingdom/succession/newDynasty/godCrowned/wonderBuilt → Lichtstrahl von oben + Gold, battle → Staubwolke + Wackeln ab Zoom 2,5 (`effects.shake()` verschiebt das Bild), invention → Glühbirne mit Strahlen, royalWedding → Konfetti, newAge → Lichtring aus Blöcken über die ganze Karte (nur der Winkelbereich auf dem Schirm wird gezeichnet). `sim.puffs` wird jeden Frame in den Pool übernommen und geleert. Pro Ereignisart kurze Mindestpause (`EVENT_GAP`), höchstens 4 Strahlen und 2 Ringe. `effects.clear()` bei neuer Welt. Neues `sounds.ts` (`Sounds`, eigener AudioContext wie `Music`): Umgebung aus Rauschen (Meer: braunes Rauschen + Tiefpass mit langsamem Schwellen, Markt: Bandpass) und Einzelklängen (Vogelzwitschern, Hämmern bei Baustellen, Schwerter in der Schlacht), Pegel alle 0,3 s aus dem Bildschirm (`effects.listen`: Wasseranteil, Land, Zoom, Baustellen, Städte, Schläge); kurze Effekte pro Ereignis (Glockenspiel, Glocken, Rumms, Fanfare, Klirren, Horn, fallender Ton, Ding, Akkord), nur wenn es auf dem Schirm passiert, je Art mit Wartezeit (`GAP`). Häkchen «Sounds» (`data-sound`, aus bis zum Klick) im Rules-Fenster unter «Cinema & sound», der Lautstärkeregler gilt für Musik und Sounds. Headless läuft die Bildschleife kaum: für Screenshots Frames selbst treiben (`sim.advance(0.016)` + `renderer.draw` mit 16-ms-Pausen). Kosten: voller Pool +0,2–1,2 ms, 536 Leute + 2000 Partikel ≤ 7,3 ms (p90), Ring ~0,4 ms. **Update 4, Phase F (jede Welt startet anders):** neues `saga.ts`: `rollSaga(seed, {start?, shape?})` (eigener Zufall `randFor(seed,'saga')`, gleicher Seed = gleiche Geschichte) würfelt Weltname (Wurzel aus ROOT_A×ROOT_B + Namensform je Form), Inselform (`SHAPES`: great/archipelago/twin/ring/volcano/long), Startsituation (`STARTS`: rivals/empire/apart/exiles/ruins/scarce; `picked` nur wenn gewählt und anders als gewürfelt), Völker des Starts, Charakterwerte je Volk (`Nature` war/faith/sea/open −1…1, Rivals +0,3 Krieg, Apart/Exiles/Inselvolk +0,35 See), Schöpfungsmythos (Openings + 24 Schöpfer + 20 Taten + Erben je Start + 20 Schlusssätze = 94 Bausteine), Name des ersten Glaubens, Prophezeiung (21 Zeichen × 21 Taten × 4 Formen, `omen`/`deed`-Schlüssel für den Erzähler in Phase G). `sim.saga` (null auf leerer Insel) wird gespeichert; alte Spielstände bekommen `rollSaga(seed,{shape:'great'})` mit `legacy: true, told: true` (keine Startregeln, z. B. kein Nahrungsabzug). `world.generate(seed, shape, {apart, scarce})`: `layout()` plant Blots (`lift()`: Ring, Kegel, Biegung) und Inseln; great = alte Form mit gleicher Zufallsreihenfolge; Archipel: nahe Inseln `found`; Twin: zwei Landmassen + gewellte seichte Meerenge (bei Apart tief); Ring: Lagune als seichtes Wasser (`lagoon()`); Inselmitten müssen Land sein (`nearestLand`, Originalrahmen in `Island.frame`); Scarce: Beeren ×0,3 + 4 fruchtbare Flecken. Neues `starts.ts`: `placeStart()` (aus `populate`, Tiere bei Scarce halbiert, Inselvolk nicht auf einer schon besetzten Insel), `sagaTick()` jede Sekunde (Exilanten-Schiff landet nach 1,5 Jahren + 30 s Fahrt, 7 Leute + Wrack + Chronik `exiles`; Relikte: wer 2,5 Kacheln an eine Ruine kommt, findet es → Chronik `relic` + `gift()`), `SCARCE_FOOD` 0,65 auf `growNature`. Ruinen = `newVillage` (jetzt exportiert) mit `ruin: true` und 5–7 Häusern, Chronik `oldRuins`. Charakter wirkt in `shiftMood` (negativ × (1 + 0,25·Σkrieg), positiv × (1 + 0,2·Σoffen)), Propheten-Chance × (1 + 0,5·fromm), Entdecker/Siedler × (1 + 0,6·See); der erste Glaube heisst wie im Mythos. Neues `saga-card.ts`: `TitleCard` (Overlay `[data-saga-card]`, Klasse `is-saga` blendet die UI aus, Text blendet gestaffelt ein, Kamerafahrt: offenes Meer → Insel → Lager je Volk/Ruinen/Landestrand → Insel, je 5,5 s, danach langsames Schweben; Klick/Enter/Leertaste/Esc beginnt) bei jeder neuen Welt (Start-Buttons, R-Taste, Saga-Tab), nicht nach Laden; `islandShot()` rahmt alle bekannten Inseln (auch für `frameIsland`). World-Fenster: erster Reiter «Saga» mit Name, Form, Start, Mythos, erstem Glauben, Prophezeiung (erfüllt?), Schiff, Relikten, Charakter-Balken je Volk, Auswahl Start (gewürfelt oder eine der 6) + «New world» + «Show the title card». Teilen-Link nimmt `&start=` mit, wenn gewählt. CSS für innerHTML-Teile per `:global()`. **Update 4 Phase G (Erzähler, ersetzt `storyteller.ts`):** `narrator.ts` läuft einmal pro Jahr (`narratorTick`, Zustand `sim.story`, gespeichert; alte Saves bekommen `newStory`). Spannung 0–100 aus Kriegen, Hitze der Chronik (`TENSION`), schlechter Stimmung, Blutfehden, Hungertoten und schnellem Wachstum, geglättet; Kurve in `story.curve`. Akte rise → conflict → climax → aftermath → rise (Ziele 20/45/75/20, Wechsel nach Spannung oder Dauer, jeder Akt = Chronik-Eintrag `act`, römisch nummeriert). Zu ruhig → Wendepunkt (TWIST_GAP 10 Jahre), passt → laufen lassen bzw. kleiner Schubs (alter Storyteller: Held, Fremder, Thronanwärter, Erzfund), zu wild → Ruhe (Stimmung +6, Erntefest). Wendepunkte je einmal pro Welt, nur wenn sie passen: Zeichen der Prophezeiung (Kind-Prophezeiung → Auserwählter), Vulkan (Omen mountain), fremdes Schiff (`sendShip(..., twist)`), Erz an der Grenze, Prophet, Verrat im Bund, verbotene Liebe, verschwundener Erbe (kehrt 8–15 J. später zurück). Erfüllte Prophezeiung (`watch` prüft Chronik auf Omen-/Tat-Arten) → `saga.prophecy.fulfilled`, Eintrag `prophecy`, Höhepunkt. Hauptfiguren 2–4 pro Akt (`story.cast`, `sim.castIds`, eigene Editor-Figuren bevorzugt): überleben bis zum Nachspiel öfter (40 %, ausser Alter/Hunger), +15 % Lebensdauer, Held ×1.3 Schaden, Gegenspieler schmieden öfter Pläne (0.06), Kino +15, `isMain`. Rules-Fenster hat jetzt Reiter «Rules» / «Story» (`story-panel.ts`: Akt, Spannungsbalken + Kurve mit Ziel, Hauptfiguren klickbar, offene Fäden, Wendepunkte). Effekte: sign → Lichtring, prophecy → Krone + Ring, chosen → Krone. Langläufe ohne Browser: Sim-Module mit esbuild für Node bündeln (`--bundle --platform=node`), `sim.advance(0.25)` bei Tempo 10 = 2.5 s, also 12 Aufrufe pro Spieljahr. Update 4, Phase H (Buch der Welt): `book.ts` (Daten, Typ `WorldBook` – `Book` ist schon in society.ts vergeben) und `book-panel.ts` (Fenster «The Book of X», Taste H, Leisten-Knopf 📖). `sim.book` sammelt über `chronicle.onAdd` → `bookNote` die besten Ereignisse (Gewicht, ab 40), Tote, Herrscher, Hauptfiguren mit Aussehen; Geburten zählt `bookBirth` (social.ts), weil die Chronik nur Favoriten-Geburten hat. `bookTick` jährlich nach dem Erzähler: neues Kapitel bei neuem Akt oder Wendepunkt (ab 6 J.) oder nach 80 J.; Epilog, wenn ein Volk ausstirbt (nicht Islanders) oder im Jahr 1000, danach Kapitel «after». Kapitelende speichert Grenzkarte (Lauflängen-String `mapOf`) und Bevölkerung und schreibt Chronik-Eintrag `chapter` (Kino zeigt dafür eine Kapitelkarte, `bookCard`; die Zeitalter-Karte heisst jetzt `ageCard`). Titel und 3–6 Sätze Zusammenfassung aus Textbausteinen in `UI…tinyIsland.book`; Seite mit Initiale, Porträt (`paintPreview`, König mit Krone, Prophet mit Robe), Karte zugeschnitten aufs Land; Personenverzeichnis mit Lebensdaten, Klick → Kamera zur Figur oder zum Grab; Export Seite 1000×640 oder ganzes Buch (Cover + bis 40 Seiten) als PNG. Alte Spielstände ohne `book` bekommen ein Kapitel 'resume'. Pfeiltasten blättern, solange das Buch offen ist. **Update 5 «Freie Reiche» (Plan im Doc 3eVMkJSB8cALoNSqJMXdgE, Phasen A–E, eine pro Schritt):** Entscheide: Reich ersetzt Volk dynamisch (jede Dorfgründung = Reich, König/Hauptstadt/Vasallen erst ab Grösse), 12 Reichsfarben (frei bei Tod, alle belegt → keine neuen Reiche), Zufallsinsel startet mit 2–3 Reichen, leere Insel ohne, Inselvolk wird normales Reich, Editor-Standard «Wanderer» + Dropdown lebender Reiche, Wanderer ~5 Jahre allein → nächstes Dorf, Götter-Gabe «Zähmen»; Phase B (Gehege) erst Todesursachen loggen und zeigen, dann ändern. **Update 5, Phase A (Werkzeuge):** neues `brush.ts`: Pinsel 1–30 Kacheln rund/eckig (`brushTiles`, rund 5 = altes M, 9 = altes L; Vorschau-Umriss `render.drawBrush`), Leben in Gruppen 1–50 (`spawnGroup`: begehbare Kacheln derselben Landmasse im Radius `spreadOf`, halb Frauen, 18 % Kinder / 10 % Alte, Volk = `peopleAt`), Obergrenze `CREATURE_LIMIT` 1500 Lebewesen (Hinweis `lifeFull`), Ziehen setzt weitere Gruppen im Abstand ≥ Gruppendurchmesser. Einstellungen in localStorage `jxsi_tiny_island_tools`. Tasten [ / ] (Shift = 5er) und Alt+Mausrad ändern Anzahl (Leben-Werkzeug) oder Pinselgrösse. Dock-Leiste `.ti__bar` scrollt auf schmalen Handys statt links abgeschnitten zu werden. **Update 5, Phase B (Gehege-Fix):** Testlauf (150 J.) zeigte: Gehege blieben leer, weil der Hirte als letzter Job verteilt wurde (alle Erwachsenen schon vergeben) → Tiere blieben wild und wurden von allen Jobs gejagt. Fix: `jobs.ts` gibt jedem Gehege direkt nach den Bauern einen Hirten; `penVillage` (Besitzer, Hover «Owned by …» via `ownedBy`), Jagd bricht ab wenn die Beute eingefangen wurde, Orte mit Gehege jagen nur bei `foodYears < BALANCE.food.warnYears`, `huntable` erst ab `BALANCE.pens.protect` (10); Stall nimmt nur wilde Pferde; Herde wächst über `limit`, Überschuss (älteste) wird geschlachtet, min. `keep` 4; Wölfe nur an Gehege ohne Steinmauer und ohne Hirte im Umkreis `guard` (`guarded`); verlorene Fehde (`war.ts subdue`) → `stealHerds` (halbe Herde läuft zum Sieger). Neue Statistik `sim.farmDeaths` (wie `deaths`, gespeichert, fehlt in alten Ständen → leer), Liste «Animal deaths by cause» im Population-Reiter (`panels.deathBars`). Nach dem Fix: 18 Gehege / 104 Tiere / 17 Hirten in J. 150, gejagt 747 → 257. Wölfe sterben auf Zufallsinseln früh aus (Jahr 10–40) → Phase D. **Update 5, Phase C (Reiche statt Völker):** `People` ist jetzt ein String = Reich-ID (`r1`, `r2`, …; alte Stände behalten `coast`/`forest`/`mountain`/`steppe`/`islanders`), `WANDERER` = `'wanderer'` für Leute ohne Reich. Neues `realms.ts`: modulweite Tabelle (`realms`, `livingRealms`, `realmIds`, `realmName`, `colorOf`, `colorIndex`, `styleOf`, `natureOfRealm`, `isNative`, `foundRealm`/`fallRealm`/`riseAgain`, `freeColor`), 12 Farben `REALM_COLORS` (frei nach Untergang; alle belegt → keine Neugründung, Wanderer schliessen sich an), Aussehen über einen der 5 alten Stile (`Style`, Häuser/Dächer/Namen/Kleidung), Namen `realmNameFor` (verschiedene Anfänge, keine Vokalhaufen). Perks kommen aus Traditionen des Orts (`v.traditions`, `perksFor`, `perksOf(sim,h)`, `hasTradition`; `farm` wirkt auf Ernten), alte Völker → `OLD_TRADITIONS`, neue Orte starten mit `FIRST_TRADITION[style]`. Neues `realm-life.ts` (`realmTick` einmal im Jahr): Reich ohne Ort fällt, wenn < 4 Leute unterwegs oder 5 J. ortlos (`placelessYears`), Schonfrist 2 J. für junge Reiche (Schiff-Story), Mitglieder werden Volk ihres Wohnorts oder Wanderer, gefallenes Reich mit Ort steht wieder auf; friedliche Vereinigung (klein ≤ 2 Orte, Stimmung ≥ 80, gleiche Landmasse, 15 %/J; Personalunion 5 %/J, `absorb`), Abspaltung `secede` (Kolonie gewinnt Unabhängigkeit → Tochterreich mit `mother`, Natur leicht verändert); Traditionen `traditionsYear`: Anteil der Leute im Beruf ÷ Inselschnitt, `craft` = craft·0,8 + Verhältnis, gewonnen ab 1,5, gehalten ab 1,15, max. 2, Chronik «known for». `villages.ts settle`: Wanderer (`wander`, `h.roamSince`) gründen zu 4+ nach 1 J. zusammen Ort + Reich (Stil aus dem Gelände `styleOfLand`, Gründer = Anführer, Chronik `realmFounded`), schliessen sich nach 1 J. einem Ort in 16 Kacheln an, nach 5 J. dem nächsten auf ihrer Insel (`switchPeople` setzt auch Registry/LP). Wanderer: neutrale Kleidung ohne Schärpe, keine Stimmungen/Kriege (`shiftMood`/`trespass` ignorieren sie); Reichsmitglieder tragen eine Schärpe in Reichsfarbe (`sash`, Farbe `j`). Startreiche aus der Saga (`saga.realms`), Inselvolk = Reich `islanders` (native), Ruinen-Start mit Wanderer-Ruinen. Editor: Dropdown `data-e-people` (Wanderer + lebende Reiche). Panels: `S.peoples` ist ein Proxy auf `realmName`, Punkte per `colorOf` statt CSS-Klassen, Liganamen «League of {Reich}», Werk-Nomen per Stil, Dorf-Panel «Known for», Texte ohne «the {p} people». Save v9: `realms` + `nextRealm`; Migration `oldPeoples` macht vorkommende alte Völker zu Reichen (Coastfolk, Forestfolk, Mountainfolk, Steppefolk, Islanders; Natur aus der Saga), Orte bekommen `OLD_TRADITIONS`. Werte in `BALANCE.realms` und `BALANCE.traditions`. **Update 5 Phase D (Wolf → Hund):** neues Modul `dogs.ts`, neue Tierart `dog` (`AnimalKind`, SPEED 1.9, HP 30, LIFE 11+5). Wölfe leben 10–15 J., Rudel 3–6 (`pack`, `placePack`, Start 2 Rudel, `followPack` hält zusammen), Welpen per `wolfPup` (`BALANCE.dogs.wolfPups`, neues Rudel ab 7), CAP 30. Unter 6 Wölfen greifen sie keine Menschen an (`harmless`); Menschen wehren sich weiter nur, wenn angegriffen. Wilde Rudel jagen Beute nur auf derselben Landmasse; gibt es < 3 wilde Wölfe, kommt 35 %/J ein neues Rudel aus dem tiefen Wald (`wildPack`, nur wo Wild ist). Zahmheit `tame` 0–100: Orte ab 6 Leuten haben einen Abfallhaufen `v.dump` am Rand (gezeichnet, `HEAP`), hungrige Wölfe in 14 Kacheln fressen dort (+3), kind/friendly Leute füttern (+12, Herzchen, Lebensgeschichte `fedWolf`), Wolfsflüsterer ×4; Welpen erben Elternschnitt +8; fern von Orten (30 Kacheln) verwildern sie langsam. Ab 30 keine Flucht vor Menschen (`calmWolf`), ab 50 keine Herden-/Menschenangriffe (`peacefulWolf`, Hirten jagen sie nicht mehr). Bei 100 wird der Wolf Hund des nächsten Orts, falls dort Platz ist (`adopt`, max(2, Leute/5)), sonst bleibt er bei 99 und bekommt keine Welpen; erster Hund eines Orts in der Chronik (`firstDog`/`firstDogTamed`, `v.firstDog`). Hunde: Name (`DOG_NAMES`, eindeutig pro Ort), Fell aus der Palette (`FURS`, Farben MÜSSEN Palettenfarben sein, sonst snappt `pal()` sie weg), kleiner Sprite mit Schwanzwedeln (`DOG`/`DOG_WAG`/`DOG_RUN`), Welpen im Ort (`dogPup`), Streuner suchen einen Ort. Rollen alle 5 s (`assignDogs`): Hütehunde je Gehege (zählen in `guarded`), 2 Jagdhunde (Jäger mit Hund ×2 Schaden, `huntDog`), Kriegshunde ab Eisenzeit im Krieg (Anteil 34 %, beissen Feinde), Rest Familienhunde mit `master` (Sozial +, Trauer `dogDied` −20). Götter-Gabe «Tame» im Katastrophen-Fenster (`tameAt`, Chronik `godTame`). Zähler 🐕, Hover zeigt Name/Ort/Rolle bzw. Wolf-Zahmheit. Kein Save-Bump (Felder per Spread). Werte in `BALANCE.dogs`. Hund-Hover-Strings (`tameness`/`dogOf`/`stray`/`dogRoles`/`petOf`) werden in `strings` der Astro-Seite übergeben (fehlten in D, Hover crashte). **Update 5 Phase E (Erfindungen + Schiffe):** Banner oben Mitte (`banners.ts`, `Banners` liest neue Chronik-Einträge `invention`/`inventionSpread`/`newAge` per ID-Wasserstand, max. 3 gestapelt, 5 s, Klick → `panels.jump` (Kamera + Profil), Glocke = vorhandener Sound `invention`; grosse Zeitalter-Karte `[data-age-card]` in der Mitte; Sprünge > 40 Einträge = Laden → nichts zeigen; versteckt in Kino/Saga). Einstellung «Invention banners» all/ages/off im Regeln-Fenster unter Kino & Ton (`[data-banner-mode]`, localStorage `jxsi_tiny_island_banners`). `--ti-top-h` per ResizeObserver auf `.ti__top`, damit die Banner unter der Leiste sitzen. Verbreitung `spreadTick` (jährlich): Reich lernt seine nächste Erfindung von Reichen in Kontakt (Orte < 30 Kacheln auf gleichem Land oder Handelspartner `tradedWith`), 5 %/Lehrer, max. 20 % (`BALANCE.inventions`), `invent(…, from)` → `by.s`, Chronik `inventionSpread`. Erfinder bekommen `h.inventor` (erste Erfindung) → Profil «💡 Mira the Wheelmaker» (`inventions[k].title`, `inventorTitle`). «First …!»: `first(sim, p, inv, x, y)` einmal pro Reich+Erfindung (`tech.first`, gespeichert), Funkeln + Schild auf der Karte (`sim.firsts` → Renderer `firstSigns`, 5 s Echtzeit) + Chronik `firstThing`; Auslöser: Werkzeug/Waffe/Rüstung geschmiedet (ai.ts craft), Feld gepflügt, Wagen (Rad), Boot beim Fischen, Steinhaus (Level 2), Gebäude via `FIRST_BUILDING` (villages.ts), Hochseeschiff (`launch`). Ortsschilder zeigen das Icon der neuesten Erfindung des Reichs (`renderer.inventionIcons`). Schiffe: Händler breit/rund, helles Segel mit Münze, Fässer/Kisten, kleine weisse Flagge (`TRADER_COLORS`); Kriegsschiff lang mit spitzem Bug, Segel in Reichsfarbe mit goldenem Kreuz-Wappen, Schilde an der Reling, Kanonenluken (Schiesspulver) sonst Ruder, grosse Reichsflagge + rote Kriegsflagge im Krieg (`warshipRows`, 4 Varianten). Tempo Händler 1.7, Kriegsschiff 2.6; Schiffe einer Armee in Formation (Render-Versatz). Badges im Bildschirmraum (`drawShipIcons`): Münze/Schwert bis Zoom 2, angreifende Kriegsschiffe (state out) immer Schwert auf Rot. Hover-Tipp pro Schiff (`shipTips`). Händler drehen bei feindlichen Kriegsschiffen < 9 Kacheln oder Kriegszielen (`warZone` = Ziel einer Armee) um und wählen solche Orte nicht als Partner; Patrouillen merken ihr Ziel in `partner`. Kein Save-Bump. Hunde-Balance nach Langtest (vorher in den meisten Welten keine Hunde): hungrige Wölfe (Hunger < `dogs.starving` 50) suchen Abfallhaufen bis `starvingRange` 45 und fliehen auf dem Weg dorthin nicht vor Menschen (animals.ts thinkWolf); neue Wildrudel (`wildPack`) entstehen im Waldband zwischen `wildAfter` und `starvingRange` und sind jung (`wildPackAge` 3.5); Fressen am Haufen bis 3 Kacheln. 6 Testwelten in Node (scratchpad dogsim.ts via esbuild): erster Hund Jahr 19–36, wilde Wölfe bleiben. Update-Post: `src/content/updates/2026-12-09-tiny-island-update-5.md` (/updates/tiny-island-update-5, Bilder `src/assets/updates/ti5-*.webp`, Titelbild = OG ti5-banner). Profil: Erfinder-Titel als eigene Zeile unter dem Namen. Feedback-Runde nach Update 5 (2026-12-09): Reichsleiste `realm-bar.ts` als zweite Zeile im Top-Bar (`[data-realm-bar]`, Chips in Reichsfarbe mit 👑/Leuten, Klick → Hauptstadt, Kriege rot «A ⚔️ B» rechts bzw. auf dem Handy zuerst, Fehden zwischen Orten gestrichelt, Reiche im Krieg rot pulsierend). Reichsnamen überall als Farbschild `realmTag(p, name?, extra?)` aus realms.ts (Text weiss/dunkel nach WCAG-Kontrast, CSS `.ti-realm` global): Profile, Ortsfenster, Gebäude, Chronik, Book, Story; Hover-Tipp mit Reichsfarben-Streifen (`--tip-realm`). Ortsschilder: Unterkante in Reichsfarbe, im Krieg roter Rahmen + «⚔». Chronik-Highlights: `highlightOf(kind)` in book.ts (Book-`WEIGHT` + `CHRONICLE_WEIGHT` für Krieg/Reiche; ≥70 `is-big`, ≥50 `is-notable`, rot `is-dark` für Kampf/Fall, sonst gold), neue grosse Einträge blinken 4 s (`is-fresh` mit negativem animation-delay), roter Punkt `has-alert` am Chronik-Knopf solange zu. Reiterei: `BALANCE.cavalry` (share 0.6, catchRange 30, speed 0.7) – ab Bronzezeit Reiter, Mittelalter Ritter, Pferde aus allen Ställen des Reichs, dann wilde Pferde einfangen (`kill(a,'tamed')`), Heerführer reitet mit, `army.mounted` (Anteil) macht den Marsch schneller (ai.ts raid). Book: «Book as PDF» (`pdf.ts`, eigener PDF-Schreiber ohne Abhängigkeit: Titelseite + ein JPEG pro Kapitel, 1.5×, bis 200 Kapitel); `plain()` dekodiert jetzt `&#39;`/`&#38;` (Religionsnamen wie «Fisher's» im Bild-Export). Mauern: `wallBusy` (Häuser inkl. Kachel darüber, Gebäude-Fussabdruck, Baustelle, Plots) + Felder + Strassen bleiben frei; der Ring läuft pro Richtung knapp hinter dem äussersten Haus (48 Sektoren, `OUTSIDE_WALL` ausgenommen) und weicht bis 3 Kacheln aus, sonst Lücke; Punkte gecacht in `wallCache`. |
| `/10s`            | How long is 10 seconds? Start drücken, bei gefühlt 10 s stoppen, keine Uhr. Ergebnis, Abweichung, geschätzter Prozentrang (Normalverteilung, keine echten Spielerdaten), Kommentar, Teilen (Web Share / Zwischenablage), Bestwert in `localStorage` (`jxsi_10s_best`). Rein clientseitig. Kurzlink `jxsi.ch/10s` (auch `www.`), Worker leitet per `FUN_SHORT_LINKS` weiter. Vorschaubild `src/assets/fun/10s-og.png` |
| `/face-witness`  | Face Witness, ein Daily-Game (seit 2026-11-21, vom User als Claude-Artifact entworfen, für die Seite auf Englisch übersetzt und auf 16:9 umgebaut): Phantombild nach Zeugenaussage im Look einer Polizei-Software von 1996 (Desktop-Teal, graue Win95-Fenster, Navy-Titelleiste, Arial). Fun-Layout `bare`; das × der Titelleiste führt zurück zur Spieleliste. Code in `src/lib/face-witness/`: `parts.ts` (8 Teile head/hair/brows/eyes/nose/mouth/moustache/glasses, je 5 Varianten (Brille 4) als Vektor-Zeichnungen auf drei Ebenen: weich, scharf, Lichter), `render.ts` (jede Variante einmal in doppelter Grösse gezeichnet, geblurrt und in zufällige Punkte nach Dunkelheit verwandelt, als Sprite gecacht; Bild 500 × 600 Einheiten, Canvas 1000 × 1200), `case.ts` (Täter aus der Fallnummer: Variante, Breite/Höhe ±22 %, Höhe ±14, Abstand ±12, 45 % ohne Schnauz, 65 % ohne Brille; Zeugenaussage mit Zusätzen wie "wider than normal"; Wertung pro Teil: richtige Variante 60 + 40 × Passung, sonst bis 20; Gesamt = Mittel), `game.ts` (Fenster: Menüs File/Edit/View/Help, Werkzeugleiste, Library mit Vorschaubildern, Part Settings mit Reglern, Ziehen auf dem Bild, Undo/Redo bis 100, Entf löscht, Auswertung mit beiden Bildern, Balken und Teilen-Text aus farbigen Quadraten, "WANTED"-Poster zum Speichern, freies Zeichnen). Fall 1 = 2026-11-21, Tageswechsel um Mitternacht Zürich (`dayIndex` aus `src/lib/daily.ts`); Entwurf und Abgabe in `localStorage` `jxsi_facewitness_draft_<n>` / `jxsi_facewitness_done_<n>`; jede Zeile der Zeugenaussage lässt sich abhaken (Win95-Kästchen, Text grau und rot durchgestrichen, `jxsi_facewitness_ticks_<n>`). Layout: 16:9-Fenster `--w = min(1440px, 100vw − 24px, (100dvh − 24px) × 16/9)`, links das Bild 5:6 in voller Höhe (Canvas absolut darüber, damit seine Pixel nicht die Grösse bestimmen), rechts Zeugenaussage (max. 32 % der Fensterhöhe, auf kurzen Schirmen 24 %), Tabs, Panel (scrollt); unter 640 px Höhe kompaktere Knöpfe; Handy hochkant (`orientation: portrait` bis 820 px) gestapelt ohne festes Format. Lokal: `?case=N` spielt einen anderen Fall (Tests, Screenshots ohne Spoiler). Texte in `UI.fun.faceWitness` (Teile-Namen und Zeugen-Formulierungen in derselben Reihenfolge wie `parts.ts`). Kurzlink jxsi.ch/face-witness. **Zwischensequenz** nach Submit (`scene.ts` Ablauf, `scene-art.ts` Grafik + CSS, per dynamischem Import; "Replay scene" in der Auswertung): "Printing composite …" mit 95-Blockbalken im Programm, Abblende, Kinobalken, Polizeirevier bei Nacht als eine SVG 1600 × 900 (Regenfenster mit Stadt und Blaulicht, Hängelampe mit Lichtkegel und Staub, Korkwand mit rotem Faden, Uhr mit echter Zeit, WANTED-Poster, Garderobe, Aktenschrank, Pflanze, Tisch mit Akten, Block, dampfender Tasse); gegenüber eine von 4 Figuren (Fallnummer % 4: Edna Pike, Mia Larsen, Tom Becker, Arthur Hale), vorne die Hände des Detektivs mit dem echten Phantombild (Canvas als data-URL). Ablauf: Totale mit langsamer Rückfahrt → Blatt hoch, "Is this the guy?" → Nahaufnahme, Figur schaut aufs Blatt "…" → Reaktion nach Trefferquote (`moodOf`: delighted ≥ 80, happy ≥ 60, unsure ≥ 40, annoyed ≥ 20, furious darunter) mit Satz über bestes (nur Teile, die der Täter hat) oder schlechtestes Teil → "See the verdict ▸". Alle Ausdrücke sind gleichzeitig gezeichnet, CSS schaltet über `data-st` (Brauen, Pupillen, Münder, Halbmond-Augen, Röte, Wangen, Arme mit `translate`+`rotate`, Effekte Sterne/!/?/Tropfen/Zornesader/Dampf); wütend: Fäuste, Bildschütteln, Tasse hüpft. Grafik in Weltkoordinaten ohne SVG-transform-Attribute an animierten Eltern (CSS-Ursprünge in px, `transform-box: view-box`; Brauen/Augen `fill-box`), nur transform/opacity animiert. Klick auf die Box vervollständigt den Text bzw. geht weiter, Skip/Esc beendet. Hochkant: Szene quadratisch (`preserveAspectRatio slice`), Box unten fixiert. Reduced motion: alles ohne Bewegung. Texte `UI.fun.faceWitness.scene`. |
| `/2-many-notes`  | 2 Many Notes (seit 2026-11-22 veröffentlicht: in `GAMES`, Kurzlink jxsi.ch/2-many-notes, Thumbnail + OG-Bild aus Spiel-Screenshots `src/assets/fun/thumbs/2-many-notes.jpg` / `src/assets/fun/2-many-notes-og.jpg` (JPG, weil das Filmkorn PNGs auf über 1 MB bläht), Update-Post 2026-11-22-2-many-notes; Plan im Claude-Doc "2 Many Notes – Game Design Plan", in 6 Phasen gebaut): 3D-Büro in Three.js (`three` + `@types/three`, nur auf dieser Seite dynamisch geladen; die Vite-Chunk-Grössenwarnung beim Build kommt davon), Ich-Perspektive am Schreibtisch, umsehen per Bildschirmrand/Ziehen (Touch: Wischen). Haftzettel (Caveat-Handschrift auf Canvas-Textur, `@fontsource/caveat`) anklicken = lesen, erledigen = abreissen, zerknüllen, in den Papierkorb werfen, Zähler oben. Code in `src/lib/many-notes/`: `world.ts` (Büro aus einfachen Formen in Metern, Objekte mit ids), `notes.ts` (`NOTES` mit Ort und Art `instant`/`action`, Textur, Papierkugel), `audio.ts` (Web-Audio-Geräusche ohne Dateien), `game.ts` (Kamera, Raycast, Tweens, was jeder Klick tut: Flasche→Pflanze, Tacker→Bericht, Sandwich→Eimer, Tasse, Telefon klingelt ab 18 s alle 26 s, Lampe, Fenster, Stifte (einer schreibt), Sofort-Zettel). Phase 2: alter Röhrenmonitor, 12 Zettel im 4×3-Raster verdecken den Bildschirm wirklich (`SCREEN_GRID` in notes.ts); Klick auf den Monitor = Kamera fährt nah heran (Modus `zoom`, Zurück-Knopf/Rechtsklick/Esc). `deskos.ts` = DeskOS 98 (eigener Look, Logo aus drei gefächerten Zetteln, nicht Windows nachahmen) auf einem 512×384-Canvas (2× gezeichnet) als Textur, Klicks über die UV-Koordinate des Raycasts; Zustände aus → Start → Login → Desktop (Mail/Sheets/Printer/Trash). Passwort = Name der Pflanze (GERALD, Etikett am Topf, Klick auf die Pflanze zeigt es), blauer Zettel als Hinweis; Karens Mail: nur die höfliche von drei Antworten zählt. Tippen über ein unsichtbares Input (`data-mn-type`), damit Handys die Tastatur zeigen. Gelb = Tisch, Pink = Computer, Blau = Hinweis. Phase 3: 65 Zettel (Schicht 1 = Tisch/Raum 40, Schicht 2 = Computer 25), definiert in notes.ts (`NOTES`, Pinnwand-Raster `BOARD_GRID`, `after` = erscheint erst wenn andere Zettel/Ereignisse wie `@boss` erledigt sind, zählt aber von Anfang an; `with` = blauer Hinweis-Zettel geht mit). Neue Requisiten in `props.ts` (Pinnwand, Uhr, Bild, Kalender, Ente, Stressball, Schneekugel, Radio mit Muzak, Taschentücher, Kaffeering, Bananenschale, Dose, Geburtstagskarte, Quittungen, Kabelknoten, Drucker + Papier), Teile in `world.parts`. Halten: Flasche, Tacker, Sandwich, Banane, Dose, Taschentuch, Papier, funktionierender Stift (nach dem Stift-Zettel). DeskOS-Apps: Mail (Karen/Boss/Mum antworten, Spam löschen, Cheese Facts abbestellen, IT-Umfrage 5 Sterne nach dem IT-Anruf), Sheets (Kaffeebudget: 9, dann Save), Drucker (braucht Papier im echten Drucker, Ausdruck holen, tackern), Kalender (Do 15:00), Hintergrund, Update (45 s, dann Neustart), Passwort ändern (nicht „gerald…“), Papierkorb, Junk-Icons, Pop-ups nach dem Login, Ding alle 24 s (Lautsprecher stummschalten). Speichern in localStorage (`jxsi_2manynotes_v1`: erledigte Zettel, Ereignisse, Spielzeit, DeskOS-Snapshot; Vorher/Nachher-Bild in `_before`/`_after`), Welt wird über `settle(id)` aus den erledigten Zetteln wiederhergestellt; „Start over“ braucht einen zweiten Klick und sperrt danach das Speichern (sonst schreibt `pagehide` den alten Stand zurück). Ende: Share-Karte 1200×630 (`share.ts`, data:-URL wegen CSP), Rang nach Zeit (`UI.fun.manyNotes.ranks`, Balancing in Phase 6). Phase 4 (Retro-Look, Modelle weiter im Code statt Blender): `textures.ts` (Pixel-Texturen 32–128 px mit NearestFilter, per Seed gezeichnet; meist hellgraue Detail-Maps, die die Materialfarbe tönt; `skin(mesh, name, rx, ry)`), aufgewertete Modelle (Schreibtisch mit Schubladen, abgerundeter Röhrenmonitor mit Pyramidenstumpf-Gehäuse, Tastatur mit Tasten-Textur, Lampe mit Gelenk und Glühbirne, Spiralkabel am Telefon, Tasse „WORLD'S OKAYEST EMPLOYEE“, Deckenplatten und -leuchten). `look.ts`: Tageszeit nach Fortschritt (Anteil erledigter Zettel; Morgen → Mittag → Nachmittag → Abend → Sonnenuntergang beim letzten Zettel) steuert Sonne, Raumlicht, Himmel im Fenster (96×76-Pixel-Canvas mit Stadt, Wolken, Regen, Lichtern am Abend), Sonnenfleck am Boden und Farb-Grading; Regen ca. 48–87 %. Post-Processing mit EffectComposer (leichtes Bloom, eigener Pass: Tönung, Sättigung, Kontrast, Vignette, Filmkorn; MSAA-Rendertarget), langsame Geräte verlieren nach 3 s zuerst Bloom, dann alles. PS1-Wackeln per `onBeforeCompile` (Vertices auf 160×120-Raster). `audio.ts`: drei Busse (Effekte, Ambience, Musik), Ambience (Brummen, Klimaanlage, ferne Tastaturen, Regen lauter bei offenem Fenster); Musik = das Radio (Muzak wird mit dem Fortschritt schneller; bei den letzten 10 Zetteln schaltet es sich mit einem ironisch-epischen Synth-Track selbst wieder ein). Juice: Bildschirm flackert, wenn ein Zettel vom Monitor geht; Kamera wackelt leicht (Telefon, Boss-Mail, neue Zettel, Radio). Einstellungen (⚙ oben rechts: Sound, Musik, Effekte, PS1-Wackeln) in `jxsi_2manynotes_settings`. Phase 5: 100 Zettel. Schicht 3 (20, erscheint über Ereignis `@layer3`, sobald Schicht 1+2 erledigt sind; dann kommt auch Boss-Mail 2): `props3.ts` = echte Schubladen (oben 4-stelliges Zahlenschloss, HTML-Overlay `data-mn-lock`, Code zufällig pro Spiel und im Save; Ziffern auf den Rückseiten von 4 blauen Zetteln, „Turn over“-Knopf beim Lesen, Rückseite = gespiegelte Textur auf BackSide), Mitte mit Schlüssel (unter Gerald), unten frei; Stempel + Stempelkissen + Rechnung, Steuerformular, Notfall-Keks, Aktenschrank A–F/G–M/N–Z (klemmt, erst treten), Ablage für Daves Karte, Snacks, Foto verkehrt herum, Mittagsmenü am Boden → Pinnwand, Rückruf mit 30-s-Countdown auf dem Zettel (Textur wird neu gezeichnet). Schicht 4 (14 versteckte, `after` auf Ereignisse wie `@kb`, `@pot`, `@pic`, `@mug`, `@bin`, `@stapler`, `@drawer2` oder unter anderen Zetteln; der Zähler oben ist selbst ein Zettel, `virtual`); wenn nur noch versteckte übrig sind, alle 25 s ein Tipp (`UI.fun.manyNotes.hints`). Finale: letzter Zettel „Go home.“ auf dem Bildschirm → Licht aus, aufstehen, Tür mit EXIT-Schild öffnet sich, Abblenden, Abspann (`finale.credits`), Notiz für morgen (landet rosa auf der Share-Karte), dann Endkarte. Ränge jetzt für 100 Zettel (unter 25/35/50 min). Phase 6 (Polish): Zettel-Liste (`≡ Notes` oben oder Tab, pausiert das Spiel, „Show me“ dreht die Kamera hin), Hinweis-Leuchten nach Plan-Regel (ein gelesener, nach 20 s nicht erledigter Zettel lässt sein Ziel pulsieren, `TARGET` in game.ts; pinke → Monitor), Tipp „Handy quer drehen“ im Hochformat, auf schmalen Handys nur Symbole oben. Update 1 (Plan-Doc "2 Many Notes – Update 1: Büro & Minispiele", Phasen A–C): Phase A fertig 2026-11-22: Schicht 3 klebt von Anfang an im Raum (kein `@layer3`-Stapel mehr, Boss-Mail 2 kommt nach dem Login), Zettel über Wände, Türe, Aktenschrank, Druckerschrank, Boden, Stuhl-Armlehnen und Papierkorb verteilt, grössere Pinnwand (1,3 × 0,65 m, Bild und Uhr verschoben); `props4.ts` = Bürostuhl, Regal mit Ordnern/Büchern, Garderobe mit Jacke, Ficus, Wasserspender, Heizkörper, Jalousie, Schreibunterlage, Familienfoto, eigenes Poster, Steckdosen/Mehrfachstecker, Deckenleuchten-Gitter, dekorative Haftnotiz-Blöcke (zählen nicht), verfehlte Papierkugeln, weiche Kontaktschatten (`userData.shadow`, beim Halten ausgeblendet, von `pickAt` ignoriert). Phase B fertig 2026-11-22: Gesten-System in game.ts (`gestureFor(id)` → `Gesture` mit move/tick/end, Modus `gesture`, Anzeige `data-mn-guide` folgt dem Gegenstand, mit Balken, grüner Zone oder Wasserwaagen-Marker; Tippen ohne Ziehen zeigt nur den Hinweis; Cursor „grab“ über Dingen in `GRAB`). 15 Minispiele: Kalender hochziehen (3 Seiten, Seite hängt an `calendarPivot`), Bild drehen bis Wasserwaage mittig, Uhrzeiger im Kreis auf die echte Zeit (±3 min), Tastatur gerade drehen, Fenster zuschieben + Griff runter (`world.windowHandle`; das Fenster ging bis dahin nach AUSSEN auf und war unsichtbar, jetzt `hinge.rotation.y = -0.75`), Maus hochwischen, Kaffeering rubbeln, Schneekugel schütteln, Stressball 3× halten, Giessen (Flasche kippen, Wasserstrahl, grüne Zone, zu viel = von vorn), Kaffee (Tasse hochziehen und halten), Tacker runterdrücken, Schubladen aufziehen (Schloss/Schlüssel entriegeln nur noch: Ereignisse `@unlock0`/`@unlock1`), Hörer hochziehen, Kabel im Kreis entwirren. Kleine Dinge haben unsichtbar grössere Griffflächen (`grabArea` in props4.ts). Mit etwas in der Hand ignoriert `pickAt` Zettel auf dem Ziel. Gesten testen: im Browser-Bereich der App nur, wenn er sichtbar ist (sonst `document.hidden`, rAF gedrosselt, Tweens hängen) – zuverlässiger per `npm run shots` mit synthetischen PointerEvents (`pointerType: 'touch'`) und den Dev-Hooks `screenLocal`, `pick`, `hits`. Phase C fertig 2026-11-22: Stifte sind normale Gegenstände (alle 5 aufnehmbar, nur einer schreibt); Zeichnen auf echten Canvas-Texturen (`makeInk`: Block, Unterschriftszeile auf dem Bericht, Daves Kartenvorderseite `cardFront`), Stempel drücken (eingefärbter Stempel bleibt in der Hand), Müll werfen (`throwGesture`: Wischen Richtung Eimer, Landepunkt = wo der Finger 0,12 s später wäre, auf Randhöhe; daneben = liegt am Boden, neu aufheben; nur wenn der Eimer im Bild ist, sonst dreht Ziehen die Kamera), Ablage in zwei Schritten (Schublade aufziehen, Papier hinein; `cabOut`), Menü auf die Pinnwand ziehen, Foto und Radioknopf drehen (`radio.setVolume`), Lampe nur über den Schalter am Kabel (`lampSwitch`), Druckerpapier (Fach `printerDrawer` aufziehen, Papier rein, zuschieben; Zwischenstand `@trayIn`), Zahlenschloss-Rädchen per Wischen. Nur eine Schreibtischschublade ist gleichzeitig offen (`drawerOut`), aufziehen geht auch mit etwas in der Hand; nach dem Laden sind alle zu (geöffnete bleiben entriegelt). Der Zettel in der unteren Schublade hängt an ihr. Papierkorb steht jetzt bei (1,0 | 0,2) (vorher fuhr die untere Schublade hinein). Fensterflügel hängt an der hinteren Kante und geht nach vorn auf; die ganze Fensterfläche startet das Fenster-Minispiel. Der Stuhl ist für Klicks durchlässig (`userData.ghost`). Nach drei Versuchen ohne Erfolg ein Tipp (`gestures.tips`). Ränge jetzt unter 30/42/60 min. Nahansicht (nach Update 1, 2026-11-22): Ein Tipp auf etwas mit Minispiel fährt die Kamera nah heran (Modus `focus`, `enterFocus`/`exitFocus`); dort startet Drücken+Ziehen das Spiel, Zurück/Esc/Rechtsklick (oder Tipp ins Leere) fährt zurück, Esc mit etwas in der Hand legt es erst weg; nach einem geschafften Spiel ohne weiteres Spiel am selben Ding fährt sie nach 0,9 s von selbst zurück (nicht bei den Schubladen, `FOCUS_STAY`). Nur das Werfen in den Papierkorb bleibt in der normalen Sicht. `gestureFor` gibt Fabriken zurück (`() => xGesture()`), damit man ohne Nebenwirkungen fragen kann, ob es ein Spiel gibt. Kamerapose: Mitte der Bounding-Box und Grösse aus `FOCUS_R`, Kamera auf der Linie zum Sitzplatz; eigene Ansichten in `FOCUS_VIEW` (Fenster, Schreibtischschubladen + Stempelkissen/Rechnung von oben, Aktenschrank, Pinnwand, Gerald von rechts hinten wegen der Lampe, Maus wegen der Tasse, Quittungen). Der Hinweis (`focusInfo`) steht in der Nahansicht oben fest (`.is-dock`). Offene Schubladen lassen sich wieder zuschieben (nach oben ziehen), sonst verdecken sie die darunter. Dev-Hooks `focus(id)`, `unfocus()`, `focusId()`, `pose(id)`. Update 2 (Plan-Doc "2 Many Notes – Update 2: Look & Details", Phasen A–D): Phase A fertig 2026-11-22: neue Render-Kette in look.ts, Look `pixel` (vom User aus drei Varianten gewählt; Aquarell und Diorama wieder entfernt) und `classic` (alter Composer) als Ausweichoption; Einstellung "Look" (`data-mn-look`, im Settings-JSON als `look`). Ablauf: Raum in kleiner Auflösung (`lines`, Pixelzahl wie 16:9) mit Tiefentextur → FX-Pass (Umrisse aus Tiefensprüngen, Tiefenunschärfe um `setFocus(dist, amount)`, Glühen, Pigment) → Zettel + DeskOS-Bildschirm scharf in voller Auflösung (Layer 1, `look.sharp(mesh)`; eigener Tiefentest gegen die kleine Tiefentextur) → Final-Pass (Sharp-Bilinear-Hochskalierung, Grading, Papier, Körnung). Toon-Licht steckt per onBeforeCompile in allen Lambert-Materialien (`uToon`, Stufen, violette Schatten). Der Raycaster muss alle Layer sehen (`ray.layers.enableAll()`), sonst sind Zettel nicht klickbar. Fokus-Distanz kommt aus dem Spiel (`focusDistance()`: Zettel/Monitor/Nahansicht/Mitte des Blicks), in der normalen Sicht nur schwach (0,25). Dev-Hook `setLook(name)`. Lichter brauchen auch Layer 1 (`layers.enableAll()`), sonst ist der scharfe Durchgang unbeleuchtet (schwarze Aufdrucke, matte Zettel); Meshes mit Material-Arrays werden pro Material vorbereitet. Phase B fertig 2026-11-22: `desk.ts` baut die Schreibtisch-Dinge neu (Tasse hohl mit Kaffee und lesbarem Aufdruck nur vorn, Stapler mit Arm am Gelenk = Part `staplerArm`, `pressStapler(parts, k)` statt Stauchen, Bananenschale mit Bananenende und drei Lappen, Sandwich mit Biss auf Pappteller, Dose FIZZ mit Delle, Flasche AQUA mit Rillen, Taschentuchbox, Notizblock mit Leimrand, Kugelschreiber (Spitze bei y −0,075), Metallbecher, Lampe mit runden Armen und Federn, Telefon mit Tastenfeld, Holzradio mit Skala, Tastatur mit echten Tasten (InstancedMesh), Maus, Bericht mit Titelseite, Quittungen, Monitor-Logo DeskTron). Aufdrucke mit Text tragen `userData.label` und werden in look.ts scharf gezeichnet. Ids, Positionen und Parts blieben gleich. Phase C fertig 2026-11-22: `room.ts` (Ficus mit geflochtenem Stamm, Ästen und ~640 Blättern als InstancedMesh, Gerald als Bogenhanf mit gebänderten Schwertblättern `snakeLeaf()` – die Kipp-Gruppen `world.leaves` blieben –, Sukkulente im Regal, Bürostuhl mit Rollen, Papierkorb als Drahtkorb mit alphaTest, Garderobe mit Jacke und Schal, Wasserspender mit Flasche und Hähnen, Türfüllungen und Klinke, Buchrücken-Texturen, Ordner mit Griffloch, Drucker mit Bedienfeld, Aktenschrank mit Griffmulden). Prüfprogramm `overlaps.ts` (nur Dev, dynamisch importiert): Dev-Hook `await manyNotes.overlaps()` listet Teile, die in geschlossenen Körpern anderer Dinge stecken (Strahl-Parität, Punkte 3 mm nach innen gezogen); gewollte Verbindungen tragen `userData.joins` (Tischgestell, hohler Schubladenstock, Kabel, Stamm in der Erde, Korbränder, Fensterrahmen/Flügel, Lichtfleck). Stand: 0 Funde. Dabei verschoben: Notizblock (−0,33 | −0,23), Quittungen (0,13 | −0,63), Fensterbank kürzer, Jalousie schmaler, Sockelleiste rechts mit Türlücke, Lampen- und Steckdosenkabel hinter der Tischkante, Deko-Blöcke und eine Papierkugel. Phase D fertig 2026-11-22 (Update 2 komplett): Kalender wird Seite für Seite abgerissen (nach unten ziehen; reisst in `move` bei voller Spannung, `dropPage()` lässt das Blatt zu Boden flattern, es bleibt liegen, `setCalendar()` tauscht nur die Map, weil das Material scharf gezeichnet wird; Stummel `calendarStub`, Blattstapel dahinter). Spiele, die schon während des Ziehens fertig werden, merken sich beim Start `gestNoteOpen` (sonst keine automatische Rückfahrt). Foto-Nahansicht direkt aufs Foto (`FOCUS_VIEW.photo`). Lesbare Texte: `hiPaint()` in textures.ts (k-fach gross gezeichnet, weich skaliert) für Kalender, Schrankschilder, Rechnung/Steuerformular/APPROVED, Mittagsmenü, Poster, EXIT, Foto; alle als `userData.label` scharf. Was direkt vor einem scharfen Aufdruck sitzt, muss auch scharf sein (Radio-Knopf, Tinte und Unterschrift auf dem Bericht), sonst verdeckt der Aufdruck es. Danach Feinschliff (User: «kleine Sachen»): Trinken in zwei Etappen (aufrecht vors Gesicht mit Aufdruck, dann zum Mund gekippt, Kopf geht via `headTilt` leicht zurück, Kaffee verschwindet beim Kippen; die Tasse hat einen Standring), die Tiefenunschärfe stellt beim Spielen auf das Ding in der Hand scharf (`gest.g.at.parent === camera`), Papierkorb als Metallkorb mit Rillen und übergestülptem Müllsack, Abfall bleibt nach dem Wurf sichtbar im Korb (`intoBin`, als ghost nicht mehr klickbar, auch nach dem Laden), Halteposen pro Ding (`holdQuat`: Stifte schräg wie zum Schreiben), Taschentuch als weiches Tuch (liegt beim Wischen flach: inverse Kamera-Drehung), Hörer am Ohr weiter am Rand. Share am Ende: das Bild wird mit `dataUrlFile()` direkt aus der data-URL zur Datei (kein `fetch(data:…)`, das blockiert die CSP `connect-src 'self'` live, lokal fällt es nicht auf); Abbrechen des Teilen-Fensters kopiert nichts; Toasts liegen über den Karten (z-index). Hochschauen bis `PITCH_MAX` = 0,9 (vorher 0,4: der Zettel `ceiling` lag am Desktop über dem oberen Bildrand und war nicht erreichbar; der Zettel-Klick-Test merkte das nicht, weil er auch ausserhalb des Bildes klickt). Aktenschrank überarbeitet (User: Schubladen wanderten bei mehreren Klicks nach vorne, man sah nicht, was zu tun ist): feste Ruheposition `CAB_Z` (−0,994) statt der aktuellen Position als Basis (`slideCab` mit Sperre, `shutCab`, nur eine Schublade offen, `cabOut` gilt für Ansehen und Ablegen), Schubladen haben Kasten und Hängeregister, der klemmende Schrank ist ein Minispiel (`kickGesture`: schneller harter Wisch nach oben in < 450 ms, sonst «Harder!»), danach `cabGesture` (aufziehen/zuschieben), mit Papier wie bisher `fileGesture`; Nahansicht `CABINET` schräg von vorne rechts; Treffer zählen bis `bin.radius + 0,07` (= sichtbarer Rand 0,17 plus Spielraum; vorher 0,15, also galten Würfe auf den Rand als daneben). Fehlwürfe in den Papierkorb prallen am Rand ab und bleiben immer vor dem Korb auf der Stuhlseite liegen (vorher konnten sie hinter dem Korb, unter dem Tisch oder hinter dem Druckerschrank landen und waren nicht mehr aufzuheben); das offene Fenster steht nur noch `WINDOW_OPEN` = 0,45 rad offen (bei 0,75 stand der Flügel vor der obersten Schublade N–Z). Post 2026-11-22-2-many-notes neu mit Bildern 2-many-notes(-calendar/-minigame/-details/-deskos/-end).webp, Thumb und OG als JPG neu. Prüfen, ob jeder Zettel vom Sitzplatz aus klickbar ist: Dev-Hook `pick` + Kamera auf jeden Zettel drehen (Zettel können hinter Stiften, Tasse, Stuhl oder Tischkante verschwinden). Screenshots per `npm run shots` (Dev-Hooks; eine Spielzeit für die Endkarte lässt sich vorher als Save in localStorage setzen, dabei `pagehide` mit überschreiben). Texte in `UI.fun.manyNotes` (DeskOS unter `os`). Nur im Dev: `window.manyNotes` (use/click/complete/left/state/look/ring/screen/os/zoom/event; DeskOS lässt sich mit `os.click({x: px/512, y: 1 - py/384})` bedienen) für Tests ohne Maus. |
| `/the-button`     | The Button: roter Knopf, globaler Zähler aller Klicks aller Menschen, nie zurückgesetzt. Stats: eigene Klicks, Anzahl Klicker, Klicks heute, längste Serie (global, mit Name), eigene beste Serie, eigener Rang, Top 5, optionaler Name |

**API und Speicher:** `/api/the-button` (GET Stats, `?player=<uuid>`) und
`/api/the-button/click` (POST `{player, n, name?}`, `n` ≤ 50 pro Request, `n`
= 0 setzt nur den Namen) laufen in `worker.js` auf jedem Host und landen in
**einem** Durable Object `TheButton` (SQLite, Binding `THE_BUTTON`, Migration
`v1` in `wrangler.jsonc`; im Free-Plan enthalten). Tabellen `players`
(id, name, clicks, streak, best_streak, first_seen, last_seen) und `daily`.
Serie = Klicks mit höchstens 2,5 s Abstand. Autoclicker-Bremse: pro Spieler
höchstens ein Klick je 40 ms plus 5 Burst, Überschuss wird still verworfen.
Spieler-ID = `crypto.randomUUID()` in `localStorage` (`fun.player`), Name in
`fun.name`, maximal 16 Zeichen, serverseitig auf Buchstaben/Ziffern/`_ .-`
reduziert. Der Client zählt sofort lokal, sendet alle 350 ms gebündelt, pollt
alle 6 s wenn nicht geklickt wird, schickt beim Verlassen per `sendBeacon` nach
und hält Klicks bei Netzfehlern zurück (max. 500).

Neue Spiele: Seite unter `src/pages/fun/`, Eintrag in der `games`-Liste von
`fun/index.astro`, Strings in `UI.fun`. Braucht ein Spiel Speicher, bekommt es
eine eigene DO-Klasse in `worker.js` plus Binding und neue Migration (`v2`, …).

### Bibliothek `library.jxsi.ch`

Eine Wissens-Bibliothek, getrennt vom Game-Hub: ein Bücherregal, jedes Buch ist
ein Thema zum Lernen und Testen. Gleicher Mechanismus wie die Fun-Subdomain:
Seiten unter `src/pages/library/` (Layout `src/layouts/Library.astro`), Build
unter `dist/library*`, `worker.js` bildet den Host über `SUBSITES` auf diesen
Ordner ab, `www.jxsi.ch/library/*` leitet um, Sitemap lässt `/library` aus,
Custom Domain in `wrangler.jsonc`. Links innerhalb relativ (`flags`, `./`).
Verlinkt im Footer und als Karte auf `/hub` (nicht in der Nav, die Handy-Leiste
hat keinen Platz mehr). Strings in `UI.library`.

**Look: alte Bibliothek** (bewusst anders als der Rest der Seite). Das Layout
lädt nur hier die Serifenschrift Playfair Display (`@fontsource-variable/playfair-display`,
OFL, selbst gehostet) als `--font-display`, hat Kopf und Fuss in dunklem
Walnuss mit Messinglinie und überschreibt auf `html.library` die Tokens:
Pergament statt Weiss (`--bg`, `--surface`), Braun statt Schwarz (`--ink`),
gedämpfte Signalfarben, `--line` 2px, weichere Schatten. Die Komponenten
funktionieren unverändert, sehen nur älter aus. `room` (Layout-Prop) macht die
ganze Seite zum dunklen Lesesaal (nur das Regal). Das Regal: Walnussschrank aus
CSS-Verläufen (Maserung, Krone, Sockel, Bretter mit Messing-Schildhaltern),
Bände mit Lederrücken, erhabenen Bünden und Goldlinien; echte Bücher mit
Titelfeld in Goldprägung, Globus-Emblem, Signatur-Etikett und rotem
Lesezeichenband, ziehen sich beim Hover heraus; alte Bände ohne Thema,
Buchstütze, liegender Stapel, Sanduhr und Globus sind Deko (`SHELVES` in
`src/data/library.ts`). Darunter pro Buch eine Karteikarte (Signatur, Regal,
Inhalt, roter Stempel-Link). Die Lernkarten-Rückseite im Flaggen-Buch ist der
blaue Ledereinband mit Goldschrift.

| Route (library-Host) | Inhalt |
|----------------------|--------|
| `/`                  | Das Regal (`src/pages/library/index.astro`): Bücher aus `src/data/library.ts` (`BOOKS`, `SHELVES`; `null` = leerer "coming soon"-Platz), echtes Buch zieht sich beim Hover heraus, darunter eine Karte pro Buch. Vorschaubild `src/assets/library/library-og.png` |
| `/flags`             | Flags of the World: 203 Flaggen (die 197 Länder plus England, Schottland, Wales, Grönland, Hongkong, Puerto Rico; die übrigen Gebiete bewusst weggelassen, weil sie meist die Flagge des Mutterlandes oder fast identische Varianten tragen und kaum jemand sie kennt). Vier Modi (`?mode=`): **Browse** (Raster, Suche nach Name/Hauptstadt, Detail-Dialog mit Hauptstadt, Kontinent, Status, gleichen und ähnlichen Flaggen), **Learn** (Lernkarten, Leitner-Boxen 0–6 mit 0/1/3/7/16/35/90 Tagen, beim ersten Mal gewusst = sofort "known", nicht gewusst kommt in der Runde nach 3 Karten wieder; Runde = fällige Karten + bis 10 neue, max. 20), **Quiz** (Multiple Choice, Flagge → Name oder Name → Flagge, 10/25/alle, falsche Optionen bevorzugt Look-alikes, gleicher Kontinent, ähnliche Farben), **Type it** (Name eintippen, Vorschläge ab 2 Zeichen, Tippfehler 1 Zeichen ab 5, 2 ab 10 Buchstaben, Alternativnamen gelten). Auswahl für alle Modi: alle, Länder, ein Kontinent, andere Flaggen (die sechs Extras). Tests fragen verpasste und fällige Flaggen zuerst, falsche Antworten setzen die Karte auf Box 0. Fortschritt in `localStorage` (`jxsi_lib_flags_v1`). Logik in `src/lib/library/` (`flags.ts` Daten/Abgleich/Optionen, `progress.ts` Boxen, `flags-page.ts` Browser). Vorschaubild `src/assets/library/flags-og.png` |

**Flaggen-Daten:** `scripts/import-world-flags.mjs` (Quellen: npm
`svg-country-flags`, gemeinfrei; npm `countries-list`, MIT; beide nur zum
Import mit `--no-save`) schreibt die bereinigten SVGs nach `src/assets/flags/`
(alle mit Eigenhöhe 600 px), `src/data/world-flags.json` (die 197 Länder für
Paint the Flag) und `src/data/library/flags.json` (die 203 mit Name,
Alternativnamen, Hauptstadt, Kontinent, Typ, Zugehörigkeit, Hauptfarben). Aus
einem 30×20-Render: `same` = identische Flagge (seit dem Ausmisten keine mehr;
beide Antworten würden gelten, nie gegeneinander), `like` = praktisch
gleich (Indonesien/Monaco; nie gegeneinander), `near` = ähnlich
(Rumänien/Tschad; bevorzugte falsche Option). Namen und Ausnahmen (`NAMES`,
`ALIASES`, `PARENT`, `CAPITALS`) und welche Nicht-Länder ins Buch kommen
(`KEEP`) stehen im Skript.

Neues Buch: Seite unter `src/pages/library/<slug>.astro`, Eintrag in `BOOKS`
und auf einem Platz in `SHELVES` (`src/data/library.ts`), Strings in
`UI.library`.

## Datenmodell

### Kategorien (`src/data/categories.ts`)

| slug          | label            | Token-Farbe  |
|---------------|------------------|--------------|
| `apps`        | Apps             | `--c-blue`   |
| `games`       | Games            | `--c-pink`   |
| `music`       | Music            | `--c-purple` |
| `videos`      | Videos           | `--c-orange` |
| `products`    | Digital Products | `--c-yellow` |
| `experiments` | Experiments      | `--c-green`  |

### Status (`src/data/statuses.ts`)

`idea` · `in-progress` · `released` · `paused` · `archived`

### Link-Typen (`src/data/linkTypes.ts`)

`appstore` · `playstore` · `steam` · `itch` · `gumroad` · `spotify` · `applemusic`
· `bandcamp` · `youtube` · `twitch` · `instagram` · `tiktok` · `github` · `website` · `other`

Jeder Typ hat Standard-Label, Icon (inline SVG) und Farbe. Neue Typen hier ergänzen.

### Projekt (`src/content/projects/<slug>.md`)

```yaml
---
title: "Forgot?"
tagline: "Routines that actually stick."      # max ~60 Zeichen
category: apps                                 # einer der Kategorie-Slugs
status: released                               # einer der Status-Slugs
date: 2026-03-01                               # Release oder Projektstart
updated: 2026-08-15                            # optional
featured: true                                 # optional, default false
cover: ../../assets/projects/forgot/cover.png  # Pflicht, 1600x1000 (16:10); für Apps aus icon.png per scripts/cover-from-icon.mjs
gallery:                                       # optional
  - ../../assets/projects/forgot/shot-1.png
platforms: [iOS]                               # optional
tech: [Swift, SwiftUI]                         # optional
tags: [productivity, habits]                   # optional
links:                                         # optional
  - type: appstore
    url: https://apps.apple.com/...
  - type: website
    url: https://forgot.app
    label: "Landing page"                      # optional, sonst Typ-Label
---
Markdown-Body: ausführliche Beschreibung, Bilder, Überschriften ab H2.
```

Der `slug` ist der Dateiname. Sortierung in Listen: `featured` zuerst, dann `date`
absteigend. Musik-Releases und Videos sind ebenfalls Projekte (Kategorie `music`
bzw. `videos`) mit passenden Links.

### Update (`src/content/updates/YYYY-MM-DD-<slug>.md`)

```yaml
---
title: "One More Floor: first playable alpha"
date: 2026-09-11
type: devlog                    # devlog | release | news
project: one-more-floor         # optional, Referenz auf projects-Collection
cover: ../../assets/updates/omf-alpha.png   # optional
draft: false                    # optional; true = nur in `npm run dev` sichtbar
---
```

Die URL ist der Dateiname ohne Datums-Präfix (`/updates/omf-alpha`). Zwei Dateien
mit gleichem Rest-Namen brechen den Build. Typen und Farben in
`src/data/updateTypes.ts`. Mehrere Einträge am selben Tag: `date` mit Uhrzeit
(`2026-11-20T18:00:00`), sonst ist die Reihenfolge zufällig.

`UpdateCard` (Liste, Hub, Projektseite) zeigt das Cover als Vorschaubild (ab
520 px Kartenbreite rechts 220 px breit 16:10, schmaler oben 2:1) und den ersten
Absatz als Anriss (`updateExcerpt()` in `src/lib/updates.ts`: erster Absatz,
der keine Überschrift, kein Bild und keine Liste ist, ohne Markdown, an einer
Wortgrenze gekürzt; auch die Meta-Description der Einzelseite). Der erste
Absatz soll deshalb für sich allein stehen.

**Update-Einträge schreiben** (Wunsch des Nutzers 2026-11-20): Nach jedem
grösseren Update (neues Spiel, neue Funktion, grössere Änderung) einen Eintrag
in `src/content/updates/` anlegen und mit dem Code committen. Englisch,
Ich-Form als Jusi, Ton wie die bisherigen Einträge: erster Absatz als Anriss,
dann `## What's new`, `## What was hard` (echte Schwierigkeiten), `## Bugs fixed`
bzw. `## Changed after launch`, Fakten nur aus dem, was wirklich gebaut
wurde, nichts erfinden. Typ `release` für Neues, `devlog` für Updates, `news`
für Technik/Infrastruktur. Screenshots als WebP in `src/assets/updates/`
(Cover im Frontmatter, weitere im Text als `![alt](../../assets/updates/x.webp)`),
aufgenommen mit `npm run shots -- <steps.json>` (`scripts/screenshots.mjs`:
headless Chrome über das DevTools-Protokoll, Schritte mit `nav`/`js`/`wait`/
`out`/`crop`, `.webp` wird mit sharp umgewandelt; Doku im Kopf der Datei;
lokale Seiten für Zustände, die nur Dev-Hooks erreichen, z. B. Tiny Island
per `window.tinyIsland` vorspulen). Die Steps-Datei gehört nicht ins Repo.
Rückblick-Einträge 2026-09-19 bis 2026-11-20 sind so entstanden.

### Zeitplan (entfernt 2026-12-08)

Die Terminseite `/schedule`, der Kalender-Feed `/schedule.ics`, «Coming up» auf
`/hub`, die Kachel `schedule` und die Collection `schedule` sind weg. Der Worker
leitet `/schedule` per 301 auf `/hub` um, `/schedule.ics` antwortet 410. Den
Text neben dem Twitch-Link setzt `SITE.twitch.schedule` (leer = Standardtext).

### Platte (`src/content/records/<slug>.md`)

Für `/music`. Entsteht mit `npm run music` (alle Ordner in `music-inbox/`, oder
`npm run music -- <ordner>`): pro Ordner ein Cover (png/jpg/webp, quadratisch
zugeschnitten, ab 1000 px schöner) und Audiodateien (wav/flac/aif/mp3/m4a; Alben
nummeriert «01 Name.wav»). Das Skript braucht ffmpeg (`winget install Gyan.FFmpeg`,
findet es auch ohne neue Shell im WinGet-Ordner, sonst `FFMPEG=`) und schreibt
`src/assets/music/<slug>/cover.png` + `<nn>.mp3` (256 kbit/s CBR, damit Springen
genau ist), `src/data/music.json` (generiert, nie von Hand: Länge, 400 Wellenform-
Werte 0–100, geschätzte BPM und Tonart pro Track) und die .md nur, wenn es sie noch
nicht gibt; danach gehört sie Jusi. Felder: `title`, `kind` (single/ep/album),
`date`, `cover`, `project?`, `tracks[]` (`title`, `audio` = `<slug>/<nn>.mp3`,
`bpm?`, `key?`), `draft`. BPM/Tonart sind Schätzungen (Autokorrelation bzw. Chroma
+ Krumhansl), vom Nutzer bestätigen lassen. **Audio liegt in `src/assets/`, nicht
in `public/`**: per `import.meta.glob(..., { query: '?url' })` landen die MP3s
gehasht in `/_astro/` und laufen so nicht durch den Worker (Tageskontingent) und
werden lange gecacht. Einzeldatei-Limit der Static Assets: 25 MiB.

### Rechtliches (`src/content/legal/<slug>.md`)

Datenschutzerklärungen und ähnliche Dokumente je App, ausgeliefert unter
`/privacy/<slug>`. Frontmatter: `title`, `description`, `project` (Referenz,
zeigt den Link "Privacy policy" in der Fakten-Box der Projektseite), `updated`,
`languages` (Liste aus `code`, `label`, `anchor` für die Sprach-Sprungmarken;
die Anker stehen als `{#anchor}` an den H2-Überschriften im Markdown).
Rechtstexte bleiben wörtlich wie im Original, inklusive des dort genannten
Verantwortlichen; hier gilt die Jusi-Regel nicht.

- `forgot` → `/privacy/forgot`, DE + EN, Kontakt jxsisupport@gmail.com.
  Diese URL gehört ins App-Store-Listing als Privacy Policy.
- `desktop-whiteboard` → `/privacy/desktop-whiteboard`, DE + EN, Windows-App (Hintergrund-Dashboard,
  liegt nicht in diesem Repo). Diese URL steht im Google-Cloud-OAuth-Zustimmungsbildschirm der App;
  sie muss die gelesenen YouTube-Daten, den „Limited Use“-Satz und die Links zu den YouTube-ToS und der
  Google-Datenschutzerklärung enthalten.

### Erste Projekte

- `forgot` – Forgot?, iOS-App für Routinen (Kategorie `apps`)
- `one-more-floor` – One More Floor, Godot-Game (Kategorie `games`)
- `sky-justin` – Sky & Justin, Minecraft-Minigame-Kanal mit Sky auf YouTube und TikTok (Kategorie `videos`)
- `beats` – prod. by JXSI, Beats in FL Studio, Musikkanal @prodbyJXSI (Kategorie `music`)
- `judgeitall` – JudgeItAll, kurzlebiger Bewertungs-Blog plus YouTube-Kanal aus 2025, pausiert (Kategorie `experiments`)
- `frogtype` – FrogType, Typing-Game in 7 Tagen gebaut (Godot), auf itch.io, mit Video (Kategorie `games`)

## Design-System: Neo-Brutalist Playground

Charakter: Werkstatt, Sticker, mutig, verspielt. Dicke Outlines, harte versetzte
Schatten, knallige Flächen auf cremeweissem Grund. Kein Template-Look.

### Tokens (`src/styles/tokens.css`)

```css
:root {
  /* Grund */
  --bg:        #FFF8E7;   /* Creme */
  --surface:   #FFFFFF;
  --ink:       #111111;   /* Text, Outlines, Schatten */
  --muted:     #5A5A5A;

  /* Signalfarben */
  --c-yellow:  #FFA300;  /* Logo-Farbe */
  --c-pink:    #FF5DA2;
  --c-blue:    #4D8DFF;   /* heller als klassisches Elektroblau, damit Ink-Text AA schafft */
  --c-purple:  #9B5DE5;
  --c-orange:  #FF5A1F;  /* rötlich, hebt sich vom Gelb ab */
  --c-green:   #3DDC84;
  --c-grey:    #E2DDD0;   /* neutrale Fläche für "Idea"/"Archived" */

  /* Typo */
  --font-display: 'Archivo Black', 'Arial Black', sans-serif;
  --font-body:    'Space Grotesk', system-ui, sans-serif;
  --font-mono:    'JetBrains Mono', ui-monospace, monospace;

  /* Linien, Schatten, Rundungen */
  --line:      3px;
  --shadow:    4px 4px 0 var(--ink);
  --shadow-lg: 8px 8px 0 var(--ink);
  --radius:    8px;
  --radius-lg: 16px;

  /* Bewegung */
  --ease-pop:  cubic-bezier(.2, .9, .3, 1.2);   /* leichtes Überschwingen */
  --t-fast:    150ms;
  --t-base:    250ms;
  --t-slow:    600ms;                            /* Kartendrehung */

  /* Raster */
  --space-1: 4px;  --space-2: 8px;  --space-3: 16px;
  --space-4: 24px; --space-5: 40px; --space-6: 64px;
  --container: 1100px;
}
```

Textfarbe auf Signalflächen ist immer `--ink`, nie weiss. Kontrast auf allen
Kombinationen mindestens AA prüfen.

**Display-Schrift nie unter 20px.** Archivo Black setzt den Punkt des kleinen
"i" sehr nah an den Strich; bei 18px und darunter verschmelzen beide durch das
Hinting in Chrome/Windows zu einem grossen "I" ("MusIc", "VIdeos"). Deshalb
für Labels in der Display-Schrift mindestens `var(--text-xl)` (20px) nehmen,
nie `--text-lg`.

### Komponenten-Regeln

- **Karten, Buttons, Chips**: `border: var(--line) solid var(--ink)`,
  `box-shadow: var(--shadow)`, `border-radius: var(--radius)`.
  Hover: Schatten wächst auf `--shadow-lg` und Element rückt `-2px, -2px`.
  Active: Schatten auf `2px 2px 0`, Element rückt `+2px, +2px` (fühlt sich wie
  Drücken an).
- **Cover-Platzhalter**: Karten und Detail-Cover tragen einen unscharfen
  24-px-Platzhalter des Covers als inline `background-image` (Data-URI, ~150
  Bytes, erzeugt beim Build in `src/lib/lqip.ts`). So flackert beim
  Cover-Morph und beim Lazy-Loading nie die Kategoriefarbe durch. Karte und
  Detailseite nutzen dieselben Breiten (400/800/1200), damit das Handy die
  Datei aus dem Cache wiederverwendet.
- **ProjectCard**: Cover oben, darunter Titel in `--font-display`, Tagline,
  Kategorie-Chip in der Kategoriefarbe. Status als schräg geklebter Sticker
  (`rotate(-6deg)`) auf der Cover-Ecke, nur für `in-progress`, `idea`, `paused`.
- **Sticker**: `--font-display`, uppercase, Signalfarbe, dicke Outline, leichte
  Rotation. Sparsam einsetzen, max. einer pro Karte.
- **Headlines**: `--font-display`, eng gesetzt, gerne mit farbigem Unterstrich
  (Marker-Effekt über `background: linear-gradient` unten).
- **Meta-Text** (Datum, Tech, Plattform): `--font-mono`, klein, uppercase.
- **Icons**: inline SVG über `<Icon name="…" />` (`src/components/Icon.astro`),
  `currentColor`, keine Icon-Fonts. UI- und Kategorie-Icons sind handgezeichnete
  Stroke-Pfade, Marken-Icons kommen aus `simple-icons`. Neuer Icon-Key = Eintrag
  in `STROKE` oder `BRAND` in Icon.astro; unbekannte Keys brechen den Build.
- **Filter-Chips** auf `/projects`: aktiver Chip gefüllt in Kategoriefarbe,
  inaktiv weiss. Zustand in der URL spiegeln, `history.replaceState`, Back-Button
  darf nicht durch Filterklicks vollgemüllt werden.

### Bewegung

- Kleine Animationen ja, Spielereien mit Zweck: Hover-Pop, Sticker-Wackeln beim
  Laden, Kartendrehung, sanftes Einblenden von Listen (staggered, max. 40ms Versatz).
- Alles muss unter `@media (prefers-reduced-motion: reduce)` auf Überblendung oder
  gar nichts zurückfallen. Keine Ausnahme.
- Keine Animation länger als `--t-slow`, keine Endlos-Animationen im Blickfeld
  (Ausnahme: dezenter Sticker-Wackler max. einmal beim Laden).
- Nur `transform` und `opacity` animieren.

### Mobile zuerst

- Layout wird zuerst für 360px Breite gebaut, dann hoch skaliert. Breakpoints:
  `640px`, `900px`, `1100px`.
- Touch-Ziele mindestens 44×44px. Schatten und Outlines auf Mobile nicht
  verkleinern, sie sind Teil des Looks.
- Nav auf Mobile: unten fixiert oder als Vollbild-Overlay, kein winziges
  Burger-Menü oben rechts. Die Hauptnavigation (7 Einträge inkl. Fun und
  Library) bleibt bis 959px unten fixiert und wechselt erst ab `960px` in die
  Kopfzeile (Nav.astro, Footer.astro und retro.css nutzen denselben Wert).
- Ziel: Lighthouse Mobile ≥ 95 in allen vier Kategorien. Prüfen mit
  `npm run build && npm run preview` und dann
  `npx lighthouse@12 http://127.0.0.1:4321/ --form-factor=mobile --chrome-flags="--headless=new"`
  (`CHROME_PATH` auf Chrome oder Edge setzen). Kleinste Schriftgrösse 12px.
- Fallbacks, die nur ohne JS gelten, hängen an `html:not(.js)`; die Klasse
  `js` wird inline im `<head>` gesetzt, damit nichts vor dem ersten Paint springt.
  **Achtung View Transitions:** Der ClientRouter ersetzt beim Seitenwechsel die
  Attribute von `<html>`, die Klasse geht dabei verloren. Deshalb setzt dasselbe
  Inline-Script sie bei `astro:after-swap` erneut. Ohne das zeigte die
  Visitenkarte nach einem Klick-Wechsel beide Seiten untereinander.

## Die 3D-Visitenkarte

Die Startseite `/` ist die Karte alleine im Vollbild (`CardScreen.astro`),
`/card` ist ihr Alias; auf `/hub` ist sie der Hero. Die physische Visitenkarte
trägt nur einen QR-Code, der auf `/card?src=print` (oder `/?src=print`) zeigt;
die Website ist die eigentliche Karte.

- **Format**: Seitenverhältnis 85:55 (Schweizer Visitenkarte). Auf Mobile volle
  Breite abzüglich Rand, auf Desktop max. 560px breit.
- **Vorderseite**: Parodie des McLovin-Ausweises aus Superbad als
  "SWITZERLAND · CREATIVE LICENSE" (ohne den Regenbogen des Originals): Foto links
  (`src/assets/portrait.png`, 600x750, Platzhalter per
  `scripts/portrait-placeholder.mjs`, durch echtes Foto ersetzen), rote
  Nummer, Zeilen DOB/EXP, Projektzahlen je Kategorie statt HT/WT/HAIR/EYES
  (live aus der Collection, einzelne Werte über `license.statOverrides`
  überschreibbar; **Videos** zählt automatisch: `offset` + Summe der
  öffentlichen Videos aller Kanäle aus `src/data/video-count.json`, gelesen
  aus dem Kanal-Header "34 videos" in `src/lib/video-count.mjs`, beim Build
  und alle 30 min vom Worker-Cron, der die Zahl auf `/`, `/card` und `/hub`
  über `data-stat="videos"` einsetzt. Offset 92 verankert am 2026-11-13:
  Kanäle 93 = Karte 185. Neuer Kanal: in `channels` eintragen und `offset` um
  dessen aktuelle Anzahl senken), Issue/Class/Restr/Endorse,
  Barcode, Jusis echte
  Unterschrift (`src/assets/signature.png`, aus einem Foto freigestellt mit
  `scripts/signature-from-photo.mjs <foto> [schwelle]`), Name und "Adresse".
  Alle Werte in `SITE.license` (`site.ts`).

**Logo:** Das JXSI-Logo (oranges abgerundetes Quadrat, schwarzes X; Master
`F:\JXSI LOGO.png`, nicht im Repo) ist das Markenzeichen in der Nav
(`src/assets/logo.png`, mit Drop-Shadow, leicht gedreht, Hover-Animation) und
das Favicon (`public/favicon.svg`, als Vektor nachgebaut). Neue Masterdatei:
`npm run logo -- <pfad>`, dann `favicon.svg` von Hand anpassen.
  Bewusst kein echtes Amtsdokument nachgebaut: Land statt US-Staat, "Creative
  License" statt "Driver License". Hinweis unten rechts: "tap to flip" im Hub, "grab a corner" mit Dreh-Icon auf `/` und `/card`.
  Bekannte Ausnahme von der 12-px-Regel: Die Ausweisfelder skalieren mit der
  Kartenbreite und liegen auf dem Handy bei 8–9 px, wie auf einem echten
  Ausweis. Lighthouse Best Practices auf `/` deshalb 96 statt 100, akzeptiert.
- **Rückseite**: Was ich mache (die sechs Kategorien als Mini-Chips), E-Mail,
  Socials als Pills mit Icon und Kurzlabel (`socials[].label` in `site.ts`, z. B.
  "Main"/"Gaming" für die zwei YouTube-Kanäle; auf Karten unter 420px Breite
  per Container-Query kompakter: Label nur bei doppelt vorkommenden Netzwerken,
  kleinere Chips und Buttons, damit die Karte auf dem Handy etwa 4:3 bleibt
  statt zu einem hohen Blatt zu wachsen), Button "Save contact" → `/contact.vcf`. Zweiter Button je
  nach Kontext: auf `/` und `/card` (Prop `standalone`) "Explore the site" →
  `/hub`, im Hub-Hero "See my work" → `/projects`. Unter der Karte steht auf der
  Startseite kein weiterer Button.
- **Interaktion**: Im Hub-Hero dreht Klick/Tipp die Karte (`rotateY(180deg)`,
  `--t-slow`, `--ease-pop`, `perspective`, `backface-visibility: hidden`),
  Desktop zusätzlich leichtes Kippen mit der Mausposition (max. ±8°).
  Auf `/` und `/card` (Prop `standalone`) ist sie eine Karte in der Hand
  (`freeCard()` in `BusinessCard.astro`): Nahe einer Ecke (Radius 40 px Maus /
  56 px Touch, auch knapp ausserhalb) erscheint ein gelbes Dreh-Symbol (hängt am
  `body`, weil die Perspektive `fixed` sonst an die Karte bindet); Ziehen dreht
  frei in 3D (seitlich um die senkrechte Achse = Rückseite, hoch/runter kippt,
  0,5° pro px, Nachschwung max. 18°/Frame). Die Ecken kommen von vier
  unsichtbaren Punkten `[data-mark]` in den Kartenecken, deren Bildschirmposition
  auch gedreht stimmt; die Mitte (innerhalb der vier Punkte) verschiebt die
  Karte (`translate` auf `[data-card-move]` bzw. die Szene, Mitte bleibt 24 px im
  Bild). Doppelklick: zurück an den Platz. Kein Klick-Drehen, keine «Flip back»-
  Pille (nur per Tastatur sichtbar); Enter auf der Karte dreht sie um. Welche
  Seite vorne ist (inert): cos(rx)·cos(ry) < 0 = Rückseite.
  Klicks ohne Bewegung erreichen Links und Buttons, ein Zug schluckt den Klick.
  Passt die Seite in Ruhe ins Fenster, gibt `html.card-free` ihr `overflow: clip`.
  Reduced motion: seitlicher Zug an der Ecke überblendet zur anderen Seite.
- **Kartenspiel 01: Card Breaker** (nur `/` und `/card`): Die "01" am Ende
  der Nummer JXSI-CH-01 ist ein Button (`[data-game="1"]`, die Vorderseite ist
  dort deshalb ein `div` mit `tabindex`/`role="group"`, Enter/Space dreht um);
  ein Klick ohne Ziehen schickt `card:game` an `CardGames.astro`, das das Spiel
  im Vollbild über der Seite startet (Code erst dann per dynamischem Import aus
  `src/lib/card-games/breakout.ts`). Eigener Brick-Breaker: die Blöcke sind
  kleine Visitenkarten (auf Canvas gezeichnet: Foto als 96-px-WebP über
  `getImage`, Barcode, blauer Titel, rote Nummer, Unterschrift; Reihen in den
  Seitenfarben pastell), sie fliegen zu Beginn aus der grossen Karte heraus.
  5–10 Spalten je nach Breite, 5 Reihen ab Level 1, pro Level eine mehr (max 8)
  und 8 % schneller; Schläger mit Maus/Finger überall oder ← → (A D), Start mit
  Klick/Tipp/Leertaste/Enter, P Pause, Esc oder × beendet (Fokus zurück auf die
  01). 3 Leben (Leben weg erst, wenn der letzte Ball raus ist), höhere Reihen
  mehr Punkte, Bestwert in `localStorage` `jxsi_cardbreaker_best`. Ab der
  zweiten Wand lässt jede zerbrochene Karte zu 14 % ein Item fallen (Kapsel mit
  Symbol, mit dem Schläger fangen; Gewichte in `ITEMS`): +2 Bälle, breiter
  Schläger 15 s, TNT (nächste getroffene Karte sprengt ihre 8 Nachbarn), +1
  Leben (max. 5), langsame Bälle 8 s, alle Bälle verdoppeln (max. 12), starker
  Ball fliegt 7 s durch Karten, grosser Ball 8 s. Laufende Effekte als Chips mit
  Restzeit unter der Punktzeile; beim Fangen blendet der Name kurz ein. Unter
  560 px Breite zweizeilige Anzeige. Ändert sich die Fenstergrösse, behält die
  Wand ihre Spaltenzahl. Lokal: `window.cardBreaker` (level, take, info,
  clear) zum Testen. Reduced motion: ohne Einflug und Splitter. Texte in
  `UI.card.games`. Weitere Spiele können an andere Nummern gehängt werden.
- **Kartenspiel 02: Snake** (nur `/` und `/card`): Das "S" im Namen JUSI ist ein
  Button (`[data-game="2"]`, `.lic__game--name`, erbt Grossschreibung und Schrift,
  gelb bei Hover/Fokus wie die 01); gleicher Weg über `card:game` und
  `CardGames.astro` (Canvas bekommt `data-game`, bei 2 normaler Mauszeiger),
  Code in `src/lib/card-games/snake.ts`. Klassisches Snake nach den bekannten
  Regeln, eigener Look (Schachbrett in Creme/Gelb, Tinte-Rand mit hartem
  Schatten, grüne Schlange mit Augen, oranger Apfel): Brett 17 × 15 Felder
  (hochkant 15 × 17), Zelle max. 48 px; Start mit 4 Teilen links, Apfel rechts
  in derselben Reihe; erster Pfeil/WASD/Wisch/Klick/Leertaste startet, dann
  gleichmässig 135 ms pro Feld, die Schlange gleitet dazwischen weich. Apfel = 1
  Punkt + 1 Teil, Wand oder eigener Schwanz = Ende (Kreuzaugen, kurzes
  Wackeln, dann "Game over"). Kurven werden gepuffert (2 voraus), Umkehr wird
  ignoriert; Wischen: alle 24 px eine Kurve. P Pause (auch beim Tab-Wechsel),
  Esc oder × beendet. Bestwert in `localStorage` `jxsi_snake_best`. Volles Brett
  = gewonnen. Das Brett wächst zu Beginn aus der Karte heraus (Reduced motion:
  ohne, und ohne Apfel-Splitter). Lokal: `window.cardSnake` (info, steer, step,
  apple, grow) zum Testen. Texte in `UI.card.games.snake`.
- **Creative-Modus** (nur `/` und `/card`, Plan: Claude Docs "Creative Mode –
  Umsetzungsplan", Phasen A–E; Stand: alle Phasen fertig). Das Wort "Creative" in
  "Creative License" ist ein Button (`[data-creative-start]`, `.lic__game--kind`,
  erstes Wort von `SITE.license.kind`), schickt `card:creative` an
  `CreativeMode.astro` (Vollbild-Overlay z-index 90: Leiste mit Hand-Anzeige,
  Tile-Zahl, ↶ ↷, Menü ⋯, "Inventory E", "Save & quit"; Hotbar unten; Toast
  beim Start). Code in `src/lib/creative/` (per dynamischem Import): `tiles.ts`
  (Vorlagen laden, `renderTile`, `previewTile`, `fitTile`, `applyExtra`; auch
  für die fertige Startseite gedacht), `editor.ts` (Raster und Bedienung),
  `inventory.ts` (Hotbar, Inventar), `plan.ts` (Bauplan, Hotbar, Speichern, Prüfen),
  `share.ts` (Teil-Links), `page.ts` (Bau als echte Seite), `fx.ts` (Effekte),
  `sound.ts` (Klänge). Die Styles des Editors stehen in `editor.css` (kein
  Astro-`<style>` in `CreativeMode.astro`): `editor.ts` importiert sie nur als
  URL (`?url`) und hängt sie mit `loadStyles()` beim Start an, das Overlay
  erscheint erst danach. Ein normaler CSS-Import würde Astro das Stylesheet in
  den Kopf von `/` setzen lassen, obwohl der Code dynamisch geladen wird. `CardGames` und
  `CreativeMode` stehen in `CardScreen.astro` *ausserhalb* von `.card-page`, weil
  die eigene Startseite `.card-page` ausblendet und beide trotzdem braucht.
  - **Tiles:** `src/pages/creative/tiles.astro` (`/creative/tiles`, noindex, nicht
    in der Sitemap) rendert jedes Tile einmal in ein `<template data-tile data-tab
    data-name data-sizes data-fit>` mit den echten Komponenten (BusinessCard,
    ProjectCard, UpdateCard, LatestVideo) oder eigenem `.ct`-Markup.
    Der Editor holt die Seite per `fetch`, übernimmt ihre `<link rel=stylesheet>`
    und `<style>` in den eigenen `<head>` (CSP erlaubt `style-src 'self'
    'unsafe-inline'`) und klont die Templates. Ids bleiben stabil (stehen in
    gespeicherten Bauten): `card`, `portrait`, `name`, `bio`, `contact`, `email`,
    `p:<projekt>`, `cat:<slug>`, `all-projects`, `g:<spiel>` (aus
    `src/data/games.ts`, auch Quelle der Fun-Startseite), `library`, `breaker`,
    `snake`, `video`, `s:<typ>` bzw. `s:youtube-main`/`-gaming`, `videos`,
    `latest-update`, `u:<update-slug>`, `b:heading|text|sticker|
    yellow…green|spacer|divider`. `fill` = Tile füllt die Box (Texte über
    Container-Einheiten); `scale` = Inhalt in Tile-Breite, schrumpft auf die Höhe
    (nie `container-type: size` in einem `scale`-Tile, sonst fällt es zusammen).
    Blocks mit `data-edit="text|color"` + `data-max`: Text landet per
    `textContent` (nie HTML) in `[data-text]`, Farbe in der Custom Property aus
    `[data-color]` (beim Sticker auf `.sticker`, `data-color-on`). Startlayouts als
    `<template data-plan="hub" data-tiles="[…]">` ("Original hub": /hub aus Tiles,
    Überschriften mit den Abschnittstiteln als eigenem Text).
  - **Raster:** 12 Spalten, quadratische Zellen (`--cell`, `--gap` 10 px, unter
    560 px 6 px), max. 1200 px breit; Zeilen = Bildschirm oder unterstes Tile + 4.
    In der Hand ist das Tile im gewählten Hotbar-Slot; Klick platziert (Umriss
    grün/rot), Rechtsklick entfernt, Ziehen verschiebt (Umriss zeigt das Ziel,
    am Rand scrollt es), R = nächste passende Grösse des Tiles unter dem Zeiger,
    sonst des Tiles in der Hand; Mittelklick legt ein Tile in die Hand (Slot mit
    dem Tile wird gewählt, sonst landet es im gewählten Slot); Doppelklick auf
    einen Block öffnet das Bearbeiten-Fenster (Text, Farbe; Enter/Klick daneben
    übernimmt, Esc verwirft). Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) bzw. ↶ ↷: 100
    Schritte (Bauplan-Schnappschüsse). Menü ⋯: "Start from the original hub",
    "Clear all" (beide mit eigener Rückfrage, rückgängig machbar), Tastenliste.
    Esc schliesst Rückfrage, Bearbeiten, Inventar, Menü bzw. den Modus. Tile-Inhalt ist beim Bauen `inert`. Das
    Raster wird nur für neue/entfernte Tiles angefasst (Map nach Platzierung),
    sonst würden die Einblend-Animationen der Komponenten bei jedem Klick neu laufen.
  - **Hotbar:** 9 Slots unten (58 px, unter 560 px 36 px) mit kleinem Bild des
    echten Tiles (`previewTile`: Tile in fester Grösse gerendert, per `scale`
    verkleinert). 1–9 oder Mausrad *über der Hotbar* wählen (das Rad über dem
    Raster scrollt die Seite), der Name blendet kurz über der Hotbar ein.
    Rechtsklick leert einen Slot, Slot auf Slot ziehen tauscht. Gespeichert in
    `localStorage` `jxsi_creative_hotbar` (`[{id, size}|null] × 9`, geprüft);
    ohne Speicherstand ein Start-Set (Name, Karte, Portrait, erstes Projekt,
    erstes Spiel, Video, neuster Update, Überschrift, Text).
  - **Inventar:** E (oder Knopf) öffnet/schliesst, Esc schliesst. 6 Tabs + Suche
    (über alle Tabs, Name oder Id; E im Suchfeld tippt). Bilder in der
    quadratischsten Grösse des Tiles. Klick legt das Tile in den gewählten Slot,
    Zeigen + 1–9 in jenen Slot, oder auf einen Slot ziehen (eigenes Pointer-Drag).
  - **Bauplan:** `{ v: 1, cols: 12, tiles: [[id, x, y, w, h, extra?]] }` (extra =
    `{ t?: Text, c?: yellow|pink|blue|purple|orange|green }`, `cleanExtra` kürzt
    auf `data-max`, entfernt Steuerzeichen) in
    `localStorage` `jxsi_creative`, nach jeder Änderung gespeichert. `cleanPlan`
    prüft streng (bekannte Ids, erlaubte Grössen, im Raster, keine Überlappung,
    max. 120 Tiles); Ungültiges fällt still weg. Lokal: `window.creative` (plan,
    ids, inv, undo, redo, resize, edit, place) zum Testen.
  - **Eigene Startseite** (`MyStartPage.astro`, nur in `index.astro`, nie auf
    `/card`, damit gedruckte QR-Codes immer die Karte zeigen): Gibt es einen Bau
    (`localStorage`) oder einen Link `#build=…`, zeigt `/` den Bau statt der
    Karte (`page.ts`: Tiles live, nicht inert; Desktop 12 Spalten wie gebaut;
    unter 640 px 6 Spalten, Lesereihenfolge, `grid-auto-flow: dense`, Handy-Grösse
    `--pw/--ph`: ab 4 breit → 6, 2–3 → 3, 1 → 2, Höhe proportional, Abstände weg).
    Video-Fassade, Karte umdrehen und Spiel-Tiles (`card:game`) behandelt
    `page.ts` selbst, weil ihre Komponenten-Skripte die nachträglich eingesetzten
    Tiles nicht kennen. Knöpfe: "Edit in creative mode", "Original card" (Karte für
    diesen Besuch, Pille "My start page" zurück). Kein Aufblitzen der Karte: das
    Inline-Bootstrap in `Head.astro` setzt `html[data-build="wait"]` (Karte
    unsichtbar, CSS-Notbremse nach 4 s), `MyStartPage` setzt `shown`/`card` oder
    entfernt es. Ohne JS, ohne Bau oder bei kaputtem Link: die normale Karte (bei
    kaputtem Link mit kurzem Hinweis). Schliessen des Editors schickt
    `creative:closed`, die Startseite zeichnet neu.
  - **Teil-Link** (`share.ts`, Menü ⋯ "Copy share link"): `/#build=1<base64url>`,
    Bauplan als JSON, `deflate-raw` (CompressionStream; ohne: Präfix `0`, roh).
    32 Tiles ≈ 580 Zeichen. Der Hash geht nie an den Server. Dekodieren streng
    begrenzt (max. 24 000 Zeichen, nur base64url, entpackt max. 200 KB), danach
    `cleanPlan`. Kopieren über die Zwischenablage, sonst steht der Link markiert
    im Menü-Feld. Fremder Bau: Hinweis "Someone built this …", "Use as my start
    page" (fragt per zweitem Klick, wenn es einen eigenen Bau gibt, speichert,
    entfernt den Hash), "Build my own" (Editor mit dem eigenen Bau). Der Worker
    setzt auch auf `/creative/tiles` das aktuelle Video und die Video-Zahl ein
    (`VIDEO_PAGES`).
  - **Rückmeldung (Phase E):** Alle Änderungen laufen über `addTile`,
    `removeAt`, `setTile` (dazu `noRoom`, Undo/Redo, Vorlage, Clear all):
    Platzieren = Tile ploppt auf + paar Splitter, Entfernen = Kopie schrumpft
    weg + Splitter in den Farben des Tiles (Weisstöne ausgelassen; `fx.ts`, Web
    Animations, Elemente `.cr-bit`/`.cr-vanish` fixed im Overlay), Clear all lässt
    alle sichtbaren Tiles zerfallen. Reduced motion: keine Effekte. Klänge per
    Web Audio (`sound.ts`, keine Dateien): place, remove, move, pick (Slot),
    open/close (Inventar), undo, bad (kein Platz), clear; leise, standardmässig
    an, M oder Menü "Sound: on/off", `localStorage` `jxsi_creative_sound`.
  - **Barrierefreiheit:** Raster ist fokussierbar (`role="application"`,
    `aria-label` mit den Tasten): Pfeile bewegen einen Cursor (`.cr-cursor`, die
    Ansicht scrollt mit), Enter/Leertaste platziert (auf einem Block: bearbeiten),
    Entf/Backspace entfernt, Shift+Pfeile verschieben das Tile unter dem Cursor,
    R Grösse, C kopieren. Jede Änderung und jede Cursor-Position wird über
    `[data-cr-live]` (aria-live polite, `.visually-hidden`) angesagt, Texte in
    `UI.creative.live`. Tab bleibt in der obersten offenen Ebene (Rückfrage,
    Block-Editor, sonst das ganze Overlay).
  - **Handy/Touch im Editor:** Zellen mindestens 44 px, das 12er-Raster scrollt
    seitlich (ein Bau für alle Bildschirme, statt eines eigenen 6er-Bauplans).
    Antippen platziert; Antippen eines Tiles öffnet das Tile-Menü (Size, Edit,
    Copy, Move, Remove; Move wartet auf ein Antippen des Ziels). Ziehen scrollt
    (kein Drag-to-move bei Touch). Unter 560 px blendet die Leiste Badge, Hand-
    Anzeige und Tastenkürzel aus. Texte in `UI.creative`.
- **Easter Egg: DVD-Bildschirmschoner** (nur `/` und `/card`): Wird die Karte
  so in eine Fensterecke gezogen, dass ihre sichtbaren Ecken (die vier
  `[data-mark]`) bis auf 14 px (Touch 22 px) in einer Ecke des Fensters sitzen,
  legt sie sich flach mit der Vorderseite nach vorn und gleitet diagonal durchs
  Fenster (Tempo 22 % der kürzeren Fensterseite pro Sekunde, mindestens 110 px/s).
  An jedem Fensterrand prallt sie ab und nimmt eine andere Seitenfarbe an
  (`--dvd`, als Pastell `color-mix` 45 % mit Weiss, damit Blau/Rot lesbar
  bleiben); trifft sie eine Ecke exakt (±4 px), dreht sie sich einmal und
  leuchtet gelb. Anfassen stoppt sie (Farbe bleibt), Doppelklick bringt sie
  heim und wieder weiss. Nicht mit reduced motion.
- **Ohne JS / reduced motion**: Beide Seiten stehen als Text im HTML; ohne JS
  wird die Rückseite unter der Vorderseite angezeigt, mit reduced motion wird
  überblendet statt gedreht.
- **Daten** kommen ausschliesslich aus `src/data/site.ts`. vCard wird daraus
  in `contact.vcf.ts` generiert (`FN`, `EMAIL`, `URL`, `NOTE`, `X-SOCIALPROFILE`).
- Der QR-Code selbst ist nicht Teil der Website (wird extern für den Druck erzeugt).

## Easter Egg: XP-Modus

Dreimal schnell (innerhalb 1,5 s) aufs Logo oben links klicken: schwarzer
Boot-Screen mit Ladebalken, dann "welcome", danach trägt die ganze Seite einen
Luna-Skin (Windows-XP-Gefühl ohne Markenzeichen): Tahoma/Trebuchet, Bliss-artiger
Verlauf als Desktop, Boxen als Fenster mit blauer Titelleiste und den drei
Knöpfen (als Hintergrund-Layer in den Rahmen gemalt, kein Markup-Eingriff),
Header als Taskleiste mit grünem Start-Knopf, Tray mit Uhr und "Exit XP mode".
Dreimal Logo oder der Tray-Knopf loggt wieder aus. Der Zustand liegt in
`localStorage` (`theme=xp`), `Head.astro` setzt `data-theme="xp"` vor dem ersten
Paint und nach jedem View-Transition-Swap. Alles dazu: `src/styles/retro.css`
(nur unter `html[data-theme='xp']` aktiv), Script in `Nav.astro`, Strings in
`UI.retro`. Die ersten zwei Klicks navigieren normal zu `/hub`, nur der dritte
wird abgefangen.

## Content-Hub

- **YouTube**: `src/lib/youtube.ts` liest beim Build den öffentlichen RSS-Feed
  `https://www.youtube.com/feeds/videos.xml?channel_id=<ID>` (kein API-Key).
  Neuestes Video auf `/hub` mit Thumbnail und Link, Embed nur nach Klick
  (Facade-Pattern, `youtube-nocookie.com`). Schlägt der Fetch fehl, darf der Build
  nicht brechen: dann kommt das Video aus `src/data/latest-video.json`, dem
  letzten Stand, den ein erfolgreicher Feed-Abruf dort gespeichert hat (Datei
  mitcommitten, wenn sie sich nach einem Build ändert). Erst ohne Fallback
  wird der Block ausgeblendet.
- **Neue Uploads ohne Rebuild**: Ein Cron-Trigger im Worker (`*/30 * * * *`,
  `scheduled()` in `worker.js`) liest denselben Feed in das Durable Object
  `VideoFeed` (Migration `v2`). Beim Ausliefern von `/hub` ersetzt der Worker
  per `HTMLRewriter` den Video-Block, wenn das gespeicherte Video neuer ist als
  das beim Build eingebackene (`data-video-published` in `LatestVideo.astro`).
  Ausgetauschte Thumbnails kommen direkt von `i.ytimg.com` (in der CSP
  erlaubt). Ist der Stand älter als 2 h, stösst auch ein Seitenaufruf einen
  Abruf an (höchstens einer pro 10 min). Kanal-ID steht doppelt: `site.ts`
  und `YOUTUBE_CHANNEL_ID` in `worker.js`. Derselbe Lauf aktualisiert die
  Videos-Zahl der Karte (siehe Visitenkarte). Lokal testen: `npm run fun:www`,
  dann `http://localhost:8787/__scheduled` aufrufen und `/hub` laden.
- **Twitch**: nur Link + optionaler Sendeplan-Text aus `site.ts`. Kein Live-Status
  (bräuchte API-Token).
- **Devlog**: Updates-Collection, RSS-Feed, Verknüpfung zu Projekten.

## Sicherheit

Die Seite ist statisch, die einzige Angriffsfläche ist die Button-API im
Worker. Stand nach dem Audit vom 2026-11-02:

- **Header** (`public/_headers`, gilt für alle Assets auf www und fun):
  strikte Content-Security-Policy (`script-src 'self'` plus die Hashes der
  Inline-Scripts, die `scripts/csp.mjs` nach jedem Build aus `dist/` berechnet
  und einsetzt; `style-src 'unsafe-inline'` wegen der `style`-Attribute;
  `frame-src` nur youtube-nocookie; `frame-ancestors 'none'`), HSTS mit
  includeSubDomains, nosniff, COOP, Permissions-Policy. Astro darf keine
  Komponenten-Scripts mehr inline schreiben (`assetsInlineLimit: 0`); taucht ein
  unerwartetes Inline-Script auf, bricht `scripts/csp.mjs` den Build ab, dann
  dessen `EXPECTED`-Liste bewusst erweitern.
- **API** (`worker.js`): POST nur mit `Origin` von www/fun (lokal localhost),
  nur `application/json`, Body maximal 512 Bytes, pro IP 240 Requests/Minute
  (429), Spieler-ID als UUID validiert, Name serverseitig auf 16 druckbare
  Zeichen reduziert, Klicks pro Request auf 50 und pro Spieler auf ~25/s
  begrenzt. Antworten `no-store`, `nosniff`, `noindex`. Keine CORS-Header:
  andere Origins können die API im Browser weder lesen noch beschreiben.
- **Durable Object**: alle SQL-Statements parametrisiert, maximal 100 000
  Spieler-Zeilen (danach werden unbekannte IDs ignoriert).
- **Client**: Alles Fremde (Namen aus der Rangliste) landet nur über
  `textContent` im DOM, nie über `innerHTML`. `localStorage` hält nur
  Theme, Spieler-ID und Namen.
- **Worker-Kontingent**: `run_worker_first: ["/*", "!/_astro/*"]`, damit die
  gehashten Assets den Worker nicht aufrufen (Free-Plan-Limit pro Tag).
- **Abhängigkeiten**: `npm audit` muss 0 Schwachstellen melden; bei Astro
  bleiben wir auf dem aktuellen Major (seit dem Audit Astro 7, Zod kommt aus
  `astro/zod`, URLs im Schema per `z.url()`).

Nicht abgedeckt, bewusst: Namen auf der Rangliste sind unmoderiert (nur
Zeichen-Whitelist); wer das braucht, hängt eine Wortliste in `cleanName` an.

## Arbeitsregeln für Claude

1. **Inhalte nie in Komponenten hartcodieren.** Texte in `src/data/ui.ts`,
   Personendaten in `src/data/site.ts`, Projekte und Updates als Markdown.
2. **Schema zuerst.** Neue Felder erst in `content.config.ts`, dann in den
   Komponenten nutzen. Optionale Felder haben Defaults im Schema.
3. **Keine neuen Abhängigkeiten ohne Grund.** Bevor ein Paket installiert wird:
   kurz begründen. Erlaubt ohne Nachfrage: `@astrojs/sitemap`, `@astrojs/rss`,
   `@fontsource/*`, `sharp`, `simple-icons` (Marken-Icons, nur zur Build-Zeit),
   `wrangler` (Dev-Dependency für `npm run fun` und `npm run deploy`),
   `spectral.js` (MIT, realistisches Farbmischen für Color Hunter).
4. **Jede Seite mobil prüfen** (360px) bevor sie als fertig gilt. Bei
   UI-Änderungen Screenshot in Mobile und Desktop machen.
5. **Barrierefreiheit ist Pflicht**: semantisches HTML, Skip-Link, sichtbarer
   Fokus, `alt`-Texte (Cover-Alt = Projekttitel), Kontrast AA, reduced motion.
6. **Build muss grün sein** (`npm run build`) bevor eine Aufgabe als erledigt
   gemeldet wird. Warnungen werden behoben, nicht ignoriert.
7. **Kleine, nachvollziehbare Änderungen.** Keine Umbauten "bei der Gelegenheit".
   Wenn etwas Grösseres sinnvoll wäre: vorschlagen, nicht einfach machen.
8. **Platzhalter kennzeichnen.** Fehlende Bilder, Links oder Texte als `TODO:`
   im Frontmatter bzw. Kommentar markieren, nie stillschweigend erfinden.
9. **Update-Eintrag** nach jedem grösseren Update, siehe "Update" im
   Datenmodell (Screenshots mit `npm run shots`).
10. **Git**: Repo wird bei Phase 1 initialisiert. Commits klein, Präfixe
   `feat:`, `fix:`, `content:`, `style:`, `chore:`. Commit nur auf Anfrage.

## Roadmap

- [x] **Phase 1 – Fundament** (2026-09-11): Astro-Setup, Tokens, Base-Layout,
      Content-Schemas, Daten-Dateien, die zwei Beispielprojekte mit
      Platzhalter-Covers, Git init. Die Startseite ist eine Übergangsversion.
- [x] **Phase 2 – Komponenten** (2026-09-11): Icon, Sticker, StatusBadge,
      CategoryChip, Button, LinkButton, ProjectCard, ProjectGrid, FilterBar, Nav,
      Footer. `/projects` mit Filter ist bereits live, weil FilterBar ohne Seite
      nicht prüfbar war.
- [x] **Phase 3 – Seiten** (2026-09-11): `/projects/[slug]` mit Fakten-Box,
      Link-Buttons, Galerie, OG-Bild aus dem Cover und "More projects";
      `/links` mit Kontakt, Socials und allen Store-Links; `404`; Startseite mit
      Kategorie-Kacheln (CategoryStrip). Offen bis Phase 5: Updates-Sektion auf
      der Startseite und zugehörige Updates auf der Detailseite.
- [x] **Phase 4 – Visitenkarte** (2026-09-11): BusinessCard-Komponente (Flip,
      Tilt am Desktop, inert für die verdeckte Seite, No-JS- und
      Reduced-Motion-Fallback), Hero auf `/`, `/card` mit Gruss bei `?src=print`,
      `contact.vcf` als vCard 3.0.
- [x] **Phase 5 – Content-Hub** (2026-09-11): `/updates` mit Projekt-Filter,
      `/updates/[slug]` mit Älter/Neuer-Navigation, `/rss.xml`, YouTube-Block als
      Click-to-play-Facade (Thumbnail beim Build optimiert), Twitch-Karte,
      "Latest updates" auf `/`, zugehörige Updates auf der Projekt-Detailseite.
- [x] **Phase 6 – Politur** (2026-09-11): Standard-OG-Bild + `npm run og`,
      Cover-Morph per View Transition, JSON-LD Person, generierte robots.txt,
      Cloudflare `_headers`, Twitter-Tags. Lighthouse Mobile auf allen Seiten
      99–100 in allen Kategorien. Fixes dabei: `html.js` wird inline im Head
      gesetzt (kein Layout-Sprung der Karte), Blau aufgehellt für AA-Kontrast,
      Karten-Überschriften per `heading`-Prop auf h2 unter Seiten-h1, Mindest-
      Schriftgrösse 12px auf der Kartenrückseite.
- [x] **Phase 7 – Deploy** (2026-09-11 bis 2026-09-19): Repo auf GitHub
      (`Jusix6/mainhub`), Cloudflare Worker `mainhub` per Git-Integration,
      Custom Domains über `wrangler.jsonc`, Apex- und HTTP-Redirect in
      `worker.js`. **Live unter `https://www.jxsi.ch`.** Die Domain-Aktivierung
      hing tagelang, weil bei hosttech DNSSEC mit dem alten Schlüssel aktiv
      war; nach dem Ausschalten (DS-Eintrag bei der Registry weg) wurde die
      Zone innerhalb einer Stunde aktiv. DNSSEC kann später in Cloudflare
      (DNS → Settings → DNSSEC) mit Cloudflares eigenem DS-Eintrag bei
      hosttech wieder eingeschaltet werden.
- [ ] **Später / offen**: deutsche Sprachversion mit Umschalter, Twitch-Live-Status,
      Cloudflare Web Analytics.

## SEO (2026-11-23)

- Sitemap: auch die Seiten unter /fun und /library, mit ihren Subdomain-Adressen (`serialize` in astro.config.mjs); die robots.txt der Subdomains zeigt auf dieselbe Sitemap.
- Strukturierte Daten: `src/lib/schema.ts` (person, breadcrumbs, article, game), Head.astro nimmt `jsonLd` (ein Block oder mehrere) und `ogType`. Update-Posts: BlogPosting + Brotkrumen, og:type article. Spiele (Fun-Layout, automatisch): VideoGame + Brotkrumen; Spielübersicht: ItemList. Projekte und Library-Bücher: Brotkrumen. Startseite: Person (wie bisher).
- Startseite hat eine unsichtbare H1. /hub und /updates haben eigene Titel und Beschreibungen (`UI.hubTitle` …). Beschreibungen ≤ 160 Zeichen halten.
- „About this game“: `UI.fun.about[slug]` (zwei kurze Absätze); das Fun-Layout zeigt es unter Spielen mit Kopf/Fuss sichtbar, bei Vollbild-Spielen (`bare`) nur für Screenreader/Suchmaschinen (visually-hidden), damit die Seite nicht scrollt. Neues Spiel = Text dort ergänzen.

## Optik-Feinschliff (2026-11-23)

- Startseite: die Karte (standalone) wächst auf grossen Bildschirmen bis 880 px (begrenzt durch die Fensterhöhe); die Schriftgrössen der Karte skalieren über `--cap` (alle `clamp(…, …cqw, Npx)` in BusinessCard.astro haben `calc(Npx * var(--cap, 1))` als Obergrenze; nur die Standalone-Karte setzt `--cap: 1.3`). Punktraster hinter der Karte, darunter der Link „Or go straight to the site“ (`UI.card.toHub`).
- Updates: volle Containerbreite, Raster mit 2 Spalten; der neueste (bzw. nach dem Filtern erste sichtbare) Post führt über die ganze Breite (`.is-lead`, per Skript gesetzt). Achtung: `li` haben global `max-width: 65ch`, im Raster mit `max-width: none` aufheben.
- Hub-Highlights: `ProjectGrid class="grid--rows"` zeigt ab 900 px nur volle Dreierreihen.
- Projekte-Filter: jede Gruppe eine eigene Zeile. Wischbare Chip-Reihen (Projekte, Spiele) blenden am Rand aus: `scrollFade()` in src/lib/scrollFade.ts setzt `data-fade`, CSS in global.css.
- Links-Seite: ab 1000 px die Ausweis-Karte rechts (sticky).
- Handy-Navigation: unten nur Home, Projects, Updates, Fun und „More“ (Popover `#nav-more` mit Links, Library; `more: true` in navItems); am Desktop unverändert alle sechs.
