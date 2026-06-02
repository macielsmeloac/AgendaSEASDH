/*
Simple calendar SPA with user registration/login, admin user, tags, events.
Data persisted to localStorage.
Admin default credentials: admin / admin
*/

const LS_KEYS = {
  USERS: 'agenda_users_v1',
  EVENTS: 'agenda_events_v1',
  TAGS: 'agenda_tags_v1',
  HISTORY: 'agenda_history_v1'
};

function uid(){ return Math.random().toString(36).slice(2,9); }

/* --- Storage helpers --- */
function loadJSON(k, fallback){ try { return JSON.parse(localStorage.getItem(k)) || fallback } catch(e){ return fallback } }
function saveJSON(k,v){ localStorage.setItem(k, JSON.stringify(v)) }

/* ensure default admin */
let users = loadJSON(LS_KEYS.USERS, []);
if(!users.find(u=>u.username==='admin')){
  users.push({ id: uid(), username:'admin', password:'admin', displayName:'Administrador', role:'admin' });
  saveJSON(LS_KEYS.USERS, users);
}

/* seed sample tag if none */
let tags = loadJSON(LS_KEYS.TAGS, []);
if(tags.length===0){
  tags = [
    { id: uid(), name:'Reunião', color:'#2e7d32' },
    { id: uid(), name:'Visita', color:'#ff9800' },
    { id: uid(), name:'Público', color:'#1976d2' }
  ];
  saveJSON(LS_KEYS.TAGS, tags);
}

let events = loadJSON(LS_KEYS.EVENTS, []);
let history = loadJSON(LS_KEYS.HISTORY, []); // { id, type: 'created'|'deleted', eventSnapshot, when: ISO }

/* --- UI elements --- */
const q = s => document.querySelector(s);
const loginPanel = q('#login-panel');
const calendarPanel = q('#calendar-panel');
const usernameInput = q('#username');
const passwordInput = q('#password');
const btnLogin = q('#btn-login');
const btnRegister = q('#btn-register');
const btnLogout = q('#btn-logout');
const userInfo = q('#user-info');
const monthLabel = q('#month-label');
const prevBtn = q('#prev-month');
const nextBtn = q('#next-month');
const viewMonthBtn = q('#view-month');
const viewWeekBtn = q('#view-week');
const viewDayBtn = q('#view-day');
const calendarEl = q('#calendar');
const tagsListEl = q('#tags-list');
const newTagInput = q('#new-tag-name');
const addTagBtn = q('#add-tag');
const btnAddEvent = q('#btn-add-event');

const btnAdmin = q('#btn-admin');
const adminPanel = q('#admin-panel');
const adminUsersEl = q('#admin-users');
const adminEventsEl = q('#admin-events');
const adminExportBtn = q('#admin-export');
const adminClearEventsBtn = q('#admin-clear-events');

const modal = q('#modal');
const modalTitle = q('#modal-title');
const eventTitle = q('#event-title');
const eventDesc = q('#event-desc');
const eventDate = q('#event-date');
const eventTag = q('#event-tag');
const eventTime = q('#event-time');
const eventLocation = q('#event-location');
const saveEventBtn = q('#save-event');
const deleteEventBtn = q('#delete-event');
const closeModalBtn = q('#close-modal');
// export PDF button for day events listing
const exportDayPdfBtn = q('#export-day-pdf');

// profile modal controls
const btnProfile = q('#btn-profile');
const btnHistory = q('#btn-history');
const historyModal = q('#history-modal');
const historyList = q('#history-list');
const historyCloseBtn = q('#history-close');

const profileModal = q('#profile-modal');
const profileDisplayInput = q('#profile-displayname');
const saveProfileBtn = q('#save-profile');
const closeProfileBtn = q('#close-profile');

let state = {
  currentUser: null,
  viewDate: new Date(),
  viewMode: 'month', // 'month' | 'week' | 'day'
  editingEvent: null,
  selectedDayISO: null
};

/* --- Authentication --- */
function showLogin(){ loginPanel.classList.remove('hidden'); calendarPanel.classList.add('hidden'); loginPanel.setAttribute('aria-hidden','false'); calendarPanel.setAttribute('aria-hidden','true'); }
function showCalendar(){ loginPanel.classList.add('hidden'); calendarPanel.classList.remove('hidden'); loginPanel.setAttribute('aria-hidden','true'); calendarPanel.setAttribute('aria-hidden','false'); }

btnLogin.addEventListener('click', ()=> {
  const u = usernameInput.value.trim();
  const p = passwordInput.value;
  if(!u || !p) return alert('Preencha usuário e senha');
  users = loadJSON(LS_KEYS.USERS, users);
  const found = users.find(item => item.username === u && item.password === p);
  if(!found) return alert('Credenciais inválidas');
  state.currentUser = found;
  // persist last signed-in user so profile.html and other pages can load the correct user
  localStorage.setItem('agenda_last_user', found.id);
  userSignedIn();
});

btnRegister.addEventListener('click', ()=> {
  const u = usernameInput.value.trim();
  const p = passwordInput.value;
  // collect required profile fields
  const firstName = (document.getElementById('firstName') || {}).value?.trim();
  const lastName = (document.getElementById('lastName') || {}).value?.trim();
  const department = (document.getElementById('department') || {}).value?.trim();
  const division = (document.getElementById('division') || {}).value?.trim();
  const position = (document.getElementById('position') || {}).value?.trim();
  const email = (document.getElementById('email') || {}).value?.trim();
  const phone = (document.getElementById('phone') || {}).value?.trim();

  // validate required
  if(!u || !p) return alert('Preencha usuário e senha');
  if(!firstName || !lastName || !department || !division || !position || !email || !phone){
    return alert('Todos os campos de cadastro são obrigatórios');
  }

  users = loadJSON(LS_KEYS.USERS, users);
  if(users.find(x=>x.username===u)) return alert('Usuário já existe');

  const newUser = {
    id: uid(),
    username: u,
    password: p,
    displayName: `${firstName} ${lastName}`,
    role: 'user',
    profile: {
      firstName, lastName, department, division, position, email, phone
    }
  };
  users.push(newUser);
  saveJSON(LS_KEYS.USERS, users);
  alert('Cadastrado com sucesso. Entre com suas credenciais.');
});

