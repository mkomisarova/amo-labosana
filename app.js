import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc,
  writeBatch, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

const P = ["p1", "p2", "p3", "p4", "p5"];
const db = getFirestore(initializeApp(firebaseConfig));

const state = {
  grades: new Map(),   // id -> {name, order}
  piles: new Map(),    // id -> {grade, name, count, done, updatedAt}
  loaded: { grades: false, piles: false },
  edit: false,
  onlyOpen: false,
  error: null,
};

try { state.onlyOpen = localStorage.getItem("onlyOpen") === "1"; } catch {}

// ---------- live data ----------
function listen(name) {
  onSnapshot(collection(db, name), { includeMetadataChanges: true }, (snap) => {
    const m = new Map();
    snap.forEach((d) => m.set(d.id, d.data()));
    state[name] = m;
    state.loaded[name] = true;
    state.error = null;
    setConn(snap.metadata.fromCache ? "offline" : "online");
    render();
  }, (err) => {
    state.error = err.message;
    setConn("error");
    render();
  });
}
listen("grades");
listen("piles");

function setConn(s) {
  const el = document.getElementById("conn");
  el.className = "conn " + s;
  el.textContent = { online: "● tiešsaistē", offline: "● nav savienojuma", error: "● kļūda" }[s];
}

// ---------- helpers ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (a, b) => (b ? (100 * a) / b : 0);
const fmtPct = (x) => (x >= 99.95 || x === 0 ? Math.round(x) : x.toFixed(1)) + "%";
const darbi = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? " darbs" : " darbi");
const nDone = (p) => P.filter((k) => p.done && p.done[k]).length;

function pileSort(a, b) {
  const ea = /^eng/i.test(a.name) ? 1 : 0, eb = /^eng/i.test(b.name) ? 1 : 0;
  if (ea !== eb) return ea - eb;
  return a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
}
const gradeList = () => [...state.grades.entries()]
  .map(([id, g]) => ({ id, ...g }))
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, "lv", { numeric: true }));
const pilesOf = (gid) => [...state.piles.entries()]
  .filter(([, p]) => p.grade === gid)
  .map(([id, p]) => ({ id, ...p }))
  .sort(pileSort);

function stats(piles) {
  const s = { works: 0, units: 0, doneUnits: 0, fullWorks: 0, pilesDone: 0, piles: piles.length, perP: [0, 0, 0, 0, 0], last: null };
  for (const p of piles) {
    const c = p.count || 0, d = nDone(p);
    s.works += c;
    s.doneUnits += c * d;
    if (d === 5) { s.fullWorks += c; s.pilesDone++; }
    P.forEach((k, i) => { if (p.done && p.done[k]) s.perP[i] += c; });
    const t = p.updatedAt && p.updatedAt.toMillis ? p.updatedAt.toMillis() : null;
    if (t && (!s.last || t > s.last)) s.last = t;
  }
  s.units = s.works * 5;
  s.pct = pct(s.doneUnits, s.units);
  return s;
}

