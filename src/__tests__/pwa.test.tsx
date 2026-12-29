import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallAppBanner } from '../components/pwa/InstallAppBanner';
import {
  PwaInstallProvider,
  type BeforeInstallPromptEvent,
} from '../context/PwaInstallContext';
import { registerServiceWorker } from '../services/pwa/registerSw';
import { claimVersionReload } from '../services/pwa/reloadOnNewVersion';
import type { WorkerMessage } from '../services/pwa/workerMessages';

describe('PWA manifest, raster PNG icons & install banner', () => {
  it('provides a valid GitHub-Pages-safe web app manifest', () => {
    const manifestPath = path.resolve(
      process.cwd(),
      'public/manifest.webmanifest',
    );
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./#/live');
    expect(manifest.scope).toBe('./');
    expect(manifest.lang).toBe('de');

    const icons: { src: string; sizes: string; type: string; purpose: string }[] =
      manifest.icons;
    expect(
      icons.some(
        (i) =>
          i.sizes === '192x192' &&
          i.type === 'image/png' &&
          i.src.includes('?v=2'),
      ),
    ).toBe(true);
    expect(
      icons.some(
        (i) =>
          i.sizes === '512x512' &&
          i.purpose === 'any' &&
          i.src.includes('?v=2'),
      ),
    ).toBe(true);
    expect(
      icons.some(
        (i) =>
          i.sizes === '512x512' &&
          i.purpose === 'maskable' &&
          i.src.includes('?v=2'),
      ),
    ).toBe(true);
    expect(manifest.shortcuts.length).toBeGreaterThanOrEqual(3);
    expect(
      manifest.shortcuts.some(
        (s: { name: string; icons: { src: string }[] }) =>
          s.name === 'Feedback & More' && s.icons[0]?.src.includes('?v=2'),
      ),
    ).toBe(true);
  });

  it('ships valid opaque RGB PNG files with exact dimensions for all icon sizes', () => {
    const expectedPngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const specs = [
      { file: 'icon-192.png', width: 192, height: 192 },
      { file: 'icon-512.png', width: 512, height: 512 },
      { file: 'icon-maskable-512.png', width: 512, height: 512 },
      { file: 'apple-touch-icon-180.png', width: 180, height: 180 },
    ];

    for (const spec of specs) {
      const fullPath = path.resolve(process.cwd(), 'public/icons', spec.file);
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.length).toBeGreaterThan(500);
      expect(buf.subarray(0, 8).equals(expectedPngMagic)).toBe(true);
      // IHDR width/height/colorType (2 = opaque RGB so iOS never turns alpha black)
      expect(buf.readUInt32BE(16)).toBe(spec.width);
      expect(buf.readUInt32BE(20)).toBe(spec.height);
      expect(buf[25]).toBe(2);
    }
  });

  it('shows InstallAppBanner on beforeinstallprompt and calls prompt()', async () => {
    render(
      <PwaInstallProvider>
        <InstallAppBanner />
      </PwaInstallProvider>,
    );

    expect(
      screen.queryByText(/Als App installieren/i),
    ).not.toBeInTheDocument();

    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt') as BeforeInstallPromptEvent;
    Object.defineProperty(event, 'platforms', { value: ['web'] });
    Object.defineProperty(event, 'prompt', { value: promptSpy });
    Object.defineProperty(event, 'userChoice', {
      value: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
    });

    act(() => {
      window.dispatchEvent(event);
    });

    expect(
      screen.getByText(/Als App installieren/i),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Installieren/i }));

    expect(promptSpy).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByText(/Als App installieren/i),
    ).not.toBeInTheDocument();
  });
});

const SCOPE = 'https://example.org/bvm-liga/';
const at = (relPath: string) => new URL(relPath, SCOPE).href;
const urlOf = (key: string | { url: string }) =>
  typeof key === 'string' ? key : key.url;

type Handler = (event: Record<string, unknown>) => void;

/**
 * Runs `public/sw.js` with a web server and a browser storage in memory. The
 * browser test `offline-and-refresh.spec.ts` checks the same file for real.
 */
