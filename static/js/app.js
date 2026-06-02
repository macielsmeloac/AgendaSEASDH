const state = {
  user: null,
  events: [],
  tags: [],
  viewDate: new Date(),
  viewMode: "month",
  tagFilter: [],
  selectedDate: null,
  selectedEvent: null,
  editingEventFields: false,
};

const $ = (selector) => document.querySelector(selector);
const weekdayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const authView = $("#auth-view");
const calendarView = $("#calendar-view");
const loginForm = $("#login-form");
const registerForm = $("#register-form");
const currentUser = $("#current-user");
const calendar = $("#calendar");
const periodLabel = $("#period-label");
const eventDialog = $("#event-dialog");
const eventForm = $("#event-form");
const dayDialog = $("#day-dialog");
const dayTitle = $("#day-title");
const dayEvents = $("#day-events");
const historyDialog = $("#history-dialog");
const historyList = $("#history-list");
const adminButton = $("#admin-button");
const adminPanel = $("#admin-panel");
const adminUsers = $("#admin-users");
const adminEvents = $("#admin-events");
const adminTags = $("#admin-tags");
const tagFilterMenu = $("#tag-filter-menu");
const tagFilterToggle = $("#tag-filter-toggle");
const exportPdfButton = $("#export-pdf");
const tagCreator = $("#tag-creator");
const newTagName = $("#new-tag-name");
const newTagColor = $("#new-tag-color");
const createTagButton = $("#create-tag");
const cancelTagCreatorButton = $("#cancel-tag-creator");
const saveTagButton = $("#save-tag");
const deleteEventButton = $("#delete-event");
const editEventButton = $("#edit-event");
const saveEventButton = eventForm.querySelector('button[type="submit"]');
const cancelEventButton = eventForm.querySelector(".actions-row [data-close-dialog]");

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir a ação.");
  return data;
}

function notify(message) {
  alert(message);
}

function toISODate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseISODate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(value) {
  return parseISODate(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  }[char]));
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function startOfWeek(date) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

function eventDate(event) {
  return event.event_date;
}

function eventTime(event) {
  return event.event_time || "";
}

function eventTag(event) {
  if (!event.tag_name) return null;
  return { name: event.tag_name, color: event.tag_color || "#667085" };
}

function readableTextColor(backgroundColor) {
  const hex = String(backgroundColor || "").replace("#", "").trim();
  const normalized = hex.length === 3 ? hex.split("").map((char) => char + char).join("") : hex;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return "#ffffff";

  const red = parseInt(normalized.slice(0, 2), 16);
  const green = parseInt(normalized.slice(2, 4), 16);
  const blue = parseInt(normalized.slice(4, 6), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance > 0.58 ? "#162018" : "#ffffff";
}

function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function setAuthTab(tab) {
  document.querySelectorAll("[data-auth-tab]").forEach((button) => button.classList.toggle("active", button.dataset.authTab === tab));
  loginForm.classList.toggle("hidden", tab !== "login");
  registerForm.classList.toggle("hidden", tab !== "register");
}

function showApp() {
  authView.classList.add("hidden");
  calendarView.classList.remove("hidden");
  calendarView.setAttribute("aria-hidden", "false");
  currentUser.textContent = `${state.user.displayName} (${state.user.role})`;
  adminButton.classList.toggle("hidden", state.user.role !== "admin");
}

function showAuth() {
  document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
  tagFilterMenu?.classList.add("hidden");
  adminPanel.classList.add("hidden");
  state.viewDate = new Date();
  state.viewMode = "month";
  state.tagFilter = [];
  state.selectedDate = null;
  state.selectedEvent = null;
  state.editingEventFields = false;
  currentUser.textContent = "";
  adminButton.classList.add("hidden");
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === "month");
  });
  setAuthTab("login");
  authView.classList.remove("hidden");
  calendarView.classList.add("hidden");
  calendarView.setAttribute("aria-hidden", "true");
}

async function refreshAll() {
  const [{ events }, { tags }] = await Promise.all([api("/api/events"), api("/api/tags")]);
  state.events = events;
  state.tags = tags;
  fillTagFilterOptions();
  renderCalendar();
  if (!adminPanel.classList.contains("hidden")) renderAdminPanel();
}

