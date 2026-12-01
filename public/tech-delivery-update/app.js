const SAMPLE_ROWS = [
  {
    project: "Spectra",
    lead: "Naveen",
    member: "Yash",
    deliveryDate: "04-Dec-2026",
    commitment: "Monitor the system and optimise the video generation. Fix the video generation server.",
    status: "Done",
    blocker: "Pillar 3: Accounts on Google Ads, Meta Ads, and Google Analytics have not yet been shared.",
    nextAction: "Monitor, fix issues and make changes as per client feedback on Pillar 1, Pillar 2 & Pillar 3. Also, integrate the image and video generation server with Google and Meta Ads accounts."
  },
  {
    project: "Shills",
    lead: "NA",
    member: "Abeer, Mithul",
    deliveryDate: "28-Nov-2026",
    commitment: "Deliver the Salon CRM and make changes based on client feedback on the Receivables system.",
    status: "Blocked",
    blocker: "Official confirmation hasn't been received yet. The client hasn't shared the new ledger sheet and configured the email ID for the report.",
    nextAction: "Make the system live and do any changes as per client feedback."
  },
  {
    project: "Sambhav",
    lead: "Yash",
    member: "Hrishikesh",
    deliveryDate: "28-Nov-2026",
    commitment: "Implement the changes to the existing system, as suggested by the client.",
    status: "Done",
    blocker: "Feedback on Tally/GST integration hasn't yet been received from their accountant.",
    nextAction: "Complete the feedback changes by 3rd December."
  },
  {
    project: "HR SaaS Tool",
    lead: "Aqib",
    member: "Manish",
    deliveryDate: "NA",
    commitment: "Work on the voice agent and create the sequence/config plans.",
    status: "Done",
    blocker: "NA",
    nextAction: "Make a campaign live."
  },
  {
    project: "Receivables Recovery SaaS",
    lead: "Mithul",
    member: "Vishaka",
    deliveryDate: "12-Dec-2026",
    commitment: "Modify it as per the feedback.",
    status: "In Progress",
    blocker: "NA",
    nextAction: "R&D on configuring the voice channel on customer accounts. Continue building the backend flows."
  },
  {
    project: "Marketing SaaS",
    lead: "Hrishikesh",
    member: "Nibhi",
    deliveryDate: "18-Dec-2026",
    commitment: "Make progress in building the backend and frontend. Make it ready for a review on 4th December.",
    status: "Done",
    blocker: "NA",
    nextAction: "Finish the replication and work on scalability."
  },
  {
    project: "Operations Pod SaaS",
    lead: "Yash",
    member: "Harika",
    deliveryDate: "NA",
    commitment: "Make progress in the CRR integration.",
    status: "Done",
    blocker: "NA",
    nextAction: "Complete CRR integration and make it ready for a review meeting on 2nd December."
  },
  {
    project: "Client Interaction and Proposal Automation",
    lead: "NA",
    member: "Numan",
    deliveryDate: "28-Nov-2026",
    commitment: "Complete building the proposal generation flow using Gamma based on the KB.",
    status: "Done",
    blocker: "NA",
    nextAction: "Do the modifications and test Gamma/Fireflies integration."
  },
  {
    project: "Sales SaaS",
    lead: "NA",
    member: "Abeer, Naveen",
    deliveryDate: "—",
    commitment: "Reverse-engineer Instantly and make progress on the AI integration.",
    status: "Done",
    blocker: "NA",
    nextAction: "—"
  },
  {
    project: "Natura Spa - Guileo",
    lead: "Abeer",
    member: "Naveen",
    deliveryDate: "28-Nov-2026",
    commitment: "Check Mindbody access details and integrate Mindbody.",
    status: "In Progress",
    blocker: "NA",
    nextAction: "Set up WA and connect Mindbody to the system and integrate their CRM & calendar."
  }
];

const SETTINGS_KEY = "tech_update_settings_v2";
const HISTORY_KEY = "tech_update_history_v1";
const THEME_KEY = "tech_update_theme_v1";

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem(THEME_KEY, theme);
  const sun = document.getElementById("themeIconSun");
  const moon = document.getElementById("themeIconMoon");
  if (sun && moon) {
    sun.classList.toggle("hidden", theme === "light");
    moon.classList.toggle("hidden", theme === "dark");
  }
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const preferred = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  applyTheme(saved || preferred);
}

