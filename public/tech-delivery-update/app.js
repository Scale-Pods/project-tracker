const SAMPLE_ROWS = [
  {
    project: "Spectra",
    lead: "Naveen",
    member: "Yash",
    workType: "Client",
    deliveryDate: "04-Dec-2026",
    commitment: "Monitor the system and optimise the video generation. Fix the video generation server.",
    expectedOutput: "Stable video generation server",
    status: "Done",
    blocker: "Pillar 3: Accounts on Google Ads, Meta Ads, and Google Analytics have not yet been shared.",
    blockerCategory: "Client Dependency",
    nextAction: "Monitor, fix issues and make changes as per client feedback on Pillar 1, Pillar 2 & Pillar 3. Also, integrate the image and video generation server with Google and Meta Ads accounts.",
    owner: "Naveen"
  },
  {
    project: "Shills",
    lead: "NA",
    member: "Abeer, Mithul",
    workType: "Client",
    deliveryDate: "28-Nov-2026",
    commitment: "Deliver the Salon CRM and make changes based on client feedback on the Receivables system.",
    expectedOutput: "Salon CRM live",
    status: "Blocked",
    blocker: "Official confirmation hasn't been received yet. The client hasn't shared the new ledger sheet and configured the email ID for the report.",
    blockerCategory: "Client Dependency",
    nextAction: "Make the system live and do any changes as per client feedback.",
    owner: "Mithul"
  },
  {
    project: "Sambhav",
    lead: "Yash",
    member: "Hrishikesh",
    workType: "Client",
    deliveryDate: "28-Nov-2026",
    commitment: "Implement the changes to the existing system, as suggested by the client.",
    expectedOutput: "Client feedback implemented",
    status: "Done",
    blocker: "Feedback on Tally/GST integration hasn't yet been received from their accountant.",
    blockerCategory: "External Dependency",
    nextAction: "Complete the feedback changes by 3rd December.",
    owner: "Yash"
  },
  {
    project: "HR SaaS Tool",
    lead: "Aqib",
    member: "Manish",
    workType: "SaaS",
    deliveryDate: "NA",
    commitment: "Work on the voice agent and create the sequence/config plans.",
    expectedOutput: "Sequence & config plans ready",
    status: "Done",
    blocker: "NA",
    blockerCategory: "NA",
    nextAction: "Make a campaign live.",
    owner: "Aqib"
  },
  {
    project: "Receivables Recovery SaaS",
    lead: "Mithul",
    member: "Vishaka",
    workType: "SaaS",
    deliveryDate: "12-Dec-2026",
    commitment: "Modify it as per the feedback.",
    expectedOutput: "Updated recovery flow",
    status: "In Progress",
    blocker: "NA",
    blockerCategory: "NA",
    nextAction: "R&D on configuring the voice channel on customer accounts. Continue building the backend flows.",
    owner: "Mithul"
  },
  {
    project: "Marketing SaaS",
    lead: "Hrishikesh",
    member: "Nibhi",
    workType: "SaaS",
    deliveryDate: "18-Dec-2026",
    commitment: "Make progress in building the backend and frontend. Make it ready for a review on 4th December.",
    expectedOutput: "Backend & frontend progress",
    status: "Done",
    blocker: "NA",
    blockerCategory: "NA",
    nextAction: "Finish the replication and work on scalability.",
    owner: "Hrishikesh"
  },
  {
    project: "Operations Pod SaaS",
    lead: "Yash",
    member: "Harika",
    workType: "SaaS",
    deliveryDate: "NA",
    commitment: "Make progress in the CRR integration.",
    expectedOutput: "CRR integration progress",
    status: "Done",
    blocker: "NA",
    blockerCategory: "NA",
    nextAction: "Complete CRR integration and make it ready for a review meeting on 2nd December.",
    owner: "Yash"
  },
  {
    project: "Client Interaction and Proposal Automation",
    lead: "NA",
    member: "Numan",
    workType: "Internal",
    deliveryDate: "28-Nov-2026",
    commitment: "Complete building the proposal generation flow using Gamma based on the KB.",
    expectedOutput: "Proposal flow complete",
    status: "Done",
    blocker: "NA",
    blockerCategory: "NA",
    nextAction: "Do the modifications and test Gamma/Fireflies integration.",
    owner: "Numan"
  },
  {
    project: "Sales SaaS",
    lead: "NA",
    member: "Abeer, Naveen",
    workType: "SaaS",
    deliveryDate: "—",
    commitment: "Reverse-engineer Instantly and make progress on the AI integration.",
    expectedOutput: "AI integration progress",
    status: "Done",
    blocker: "NA",
    blockerCategory: "NA",
    nextAction: "—",
    owner: "Naveen"
  },
  {
    project: "Natura Spa - Guileo",
    lead: "Abeer",
    member: "Naveen",
    workType: "Client",
    deliveryDate: "28-Nov-2026",
    commitment: "Check Mindbody access details and integrate Mindbody.",
    expectedOutput: "Mindbody integration",
    status: "In Progress",
    blocker: "NA",
    blockerCategory: "NA",
    nextAction: "Set up WA and connect Mindbody to the system and integrate their CRM & calendar.",
    owner: "Abeer"
  }
];