function fillTagFilterOptions() {
  if (!tagFilterMenu) return;
  tagFilterMenu.replaceChildren();
  const allRow = make("label", "check-row");
  const allInput = document.createElement("input");
  allInput.type = "checkbox";
  allInput.checked = state.tagFilter.length === 0;
  allInput.addEventListener("change", () => {
    state.tagFilter = [];
    fillTagFilterOptions();
    renderCalendar();
  });
  allRow.append(allInput, make("span", "", "Todas as etiquetas"));
  tagFilterMenu.append(allRow);

  state.tags.forEach((tag) => {
    const row = make("label", "check-row");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = tag.id;
    input.checked = state.tagFilter.includes(String(tag.id));
    input.addEventListener("change", () => {
      const value = String(tag.id);
      state.tagFilter = input.checked
        ? [...state.tagFilter, value]
        : state.tagFilter.filter((tagId) => tagId !== value);
      fillTagFilterOptions();
      renderCalendar();
    });
    const swatch = make("span", "tag-swatch");
    swatch.style.backgroundColor = tag.color;
    row.append(input, swatch, make("span", "", tag.name));
    if (tag.can_delete) {
      const removeButton = make("button", "tag-remove", "×");
      removeButton.type = "button";
      removeButton.title = "Excluir etiqueta";
      removeButton.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!confirm(`Excluir a etiqueta "${tag.name}"? Os eventos ficarão sem etiqueta.`)) return;
        await api(`/api/tags/${tag.id}`, { method: "DELETE" });
        state.tagFilter = state.tagFilter.filter((tagId) => tagId !== String(tag.id));
        await refreshAll();
      });
      row.append(removeButton);
    }
    tagFilterMenu.append(row);
  });
}

function setPeriodLabel(text) {
  periodLabel.textContent = text;
}

function renderCalendar() {
  calendar.replaceChildren();
  if (state.viewMode === "month") renderMonth();
  if (state.viewMode === "week") renderWeek();
  if (state.viewMode === "day") renderDay();
  updateTagFilterLabel();
}

function updateTagFilterLabel() {
  if (!tagFilterToggle) return;
  tagFilterToggle.textContent = state.tagFilter.length ? `Etiquetas (${state.tagFilter.length})` : "Filtrar etiquetas";
}

function renderWeekdays() {
  const row = make("div", "weekdays");
  weekdayNames.forEach((name) => row.append(make("div", "", name)));
  calendar.append(row);
}

function renderMonth() {
  const first = startOfMonth(state.viewDate);
  const last = endOfMonth(state.viewDate);
  setPeriodLabel(state.viewDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }));
  renderWeekdays();

  const cells = [];
  for (let i = 0; i < first.getDay(); i++) {
    const day = new Date(first);
    day.setDate(day.getDate() - (first.getDay() - i));
    cells.push({ date: day, other: true });
  }
  for (let day = 1; day <= last.getDate(); day++) {
    cells.push({ date: new Date(state.viewDate.getFullYear(), state.viewDate.getMonth(), day), other: false });
  }
  while (cells.length % 7 !== 0) {
    const day = new Date(last);
    day.setDate(last.getDate() + (cells.length - first.getDay() - last.getDate() + 1));
    cells.push({ date: day, other: true });
  }

  const wrap = make("div", "days month");
  cells.forEach((cell) => wrap.append(renderDayCell(cell.date, cell.other)));
  calendar.append(wrap);
}

function renderWeek() {
  const start = startOfWeek(state.viewDate);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  setPeriodLabel(`${formatDate(toISODate(start))} a ${formatDate(toISODate(end))}`);
  renderWeekdays();
  const wrap = make("div", "days week");
  for (let i = 0; i < 7; i++) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    wrap.append(renderDayCell(day, false, true));
  }
  calendar.append(wrap);
}