function startWorker() {
  /** Files on the web server. No answer at all: a promise that never ends. */
  const server = new Map<string, unknown>([
    ['./assets/app-new.js', 'new app'],
    ['./assets/live-new.js', 'new live page'],
    ['./logos/club.png', 'logo'],
    ['./data/club-config.json', '{}'],
    [
      './data/seasons.json',
      '[{"id":"2025-26","status":"archived"},{"id":"2026-27","status":"active"}]',
    ],
    ['./data/2026-27/ties.json', 'ties'],
  ]);
  const state = { isOffline: false, isStorageFull: false };
  const fetchFile = vi.fn(async (key: string | { url: string }) => {
    if (state.isOffline) throw new TypeError('Failed to fetch');
    const relPath = urlOf(key).split('?')[0]!.replace(SCOPE, './');
    const content = await server.get(relPath);
    if (content instanceof Response) return content;
    return content === undefined
      ? new Response('', { status: 404 })
      : new Response(String(content));
  });

  const stores = new Map<string, Map<string, Response>>();
  const openStore = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    const put = async (key: string | { url: string }, response: Response) => {
      if (state.isStorageFull) throw new Error('QuotaExceededError');
      store.set(urlOf(key), response);
    };
    return {
      put,
      match: async (key: string | { url: string }) =>
        store.get(urlOf(key))?.clone(),
      add: async (key: string | { url: string }) => {
        const response = await fetchFile(key);
        if (!response.ok) throw new TypeError('Request failed');
        await put(key, response);
      },
    };
  };
  const caches = {
    open: openStore,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (key: string | { url: string }) => {
      for (const store of stores.values()) {
        const response = store.get(urlOf(key));
        if (response) return response.clone();
      }
      return undefined;
    },
  };

  const messages: WorkerMessage[] = [];
  const handlers = new Map<string, Handler>();
  const skipWaiting = vi.fn();
  const self = {
    registration: { scope: SCOPE },
    addEventListener: (type: string, handler: Handler) =>
      handlers.set(type, handler),
    skipWaiting,
    clients: {
      claim: async () => undefined,
      matchAll: async () => [
        { postMessage: (message: WorkerMessage) => messages.push(message) },
      ],
    },
  };

  // The build fills the same places (`serviceWorkerPrecache` in vite.config.ts)
  const source = fs
    .readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
    .replace('__BUILD_ID__', 'new')
    .replace(
      '/* __BUILD_ASSETS__ */',
      '"./assets/app-new.js", "./assets/live-new.js"',
    )
    .replace('/* __CLUB_LOGOS__ */', '"./logos/club.png"')
    .replace('__PAGE_HTML__', 'page of the new build');
  new Function('self', 'caches', 'fetch', source)(self, caches, fetchFile);

  const runEvent = async (type: 'install' | 'activate') => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.get(type)!({
      waitUntil: (promise: Promise<unknown>) => {
        work = promise;
      },
    });
    await work;
  };
  /** `undefined` when the worker leaves the request to the browser. */
  const ask = (
    relPath: string,
    options: { mode?: string; method?: string; destination?: string } = {},
  ) => {
    let answer: Promise<Response> | undefined;
    handlers.get('fetch')!({
      request: { url: at(relPath), method: 'GET', mode: 'cors', ...options },
      respondWith: (response: Promise<Response>) => {
        answer = response;
      },
      waitUntil: (work: Promise<unknown>) => void work.catch(() => undefined),
    });
    return answer?.then((response) => response.text());
  };

  return {
    server,
    state,
    stores,
    openStore,
    messages,
    skipWaiting,
    install: () => runEvent('install'),
    activate: () => runEvent('activate'),
    ask,
  };
}

const NO_ANSWER = new Promise<never>(() => undefined);

