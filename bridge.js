// Connects the window to the engine worker and the phone's speaker.
"use strict";
const Bridge = { plugin: false, state() {}, meter() {}, defs() {}, send() {}, sound: true };
const Phone = { note() {}, playing: false, midi: null, setup: null };

{
  const SAVE = "auto-pilot-v1", worker = new Worker("engine-worker.js");
  let ctx = null, node = null, awake = null, rest = 0;

  const stay = async () => { try { awake = Phone.playing && navigator.wakeLock ? await navigator.wakeLock.request("screen") : (await awake?.release(), null); } catch {} };
  const connect = async () => {
    // "playback" keeps the sound going with the ring switch on silent and with the screen locked.
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" });
    const c = ctx;
    c.resume();
    await c.audioWorklet.addModule("speaker.js");
    node = new AudioWorkletNode(c, "speaker", { numberOfInputs: 0, outputChannelCount: [2] });
    node.port.onmessage = e => { Phone.dry = e.data.dry; };
    const pipe = new MessageChannel();
    worker.postMessage({ speaker: { port: pipe.port1, rate: c.sampleRate } }, [pipe.port1]);
    node.port.postMessage({ port: pipe.port2, target: 4096 }, [pipe.port2]);
    node.connect(c.destination);
    c.onstatechange = () => { if (c === ctx && Phone.playing && c.state !== "running" && !document.hidden) c.resume().catch(() => {}); };
  };
  // Must be called from a touch. If iOS won't give the old audio back, a new one takes its place.
  const audio = () => {
    if (!ctx) { connect().catch(() => { ctx = null; Bridge.sound = false; Phone.note("The sound couldn't start. Close the app fully and open it again."); }); return; }
    if (ctx.state === "running") return;
    const old = ctx; old.resume().catch(() => {});
    setTimeout(() => { if (ctx === old && old.state !== "running" && Phone.playing) { old.close().catch(() => {}); ctx = null; audio(); } }, 700);
  };
  Phone.sound = () => ctx?.state;
  Phone.exportMidi = part => new Promise(ok => { Phone.midi = ok; worker.postMessage({ midi: part }); });

  Phone.exportSetup = () => new Promise(ok => { Phone.setup = ok; worker.postMessage({ setup: 1 }); });

  Bridge.send = text => {
    if (text.startsWith("play ")) { Phone.playing = text === "play 1"; if (Phone.playing) audio(); stay();
      clearTimeout(rest); if (!Phone.playing) rest = setTimeout(() => { ctx?.suspend().catch(() => {}); }, 25000); }      // once the tail has faded, save battery
    worker.postMessage({ cmd: text });
  };
  worker.onmessage = ({ data: d }) => {
    if (d.defs) Bridge.defs(JSON.parse(d.defs));
    if (d.state) Bridge.state(JSON.parse(d.state));
    if (d.meter) Bridge.meter(JSON.parse(d.meter));
    if (d.save) try { localStorage.setItem(SAVE, d.save); } catch {}
    if (d.midi) { Phone.midi?.(d.midi); Phone.midi = null; }
    if (d.setup) { Phone.setup?.(d.setup); Phone.setup = null; }
    if (d.failed) Phone.note("The sound engine couldn't start on this phone. It needs iOS 16.4 or newer.");
  };
  worker.onerror = () => Phone.note("The sound engine couldn't load. Open the app once with a connection.");
  Bridge.start = () => {
    let saved = null; try { saved = localStorage.getItem(SAVE); } catch {}
    worker.postMessage({ saved });
    setInterval(() => { if (!document.hidden) worker.postMessage({ tick: 1 }); }, 33);
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { stay(); if (Phone.playing) ctx?.resume().catch(() => {}); } });
  addEventListener("pointerup", () => { if (Phone.playing && ctx && ctx.state !== "running") audio(); });
}