function renderDay() {
  const iso = toISODate(state.viewDate);
  setPeriodLabel(parseISODate(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  const wrap = make("div", "day-view");
  const events = eventsForDay(iso);
  if (!events.length) wrap.append(emptyState("Nenhum evento para esta data."));
  events.forEach((event) => wrap.append(renderEventPill(event, true)));
  calendar.append(wrap);
}

function renderDayCell(date, other = false, withMonth = false) {
  const iso = toISODate(date);
  const dayEvents = eventsForDay(iso);
  const today = iso === toISODate(new Date());
  const classes = ["day"];
  if (other) classes.push("other");
  if (today) classes.push("today");
  if (dayEvents.length) classes.push("has-events");
  const cell = make("button", classes.join(" "));
  cell.type = "button";
  const label = withMonth ? date.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }) : String(date.getDate());
  const dateRow = make("div", "date-num");
  dateRow.append(make("span", "", label));
  if (today) dateRow.append(make("span", "today-label", "Hoje"));
  cell.append(dateRow);
  const list = make("div", "event-list");
  dayEvents.slice(0, 4).forEach((event) => list.append(renderEventPill(event)));
  if (!dayEvents.length) list.append(make("span", "event-meta", "Sem eventos"));
  if (dayEvents.length > 4) list.append(make("span", "more-events", `+${dayEvents.length - 4} evento(s)`));
  cell.append(list);
  cell.addEventListener("click", () => openDayDialog(iso));
  return cell;
}

function renderEventPill(event, detailed = false) {
  const item = make("article", "event-pill");
  const tag = eventTag(event);
  if (tag) {
    const badge = make("span", "tag-badge", tag.name);
    badge.style.backgroundColor = tag.color;
    badge.style.color = readableTextColor(tag.color);
    badge.style.setProperty("--tag-text", readableTextColor(tag.color));
    item.append(badge);
  }
  const title = make("strong", "", event.title);
  item.append(title);
  if (event.description) {
    item.append(make("p", "event-description", event.description));
  }
  const metaRow = make("div", "event-meta-row");
  if (eventTime(event)) metaRow.append(make("span", "event-time", eventTime(event)));
  if (event.location) metaRow.append(make("span", "event-meta", event.location));
  if (event.owner_name) metaRow.append(make("span", "event-meta", event.owner_name));
  if (metaRow.childNodes.length) item.append(metaRow);
  item.addEventListener("click", (click) => {
    click.stopPropagation();
    openEventDialog(eventDate(event), event);
  });
  return item;
}

function eventsForDay(iso) {
  return state.events
    .filter((event) => eventDate(event) === iso)
    .filter((event) => !state.tagFilter.length || state.tagFilter.includes(String(event.tag_id)))
    .sort((a, b) => eventTime(a).localeCompare(eventTime(b)));
}

function fillTagOptions(selected = "") {
  const select = eventForm.elements.tagId;
  select.replaceChildren();
  select.append(new Option("Sem etiqueta", ""));
  state.tags.forEach((tag) => select.append(new Option(tag.name, tag.id)));
  select.value = selected || "";
}

function openTagCreator() {
  tagCreator?.classList.remove("hidden");
  if (newTagName) {
    newTagName.value = "";
    newTagName.focus();
  }
  if (newTagColor && !newTagColor.value) {
    newTagColor.value = "#216b3a";
  }
}

function closeTagCreator() {
  tagCreator?.classList.add("hidden");
  if (newTagName) newTagName.value = "";
  if (newTagColor) newTagColor.value = "#216b3a";
}

function setEventFieldsEnabled(enabled) {
  ["title", "description", "eventDate", "eventTime", "location", "tagId"].forEach((name) => {
    if (eventForm.elements[name]) eventForm.elements[name].disabled = !enabled;
  });
  if (createTagButton) createTagButton.disabled = !enabled;
}

function setEventActionMode(mode, canEditEvent = false) {
  const isExistingView = mode === "view";
  const isEditing = mode === "edit";
  const isNew = mode === "new";
  deleteEventButton?.classList.toggle("hidden", !(isExistingView && canEditEvent));
  editEventButton?.classList.toggle("hidden", !(isExistingView && canEditEvent));
  saveEventButton?.classList.toggle("hidden", !(isNew || isEditing));
  cancelEventButton?.classList.toggle("hidden", !(isNew || isEditing));
  setEventFieldsEnabled(isNew || isEditing);
}