function getTodayIST() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(new Date());
}

function getDraftKey() {
  return `tech_update_draft_${getTodayIST()}`;
}

let state = {
  rows: structuredClone(SAMPLE_ROWS),
  allRows: [],
  availableDates: [],
  selectedDate: "TODAY",
  previousRows: [],
  n8nBaseUrl: "",
  myEmail: "shubhodeep@scalepods.co",
  defaultToEmail: "adnan@scalepods.co, raunak@scalepods.co",
  isLive: false,
  escalationRequired: false,
  includeNotes: false,
  catchupNotes: ""
};

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3800);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === "AbortError") throw new Error("Request timed out (12s)");
    throw err;
  } finally {
    clearTimeout(id);
  }
}

function saveDraft() {
  localStorage.setItem(getDraftKey(), JSON.stringify({
    rows: state.rows,
    escalationRequired: state.escalationRequired,
    includeNotes: state.includeNotes,
    catchupNotes: state.catchupNotes,
    savedAt: new Date().toISOString()
  }));
}

function loadDraft() {
  const raw = localStorage.getItem(getDraftKey());
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.rows)) {
      state.rows = parsed.rows;
      state.escalationRequired = Boolean(parsed.escalationRequired);
      state.includeNotes = Boolean(parsed.includeNotes);
      state.catchupNotes = parsed.catchupNotes || "";
      return true;
    }
  } catch {}
  return false;
}

function isOverdue(row) {
  const s = (row.status || "").toLowerCase();
  if (s.includes("done") || s.includes("complete")) return false;
  const dStr = (row.deliveryDate || "").trim();
  if (!dStr || dStr === "NA" || dStr === "—" || dStr === "-") return false;
  const parsed = new Date(dStr);
  if (isNaN(parsed.getTime())) return false;
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const rowStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(parsed);
  return rowStr < todayStr;
}

function getEmailRows() {
  return state.rows.filter(r => !/^qa(\s*\/\s*testing)?$/i.test((r.project || "").trim()));
}

function computeSummary(sourceRows = getEmailRows()) {
  let completed = 0, inProgress = 0, pending = 0, atRisk = 0, criticalBlockers = 0;
  for (const r of sourceRows) {
    const s = (r.status || "").toLowerCase();
    if (s.includes("done") || s.includes("complete")) completed++;
    else if (s.includes("block")) criticalBlockers++;
    else if (s.includes("risk") || s.includes("delay") || isOverdue(r)) atRisk++;
    else if (s.includes("progress")) inProgress++;
    else pending++;
  }
  return { overall: sourceRows.length, completed, inProgress, pending, atRisk, criticalBlockers };
}

function renderKPIs() {
  const sum = computeSummary(getVisibleRows());
  document.getElementById("kpiOverall").textContent = sum.overall;
  document.getElementById("kpiCompleted").textContent = sum.completed;
  document.getElementById("kpiProgress").textContent = sum.inProgress;
  document.getElementById("kpiPending").textContent = sum.pending;
  document.getElementById("kpiRisk").textContent = sum.atRisk;
  document.getElementById("kpiBlockers").textContent = sum.criticalBlockers;
}

function renderLeadFilter() {
  const select = document.getElementById("leadFilter");
  const current = select.value;
  const leads = [...new Set(state.rows.map(r => (r.lead || "").trim()).filter(Boolean))].sort();
  select.innerHTML = `<option value="ALL">All Leads</option>` +
    leads.map(l => `<option value="${esc(l)}" ${l === current ? "selected" : ""}>${esc(l)}</option>`).join("");
}

