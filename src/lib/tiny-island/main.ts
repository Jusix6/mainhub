/**
 * Tiny Island entry point: builds world, simulation, camera, renderer,
 * controls and panels for the page and runs the frame loop. The simulation
 * runs in fixed ticks inside `sim.advance`; drawing just reads the state.
 *
 * Start screen: Continue (a saved island), Random island, Empty island, and
 * "Play shared world" when the link carries ?world=<seed>. The island is
 * saved to localStorage every 60 seconds and when the page is left.
 */
import { Banners, BANNER_KEY, type BannerMode } from './banners';
import { RealmBar } from './realm-bar';
import { tameAt } from './dogs';
import { realmName, setWandererName } from './realms';
import { buildingAt } from './building-panel';
import { Cinema, type CinemaStrings } from './cinema';
import { Music } from './music';
import { Sounds } from './sounds';
import { heatwave, hurricane, rain, strike, wakeVolcano } from './disasters';
import { Editor, type EditorStrings } from './editor';
import { Camera } from './camera';
import { Panels, type PanelStrings } from './panels';
import { Renderer } from './render';
import { newSeed } from './rng';
import { load, save, savedSummary } from './save';
import { Sim } from './sim';
import { Controls, type Strings } from './ui';
import { TILE, World } from './world';
import { STARTS, rollSaga, type StartKind } from './saga';
import { islandShot, TitleCard, type SagaStrings } from './saga-card';
import { storyKey, storyPanel, type StoryStrings } from './story-panel';
import { BookView, chapterLabel, type BookStrings } from './book-panel';
import type { ChronicleEntry } from './chronicle';
import { roman } from './panels';

const AUTOSAVE_MS = 60_000;

interface MainStrings {
  editor: EditorStrings;
  ruins: string;
  wanderers?: string;
  tiers: Record<string, string>;
  start: { continueInfo: string; saved: string; shared: string; copied: string; share: string };
  /** Update 3: names of the three Borders states; the Disasters window. */
  borders?: Record<'normal' | 'strong' | 'off', string>;
  disasters?: { onlyMountains: string; tamed: string; noWolf: string };
  cinema?: Omit<CinemaStrings, 'peoples'>;
  ages?: Record<string, string>;
  saga?: SagaStrings;
  story?: StoryStrings;
  book?: BookStrings;
}

/** Seeds from a link: letters, digits and dashes, short. */
function cleanSeed(raw: string | null): string {
  return (raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 24);
}