function openEventDialog(isoDate = toISODate(state.viewDate), event = null) {
  state.selectedDate = isoDate;
  state.selectedEvent = event;
  state.editingEventFields = !event;
  closeTagCreator();
  eventForm.reset();
  fillTagOptions(event?.tag_id || "");
  eventForm.elements.id.value = event?.id || "";
  eventForm.elements.title.value = event?.title || "";
  eventForm.elements.description.value = event?.description || "";
  eventForm.elements.eventDate.value = event?.event_date || isoDate;
  eventForm.elements.eventTime.value = event?.event_time || "";
  eventForm.elements.location.value = event?.location || "";
  $("#event-dialog-title").textContent = event ? "Detalhes do evento" : "Novo evento";
  setEventActionMode(event ? "view" : "new", event ? canEdit(event) : false);
  $("#event-owner").textContent = event ? `Agendado por: ${event.owner_name || "---"}${event.owner_department ? ` | ${event.owner_department}` : ""}${event.owner_email ? ` | ${event.owner_email}` : ""}` : `Agendado por: ${state.user.displayName}`;
  eventDialog.showModal();
}

function canEdit(event) {
  return state.user.role === "admin" || event.owner_id === state.user.id;
}

function openDayDialog(isoDate) {
  state.selectedDate = isoDate;
  const events = eventsForDay(isoDate);
  dayTitle.textContent = `Eventos - ${formatDate(isoDate)}`;
  dayEvents.replaceChildren();
  if (!events.length) dayEvents.append(emptyState("Nenhum evento para esta data."));
  events.forEach((event) => dayEvents.append(renderListRow(event.title, [eventTime(event) || "Sem hora", event.location, event.owner_name || "---"].filter(Boolean).join(" | "), [
    { label: "Abrir", action: () => { dayDialog.close(); openEventDialog(isoDate, event); } },
  ])));
  dayDialog.showModal();
}

function currentPeriodRange() {
  if (state.viewMode === "month") {
    const start = startOfMonth(state.viewDate);
    const end = endOfMonth(state.viewDate);
    return {
      start: toISODate(start),
      end: toISODate(end),
      title: state.viewDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }),
    };
  }
  if (state.viewMode === "week") {
    const start = startOfWeek(state.viewDate);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return {
      start: toISODate(start),
      end: toISODate(end),
      title: `${formatDate(toISODate(start))} a ${formatDate(toISODate(end))}`,
    };
  }
  const iso = toISODate(state.viewDate);
  return { start: iso, end: iso, title: formatDate(iso) };
}

function filteredEventsForPeriod() {
  const range = currentPeriodRange();
  return state.events
    .filter((event) => event.event_date >= range.start && event.event_date <= range.end)
    .filter((event) => !state.tagFilter.length || state.tagFilter.includes(String(event.tag_id)))
    .sort((first, second) => `${first.event_date} ${eventTime(first)}`.localeCompare(`${second.event_date} ${eventTime(second)}`));
}

function activeTagNames() {
  if (!state.tagFilter.length) return "Todas as etiquetas";
  return state.tags
    .filter((tag) => state.tagFilter.includes(String(tag.id)))
    .map((tag) => tag.name)
    .join(", ");
}

function eventMarkup(event) {
  const tag = eventTag(event);
  const tagHtml = tag
    ? `<span class="tag-badge" style="background:${escapeHtml(tag.color)};color:${readableTextColor(tag.color)}">${escapeHtml(tag.name)}</span>`
    : "";
  const timeHtml = event.event_time ? `<span class="event-time">${escapeHtml(event.event_time)}</span>` : "";
  const locationHtml = event.location ? `<span class="event-meta">${escapeHtml(event.location)}</span>` : "";
  const ownerHtml = event.owner_name ? `<span class="event-meta">${escapeHtml(event.owner_name)}</span>` : "";
  const descriptionHtml = event.description ? `<p class="event-description">${escapeHtml(event.description)}</p>` : "";
  return `
    <article class="event-pill print-event">
      ${tagHtml}
      <strong>${escapeHtml(event.title)}</strong>
      ${descriptionHtml}
      <div class="event-meta-row">
        ${timeHtml}
        ${locationHtml}
        ${ownerHtml}
      </div>
    </article>
  `;
}

function printableDayCell(date, events, other = false, withMonth = false) {
  const iso = toISODate(date);
  const today = iso === toISODate(new Date());
  const classes = ["day"];
  if (other) classes.push("other");
  if (today) classes.push("today");
  if (events.length) classes.push("has-events");
  const label = withMonth ? date.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }) : String(date.getDate());
  const eventsHtml = events.length
    ? events.slice(0, 4).map((event) => eventMarkup(event)).join("")
    : `<span class="event-meta">Sem eventos</span>`;
  const moreHtml = events.length > 4 ? `<span class="more-events">+${events.length - 4} evento(s)</span>` : "";
  return `
    <div class="${classes.join(" ")}">
      <div class="date-num">
        <span>${escapeHtml(label)}</span>
        ${today ? '<span class="today-label">Hoje</span>' : ""}
      </div>
      <div class="event-list">
        ${eventsHtml}
        ${moreHtml}
      </div>
    </div>
  `;
}

