const state = { data: null, q: "", filter: "all", country: "all", sort: "id", openId: null, tab: "linkedin", shown: 60 };
const PAGE = 60;
const API = window.API_URL || (location.pathname.startsWith("/5000") ? "/api/clients5000" : "/api/clients");

const $ = (sel, root = document) => root.querySelector(sel);

const PLATFORMS = {
  linkedin: { label: "LinkedIn", short: "in", cls: "in" },
  instagram: { label: "Instagram", short: "ig", cls: "ig" },
  twitter: { label: "X / Twitter", short: "X", cls: "x" },
  facebook: { label: "Facebook", short: "f", cls: "f" },
};

const CHIPS = [
  { key: "all", label: "All", count: (s) => s.clients },
  { key: "linkedin", label: "LinkedIn", count: (s) => s.linkedin },
  { key: "instagram", label: "Instagram", count: (s) => s.instagram },
  { key: "twitter", label: "X / Twitter", count: (s) => s.twitter },
  { key: "facebook", label: "Facebook", count: (s) => s.facebook },
  { key: "unmatched", label: "No match", count: (s) => s.unmatched },
];

const DASH = "\u2014";
const DOT = " \u00b7 ";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const fmt = (n) => (n === null || n === undefined ? DASH : Number(n).toLocaleString("en-US"));
const dateStr = (v) => (v ? String(v).slice(0, 10) : DASH);