function ago(ms) {
  if (!ms) return "—";
  const d = (Date.now() - ms) / 1000;
  if (d < 60) return "tikko";
  // "pirms 1 minūtes / 21 minūtes", "pirms 5 minūtēm"
  const one = (n) => n % 10 === 1 && n % 100 !== 11;
  if (d < 3600) { const n = Math.floor(d / 60); return `pirms ${n} ${one(n) ? "minūtes" : "minūtēm"}`; }
  if (d < 86400) { const n = Math.floor(d / 3600); return `pirms ${n} ${one(n) ? "stundas" : "stundām"}`; }
  return new Date(ms).toLocaleString("lv-LV", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const bar = (x, cls = "") => `<div class="bar ${cls}"><div style="width:${Math.min(100, x)}%"></div></div>`;

// ---------- views ----------
function route() {
  const m = location.hash.match(/^#\/g\/([^/]+)/);
  return m ? { view: "grade", id: decodeURIComponent(m[1]) } : { view: "all" };
}

function renderTabs(r) {
  const tabs = [`<a href="#/" class="${r.view === "all" ? "on" : ""}">Kopā</a>`]
    .concat(gradeList().map((g) => `<a href="#/g/${encodeURIComponent(g.id)}" class="${r.view === "grade" && r.id === g.id ? "on" : ""}">${esc(g.name)}</a>`));
  document.getElementById("tabs").innerHTML = tabs.join("");
}

function statCards(s) {
  return `
  <section class="hero">
    <div class="hero-main">
      <div class="big">${fmtPct(s.pct)}</div>
      <div class="muted">izlabots · atlicis ${fmtPct(100 - s.pct)}</div>
      ${bar(s.pct, "thick")}
    </div>
    <div class="cards">
      <div class="card"><b>${s.works}</b><span>darbi</span></div>
      <div class="card"><b>${s.doneUnits}</b><span>uzdevumi izlaboti</span></div>
      <div class="card"><b>${s.units - s.doneUnits}</b><span>uzdevumi atlikuši</span></div>
      <div class="card"><b>${s.fullWorks}</b><span>darbi pilnībā izlaboti</span></div>
      <div class="card"><b>${s.pilesDone}/${s.piles}</b><span>kaudzes pabeigtas</span></div>
      <div class="card"><b>${ago(s.last)}</b><span>pēdējās izmaiņas</span></div>
    </div>
  </section>`;
}

function perProblem(s) {
  return `<section class="panel"><h2>Pa uzdevumiem</h2><div class="pp">
    ${s.perP.map((v, i) => `<div class="pp-row"><span class="pp-l">${i + 1}. uzd.</span>${bar(pct(v, s.works))}<span class="pp-v">${fmtPct(pct(v, s.works))}</span><span class="pp-n muted">${v}/${s.works}</span></div>`).join("")}
  </div></section>`;
}

function viewAll() {
  const grades = gradeList();
  const all = stats([...state.piles.values()].filter((p) => state.grades.has(p.grade)));
  const rows = grades.map((g) => ({ g, s: stats(pilesOf(g.id)) }));
  return `
  <h1>Visas klases</h1>
  ${statCards(all)}
  <section class="panel"><h2>Klase × uzdevums</h2>
    <div class="grid-wrap"><table class="grid">
      <thead><tr><th></th>${P.map((_, i) => `<th>${i + 1}.</th>`).join("")}<th>Kopā</th></tr></thead>
      <tbody>${rows.map(({ g, s }) => `<tr><th><a href="#/g/${encodeURIComponent(g.id)}">${esc(g.name)}</a></th>${
        s.perP.map((v) => cell(pct(v, s.works))).join("")}${cell(s.pct, true)}</tr>`).join("")}</tbody>
    </table></div>
  </section>
  <section class="gcards">
    ${rows.map(({ g, s }) => `
      <a class="gcard" href="#/g/${encodeURIComponent(g.id)}">
        <div class="gcard-h"><b>${esc(g.name)}</b><span class="gp">${fmtPct(s.pct)}</span></div>
        ${bar(s.pct)}
        <div class="muted small">${s.works} darbi · ${s.pilesDone}/${s.piles} kaudzes · atlikuši ${s.units - s.doneUnits} uzd.</div>
      </a>`).join("")}
  </section>
  ${state.edit ? editGrades(grades) : ""}
  <div class="actions"><button class="ghost" data-act="toggle-edit">${state.edit ? "Gatavs" : "Rediģēt klases"}</button></div>`;
}

function cell(x, strong) {
  return `<td class="${strong ? "strong" : ""}" style="--p:${x / 100}"><span>${fmtPct(x)}</span></td>`;
}

function editGrades(grades) {
  return `<section class="panel edit"><h2>Klases</h2>
    ${grades.map((g) => `<div class="erow">
      <input value="${esc(g.name)}" maxlength="40" data-act="grade-name" data-id="${esc(g.id)}" aria-label="Klases nosaukums">
      <button class="danger" data-act="grade-del" data-id="${esc(g.id)}">Dzēst</button></div>`).join("")}
    <form class="erow" data-act="grade-add">
      <input name="name" placeholder="piem. 7. klase" maxlength="40" required>
      <button>Pievienot klasi</button>
    </form></section>`;
}

function viewGrade(id) {
  const g = state.grades.get(id);
  if (!g) return `<p>Šāda klase nav atrasta. <a href="#/">Uz kopskatu</a></p>`;
  const piles = pilesOf(id);
  const s = stats(piles);
  const shown = state.onlyOpen && !state.edit ? piles.filter((p) => nDone(p) < 5) : piles;
  return `
  <h1>${esc(g.name)}</h1>
  <div class="glayout">
  <aside class="gside">
  ${statCards(s)}
  ${perProblem(s)}
  </aside>
  <section class="panel gmain">
    <div class="list-h">
      <h2>Kaudzes</h2>
      <div class="list-tools">
        ${state.edit ? "" : `<label class="chk"><input type="checkbox" data-act="only-open" ${state.onlyOpen ? "checked" : ""}> tikai nepabeigtās</label>`}
        <button class="ghost" data-act="toggle-edit">${state.edit ? "Gatavs" : "Rediģēt kaudzes"}</button>
      </div>
    </div>
    ${state.edit ? editPiles(piles, id) : `
      <p class="muted small">Atzīmē uzdevumu, kad tas izlabots visai kaudzei. Vēlreiz pieskaroties — atceļ.</p>
      <div class="piles">${shown.map(pileRow).join("") || `<p class="muted">Viss izlabots! 🎉</p>`}</div>
      <div class="matrix">${matrix(shown) || `<p class="muted">Viss izlabots! 🎉</p>`}</div>`}
  </section>
  </div>`;
}

// Wide view: two blocks (A–K, then L–Z and the rest), a column per kaudze.
const firstHalf = (p) => {
  const c = p.name.normalize("NFD")[0].toUpperCase();
  return !/^eng/i.test(p.name) && c >= "A" && c <= "K";
};
function matrix(piles) {
  if (!piles.length) return "";
  const blocks = [piles.filter(firstHalf), piles.filter((p) => !firstHalf(p))].filter((b) => b.length);
  const n = Math.max(...blocks.map((b) => b.length));
  const labels = `<div class="mlabels"><span></span>${P.map((_, i) => `<span>${i + 1}.</span>`).join("")}<span></span></div>`;
  return blocks.map((b) => `<div class="mblock" style="--n:${n}">${labels}${b.map(matrixCol).join("")}</div>`).join("");
}
function matrixCol(p) {
  const d = nDone(p);
  return `<div class="mcol ${d === 5 ? "full" : ""}">
    <div class="mh ${p.name.length > 2 ? "long" : ""}" title="${esc(p.name)}"><b>${esc(p.name)}</b><span>${p.count}</span></div>
    ${P.map((k, i) => probBtn(p, k, i, true)).join("")}
    <div class="mf">${d === 5 ? "✓" : d + "/5"}</div>
  </div>`;
}
const probBtn = (p, k, i, tick) => {
  const on = !!(p.done && p.done[k]);
  return `<button class="prob ${on ? "on" : ""}" data-act="toggle" data-id="${esc(p.id)}" data-k="${k}" aria-pressed="${on}" aria-label="${esc(p.name)} ${i + 1}. uzdevums">${tick ? (on ? "✓" : "") : i + 1}</button>`;
};

function pileRow(p) {
  const d = nDone(p);
  return `<div class="pile ${d === 5 ? "full" : ""}">
    <div class="pile-name"><b>${esc(p.name)}</b><span class="muted small">${darbi(p.count)}</span></div>
    <div class="probs">${P.map((k, i) => `<button class="prob ${p.done && p.done[k] ? "on" : ""}" data-act="toggle" data-id="${esc(p.id)}" data-k="${k}" aria-pressed="${!!(p.done && p.done[k])}" aria-label="${esc(p.name)} ${i + 1}. uzdevums">${i + 1}</button>`).join("")}</div>
    <div class="pile-p">${bar(d * 20)}<span class="small muted">${d}/5</span></div>
  </div>`;
}

function editPiles(piles, gid) {
  return `<p class="muted small">Izmaiņas saglabājas uzreiz, kad pamet lauku.</p>
    <div class="elist">${piles.map((p) => `<div class="erow">
      <input value="${esc(p.name)}" maxlength="40" data-act="pile-name" data-id="${esc(p.id)}" aria-label="Kaudzes nosaukums">
      <input type="number" min="0" max="5000" step="1" value="${p.count}" data-act="pile-count" data-id="${esc(p.id)}" aria-label="Darbu skaits" class="num">
      <span class="muted small">darbi</span>
      <button class="danger" data-act="pile-del" data-id="${esc(p.id)}">Dzēst</button></div>`).join("")}</div>
    <form class="erow add" data-act="pile-add" data-grade="${esc(gid)}">
      <input name="name" placeholder="nosaukums, piem. D2" maxlength="40" required>
      <input name="count" type="number" min="0" max="5000" step="1" placeholder="darbi" required class="num">
      <button>Pievienot kaudzi</button>
    </form>`;
}

function render() {
  const app = document.getElementById("app");
  const r = route();
  renderTabs(r);
  if (state.error && !(state.loaded.grades && state.loaded.piles)) {
    app.innerHTML = `<p class="err">Neizdevās pieslēgties datubāzei: ${esc(state.error)}</p>`;
    return;
  }
  if (!state.loaded.grades || !state.loaded.piles) return;
  // Don't wipe an input the user is typing in.
  const a = document.activeElement;
  const typing = a && a.tagName === "INPUT" && a.type !== "checkbox" && app.contains(a);
  const form = typing && a.closest("form[data-act]");
  if (typing && !form) { state.pending = true; return; }
  const saved = form && { act: form.dataset.act, field: a.name, vals: [...form.elements].map((x) => x.value) };
  app.innerHTML = r.view === "grade" ? viewGrade(r.id) : viewAll();
  if (saved) {
    const f = app.querySelector(`form[data-act="${saved.act}"]`);
    if (f) {
      [...f.elements].forEach((x, i) => { if (saved.vals[i] != null) x.value = saved.vals[i]; });
      f.elements[saved.field]?.focus();
    }
  }
}

window.addEventListener("hashchange", () => { state.edit = false; render(); window.scrollTo(0, 0); });
document.addEventListener("focusout", () => setTimeout(() => { if (state.pending) { state.pending = false; render(); } }, 0));
setInterval(render, 60000); // keep "pirms X min" fresh

// ---------- actions ----------
const pileRef = (id) => doc(db, "piles", id);
const fail = (e) => alert("Neizdevās saglabāt: " + e.message);

document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const { act, id, k } = b.dataset;
  if (act === "toggle") {
    const p = state.piles.get(id);
    if (!p) return;
    updateDoc(pileRef(id), { ["done." + k]: !(p.done && p.done[k]), updatedAt: serverTimestamp() }).catch(fail);
  } else if (act === "toggle-edit") {
    state.edit = !state.edit; render();
  } else if (act === "pile-del") {
    const p = state.piles.get(id);
    if (p && confirm(`Dzēst kaudzi "${p.name}" (${p.count} darbi)?`)) deleteDoc(pileRef(id)).catch(fail);
  } else if (act === "grade-del") {
    const g = state.grades.get(id);
    const ps = pilesOf(id);
    if (!g || !confirm(`Dzēst klasi "${g.name}" un visas tās ${ps.length} kaudzes?`)) return;
    const batch = writeBatch(db);
    ps.forEach((p) => batch.delete(pileRef(p.id)));
    batch.delete(doc(db, "grades", id));
    batch.commit().catch(fail);
  }
});

document.addEventListener("change", (e) => {
  const t = e.target;
  const { act, id } = t.dataset;
  if (act === "only-open") {
    state.onlyOpen = t.checked;
    try { localStorage.setItem("onlyOpen", t.checked ? "1" : "0"); } catch {}
    render();
  } else if (act === "pile-name" || act === "grade-name") {
    const v = t.value.trim();
    const coll = act === "pile-name" ? "piles" : "grades";
    const cur = state[coll].get(id);
    if (!v || !cur) { if (cur) t.value = cur.name; return; }
    if (v === cur.name) return;
    const upd = { name: v };
    if (coll === "piles") upd.updatedAt = serverTimestamp();
    updateDoc(doc(db, coll, id), upd).catch(fail);
  } else if (act === "pile-count") {
    const n = parseInt(t.value, 10);
    const cur = state.piles.get(id);
    if (!cur) return;
    if (!Number.isInteger(n) || n < 0 || n > 5000) { t.value = cur.count; return; }
    if (n !== cur.count) updateDoc(pileRef(id), { count: n, updatedAt: serverTimestamp() }).catch(fail);
  }
});

document.addEventListener("submit", (e) => {
  const f = e.target;
  const act = f.dataset.act;
  if (!act) return;
  e.preventDefault();
  const name = f.name.value.trim();
  if (!name) return;
  if (act === "pile-add") {
    const n = parseInt(f.count.value, 10);
    if (!Number.isInteger(n) || n < 0 || n > 5000) return alert("Darbu skaitam jābūt no 0 līdz 5000.");
    addDoc(collection(db, "piles"), { grade: f.dataset.grade, name, count: n, done: {}, updatedAt: serverTimestamp() }).catch(fail);
  } else if (act === "grade-add") {
    const order = Math.max(0, ...gradeList().map((g) => g.order || 0)) + 1;
    addDoc(collection(db, "grades"), { name, order }).catch(fail);
  }
  f.reset();
  f.querySelector("input").focus();
});