function printableCalendarBody(viewMode, viewDate) {
  if (viewMode === "day") {
    const iso = toISODate(viewDate);
    const events = eventsForDay(iso);
    return `
      <div class="print-calendar">
        <div class="print-day-head">
          <h2>${escapeHtml(parseISODate(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</h2>
          <p>${events.length ? `${events.length} evento(s)` : "Nenhum evento para esta data."}</p>
        </div>
        <div class="day-view print-day-view">
          ${events.length ? events.map((event) => eventMarkup(event)).join("") : '<div class="empty-state">Nenhum evento para esta data.</div>'}
        </div>
      </div>
    `;
  }

  const first = viewMode === "week" ? startOfWeek(viewDate) : startOfMonth(viewDate);
  const last = viewMode === "week" ? new Date(first) : endOfMonth(viewDate);
  if (viewMode === "week") last.setDate(first.getDate() + 6);
  const cells = [];

  if (viewMode === "month") {
    const monthFirst = startOfMonth(viewDate);
    const monthLast = endOfMonth(viewDate);
    for (let i = 0; i < monthFirst.getDay(); i++) {
      const day = new Date(monthFirst);
      day.setDate(day.getDate() - (monthFirst.getDay() - i));
      cells.push({ date: day, other: true });
    }
    for (let day = 1; day <= monthLast.getDate(); day++) {
      cells.push({ date: new Date(viewDate.getFullYear(), viewDate.getMonth(), day), other: false });
    }
    while (cells.length % 7 !== 0) {
      const day = new Date(monthLast);
      day.setDate(monthLast.getDate() + (cells.length - monthFirst.getDay() - monthLast.getDate() + 1));
      cells.push({ date: day, other: true });
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const day = new Date(first);
      day.setDate(first.getDate() + i);
      cells.push({ date: day, other: false });
    }
  }

  const rows = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7).map((cell) => printableDayCell(cell.date, eventsForDay(toISODate(cell.date)), cell.other, viewMode === "week")).join(""));
  }

  return `
    <div class="print-calendar">
      <div class="weekdays">
        ${weekdayNames.map((name) => `<div>${escapeHtml(name)}</div>`).join("")}
      </div>
      <div class="days ${viewMode}">
        ${rows.map((row) => `<div class="print-row">${row}</div>`).join("")}
      </div>
    </div>
  `;
}

function exportCurrentViewPdf() {
  const range = currentPeriodRange();
  exportPdfDocument({
    title: range.title,
    viewMode: state.viewMode,
    viewDate: new Date(state.viewDate),
    events: filteredEventsForPeriod(),
    tagLabel: activeTagNames(),
  });
}

function exportSelectedDayPdf() {
  const isoDate = state.selectedDate || toISODate(state.viewDate);
  exportPdfDocument({
    title: formatDate(isoDate),
    viewMode: "day",
    viewDate: parseISODate(isoDate),
    events: eventsForDay(isoDate),
    tagLabel: activeTagNames(),
  });
}