describe('Service worker: a new version', () => {
  it('stores the app, the data of the active season and the logos', async () => {
    const worker = startWorker();
    await worker.install();
    worker.state.isOffline = true;
    expect(await worker.ask('./', { mode: 'navigate' })).toBe(
      'page of the new build',
    );
    expect(await worker.ask('./assets/live-new.js')).toBe('new live page');
    expect(await worker.ask('./data/2026-27/ties.json')).toBe('ties');
    expect(await worker.ask('./logos/club.png')).toBe('logo');
    expect(worker.skipWaiting).toHaveBeenCalledOnce();
  });

  it('is not used when one of its files is missing', async () => {
    const worker = startWorker();
    worker.server.delete('./assets/live-new.js');
    await expect(worker.install()).rejects.toThrow();
    expect(worker.skipWaiting).not.toHaveBeenCalled();
    expect(worker.stores.has('bvm-liga-/bvm-liga/-build-new')).toBe(false);
  });

  it('is used when only a logo or a data file is missing', async () => {
    const worker = startWorker();
    worker.server.delete('./logos/club.png');
    worker.server.delete('./data/seasons.json');
    await worker.install();
    expect(worker.skipWaiting).toHaveBeenCalledOnce();
  });

  it('deletes its own old storage and leaves the storage of other pages', async () => {
    const worker = startWorker();
    // Storage of an older version of the main page. Only the main page itself deletes it.
    const oldMainPage = ['bvm-liga-shell-v24', 'bvm-liga-data-v7'];
    const isMainPage = 'bvm-ballw-'.startsWith('bvm-liga-');
    for (const name of [
      ...oldMainPage,
      'bvm-liga-/bvm-liga/-build-old',
      'bvm-liga-/bvm-liga/-build-before',
      'bvm-liga-/bvm-liga-test/-build-1',
      'another-app-v1',
    ]) {
      await worker.openStore(name);
    }
    await worker.install();
    await worker.activate();
    expect([...worker.stores.keys()]).toEqual([
      ...(isMainPage ? [] : oldMainPage),
      'bvm-liga-/bvm-liga/-build-before',
      'bvm-liga-/bvm-liga-test/-build-1',
      'another-app-v1',
      'bvm-liga-/bvm-liga/-build-new',
      'bvm-liga-/bvm-liga/-data-v8',
    ]);
  });

  it('still has the files for a window with the version before', async () => {
    const worker = startWorker();
    const before = await worker.openStore('bvm-liga-/bvm-liga/-build-before');
    await before.put(at('./assets/live-old.js'), new Response('old live page'));
    await worker.install();
    await worker.activate();
    expect(await worker.ask('./assets/live-old.js')).toBe('old live page');
  });

  it('loads itself when a page asks for a script that no longer exists', async () => {
    const worker = startWorker();
    await worker.install();
    const script = await worker.ask('./assets/gone.js', {
      destination: 'script',
    });

    const reload = vi.fn();
    const AsyncFunction = (async () => undefined).constructor as new (
      ...args: string[]
    ) => (location: { reload: () => void }) => Promise<void>;
    const runInPage = () => new AsyncFunction('location', script!)({ reload });
    void runInPage();
    expect(reload).toHaveBeenCalledOnce();

    // The file is still not there: the page must not load again and again
    await expect(runInPage()).rejects.toThrow('Script file not found');
    expect(claimVersionReload()).toBe(false);
    expect(reload).toHaveBeenCalledOnce();

    expect(
      await worker.ask('./assets/gone.css', { destination: 'style' }),
    ).toBe('');
  });

  it('tells the open pages which files it has', async () => {
    const worker = startWorker();
    await worker.install();
    await worker.activate();
    expect(worker.messages).toEqual([
      {
        type: 'NEW_VERSION',
        files: ['./assets/app-new.js', './assets/live-new.js'],
      },
    ]);
  });
});