btnLogout.addEventListener('click', ()=> {
  state.currentUser = null;
  // hide admin button and panel on logout
  btnAdmin.classList.add('hidden');
  adminPanel.classList.add('hidden');
  adminPanel.setAttribute('aria-hidden','true');
  localStorage.removeItem('agenda_last_user');
  showLogin();
});

/* --- Calendar rendering --- */
const weekdayNames = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

function startOfMonth(d){
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function endOfMonth(d){
  return new Date(d.getFullYear(), d.getMonth()+1, 0);
}
function formatMonthYear(d){
  return d.toLocaleString('pt-BR',{month:'long', year:'numeric'});
}
function toISODate(d){
  const y=d.getFullYear(); const m=(d.getMonth()+1).toString().padStart(2,'0'); const day=d.getDate().toString().padStart(2,'0');
  return `${y}-${m}-${day}`;
}

function renderCalendar(){
  // dispatch to the appropriate view renderer
  if(state.viewMode === 'month'){
    renderMonthView();
  } else if(state.viewMode === 'week'){
    renderWeekView();
  } else {
    renderDayView();
  }
}

/* Month view: existing month grid */
function renderMonthView(){
  calendarEl.innerHTML = '';
  monthLabel.textContent = formatMonthYear(state.viewDate);

  // weekdays header
  const wk = document.createElement('div'); wk.className='weekdays';
  weekdayNames.forEach(n=>{ const c=document.createElement('div'); c.textContent=n; wk.appendChild(c); });
  calendarEl.appendChild(wk);

  // days grid
  const daysWrap = document.createElement('div'); daysWrap.className='days';
  const first = startOfMonth(state.viewDate);
  const last = endOfMonth(state.viewDate);
  const startIdx = first.getDay(); // day of week 0-6
  const cells = [];
  for(let i=0;i<startIdx;i++){
    const d = new Date(first);
    d.setDate(d.getDate() - (startIdx - i));
    cells.push({date:d, other:true});
  }
  for(let d=1; d<= last.getDate(); d++){
    cells.push({date: new Date(state.viewDate.getFullYear(), state.viewDate.getMonth(), d), other:false});
  }
  while(cells.length % 7 !== 0){
    const d = new Date(last);
    d.setDate(d.getDate() + (cells.length - startIdx - last.getDate() + 1));
    cells.push({date:d, other:true});
  }

  cells.forEach(cell=>{
    const dayEl = document.createElement('div');
    dayEl.className = 'day' + (cell.other ? ' other-month' : '');
    dayEl.tabIndex = 0;
    const iso = toISODate(cell.date);

    const top = document.createElement('div');
    top.className='date-num';
    top.textContent = cell.date.getDate();
    dayEl.appendChild(top);

    const evwrap = document.createElement('div');
    evwrap.className='events';
    const dayEvents = events.filter(e=> e.date === iso).sort((a,b)=> (a.time||'') > (b.time||'') ? 1 : -1);
    dayEvents.forEach(e => {
      const pill = document.createElement('div');
      pill.className='event-pill';
      // left column: tag label (if any) above title/time and dot
      const left = document.createElement('div');
      left.style.display='flex';
      left.style.flexDirection='column';
      left.style.gap='6px';
      const t = tags.find(tg=>tg.id===e.tagId);
      if(t){
        const tagLabel = document.createElement('div');
        tagLabel.textContent = t.name;
        tagLabel.style.fontSize = '12px';
        tagLabel.style.fontWeight = '700';
        tagLabel.style.color = '#fff';
        tagLabel.style.background = t.color;
        tagLabel.style.padding = '2px 6px';
        tagLabel.style.borderRadius = '999px';
        tagLabel.style.alignSelf = 'flex-start';
        left.appendChild(tagLabel);
      }
      const mainRow = document.createElement('div');
      mainRow.style.display='flex';
      mainRow.style.gap='8px';
      mainRow.style.alignItems='center';
      const dot = document.createElement('div');
      dot.className='event-tag-dot';
      dot.style.background = t ? t.color : '#999';
      const ttl = document.createElement('div');
      ttl.textContent = (e.time ? e.time + ' • ' : '') + e.title;
      mainRow.appendChild(dot);
      mainRow.appendChild(ttl);
      left.appendChild(mainRow);

      const right = document.createElement('div');
      right.style.display='flex';
      right.style.gap='6px';
      right.style.alignItems='center';

      // open modal showing this event's details
      pill.addEventListener('click', (ev) => { ev.stopPropagation(); openEventModal(iso, e); });

      pill.appendChild(left);
      pill.appendChild(right);
      evwrap.appendChild(pill);
    });

    dayEl.appendChild(evwrap);

    dayEl.addEventListener('click', ()=>{
      openDayEventsModal(iso);
    });

    daysWrap.appendChild(dayEl);
  });

  calendarEl.appendChild(daysWrap);
}

/* Week view: show one 7-day strip starting at start of week containing viewDate */
function renderWeekView(){
  calendarEl.innerHTML = '';
  const start = new Date(state.viewDate);
  // move to Sunday
  start.setDate(start.getDate() - start.getDay());
  monthLabel.textContent = `${toISODate(start)} → ${toISODate(new Date(start.getFullYear(), start.getMonth(), start.getDate()+6))}`;

  // header of day names
  const wk = document.createElement('div'); wk.className='weekdays';
  weekdayNames.forEach(n=>{ const c=document.createElement('div'); c.textContent=n; wk.appendChild(c); });
  calendarEl.appendChild(wk);

  const daysWrap = document.createElement('div'); daysWrap.className='days';
  daysWrap.style.gridTemplateColumns = 'repeat(7,1fr)';
  for(let i=0;i<7;i++){
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const iso = toISODate(d);

    const dayEl = document.createElement('div');
    dayEl.className = 'day';
    dayEl.tabIndex = 0;
    const top = document.createElement('div'); top.className='date-num'; top.textContent = `${d.getDate()} ${d.toLocaleString('pt-BR',{month:'short'})}` ;
    dayEl.appendChild(top);

    const evwrap = document.createElement('div'); evwrap.className='events';
    const dayEvents = events.filter(e=> e.date === iso).sort((a,b)=> (a.time||'') > (b.time||'') ? 1 : -1);
    dayEvents.forEach(e=>{
      const pill = document.createElement('div'); pill.className='event-pill';
      // vertical layout: optional tag label above the title
      const t = tags.find(tg=>tg.id===e.tagId);
      const content = document.createElement('div');
      content.style.display = 'flex';
      content.style.flexDirection = 'column';
      content.style.gap = '6px';
      if(t){
        const tagLabel = document.createElement('div');
        tagLabel.textContent = t.name;
        tagLabel.style.fontSize = '12px';
        tagLabel.style.fontWeight = '700';
        tagLabel.style.color = '#fff';
        tagLabel.style.background = t.color;
        tagLabel.style.padding = '2px 6px';
        tagLabel.style.borderRadius = '999px';
        tagLabel.style.alignSelf = 'flex-start';
        content.appendChild(tagLabel);
      }
      const row = document.createElement('div');
      row.style.display='flex'; row.style.gap='8px'; row.style.alignItems='center';
      const dot = document.createElement('div'); dot.className='event-tag-dot'; dot.style.background = t? t.color:'#999';
      const txt = document.createElement('div'); txt.textContent = (e.time ? e.time + ' • ' : '') + e.title;
      row.appendChild(dot); row.appendChild(txt);
      content.appendChild(row);
      pill.appendChild(content);

      pill.addEventListener('click',(ev)=>{ ev.stopPropagation(); openEventModal(iso, e); });
      evwrap.appendChild(pill);
    });

    dayEl.appendChild(evwrap);
    dayEl.addEventListener('click', ()=> openDayEventsModal(iso));
    daysWrap.appendChild(dayEl);
  }

  calendarEl.appendChild(daysWrap);
}

/* Day view: show single day with full event list */
function renderDayView(){
  calendarEl.innerHTML = '';
  const d = new Date(state.viewDate);
  const iso = toISODate(d);
  monthLabel.textContent = `${d.toLocaleDateString('pt-BR',{weekday:'long', day:'numeric', month:'long', year:'numeric'})}`;

  // single day container
  const detail = document.createElement('div');
  detail.style.display='flex';
  detail.style.flexDirection='column';
  detail.style.gap='8px';

  const dayEvents = events.filter(e=> e.date === iso).sort((a,b)=> (a.time||'') > (b.time||'') ? 1 : -1);
  if(dayEvents.length === 0){
    const empty = document.createElement('div'); empty.textContent = 'Nenhum evento';
    empty.style.color='var(--muted)'; detail.appendChild(empty);
  } else {
    dayEvents.forEach(e=>{
      const card = document.createElement('div'); card.className='event-pill';
      const t = tags.find(tg=>tg.id===e.tagId);
      const col = document.createElement('div');
      col.style.display='flex';
      col.style.flexDirection='column';
      col.style.gap='6px';
      if(t){
        const tagLabel = document.createElement('div');
        tagLabel.textContent = t.name;
        tagLabel.style.fontSize = '12px';
        tagLabel.style.fontWeight = '700';
        tagLabel.style.color = '#fff';
        tagLabel.style.background = t.color;
        tagLabel.style.padding = '2px 6px';
        tagLabel.style.borderRadius = '999px';
        tagLabel.style.alignSelf = 'flex-start';
        col.appendChild(tagLabel);
      }
      const left = document.createElement('div'); left.style.display='flex'; left.style.gap='8px'; left.style.alignItems='center';
      const dot = document.createElement('div'); dot.className='event-tag-dot'; dot.style.background = t? t.color:'#999';
      const txt = document.createElement('div'); txt.innerHTML = `<strong>${e.time ? e.time+' • ' : ''}${e.title}</strong><div style="font-size:12px;color:var(--muted)">${e.location ? 'Local: '+escapeHtml(e.location)+' • ' : ''}${e.desc||''}</div>`;
      left.appendChild(dot); left.appendChild(txt);
      col.appendChild(left);
      const right = document.createElement('div'); right.style.display='flex'; right.style.alignItems='center';
      
      // clicking a day view event opens its details
      card.addEventListener('click', (ev) => { ev.stopPropagation(); openEventModal(iso, e); });

      card.appendChild(col); card.appendChild(right);
      detail.appendChild(card);
    });
  }



  calendarEl.appendChild(detail);
}

/* --- Day events listing modal --- */
function openDayEventsModal(isoDate){
  // build a simple read-only list of events for the date
  const listContainer = document.getElementById('day-events-list');
  const editBtn = document.getElementById('edit-event');
  const closeDetailBtn = document.getElementById('close-detail');
  const exportBtn = document.getElementById('export-day-pdf');

  // populate list
  const items = events.filter(e=> e.date === isoDate).sort((a,b)=> (a.time||'') > (b.time||'') ? 1 : -1);
  listContainer.innerHTML = '';
  if(items.length === 0){
    const emp = document.createElement('div');
    emp.textContent = 'Nenhum evento para esta data';
    emp.style.color = 'var(--muted)';
    listContainer.appendChild(emp);
  } else {
    items.forEach(ev=>{
      const row = document.createElement('div');
      row.style.display='flex';
      row.style.flexDirection='column';
      row.style.gap='6px';
      row.style.padding='8px';
      row.style.borderBottom='1px solid rgba(0,0,0,0.04)';
      const t = tags.find(tg=>tg.id===ev.tagId);
      row.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><div style="display:flex;gap:8px;align-items:center"><div class="event-tag-dot" style="background:${t? t.color : '#999'}"></div><strong>${ev.time ? ev.time + ' • ' : ''}${ev.title}</strong></div><div style="font-size:12px;color:var(--muted)">${(users.find(u=>u.id===ev.ownerId)||{}).displayName || '---'}${ev.location ? ' • Local: '+escapeHtml(ev.location) : ''}</div></div><div style="font-size:13px;color:var(--muted)">${ev.desc||''}</div>`;
      // allow opening event details from list
      row.addEventListener('click', (e)=>{ e.stopPropagation(); openEventModal(isoDate, ev); });
      listContainer.appendChild(row);
    });
  }

  // show modal and configure visible controls for listing
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden','false');
  modalTitle.textContent = `Eventos — ${isoDate}`;
  // show list area
  listContainer.style.display = 'block';
  // hide input fields and action buttons
  eventTitle.style.display = 'none';
  eventDesc.style.display = 'none';
  eventDate.style.display = 'none';
  eventTime.style.display = 'none';
  eventTag.parentElement && (eventTag.parentElement.style.display = 'none');

  saveEventBtn.classList.add('hidden');
  deleteEventBtn.classList.add('hidden');
  closeModalBtn.classList.add('hidden');

  // edit button should be hidden for list view (details opened per item)
  if(editBtn) editBtn.classList.add('hidden');

  // configure close-detail X
  if(closeDetailBtn){
    closeDetailBtn.classList.remove('hidden');
    closeDetailBtn.replaceWith(closeDetailBtn.cloneNode(true));
    const newClose = document.getElementById('close-detail');
    newClose.addEventListener('click', closeModal);
  }

  // configure Export (PDF) button: visible when there is at least one event
  if(exportBtn){
    if(items.length === 0){
      exportBtn.classList.add('hidden');
    } else {
      exportBtn.classList.remove('hidden');
      // ensure button label is the desired "Baixar (PDF)"
      exportBtn.textContent = 'Baixar (PDF)';
      // replace node to remove previous listeners then attach new
      exportBtn.replaceWith(exportBtn.cloneNode(true));
      const newExport = document.getElementById('export-day-pdf');
      newExport.textContent = 'Baixar (PDF)';
      newExport.addEventListener('click', ()=>{
        // build printable HTML
        const printable = `
          <html>
            <head>
              <title>Eventos — ${isoDate}</title>
              <meta charset="utf-8"/>
              <meta name="viewport" content="width=device-width,initial-scale=1" />
              <style>
                :root{
                  --muted:#666;
                  --title:#111;
                }
                html,body{
                  height:100%;
                  margin:0;
                  font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial;
                  color:var(--title);
                  -webkit-font-smoothing:antialiased;
                  -moz-osx-font-smoothing:grayscale;
                }
                /* background same as dashboard */
                body{
                  background-image: url('/plano de fundo para um calendario, com tema em assistencia social e direitos humanos.jpg');
                  background-size: cover;
                  background-position: center;
                  background-repeat: no-repeat;
                  padding:20px;
                  box-sizing:border-box;
                }
                /* translucent overlay to match dashboard readability */
                .overlay{
                  background: rgba(255,255,255,0.92);
                  border-radius:8px;
                  padding:18px;
                  max-width:900px;
                  margin:0 auto;
                  box-shadow:0 8px 24px rgba(0,0,0,0.12);
                }
                header{
                  display:flex;
                  align-items:center;
                  justify-content:center;
                  padding-bottom:12px;
                }
                header img{
                  height:52px;
                  object-fit:contain;
                  max-width:720px;
                  width:100%;
                }
                h1{font-size:18px;margin:6px 0 8px 0}
                .meta{color:var(--muted);font-size:13px;margin-bottom:12px}
                .event{border-bottom:1px solid #eee;padding:10px 0}
                .title{font-weight:700}
                .time{color:var(--muted);font-size:13px}
                .desc{margin-top:6px;color:#333}
                @media print{
                  body{background-image:none}
                  .overlay{box-shadow:none;border-radius:0;padding:8px}
                }
              </style>
            </head>
            <body>
              <div class="overlay">
                <header>
                  <img src="/cabeçalho (1).jpg" alt="Cabeçalho">
                </header>
                <h1>Eventos — ${isoDate}</h1>
                <div class="meta">Exportado por: ${state.currentUser ? (state.currentUser.displayName || state.currentUser.username) : '—'}</div>
                ${items.map(ev => {
                  const owner = (users.find(u=>u.id===ev.ownerId)||{}).displayName || '---';
                  const tag = (tags.find(t=>t.id===ev.tagId)||{}).name || '';
                  return `<div class="event">
                    <div class="title">${ev.time ? ev.time + ' • ' : ''}${escapeHtml(ev.title)} ${tag ? ' — '+escapeHtml(tag) : ''}</div>
                    <div class="time">Agendado por: ${escapeHtml(owner)}${ev.location ? ' • Local: '+escapeHtml(ev.location) : ''}</div>
                    <div class="desc">${escapeHtml(ev.desc || '')}</div>
                  </div>`;
                }).join('')}
              </div>
              <script>setTimeout(()=>{ window.print(); }, 250);</script>
            </body>
          </html>
        `;
        // open new window and write printable content
        const w = window.open('', '_blank', 'noopener');
        if(!w) return alert('Permita popups para exportar PDF');
        w.document.open();
        w.document.write(printable);
        w.document.close();
      });
    }
  }
}



/* --- Modal for event add/edit --- */
function openEventModal(isoDate, eventObj){
  // support both creating a new event (eventObj == null) and viewing/editing existing events
  state.selectedDayISO = isoDate;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden','false');

  const ownerNameEl = document.getElementById('owner-name');
  const ownerDeptEl = document.getElementById('owner-department');
  const ownerEmailEl = document.getElementById('owner-email');
  const editBtn = document.getElementById('edit-event');
  const closeDetailBtn = document.getElementById('close-detail');
  const tagRow = (eventTag && eventTag.parentElement) ? eventTag.parentElement : null;

  if(!eventObj){
    // New event flow
    state.editingEvent = null;
    modalTitle.textContent = 'Novo evento';
    eventTitle.value = '';
    eventDesc.value = '';
    eventDate.value = isoDate || '';
    eventTime.value = '';
    eventLocation.value = '';
    // enable inputs for creation
    eventTitle.disabled = false;
    eventDesc.disabled = false;
    eventDate.disabled = false;
    eventTime.disabled = false;
    eventLocation.disabled = false;

    // hide modal tag label for creation flow
    const modalTagLabel = document.getElementById('modal-event-tag-label');
    if(modalTagLabel){
      modalTagLabel.style.display = 'none';
      modalTagLabel.innerHTML = '';
    }

    // show Save, hide Delete and Edit/close-detail (we use Cancel button)
    saveEventBtn.classList.remove('hidden');
    deleteEventBtn.classList.add('hidden');
    if(editBtn) editBtn.classList.add('hidden');
    if(closeDetailBtn) closeDetailBtn.classList.add('hidden');

      // populate tag selector options and show tag selector so user can pick a tag
    if(eventTag){
      // clear existing options and only add the empty placeholder (no pre-defined tags)
      eventTag.innerHTML = '';
      const optEmpty = document.createElement('option');
      optEmpty.value = '';
      optEmpty.textContent = '-- Selecionar etiqueta --';
      eventTag.appendChild(optEmpty);
      // show the tag selector row (but keep the select hidden until user opens via button)
      if(tagRow) tagRow.style.display = 'flex';
      // ensure select itself is hidden initially (we'll toggle on button click)
      eventTag.style.display = 'none';
    }

    // owner info: current user
    if(state.currentUser){
      ownerNameEl.textContent = state.currentUser.displayName || state.currentUser.username || '---';
      const prof = state.currentUser.profile || {};
      ownerDeptEl.textContent = prof.department ? `Departamento: ${prof.department}` : '';
      ownerEmailEl.textContent = prof.email ? `Email: ${prof.email}` : (state.currentUser.email ? `Email: ${state.currentUser.email}` : '');
    } else {
      ownerNameEl.textContent = 'Agendado por: —';
      ownerDeptEl.textContent = '';
      ownerEmailEl.textContent = '';
    }
    return;
  }

  // Existing event: show details (read-only) and allow edit if permitted
  state.editingEvent = eventObj;
  modalTitle.textContent = 'Detalhes do evento';
  eventTitle.value = eventObj.title || '';
  eventDesc.value = eventObj.desc || '';
  eventDate.value = eventObj.date || isoDate || '';
  eventTime.value = eventObj.time || '';
  eventLocation.value = eventObj.location || '';

  // Make all fields read-only in details view initially
  eventTitle.disabled = true;
  eventDesc.disabled = true;
  eventDate.disabled = true;
  eventTime.disabled = true;
  eventLocation.disabled = true;

  // owner info: show name, department and email (if available)
  const owner = users.find(u => u.id === eventObj.ownerId) || null;
  if(owner){
    ownerNameEl.textContent = owner.displayName || owner.username || '---';
    const prof = owner.profile || {};
    ownerDeptEl.textContent = prof.department ? `Departamento: ${prof.department}` : '';
    ownerEmailEl.textContent = prof.email ? `Email: ${prof.email}` : (owner.email ? `Email: ${owner.email}` : '');
  } else {
    ownerNameEl.textContent = 'Agendado por: ---';
    ownerDeptEl.textContent = '';
    ownerEmailEl.textContent = '';
  }

  // show the etiqueta above the title in details view (if present)
  const modalTagLabel = document.getElementById('modal-event-tag-label');
  if(modalTagLabel){
    const t = tags.find(tg => tg.id === eventObj.tagId);
    if(t){
      modalTagLabel.style.display = 'block';
      // create same visual style used elsewhere for tag label
      modalTagLabel.innerHTML = `<div style="display:inline-block;padding:4px 8px;border-radius:999px;background:${t.color};color:#fff;font-weight:700;font-size:13px">${escapeHtml(t.name)}</div>`;
    } else {
      modalTagLabel.style.display = 'none';
      modalTagLabel.innerHTML = '';
    }
  }

  // hide tag selector visually (details view only)
  if(tagRow) tagRow.style.display = 'none';
  // ensure select is hidden in details view
  if(eventTag) eventTag.style.display = 'none';

  // hide Save (no edits allowed) and hide Delete + Cancel buttons for pure details view
  saveEventBtn.classList.add('hidden');
  deleteEventBtn.classList.add('hidden');
  closeModalBtn.classList.add('hidden');

  // show edit button only if current user can edit (owner or admin)
  if(closeDetailBtn){
    closeDetailBtn.classList.remove('hidden');
    closeDetailBtn.replaceWith(closeDetailBtn.cloneNode(true));
    const newClose = document.getElementById('close-detail');
    newClose.addEventListener('click', () => { closeModal(); });
  }
  // hide select in details view
  if(eventTag) eventTag.style.display = 'none';
  if(editBtn){
    const canEdit = state.currentUser && (state.currentUser.role === 'admin' || state.currentUser.id === eventObj.ownerId);
    if(canEdit){
      editBtn.classList.remove('hidden');
      editBtn.replaceWith(editBtn.cloneNode(true));
      const newEdit = document.getElementById('edit-event');
      newEdit.addEventListener('click', ()=>{
        // enable fields for editing and show action buttons
        eventTitle.disabled = false;
        eventDesc.disabled = false;
        eventDate.disabled = false;
        eventTime.disabled = false;
        eventLocation.disabled = false;
        saveEventBtn.classList.remove('hidden');
        deleteEventBtn.classList.remove('hidden');
        closeModalBtn.classList.remove('hidden');
        // hide edit button while in edit mode
        newEdit.classList.add('hidden');
        const cd = document.getElementById('close-detail');
        if(cd) cd.classList.add('hidden');
        // show tag selector in edit mode (select starts hidden until user opens via button)
        if(tagRow) tagRow.style.display = 'flex';
        if(eventTag) eventTag.style.display = 'none';
      });
    } else {
      editBtn.classList.add('hidden');
    }
  }
}

closeModalBtn.addEventListener('click', closeModal);
modal.addEventListener('click', (e)=>{ if(e.target === modal) closeModal(); });

function closeModal(){
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden','true');
  state.editingEvent = null;
  state.selectedDayISO = null;

  // restore inputs and action buttons (modal reused elsewhere)
  eventTitle.disabled = false;
  eventDesc.disabled = false;
  eventDate.disabled = false;
  eventTime.disabled = false;
  saveEventBtn.classList.remove('hidden');

  // ensure Delete and Cancel buttons are visible again for normal modal usage
  deleteEventBtn.classList.remove('hidden');
  closeModalBtn.classList.remove('hidden');

  // also hide the details-only close X if present
  const cd = document.getElementById('close-detail');
  if(cd) cd.classList.add('hidden');
}

saveEventBtn.addEventListener('click', ()=>{
  if(!state.currentUser) return alert('Faça login para criar eventos');
  const title = eventTitle.value.trim();
  if(!title) return alert('Título obrigatório');
  const desc = eventDesc.value.trim();
  const tagId = eventTag ? (eventTag.value || null) : null;
  const time = eventTime.value || '';
  const location = eventLocation ? eventLocation.value.trim() : '';
  const dateValue = eventDate && eventDate.value ? eventDate.value : state.selectedDayISO;

  if(!dateValue) return alert('Data do evento obrigatória');

  // Validate that event date+time is now or in the future
  try {
    const now = new Date();
    const useTime = time && time.trim() ? time.trim() : `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    const eventIso = `${dateValue}T${useTime}:00`;
    const eventDt = new Date(eventIso);
    if(isNaN(eventDt.getTime())) return alert('Data ou hora inválida');
    if(eventDt.getTime() < now.getTime()){
      return alert('Só é permitido agendar para o momento atual ou futuro');
    }
  } catch(e){
    return alert('Falha na validação de data/hora');
  }

  let savedEvent = null;

  if(state.editingEvent){
    // update existing event
    const idx = events.findIndex(e => e.id === state.editingEvent.id);
    if(idx === -1) return alert('Evento não encontrado');
    if(!(state.currentUser.role==='admin' || events[idx].ownerId === state.currentUser.id)) return alert('Sem permissão');
    events[idx] = { ...events[idx], title, desc, tagId, time, location, date: dateValue };
    savedEvent = events[idx];
    recordHistory('created', events[idx]);
  } else {
    // create new event
    const newE = {
      id: uid(),
      title, desc, tagId,
      date: dateValue,
      time,
      location,
      ownerId: state.currentUser.id,
      createdAt: new Date().toISOString()
    };
    events.push(newE);
    savedEvent = newE;
    recordHistory('created', newE);
  }

  // persist and refresh calendar
  saveJSON(LS_KEYS.EVENTS, events);
  renderCalendar();

  // close current modal then reopen details view for the saved event so the etiqueta displays above the title
  closeModal();
  // small timeout to ensure modal state reset before opening details
  setTimeout(()=>{
    if(savedEvent){
      openEventModal(savedEvent.date || dateValue, savedEvent);
    }
  }, 80);
});

deleteEventBtn.addEventListener('click', ()=>{
  if(!state.editingEvent) return;
  if(!confirm('Remover evento?')) return;
  const idx = events.findIndex(e=> e.id === state.editingEvent.id);
  if(idx !== -1){
    if(!(state.currentUser.role==='admin' || events[idx].ownerId === state.currentUser.id)) return alert('Sem permissão');
    // record deletion with snapshot before removal
    recordHistory('deleted', events[idx]);
    events.splice(idx,1);
    saveJSON(LS_KEYS.EVENTS, events);
    closeModal();
    renderCalendar();
  }
});

/* --- Navigation --- */
prevBtn.addEventListener('click', ()=> {
  if(state.viewMode === 'month'){
    state.viewDate = new Date(state.viewDate.getFullYear(), state.viewDate.getMonth()-1, 1);
  } else if(state.viewMode === 'week'){
    state.viewDate = new Date(state.viewDate.getFullYear(), state.viewDate.getMonth(), state.viewDate.getDate() - 7);
  } else {
    state.viewDate = new Date(state.viewDate.getFullYear(), state.viewDate.getMonth(), state.viewDate.getDate() - 1);
  }
  renderCalendar();
});
nextBtn.addEventListener('click', ()=> {
  if(state.viewMode === 'month'){
    state.viewDate = new Date(state.viewDate.getFullYear(), state.viewDate.getMonth()+1, 1);
  } else if(state.viewMode === 'week'){
    state.viewDate = new Date(state.viewDate.getFullYear(), state.viewDate.getMonth(), state.viewDate.getDate() + 7);
  } else {
    state.viewDate = new Date(state.viewDate.getFullYear(), state.viewDate.getMonth(), state.viewDate.getDate() + 1);
  }
  renderCalendar();
});

// view toggle handlers
viewMonthBtn.addEventListener('click', ()=> setViewMode('month'));
viewWeekBtn.addEventListener('click', ()=> setViewMode('week'));
viewDayBtn.addEventListener('click', ()=> setViewMode('day'));

function setViewMode(m){
  state.viewMode = m;
  // update aria-pressed
  viewMonthBtn.setAttribute('aria-pressed', m==='month');
  viewWeekBtn.setAttribute('aria-pressed', m==='week');
  viewDayBtn.setAttribute('aria-pressed', m==='day');
  renderCalendar();
}

// quick add button: open event modal for currently-viewed date
if(btnAddEvent){
  btnAddEvent.addEventListener('click', ()=>{
    const iso = toISODate(state.viewDate);
    openEventModal(iso, null);
  });
}

/* Tag selector utilities: populate select with current tags and a "Criar nova etiqueta..." option */
function populateTagOptions(selectEl, keepPlaceholder = true){
  if(!selectEl) return;
  // reload tags from storage to be up-to-date
  tags = loadJSON(LS_KEYS.TAGS, tags);
  selectEl.innerHTML = '';
  if(keepPlaceholder){
    const optEmpty = document.createElement('option');
    optEmpty.value = '';
    optEmpty.textContent = '-- Selecionar etiqueta --';
    selectEl.appendChild(optEmpty);
  }
  // add existing tags
  tags.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = t.name;
    opt.dataset.color = t.color || '';
    selectEl.appendChild(opt);
  });
  // add create option
  const optCreate = document.createElement('option');
  optCreate.value = '__create__';
  optCreate.textContent = '➕ Criar nova etiqueta...';
  selectEl.appendChild(optCreate);
}

/* When user clicks "Etiqueta", toggle and populate the select with tags + create option */
/* Add a small color palette with predefined highlight colors (verde, azul, laranja, lilas, amarelo, cinza, ciano, nude, rosa).
   The selected swatch is used as default when creating a new etiqueta. */
const tagToggleBtn = document.getElementById('btn-tag-menu');
const tagPaletteEl = document.getElementById('tag-color-palette');
const PALETTE_COLORS = [
  {name:'Verde', color:'#2e7d32'},
  {name:'Azul', color:'#1976d2'},
  {name:'Laranja', color:'#ff9800'},
  {name:'Lilás', color:'#7b1fa2'},
  {name:'Amarelo', color:'#fbc02d'},
  {name:'Cinza', color:'#9e9e9e'},
  {name:'Ciano', color:'#00acc1'},
  {name:'Nude', color:'#d6a77a'},
  {name:'Rosa', color:'#e91e63'}
];
let selectedTagColor = PALETTE_COLORS[0].color; // default

function renderTagPalette(){
  if(!tagPaletteEl) return;
  tagPaletteEl.innerHTML = '';
  PALETTE_COLORS.forEach(p => {
    const sw = document.createElement('div');
    sw.className = 'palette-swatch' + (p.color === selectedTagColor ? ' selected' : '');
    sw.style.background = p.color;
    sw.title = p.name;
    sw.dataset.color = p.color;
    sw.addEventListener('click', (e) => {
      // select this color
      selectedTagColor = p.color;
      renderTagPalette();
    });
    tagPaletteEl.appendChild(sw);
  });
}
renderTagPalette();

if(tagToggleBtn){
  tagToggleBtn.addEventListener('click', (e)=>{
    e.stopPropagation();
    if(!eventTag) return;
    // toggle visibility
    const visible = eventTag.style.display === 'block';
    if(visible){
      eventTag.style.display = 'none';
    } else {
      // Populate options with current tags and the create option
      populateTagOptions(eventTag, true);
      // preserve current selection if editing existing event
      if(state.editingEvent && state.editingEvent.tagId) eventTag.value = state.editingEvent.tagId;
      eventTag.style.display = 'block';
      // ensure the select is focused for keyboard accessibility
      setTimeout(()=> eventTag.focus(), 60);
    }
  });

  // handle select change: if user picks create option, prompt to create a new tag
  eventTag.addEventListener('change', async (ev) => {
    const v = eventTag.value;
    if(v === '__create__'){
      // simple prompt flow: name then color (prefill with selected palette color)
      const name = (prompt('Nome da nova etiqueta:') || '').trim();
      if(!name){
        // revert selection
        eventTag.value = '';
        return alert('Nome inválido');
      }
      // Use selectedTagColor as default; allow user to override with hex
      const defaultColor = selectedTagColor || randomColor();
      let color = (prompt('Cor da etiqueta (hex), ex: #2e7d32', defaultColor) || '').trim();
      if(!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color)){
        color = defaultColor;
      }
      // create and persist new tag
      const newTag = { id: uid(), name, color };
      tags = loadJSON(LS_KEYS.TAGS, tags);
      tags.push(newTag);
      saveJSON(LS_KEYS.TAGS, tags);
      // repopulate and select the new tag
      populateTagOptions(eventTag, true);
      eventTag.value = newTag.id;
      // provide a small visual hint by briefly flashing the selected option's background (if supported)
      try {
        const selOpt = eventTag.querySelector(`option[value="${newTag.id}"]`);
        if(selOpt){
          selOpt.style.background = newTag.color;
          setTimeout(()=> { selOpt.style.background = ''; }, 800);
        }
      } catch(e){}
      // ensure palette still reflects selected color
      selectedTagColor = newTag.color;
      renderTagPalette();
    }
  });
}

/* --- After login UI --- */
function userSignedIn(){
  userInfo.textContent = `${state.currentUser.displayName || state.currentUser.username} (${state.currentUser.role})`;
  // show admin control button only for admins
  if(state.currentUser && state.currentUser.role === 'admin'){
    btnAdmin.classList.remove('hidden');
  } else {
    btnAdmin.classList.add('hidden');
    adminPanel.classList.add('hidden');
    adminPanel.setAttribute('aria-hidden','true');
  }
  showCalendar();
  renderCalendar();
}

/* --- Utilities --- */
function randomColor(){
  // pleasant greens/oranges/blues palette
  const palette = ['#2e7d32','#1976d2','#ff9800','#7b1fa2','#c62828','#00695c','#ef6c00'];
  return palette[Math.floor(Math.random()*palette.length)];
}

 // record an entry in the history log
 function recordHistory(type, eventObj){
   try {
     history = loadJSON(LS_KEYS.HISTORY, history);
     // make a shallow snapshot and include owner full name at time of recording
     const snap = { ...eventObj };
     const owner = (users || []).find(u => u.id === eventObj.ownerId) || {};
     snap._ownerFullName = owner.displayName || owner.username || '---';
     const entry = { id: uid(), type, eventSnapshot: snap, when: new Date().toISOString() };
     history.unshift(entry); // newest first
     // keep reasonable length
     if(history.length > 1000) history.length = 1000;
     saveJSON(LS_KEYS.HISTORY, history);
   } catch(e){
     console.error('history record failed', e);
   }
 }

// small helper to escape HTML for printable output
function escapeHtml(s){
  if(!s) return '';
  return String(s).replace(/[&<>"']/g, function(m){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]); });
}

/* --- Admin panel functions --- */
function toggleAdminPanel(){
  if(!state.currentUser || state.currentUser.role !== 'admin') return;
  const visible = !adminPanel.classList.contains('hidden');
  if(visible){
    adminPanel.classList.add('hidden');
    adminPanel.setAttribute('aria-hidden','true');
  } else {
    adminPanel.classList.remove('hidden');
    adminPanel.setAttribute('aria-hidden','false');
    renderAdminPanel();
  }
}

btnAdmin.addEventListener('click', toggleAdminPanel);

function renderAdminPanel(){
  users = loadJSON(LS_KEYS.USERS, users);
  events = loadJSON(LS_KEYS.EVENTS, events);

  // users list
  adminUsersEl.innerHTML = '';
  users.forEach(u=>{
    const row = document.createElement('div'); row.className='admin-row';
    const meta = document.createElement('div'); meta.className='admin-meta';
    meta.innerHTML = `<div><strong>${u.displayName || u.username}</strong> <small style="color:var(--muted)">(${u.username})</small></div><div style="font-size:12px;color:var(--muted)">${u.role}</div>`;
    const actions = document.createElement('div');
    // promote/demote (can't change self)
    if(u.id !== state.currentUser.id){
      const toggle = document.createElement('button'); toggle.textContent = u.role==='admin' ? 'Remover admin' : 'Tornar admin';
      toggle.addEventListener('click', ()=>{
        if(!confirm(`Alterar papel de ${u.username}?`)) return;
        u.role = u.role==='admin' ? 'user' : 'admin';
        saveJSON(LS_KEYS.USERS, users);
        renderAdminPanel();
      });
      actions.appendChild(toggle);

      const rem = document.createElement('button'); rem.textContent='Remover'; rem.style.marginLeft='6px';
      rem.addEventListener('click', ()=>{
        if(!confirm(`Remover usuário ${u.username}?`)) return;
        users = users.filter(x=>x.id !== u.id);
        saveJSON(LS_KEYS.USERS, users);
        renderAdminPanel();
      });
      actions.appendChild(rem);
    } else {
      const note = document.createElement('span'); note.style.color='var(--muted)'; note.textContent='Você';
      actions.appendChild(note);
    }
    row.appendChild(meta); row.appendChild(actions);
    adminUsersEl.appendChild(row);
  });

  // events list
  adminEventsEl.innerHTML = '';
  events.forEach(ev=>{
    const row = document.createElement('div'); row.className='admin-row';
    const meta = document.createElement('div'); meta.className='admin-meta';
    const owner = users.find(u=>u.id===ev.ownerId);
    meta.innerHTML = `<div><strong>${ev.title}</strong> <small style="color:var(--muted)">${ev.date} ${ev.time||''}</small></div><div style="font-size:12px;color:var(--muted)">${owner ? owner.username : '---'}</div>`;
    const actions = document.createElement('div');
    const del = document.createElement('button'); del.textContent='Remover';
    del.addEventListener('click', ()=>{
      if(!confirm('Remover evento?')) return;
      // record deletion in history with snapshot including owner name
      try { recordHistory('deleted', ev); } catch(e){ console.error(e); }
      events = events.filter(x=>x.id !== ev.id);
      saveJSON(LS_KEYS.EVENTS, events);
      renderAdminPanel();
      renderCalendar();
    });
    actions.appendChild(del);
    row.appendChild(meta); row.appendChild(actions);
    adminEventsEl.appendChild(row);
  });
}

adminExportBtn.addEventListener('click', ()=>{
  const data = JSON.stringify(loadJSON(LS_KEYS.EVENTS, []), null, 2);
  const blob = new Blob([data], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'agenda_eventos.json'; document.body.appendChild(a); a.click();
  a.remove(); URL.revokeObjectURL(url);
});

adminClearEventsBtn.addEventListener('click', ()=>{
  if(!confirm('Apagar todos os eventos? Esta ação é irreversível.')) return;
  // record deletions for history
  events.forEach(ev => recordHistory('deleted', ev));
  events = [];
  saveJSON(LS_KEYS.EVENTS, events);
  renderAdminPanel();
  renderCalendar();
});

/* --- profile modal handlers --- */
function openProfile(){
  if(!state.currentUser) return alert('Faça login');
  profileModal.classList.remove('hidden');
  profileModal.setAttribute('aria-hidden','false');
  profileDisplayInput.value = state.currentUser.displayName || state.currentUser.username;
  setTimeout(()=> profileDisplayInput.focus(), 120);
}
function closeProfile(){
  profileModal.classList.add('hidden');
  profileModal.setAttribute('aria-hidden','true');
}
btnProfile.addEventListener('click', ()=> { location.href = './profile.html'; });

// History button handler: open history modal
btnHistory && btnHistory.addEventListener('click', ()=>{
  openHistoryModal();
});

// history modal functions
function openHistoryModal(){
  historyModal.classList.remove('hidden');
  historyModal.setAttribute('aria-hidden','false');
  renderHistory();
}
function closeHistoryModal(){
  historyModal.classList.add('hidden');
  historyModal.setAttribute('aria-hidden','true');
}
historyCloseBtn && historyCloseBtn.addEventListener('click', closeHistoryModal);
historyModal && historyModal.addEventListener('click', (e)=> { if(e.target === historyModal) closeHistoryModal(); });

function renderHistory(){
  const list = historyList;
  if(!list) return;
  history = loadJSON(LS_KEYS.HISTORY, history);
  list.innerHTML = '';
  if(history.length === 0){
    const empty = document.createElement('div');
    empty.textContent = 'Nenhum registro';
    empty.style.color = 'var(--muted)';
    list.appendChild(empty);
    return;
  }
  const todayISO = toISODate(new Date());
  history.forEach(h => {
    const row = document.createElement('div');
    row.style.padding = '8px';
    row.style.borderBottom = '1px solid rgba(0,0,0,0.04)';
    row.style.display = 'flex';
    row.style.flexDirection = 'column';
    row.style.gap = '6px';
    const ev = h.eventSnapshot || {};
    // expired if event date exists and is before today
    const expired = ev.date ? (ev.date < todayISO) : false;
    const typeLabel = h.type === 'created' ? 'Criado' : (h.type === 'deleted' ? 'Removido' : h.type);
    const owner = (users.find(u=>u.id===ev.ownerId)||{}).displayName || (users.find(u=>u.id===ev.ownerId)||{}).username || '---';
    row.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><div><strong>${typeLabel}: ${escapeHtml(ev.title || '—')}</strong><div style="font-size:12px;color:var(--muted)">${ev.date || '—'} ${ev.time||''} ${ev.location ? ' • Local: '+escapeHtml(ev.location) : ''} ${expired ? ' • (Expirado)' : ''}</div></div><div style="font-size:12px;color:var(--muted)">${escapeHtml(owner)}</div></div><div style="font-size:13px;color:#333">${escapeHtml(ev.desc||'')}</div><div style="font-size:12px;color:var(--muted)">Registro: ${new Date(h.when).toLocaleString()}</div>`;
    list.appendChild(row);
  });
}

// keep existing modal handlers for backward compatibility (modal still present in index.html)
closeProfileBtn.addEventListener('click', closeProfile);
profileModal.addEventListener('click', (e)=> { if(e.target === profileModal) closeProfile(); });

saveProfileBtn.addEventListener('click', ()=>{
  if(!state.currentUser) return alert('Faça login');
  const newName = profileDisplayInput.value.trim();
  if(!newName) return alert('Nome exibido obrigatório');
  // update display name
  users = loadJSON(LS_KEYS.USERS, users);
  const idx = users.findIndex(u=>u.id === state.currentUser.id);
  if(idx !== -1){
    users[idx].displayName = newName;
    saveJSON(LS_KEYS.USERS, users);
    // refresh current user reference
    state.currentUser = users[idx];
    userSignedIn();
    alert('Perfil atualizado');
    closeProfile();
  } else {
    alert('Usuário não encontrado');
  }
});

/* --- init --- */
(function init(){
  // try persisted session (not secure, but simple)
  const lastUserId = localStorage.getItem('agenda_last_user');
  users = loadJSON(LS_KEYS.USERS, users);
  events = loadJSON(LS_KEYS.EVENTS, events);
  tags = loadJSON(LS_KEYS.TAGS, tags);
  if(lastUserId){
    const u = users.find(x=>x.id===lastUserId);
    if(u){ state.currentUser = u; }
  }
  // ensure history is loaded
  history = loadJSON(LS_KEYS.HISTORY, history) || [];
  if(state.currentUser){
    userSignedIn();
  } else {
    showLogin();
  }

  // keep last user on successful login
  const origLogin = btnLogin;
  origLogin.addEventListener('click', ()=> {
    if(state.currentUser) localStorage.setItem('agenda_last_user', state.currentUser.id);
  });
})();