function exportPdfDocument({ title, viewMode, viewDate, tagLabel }) {
  const monthLabel = viewDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const printableCalendar = printableCalendarBody(viewMode, viewDate);

  const printable = `
    <!doctype html>
    <html lang="pt-BR">
    <head>
      <meta charset="utf-8">
      <title>Agenda SEASDH - ${escapeHtml(title)}</title>
      <style>
        @page { margin: 10mm; size: A4 landscape; }
        body {
          margin: 0;
          min-height: 100vh;
          color: #172019;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
          background:
            linear-gradient(rgba(255,255,255,.80), rgba(255,255,255,.90)),
            url("/static/img/fundo-calendario.jpg") center/cover fixed;
        }
        .print-shell { width: 100%; min-height: 100vh; }
        .sheet {
          width: 100%;
          max-width: 1120px;
          margin: 0 auto;
          padding: 0 8px 10px;
        }
        .brand-header { height: 90px; margin-bottom: 12px; }
        .print-panel {
          background: rgba(255,255,255,.92);
          border: 1px solid rgba(20,32,24,.14);
          border-radius: 8px;
          box-shadow: 0 8px 22px rgba(15,23,42,.08);
          padding: 12px;
        }
        .print-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 12px;
        }
        .print-header h1 { margin: 2px 0 4px; font-size: 24px; }
        .print-header .sub { color: #47564d; font-size: 13px; line-height: 1.45; }
        .print-header .period { font-size: 16px; font-weight: 800; color: #124f29; text-transform: capitalize; }
        .print-calendar { display: grid; gap: 8px; }
        .print-day-head h2 { margin: 0; font-size: 20px; text-transform: capitalize; }
        .print-day-head p { margin: 4px 0 0; color: #53645b; }
        .days.month, .days.week { display: grid; gap: 8px; }
        .days.month .print-row, .days.week .print-row { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
        .day { min-height: 132px; background: rgba(255,255,255,.92); border-radius: 8px; border: 1px solid rgba(20,32,24,.1); padding: 8px; display: grid; gap: 7px; align-content: start; break-inside: avoid; page-break-inside: avoid; }
        .day.today { border: 2px solid #1f6f3b; background: linear-gradient(180deg, #fff, #e8f4eb); }
        .day.other { opacity: .55; }
        .date-num { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-weight: 900; }
        .today-label { color: #124f29; background: #dff0e4; border-radius: 999px; padding: 2px 7px; font-size: 10px; font-weight: 900; }
        .event-list { display: grid; gap: 5px; min-width: 0; }
        .event-pill { border: 1px solid rgba(20,32,24,.08); background: rgba(255,255,255,.96); border-radius: 7px; padding: 6px; display: grid; gap: 4px; min-width: 0; break-inside: avoid; page-break-inside: avoid; }
        .event-pill strong { font-size: 12px; line-height: 1.25; overflow-wrap: anywhere; }
        .print-event .event-description { margin: 0; color: #47564d; font-size: 11px; line-height: 1.35; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
        .event-pill .tag-badge { width: fit-content; max-width: 100%; border-radius: 999px; padding: 2px 7px; font-size: 11px; font-weight: 900; }
        .event-pill .event-time { color: #124f29; font-weight: 900; }
        .event-pill .event-meta { color: #5d6b63; font-size: 12px; line-height: 1.3; }
        .event-meta-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
        .more-events { color: #124f29; font-weight: 800; font-size: 12px; }
        .empty-state { border: 1px dashed #9bad9f; border-radius: 8px; padding: 18px; background: rgba(255,255,255,.8); color: #66756d; }
        .print-tags { margin-top: 8px; color: #53645b; font-size: 12px; }
        .print-footer { margin-top: 10px; color: #66756d; font-size: 11px; text-align: right; }
        @media print {
          .brand-header { display: flex !important; }
          .app-footer { display: block !important; }
        }
      </style>
    </head>
    <body>
      <div class="print-shell">
        <main class="sheet">
          <header class="brand-header"><img src="/static/img/cabecalho.jpg" alt="Cabeçalho"></header>
          <section class="print-panel">
            <div class="print-header">
              <div>
                <p class="eyebrow">Agenda institucional</p>
                <h1>Agenda SEASDH</h1>
                <div class="sub">Assistência Social e Direitos Humanos</div>
              </div>
              <div class="sub" style="text-align:right">
                <div class="period">${escapeHtml(title)}</div>
                <div>Etiquetas: ${escapeHtml(tagLabel)}</div>
              </div>
            </div>
            ${viewMode === "day" ? `<div class="print-tags">Visualização diária</div>` : `<div class="print-tags">Visualização ${escapeHtml(viewMode === "week" ? "semanal" : "mensal")} • ${escapeHtml(monthLabel)}</div>`}
            ${printableCalendar}
          </section>
          <div class="print-footer">Agenda SEASDH - Assistência Social e Direitos Humanos</div>
        </main>
      </div>
      <script>
        window.addEventListener("load", () => {
          setTimeout(() => {
            window.print();
          }, 400);
        });
      </script>
    </body>
    </html>
  `;
  const popup = window.open("about:blank", "_blank", "noopener,noreferrer,width=1280,height=900");
  if (!popup) {
    notify("Permita janelas pop-up para exportar o PDF.");
    return;
  }
  popup.document.open();
  popup.document.write(printable);
  popup.document.close();
  popup.focus();
  popup.addEventListener("afterprint", () => popup.close(), { once: true });
}