/** Starts the game inside `root`; returns a function that stops it again. */
export function start(root: HTMLElement): () => void {
  const S: Strings & PanelStrings & MainStrings = JSON.parse(root.dataset.strings ?? '{}');
  // Update 5: realms come and go, so their names are looked up when shown
  if (S.wanderers) setWandererName(S.wanderers);
  (S as { peoples: Record<string, string> }).peoples = new Proxy({} as Record<string, string>, {
    get: (_, p) => (typeof p === 'string' ? realmName(p) : undefined),
    has: () => true,
  });
  const canvas = root.querySelector<HTMLCanvasElement>('[data-canvas]')!;
  const $ = <E extends HTMLElement>(sel: string) => root.querySelector<E>(sel);
  const seedLabel = $('[data-seed]');
  const startScreen = $('[data-start]');
  const savedLabel = $('[data-saved]');
  const ac = new AbortController();

  const world = new World();
  const sim = new Sim(world);
  const cam = new Camera(world.w * TILE, world.h * TILE);
  const renderer = new Renderer(canvas, world);
  renderer.ruinsLabel = S.ruins ?? 'ruins';
  renderer.tierLabels = S.tiers ?? renderer.tierLabels;
  const panels = new Panels(root, S, sim, cam);
  /** The Book of the World (phase H), made further down. */
  let bookView: BookView | null = null;
  /** Invention banners (Update 5, phase E), made further down. */
  let banners: Banners | null = null;
  let realmBar: RealmBar | null = null;
  let realmAt = 0;
  let playing = false;

  // How the land is shown (Update 3, key G), remembered in this browser
  const BORDERS_KEY = 'jxsi_tiny_island_borders';
  try {
    const b = localStorage.getItem(BORDERS_KEY);
    if (b === 'strong' || b === 'off') renderer.borders = b;
  } catch {
    // no storage: the default
  }
  const showBorders = () => {
    const btn = $('[data-borders]');
    if (!btn) return;
    btn.dataset.mode = renderer.borders;
    btn.setAttribute('aria-pressed', String(renderer.borders !== 'off'));
    const label = S.borders?.[renderer.borders] ?? '';
    btn.title = `${label} (G)`;
    const name = btn.querySelector('[data-borders-name]');
    if (name) name.textContent = label;
  };
  showBorders();

  // The faith map (Religions tab, Update 3)
  root.addEventListener(
    'click',
    (e) => {
      const btn = (e.target as Element).closest<HTMLElement>('[data-faith-map]');
      if (!btn) return;
      renderer.faithView = !renderer.faithView;
      btn.setAttribute('aria-pressed', String(renderer.faithView));
    },
    { signal: ac.signal },
  );

  const showSeed = () => {
    if (seedLabel) seedLabel.textContent = world.seed;
  };
  const syncRules = () => {
    root.querySelectorAll<HTMLInputElement>('[data-rule]').forEach((s) => {
      s.value = String(sim.rules[s.dataset.rule as keyof Sim['rules']]);
      s.dispatchEvent(new Event('input'));
    });
  };

  /** The camera on the island: on a big world the main island, else all of it. */
  const frameIsland = () => {
    cam.setWorld(world.w * TILE, world.h * TILE);
    const shot = islandShot(world, cam);
    cam.x = shot.x;
    cam.y = shot.y;
    cam.zoom = shot.zoom;
    cam.clamp();
  };

  /** A fresh island: from a seed (two peoples), or the empty beach. */
  const fresh = (seed: string, start?: StartKind) => {
    // Every world starts differently (Update 4, phase F): name, shape, start, myth and prophecy come from the seed
    const saga = seed === 'empty' ? null : rollSaga(seed, { start });
    if (!saga) world.generateEmpty();
    else world.generate(seed, saga.shape, { apart: saga.start === 'apart', scarce: saga.start === 'scarce' });
    sim.reset();
    sim.saga = saga;
    renderer.effects.clear();
    banners?.reset();
    if (saga) sim.populate();
    panels.select(null);
    bookView?.reset();
    showSeed();
    frameIsland();
  };

  const controls = new Controls(root, canvas, S, world, sim, cam, {
    onRandom: () => {
      fresh(newSeed(), pickedStart());
      tell();
    },
    onTap: (x, y) => {
      // A village sign opens the profile of the place
      const sign = renderer.villageAt(x, y);
      if (sign !== null) return panels.selectVillage(sign);
      const p = cam.toWorld(x, y);
      const who = sim.nearest(p.x / TILE, p.y / TILE + 0.3, 0.9, (a) => a.kind === 'human');
      if (who) return panels.select(who.id);
      // A house or building (Update 3): who lives there, what it does
      const building = buildingAt(sim, p.x / TILE, p.y / TILE);
      if (building) return panels.selectBuilding(building);
      // So does its square
      const square = sim.villages.find((v) => Math.hypot(v.x + 0.5 - p.x / TILE, v.y + 0.5 - p.y / TILE) < 1.4);
      if (square) return panels.selectVillage(square.id);
      panels.select(null);
    },
    pointable: (x, y) => {
      if (renderer.villageAt(x, y) !== null) return true;
      const p = cam.toWorld(x, y);
      return buildingAt(sim, p.x / TILE, p.y / TILE) !== null;
    },
    onPan: () => panels.stopFollow(),
    onWindow: () => panels.makeRoom(),
    // Update 3, phase F: the gods send disasters (and rain)
    onDisaster: (tool, x, y) => {
      const hint = $('[data-disaster-hint]');
      let ok = true;
      if (tool === 'lightning') strike(sim, x, y);
      else if (tool === 'volcano') ok = wakeVolcano(sim, x, y, true);
      else if (tool === 'hurricane') hurricane(sim, x, y);
      else if (tool === 'tame') {
        // Update 5, phase D: the god gift turns a wolf into a dog
        const name = tameAt(sim, x, y);
        if (hint) hint.textContent = name ? (S.disasters?.tamed ?? '').replace('{u}', name) : (S.disasters?.noWolf ?? '');
        return;
      } else rain(sim, x, y);
      if (hint) hint.textContent = ok ? '' : (S.disasters?.onlyMountains ?? '');
    },
    onHeatwave: () => heatwave(sim, 1),
    onCinema: () => toggleCinema(),
    onBorders: () => {
      renderer.borders = renderer.borders === 'normal' ? 'strong' : renderer.borders === 'strong' ? 'off' : 'normal';
      showBorders();
      try {
        localStorage.setItem(BORDERS_KEY, renderer.borders);
      } catch {
        // private mode: it is only a preference
      }
    },
    // An own character came to life: show its profile, keep it in My Characters
    onPlaced: (id) => {
      panels.select(id);
      editor.renderMine();
    },
  });

  // The character editor (Update 2): "Place on the map" waits for the next click on land
  const editor = new Editor(root, S.editor, (t) => {
    const hint = root.querySelector<HTMLElement>('[data-place-hint]');
    if (hint) hint.textContent = S.editor.placeHint.replace('{n}', t.name.trim() || S.editor.unnamed);
    controls.startPlacing(t);
  });

  /* ---- start screen ------------------------------------------------------------ */

  const params = new URLSearchParams(location.search);
  const shared = cleanSeed(params.get('world'));
  const sharedStart = STARTS.find((k) => k === params.get('start'));
  const summary = savedSummary();

  /* ---- the story of the world (Update 4, phase F) ----------------------------------- */

  const sagaS = S.saga!;
  const sagaView = $('[data-saga-card]');
  const card = sagaView ? new TitleCard(sagaView, sagaS, S.peoples, cam, () => frameIsland()) : null;
  /** The title card of a new world (not after loading one that was already told). */
  let stopCinema = () => {};
  const tell = () => {
    if (!card || !sim.saga || sim.saga.told) return;
    stopCinema();
    controls.toggleWindow(null);
    card.show(sim, world);
  };
  const startSelect = $<HTMLSelectElement>('[data-saga-start]');
  /** The start picked in the Saga tab for the next new world (none: rolled). */
  const pickedStart = () => STARTS.find((k) => k === startSelect?.value);
  if (startSelect && sharedStart) startSelect.value = sharedStart;
  const sagaBox = $('[data-saga]');
  let sagaKey = '';
  const renderSaga = () => {
    if (!sagaBox || sagaBox.closest<HTMLElement>('[data-panel]')?.hidden || sagaBox.closest<HTMLElement>('[data-win]')?.hidden) return;
    const key = TitleCard.key(sim);
    if (key === sagaKey) return;
    sagaKey = key;
    sagaBox.innerHTML = TitleCard.panel(sim, sagaS, S.peoples);
  };
  // The Book of the World (phase H): its own window, a click on a person finds them (or where they died)
  const bookBox = $('[data-book]');
  bookView =
    bookBox && S.book
      ? new BookView(
          bookBox,
          $('[data-book-title]'),
          S.book,
          S.peoples,
          (e) => panels.text(e as ChronicleEntry),
          (p) => {
            const h = sim.byId(p.id);
            const at = h && !h.dead ? h : p.x !== undefined && p.y !== undefined ? { x: p.x, y: p.y } : null;
            if (!at) return;
            controls.toggleWindow(null);
            cam.x = at.x * TILE;
            cam.y = at.y * TILE;
            cam.zoom = Math.max(cam.zoom, 3);
            cam.clamp();
            if (h && !h.dead) panels.select(p.id);
          },
          () => sim,
        )
      : null;
  if (S.book) {
    const B = S.book;
    panels.chapterLine = (n) => B.chronicle.replace('{r}', roman(n)).replace('{l}', chapterLabel(sim, n, B, S.peoples).title);
  }
  // The Story tab of the Rules window (phase G): what the narrator is doing
  const storyBox = $('[data-story]');
  let storyKeyNow = '';
  const renderStory = () => {
    if (!storyBox || !S.story || storyBox.closest<HTMLElement>('[data-panel]')?.hidden || storyBox.closest<HTMLElement>('[data-win]')?.hidden) return;
    const key = storyKey(sim);
    if (key === storyKeyNow) return;
    storyKeyNow = key;
    storyBox.innerHTML = storyPanel(sim, S.story, S.peoples, S.chronicle.acts);
  };
  root.addEventListener(
    'click',
    (e) => {
      const t = e.target as Element;
      const who = t.closest<HTMLElement>('[data-story-person]');
      if (who) {
        panels.select(Number(who.dataset.storyPerson));
        return;
      }
      if (t.closest('[data-tab="story"], [data-win-open="rules"]')) storyKeyNow = '';
      if (t.closest('[data-win-open="book"]')) queueMicrotask(() => bookView?.render());
      if (t.closest('[data-saga-new]')) {
        fresh(newSeed(), pickedStart());
        sagaKey = '';
        tell();
      } else if (t.closest('[data-saga-show]') && sim.saga) {
        sim.saga.told = false;
        tell();
      } else if (t.closest('[data-tab="saga"], [data-win-open="world"]')) sagaKey = '';
    },
    { signal: ac.signal },
  );
  window.addEventListener('keydown', (e) => card?.key(e) && e.stopImmediatePropagation(), { capture: true, signal: ac.signal });
  // The arrows turn the pages while the book is open
  window.addEventListener(
    'keydown',
    (e) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || $('[data-win="book"]')?.hidden || (e.target as Element | null)?.closest('select, input, textarea')) return;
      e.preventDefault();
      bookView?.turn(e.key === 'ArrowLeft' ? -1 : 1);
    },
    { signal: ac.signal },
  );

  const play = (story = true) => {
    playing = true;
    if (startScreen) startScreen.hidden = true;
    controls.setSpeed(1);
    // A shared link is used once; the address stays clean afterwards
    if (shared) {
      const url = new URL(location.href);
      url.searchParams.delete('world');
      url.searchParams.delete('start');
      history.replaceState(history.state, '', url);
    }
    if (story) tell();
  };

  // Behind the start screen: the saved island, or a fresh one to look at
  if (summary && !shared) load(sim, world);
  else fresh(shared || newSeed(), sharedStart);
  syncRules();
  showSeed();
  controls.setSpeed(summary && !shared ? 0 : 1);

  if (startScreen) {
    const cont = $<HTMLButtonElement>('[data-start-continue]');
    const sharedBtn = $<HTMLButtonElement>('[data-start-shared]');
    if (cont && summary) {
      cont.hidden = false;
      $('[data-start-info]')!.textContent = S.start.continueInfo.replace('{y}', String(summary.year)).replace('{n}', String(summary.people));
    }
    if (sharedBtn && shared) {
      sharedBtn.hidden = false;
      $('[data-start-shared-seed]')!.textContent = S.start.shared.replace('{s}', shared);
    }
    startScreen.addEventListener(
      'click',
      (e) => {
        const t = e.target as Element;
        if (t.closest('[data-start-continue]')) {
          const loaded = load(sim, world);
          if (!loaded) fresh(newSeed());
          banners?.reset();
          syncRules();
          showSeed();
          frameIsland();
          play(!loaded);
        } else if (t.closest('[data-start-shared]')) {
          fresh(shared, sharedStart);
          play();
        } else if (t.closest('[data-start-random]')) {
          fresh(newSeed(), pickedStart());
          play();
        } else if (t.closest('[data-start-empty]')) {
          fresh('empty');
          play();
        }
      },
      { signal: ac.signal },
    );
  } else {
    play();
  }

  /* ---- saving and sharing --------------------------------------------------------- */

  const store = () => {
    if (!playing) return;
    if (save(sim, world) && savedLabel) {
      savedLabel.textContent = S.start.saved;
      savedLabel.classList.add('is-shown');
      window.setTimeout(() => savedLabel.classList.remove('is-shown'), 1800);
    }
  };
  const autosave = window.setInterval(store, AUTOSAVE_MS);
  window.addEventListener('pagehide', store, { signal: ac.signal });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && store(), { signal: ac.signal });

  const shareBtn = $<HTMLButtonElement>('[data-share]');
  shareBtn?.addEventListener(
    'click',
    async () => {
      const url = new URL(location.pathname, location.origin);
      url.searchParams.set('world', world.seed);
      // A picked start goes along (a rolled one comes from the seed anyway)
      if (sim.saga?.picked) url.searchParams.set('start', sim.saga.start);
      try {
        await navigator.clipboard.writeText(url.href);
        shareBtn.textContent = S.start.copied;
      } catch {
        window.prompt(S.start.share, url.href);
      }
      window.setTimeout(() => (shareBtn.textContent = `🔗 ${S.start.share}`), 2000);
    },
    { signal: ac.signal },
  );

  /* ---- layout and frame loop -------------------------------------------------------- */

  const top = $('.ti__top');
  const dock = $('.ti__dock');
  const fit = () => {
    // Panels start below the top bar, however many lines it wraps into
    if (top) root.style.setProperty('--top', `${top.offsetTop + top.offsetHeight + 8}px`);
    // …and above the dock, which grows with the open tab
    if (dock) root.style.setProperty('--dock', `${root.clientHeight - dock.offsetTop + 8}px`);
    const r = canvas.getBoundingClientRect();
    renderer.resize(r.width, r.height);
    cam.resize(r.width, r.height);
  };
  const ro = new ResizeObserver(fit);
  ro.observe(canvas);
  if (top) ro.observe(top);
  if (dock) ro.observe(dock);
  fit();
  frameIsland();

  /* ---- cinema mode and music (Update 3, phase G) --------------------------------------- */

  const music = new Music();
  // Sounds around and for events (Update 4, phase E), off until the player turns them on
  const sounds = new Sounds();
  renderer.effects.sounds = sounds;
  // The newest invention on every village sign, «First cart!» signs (Update 5, phase E)
  renderer.inventionIcons = Object.fromEntries(Object.entries(S.inventions).map(([k, i]) => [k, i.icon]));
  renderer.firstLabel = (w) => {
    const f = S.inventions[w]?.first;
    return f ? S.banners.firstSign.replace('{f}', f) : null;
  };
  const cinemaView = $('[data-cinema-view]')!;
  const describe = (e: Parameters<Panels['text']>[0]) => {
    const tmp = document.createElement('span');
    tmp.innerHTML = panels.text(e);
    return tmp.textContent ?? '';
  };
  const cinema = new Cinema(
    sim,
    cam,
    cinemaView,
    { ...(S.cinema as Omit<CinemaStrings, 'peoples' | 'jobs' | 'buildings'>), peoples: S.peoples, jobs: S.jobs, buildings: S.buildings },
    describe,
    music,
    (k) => S.ages?.[k] ?? k,
    (n) => (S.book ? chapterLabel(sim, n, S.book, S.peoples) : null),
  );
  // Invention banners top centre (Update 5, phase E): all, only ages or off, remembered in this browser
  const realmBox = $('[data-realm-bar]');
  if (realmBox)
    realmBar = new RealmBar(realmBox, () => sim, S.realmBar, (id) => {
      panels.selectVillage(id);
      panels.showVillage(id);
    });
  banners = new Banners(root, sim, S.banners, S.inventions, S.peoples, S.ages ?? {}, (id) => panels.jump(id), () => cinema.active || root.classList.contains('is-saga'));
  try {
    const m = localStorage.getItem(BANNER_KEY);
    if (m === 'ages' || m === 'off') banners.mode = m;
  } catch {
    // no storage: all
  }
  const bannerSelect = $<HTMLSelectElement>('[data-banner-mode]');
  if (bannerSelect) bannerSelect.value = banners.mode;
  // The banners sit just below the top bar, however high it wraps
  const topBar = $('.ti__top');
  if (topBar) {
    const place = () => root.style.setProperty('--ti-top-h', `${topBar.offsetTop + topBar.offsetHeight}px`);
    new ResizeObserver(place).observe(topBar);
    place();
  }
  let musicOn = false;
  let musicTouched = false;
  let moodAt = 0;
  const musicBox = $<HTMLInputElement>('[data-music]');
  const toggleCinema = () => {
    if (cinema.active) {
      cinema.stop();
      if (!musicOn) music.setMood(null);
      return;
    }
    // The first time the cinema brings the music along
    if (!musicTouched && musicBox) {
      musicOn = true;
      musicBox.checked = true;
    }
    if (!musicOn) music.setMood(null);
    controls.toggleWindow(null);
    cinema.start();
    if (!musicOn) music.setMood(null);
  };
  stopCinema = () => {
    if (cinema.active) toggleCinema();
  };
  // Esc, K or a click on the picture ends it
  cinemaView.addEventListener('click', () => toggleCinema(), { signal: ac.signal });
  window.addEventListener(
    'keydown',
    (e) => {
      if (cinema.active && e.key === 'Escape') toggleCinema();
    },
    { signal: ac.signal },
  );
  root.addEventListener(
    'change',
    (e) => {
      const t = e.target as HTMLInputElement;
      if (t.matches('[data-music]')) {
        musicOn = t.checked;
        musicTouched = true;
        if (musicOn) music.start();
        music.setMood(musicOn ? (cinema.active ? (music.mood ?? 'peace') : Cinema.worldMood(sim)) : null);
      } else if (t.matches('[data-sound]')) {
        if (t.checked) sounds.start();
        else sounds.stop();
      } else if (t.matches('[data-banner-mode]') && banners) {
        banners.mode = (t as unknown as HTMLSelectElement).value as BannerMode;
        try {
          localStorage.setItem(BANNER_KEY, banners.mode);
        } catch {
          // no storage
        }
      } else if (t.matches('[data-cine-clean]')) {
        cinema.clean = t.checked;
        cinemaView.classList.toggle('is-clean', t.checked);
      }
    },
    { signal: ac.signal },
  );
  root.addEventListener(
    'input',
    (e) => {
      const t = e.target as HTMLInputElement;
      if (t.matches('[data-volume]')) {
        music.setVolume(Number(t.value));
        sounds.setVolume(Number(t.value));
      }
    },
    { signal: ac.signal },
  );

  let raf = 0;
  let last = performance.now();
  const frame = (now: number) => {
    const dt = (now - last) / 1000;
    last = now;
    // Cinema mode (Update 3): the director moves the camera, slow motion at climaxes
    const scale = cinema.update(now, dt);
    card?.update(dt);
    if (now - moodAt > 1000) {
      renderSaga();
      renderStory();
      bookView?.render();
    }
    sim.advance(dt * scale);
    banners?.update(now);
    if (now - realmAt > 500) {
      realmAt = now;
      realmBar?.update();
    }
    if (now - moodAt > 1000) {
      moodAt = now;
      if (!cinema.active) music.setMood(musicOn ? Cinema.worldMood(sim) : null);
    }
    panels.update(now);
    renderer.flush();
    renderer.selectedVillage = panels.selectedVillage;
    renderer.selectedBuilding = panels.selectedBuilding;
    renderer.draw(cam, sim, controls.brush(), panels.selected);
    controls.renderClock();
    controls.renderPopulation();
    controls.renderTip();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  root.classList.add('is-ready');
  // Local development only: lets tests fast-forward the island from the console
  if (import.meta.env.DEV)
    (window as unknown as { tinyIsland: unknown }).tinyIsland = { sim, cam, panels, world, renderer, cinema, music, sounds, save: () => save(sim, world), load: () => load(sim, world) };

  return () => {
    store();
    music.stop();
    sounds.dispose();
    cancelAnimationFrame(raf);
    window.clearInterval(autosave);
    ac.abort();
    ro.disconnect();
    controls.destroy();
    panels.destroy();
    editor.destroy();
  };
}
