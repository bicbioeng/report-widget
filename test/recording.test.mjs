// Recording belongs to the open form: nothing starts late, nothing is lost, nothing lands in the next report.
// Runs against dist (npm run build first, as in CI) with a small DOM and a stand-in microphone.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { createKidsTransport } from '../src/adapters/kids.js';

const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://kids.example/', pretendToBeVisual: true });
const { window } = dom;
window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
Object.assign(window, { fetch: async () => new Response('{}'), isSecureContext: true });
class Observer { observe() {} unobserve() {} disconnect() {} }
Object.assign(window, { ResizeObserver: Observer, IntersectionObserver: Observer });
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'SVGElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'MutationObserver', 'ShadowRoot', 'location']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? window : window[k], configurable: true, writable: true });
}
URL.createObjectURL = () => 'blob:x';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { FeedbackModal, ReportProvider, useMediaRecorder } = require('../dist/index.cjs');

// ── A stand-in microphone and recorder ──────────────────────────────────────
let mics; // every stream handed out: { stopped }
let recorders;
let ask; // what getUserMedia answers
const stream = () => { const s = { stopped: false, getTracks: () => [{ stop() { s.stopped = true; } }], getVideoTracks: () => [{}] }; mics.push(s); return s; };
class Recorder {
  static isTypeSupported() { return true; }
  constructor(s, o) { Object.assign(this, { state: 'inactive', mimeType: o.mimeType, stream: s }); recorders.push(this); }
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; }
  /** The browser hands over the audio after stop(), in its own time. */
  finish(text) { this.ondataavailable?.({ data: new Blob([text]) }); this.onstop?.(); }
}
globalThis.MediaRecorder = window.MediaRecorder = Recorder;
const speech = [];
window.SpeechRecognition = class { start() { speech.push('start'); } stop() {} };
Object.defineProperty(window.navigator, 'mediaDevices', { value: { getUserMedia: () => ask(), getDisplayMedia: () => ask() } });

const roots = [];
let transport;
beforeEach(async () => {
  for (const r of roots.splice(0)) await act(async () => r.unmount());
  mics = []; recorders = []; speech.length = 0;
  ask = async () => stream();
  const sent = [];
  transport = {
    sent,
    answers: [],
    fetchFeedbackConfig: async () => ({ transcription: { available: true } }),
    fetchMyFeedback: async () => ({ items: [] }),
    transcribeAudio: (blob, opts) => { sent.push({ blob, ...opts }); return new Promise((resolve, reject) => transport.answers.push({ resolve, reject })); },
    submitFeedback: async () => ({ id: 1, ticketKey: 'KIDS-1' }),
    uploadFeedbackFile: async () => ({}),
    finalizeFeedback: async () => ({}),
  };
});
after(async () => { for (const r of roots) await act(async () => r.unmount()); window.close(); });

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
async function mount(liveCaptions = false) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  roots.push(root);
  const show = (open) => act(async () => root.render(React.createElement(
    ReportProvider, { config: { transport, liveCaptions } },
    React.createElement(FeedbackModal, { open, onClose() {}, hidden: false, setHidden() {}, prefill: open ? { noAutoShot: true, summary: 'Broken table' } : undefined }),
  )));
  await show(true);
  await settle();
  return { show };
}
const text = () => document.body.textContent;
const button = (name) => [...document.querySelectorAll('button, [role=tab]')].find((b) => b.textContent.trim().match(name));
const click = (name) => act(async () => { const b = button(name); assert.ok(b, `no button ${name} in: ${text()}`); b.click(); await new Promise((r) => setTimeout(r, 5)); });
const off = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true';
const describe = /Describe it by voice/;

async function failedRecording() {
  const m = await mount();
  await click(describe);
  await click(/^Stop/);
  await act(async () => recorders[0].finish('first'));
  await act(async () => transport.answers[0].reject(new Error('The credits are used up.')));
  assert.match(text(), /credits are used up/);
  return m;
}

test('a refused "Record again" keeps the earlier recording, with Try again and Download', async () => {
  await failedRecording();
  ask = async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); };
  await click(/Record again/);
  assert.match(text(), /Microphone access was denied/);
  assert.match(text(), /credits are used up/);
  assert.ok(button(/Download recording/));
  await click(/Try again/);
  assert.equal(transport.sent[1].blob, transport.sent[0].blob);
});

test('a new recording that comes out well replaces the earlier one', async () => {
  await failedRecording();
  await click(/Record again/);
  await click(/^Stop/);
  await act(async () => recorders[1].finish('second'));
  assert.equal(await transport.sent[1].blob.text(), 'second');
  assert.doesNotMatch(text(), /credits are used up/);
});

test('a permission granted after closing starts nothing', async () => {
  let grant;
  ask = () => new Promise((r) => { grant = () => r(stream()); });
  const { show } = await mount();
  await click(describe);
  await show(false);
  await act(async () => grant());
  await settle();
  assert.equal(recorders.length, 0);
  assert.equal(mics[0].stopped, true);
});

test('closing turns the microphone off', async () => {
  const { show } = await mount();
  await click(describe);
  await show(false);
  assert.equal(mics[0].stopped, true);
  await act(async () => recorders[0].finish('first'));
  assert.equal(transport.sent.length, 0);
});