describe('Service worker: weak network', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const startInstalledWorker = async () => {
    const worker = startWorker();
    await worker.install();
    return worker;
  };
  /** Time in ms until the worker answers. */
  const measure = async (answer: Promise<unknown> | undefined) => {
    const start = Date.now();
    let end = Infinity;
    void answer?.then(() => {
      end = Date.now();
    });
    await vi.advanceTimersByTimeAsync(10_000);
    return end - start;
  };

  it('takes the new file when the server is fast enough', async () => {
    const worker = await startInstalledWorker();
    worker.server.set('./data/2026-27/ties.json', 'new ties');
    expect(await worker.ask('./data/2026-27/ties.json')).toBe('new ties');
    expect(worker.messages).toEqual([]);
  });

  it('takes the stored file after 6 seconds and tells the page', async () => {
    const worker = await startInstalledWorker();
    worker.server.set('./data/2026-27/ties.json', NO_ANSWER);
    const answer = worker.ask('./data/2026-27/ties.json');
    expect(await measure(answer)).toBe(6000);
    expect(await answer).toBe('ties');
    expect(worker.messages).toEqual([{ type: 'STORED_DATA' }]);
  });

  it('waits only once for files that the app loads one after another', async () => {
    const worker = await startInstalledWorker();
    for (const name of ['./', './data/seasons.json', './data/2026-27/ties.json']) {
      worker.server.set(name, NO_ANSWER);
    }
    const start = Date.now();
    const chain = worker
      .ask('./', { mode: 'navigate' })!
      .then(() => worker.ask('./data/seasons.json'))
      .then(() => worker.ask('./data/2026-27/ties.json'))
      .then(() => Date.now() - start);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await chain).toBeLessThan(4100);

    // Some time later the network gets a new chance
    expect(await measure(worker.ask('./data/seasons.json'))).toBe(6000);
  });

  it('counts the time for the page and its data together', async () => {
    const worker = await startInstalledWorker();
    const after = (ms: number, content: string) =>
      new Promise((resolve) => setTimeout(() => resolve(content), ms));
    worker.server.set('./', after(3500, 'page of the new build'));
    const start = Date.now();
    const chain = worker
      .ask('./', { mode: 'navigate' })!
      .then(() => {
        worker.server.set('./data/seasons.json', after(5500, '[]'));
        return worker.ask('./data/seasons.json');
      })
      .then(() => {
        worker.server.set('./data/2026-27/ties.json', after(5500, 'new ties'));
        return worker.ask('./data/2026-27/ties.json');
      })
      .then((ties) => ({ ties, time: Date.now() - start }));
    await vi.advanceTimersByTimeAsync(20_000);
    const { ties, time } = await chain;
    expect(ties).toBe('ties');
    expect(time).toBeLessThan(6100);
  });

  it('is ready for use without internet although one logo never arrives', async () => {
    const worker = startWorker();
    worker.server.set('./logos/club.png', NO_ANSWER);
    const installation = worker.install();
    await vi.advanceTimersByTimeAsync(10_000);
    await installation;
    expect(worker.skipWaiting).toHaveBeenCalledOnce();
    worker.state.isOffline = true;
    expect(await worker.ask('./data/2026-27/ties.json')).toBe('ties');
  });

  it('keeps a late answer for the next time', async () => {
    const worker = await startInstalledWorker();
    worker.server.set(
      './data/2026-27/ties.json',
      new Promise((resolve) => setTimeout(() => resolve('late ties'), 8000)),
    );
    const answer = worker.ask('./data/2026-27/ties.json');
    await vi.advanceTimersByTimeAsync(9000);
    expect(await answer).toBe('ties');
    worker.state.isOffline = true;
    expect(await worker.ask('./data/2026-27/ties.json')).toBe('late ties');
  });

  it('takes the stored file when the server reports an error', async () => {
    const worker = await startInstalledWorker();
    worker.server.set(
      './data/2026-27/ties.json',
      new Response('broken', { status: 500 }),
    );
    expect(await worker.ask('./data/2026-27/ties.json')).toBe('ties');
  });

  it('finds the stored file for an address with a query string', async () => {
    const worker = await startInstalledWorker();
    worker.state.isOffline = true;
    expect(await worker.ask('./data/2026-27/ties.json?t=123')).toBe('ties');
  });

  it('says that a file is not there when nothing is stored', async () => {
    const worker = await startInstalledWorker();
    worker.state.isOffline = true;
    expect(await worker.ask('./docs/help.webp')).toContain('Offline');
  });

  it('gives the answer of the server when the phone has no free storage', async () => {
    const worker = await startInstalledWorker();
    worker.state.isStorageFull = true;
    worker.server.set('./data/2026-27/ties.json', 'new ties');
    worker.server.set('./docs/help.webp', 'picture');
    expect(await worker.ask('./data/2026-27/ties.json')).toBe('new ties');
    expect(await worker.ask('./docs/help.webp')).toBe('picture');
  });

  it('leaves everything else to the browser', async () => {
    const worker = await startInstalledWorker();
    // A picture in its own tab and an old link without "#"
    expect(worker.ask('./docs/help.webp', { mode: 'navigate' })).toBeUndefined();
    expect(worker.ask('./spielplan', { mode: 'navigate' })).toBeUndefined();
    expect(worker.ask('./data/x.json', { method: 'POST' })).toBeUndefined();
    expect(worker.ask('https://firestore.example/x.json')).toBeUndefined();
  });
});

