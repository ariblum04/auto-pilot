// The Setups page: named setups, each ready to open or to share to Ableton. Phone.setups does the keeping.
"use strict";
{
  const box = document.getElementById("setups"), store = Phone.setups, LONGEST = 60;
  let list = [], naming = false, now = null;      // now: the id of the setup that was last saved or opened

  const free = name => { let t = name; for (let i = 2; list.some(x => x.name === t); i++) t = `${name.slice(0, LONGEST - 4)} ${i}`; return t; };
  const failed = e => Phone.note(e?.name === "QuotaExceededError" ? "This phone is out of space for setups. Delete one and try again." : e instanceof DOMException || !e?.message ? "That didn't work. Try again." : e.message);
  const refresh = async () => { try { list = await store.list(); draw(); } catch { box.querySelector(".saved").innerHTML = "<p>The saved setups can't be read right now.</p>"; } };

  async function save(name, id) {
    try { const made = await (id ? store.replace(id) : store.save(name)); await refresh(); now = id || made || list.find(x => x.name === name)?.id; draw(); Phone.note(`Saved ${name}.`); } catch (e) { failed(e); }
  }
  // A small menu below a button. `picks` pairs each line with what it does.
  function choose(at, picks) {
    showMenu(at, picks.map(([text]) => [text, []]));
    document.getElementById("menu").onclick = e => { const o = e.target.closest("[data-pick]"); if (!o) return; closeMenu(); picks[+o.dataset.pick][1]?.(); };
  }
  function saveAs(at) {
    const field = document.getElementById("setupName"), name = store.tidy(field.value) || free(`${KEYS[S.key]} ${D.modes[S.mode].name} ${Math.round(M.bpm)}`), same = list.find(x => x.name === name);
    const go = (name, id) => { field.value = ""; save(name, id); };
    field.blur();
    if (same) choose(at, [[`Replace ${name}`, () => go(name, same.id)], ["Keep both", () => go(free(name))]]); else go(name);
  }
  async function open(x) {
    try { await store.open(x.id); now = x.id; draw(); Phone.note(`Opened ${x.name}. The back arrow undoes it.`); } catch (e) { failed(e); }
  }
  async function bring(f) {
    try { now = await store.add(f, free); await refresh(); Phone.note(`Opened ${list.find(x => x.id === now).name}. The back arrow undoes it.`); } catch (e) { failed(e); }
  }
  const remove = async x => { try { await store.remove(x.id); await refresh(); } catch (e) { failed(e); } };
  const more = (at, x) => choose(at, [
    ["Rename", () => rename(x)],
    ["Replace with what's playing now", () => save(x.name, x.id)],
    ["Delete", () => choose(at, [[`Delete ${x.name}`, () => remove(x)], ["Keep it"]])],
  ]);
  function rename(x) {
    const b = box.querySelector(`[data-id="${CSS.escape(x.id)}"] b`), field = document.createElement("input"); if (!b) return;
    field.value = x.name; field.maxLength = LONGEST; field.setAttribute("aria-label", "New name"); field.enterKeyHint = "done"; b.replaceWith(field); field.focus(); field.select(); naming = true;
    let over = false;
    const done = async keep => {
      if (over) return; over = true;
      const name = store.tidy(field.value);
      if (keep && name && name !== x.name) try { await store.rename(x.id, free(name)); } catch (e) { failed(e); }
      naming = false; refresh();
    };
    field.addEventListener("blur", () => done(true));
    field.addEventListener("keydown", e => { if (e.key === "Enter") field.blur(); if (e.key === "Escape") done(false); });
  }

  const files = !Phone.remote && store.file, day = at => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  function draw() {
    if (naming) return;      // someone is typing a new name; done() draws again
    box.querySelector(".saved").innerHTML = list.length ? list.map(x => `<div class="setup${x.id === now ? " now" : ""}${x.g ? "" : " plain"}" data-id="${esc(x.id)}">${x.g ? '<div class="shot"><canvas></canvas></div>' : ""}
      <div class="what"><b>${esc(x.name)}</b><span>${x.key ? esc(x.key) + ", " : ""}${Math.round(x.bpm)} BPM, ${day(x.at)}</span></div><button class="quiet" data-do="more" aria-label="More for ${esc(x.name)}">\u2022\u2022\u2022</button>
      <div class="acts"><button class="quiet" data-do="open">Open</button>${files ? '<button class="go" data-do="share">Share to Ableton</button>' : ""}</div></div>`).join("")
      : `<p>Nothing saved yet. Type a name and press Save to keep everything as it is now: sounds, patterns, effects, mixer and timeline.</p>`;
    pictures();
  }
  const pictures = () => { if (box.clientWidth) box.querySelectorAll(".setup canvas").forEach(c => drawShot(c, { g: list.find(x => x.id === c.closest(".setup").dataset.id).g })); };
  Phone.showSetups = pictures; store.changed = refresh;

  box.innerHTML = `<div class="name"><input id="setupName" maxlength="${LONGEST}" placeholder="Name this setup" aria-label="Name for this setup" autocomplete="off" enterkeyhint="done"><button class="go" id="setupSave">Save</button></div><div class="saved"></div>${files ? '<button class="quiet" id="setupOpen">Open a file from Ableton</button><input type="file" id="setupFile" hidden>' : ""}`;
  box.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return; e.stopPropagation();
    const x = list.find(y => y.id === b.closest(".setup")?.dataset.id);
    if (b.id === "setupSave") saveAs(b);
    else if (b.id === "setupOpen") document.getElementById("setupFile").click();
    else if (b.dataset.do === "open") open(x);
    else if (b.dataset.do === "share") try { const f = await store.file(x.id); Phone.share(f.text, f.name, "autopilot", "application/octet-stream"); } catch (e) { failed(e); }
    else if (b.dataset.do === "more") more(b, x);
  });
  document.getElementById("setupName").addEventListener("keydown", e => { if (e.key === "Enter") saveAs(document.getElementById("setupSave")); });
  box.addEventListener("change", e => { if (e.target.id !== "setupFile") return; const f = e.target.files[0]; e.target.value = ""; if (f) bring(f); });
  // Touch and hold in a name still offers Paste.
  addEventListener("contextmenu", e => { if (e.target.matches?.("input")) e.stopImmediatePropagation(); }, true);
  refresh();
}