const SETTINGS_KEY = "tech_update_settings_v2";
const HISTORY_KEY = "tech_update_history_v1";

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

function hasBlockerValue(row) {
  const b = (row.blocker || "").toLowerCase().trim();
  return b !== "" && b !== "na" && b !== "n/a" && b !== "none" && b !== "-" && b !== "—";
}

function getEmailRows(sourceRows = state.rows) {
  return sourceRows.filter(r => !/^qa(\s*\/\s*testing)?$/i.test((r.project || "").trim()));
}

function computeSummary(sourceRows = getEmailRows()) {
  let completed = 0, inProgress = 0, pending = 0, atRisk = 0, criticalBlockers = 0;
  for (const r of sourceRows) {
    const s = (r.status || "").toLowerCase();
    if (s.includes("done") || s.includes("complete")) completed++;
    else if (s.includes("block")) criticalBlockers++;
    else if (s.includes("progress")) inProgress++;
    else if (!s.includes("risk") && !s.includes("delay")) pending++;

    if (!s.includes("block") && (hasBlockerValue(r) || s.includes("risk") || s.includes("delay"))) {
      atRisk++;
    }
  }
  return { overall: sourceRows.length, completed, inProgress, pending, atRisk, criticalBlockers };
}

function renderKPIs() {
  const visible = getEmailRows(getVisibleRows());
  const sum = computeSummary(visible);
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
  const leads = [...new Set(getVisibleRows().map(r => (r.lead || "").trim()).filter(Boolean))].sort();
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
        <td style="padding:6px 3px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-weight:500;color:#111827;word-break:normal;overflow-wrap:break-word;">${esc(r.project)}</td>
        <td style="padding:6px 3px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;word-break:normal;overflow-wrap:break-word;">${esc(r.lead)}</td>
        <td style="padding:6px 3px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;word-break:normal;overflow-wrap:break-word;">${esc(r.member)}</td>
        <td style="padding:6px 3px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;word-break:normal;overflow-wrap:break-word;">${esc(r.deliveryDate)}</td>
        <td style="padding:6px 3px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#111827;word-break:normal;overflow-wrap:break-word;">${esc(r.commitment)}</td>
        <td style="padding:6px 3px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-weight:600;color:${color};word-break:normal;overflow-wrap:break-word;">${esc(r.status)}</td>
        <td style="padding:6px 3px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;word-break:normal;overflow-wrap:break-word;">${esc(r.blocker)}</td>
        <td style="padding:6px 3px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#374151;word-break:normal;overflow-wrap:break-word;">${esc(r.nextAction)}</td>
      </tr>
    `;
  }).join("");

  return `
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.35;color:#111827;width:100%;max-width:100%;">
      ${notesHtml}
      <table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:9.5px;line-height:1.35;text-align:left;">
        <thead>
          <tr style="background:#f9fafb;border-bottom:2px solid #d1d5db;">
            <th style="width:12%;padding:6px 3px;font-weight:700;color:#111827;">Project / Client</th>
            <th style="width:9%;padding:6px 3px;font-weight:700;color:#111827;">Project Lead</th>
            <th style="width:10%;padding:6px 3px;font-weight:700;color:#111827;">Team Member</th>
            <th style="width:10%;padding:6px 3px;font-weight:700;color:#111827;">Delivery Date</th>
            <th style="width:17%;padding:6px 3px;font-weight:700;color:#111827;">Today's Commitment</th>
            <th style="width:9%;padding:6px 3px;font-weight:700;color:#111827;">EOD Status</th>
            <th style="width:16%;padding:6px 3px;font-weight:700;color:#111827;">Blocker / Risk</th>
            <th style="width:17%;padding:6px 3px;font-weight:700;color:#111827;">Next Action</th>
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
    if (hasBlockerValue(r)) lines.push(`   - Blocker: ${r.blocker}`);
  });
  lines.push("", `*Overall:* ${sum.overall} | *Completed:* ${sum.completed} | *Pending:* ${sum.pending} | *At Risk:* ${sum.atRisk} | *Blockers:* ${sum.criticalBlockers}`);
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
  const [tDD, tMM, tYYYY] = today.split("/");
  const flippedToday = `${tMM}/${tDD}/${tYYYY}`;
  const yestDate = new Date(Date.now() - 86400000);
  const yesterday = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric"
  }).format(yestDate);

  const opts = [`<option value="TODAY">Today (${today}) — Editable</option>`];
  const pastDates = state.availableDates.filter(d => d !== today && d !== flippedToday).reverse();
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