describe('Service worker: a release after the last visit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The device has the version before. The server has a release with one new script. */
  const startBeforeRelease = async () => {
    const worker = startWorker();
    await worker.install();
    worker.server.set('./', '<p>page of the "release"</p>');
    worker.server.set(
      './sw.js',
      `const BUILD_ASSETS = ["./assets/app-release.js", "./assets/live-new.js"];
      const PAGE_HTML = "<p>page of the \\"release\\"</p>";`,
    );
    worker.server.set('./assets/app-release.js', 'app of the release');
    return worker;
  };
  const openPage = async (worker: ReturnType<typeof startWorker>) => {
    const page = worker.ask('./', { mode: 'navigate' });
    await vi.advanceTimersByTimeAsync(4000);
    return page;
  };

  it('opens the release when all its files are on the device', async () => {
    const worker = await startBeforeRelease();
    expect(await openPage(worker)).toBe('<p>page of the "release"</p>');
    worker.state.isOffline = true;
    expect(await worker.ask('./assets/app-release.js')).toBe('app of the release');
  });

  it.each([
    ['does not arrive', NO_ANSWER],
    ['is broken', new Response('', { status: 503 })],
    ['stops in the middle', new Response(new ReadableStream())],
  ])('opens the version before when a script %s', async (_, answer) => {
    const worker = await startBeforeRelease();
    worker.server.set('./assets/app-release.js', answer);
    expect(await openPage(worker)).toBe('page of the new build');
  });

  it('opens the version before while the server has only a part of the release', async () => {
    const worker = await startBeforeRelease();
    worker.server.set('./sw.js', 'const BUILD_ASSETS = ["./assets/live-new.js"];');
    expect(await openPage(worker)).toBe('page of the new build');
  });

  it('opens the release also when the phone has no free storage', async () => {
    const worker = await startBeforeRelease();
    worker.state.isStorageFull = true;
    expect(await openPage(worker)).toBe('<p>page of the "release"</p>');
  });
});

describe('A page and its new version', () => {
  const update = vi.fn(async () => undefined);
  let serviceWorker = new EventTarget();
  const sendNewVersion = (...files: string[]) =>
    serviceWorker.dispatchEvent(
      new MessageEvent('message', { data: { type: 'NEW_VERSION', files } }),
    );
  const getHints = () => screen.queryAllByText('Neue Version verfügbar');

  beforeEach(() => {
    update.mockClear();
    serviceWorker = Object.assign(new EventTarget(), {
      register: async () => ({ update }),
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: serviceWorker,
      configurable: true,
    });
    vi.stubEnv('PROD', true);
    registerServiceWorker();
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('looks for a new version when a person comes back to the app', async () => {
    window.dispatchEvent(new Event('load'));
    await Promise.resolve();
    expect(update).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(update).toHaveBeenCalled();
  });

  it('shows a message in a page of the old version, and only once', () => {
    sendNewVersion('./assets/app-new.js');
    sendNewVersion('./assets/app-newer.js');
    expect(getHints()).toHaveLength(1);
  });

  it('shows no message when the page has the new version already', () => {
    // In this test the script of the page is the file registerSw.ts itself
    sendNewVersion('./assets/app-new.js', './assets/registerSw.ts');
    expect(getHints()).toHaveLength(0);
  });

  it('lets the person decide when to load the new version', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    const user = userEvent.setup();

    sendNewVersion('./assets/app-new.js');
    await user.click(screen.getByRole('button', { name: 'Später' }));
    expect(getHints()).toHaveLength(0);
    expect(reload).not.toHaveBeenCalled();

    sendNewVersion('./assets/app-newer.js');
    await user.click(screen.getByRole('button', { name: 'Jetzt laden' }));
    expect(reload).toHaveBeenCalledOnce();
  });
});