function initials(name) {
  const parts = (name || "?").split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return parts.slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

/* ---------------- filtering ---------------- */

function haystack(c) {
  const parts = [c.name, c.email, c.city, c.country_name, c.country];
  (c.linkedin.candidates || []).forEach((x) => parts.push(x.name, x.location, x.experience, x.education, x.url));
  ["instagram", "twitter", "facebook"].forEach((k) => {
    const p = c[k] && c[k].profile;
    if (p) parts.push(p.handle, p.display_name, p.name, p.biography, p.url);
    ((c[k] && c[k].tried) || []).forEach((t) => parts.push(t.handle));
  });
  return parts.filter(Boolean).join(" ").toLowerCase();
}

function matches(c) {
  if (state.country !== "all" && c.country !== state.country) return false;
  const f = c.summary.flags;
  if (state.filter === "linkedin" && !f.linkedin) return false;
  if (state.filter === "instagram" && !f.instagram) return false;
  if (state.filter === "twitter" && !f.twitter) return false;
  if (state.filter === "facebook" && !f.facebook) return false;
  if (state.filter === "unmatched" && c.summary.platforms_found > 0) return false;
  if (state.q && !haystack(c).includes(state.q.toLowerCase())) return false;
  return true;
}

function sortClients(list) {
  const s = state.sort;
  return [...list].sort((a, b) => {
    if (s === "name") return a.name.localeCompare(b.name);
    if (s === "platforms") return b.summary.platforms_found - a.summary.platforms_found || a.id - b.id;
    if (s === "followers") return b.summary.max_followers - a.summary.max_followers || a.id - b.id;
    return a.id - b.id;
  });
}

/* ---------------- card summaries ---------------- */

function liSummary(c) {
  const li = c.linkedin;
  if (li.candidates.length) {
    const inC = li.candidates.filter((x) => x.in_country);
    const top = inC[0] || li.candidates[0];
    return {
      badge: inC.length ? "strong" : "plausible",
      main: li.candidates.length + (li.candidates.length === 1 ? " candidate" : " candidates"),
      sub: (inC.length ? inC.length + " in-country" + DOT : "") + (top.name || "unnamed") + (top.apify && top.apify.headline ? " \u2014 " + top.apify.headline : top.location ? DOT + top.location : ""),
    };
  }
  if (li.errors.length) {
    return { badge: "weak", main: "name search errored", sub: li.errors.map((e) => e.query).join(", "), miss: true };
  }
  return { badge: null, main: "no match", sub: "", miss: true };
}

function socialSummary(c, key) {
  const p = c[key];
  if (p.status === "found") {
    const pr = p.profile;
    const parts = [];
    if (pr.display_name) parts.push(pr.display_name);
    if (pr.followers !== null && pr.followers !== undefined) parts.push(fmt(pr.followers) + " followers");
    return { badge: pr.signal.label, main: pr.handle || "(no handle)", sub: parts.join(DOT) };
  }
  if (p.status === "not_found") {
    const tried = (p.tried || []).map((t) => t.handle).filter(Boolean);
    return { badge: null, main: "not found", sub: tried.length ? "tried " + tried.join(", ") : "", miss: true };
  }
  return { badge: null, main: "untested", sub: "", miss: true };
}

function fbSummary(c) {
  if (c.facebook.status === "found") {
    const pr = c.facebook.profile;
    return { badge: pr.signal.label, main: pr.display_name || "profile", sub: pr.url || "" };
  }
  return { badge: null, main: "no data", sub: "needs profile URL", miss: true };
}

/* ---------------- render: stats / chips / grid ---------------- */

function renderStats() {
  const s = state.data.stats;
  const items = [
    { label: "Clients", value: s.clients, filter: "all" },
    { label: "LinkedIn", value: s.linkedin, hint: s.linkedin_in_country + " in-country", filter: "linkedin" },
    { label: "Instagram", value: s.instagram, filter: "instagram" },
    { label: "X / Twitter", value: s.twitter, filter: "twitter" },
    { label: "Facebook", value: s.facebook, filter: "facebook" },
    { label: "No match", value: s.unmatched, filter: "unmatched" },
  ];
  $("#stats").innerHTML = items.map((i) => `
    <button class="stat ${state.filter === i.filter ? "active" : ""}" data-filter="${i.filter}">
      <span class="stat-value">${i.value}</span>
      <span class="stat-label">${esc(i.label)}</span>
      ${i.hint ? `<span class="stat-hint">${esc(i.hint)}</span>` : ""}
    </button>`).join("");
}

function renderChips() {
  const s = state.data.stats;
  $("#chips").innerHTML = CHIPS.map((c) => `
    <button class="chip ${state.filter === c.key ? "active" : ""}" data-filter="${c.key}">
      ${esc(c.label)} <span class="n">${c.count(s)}</span>
    </button>`).join("");
}

function renderCountries() {
  const sel = $("#country");
  const map = new Map();
  state.data.clients.forEach((c) => { if (c.country) map.set(c.country, `${c.flag} ${c.country_name}`); });
  sel.innerHTML = `<option value="all">All countries</option>` +
    [...map.entries()].map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
}

function rowHtml(key, label, cls, s) {
  const badge = s.badge ? ` <span class="badge ${s.badge}">${s.badge}</span>` : "";
  const main = `<div class="main ${s.miss ? "miss" : ""}">${esc(s.main)}${badge}</div>`;
  const sub = s.sub ? `<div class="sub">${esc(s.sub)}</div>` : "";
  return `<div class="prow">
    <span class="pbadge ${cls}">${PLATFORMS[key].short}</span>
    <span class="plabel">${label}</span>
    <div class="pbody">${main}${sub}</div>
  </div>`;
}

function cardHtml(c) {
  const rows = [
    rowHtml("linkedin", "LinkedIn", "in", liSummary(c)),
    rowHtml("instagram", "Instagram", "ig", socialSummary(c, "instagram")),
    rowHtml("twitter", "X", "x", socialSummary(c, "twitter")),
    rowHtml("facebook", "Facebook", "f", fbSummary(c)),
  ].join("");
  return `<article class="card" tabindex="0" role="button" data-id="${c.id}" aria-label="${esc(c.name)} details">
    <div class="card-head">
      <div class="avatar">${esc(initials(c.name))}</div>
      <div class="who">
        <h2>${esc(c.name)}</h2>
        <div class="meta">${esc(c.email)}<span class="sep">&middot;</span>${esc(c.city || DASH)}</div>
      </div>
      <div class="cc" title="${esc(c.country_name)}"><span class="flag">${c.flag || esc(c.country)}</span></div>
    </div>
    ${rows}
  </article>`;
}

function renderGrid() {
  const list = sortClients(state.data.clients.filter(matches));
  const total = state.data.clients.length;
  const slice = list.slice(0, state.shown);
  $("#result-note").textContent = list.length === total
    ? `Showing ${slice.length} of ${total} clients`
    : `Showing ${slice.length} of ${list.length} matching clients (${total} total)`;
  $("#grid").innerHTML = list.length
    ? slice.map(cardHtml).join("")
    : `<div class="empty">No clients match the current search or filters.</div>`;
  const more = $("#more");
  if (more) {
    more.innerHTML = list.length > slice.length
      ? `<button type="button" id="load-more">Load ${Math.min(PAGE, list.length - slice.length)} more (${list.length - slice.length} left)</button>`
      : "";
  }
  $("#foot").textContent = `Data built ${state.data.generated_at} from the Bright Data scrapes in the workspace. Click a client to see full per-platform details.`;
}

function render() {
  renderStats();
  renderChips();
  renderGrid();
}

/* ---------------- modal ---------------- */

function openClient(id, tab) {
  const c = state.data.clients.find((x) => x.id === id);
  if (!c) return;
  state.openId = id;
  state.tab = PLATFORMS[tab] ? tab : defaultTab(c);
  renderModal(c);
  updateHash();
  $("#modal").hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal() {
  const m = $("#modal");
  m.hidden = true;
  m.innerHTML = "";
  state.openId = null;
  updateHash();
  document.body.style.overflow = "";
}

function updateHash() {
  const hash = state.openId === null ? "" : "#client=" + state.openId + "&tab=" + state.tab;
  history.replaceState(null, "", location.pathname + location.search + hash);
}

function applyHash() {
  const params = new URLSearchParams(location.hash.replace(/^#/, ""));
  const id = parseInt(params.get("client"), 10);
  if (id && state.data.clients.some((c) => c.id === id)) {
    openClient(id, params.get("tab") || undefined);
  }
}

function platformFound(c, key) {
  return key === "linkedin" ? c.linkedin.candidates.length > 0 : c[key].status === "found";
}

function defaultTab(c) {
  if (c.linkedin.candidates.length) return "linkedin";
  for (const k of ["instagram", "twitter", "facebook"]) if (c[k].status === "found") return k;
  return "linkedin";
}

function signalBanner(sig) {
  if (!sig) return "";
  const why = sig.reasons && sig.reasons.length
    ? sig.reasons.map(esc).join(" &middot; ")
    : "weak match: neither the name nor the email handle line up - verify before trusting";
  return `<div class="signal ${esc(sig.label)}"><b>Match confidence: ${esc(sig.label)}</b><span>${why}</span></div>`;
}

function triedHtml(tried, title) {
  if (!tried || !tried.length) return "";
  return `<div class="tried">${title || "Lookups tried:"} ` +
    tried.map((t) => `<code>${esc(t.handle)}</code>${t.error ? " &ndash; " + esc(t.error) : ""}`).join(" &middot; ") + `</div>`;
}

function apifyBlock(x) {
  const a = x.apify;
  if (!a) return "";
  let html = `<div class="enrich">`;
  if (a.headline) html += `<div class="cand-headline">${esc(a.headline)}</div>`;
  const stats = [];
  if (a.followers !== null && a.followers !== undefined) stats.push(fmt(a.followers) + " followers");
  if (a.connections !== null && a.connections !== undefined) stats.push(fmt(a.connections) + " connections");
  if (a.industry) stats.push(a.industry);
  if (a.verified) stats.push("verified");
  if (stats.length) html += `<div class="cand-stats">${stats.map(esc).join(" &middot; ")}</div>`;
  if (a.experience.length) {
    html += `<div class="cand-section"><h5>Experience (${a.experience.length})</h5><ul class="exp-list">` +
      a.experience.map((e) => `<li><span class="exp-pos">${esc(e.position || "(role)")}</span>${e.company ? ` <span class="exp-company">@ ${esc(e.company)}</span>` : ""}${e.start || e.end ? ` <span class="exp-date">${esc(e.start || "?")} &ndash; ${esc(e.end || "present")}</span>` : ""}${e.location ? ` <span class="exp-loc">${esc(e.location)}</span>` : ""}</li>`).join("") +
      `</ul></div>`;
  }
  if (a.education.length) {
    html += `<div class="cand-section"><h5>Education (${a.education.length})</h5><ul class="edu-list">` +
      a.education.map((e) => `<li><span class="exp-pos">${esc(e.school)}</span>${e.degree ? ` <span class="exp-company">${esc(e.degree)}</span>` : ""}${e.field ? ` <span class="exp-date">${esc(e.field)}</span>` : ""}${e.start || e.end ? ` <span class="exp-loc">${esc(e.start || "?")} &ndash; ${esc(e.end || "present")}</span>` : ""}</li>`).join("") +
      `</ul></div>`;
  }
  if (a.skills.length) {
    html += `<div class="cand-section"><h5>Skills (${a.skills.length})</h5><div class="skill-chips">${a.skills.map((sk) => `<span>${esc(sk)}</span>`).join("")}</div></div>`;
  }
  if (a.certifications.length) {
    html += `<div class="cand-section"><h5>Certifications (${a.certifications.length})</h5><ul class="edu-list">` +
      a.certifications.map((cr) => `<li>${esc(cr.title)}${cr.issuer ? ` &middot; ${esc(cr.issuer)}` : ""}${cr.issued ? ` &middot; ${esc(cr.issued)}` : ""}</li>`).join("") +
      `</ul></div>`;
  }
  if (a.about) html += `<div class="cand-section"><h5>About</h5><p class="cand-about">${esc(a.about)}</p></div>`;
  html += `</div>`;
  return html;
}

function liPanel(c) {
  const li = c.linkedin;
  let html = `<p class="note">Bright Data LinkedIn name search (dataset gd_m8d03he47z8nwb5xc, 5 results per name variant). "In-country" is computed from the candidate's location. Experience, education and skills are enriched with the Apify LinkedIn profile scraper.</p>`;
  if (li.candidates.length) {
    html += `<div class="cand-list">` + li.candidates.map((x) => `
      <article class="cand ${x.in_country ? "in-country" : ""}">
        <div class="cand-top">
          <a class="ext" href="${esc(x.url)}" target="_blank" rel="noreferrer">${esc(x.name || "Unnamed")} &nearr;</a>
          ${x.in_country ? `<span class="badge strong">in-country</span>` : `<span class="badge neutral">elsewhere</span>`}
          ${x.directory_only ? `<span class="badge plausible">directory page</span>` : ""}
        </div>
        <div class="cand-meta">
          ${x.location ? `<span>${esc(x.location)}</span>` : ""}
          ${x.experience ? `<span>${esc(x.experience)}</span>` : ""}
          ${x.education ? `<span>${esc(x.education)}</span>` : ""}
        </div>
        <div class="cand-url">${esc(x.url)}</div>
        ${apifyBlock(x)}
      </article>`).join("") + `</div>`;
  } else {
    html += `<div class="empty-state"><b>No LinkedIn candidates</b><span>Nothing came back from the name search.</span></div>`;
  }
  if (li.errors.length) {
    html += `<div class="errors"><h4>Name searches that errored</h4>` +
      li.errors.map((e) => `<div class="err-row"><code>${esc(e.query)}</code><span>${esc(e.error)}</span></div>`).join("") + `</div>`;
  }
  return html;
}

function igPanel(c) {
  const p = c.instagram;
  if (p.status === "found") {
    const pr = p.profile;
    const postsHtml = pr.posts.length
      ? `<div class="posts">` + pr.posts.map((post) => `
          <article class="post">
            <div class="post-meta">${esc(dateStr(post.datetime))}${post.content_type ? " &middot; " + esc(post.content_type) : ""}${post.hashtags.length ? " &middot; " + post.hashtags.map((h) => "#" + esc(h)).join(" ") : ""}</div>
            <p class="post-text">${esc(post.caption) || "(no caption)"}</p>
            ${post.url ? `<a class="ext" href="${esc(post.url)}" target="_blank" rel="noreferrer">Open post &nearr;</a>` : ""}
          </article>`).join("") + `</div>`
      : `<p class="note">No posts returned for this profile.</p>`;
    return `
      <div class="prof">
        <div class="prof-avatar">${esc(initials(pr.display_name || pr.handle))}${pr.avatar ? `<img src="${esc(pr.avatar)}" alt="" onerror="this.remove()">` : ""}</div>
        <div class="prof-info">
          <div class="prof-name">${esc(pr.display_name || "(no display name)")} <span class="handle">${esc(pr.handle)}</span>${pr.is_verified ? ` <span class="badge verified">verified</span>` : ""}${pr.is_private ? ` <span class="badge neutral">private</span>` : ""}</div>
          <div class="metrics">
            <div><b>${fmt(pr.followers)}</b><span>followers</span></div>
            <div><b>${fmt(pr.following)}</b><span>following</span></div>
            <div><b>${fmt(pr.posts_count)}</b><span>posts</span></div>
          </div>
          ${pr.biography ? `<p class="bio">${esc(pr.biography)}</p>` : ""}
          <div class="prof-links"><a class="ext" href="${esc(pr.url)}" target="_blank" rel="noreferrer">Open on Instagram &nearr;</a></div>
        </div>
      </div>
      ${signalBanner(pr.signal)}
      ${postsHtml}
      ${triedHtml(p.tried)}`;
  }
  if (p.status === "not_found") {
    return `<div class="empty-state"><b>No Instagram profile matched</b><span>The email local part was tried as a handle:</span>${triedHtml(p.tried, "")}</div>`;
  }
  return `<div class="empty-state"><b>Not tested</b><span>No Instagram lookup was run for this client.</span></div>`;
}

function twPanel(c) {
  const p = c.twitter;
  if (p.status === "found") {
    const pr = p.profile;
    const postsHtml = pr.posts.length
      ? `<div class="posts">` + pr.posts.map((post) => `
          <article class="post">
            <div class="post-meta">${esc(dateStr(post.date_posted))}</div>
            <p class="post-text">${esc(post.description)}</p>
            <div class="post-stats">
              <span>likes ${fmt(post.likes)}</span><span>reposts ${fmt(post.reposts)}</span><span>replies ${fmt(post.replies)}</span>${post.views !== null && post.views !== undefined ? `<span>views ${fmt(post.views)}</span>` : ""}
            </div>
            ${post.url ? `<a class="ext" href="${esc(post.url)}" target="_blank" rel="noreferrer">Open post &nearr;</a>` : ""}
          </article>`).join("") + `</div>`
      : `<p class="note">No posts returned for this profile.</p>`;
    return `
      <div class="prof">
        <div class="prof-avatar">${esc(initials(pr.display_name || pr.handle))}${pr.avatar ? `<img src="${esc(pr.avatar)}" alt="" onerror="this.remove()">` : ""}</div>
        <div class="prof-info">
          <div class="prof-name">${esc(pr.display_name || "(no display name)")} <span class="handle">${esc(pr.handle)}</span>${pr.is_verified ? ` <span class="badge verified">verified</span>` : ""}</div>
          <div class="metrics">
            <div><b>${fmt(pr.followers)}</b><span>followers</span></div>
            <div><b>${fmt(pr.following)}</b><span>following</span></div>
            <div><b>${fmt(pr.posts_count)}</b><span>posts</span></div>
          </div>
          ${pr.biography ? `<p class="bio">${esc(pr.biography)}</p>` : ""}
          <div class="cand-meta">
            ${pr.location ? `<span>${esc(pr.location)}</span>` : ""}
            ${pr.date_joined ? `<span>joined ${esc(dateStr(pr.date_joined))}</span>` : ""}
            ${pr.external_link ? `<span>${esc(pr.external_link)}</span>` : ""}
          </div>
          <div class="prof-links"><a class="ext" href="${esc(pr.url)}" target="_blank" rel="noreferrer">Open on X &nearr;</a></div>
        </div>
      </div>
      ${signalBanner(pr.signal)}
      ${postsHtml}
      ${triedHtml(p.tried)}`;
  }
  if (p.status === "not_found") {
    return `<div class="empty-state"><b>No X / Twitter account matched</b><span>The email local part was tried as a handle:</span>${triedHtml(p.tried, "")}</div>`;
  }
  return `<div class="empty-state"><b>Not tested</b><span>No X / Twitter lookup was run for this client.</span></div>`;
}

function fbPanel(c) {
  const p = c.facebook;
  if (p.status === "found") {
    const pr = p.profile;
    return `<div class="prof">
        <div class="prof-avatar">${esc(initials(pr.display_name))}${pr.avatar ? `<img src="${esc(pr.avatar)}" alt="" onerror="this.remove()">` : ""}</div>
        <div class="prof-info">
          <div class="prof-name">${esc(pr.display_name || "(no name)")}</div>
          <div class="prof-links"><a class="ext" href="${esc(pr.url)}" target="_blank" rel="noreferrer">Open on Facebook &nearr;</a></div>
        </div>
      </div>${signalBanner(pr.signal)}`;
  }
  return `<div class="empty-state"><b>No Facebook data yet</b><span>Bright Data&rsquo;s Facebook profile dataset needs a profile URL (it does not support discovery by name).</span><code>dataset_id=gd_mf0urb782734ik94dz &middot; input: [{"url": "https://www.facebook.com/..."}]</code></div>`;
}

function renderModal(c) {
  const modal = $("#modal");
  const tabsHtml = Object.keys(PLATFORMS).map((k) => {
    const on = platformFound(c, k);
    const cnt = k === "linkedin" ? c.linkedin.candidates.length : null;
    return `<button class="tab ${state.tab === k ? "active" : ""}" data-tab="${k}">
      <span class="dot-${on ? "on" : "off"}"></span>${esc(PLATFORMS[k].label)}${cnt ? ` <span class="cnt">${cnt}</span>` : ""}
    </button>`;
  }).join("");
  const body = state.tab === "linkedin" ? liPanel(c)
    : state.tab === "instagram" ? igPanel(c)
    : state.tab === "twitter" ? twPanel(c)
    : fbPanel(c);
  modal.innerHTML = `
    <div class="modal-backdrop" data-close></div>
    <div class="modal-panel" role="dialog" aria-modal="true" aria-label="${esc(c.name)}">
      <div class="modal-head">
        <div class="avatar">${esc(initials(c.name))}</div>
        <div class="modal-title">
          <h2>${esc(c.name)}</h2>
          <div class="meta">${c.flag ? esc(c.flag) + " " : ""}${esc(c.country_name)}${c.city ? " &middot; " + esc(c.city) : ""} &middot; <a href="mailto:${esc(c.email)}">${esc(c.email)}</a></div>
        </div>
        <button class="modal-close" data-close aria-label="Close">&times;</button>
      </div>
      <nav class="tabs">${tabsHtml}</nav>
      <div class="tab-body">${body}</div>
    </div>`;
}

/* ---------------- events / boot ---------------- */

function onClick(e) {
  if (e.target.closest("[data-close]")) { closeModal(); return; }
  if (e.target.closest("#scan-btn")) { openScan(); return; }
  if (e.target.closest("[data-scan-close]")) { closeScan(); return; }
  const tab = e.target.closest("[data-tab]");
  if (tab) {
    state.tab = tab.dataset.tab;
    const c = state.data.clients.find((x) => x.id === state.openId);
    if (c) renderModal(c);
    updateHash();
    return;
  }
  const f = e.target.closest("[data-filter]");
  if (f) { state.filter = f.dataset.filter; state.shown = PAGE; render(); return; }
  if (e.target.closest("#load-more")) { state.shown += PAGE; renderGrid(); return; }
  const card = e.target.closest(".card");
  if (card) openClient(+card.dataset.id);
}

function bind() {
  $("#search").addEventListener("input", (e) => { state.q = e.target.value.trim(); state.shown = PAGE; renderGrid(); });
  $("#country").addEventListener("change", (e) => { state.country = e.target.value; state.shown = PAGE; renderGrid(); });
  $("#sort").addEventListener("change", (e) => { state.sort = e.target.value; state.shown = PAGE; renderGrid(); });
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.openId !== null) closeModal();
    else if (e.key === "Escape" && !$("#scan-modal").hidden) closeScan();
    if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("card")) {
      e.preventDefault();
      openClient(+e.target.dataset.id);
    }
  });
}