const WORK_TYPE_OPTIONS = ["NA", "Client", "Internal", "SaaS"];
const BLOCKER_CATEGORY_OPTIONS = [
  "NA",
  "Client Dependency",
  "Technical Dependency",
  "Team Dependency",
  "Scope Change",
  "Priority Change",
  "Estimation",
  "Approval/Input"
];

function renderSelectOptions(options, currentVal) {
  const val = (currentVal || "NA").trim();
  const matched = options.find(o => o.toLowerCase() === val.toLowerCase());
  const list = matched || !val ? options : [...options, val];
  return list.map(opt => {
    const isSelected = opt.toLowerCase() === val.toLowerCase();
    return `<option value="${esc(opt)}" ${isSelected ? "selected" : ""}>${esc(opt)}</option>`;
  }).join("");
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toDateInputValue(val) {
  const s = (val || "").trim();
  if (!s || s === "NA" || s === "—" || s === "-") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function fromDateInputValue(iso) {
  if (!iso) return "NA";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const monthIdx = Number(m[2]) - 1;
  return `${m[3]}-${MONTHS_SHORT[monthIdx] || m[2]}-${m[1]}`;
}

let activeDateIdx = null;
let dateViewYear = new Date().getFullYear();
let dateViewMonth = new Date().getMonth();

function closeDatePopover() {
  const pop = document.getElementById("datePopover");
  if (pop) pop.classList.add("hidden");
  activeDateIdx = null;
}

function renderDatePopover() {
  const pop = document.getElementById("datePopover");
  if (!pop || activeDateIdx === null) return;
  const row = state.rows[activeDateIdx];
  const selIso = toDateInputValue(row?.deliveryDate || "");
  const todayIso = toDateInputValue(new Date().toISOString());

  const firstDay = new Date(dateViewYear, dateViewMonth, 1).getDay();
  const daysInMonth = new Date(dateViewYear, dateViewMonth + 1, 0).getDate();
  const monthLabel = `${MONTHS_SHORT[dateViewMonth]} ${dateViewYear}`;

  let cells = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]
    .map(d => `<div class="date-pop-dow">${d}</div>`).join("");
  for (let i = 0; i < firstDay; i++) cells += `<div></div>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${dateViewYear}-${String(dateViewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const cls = [
      "date-pop-day",
      iso === selIso ? "is-selected" : "",
      iso === todayIso ? "is-today" : ""
    ].filter(Boolean).join(" ");
    cells += `<button type="button" class="${cls}" data-pick-date="${iso}">${day}</button>`;
  }

  pop.innerHTML = `
    <div class="date-pop-head">
      <button type="button" class="action-btn" data-cal-nav="-1">&lsaquo;</button>
      <span>${monthLabel}</span>
      <button type="button" class="action-btn" data-cal-nav="1">&rsaquo;</button>
    </div>
    <div class="date-pop-grid">${cells}</div>
    <div class="date-pop-foot">
      <button type="button" class="btn-link" data-pick-date="">Clear (NA)</button>
      <button type="button" class="btn-link" data-pick-date="${todayIso}">Today</button>
    </div>
  `;
}

function openDatePopover(btn, idx) {
  let pop = document.getElementById("datePopover");
  if (!pop) {
    pop = document.createElement("div");
    pop.id = "datePopover";
    pop.className = "date-popover hidden";
    document.body.appendChild(pop);
    pop.addEventListener("click", e => {
      e.stopPropagation();
      const nav = e.target.closest("[data-cal-nav]");
      if (nav) {
        dateViewMonth += Number(nav.dataset.calNav);
        if (dateViewMonth < 0) { dateViewMonth = 11; dateViewYear--; }
        if (dateViewMonth > 11) { dateViewMonth = 0; dateViewYear++; }
        renderDatePopover();
        return;
      }
      const pick = e.target.closest("[data-pick-date]");
      if (pick && activeDateIdx !== null) {
        state.rows[activeDateIdx].deliveryDate = fromDateInputValue(pick.dataset.pickDate);
        saveDraft();
        closeDatePopover();
        renderTable();
      }
    });
    document.addEventListener("click", closeDatePopover);
  }

  activeDateIdx = idx;
  const iso = toDateInputValue(state.rows[idx]?.deliveryDate || "");
  const base = iso ? new Date(iso + "T00:00:00") : new Date();
  dateViewYear = base.getFullYear();
  dateViewMonth = base.getMonth();

  const rect = btn.getBoundingClientRect();
  pop.style.top = `${Math.min(rect.bottom + 6, window.innerHeight - 300)}px`;
  pop.style.left = `${Math.min(rect.left, window.innerWidth - 280)}px`;
  renderDatePopover();
  pop.classList.remove("hidden");
}

function autoSizeTextarea(el) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

function autoSizeAllTextareas() {
  document.querySelectorAll("#sheetTableBody textarea.cell-textarea").forEach(autoSizeTextarea);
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

    const tr = document.createElement("tr");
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
      <td data-label="Project / Client"><textarea class="cell-textarea" ${ro} rows="1" data-idx="${idx}" data-field="project">${esc(row.project)}</textarea></td>
      <td data-label="Project Lead"><input class="cell-input" ${ro} data-idx="${idx}" data-field="lead" value="${esc(row.lead)}" /></td>
      <td data-label="Team Member"><textarea class="cell-textarea" ${ro} rows="1" data-idx="${idx}" data-field="member">${esc(row.member)}</textarea></td>
      <td data-label="Work Type">
        <select class="cell-select" ${ro} data-idx="${idx}" data-field="workType">
          ${renderSelectOptions(WORK_TYPE_OPTIONS, row.workType)}
        </select>
      </td>
      <td data-label="Today's Commitment"><textarea class="cell-textarea" ${ro} rows="1" data-idx="${idx}" data-field="commitment">${esc(row.commitment)}</textarea></td>
      <td data-label="Expected Output / EOD Deliverable"><textarea class="cell-textarea" ${ro} rows="1" data-idx="${idx}" data-field="expectedOutput">${esc(row.expectedOutput || "NA")}</textarea></td>
      <td data-label="Overall Project Due Date">
        <button type="button" class="cell-input cell-date-btn" ${ro} data-date-picker="${idx}">
          <span>${esc(row.deliveryDate || "NA")}</span>
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        </button>
      </td>
      <td data-label="Status">
        <select class="cell-select status-${esc((row.status || '').split(' ')[0])}" ${ro} data-idx="${idx}" data-field="status">
          ${["Done", "In Progress", "Blocked", "Pending", "At Risk"].map(opt =>
            `<option value="${opt}" ${row.status === opt ? "selected" : ""}>${opt}</option>`
          ).join("")}
        </select>
      </td>
      <td data-label="Blocker / Dependency"><textarea class="cell-textarea" ${ro} rows="1" data-idx="${idx}" data-field="blocker">${esc(row.blocker)}</textarea></td>
      <td data-label="Blocker Category">
        <select class="cell-select" ${ro} data-idx="${idx}" data-field="blockerCategory">
          ${renderSelectOptions(BLOCKER_CATEGORY_OPTIONS, row.blockerCategory)}
        </select>
      </td>
      <td data-label="Next Action"><textarea class="cell-textarea" ${ro} rows="1" data-idx="${idx}" data-field="nextAction">${esc(row.nextAction)}</textarea></td>
      <td data-label="Owner"><input class="cell-input" ${ro} data-idx="${idx}" data-field="owner" value="${esc(row.owner || "NA")}" /></td>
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

  autoSizeAllTextareas();
  renderDateFilter();
  renderLeadFilter();
  renderKPIs();
  renderEmailPreview();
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

function getApiUrl(action) {
  return `/api/tech-update/${action}`;
}

async function syncFromN8n(historyOnly = false) {
  const btn = document.getElementById("btnRefresh");
  const origHtml = btn.innerHTML;
  if (!historyOnly) {
    btn.disabled = true;
    btn.textContent = "Syncing...";
  }

  try {
    const res = await fetchWithTimeout(getApiUrl("preview"));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data.rows)) {
      state.allRows = Array.isArray(data.allRows) ? data.allRows : [];
      state.availableDates = Array.isArray(data.availableDates) ? data.availableDates : [];
      state.previousRows = Array.isArray(data.previousRows) ? data.previousRows : [];

      if (data.sentToday) {
        const badge = document.getElementById("dispatchBadge");
        badge.textContent = data.sentTime ? `Sent Today (${data.sentTime})` : "Sent Today";
        badge.className = "badge badge-sent";
      }

      if (historyOnly) {
        renderDateFilter();
        return;
      }

      state.rows = data.rows;
      saveDraft();
      const prevBtn = document.getElementById("btnLoadPrev");
      if (prevBtn) {
        prevBtn.style.display = (getEmailRows(data.rows).length === 0 && state.previousRows.length > 0) ? "inline-flex" : "none";
      }
      if (data.subject) document.getElementById("emailSubject").value = data.subject;
      if (data.isClosedDay && getEmailRows(data.rows).length === 0) {
        document.getElementById("lastSyncedText").textContent =
          `Closed today (${data.date || getTodayIST()}) — 8:45 PM approval email is skipped.`;
      } else if (data.rows.length === 0 && data.debug) {
        const d = data.debug;
        document.getElementById("lastSyncedText").textContent =
          `0 rows matched ${d.todayISO} (Sheet had ${d.rawRowCount} rows; dates found: ${d.sampleDates?.join(", ") || "none"})`;
      } else {
        document.getElementById("lastSyncedText").textContent =
          `Synced ${data.rows.length} row(s) for ${data.date || getTodayIST()} at ${new Date().toLocaleTimeString()}`;
      }
      renderTable();
      showToast(`Synced ${data.rows.length} rows for today!`);
    } else if (!historyOnly) {
      throw new Error("Unexpected response format from n8n");
    }
  } catch (err) {
    if (!historyOnly) showToast(`Sync failed: ${err.message}`);
  } finally {
    if (!historyOnly) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

async function saveToSheet() {
  if (state.rows.length === 0) {
    showToast("Add at least one row before saving to Google Sheet.");
    return;
  }
  const btn = document.getElementById("btnSaveSheet");
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    const res = await fetchWithTimeout(getApiUrl("save"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: getTodayIST(),
        rows: state.rows
      })
    }, 45000);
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
  if (getEmailRows().length === 0) return showToast("Cannot send an empty update (0 rows).");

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
    const res = await fetchWithTimeout(getApiUrl("send"), {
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
      count: getEmailRows().length
    });
    showToast(isTest ? `Test email sent to ${toEmail}.` : "Tech Update sent to founders.");
  } catch (err) {
    showToast(`Send failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.innerHTML = orig;
  }
}

