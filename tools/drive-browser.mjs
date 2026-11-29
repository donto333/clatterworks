// Drives the game in headless Chrome over the DevTools protocol, with nothing to install: it
// serves game/ with serve.ts, opens a page, reports every console error and uncaught exception,
// and can run a play-test script (mouse, keys, evaluated expressions) and take screenshots.
//
//   node tools/drive-browser.mjs --query "?shot=flight" --out screenshots/1-flight.jpg
//   node tools/drive-browser.mjs --script tools/playtest-build.mjs
//
// Flags: --file to open game/index.html from disk (file://) instead of through the server;
// --query <text> the page's query string; --out <file.png|.jpg> a screenshot to write;
// --wait <ms> to let the page run first (default 600); --eval <js> an expression to print;
// --script <file> a module whose default export is `async (page) => {}`; --quality <1-100> for
// JPEG; --width / --height the window size (default 1280 by 800); --chrome <path>.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};

/** --file opens game/index.html straight from disk (file://), as a double-click does, with no server. */
const fileMode = args.includes('--file');
const gameFileUrl = pathToFileURL(join(repo, 'game')).href + '/';
const width = Number(flag('width', 1280));
const height = Number(flag('height', 800));
const servePort = Number(flag('port', 8137));
const debugPort = servePort + 1;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function findChrome() {
  const candidates = [
    flag('chrome', ''),
    process.env.CHROME_PATH ?? '',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  const found = candidates.find((path) => path !== '' && existsSync(path));
  if (found === undefined) throw new Error('No Chrome found: pass --chrome <path>');
  return found;
}

async function waitForJson(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch {
      // Not up yet.
    }
    await sleep(150);
  }
  throw new Error(`No answer from ${url}`);
}

/** A DevTools protocol session over one WebSocket: send(method, params) answers the result. */
function openSession(socketUrl) {
  return new Promise((ready, fail) => {
    const socket = new WebSocket(socketUrl);
    const waiting = new Map();
    const listeners = [];
    let nextId = 1;
    socket.addEventListener('open', () => {
      ready({
        send(method, params = {}) {
          const id = nextId;
          nextId += 1;
          socket.send(JSON.stringify({ id, method, params }));
          return new Promise((done, refuse) => waiting.set(id, { done, refuse }));
        },
        on(listener) {
          listeners.push(listener);
        },
        close() {
          socket.close();
        },
      });
    });
    socket.addEventListener('error', () => fail(new Error('DevTools socket failed')));
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined && waiting.has(message.id)) {
        const { done, refuse } = waiting.get(message.id);
        waiting.delete(message.id);
        if (message.error) refuse(new Error(message.error.message));
        else done(message.result);
      } else if (message.method) {
        for (const listener of listeners) listener(message.method, message.params);
      }
    });
  });
}

const server = spawn(process.execPath, [join(repo, 'serve.ts'), '--port', String(servePort)], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'clatterworks-chrome-'));
const chrome = spawn(findChrome(), [
  '--headless=new',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profile}`,
  `--window-size=${width},${height}`,
  '--hide-scrollbars',
  '--mute-audio',
  '--no-first-run',
  '--force-device-scale-factor=1',
  'about:blank',
], { stdio: 'ignore' });

let failures = 0;
try {
  const targets = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
  const session = await openSession(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  session.on((method, params) => {
    if (method === 'Runtime.exceptionThrown') {
      failures += 1;
      const details = params.exceptionDetails;
      console.error(`EXCEPTION: ${details.exception?.description ?? details.text} (${details.url ?? ''}:${details.lineNumber})`);
    } else if (method === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'warning')) {
      failures += params.type === 'error' ? 1 : 0;
      console.error(`CONSOLE ${params.type}: ${params.args.map((a) => a.value ?? a.description).join(' ')}`);
    } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      failures += 1;
      console.error(`LOG error: ${params.entry.text} ${params.entry.url ?? ''}`);
    } else if (method === 'Network.requestWillBeSent' && !params.request.url.startsWith(`http://127.0.0.1:${servePort}/`) && !params.request.url.startsWith('data:') && !(fileMode && params.request.url.startsWith(gameFileUrl))) {
      failures += 1;
      console.error(`NETWORK: the page asked for ${params.request.url}`);
    }
  });
  await session.send('Runtime.enable');
  await session.send('Log.enable');
  await session.send('Network.enable');
  await session.send('Page.enable');
  await session.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const page = {
    sleep,
    async open(query = '') {
      const url = fileMode ? `${gameFileUrl}index.html${query}` : `http://127.0.0.1:${servePort}/${query}`;
      await session.send('Page.navigate', { url });
      await sleep(Number(flag('wait', 600)));
    },
    /** Evaluate an expression in the page and answer its JSON value. */
    async evaluate(expression) {
      const result = await session.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    },
    async mouse(type, x, y, button = 'left') {
      await session.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : button, buttons: type === 'mouseReleased' ? 0 : button === 'left' ? 1 : 2, clickCount: 1 });
    },
    async drag(x1, y1, x2, y2, button = 'left') {
      await page.mouse('mouseMoved', x1, y1);
      await page.mouse('mousePressed', x1, y1, button);
      for (let i = 1; i <= 6; i += 1) {
        await session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + ((x2 - x1) * i) / 6, y: y1 + ((y2 - y1) * i) / 6, button, buttons: button === 'left' ? 1 : 2 });
      }
      await page.mouse('mouseReleased', x2, y2, button);
    },
    async click(x, y, button = 'left') {
      await page.mouse('mouseMoved', x, y);
      await page.mouse('mousePressed', x, y, button);
      await page.mouse('mouseReleased', x, y, button);
    },
    async key(type, key) {
      const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
      await session.send('Input.dispatchKeyEvent', { type, key, code, text: type === 'keyDown' && key.length === 1 ? key : undefined });
    },
    async press(key) {
      await page.key('keyDown', key);
      await page.key('keyUp', key);
    },
    async screenshot(file) {
      const jpeg = /\.jpe?g$/i.test(file);
      const shot = await session.send('Page.captureScreenshot', jpeg ? { format: 'jpeg', quality: Number(flag('quality', 88)) } : { format: 'png' });
      const bytes = Buffer.from(shot.data, 'base64');
      writeFileSync(resolve(file), bytes);
      console.log(`wrote ${file} (${bytes.length} bytes)`);
    },
  };

  const script = flag('script', '');
  if (script !== '') {
    const module = await import(pathToFileURL(resolve(script)).href);
    await module.default(page);
  } else {
    await page.open(flag('query', ''));
    const expression = flag('eval', '');
    if (expression !== '') console.log(JSON.stringify(await page.evaluate(expression), null, 1));
    const out = flag('out', '');
    if (out !== '') await page.screenshot(out);
  }
  session.close();
} finally {
  chrome.kill();
  server.kill();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // Chrome may still hold its profile for a moment; the temp directory is harmless.
  }
}
if (failures > 0) {
  console.error(`${failures} page error(s)`);
  process.exitCode = 1;
}