/* ---------------- scan a new lead ---------------- */

const SCAN_API = window.SCAN_API !== undefined ? window.SCAN_API : (window.API_URL ? null : "");
let scanToken = null;
let scanTimer = null;
let scanClientObj = null;

function initScan() {
  const btn = $("#scan-btn");
  if (btn && SCAN_API === null) btn.hidden = true;
}

function scanCountries() {
  const map = new Map();
  state.data.clients.forEach((c) => {
    if (c.country && !map.has(c.country)) map.set(c.country, `${c.flag || ""} ${c.country_name || c.country}`.trim());
  });
  return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}

function openScan() {
  const el = $("#scan-modal");
  if (!el) return;
  clearTimeout(scanTimer);
  scanToken = null;
  scanClientObj = null;
  const opts = scanCountries().map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  el.innerHTML = `<div class="modal-backdrop" data-scan-close></div>
    <div class="modal-panel scan-panel" role="dialog" aria-modal="true" aria-label="Scan a new lead">
      <div class="modal-head">
        <div class="avatar">+</div>
        <div class="modal-title">
          <h2>Scan a new lead</h2>
          <div class="meta">Live Bright Data lookup &middot; LinkedIn name search &middot; Instagram &amp; X by email handle</div>
        </div>
        <button class="modal-close" data-scan-close aria-label="Close">&times;</button>
      </div>
      <form id="scan-form" class="scan-form" autocomplete="off">
        <label>Full name <input id="scan-name" placeholder="e.g. Igal Cohen" required></label>
        <label>Email <input id="scan-email" type="email" placeholder="name@gmail.com"></label>
        <label>City <input id="scan-city" placeholder="optional"></label>
        <label>Country <select id="scan-country"><option value="">&mdash; unknown &mdash;</option>${opts}</select></label>
        <button type="submit" class="scan-submit" id="scan-submit">Scan lead</button>
      </form>
      <div id="scan-status" class="scan-status"></div>
    </div>`;
  el.hidden = false;
  document.body.style.overflow = "hidden";
  $("#scan-form").addEventListener("submit", submitScan);
  $("#scan-name").focus();
}

