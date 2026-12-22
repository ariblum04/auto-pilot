// What a phone needs around the plugin's window: tabs, a page of 16 steps at a time, touch and hold, sharing.
// Loads before app.js so that its touch handling runs first. Anything of app.js is used only once it has loaded.
"use strict";
{
  const el = (tag, id, html) => { const e = document.createElement(tag); if (id) e.id = id; e.innerHTML = html || ""; return e; };
  const get = id => document.getElementById(id), root = document.documentElement;
  const small = matchMedia("(max-width: 999px)").matches;
  if (small) root.classList.add("phone");

  let noteTimer = 0;
  Phone.note = text => { const n = get("note"); n.textContent = text; n.hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { n.hidden = true; }, 6000); };

  // Safari reports no movement on touch events, and app.js waits for movement before it turns a control.
  let lastX = 0, lastY = 0;
  addEventListener("pointerdown", e => { lastX = e.clientX; lastY = e.clientY; }, true);
  addEventListener("pointermove", e => {
    const x = e.clientX - lastX, y = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
    Object.defineProperty(e, "movementX", { value: x }); Object.defineProperty(e, "movementY", { value: y });
  }, true);

  // Touch and hold opens the menu that a right-click opens on the computer.
  let hold = 0, holdX = 0, holdY = 0, swallow = false;
  addEventListener("pointerdown", e => {
    clearTimeout(hold); swallow = false;
    const t = e.target.closest?.(".tile[data-p]"); if (!t || e.pointerType === "mouse" || e.target.closest(".k")) return;
    holdX = e.clientX; holdY = e.clientY;
    hold = setTimeout(() => { drag = null; swallow = true; t.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: holdX, clientY: holdY })); }, 480);
  }, true);
  addEventListener("pointermove", e => { if (Math.hypot(e.clientX - holdX, e.clientY - holdY) > 8) clearTimeout(hold); }, true);
  for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => clearTimeout(hold), true);
  addEventListener("click", e => { if (swallow && !e.target.closest("#menu")) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);

  if (small) {
    const TABS = [["main", "Main"], ["song", "Song"], ["timeline", "Timeline"], ["mixer", "Mixer"], ["harmony", "Harmony"], ["pattern", "Pattern"], ["sound", "Sound"], ["effects", "Effects"], ["movement", "Move"]];
    const SHORT = ["Kick", "Perc", "Bass", "Chords", "Lead", "Atmos"];
    let page = 0, shown = "", pages = 1;
    const tab = t => {
      document.body.dataset.tab = t;
      try { localStorage.setItem("auto-pilot-tab", t); } catch {}
      document.querySelectorAll("#tabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === t));
      if (built >= 0) { render(); renderArrange(); }      // small pictures can only be drawn while they are on show
    };

    const arrange = () => {
      get("tabs").innerHTML = TABS.map(([id, name]) => `<button data-tab="${id}">${name}</button>`).join("");
      let old = "main"; try { old = localStorage.getItem("auto-pilot-tab") || old; } catch {}
      tab(TABS.some(t => t[0] === old) ? old : "main");
      get("tabs").addEventListener("pointerdown", e => { const b = e.target.closest("button"); if (b) tab(b.dataset.tab); });
      get("tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) tab(b.dataset.tab); });
      document.querySelectorAll("#parts .name").forEach((b, k) => { b.textContent = SHORT[k]; b.setAttribute("aria-label", PARTS[k]); });
      get("parts").after(el("div", "partbar"));
      const act = el("div", "actions"); get("tabs").before(act);
      act.append(document.querySelector("[data-play]"), get("back"), get("fwd"), get("randall"));
      const arrow = d => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
      get("back").innerHTML = arrow("M8 4 3.5 8.5 8 13M4 8.5h8a4.5 4.5 0 0 1 0 9H9"); get("back").setAttribute("aria-label", "Back to the last result");
      get("fwd").innerHTML = arrow("M12 4l4.5 4.5L12 13M16 8.5H8a4.5 4.5 0 0 0 0 9h3"); get("fwd").setAttribute("aria-label", "Forward again");
      const style = get("style");
      style.innerHTML = '<div id="files"><button class="quiet" id="savesetup">Save setup</button><button class="quiet" id="opensetup">Open setup</button><button class="quiet" id="sendmidi">Send MIDI</button></div><input type="file" id="setupFile" hidden>';
      style.prepend(get("profile"), document.querySelector(".limit"));
      document.querySelector(".limit").after(get("view"));
      document.querySelector("#output h2").replaceWith(el("p", "offline"));
      get("sendmidi").addEventListener("click", e => { e.stopPropagation(); midiMenu(e.currentTarget); });
      get("savesetup").addEventListener("click", async e => {
        e.stopPropagation();
        const d = new Date(), two = x => String(x).padStart(2, "0");
        share(await Phone.exportSetup(), `auto-pilot ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}`, "autopilot", "application/octet-stream");
      });
      get("opensetup").addEventListener("click", e => { e.stopPropagation(); get("setupFile").click(); });
      get("setupFile").addEventListener("change", async e => {
        const f = e.target.files[0]; e.target.value = ""; if (!f) return;
        if (f.size < 8e6) await takeSetup(f); else songNote = "That file is too big to be a setup. Nothing changed.";
        Phone.note(songNote || `Opened ${f.name.replace(/\.[a-z]+$/i, "")}. The back arrow undoes it.`);
      });
      offline();
    };
    new MutationObserver((_, o) => { if (get("learn")) { o.disconnect(); arrange(); } }).observe(get("top"), { childList: true });

    // The step grid shows 16 steps at a time, so each one is wide enough to touch.
    new MutationObserver(() => {
      const body = document.querySelector("#pattern .body"); if (!body || get("pages")) return;
      const row = el("div", "pages"); body.before(row);
      row.append(get("len"), el("div", "pagebuttons"));
      body.querySelector(".grid").append(el("canvas", "gridnames"));
      page = 0; shown = "";
      row.addEventListener("click", e => { const b = e.target.closest("[data-page]"); if (b) { page = +b.dataset.page; shown = ""; } });
    }).observe(get("pattern"), { childList: true });

    const steps = () => {
      const c = get("grid"), names = get("gridnames"); if (!c || !names || !c.parentNode.clientWidth) return;
      const w = c.parentNode.clientWidth, n = Math.max(16, ...S.pat[part].map(L => L.len)), count = Math.ceil(n / 16);
      if (count !== pages) { pages = count; shown = ""; }
      page = Math.min(page, pages - 1);
      const cell = (w - LEFT) / 16, want = `${w} ${n} ${page}`;
      if (want !== shown) {
        shown = want;
        c.style.width = LEFT + cell * n + "px"; c.style.transform = `translateX(${-page * 16 * cell}px)`;
        names.hidden = page === 0;
        get("pagebuttons").innerHTML = pages < 2 ? "" : Array.from({ length: pages }, (_, i) => `<button data-page="${i}" aria-pressed="${i === page}" aria-label="Steps ${i * 16 + 1} to ${Math.min(n, i * 16 + 16)}">${i * 16 + 1}</button>`).join("");
      }
      const L = S.pat[part][Math.min(sel.lane, S.pat[part].length - 1)], now = lanePos(L);
      document.querySelectorAll("#pagebuttons button").forEach((b, i) => b.classList.toggle("now", now >= 0 && Math.floor(now / 16) === i));
      if (page && c.width) {      // keep the row names in view on later pages
        const q = c.width / c.clientWidth, g = names.getContext("2d"); names.width = LEFT * q; names.height = c.height;
        g.drawImage(c, 0, 0, names.width, c.height, 0, 0, names.width, c.height);
      }
    };

    // The phone has one output, so the separate-output choice has nothing to do here.
    new MutationObserver(() => { const t = document.querySelector(`#sound [data-p="${P("out")}"]`); if (t) t.hidden = true; }).observe(get("sound"), { childList: true });

    // The song section speaks of dropping files on a computer, and picks the whole song with a double-click.
    new MutationObserver(() => {
      const box = get("song"), b = box.querySelector(".ask b"), t = box.querySelector(".ask span"), row = box.querySelector(".who div");
      if (b?.textContent.startsWith("Drop a song")) b.textContent = "Randomize from a song";
      if (t?.textContent.includes("on this computer")) t.textContent = "Pick a file saved on your phone. Its pace, key, rhythm, energy and texture become the base. The file never leaves your phone.";
      if (row && !get("songall") && S?.song && songUnits && !(S.song.a === 0 && S.song.b >= songUnits.units.length)) {
        const all = el("button", "songall", "Whole song"); all.className = "quiet"; all.addEventListener("click", () => useSong(S.song.name, songUnits)); row.append(all);
      }
    }).observe(get("song"), { childList: true });

    // Seven mixer strips side by side leave room for short names only.
    new MutationObserver((_, o) => {
      const names = document.querySelectorAll("#mixer .strip .name"); if (names.length < 7) return; o.disconnect();
      names.forEach((b, k) => { b.setAttribute("aria-label", b.textContent); b.textContent = [...SHORT, "All"][k]; });
      document.querySelectorAll("#mixer .fader .l").forEach(l => { if (l.textContent === "Volume") l.textContent = "Vol"; });
    }).observe(get("mixer"), { childList: true });

    let barKey = "";
    const partbar = () => {
      const mute = choiceOf(P("mute")) === 1, solo = !!(S.soloed >> part & 1), lock = !!S.partLock[part], key = `${part} ${mute} ${lock} ${S.soloed}`; if (key === barKey) return; barKey = key; renderArrange();
      get("partbar").innerHTML = `<button class="quiet" data-act="mute ${part}" aria-pressed="${mute}">Mute</button><button class="quiet" data-act="solopart ${part}" aria-pressed="${solo}">Solo</button><button class="quiet" data-act="lock part ${part}" aria-pressed="${lock}">Lock</button><button class="go" data-act="randpart ${part}">Randomize ${PARTS[part].toLowerCase()}</button>`;
      document.querySelectorAll("#parts > div").forEach((e, k) => e.classList.toggle("solo", !!(S.soloed >> k & 1)));
    };

    const loop = () => { requestAnimationFrame(loop); if (document.hidden || !get("partbar") || !S || !D) return; partbar(); steps(); };
    addEventListener("load", () => requestAnimationFrame(loop));

    // Leave out what only makes sense beside Live or a MIDI controller.
    new MutationObserver(() => {
      const m = get("menu"); if (m.hidden) return;
      m.querySelectorAll("button").forEach(b => { if (/^(Learn MIDI|Link to Live|Unlink from Live|Range:|Clear (CC|N)\d)/.test(b.textContent)) b.remove(); });
      if (!m.children.length) closeMenu(); else if (menuFrom) placeMenu(menuFrom);
    }).observe(get("menu"), { childList: true, attributes: true, attributeFilter: ["hidden"] });

    // The share sheet reaches AirDrop, Files and messages. Where a file type isn't allowed, it is saved instead.
    const share = async (data, name, ext, type) => {
      let file = new File([data], `${name}.${ext}`, { type });
      if (ext === "autopilot" && navigator.canShare && !navigator.canShare({ files: [file] }) && navigator.canShare({ files: [new File([data], `${name}.json`, { type: "application/json" })] })) file = new File([data], `${name}.json`, { type: "application/json" });
      try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (x) { if (x.name === "AbortError") return; }
      const a = el("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    };
    const midiMenu = at => {
      showMenu(at, [["All six parts", []], ...PARTS.map(p => [p + " only", []])]);
      get("menu").onclick = async e => {
        const o = e.target.closest("[data-pick]"); if (!o) return;
        const k = +o.dataset.pick - 1; closeMenu();
        const bytes = await Phone.exportMidi(k), name = `auto-pilot ${KEYS[S.key]} ${D.modes[S.mode].name} ${k < 0 ? "all" : PARTS[k]}`.replaceAll("\u266f", "#").replaceAll("\u266d", "b");
        share(bytes, name, "mid", "audio/midi");
      };
    };
  }

  // ---- offline -------------------------------------------------------------------
  const installed = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const offline = async () => {
    if (Phone.remote) return;      // the plugin's own Wi-Fi page is nothing to install
    const say = (t, how) => {
      const p = get("offline"); if (p) p.textContent = t;
      const top = get("install"); top.hidden = installed(); top.firstChild.textContent = t; top.lastChild.textContent = how || "";      // in Safari, say it where it can't be missed
    };
    if (!("serviceWorker" in navigator)) return say("This browser can't keep the app offline. Open it in Safari.");
    say("Saving the app on this phone\u2026", "Keep this page open for a moment.");
    try {
      // When an update arrives, show it at once unless music is playing.
      if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => { if (!Phone.playing) location.reload(); }, { once: true });
      await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;
      if (installed()) navigator.storage?.persist?.().catch(() => {});
      if (installed()) say("Saved on this phone. Works offline."); else say("Ready to install", "Tap Share (it may be under \u2022\u2022\u2022), then Add to Home Screen.");
    } catch { say("Not saved yet", "Reload this page with a connection."); }
  };
}
