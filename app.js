(() => {
  "use strict";
  const CFG = window.JOBDASH_CONFIG;
  const $ = (id) => document.getElementById(id);
  const STATUS_ORDER = ["New", "Applied", "Interview", "Offer", "Rejected", "Blocked", "Expired", "Not interested"];
  const STATUS_COLOR = {
    "New": "var(--c-new)", "Applied": "var(--c-applied)", "Interview": "var(--c-interview)",
    "Offer": "var(--c-offer)", "Rejected": "var(--c-rejected)", "Blocked": "var(--c-blocked)",
    "Expired": "var(--c-expired)", "Not interested": "var(--c-skip)"
  };
  const PALETTE = ["#5eead4", "#60a5fa", "#fbbf24", "#a78bfa", "#fb923c", "#8a93a6"];
  const NS = "http://www.w3.org/2000/svg";

  let allRows = [];
  let rows = [];
  let state = { q: "", status: "All", sortKey: "Ref", sortDir: 1, track: "All" };
  const isFT = (r) => /full[- ]?time/i.test(r["Type"] || "");
  const trackOf = (r) => isFT(r) ? "Full-time" : "Werkstudent";
  function applyTrack() { rows = state.track === "All" ? allRows : allRows.filter((r) => trackOf(r) === state.track); }
  let lastGood = 0;

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const fmtDate = (s) => isDate(s) ? new Date(s + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : (s || "–");
  const safeUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };
  const el = (name, attrs = {}, html) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; };
  const statusColor = (s) => STATUS_COLOR[s] || "var(--c-skip)";

  // RFC-4180-ish CSV parser (handles quotes, commas, newlines inside quotes)
  function parseCSV(text) {
    const out = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; out.push(row); row = []; }
      else f += c;
    }
    if (f.length || row.length) { row.push(f); out.push(row); }
    return out.filter((r) => r.some((x) => x.trim() !== ""));
  }
  function toObjects(csv) {
    const [head, ...body] = parseCSV(csv);
    if (!head) return [];
    return body.map((r) => { const o = {}; head.forEach((h, i) => { o[h.trim()] = (r[i] ?? "").trim(); }); return o; })
      .filter((o) => o["Ref"] || o["Company"]);
  }

  // ---------- data ----------
  async function load(manual) {
    if (!CFG.csvUrl) { $("dot").className = "dot err"; $("sync").textContent = "Not connected"; $("stats").innerHTML = '<div class="card" style="grid-column:1/-1">No data source yet. Publish the sheet\'s <b>Public</b> tab as CSV and paste its link into <code>config.js</code>.</div>'; return; }
    $("sync").textContent = manual ? "Refreshing…" : $("sync").textContent;
    try {
      const url = CFG.csvUrl + (CFG.csvUrl.includes("?") ? "&" : "?") + "t=" + Date.now();
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = toObjects(await res.text());
      if (!data.length && !lastGood) { allRows = []; applyTrack(); lastGood = Date.now(); $("dot").className = "dot live"; render(); $("stats").insertAdjacentHTML("afterbegin", '<div class="card" style="grid-column:1/-1">Connected. No jobs in the pipeline yet; they appear after the first run.</div>'); return; }
      allRows = data; applyTrack(); lastGood = Date.now();
      $("dot").className = "dot live";
      render();
    } catch (e) {
      $("dot").className = "dot err";
      $("sync").textContent = lastGood ? "Offline · showing last data" : "Couldn’t load data · retry";
      if (!lastGood) $("stats").innerHTML = '<div class="card" style="grid-column:1/-1">Couldn’t reach the sheet. Click the pill at the top to retry.</div>';
    }
  }
  function tickClock() {
    if (!lastGood) return;
    const s = Math.round((Date.now() - lastGood) / 1000);
    if ($("dot").className.includes("err")) return;
    $("sync").textContent = s < 5 ? "Live · just now" : s < 60 ? `Live · ${s}s ago` : `Live · ${Math.floor(s / 60)}m ago`;
  }

  // ---------- derived ----------
  const hasApplied = (r) => !!r["Applied on"] || ["Applied", "Interview", "Offer", "Rejected"].includes(r["Status"]);
  function statusList() {
    const set = new Set(rows.map((r) => r["Status"] || "New"));
    return [...STATUS_ORDER.filter((s) => set.has(s)), ...[...set].filter((s) => !STATUS_ORDER.includes(s)).sort()];
  }
  function countBy(fn) { const m = new Map(); rows.forEach((r) => { const k = fn(r); m.set(k, (m.get(k) || 0) + 1); }); return m; }

  // ---------- render ----------
  function render() {
    tickClock();
    renderStats(); renderActivity(); renderFunnel(); renderSource(); renderFit(); renderAttention();
    renderChips(); renderBoard(); renderTable();
  }

  function spark(values, color) {
    const w = 120, h = 46, max = Math.max(1, ...values);
    const pts = values.map((v, i) => [i * (w / Math.max(1, values.length - 1)), h - 6 - (v / max) * (h - 14)]);
    const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="g${color.replace(/\W/g, "")}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${w} ${h} L0 ${h} Z" fill="url(#g${color.replace(/\W/g, "")})"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  function lastNDays(n, key) {
    const end = todayStr(); const days = [];
    for (let i = n - 1; i >= 0; i--) days.push(addDays(end, -i));
    return days.map((d) => rows.filter((r) => r[key] === d).length);
  }

  function renderStats() {
    const total = rows.length;
    const applied = rows.filter(hasApplied).length;
    const interviews = rows.filter((r) => ["Interview", "Offer"].includes(r["Status"])).length;
    const replied = rows.filter((r) => ["Interview", "Offer", "Rejected"].includes(r["Status"])).length;
    const rate = applied ? Math.round((replied / applied) * 100) : 0;
    const wk = addDays(todayStr(), -7);
    const newWeek = rows.filter((r) => isDate(r["Found on"]) && r["Found on"] >= wk).length;
    const cards = [
      ["Jobs tracked", total, `${newWeek} found in the last 7 days`, spark(lastNDays(14, "Found on"), "#5eead4")],
      ["Applications sent", applied, total ? `${Math.round((applied / total) * 100)}% of tracked jobs` : "", spark(lastNDays(14, "Applied on"), "#60a5fa")],
      ["Interviews & offers", interviews, interviews ? "Active conversations" : "None yet", ""],
      ["Response rate", rate + "%", `${replied} of ${applied} applications answered`, ""]
    ];
    $("stats").innerHTML = cards.map(([l, v, h, s]) => `<article class="card stat"><div class="lbl">${esc(l)}</div><div class="val">${esc(v)}</div><div class="hint">${esc(h)}</div>${s}</article>`).join("");
  }

  function renderActivity() {
    const found = rows.map((r) => r["Found on"]).filter(isDate);
    const applied = rows.map((r) => r["Applied on"]).filter(isDate);
    const all = [...found, ...applied].sort();
    const host = $("chart-activity");
    if (!all.length) { host.innerHTML = '<p class="muted">No dated activity yet.</p>'; return; }
    const start = all[0], end = todayStr() > all[all.length - 1] ? todayStr() : all[all.length - 1];
    const days = []; for (let d = start; d <= end; d = addDays(d, 1)) { days.push(d); if (days.length > 120) break; }
    const cum = (arr) => { let c = 0; return days.map((d) => (c += arr.filter((x) => x === d).length)); };
    const A = cum(found), B = cum(applied);
    const W = Math.max(280, Math.round(host.clientWidth || 640)), H = W < 480 ? 200 : 230, L = 30, R = 10, T = 12, Bt = 28;
    const max = Math.max(1, ...A, ...B); const step = Math.max(1, Math.ceil(max / 4));
    const top = Math.ceil(max / step) * step;
    const x = (i) => L + (days.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (days.length - 1));
    const y = (v) => T + (H - T - Bt) * (1 - v / top);
    const line = (a) => a.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join(" ");
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": "Cumulative jobs found and applications sent per day" });
    svg.innerHTML = `<defs><linearGradient id="ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5eead4" stop-opacity=".3"/><stop offset="1" stop-color="#5eead4" stop-opacity="0"/></linearGradient></defs>`;
    for (let v = 0; v <= top; v += step) {
      svg.appendChild(el("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: "#1d222d", "stroke-width": 1 }));
      svg.appendChild(el("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end", fill: "#5b6477", "font-size": 11, "font-family": "JetBrains Mono,monospace" }, v));
    }
    const every = Math.max(1, Math.ceil(days.length / (W < 480 ? 4 : 8)));
    days.forEach((d, i) => { if (i % every === 0 || i === days.length - 1) svg.appendChild(el("text", { x: x(i), y: H - 8, "text-anchor": i === days.length - 1 && days.length > 1 ? "end" : i === 0 && days.length > 1 ? "start" : "middle", fill: "#5b6477", "font-size": 11 }, esc(fmtDate(d)))); });
    if (days.length > 1) svg.appendChild(el("path", { d: line(A) + ` L${x(days.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`, fill: "url(#ga)" }));
    svg.appendChild(el("path", { d: line(A), fill: "none", stroke: "#5eead4", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    svg.appendChild(el("path", { d: line(B), fill: "none", stroke: "#60a5fa", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    const dotAt = (a, c) => { const i = days.length - 1; svg.appendChild(el("circle", { cx: x(i), cy: y(a[i]), r: 4, fill: c, stroke: "#0e1117", "stroke-width": 2 })); };
    dotAt(A, "#5eead4"); dotAt(B, "#60a5fa");
    host.replaceChildren(svg);
    $("legend-activity").innerHTML = `<span><i style="background:#5eead4"></i>Found</span><span><i style="background:#60a5fa"></i>Applied</span>`;
  }

  function renderFunnel() {
    const m = countBy((r) => r["Status"] || "New"); const list = statusList(); const max = Math.max(1, ...m.values());
    $("chart-funnel").innerHTML = list.map((s) => `<div class="bar-row"><span class="name">${esc(s)}</span><span class="track"><span class="fill" style="width:${(m.get(s) / max) * 100}%;background:${statusColor(s)}"></span></span><span class="n">${m.get(s)}</span></div>`).join("");
  }

  function renderSource() {
    const m = countBy((r) => (r["Source"] || "Other").replace(/\s*\(.*\)\s*$/, "").trim() || "Other");
    let items = [...m.entries()].sort((a, b) => b[1] - a[1]);
    if (items.length > 5) { const rest = items.slice(5).reduce((a, b) => a + b[1], 0); items = [...items.slice(0, 5), ["Other", rest]]; }
    const total = items.reduce((a, b) => a + b[1], 0) || 1;
    const R0 = 42, C = 2 * Math.PI * R0; let off = 0;
    const segs = items.map(([k, v], i) => { const len = (v / total) * C; const s = `<circle cx="59" cy="59" r="${R0}" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="14" stroke-dasharray="${Math.max(0, len - 2)} ${C - Math.max(0, len - 2)}" stroke-dashoffset="${-off}" transform="rotate(-90 59 59)"/>`; off += len; return s; }).join("");
    $("chart-source").innerHTML = `<svg viewBox="0 0 118 118" role="img" aria-label="Jobs by source"><circle cx="59" cy="59" r="${R0}" fill="none" stroke="#161a23" stroke-width="14"/>${segs}<text x="59" y="64" text-anchor="middle" fill="#e8ebf2" font-size="18" font-weight="600" font-family="JetBrains Mono,monospace">${rows.length}</text></svg><div class="d-legend">${items.map(([k, v], i) => `<div title="${esc(k)}"><i style="background:${PALETTE[i % PALETTE.length]}"></i><span>${esc(k)}</span><b>${v}</b></div>`).join("")}</div>`;
  }

  function renderFit() {
    const scores = rows.map((r) => num(r["Fit score"])).filter((n) => n !== null);
    const bins = Array.from({ length: 11 }, () => 0); scores.forEach((s) => { bins[Math.min(10, Math.max(0, Math.round(s)))]++; });
    const avg = scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : "–";
    $("fit-avg").textContent = `avg ${avg}`;
    const W = 300, H = 150, Bt = 22, max = Math.max(1, ...bins), bw = W / 11;
    const bars = bins.map((v, i) => { const h = (v / max) * (H - Bt - 8); const c = i >= 8 ? "#5eead4" : i >= 6 ? "#fbbf24" : "#3a4256"; return `<rect x="${i * bw + 4}" y="${H - Bt - h}" width="${bw - 8}" height="${Math.max(h, v ? 2 : 0)}" rx="3" fill="${c}"><title>Score ${i}: ${v}</title></rect><text x="${i * bw + bw / 2}" y="${H - 6}" text-anchor="middle" fill="#5b6477" font-size="10" font-family="JetBrains Mono,monospace">${i}</text>`; }).join("");
    $("chart-fit").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fit score distribution">${bars}</svg>`;
  }

  function renderAttention() {
    const t = todayStr(), soon = addDays(t, 7), items = [];
    rows.forEach((r) => {
      const st = r["Status"];
      if (st === "Interview") items.push([r, "Interview in progress", "var(--c-interview)", 0]);
      else if (st === "Applied" && isDate(r["Follow-up due"]) && r["Follow-up due"] <= t) items.push([r, "Follow-up due " + fmtDate(r["Follow-up due"]), "var(--c-applied)", 1]);
      else if (st === "New" && isDate(r["Deadline"]) && r["Deadline"] >= t && r["Deadline"] <= soon) items.push([r, "Deadline " + fmtDate(r["Deadline"]), "var(--c-blocked)", 2]);
    });
    items.sort((a, b) => a[3] - b[3]);
    $("attention").innerHTML = items.length ? items.slice(0, 5).map(([r, why, c], i) => `<li data-i="${esc(r["Ref"])}"><span class="tag" style="color:${c};border-color:${c}">${esc(r["Ref"])}</span><div><div>${esc(r["Company"])}</div><div class="t">${esc(why)}</div></div></li>`).join("") + (items.length > 5 ? `<li class="none">+${items.length - 5} more</li>` : "") : '<li class="none">Nothing urgent right now.</li>';
  }

  function fitClass(n) { return n >= 8 ? "hi" : n >= 6 ? "mid" : "lo"; }
  function matches(r) {
    if (state.status !== "All" && (r["Status"] || "New") !== state.status) return false;
    if (!state.q) return true;
    return [r["Ref"], r["Company"], r["Title"], r["Location"], r["Source"], r["Type"]].join(" ").toLowerCase().includes(state.q);
  }

  function renderChips() {
    const m = countBy((r) => r["Status"] || "New");
    const chips = ["All", ...statusList()];
    $("chips").innerHTML = chips.map((s) => `<button class="chip" type="button" data-s="${esc(s)}" aria-pressed="${state.status === s}">${esc(s)} ${s === "All" ? rows.length : m.get(s)}</button>`).join("");
  }

  function renderBoard() {
    const list = rows.filter((r) => !state.q || matches({ ...r, Status: state.status === "All" ? r["Status"] : state.status }));
    const cols = statusList().filter((s) => state.status === "All" || s === state.status);
    $("board-count").textContent = `${list.length} cards`;
    $("board").innerHTML = cols.map((s) => {
      const items = list.filter((r) => (r["Status"] || "New") === s).sort((a, b) => (num(b["Fit score"]) ?? -1) - (num(a["Fit score"]) ?? -1));
      return `<div class="col"><div class="col-h"><i style="background:${statusColor(s)}"></i>${esc(s)}<span class="c">${items.length}</span></div><div class="col-body">${items.map((r) => { const f = num(r["Fit score"]); return `<button type="button" class="job" data-i="${esc(r["Ref"])}"><div class="co"><span>${isFT(r) ? '<b class="ft">FT</b> ' : ""}${esc(r["Company"])}</span>${f !== null ? `<span class="fit ${fitClass(f)}">${esc(f)}</span>` : ""}</div><div class="ti">${esc(r["Title"])}</div><div class="meta"><span>${esc(r["Ref"])}</span><span>·</span><span>${esc(r["Location"] || "")}</span></div></button>`; }).join("") || '<div class="muted" style="padding:8px 6px">Empty</div>'}</div></div>`;
    }).join("");
  }

  const COLS = [["Ref", "Ref"], ["Company", "Company"], ["Title", "Role"], ["Location", "Location"], ["Fit score", "Fit"], ["Status", "Status"], ["Applied on", "Applied"]];
  function renderTable() {
    $("thead").innerHTML = COLS.map(([k, l]) => `<th data-k="${esc(k)}" ${state.sortKey === k ? `aria-sort="${state.sortDir > 0 ? "ascending" : "descending"}" data-arrow="${state.sortDir > 0 ? "↑" : "↓"}"` : ""}>${esc(l)}</th>`).join("");
    const k = state.sortKey, d = state.sortDir;
    const list = rows.filter(matches).sort((a, b) => {
      const av = a[k] ?? "", bv = b[k] ?? "";
      const an = num(av), bn = num(bv);
      return (an !== null && bn !== null ? an - bn : String(av).localeCompare(String(bv), undefined, { numeric: true })) * d;
    });
    $("tbody").innerHTML = list.map((r) => { const f = num(r["Fit score"]); const s = r["Status"] || "New"; return `<tr data-i="${esc(r["Ref"])}"><td class="c-ref"><span class="ref">${esc(r["Ref"])}</span>${isFT(r) ? ' <b class="ft">FT</b>' : ""}</td><td class="c-co">${esc(r["Company"])}</td><td class="ti c-ti">${esc(r["Title"])}</td><td class="c-loc">${esc(r["Location"])}</td><td class="c-fit">${f !== null ? `<span class="fit ${fitClass(f)}">${esc(f)}</span>` : "–"}</td><td class="c-st"><span class="st"><i style="background:${statusColor(s)}"></i>${esc(s)}</span></td><td class="c-ap">${r["Applied on"] ? "Applied " + esc(fmtDate(r["Applied on"])) : ""}</td></tr>`; }).join("");
    $("sortSel").value = [...$("sortSel").options].some((o) => o.value === state.sortKey + ":" + state.sortDir) ? state.sortKey + ":" + state.sortDir : $("sortSel").value;
    $("empty").hidden = list.length > 0;
  }

  // ---------- drawer ----------
  function openJob(ref) {
    const r = rows.find((x) => x["Ref"] === ref); if (!r) return;
    const s = r["Status"] || "New", link = safeUrl(r["Link"]);
    const kv = [["Status", `<span class="st"><i style="background:${statusColor(s)}"></i>${esc(s)}</span>`], ["Location", esc(r["Location"])], ["Work mode", esc(r["Work mode"])], ["Type", esc(r["Type"])], ["Hours/week", esc(r["Hours/week"])], ["German needed", esc(r["German needed"])], ["Source", esc(r["Source"])], ["Found", esc(fmtDate(r["Found on"]))], ["Posted", esc(fmtDate(r["Posted on"]))], ["Applied", esc(fmtDate(r["Applied on"]))], ["Fit score", esc(r["Fit score"] || "–")]].filter(([, v]) => v && v !== "–");
    $("d-body").innerHTML = `<div class="d-ref">${esc(r["Ref"])}</div><h2 id="d-title">${esc(r["Company"])}</h2><div class="muted">${esc(r["Title"])}</div><dl class="kv">${kv.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>${r["Why"] ? `<div class="why">${esc(r["Why"])}</div>` : ""}${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open posting ↗</a>` : ""}`;
    document.body.style.overflow = "hidden"; $("drawer").classList.add("open"); $("drawer").setAttribute("aria-hidden", "false"); $("d-close").focus();
  }
  function closeJob() { document.body.style.overflow = ""; $("drawer").classList.remove("open"); $("drawer").setAttribute("aria-hidden", "true"); }

  // ---------- events ----------
  document.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip"); if (chip) { state.status = chip.dataset.s; renderChips(); renderBoard(); renderTable(); return; }
    const th = e.target.closest("th[data-k]"); if (th) { const k = th.dataset.k; state.sortDir = state.sortKey === k ? -state.sortDir : 1; state.sortKey = k; renderTable(); return; }
    const hit = e.target.closest("[data-i]"); if (hit && !hit.classList.contains("none")) { openJob(hit.dataset.i); return; }
    if (e.target.id === "scrim" || e.target.id === "d-close") closeJob();
  });
  $("sortSel").addEventListener("change", (e) => { const [k, d] = e.target.value.split(":"); state.sortKey = k; state.sortDir = parseInt(d, 10); renderTable(); });
  let rz; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (rows.length) renderActivity(); }, 150); });
  $("q").addEventListener("input", (e) => { state.q = e.target.value.trim().toLowerCase(); renderBoard(); renderTable(); });
  $("refresh").addEventListener("click", () => load(true));
  $("track").addEventListener("click", (e) => { const b = e.target.closest("button[data-t]"); if (!b) return; state.track = b.dataset.t; state.status = "All"; [...$("track").children].forEach((x) => x.setAttribute("aria-pressed", String(x === b))); applyTrack(); render(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeJob();
    if (e.key === "/" && document.activeElement !== $("q")) { e.preventDefault(); $("q").focus(); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastGood > 15000) load(); });

  $("stats").innerHTML = '<div class="skeleton"></div>'.repeat(4);
  load();
  setInterval(() => load(), CFG.refreshMs);
  setInterval(tickClock, 1000);
})();