function closeScan() {
  clearTimeout(scanTimer);
  const el = $("#scan-modal");
  if (el) { el.hidden = true; el.innerHTML = ""; }
  if (state.openId === null) document.body.style.overflow = "";
}

async function submitScan(ev) {
  ev.preventDefault();
  const name = $("#scan-name").value.trim();
  const email = $("#scan-email").value.trim();
  const city = $("#scan-city").value.trim();
  const country = $("#scan-country").value;
  if (!name && !email) return;
  clearTimeout(scanTimer);
  scanToken = null;
  scanClientObj = null;
  $("#scan-submit").disabled = true;
  $("#scan-status").innerHTML = `<p class="note">Submitting lookups to Bright Data&hellip;</p>`;
  try {
    const res = await fetch(SCAN_API + "/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, city, country }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
    scanToken = data.token;
    renderScanStatus(data);
    if (!data.done) scanTimer = setTimeout(pollScan, 5000);
    else $("#scan-submit").disabled = false;
  } catch (err) {
    $("#scan-status").innerHTML = `<div class="empty-state"><b>Scan failed</b><span>${esc(err.message)}</span></div>`;
    $("#scan-submit").disabled = false;
  }
}

async function pollScan() {
  if (!scanToken) return;
  try {
    const res = await fetch(`${SCAN_API}/api/scan/${scanToken}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
    renderScanStatus(data);
    if (!data.done) scanTimer = setTimeout(pollScan, 5000);
    else $("#scan-submit").disabled = false;
  } catch (err) {
    scanTimer = setTimeout(pollScan, 8000);
  }
}

function renderScanStatus(res) {
  const el = $("#scan-status");
  if (!el) return;
  const order = ["linkedin", "instagram", "twitter"];
  let html = `<div class="scan-progress">`;
  for (const key of order) {
    const p = (res.platforms || {})[key] || {};
    let badge = "";
    let text = "";
    if (p.status === "running") {
      badge = `<span class="badge neutral">searching&hellip;</span>`;
      text = key === "linkedin" ? "Bright Data name search runs in the background (usually a few minutes)" : "looking up the email handle&hellip;";
    } else if (p.status === "ready") {
      badge = p.n > 0 ? `<span class="badge strong">done</span>` : `<span class="badge neutral">nothing found</span>`;
      text = p.n + (p.n === 1 ? " record" : " records");
    } else if (p.status === "skipped") {
      badge = `<span class="badge neutral">skipped</span>`;
      text = p.error || "";
    } else if (p.status === "failed") {
      badge = `<span class="badge weak">failed</span>`;
      text = p.error || "";
    }
    html += `<div class="prow">
      <span class="pbadge ${PLATFORMS[key].cls}">${PLATFORMS[key].short}</span>
      <span class="plabel">${esc(PLATFORMS[key].label)}</span>
      <div class="pbody"><div class="main">${badge}</div>${text ? `<div class="sub">${esc(text)}</div>` : ""}</div>
    </div>`;
  }
  html += `</div>`;
  if (res.done && res.client) {
    scanClientObj = res.client;
    html += `<div class="scan-done"><button type="button" class="scan-submit" id="scan-open">Open in dashboard</button></div>`;
  } else if (!res.done) {
    html += `<p class="note">Still scanning&hellip; this updates automatically.</p>`;
  }
  el.innerHTML = html;
  const btn = $("#scan-open");
  if (btn) btn.addEventListener("click", openScanResult);
}

function openScanResult() {
  if (!scanClientObj) return;
  const c = scanClientObj;
  if (!state.data.clients.some((x) => x.id === c.id)) state.data.clients.unshift(c);
  closeScan();
  openClient(c.id);
}

async function boot() {
  const res = await fetch(API);
  state.data = await res.json();
  renderCountries();
  render();
  bind();
  applyHash();
  initScan();
  if (location.hash === "#scan" && SCAN_API !== null) openScan();
}

boot();