function buildEmailHtml() {
  const emailRows = getEmailRows();
  const sum = computeSummary(emailRows);
  const notesHtml = state.includeNotes && state.catchupNotes.trim()
    ? `<div style="background:#f8fafc;border-left:3px solid #2563eb;padding:10px 14px;margin-bottom:16px;font-size:13px;color:#1f2937;">
         <strong>Highlights:</strong><br/>${esc(state.catchupNotes).replace(/\n/g, "<br/>")}
       </div>`
    : "";

  const rowsHtml = emailRows.map(r => {
    const sLower = (r.status || "").toLowerCase();
    const color = sLower.includes("block") ? "#dc2626" : sLower.includes("done") ? "#059669" : "#d97706";
    return `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-weight:500;color:#111827;">${esc(r.project)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;">${esc(r.lead)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;">${esc(r.member)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;white-space:nowrap;color:#374151;">${esc(r.deliveryDate)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#111827;">${esc(r.commitment)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-weight:600;color:${color};">${esc(r.status)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;">${esc(r.blocker)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;">${esc(r.nextAction)}</td>
      </tr>
    `;
  }).join("");

  return `
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#111827;">
      ${notesHtml}
      <table style="width:100%;border-collapse:collapse;font-size:12.5px;text-align:left;">
        <thead>
          <tr style="background:#f9fafb;border-bottom:2px solid #d1d5db;">
            <th style="padding:10px 12px;font-weight:700;color:#111827;">Project / Client</th>
            <th style="padding:10px 12px;font-weight:700;color:#111827;">Project Lead</th>
            <th style="padding:10px 12px;font-weight:700;color:#111827;">Team Member</th>
            <th style="padding:10px 12px;font-weight:700;color:#111827;">Delivery Date</th>
            <th style="padding:10px 12px;font-weight:700;color:#111827;">Today's Commitment</th>
            <th style="padding:10px 12px;font-weight:700;color:#111827;">EOD Status</th>
            <th style="padding:10px 12px;font-weight:700;color:#111827;">Blocker / Risk</th>
            <th style="padding:10px 12px;font-weight:700;color:#111827;">Next Action</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div style="margin-top:20px;font-family:Arial,sans-serif;font-size:13px;line-height:1.7;color:#111827;">
        <div><strong>Overall:</strong> ${sum.overall} Projects</div>
        <div><strong>Completed:</strong> ${sum.completed}</div>
        <div><strong>Pending:</strong> ${sum.pending}</div>
        <div><strong>At Risk:</strong> ${sum.atRisk}</div>
        <div><strong>Critical Blockers:</strong> ${sum.criticalBlockers}</div>
        <div><strong>Management Escalation Required:</strong> ${state.escalationRequired ? "✅ Yes / No" : "Yes / ✅ No"}</div>
      </div>
    </div>
  `;
}

function buildPlainTextSummary() {
  const emailRows = getEmailRows();
  const sum = computeSummary(emailRows);
  const subject = document.getElementById("emailSubject").value.trim();
  const lines = [`*${subject}*`, ""];
  if (state.includeNotes && state.catchupNotes.trim()) {
    lines.push(`*Highlights:* ${state.catchupNotes.trim()}`, "");
  }
  emailRows.forEach((r, i) => {
    lines.push(`${i + 1}. *${r.project}* [${r.status}] (${r.member})`);
    if (r.blocker && r.blocker !== "NA") lines.push(`   - Blocker: ${r.blocker}`);
  });
  lines.push("", `*Overall:* ${sum.overall} | *Completed:* ${sum.completed} | *Pending:* ${sum.pending} | *Blockers:* ${sum.criticalBlockers}`);
  return lines.join("\n");
}

function renderEmailPreview() {
  document.getElementById("emailPreviewContainer").innerHTML = buildEmailHtml();
}

function getVisibleRows() {
  if (state.selectedDate === "TODAY") return state.rows;
  if (state.selectedDate === "ALL") return state.allRows;
  return state.allRows.filter(r => r.date === state.selectedDate);
}

function renderDateFilter() {
  const select = document.getElementById("dateFilter");
  if (!select) return;
  const today = getTodayIST();
  const yestDate = new Date(Date.now() - 86400000);
  const yesterday = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric"
  }).format(yestDate);

  const opts = [`<option value="TODAY">Today (${today}) — Editable</option>`];
  const pastDates = state.availableDates.filter(d => d !== today).reverse();
  pastDates.forEach(d => {
    const label = d === yesterday ? `Yesterday (${d})` : d;
    opts.push(`<option value="${esc(d)}" ${state.selectedDate === d ? "selected" : ""}>${esc(label)}</option>`);
  });
  if (state.allRows.length > 0) {
    opts.push(`<option value="ALL" ${state.selectedDate === "ALL" ? "selected" : ""}>All Sheet Dates (${state.allRows.length})</option>`);
  }
  select.innerHTML = opts.join("");
  select.value = state.selectedDate;
}