function renderListRow(title, subtitle, actions = []) {
  const row = make("div", "list-row");
  const main = make("div", "list-row-main");
  main.append(make("strong", "", title));
  if (subtitle) main.append(make("span", "event-meta", subtitle));
  const actionBox = make("div", "list-actions");
  actions.forEach(({ label, action, danger }) => {
    const button = make("button", danger ? "danger-outline" : "ghost", label);
    button.type = "button";
    button.addEventListener("click", action);
    actionBox.append(button);
  });
  row.append(main, actionBox);
  return row;
}

function emptyState(message) {
  return make("div", "empty-state", message);
}

async function renderHistory() {
  const { history } = await api("/api/history");
  historyList.replaceChildren();
  if (!history.length) historyList.append(emptyState("Nenhum registro."));
  const labels = { created: "Criado", updated: "Atualizado", deleted: "Removido" };
  history.forEach((item) => {
    const when = new Date(item.created_at).toLocaleString("pt-BR");
    historyList.append(renderListRow(`${labels[item.action] || item.action}: ${item.event_title}`, `${formatDate(item.event_date)} ${item.event_time || ""} | ${item.owner_name} | Registro: ${when}`));
  });
}

async function renderAdminPanel() {
  const [{ users }, { events }, { tags }] = await Promise.all([api("/api/admin/users"), api("/api/events"), api("/api/tags")]);
  adminUsers.replaceChildren();
  users.forEach((user) => {
    const actions = [];
    if (user.id !== state.user.id) {
      actions.push({
        label: user.approved ? "Suspender" : "Aprovar",
        action: async () => {
          await api(`/api/admin/users/${user.id}/approval`, { method: "PUT", body: JSON.stringify({ approved: !user.approved }) });
          renderAdminPanel();
        },
      });
      actions.push({
        label: user.role === "admin" ? "Remover admin" : "Tornar admin",
        action: async () => {
          await api(`/api/admin/users/${user.id}/role`, { method: "PUT", body: JSON.stringify({ role: user.role === "admin" ? "user" : "admin" }) });
          renderAdminPanel();
        },
      });
      actions.push({
        label: "Remover",
        danger: true,
        action: async () => {
          if (!confirm(`Remover ${user.displayName}?`)) return;
          await api(`/api/admin/users/${user.id}`, { method: "DELETE" });
          renderAdminPanel();
        },
      });
    }
    adminUsers.append(renderListRow(user.displayName, `${user.username} | ${user.role} | ${user.approved ? "Aprovado" : "Pendente"}`, actions));
  });

  adminEvents.replaceChildren();
  if (!events.length) adminEvents.append(emptyState("Nenhum evento."));
  events.forEach((event) => adminEvents.append(renderListRow(event.title, `${formatDate(event.event_date)} ${event.event_time || ""} | ${event.owner_name}`, [
    { label: "Abrir", action: () => openEventDialog(event.event_date, event) },
  ])));

  adminTags.replaceChildren();
  if (!tags.length) adminTags.append(emptyState("Nenhuma etiqueta."));
  tags.forEach((tag) => {
    const actions = [];
    if (tag.can_delete) {
      actions.push({
        label: "Remover",
        danger: true,
        action: async () => {
          if (!confirm(`Remover a etiqueta "${tag.name}"? Os eventos ficarão sem etiqueta.`)) return;
          await api(`/api/tags/${tag.id}`, { method: "DELETE" });
          await refreshAll();
        },
      });
    }
    adminTags.append(renderListRow(tag.name, `${tag.color} | ${tag.can_delete ? "Pode remover" : "Protegida"}`, actions));
  });
}

async function boot() {
  const { user } = await api("/api/me");
  state.user = user;
  if (!user) {
    showAuth();
    return;
  }
  showApp();
  await refreshAll();
}

document.querySelectorAll("[data-auth-tab]").forEach((button) => button.addEventListener("click", () => setAuthTab(button.dataset.authTab)));

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const payload = Object.fromEntries(new FormData(loginForm).entries());
    const { user } = await api("/api/login", { method: "POST", body: JSON.stringify(payload) });
    state.user = user;
    showApp();
    await refreshAll();
  } catch (error) {
    notify(error.message);
  }
});

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const payload = Object.fromEntries(new FormData(registerForm).entries());
    await api("/api/register", { method: "POST", body: JSON.stringify(payload) });
    registerForm.reset();
    setAuthTab("login");
    notify("Cadastro realizado com sucesso. Aguarde a aprovação do administrador para entrar.");
  } catch (error) {
    notify(error.message);
  }
});

