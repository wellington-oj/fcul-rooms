(() => {
  const $ = (s) => document.querySelector(s);
  const DAY0 = 7 * 60, DAY1 = 23 * 60;           // timeline 07:00–23:00
  const pad = (n) => String(n).padStart(2, "0");
  const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const toHM = (m) => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const bldOf = (r) => r.split(".")[0];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  let D = null;           // data
  let byRoomDay = {};     // room -> day -> lessons
  let rooms = [];
  let weekStart = null;

  const els = { date: $("#date"), from: $("#from"), to: $("#to"), bld: $("#bld"), q: $("#q"), seats: $("#seats"), room: $("#room") };
  let CAP = {};           // room -> seats
  const seatsTxt = (r) => (CAP[r] ? `${CAP[r]} seats` : "? seats");

  function setNow() {
    const n = new Date();
    els.date.value = iso(n);
    const m = Math.floor((n.getHours() * 60 + n.getMinutes()) / 15) * 15;
    els.from.value = toHM(Math.max(m, DAY0));
    els.to.value = toHM(Math.min(Math.max(m, DAY0) + 120, DAY1));
  }

  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    for (const k of ["date", "from", "to", "bld", "q", "seats"]) if (h.get(k) != null) els[k].value = h.get(k);
    if (h.get("room")) els.room.value = h.get("room");
    if (h.get("tab")) showTab(h.get("tab"), false);
  }
  function writeHash() {
    const h = new URLSearchParams();
    for (const k of ["date", "from", "to", "bld", "q", "seats"]) if (els[k].value) h.set(k, els[k].value);
    if (els.room.value) h.set("room", els.room.value);
    h.set("tab", document.querySelector(".tabs .on").dataset.tab);
    history.replaceState(null, "", "#" + h.toString());
  }

  function lessonsOn(room, day) { return (byRoomDay[room] && byRoomDay[room][day]) || []; }
  function courseName(l) { return D.courses[l[3]].n; }
  function lessonText(l) { return `${l[1]}–${l[2]} ${courseName(l)} · ${l[4]}`; }

  function matchesQuery(room) {
    const q = els.q.value.trim().toLowerCase();
    if (!q) return true;
    if (room.toLowerCase().includes(q)) return true;
    const day = els.date.value;
    return lessonsOn(room, day).some((l) => courseName(l).toLowerCase().includes(q));
  }
  function filteredRooms() {
    const b = els.bld.value, min = +els.seats.value || 0;
    return rooms.filter((r) => (!b || bldOf(r) === b) && (!min || (CAP[r] || 0) >= min) && matchesQuery(r));
  }

  // ---------- Free rooms ----------
  function renderFree() {
    const day = els.date.value, a = toMin(els.from.value || "00:00"), b = toMin(els.to.value || "23:59");
    const free = [], busy = [];
    for (const r of filteredRooms()) {
      const ls = lessonsOn(r, day);
      const clash = ls.filter((l) => toMin(l[1]) < b && toMin(l[2]) > a);
      if (clash.length) busy.push([r, clash]);
      else {
        const before = ls.filter((l) => toMin(l[2]) <= a).pop();
        const after = ls.find((l) => toMin(l[1]) >= b);
        free.push([r, before, after]);
      }
    }
    const dlabel = new Date(day + "T12:00").toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" });
    $("#free-summary").innerHTML = `<b>${free.length}</b> rooms free ${esc(dlabel)}, ${esc(els.from.value)}–${esc(els.to.value)}`;
    $("#free-list").innerHTML = groupCards(free, ([r, bef, aft]) => {
      const fromT = bef ? bef[2] : "start of day", toT = aft ? aft[1] : "end of day";
      return `<div class="card free" data-room="${esc(r)}"><div class="r">${esc(r)} <span class="cap">${esc(seatsTxt(r))}</span></div><div class="m">free ${esc(fromT)} → ${esc(toT)}</div></div>`;
    }) || `<p class="empty">No free rooms with these filters.</p>`;
    $("#busy-summary").textContent = `${busy.length} rooms with a class in this interval`;
    $("#busy-list").innerHTML = groupCards(busy, ([r, cl]) =>
      `<div class="card busy" data-room="${esc(r)}"><div class="r">${esc(r)} <span class="cap">${esc(seatsTxt(r))}</span></div>${cl.map((l) => `<div class="m">${esc(lessonText(l))}</div>`).join("")}</div>`);
  }
  function groupCards(list, fn) {
    let out = "", cur = null;
    for (const it of list) {
      const b = bldOf(it[0]);
      if (b !== cur) { cur = b; out += `<div class="bgroup">Edifício C${esc(b)}</div>`; }
      out += fn(it);
    }
    return out;
  }

  // ---------- Day grid ----------
  const pct = (m) => ((m - DAY0) / (DAY1 - DAY0)) * 100;
  function renderGrid() {
    const day = els.date.value, a = toMin(els.from.value || "00:00"), b = toMin(els.to.value || "23:59");
    let h = `<div class="grow-row head"><div class="lbl"></div><div class="track">`;
    for (let m = DAY0 + 60; m < DAY1; m += 60) h += `<span class="t" style="left:${pct(m)}%">${m / 60}h</span>`;
    h += `</div></div>`;
    const list = filteredRooms();
    for (const r of list) {
      h += `<div class="grow-row"><div class="lbl" data-room="${esc(r)}">${esc(r)}<span class="cap">${CAP[r] ? esc(CAP[r]) : "?"}</span></div><div class="track">`;
      for (let m = DAY0 + 60; m < DAY1; m += 60) h += `<span class="hr" style="left:${pct(m)}%"></span>`;
      h += `<span class="selbox" style="left:${pct(Math.max(a, DAY0))}%;width:${pct(Math.min(b, DAY1)) - pct(Math.max(a, DAY0))}%"></span>`;
      for (const l of lessonsOn(r, day)) {
        const s = Math.max(toMin(l[1]), DAY0), e = Math.min(toMin(l[2]), DAY1);
        h += `<span class="les" style="left:${pct(s)}%;width:${pct(e) - pct(s)}%" data-tip="${esc(r + " · " + lessonText(l))}">${esc(courseName(l))}</span>`;
      }
      h += `</div></div>`;
    }
    $("#grid").innerHTML = list.length ? h : `<p class="empty" style="padding:16px">No rooms match.</p>`;
  }

  // ---------- Room week ----------
  function mondayOf(d) { const x = new Date(d); x.setHours(12); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); return x; }
  function renderWeek() {
    const r = els.room.value;
    if (!weekStart) weekStart = mondayOf(new Date(els.date.value + "T12:00"));
    const days = [...Array(6)].map((_, i) => { const x = new Date(weekStart); x.setDate(x.getDate() + i); return x; });
    $("#roomcap").textContent = seatsTxt(r);
    $("#weeklabel").textContent = `${days[0].toLocaleDateString("pt-PT", { day: "numeric", month: "short" })} – ${days[5].toLocaleDateString("pt-PT", { day: "numeric", month: "short", year: "numeric" })}`;
    const H = 700, y = (m) => ((m - DAY0) / (DAY1 - DAY0)) * H;
    let h = `<div class="col times"><div class="dh">&nbsp;</div><div class="body">`;
    for (let m = DAY0 + 60; m < DAY1; m += 60) h += `<span class="tl" style="top:${y(m)}px">${m / 60}h</span>`;
    h += `</div></div>`;
    const today = iso(new Date());
    for (const d of days) {
      const ds = iso(d);
      h += `<div class="col"><div class="dh ${ds === today ? "today" : ""}">${d.toLocaleDateString("pt-PT", { weekday: "short", day: "numeric" })}</div><div class="body">`;
      for (let m = DAY0 + 60; m < DAY1; m += 60) h += `<span class="hr" style="top:${y(m)}px"></span>`;
      for (const l of lessonsOn(r, ds)) {
        const s = toMin(l[1]), e = toMin(l[2]);
        h += `<div class="les" style="top:${y(s)}px;height:${y(e) - y(s)}px" data-tip="${esc(lessonText(l))}"><b>${esc(l[1])}–${esc(l[2])}</b>${esc(courseName(l))}<br>${esc(l[4])}</div>`;
      }
      h += `</div></div>`;
    }
    $("#week").innerHTML = h;
  }

  // ---------- Tabs & events ----------
  function showTab(t, rerender = true) {
    document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    document.querySelectorAll(".tab").forEach((s) => (s.hidden = s.id !== "tab-" + t));
    if (rerender) render();
  }
  function render() {
    if (!D) return;
    const t = document.querySelector(".tabs .on").dataset.tab;
    if (t === "free") renderFree(); else if (t === "grid") renderGrid(); else renderWeek();
    writeHash();
  }
  function openRoom(r) { els.room.value = r; weekStart = null; showTab("room"); }

  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  for (const k of ["date", "from", "to", "bld", "q", "seats"]) els[k].addEventListener("input", () => { if (k === "date") weekStart = null; render(); });
  els.room.addEventListener("change", render);
  $("#now").addEventListener("click", () => { setNow(); weekStart = null; render(); });
  $("#prev").addEventListener("click", () => { weekStart.setDate(weekStart.getDate() - 7); renderWeek(); });
  $("#next").addEventListener("click", () => { weekStart.setDate(weekStart.getDate() + 7); renderWeek(); });
  document.addEventListener("click", (e) => { const c = e.target.closest("[data-room]"); if (c) openRoom(c.dataset.room); });
  const tip = $("#tip");
  document.addEventListener("mousemove", (e) => {
    const t = e.target.closest("[data-tip]");
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip; tip.hidden = false;
    tip.style.left = Math.min(e.clientX + 12, innerWidth - 330) + "px"; tip.style.top = e.clientY + 14 + "px";
  });

  // ---------- Load ----------
  setNow();
  const capP = fetch("data/capacities.csv", { cache: "no-cache" }).then((r) => (r.ok ? r.text() : "")).catch(() => "").then((t) => {
    for (const line of t.split(/\r?\n/).slice(1)) {
      const [room, seats] = line.split(",");
      if (room && +seats > 0) CAP[room.trim()] = +seats;
    }
  });
  Promise.all([fetch("data/schedule.json", { cache: "no-cache" }).then((r) => r.json()), capP]).then(([data]) => {
    D = data;
    rooms = Object.keys(D.rooms).sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    for (const r of rooms) {
      const m = (byRoomDay[r] = {});
      for (const l of D.rooms[r]) (m[l[0]] = m[l[0]] || []).push(l);
    }
    const blds = [...new Set(rooms.map(bldOf))].sort((a, b) => a - b);
    els.bld.innerHTML += blds.map((b) => `<option value="${esc(b)}">C${esc(b)}</option>`).join("");
    els.room.innerHTML = rooms.map((r) => `<option>${esc(r)}</option>`).join("");
    const g = new Date(D.generated);
    $("#gen").textContent = `Data scraped ${g.toLocaleString("pt-PT", { dateStyle: "medium", timeStyle: "short" })} · ${rooms.length} rooms (${rooms.filter((r) => CAP[r]).length} with seat counts) · ${D.courses.length} courses.`;
    if (D.repo) $("#repo").href = D.repo;
    readHash();
    render();
  }).catch((e) => { $("#free-summary").textContent = "Could not load data/schedule.json: " + e; });
})();