function renderTable() {
  const query = document.getElementById("searchInput").value.trim().toLowerCase();
  const statusFilter = document.getElementById("statusFilter").value;
  const leadFilter = document.getElementById("leadFilter").value;
  const tbody = document.getElementById("sheetTableBody");
  tbody.innerHTML = "";

  const isToday = state.selectedDate === "TODAY";
  const activeRows = getVisibleRows();
  const copyBtn = document.getElementById("btnCopyToToday");
  if (copyBtn) copyBtn.style.display = (!isToday && state.selectedDate !== "ALL" && activeRows.length > 0) ? "inline-flex" : "none";
  document.getElementById("btnAddRow").style.display = isToday ? "inline-flex" : "none";

  activeRows.forEach((row, idx) => {
    const matchesQuery = !query || Object.values(row).some(v => String(v).toLowerCase().includes(query));
    const matchesStatus = statusFilter === "ALL" || (row.status || "").toLowerCase() === statusFilter.toLowerCase();
    const matchesLead = leadFilter === "ALL" || (row.lead || "").trim() === leadFilter;
    if (!matchesQuery || !matchesStatus || !matchesLead) return;

    const overdue = isOverdue(row);
    const tr = document.createElement("tr");
    if (overdue) tr.className = "row-overdue";

    const ro = isToday ? "" : "disabled";
    tr.innerHTML = `
      <td data-label="Order">
        ${isToday ? `
        <div class="row-actions">
          <button class="action-btn" title="Move up" data-move="-1" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>
          </button>
          <button class="action-btn" title="Move down" data-move="1" data-idx="${idx}" ${idx === activeRows.length - 1 ? "disabled" : ""}>
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
        </div>` : `<span class="muted" style="font-size:11px;">${esc(row.date || state.selectedDate)}</span>`}
      </td>
      <td data-label="Project / Client"><input class="cell-input" ${ro} data-idx="${idx}" data-field="project" value="${esc(row.project)}" /></td>
      <td data-label="Project Lead"><input class="cell-input" ${ro} data-idx="${idx}" data-field="lead" value="${esc(row.lead)}" /></td>
      <td data-label="Team Member"><input class="cell-input" ${ro} data-idx="${idx}" data-field="member" value="${esc(row.member)}" /></td>
      <td data-label="Delivery Date">
        <input class="cell-input" ${ro} data-idx="${idx}" data-field="deliveryDate" value="${esc(row.deliveryDate)}" />
        ${overdue ? `<span class="overdue-pill">OVERDUE</span>` : ""}
      </td>
      <td data-label="Today's Commitment"><textarea class="cell-textarea" ${ro} rows="2" data-idx="${idx}" data-field="commitment">${esc(row.commitment)}</textarea></td>
      <td data-label="EOD Status">
        <select class="cell-select status-${esc((row.status || '').split(' ')[0])}" ${ro} data-idx="${idx}" data-field="status">
          ${["Done", "In Progress", "Blocked", "Pending", "At Risk"].map(opt =>
            `<option value="${opt}" ${row.status === opt ? "selected" : ""}>${opt}</option>`
          ).join("")}
        </select>
      </td>
      <td data-label="Blocker / Risk"><textarea class="cell-textarea" ${ro} rows="2" data-idx="${idx}" data-field="blocker">${esc(row.blocker)}</textarea></td>
      <td data-label="Next Action"><textarea class="cell-textarea" ${ro} rows="2" data-idx="${idx}" data-field="nextAction">${esc(row.nextAction)}</textarea></td>
      <td data-label="Actions">
        ${isToday ? `
        <div class="row-actions">
          <button class="action-btn" title="Duplicate row" data-dup="${idx}">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </button>
          <button class="action-btn action-btn-danger" title="Delete row" data-delete="${idx}">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>` : `<span class="muted" style="font-size:11px;">Read-only</span>`}
      </td>
    `;
    tbody.appendChild(tr);
  });

  renderDateFilter();
  renderLeadFilter();
  renderKPIs();
  renderEmailPreview();
}