function exportCsv() {
  const headers = [
    "Project / Client", "Project Lead", "Team Member", "Work Type",
    "Today's Commitment", "Expected Output / EOD Deliverable",
    "Overall Project Due Date", "Status", "Blocker / Dependency",
    "Blocker Category", "Next Action", "Owner"
  ];
  const csvEsc = v => `"${String(v || "").replace(/"/g, '""')}"`;
  const lines = [headers.map(csvEsc).join(",")];
  getVisibleRows().forEach(r => {
    lines.push([
      r.project, r.lead, r.member, r.workType,
      r.commitment, r.expectedOutput, r.deliveryDate,
      r.status, r.blocker, r.blockerCategory, r.nextAction, r.owner
    ].map(csvEsc).join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `tech-update-${getTodayIST().replace(/\//g, "-")}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function init() {
  const saved = localStorage.getItem(SETTINGS_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      state.myEmail = parsed.myEmail || state.myEmail;
      state.defaultToEmail = parsed.defaultToEmail || state.defaultToEmail;
    } catch {}
  }

  const restored = loadDraft();
  document.getElementById("emailSubject").value = `Tech Update - ${getTodayIST()}`;
  document.getElementById("emailTo").value = state.defaultToEmail;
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
    if (e.target.tagName === "TEXTAREA") autoSizeTextarea(e.target);
    if (idx !== undefined && field) {
      state.rows[Number(idx)][field] = e.target.value;
      saveDraft();
      renderKPIs();
      renderEmailPreview();
    }
  });

  document.getElementById("sheetTableBody").addEventListener("change", e => {
    const { idx, field } = e.target.dataset;
    if (idx !== undefined && field) {
      const val = e.target.type === "date" ? fromDateInputValue(e.target.value) : e.target.value;
      state.rows[Number(idx)][field] = val;
      saveDraft();
      if (field === "status") renderTable();
      else renderEmailPreview();
    }
  });

  document.getElementById("sheetTableBody").addEventListener("click", e => {
    const dateBtn = e.target.closest("[data-date-picker]");
    if (dateBtn) {
      e.stopPropagation();
      openDatePopover(dateBtn, Number(dateBtn.dataset.datePicker));
      return;
    }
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
      workType: r.workType || "NA",
      deliveryDate: r.deliveryDate || "NA",
      commitment: r.commitment || "",
      expectedOutput: r.expectedOutput || "NA",
      status: "Pending",
      blocker: r.blocker || "NA",
      blockerCategory: r.blockerCategory || "NA",
      nextAction: r.nextAction || "—",
      owner: r.owner || "NA"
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
      workType: "NA",
      deliveryDate: "NA",
      commitment: "",
      expectedOutput: "NA",
      status: "Pending",
      blocker: "NA",
      blockerCategory: "NA",
      nextAction: "—",
      owner: "NA"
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
    showToast("Summary copied!");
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
    const resEl = document.getElementById("connTestResult");
    resEl.textContent = "Testing...";
    try {
      const r = await fetchWithTimeout("/api/tech-update/preview");
      resEl.textContent = r.ok ? `Connected (HTTP ${r.status})` : `HTTP ${r.status}`;
    } catch (err) {
      resEl.textContent = `${err.message}`;
    }
  });

  document.getElementById("btnLoadSample").addEventListener("click", () => {
    state.rows = structuredClone(SAMPLE_ROWS);
    saveDraft();
    renderTable();
    modal.classList.add("hidden");
    showToast("Sample data loaded.");
  });

  document.getElementById("btnSaveSettings").addEventListener("click", () => {
    state.myEmail = document.getElementById("myEmail").value.trim();
    state.defaultToEmail = document.getElementById("defaultToEmail").value.trim();
    document.getElementById("emailTo").value = state.defaultToEmail;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      myEmail: state.myEmail,
      defaultToEmail: state.defaultToEmail
    }));
    modal.classList.add("hidden");
    syncFromN8n();
  });

  document.getElementById("btnRefresh").addEventListener("click", () => syncFromN8n(false));
  document.getElementById("btnSaveSheet").addEventListener("click", saveToSheet);
  document.getElementById("btnLoadPrev").addEventListener("click", () => {
    if (state.previousRows.length > 0) {
      state.rows = structuredClone(state.previousRows);
      document.getElementById("btnLoadPrev").style.display = "none";
      saveDraft();
      renderTable();
      showToast(`Loaded ${state.rows.length} projects from previous day.`);
    }
  });

  updateDispatchBadge();
  renderTable();
  syncFromN8n(restored);
}

init();