$("#logout-button").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" });
  state.user = null;
  showAuth();
});

$("#prev-period").addEventListener("click", () => {
  if (state.viewMode === "month") state.viewDate = new Date(state.viewDate.getFullYear(), state.viewDate.getMonth() - 1, 1);
  if (state.viewMode === "week") state.viewDate.setDate(state.viewDate.getDate() - 7);
  if (state.viewMode === "day") state.viewDate.setDate(state.viewDate.getDate() - 1);
  renderCalendar();
});

$("#next-period").addEventListener("click", () => {
  if (state.viewMode === "month") state.viewDate = new Date(state.viewDate.getFullYear(), state.viewDate.getMonth() + 1, 1);
  if (state.viewMode === "week") state.viewDate.setDate(state.viewDate.getDate() + 7);
  if (state.viewMode === "day") state.viewDate.setDate(state.viewDate.getDate() + 1);
  renderCalendar();
});

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => {
    state.viewMode = button.dataset.view;
    document.querySelectorAll("[data-view]").forEach((item) => item.classList.toggle("active", item === button));
    renderCalendar();
  });
});

tagFilterToggle?.addEventListener("click", () => {
  tagFilterMenu?.classList.toggle("hidden");
});

exportPdfButton?.addEventListener("click", exportCurrentViewPdf);

$("#new-event").addEventListener("click", () => openEventDialog(toISODate(state.viewDate)));

document.querySelectorAll("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => eventDialog.close()));
$("[data-close-day]").addEventListener("click", () => dayDialog.close());
$("[data-close-history]").addEventListener("click", () => historyDialog.close());

eventForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(eventForm).entries());
  payload.tagId = payload.tagId || null;
  try {
    if (payload.id) {
      await api(`/api/events/${payload.id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await api("/api/events", { method: "POST", body: JSON.stringify(payload) });
    }
    eventDialog.close();
    await refreshAll();
  } catch (error) {
    notify(error.message);
  }
});

$("#delete-event").addEventListener("click", async () => {
  const id = eventForm.elements.id.value;
  if (!id || !confirm("Remover este evento?")) return;
  try {
    await api(`/api/events/${id}`, { method: "DELETE" });
    eventDialog.close();
    await refreshAll();
  } catch (error) {
    notify(error.message);
  }
});

editEventButton?.addEventListener("click", () => {
  state.editingEventFields = true;
  $("#event-dialog-title").textContent = "Editar evento";
  setEventActionMode("edit", true);
});

createTagButton?.addEventListener("click", () => {
  if (tagCreator?.classList.contains("hidden")) {
    openTagCreator();
  } else {
    closeTagCreator();
  }
});

cancelTagCreatorButton?.addEventListener("click", () => closeTagCreator());

saveTagButton?.addEventListener("click", async () => {
  const name = newTagName?.value.trim();
  const color = newTagColor?.value || "#216b3a";
  if (!name) {
    notify("Informe o nome da etiqueta.");
    newTagName?.focus();
    return;
  }
  try {
    const response = await api("/api/tags", { method: "POST", body: JSON.stringify({ name, color }) });
    const { tags } = await api("/api/tags");
    state.tags = tags;
    fillTagOptions(String(response.tagId));
    closeTagCreator();
  } catch (error) {
    notify(error.message);
  }
});

$("#history-button").addEventListener("click", async () => {
  await renderHistory();
  historyDialog.showModal();
});

adminButton.addEventListener("click", async () => {
  adminPanel.classList.toggle("hidden");
  if (!adminPanel.classList.contains("hidden")) await renderAdminPanel();
});

$("#clear-events").addEventListener("click", async () => {
  if (!confirm("Apagar todos os eventos? Esta ação não pode ser desfeita.")) return;
  await api("/api/admin/events", { method: "DELETE" });
  await refreshAll();
});

$("#print-day").addEventListener("click", () => exportSelectedDayPdf());

eventDialog.addEventListener("close", () => closeTagCreator());

boot().catch((error) => {
  console.error(error);
  showAuth();
});