function updateClockAndCountdown() {
  const now = new Date();
  const istStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  }).format(now);
  document.getElementById("istClock").textContent = `${istStr} IST`;

  const istParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(now);
  const h = Number(istParts.find(p => p.type === "hour").value);
  const m = Number(istParts.find(p => p.type === "minute").value);
  const minsNow = h * 60 + m;
  const approvalMins = 20 * 60 + 45; // 8:45 PM
  const deadlineMins = 21 * 60;      // 9:00 PM

  const cdEl = document.getElementById("countdownText");
  if (minsNow < approvalMins) {
    const diff = approvalMins - minsNow;
    cdEl.textContent = `${Math.floor(diff / 60)}h ${diff % 60}m until 8:45 PM approval`;
  } else if (minsNow < deadlineMins) {
    cdEl.textContent = `⚠️ ${deadlineMins - minsNow}m left before 9:00 PM founders deadline`;
  } else {
    cdEl.textContent = "Past 9:00 PM IST schedule";
  }
}

function getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); }
  catch { return []; }
}

function recordHistory(entry) {
  const list = getHistory();
  list.unshift(entry);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 30)));
  updateDispatchBadge();
}

function updateDispatchBadge() {
  const today = getTodayIST();
  const sentToday = getHistory().find(h => h.date === today && h.type === "founders");
  const badge = document.getElementById("dispatchBadge");
  if (sentToday) {
    badge.textContent = `Sent Today (${sentToday.time})`;
    badge.className = "badge badge-sent";
  } else {
    badge.textContent = "Not Sent Today";
    badge.className = "badge badge-pending";
  }
}

function updateConnectionBadge() {
  const badge = document.getElementById("connectionBadge");
  if (state.isLive && state.n8nBaseUrl) {
    badge.textContent = "Live n8n";
    badge.className = "badge badge-live";
  } else {
    badge.textContent = "Demo Mode";
    badge.className = "badge badge-demo";
  }
}

async function syncFromN8n() {
  if (!state.n8nBaseUrl) {
    showToast("Add your n8n Base Webhook URL in Settings to sync live sheet data.");
    return;
  }
  const btn = document.getElementById("btnRefresh");
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = "Syncing...";

  try {
    const url = `${state.n8nBaseUrl.replace(/\/+$/, "")}/tech-update-preview`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data.rows)) {
      state.rows = data.rows;
      state.allRows = Array.isArray(data.allRows) ? data.allRows : [];
      state.availableDates = Array.isArray(data.availableDates) ? data.availableDates : [];
      state.previousRows = Array.isArray(data.previousRows) ? data.previousRows : [];
      state.isLive = true;
      saveDraft();
      const prevBtn = document.getElementById("btnLoadPrev");
      if (prevBtn) {
        prevBtn.style.display = (data.rows.length === 0 && state.previousRows.length > 0) ? "inline-flex" : "none";
      }
      if (data.subject) document.getElementById("emailSubject").value = data.subject;
      if (data.rows.length === 0 && data.debug) {
        const d = data.debug;
        document.getElementById("lastSyncedText").textContent =
          `0 rows matched ${d.todayISO} (Sheet had ${d.rawRowCount} rows; dates found: ${d.sampleDates?.join(", ") || "none"}; columns: ${d.columns?.join(", ") || "none"})`;
      } else {
        document.getElementById("lastSyncedText").textContent =
          `Synced ${data.rows.length} row(s) for ${data.date || getTodayIST()} at ${new Date().toLocaleTimeString()}`;
      }
      updateConnectionBadge();
      renderTable();
      showToast(`Synced ${data.rows.length} rows for today!`);
    } else {
      throw new Error("Unexpected response format from n8n");
    }
  } catch (err) {
    showToast(`Sync failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.innerHTML = origHtml;
  }
}

async function saveToSheet() {
  if (!state.n8nBaseUrl) {
    showToast("Configure your n8n Webhook URL in Settings first.");
    return;
  }
  if (state.rows.length === 0) {
    showToast("Add at least one row before saving to Google Sheet.");
    return;
  }
  const btn = document.getElementById("btnSaveSheet");
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    const url = `${state.n8nBaseUrl.replace(/\/+$/, "")}/tech-update-save`;
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: getTodayIST(),
        rows: state.rows
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    document.getElementById("lastSyncedText").textContent =
      `Saved ${data.savedCount || state.rows.length} row(s) to Google Sheet at ${new Date().toLocaleTimeString()}`;
    showToast(`Saved ${data.savedCount || state.rows.length} row(s) to Google Sheet.`);
  } catch (err) {
    showToast(`Save failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.innerHTML = origHtml;
  }
}