test('a permission granted after the recorder is gone starts nothing', async () => {
  let grant;
  let rec;
  ask = () => new Promise((r) => { grant = () => r(stream()); });
  const Hook = () => { rec = useMediaRecorder(); return null; };
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(React.createElement(Hook)));
  await act(async () => { rec.start(); });
  await act(async () => root.unmount());
  await act(async () => grant());
  await settle();
  assert.equal(recorders.length, 0);
  assert.equal(mics[0].stopped, true);
});

test('closing drops the voice recording and its upload; the next report starts empty', async () => {
  const { show } = await mount();
  await click(describe);
  await click(/^Stop/);
  await act(async () => recorders[0].finish('first'));
  assert.equal(transport.sent[0].signal.aborted, false);
  await show(false);
  assert.equal(transport.sent[0].signal.aborted, true);
  await show(true);
  await act(async () => transport.answers[0].resolve({ text: 'late words' }));
  await settle();
  assert.ok(![...document.querySelectorAll('textarea')].some((t) => t.value.includes('late words')));
});

test('closing stops the screen recording, and its late result never lands in the next report', async () => {
  const { show } = await mount();
  await click(/Record screen/);
  assert.equal(recorders.length, 1);
  await show(false);
  assert.equal(mics[0].stopped, true);
  await show(true);
  await act(async () => recorders[0].finish('screen'));
  await settle();
  assert.doesNotMatch(text(), /screen-recording/);
});

test('sending, other tabs and the form report wait for a recording that is still running', async () => {
  await mount();
  const waits = () => [/Send report/, /My reports/, /Problem with this form/].map((n) => off(button(n)));
  assert.deepEqual(waits(), [false, false, false]);
  await click(describe);
  assert.deepEqual(waits(), [true, true, true]);
  await click(/^Stop/);
  assert.deepEqual(waits(), [true, true, true], 'also until the browser has handed it over');
  await act(async () => recorders[0].finish('first'));
  await settle();
  assert.deepEqual(waits(), [false, false, false]);
});

test('a recorder that fails keeps what it already has, and says that it stopped early', async () => {
  await mount();
  await click(describe);
  await act(async () => {
    recorders[0].ondataavailable({ data: new Blob(['half']) });
    recorders[0].onerror({ error: new Error('The device was unplugged.') });
  });
  assert.equal(recorders[0].state, 'inactive');
  await act(async () => recorders[0].onstop());
  assert.equal(await transport.sent[0].blob.text(), 'half');
  assert.equal(mics[0].stopped, true);
  assert.match(text(), /stopped early.*device was unplugged/);
});

test('a recorder that fails with nothing recorded gives its reason', async () => {
  await mount();
  await click(describe);
  await act(async () => { recorders[0].onerror({ error: new Error('The device was unplugged.') }); recorders[0].onstop(); });
  assert.match(text(), /The device was unplugged/);
  assert.equal(transport.sent.length, 0);
});

test('a new recording drops the late answer of the earlier one, whose sound stays until the new one is finished', async () => {
  await mount();
  await click(describe);
  await click(/^Stop/);
  await act(async () => recorders[0].finish('first'));
  await click(/Record again/);
  assert.equal(transport.sent[0].signal.aborted, true);
  await act(async () => transport.answers[0].resolve({ text: 'late words', provider: 'x' }));
  await settle();
  assert.ok(![...document.querySelectorAll('textarea')].some((t) => t.value.includes('late words')));
  await click(/^Stop/);
  await act(async () => recorders[1].finish('')); // nothing came out of the new one
  assert.match(text(), /came out empty/);
  assert.ok(button(/Download recording/));
  await click(/Try again/);
  assert.equal(transport.sent[1].blob, transport.sent[0].blob);
});

test('a refused new recording leaves the earlier upload alone', async () => {
  await mount();
  await click(describe);
  await click(/^Stop/);
  await act(async () => recorders[0].finish('first'));
  ask = async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); };
  await click(/Record again/);
  await act(async () => transport.answers[0].resolve({ text: 'wanted words', provider: 'x' }));
  await settle();
  assert.ok([...document.querySelectorAll('textarea')].some((t) => t.value.includes('wanted words')));
});

test('recording cannot start again until the last one has finished', async () => {
  let rec;
  const Hook = () => { rec = useMediaRecorder(); return null; };
  const root = createRoot(document.createElement('div'));
  roots.push(root);
  await act(async () => root.render(React.createElement(Hook)));
  await act(async () => rec.start());
  await act(async () => { rec.stop(); await rec.start(); });
  assert.equal(recorders.length, 1);
  await act(async () => recorders[0].finish('whole'));
  assert.equal(await rec.result.blob.text(), 'whole');
  await act(async () => rec.start());
  assert.equal(recorders.length, 2);
});

test('with live captions (sites without a transcription service) the browser still writes along', async () => {
  await mount(true);
  await click(describe);
  assert.deepEqual(speech, ['start']);
  assert.match(text(), /Listening…/);
});

test('an upload is sent once, and can be cancelled', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => { signal?.throwIfAborted(); calls += 1; throw new TypeError('Failed to fetch'); });
  const kids = createKidsTransport({ baseUrl: 'https://k', getAuthHeaders: async () => ({}), onError() {} });
  await assert.rejects(kids.transcribeAudio(new Blob(['x'])), /could not be reached/);
  assert.equal(calls, 1);
  const stop = new AbortController();
  const p = kids.transcribeAudio(new Blob(['x']), { signal: stop.signal });
  stop.abort(); // while the sign-in is still being refreshed
  await assert.rejects(p);
  assert.equal(calls, 1);
});
