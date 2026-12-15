(function () {
  const L = window.SkillLogic, KEY = "skillswap.v1", MEM = "skillswap.member";
  let S, ui = { member: null, tab: "market", q: "", cat: "", lvl: "", sort: "", slots: [] };
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const when = (t) => new Date(t).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  // ---- persistence (localStorage, falls back to memory if blocked) ----
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) { const d = JSON.parse(raw); if (d && d.v === 1 && Array.isArray(d.offers)) return d; } } catch (e) {}
    return L.seed(Date.now());
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function saveMember() { try { localStorage.setItem(MEM, ui.member); } catch (e) {} }

  function toast(msg, kind) {
    const t = $("#toast"); t.textContent = msg; t.className = "toast show " + (kind || "");
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = "toast"), 3800);
  }
  const me = () => ui.member;
  const name = (id) => L.memberName(S, id);

  // ---- header ----
  function header() {
    $("#member").innerHTML = S.members.map((m) => `<option value="${m.id}" ${m.id === me() ? "selected" : ""}>${esc(m.name)}</option>`).join("");
    $("#coin").textContent = L.bal(S, me()) + " credits";
    document.querySelectorAll("#tabs button").forEach((b) => (b.dataset.tab === ui.tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  }

  // ---- marketplace ----
  function market() {
    const now = Date.now(), q = ui.q.trim().toLowerCase();
    let list = S.offers.filter((o) => (!q || o.title.toLowerCase().includes(q) || name(o.mentorId).toLowerCase().includes(q)) &&
      (!ui.cat || o.category === ui.cat) && (!ui.lvl || o.level === ui.lvl));
    const sorts = { "cost-asc": (a, b) => a.cost - b.cost, "cost-desc": (a, b) => b.cost - a.cost,
      "rate-desc": (a, b) => L.avgRating(b) - L.avgRating(a), "rate-asc": (a, b) => L.avgRating(a) - L.avgRating(b) };
    if (sorts[ui.sort]) list = list.slice().sort(sorts[ui.sort]);
    const opt = (arr, v) => arr.map((x) => `<option ${x === v ? "selected" : ""}>${x}</option>`).join("");
    const cards = list.map((o) => {
      const open = L.openSlots(o, now).length, avg = L.avgRating(o);
      return `<article class="card"><div class="row"><h3>${esc(o.title)}</h3><span class="price" title="Credit cost">${o.cost} cr</span></div>
        <div class="meta">with ${esc(name(o.mentorId))}${o.mentorId === me() ? " (you)" : ""}</div>
        <div class="chips"><span class="chip">${esc(o.category)}</span><span class="chip">${o.level}</span><span class="chip">${o.duration} min</span></div>
        <div class="row"><span class="stars">${o.ratingCount ? "★ " + avg.toFixed(1) + " (" + o.ratingCount + ")" : "No ratings yet"}</span>
        ${open ? `<span>${open} open slot${open > 1 ? "s" : ""}</span>` : `<span class="full">Fully Booked</span>`}</div>
        <button class="btn" data-act="open" data-id="${o.id}" ${open ? "" : "disabled"}>${open ? "View slots and book" : "Fully Booked"}</button></article>`;
    }).join("");
    return `<h2>Skill marketplace</h2><div class="filters">
      <label>Search title or mentor<input id="q" type="search" value="${esc(ui.q)}" placeholder="e.g. guitar or Meera"></label>
      <label>Category<select id="cat"><option value="">All</option>${opt(L.C.CATEGORIES, ui.cat)}</select></label>
      <label>Level<select id="lvl"><option value="">All</option>${opt(L.C.LEVELS, ui.lvl)}</select></label>
      <label>Sort by<select id="sort"><option value="">Default</option>
        ${[["cost-asc", "Credit cost: low to high"], ["cost-desc", "Credit cost: high to low"], ["rate-desc", "Rating: high to low"], ["rate-asc", "Rating: low to high"]]
          .map((x) => `<option value="${x[0]}" ${ui.sort === x[0] ? "selected" : ""}>${x[1]}</option>`).join("")}</select></label></div>
      <p class="note">${list.length} of ${S.offers.length} offers shown</p>
      ${cards ? `<div class="grid">${cards}</div>` : `<div class="empty">No offers match your search. Try clearing a filter.</div>`}`;
  }

  function openOffer(id, msg, ok) {
    const o = L.offerById(S, id), now = Date.now();
    $("#dlg").innerHTML = `<h2>${esc(o.title)}</h2><p class="meta">with ${esc(name(o.mentorId))} · ${o.duration} min · ${o.cost} credits · you have ${L.bal(S, me())}</p>
      ${msg ? `<p class="${ok ? "okmsg" : "err"}" role="alert">${esc(msg)}</p>` : ""}
      ${ok ? "" : `<p>Pick a time slot to book:</p><div class="slots">${o.slots.slice().sort((a, b) => a.start - b.start).map((s) => {
        const why = s.bookingId ? "Taken" : s.start <= now ? "Past" : "Open";
        return `<button class="slot ${why === "Open" ? "" : "taken"}" data-act="book" data-id="${o.id}" data-slot="${s.id}">${when(s.start)}<br><small>${why}</small></button>`;
      }).join("")}</div>`}
      <div class="row"><span></span><button class="btn sec" data-act="close">Close</button></div>`;
    if (!$("#dlg").open) $("#dlg").showModal();
  }

  // ---- wallet ----
  function wallet() {
    const rows = S.ledger.filter((e) => e.memberId === me()).sort((a, b) => b.ts - a.ts || Number(b.id.slice(2)) - Number(a.id.slice(2)));
    const sum = rows.reduce((a, e) => a + e.amount, 0), au = L.audit(S);
    return `<h2>Credit wallet</h2><div class="panel"><p class="bal">${L.bal(S, me())} credits</p>
      <p class="note">Balance = ${L.C.START_CREDITS} starting credits ${sum < 0 ? "−" : "+"} ${Math.abs(sum)} from the ledger below.</p>
      <p class="note">Credit check across all members: ${au.ok ? "✔ balanced" : "✖ mismatch"} (${au.total} in wallets + ${au.held} held for booked sessions + ${au.forfeited} forfeited by late cancellations = ${au.issued} issued).</p>
      <button class="btn sec" data-act="csv">Export ledger as CSV</button></div>
      ${rows.length ? `<div class="panel tablewrap"><table><thead><tr><th>Date</th><th>Type</th><th>Session</th><th>Booking ID</th><th>Amount</th></tr></thead><tbody>${rows.map((e) =>
        `<tr><td>${when(e.ts)}</td><td>${e.type}<br><small class="note">${esc(e.note)}</small></td><td>${esc(e.title)}</td><td>${e.bookingId}</td>
         <td class="${e.amount > 0 ? "pos" : e.amount < 0 ? "neg" : ""}">${e.amount > 0 ? "+" : ""}${e.amount}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty">No transactions yet. Book a session in the marketplace and it will appear here.</div>`}`;
  }

  // ---- my sessions ----
  function sessions() {
    const list = S.bookings.filter((b) => b.learnerId === me()).sort((a, b) => a.start - b.start);
    if (!list.length) return `<h2>My sessions</h2><div class="empty">You haven't booked any sessions yet. Visit the marketplace to find one.</div>`;
    return `<h2>My sessions</h2><p class="note">Active bookings: ${L.activeCount(S, me())} of ${L.C.MAX_ACTIVE}. Cancel 2 or more hours ahead for a full refund; later cancellations refund 50%, rounded down.</p>
      <div class="panel tablewrap"><table><thead><tr><th>Booking ID</th><th>Skill</th><th>Mentor</th><th>Time</th><th>Credits</th><th>Status</th><th>Action</th></tr></thead><tbody>${list.map((b) => {
        let act = "";
        if (b.status === "Booked") act = `<button class="btn danger" data-act="cancel" data-id="${b.id}">Cancel</button>`;
        if (b.status === "Completed") act = b.rating !== null ? `<span class="stars">You rated ★ ${b.rating}</span>` :
          `<span class="rate"><label class="sr" for="r-${b.id}">Rating</label><select id="r-${b.id}"><option value="">Rate…</option>${[5, 4, 3, 2, 1].map((n) => `<option>${n}</option>`).join("")}</select>
           <button class="btn" data-act="rate" data-id="${b.id}">Submit</button></span>`;
        if (b.status === "Cancelled") act = `<span class="note">Refunded ${b.refund} of ${b.cost}</span>`;
        return `<tr><td>${b.id}</td><td>${esc(b.title)}</td><td>${esc(name(b.mentorId))}</td><td>${when(b.start)}</td><td>${b.cost}</td><td><span class="st ${b.status}">${b.status}</span></td><td>${act}</td></tr>`;
      }).join("")}</tbody></table></div>`;
  }

  // ---- mentor desk ----
  function mentor() {
    const mine = S.offers.filter((o) => o.mentorId === me());
    const bks = S.bookings.filter((b) => b.mentorId === me()).sort((a, b) => a.start - b.start);
    const opt = (arr) => arr.map((x) => `<option>${x}</option>`).join("");
    return `<h2>Mentor desk</h2><div class="panel"><h3>Create an offer</h3><div id="ferr" class="err" role="alert"></div>
      <div class="formgrid">
        <label>Title<input id="f-title" maxlength="60" placeholder="e.g. Excel formulas for projects"></label>
        <label>Category<select id="f-cat"><option value="">Choose…</option>${opt(L.C.CATEGORIES)}</select></label>
        <label>Level<select id="f-lvl"><option value="">Choose…</option>${opt(L.C.LEVELS)}</select></label>
        <label>Duration<select id="f-dur"><option value="30">30 minutes</option><option value="60">60 minutes</option></select></label>
        <label>Credit cost (1 to 5)<input id="f-cost" type="number" min="1" max="5" step="1" value="2"></label>
        <label>Add a time slot<input id="f-slot" type="datetime-local"></label></div>
      <p><button class="btn sec" data-act="addslot">Add slot</button></p><ul id="slotlist"></ul>
      <button class="btn" data-act="create">Publish offer</button></div>
      <h3>Bookings on your offers</h3>
      ${bks.length ? `<div class="panel tablewrap"><table><thead><tr><th>Starts</th><th>Skill</th><th>Learner</th><th>Booking ID</th><th>Credits</th><th>Status</th><th>Action</th></tr></thead><tbody>${bks.map((b) =>
        `<tr><td>${when(b.start)}</td><td>${esc(b.title)}</td><td>${esc(name(b.learnerId))}</td><td>${b.id}</td><td>${b.cost}</td><td><span class="st ${b.status}">${b.status}</span></td>
         <td>${b.status === "Booked" ? `<button class="btn" data-act="complete" data-id="${b.id}">Mark completed</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
        : `<div class="empty">No one has booked your offers yet.</div>`}
      <h3 style="margin-top:16px">Your offers</h3>
      ${mine.length ? `<div class="grid">${mine.map((o) => `<article class="card"><h3>${esc(o.title)}</h3><div class="chips"><span class="chip">${esc(o.category)}</span><span class="chip">${o.level}</span><span class="chip">${o.duration} min</span><span class="chip">${o.cost} cr</span></div>
        <span>${L.openSlots(o, Date.now()).length} open of ${o.slots.length} slots · ${o.ratingCount ? "★ " + L.avgRating(o).toFixed(1) : "no ratings"}</span></article>`).join("")}</div>`
        : `<div class="empty">You have no offers yet. Create one above.</div>`}`;
  }
  function paintSlots() {
    const ul = $("#slotlist"); if (!ul) return;
    ul.innerHTML = ui.slots.slice().sort((a, b) => a - b).map((t) => `<li>${when(t)} <button class="link" data-act="rmslot" data-t="${t}">remove</button></li>`).join("");
  }

  const views = { market, wallet, sessions, mentor };
  function render() {
    header();
    $("#main").innerHTML = views[ui.tab]();
    if (ui.tab === "mentor") paintSlots();
  }

  // ---- actions ----
  function csv() {
    const rows = [["Date", "Type", "Session", "Booking ID", "Amount"]].concat(S.ledger.filter((e) => e.memberId === me())
      .map((e) => [new Date(e.ts).toISOString(), e.type, e.title, e.bookingId, e.amount]));
    const safe = (c) => { c = String(c); return /^[=+\-@]/.test(c) && isNaN(c) ? "'" + c : c; };
    const text = rows.map((r) => r.map((c) => '"' + safe(c).replace(/"/g, '""') + '"').join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = "ledger-" + name(me()).split(" ")[0].toLowerCase() + ".csv"; a.click();
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act]"); if (!t) return;
    const act = t.dataset.act, id = t.dataset.id;
    if (act === "open") openOffer(id);
    else if (act === "close") $("#dlg").close();
    else if (act === "book") {
      const r = L.book(S, me(), id, t.dataset.slot);
      if (!r.ok) { openOffer(id, r.error, false); toast(r.error, "bad"); return; }
      save(); render();
      $("#dlg").innerHTML = `<h2>Booking confirmed</h2><p class="okmsg" role="alert">Booking ID: <strong>${r.booking.id}</strong></p>
        <p>${esc(r.booking.title)} with ${esc(name(r.booking.mentorId))}<br>${when(r.booking.start)} · ${r.booking.cost} credits deducted. New balance: ${L.bal(S, me())}.</p>
        <div class="row"><button class="btn sec" data-act="close">Close</button><button class="btn" data-act="goto" data-id="sessions">View my sessions</button></div>`;
    } else if (act === "goto") { $("#dlg").close(); ui.tab = id; render(); }
    else if (act === "cancel") {
      const b = S.bookings.find((x) => x.id === id), refund = L.refundFor(b, Date.now());
      if (!confirm("Cancel \"" + b.title + "\"? You will get " + refund + " of " + b.cost + " credits back" + (refund === b.cost ? " (full refund)." : " (50% refund, under 2 hours notice)."))) return;
      const r = L.cancel(S, me(), id); save(); render(); toast(r.ok ? "Cancelled. " + r.refund + " credit" + (r.refund === 1 ? "" : "s") + " refunded." : r.error, r.ok ? "good" : "bad");
    } else if (act === "rate") {
      const r = L.rate(S, me(), id, $("#r-" + id).value); if (r.ok) save(); render(); toast(r.ok ? "Thanks for rating!" : r.error, r.ok ? "good" : "bad");
    } else if (act === "complete") {
      const r = L.complete(S, me(), id); if (r.ok) save(); render(); toast(r.ok ? "Completed. " + r.booking.cost + " credits added to your wallet." : r.error, r.ok ? "good" : "bad");
    } else if (act === "addslot") {
      const v = $("#f-slot").value, ms = v ? new Date(v).getTime() : NaN;
      if (!Number.isFinite(ms)) return ($("#ferr").textContent = "Pick a date and time for the slot first.");
      if (ms <= Date.now()) return ($("#ferr").textContent = "A slot must be in the future.");
      if (!ui.slots.includes(ms)) ui.slots.push(ms); $("#ferr").textContent = ""; $("#f-slot").value = ""; paintSlots();
    } else if (act === "rmslot") { ui.slots = ui.slots.filter((x) => x !== Number(t.dataset.t)); paintSlots(); }
    else if (act === "create") {
      const r = L.createOffer(S, me(), { title: $("#f-title").value, category: $("#f-cat").value, level: $("#f-lvl").value,
        duration: $("#f-dur").value, cost: $("#f-cost").value, slots: ui.slots });
      if (!r.ok) { $("#ferr").textContent = r.error; toast(r.error, "bad"); return; }
      ui.slots = []; save(); render(); toast("Offer published in the marketplace.", "good");
    } else if (act === "csv") csv();
  });

  document.addEventListener("input", (e) => {
    const id = e.target.id; if (!["q", "cat", "lvl", "sort"].includes(id)) return;
    ui[id] = e.target.value; const pos = e.target.selectionStart; render();
    const el = $("#" + id); if (el) { el.focus(); if (id === "q" && pos != null) el.setSelectionRange(pos, pos); }
  });
  $("#member").addEventListener("change", (e) => { ui.member = e.target.value; ui.slots = []; saveMember(); render(); toast("Now acting as " + name(me()) + ".", "good"); });
  $("#tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { ui.tab = b.dataset.tab; render(); } });
  $("#reset").addEventListener("click", () => {
    if (!confirm("Reset all demo data (members, offers, bookings, ledger) to the starting state?")) return;
    S = L.seed(Date.now()); ui.slots = []; save(); render(); toast("Demo data reset.", "good");
  });

  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    S = load();
    if (!S.members.some((x) => x.id === ui.member)) ui.member = S.members[0].id;
    const a = document.activeElement;
    if (a && ["INPUT", "SELECT"].includes(a.tagName) && $("#main").contains(a)) header(); else { if ($("#dlg").open) $("#dlg").close(); render(); }
  });

  // ---- init ----
  S = load();
  let m = null; try { m = localStorage.getItem(MEM); } catch (e) {}
  ui.member = S.members.some((x) => x.id === m) ? m : S.members[0].id;
  $("#roll").textContent = (window.SKILLSWAP_CONFIG || {}).ROLL_NUMBER || "not set";
  save(); render();
  setInterval(() => { if (!$("#dlg").open && !["INPUT", "SELECT"].includes((document.activeElement || {}).tagName)) { header(); } }, 30000);
})();