function validateEmails(str) {
  const parts = str.split(",").map(s => s.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
}

async function dispatchEmail(toEmail, isTest = false) {
  const subject = document.getElementById("emailSubject").value.trim();
  const emailHtml = buildEmailHtml();

  if (!validateEmails(toEmail)) return showToast("Please enter valid comma-separated email(s).");
  if (state.rows.length === 0) return showToast("Cannot send an empty update (0 rows).");
  if (!state.n8nBaseUrl) return showToast("Configure your n8n Webhook URL in Settings first.");

  if (!isTest) {
    const alreadySent = getHistory().find(h => h.date === getTodayIST() && h.type === "founders");
    const msg = alreadySent
      ? `You already sent today's update at ${alreadySent.time}. Send again to:\n${toEmail}?`
      : `Send "${subject}" to:\n${toEmail}?`;
    if (!confirm(msg)) return;
  }

  const btn = document.getElementById(isTest ? "btnTestSelf" : "btnSendFounders");
  const orig = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = "Sending...";

  try {
    const url = `${state.n8nBaseUrl.replace(/\/+$/, "")}/tech-update-send`;
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        toEmail,
        subject: isTest ? `[TEST] ${subject}` : subject,
        emailHtml
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    recordHistory({
      date: getTodayIST(),
      time,
      type: isTest ? "test" : "founders",
      toEmail,
      subject: isTest ? `[TEST] ${subject}` : subject,
      count: state.rows.length
    });
    showToast(isTest ? `✅ Test email sent to ${toEmail}!` : "✅ Tech Update sent to founders!");
  } catch (err) {
    showToast(`Send failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.innerHTML = orig;
  }
}

function exportCsv() {
  const headers = ["Project / Client", "Project Lead", "Team Member", "Delivery Date", "Today's Commitment", "EOD Status", "Blocker / Risk", "Next Action"];
  const csvEsc = v => `"${String(v || "").replace(/"/g, '""')}"`;
  const lines = [headers.map(csvEsc).join(",")];
  state.rows.forEach(r => {
    lines.push([r.project, r.lead, r.member, r.deliveryDate, r.commitment, r.status, r.blocker, r.nextAction].map(csvEsc).join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `tech-update-${getTodayIST().replace(/\//g, "-")}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function renderHistoryModal() {
  const list = getHistory();
  const el = document.getElementById("historyList");
  if (list.length === 0) {
    el.innerHTML = `<p class="muted">No emails dispatched from this browser yet.</p>`;
    return;
  }
  el.innerHTML = list.map(h => `
    <div class="history-item">
      <strong>${esc(h.subject)} (${h.count} projects)</strong>
      <div class="muted">${esc(h.date)} at ${esc(h.time)} · To: ${esc(h.toEmail)}</div>
    </div>
  `).join("");
}

function init() {
  initTheme();
  document.getElementById("btnTheme").addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  const saved = localStorage.getItem(SETTINGS_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      state.n8nBaseUrl = parsed.n8nBaseUrl || "";
      state.myEmail = parsed.myEmail || state.myEmail;
      state.defaultToEmail = parsed.defaultToEmail || state.defaultToEmail;
    } catch {}
  }

  const restored = loadDraft();
  document.getElementById("emailSubject").value = `Tech Update - ${getTodayIST()}`;
  document.getElementById("emailTo").value = state.defaultToEmail;
  document.getElementById("n8nBaseUrl").value = state.n8nBaseUrl;
  document.getElementById("myEmail").value = state.myEmail;
  document.getElementById("defaultToEmail").value = state.defaultToEmail;
  document.getElementById("escalationToggle").checked = state.escalationRequired;
  document.getElementById("escalationLabel").textContent = state.escalationRequired ? "Yes" : "No";
  document.getElementById("includeNotesToggle").checked = state.includeNotes;
  document.getElementById("catchupNotes").value = state.catchupNotes;

  if (restored) {
    document.getElementById("lastSyncedText").textContent = "Restored today's auto-saved draft.";
  }

  document.querySelectorAll(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
      document.querySelectorAll(".panel").forEach(p => p.classList.remove("active"));
      tab.classList.add("active");
      document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");
    });
  });

  document.getElementById("sheetTableBody").addEventListener("input", e => {
    const { idx, field } = e.target.dataset;
    if (idx !== undefined && field) {
      state.rows[Number(idx)][field] = e.target.value;
      saveDraft();
      renderKPIs();
      renderEmailPreview();
    }
  });

  document.getElementById("sheetTableBody").addEventListener("change", e => {
    const { idx, field } = e.target.dataset;
    if (idx !== undefined && field === "status") {
      state.rows[Number(idx)].status = e.target.value;
      saveDraft();
      renderTable();
    }
  });

  document.getElementById("sheetTableBody").addEventListener("click", e => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.delete !== undefined) {
      state.rows.splice(Number(btn.dataset.delete), 1);
      saveDraft();
      renderTable();
    } else if (btn.dataset.dup !== undefined) {
      const i = Number(btn.dataset.dup);
      state.rows.splice(i + 1, 0, structuredClone(state.rows[i]));
      saveDraft();
      renderTable();
    } else if (btn.dataset.move !== undefined) {
      const i = Number(btn.dataset.idx);
      const target = i + Number(btn.dataset.move);
      if (target >= 0 && target < state.rows.length) {
        [state.rows[i], state.rows[target]] = [state.rows[target], state.rows[i]];
        saveDraft();
        renderTable();
      }
    }
  });

  document.getElementById("dateFilter").addEventListener("change", e => {
    state.selectedDate = e.target.value;
    renderTable();
  });

  document.getElementById("btnCopyToToday").addEventListener("click", () => {
    const sourceRows = getVisibleRows();
    if (sourceRows.length === 0) return;
    if (state.rows.length > 0 && !confirm(`Replace Today's ${state.rows.length} row(s) with ${sourceRows.length} row(s) from ${state.selectedDate}?`)) {
      return;
    }
    state.rows = sourceRows.map(r => ({
      project: r.project || "",
      lead: r.lead || "NA",
      member: r.member || "NA",
      deliveryDate: r.deliveryDate || "NA",
      commitment: "",
      status: "Pending",
      blocker: "NA",
      nextAction: r.nextAction || "—"
    }));
    state.selectedDate = "TODAY";
    saveDraft();
    renderTable();
    showToast(`Copied ${state.rows.length} projects to Today. Fill commitments and click Save to Sheet.`);
  });

  document.getElementById("searchInput").addEventListener("input", renderTable);
  document.getElementById("leadFilter").addEventListener("change", renderTable);
  document.getElementById("statusFilter").addEventListener("change", renderTable);

  document.getElementById("btnAddRow").addEventListener("click", () => {
    state.rows.push({
      project: "New Project",
      lead: "NA",
      member: "NA",
      deliveryDate: "NA",
      commitment: "",
      status: "Pending",
      blocker: "NA",
      nextAction: "—"
    });
    saveDraft();
    renderTable();
  });

  document.getElementById("btnResetDraft").addEventListener("click", () => {
    localStorage.removeItem(getDraftKey());
    if (state.n8nBaseUrl) {
      syncFromN8n();
    } else {
      state.rows = structuredClone(SAMPLE_ROWS);
      renderTable();
      showToast("Reset to sample data.");
    }
  });

  document.getElementById("escalationToggle").addEventListener("change", e => {
    state.escalationRequired = e.target.checked;
    document.getElementById("escalationLabel").textContent = e.target.checked ? "Yes" : "No";
    saveDraft();
    renderEmailPreview();
  });

  document.getElementById("includeNotesToggle").addEventListener("change", e => {
    state.includeNotes = e.target.checked;
    saveDraft();
    renderEmailPreview();
  });

  document.getElementById("catchupNotes").addEventListener("input", e => {
    state.catchupNotes = e.target.value;
    saveDraft();
    renderEmailPreview();
  });

  document.getElementById("btnCopyHtml").addEventListener("click", async () => {
    await navigator.clipboard.writeText(buildEmailHtml());
    showToast("Email HTML copied to clipboard!");
  });

  document.getElementById("btnCopyText").addEventListener("click", async () => {
    await navigator.clipboard.writeText(buildPlainTextSummary());
    showToast("Slack/WhatsApp summary copied!");
  });

  document.getElementById("btnExportCsv").addEventListener("click", exportCsv);
  document.getElementById("btnTestSelf").addEventListener("click", () => dispatchEmail(state.myEmail, true));
  document.getElementById("btnSendFounders").addEventListener("click", () =>
    dispatchEmail(document.getElementById("emailTo").value.trim(), false)
  );

  // Settings Modal
  const modal = document.getElementById("settingsModal");
  document.getElementById("btnSettings").addEventListener("click", () => modal.classList.remove("hidden"));
  document.getElementById("btnCloseSettings").addEventListener("click", () => modal.classList.add("hidden"));
  document.getElementById("btnTestConn").addEventListener("click", async () => {
    const base = document.getElementById("n8nBaseUrl").value.trim().replace(/\/+$/, "");
    const resEl = document.getElementById("connTestResult");
    if (!base) { resEl.textContent = "Enter a URL first."; return; }
    resEl.textContent = "Testing...";
    try {
      const r = await fetchWithTimeout(`${base}/tech-update-preview`);
      resEl.textContent = r.ok ? `✅ Connected (HTTP ${r.status})` : `❌ HTTP ${r.status}`;
    } catch (err) {
      resEl.textContent = `❌ ${err.message}`;
    }
  });

  document.getElementById("btnLoadSample").addEventListener("click", () => {
    state.rows = structuredClone(SAMPLE_ROWS);
    state.isLive = false;
    saveDraft();
    updateConnectionBadge();
    renderTable();
    modal.classList.add("hidden");
    showToast("Sample data loaded.");
  });

  document.getElementById("btnSaveSettings").addEventListener("click", () => {
    state.n8nBaseUrl = document.getElementById("n8nBaseUrl").value.trim();
    state.myEmail = document.getElementById("myEmail").value.trim();
    state.defaultToEmail = document.getElementById("defaultToEmail").value.trim();
    document.getElementById("emailTo").value = state.defaultToEmail;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      n8nBaseUrl: state.n8nBaseUrl,
      myEmail: state.myEmail,
      defaultToEmail: state.defaultToEmail
    }));
    modal.classList.add("hidden");
    syncFromN8n();
  });

  // History Modal
  const histModal = document.getElementById("historyModal");
  document.getElementById("btnHistory").addEventListener("click", () => {
    renderHistoryModal();
    histModal.classList.remove("hidden");
  });
  document.getElementById("btnCloseHistory").addEventListener("click", () => histModal.classList.add("hidden"));
  document.getElementById("btnClearHistory").addEventListener("click", () => {
    localStorage.removeItem(HISTORY_KEY);
    renderHistoryModal();
    updateDispatchBadge();
  });

  document.getElementById("btnRefresh").addEventListener("click", syncFromN8n);
  document.getElementById("btnSaveSheet").addEventListener("click", saveToSheet);
  document.getElementById("btnLoadPrev").addEventListener("click", () => {
    if (state.previousRows.length > 0) {
      state.rows = structuredClone(state.previousRows);
      document.getElementById("btnLoadPrev").style.display = "none";
      saveDraft();
      renderTable();
      showToast(`Loaded ${state.rows.length} projects from previous day. Fill today's commitments and click Save to Sheet.`);
    }
  });

  updateClockAndCountdown();
  setInterval(updateClockAndCountdown, 1000);
  updateConnectionBadge();
  updateDispatchBadge();
  renderTable();
  if (state.n8nBaseUrl && !restored) syncFromN8n();
}

init();
