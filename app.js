/**
 * app.js — โค้ดฝั่งหน้าเว็บ (login / นักเรียน / admin)
 * แต่ละหน้ากำหนด <body data-page="..."> แล้วไฟล์นี้จะเรียกฟังก์ชันของหน้านั้นเอง
 */
'use strict';

/* =============================================================
   ตัวช่วยทั่วไป
   ============================================================= */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

// กัน XSS: escape ข้อความทุกครั้งก่อนใส่ลง HTML
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function debounce(fn, ms = 250) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}
function byOrder(field) { return (a, b) => (Number(a[field]) || 0) - (Number(b[field]) || 0); }

/* ---------- เอฟเฟกต์ liquid: แสงสะท้อนวิ่งตามตำแหน่งเมาส์ ---------- */
document.addEventListener('pointermove', e => {
  const el = e.target.closest && e.target.closest('.liquid');
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
  el.style.setProperty('--my', (e.clientY - r.top) + 'px');
}, { passive: true });

/* ---------- Toast กระจก ---------- */
function toast(message, type = 'info', ms = 3600) {
  let stack = $('#toasts');
  if (!stack) { stack = document.createElement('div'); stack.id = 'toasts'; stack.className = 'toast-stack'; document.body.append(stack); }
  const icon = { info: 'ℹ️', success: '✅', error: '⚠️' }[type] || 'ℹ️';
  const el = document.createElement('div');
  el.className = `toast glass ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span class="t-ico">${icon}</span><span class="t-msg">${esc(message)}</span>`;
  stack.append(el);
  const close = () => { el.classList.add('hide'); setTimeout(() => el.remove(), 320); };
  el.addEventListener('click', close);
  setTimeout(close, ms);
}

/* ---------- Modal ---------- */
function openModal(innerHTML, { onMount, dismissable = true } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal glass" role="dialog" aria-modal="true">${innerHTML}</div>`;
  document.body.append(backdrop);
  const lastFocus = document.activeElement;
  let closed = false;
  const api = {
    el: $('.modal', backdrop),
    close() {
      if (closed) return; closed = true;
      backdrop.classList.add('closing');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => { backdrop.remove(); lastFocus && lastFocus.focus && lastFocus.focus(); }, 200);
      api.onClose && api.onClose();
    },
  };
  const onKey = e => { if (e.key === 'Escape' && dismissable) api.close(); };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop && dismissable) api.close(); });
  $$('[data-close]', backdrop).forEach(b => b.addEventListener('click', api.close));
  onMount && onMount(api.el, api);
  const first = $('input, select, textarea, button:not([data-close])', api.el);
  first && setTimeout(() => first.focus(), 60);
  return api;
}

/** หน้าต่างยืนยัน (คืนค่า {ok, checked} หรือ null ถ้ากดยกเลิก) */
function confirmDialog({ title = 'ยืนยัน', message = '', confirmText = 'ยืนยัน', danger = true, checkbox = null }) {
  return new Promise(resolve => {
    let result = null;
    const m = openModal(`
      <h2>${esc(title)}</h2>
      <p class="muted">${esc(message)}</p>
      ${checkbox ? `<label class="check"><input type="checkbox" id="cfCheck" ${checkbox.checked ? 'checked' : ''}><span>${esc(checkbox.label)}</span></label>` : ''}
      <div class="modal-actions">
        <button class="btn" data-close>ยกเลิก</button>
        <button class="btn ${danger ? 'btn-danger solid' : 'btn-primary'}" id="cfOk">${esc(confirmText)}</button>
      </div>`);
    m.onClose = () => resolve(result);
    $('#cfOk', m.el).addEventListener('click', () => {
      result = { ok: true, checked: checkbox ? $('#cfCheck', m.el).checked : false };
      m.close();
    });
  });
}

/**
 * ฟอร์มใน modal
 * fields: [{name, label, type, value, required, placeholder, hint, options, attrs}]
 * onSubmit(values, modalEl) — ถ้า throw จะแสดง toast และยังเปิด modal ไว้
 */
function formModal({ title, fields, submitText = 'บันทึก', onSubmit, onMount, extraHTML = '' }) {
  const fieldHTML = f => {
    const id = 'f_' + f.name;
    const common = `id="${id}" name="${f.name}" ${f.required ? 'required' : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.attrs || ''}`;
    let input;
    if (f.type === 'textarea') input = `<textarea ${common}>${esc(f.value)}</textarea>`;
    else if (f.type === 'select') input = `<select ${common}>${(f.options || []).map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(f.value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
    else input = `<input type="${f.type || 'text'}" value="${esc(f.value)}" ${common}>`;
    return `<label class="field" for="${id}"><span>${esc(f.label)}${f.required ? ' *' : ''}</span>${input}${f.hint ? `<small class="hint" id="${id}_hint">${esc(f.hint)}</small>` : `<small class="hint" id="${id}_hint" hidden></small>`}</label>`;
  };
  return openModal(`
    <form novalidate>
      <h2>${esc(title)}</h2>
      ${fields.map(fieldHTML).join('')}
      ${extraHTML}
      <div class="modal-actions">
        <button type="button" class="btn" data-close>ยกเลิก</button>
        <button type="submit" class="btn btn-primary">${esc(submitText)}</button>
      </div>
    </form>`, {
    onMount(el, m) {
      const form = $('form', el);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(form).entries());
        const missing = fields.find(f => f.required && !String(values[f.name] || '').trim());
        if (missing) { toast('กรุณากรอก ' + missing.label, 'error'); $('#f_' + missing.name, el).focus(); return; }
        const btn = $('button[type=submit]', form);
        await withBusy(btn, async () => {
          try {
            const r = await onSubmit(values, el);
            if (r !== false) m.close();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
      onMount && onMount(el, m);
    },
  });
}

/** ใส่สถานะกำลังโหลดให้ปุ่ม ระหว่างรอ API */
async function withBusy(btn, fn) {
  if (!btn || btn.disabled) return fn();
  const html = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span>${html}`;
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = html; }
}

/* ---------- Skeleton ---------- */
function skeleton(kind = 'card', n = 6) {
  const cls = { card: 'grid grid-grades', video: 'grid grid-videos', row: 'rows' }[kind];
  const item = { card: 'sk-card', video: 'sk-video', row: 'sk-row' }[kind];
  return `<div class="skeleton sk-line" style="width:180px;height:26px"></div>
    <div class="skeleton sk-line" style="width:260px;margin-bottom:22px"></div>
    <div class="${cls}" aria-busy="true" aria-label="กำลังโหลด">${Array.from({ length: n }, () => `<div class="skeleton ${item}"></div>`).join('')}</div>`;
}

/* ---------- YouTube ---------- */
// รองรับ youtube.com/watch?v=, youtu.be/, /shorts/, /embed/, /live/, m.youtube.com และใส่แค่ ID
function parseYouTubeId(url) {
  url = String(url || '').trim();
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : null;
}
const ytThumb = id => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
// ฝังผ่าน youtube-nocookie.com เล่นในหน้าเว็บเรา (playsinline กันมือถือเปิดเต็มจอ/แอปแยก)
const ytEmbed = (id, autoplay = false) =>
  `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1&playsinline=1${autoplay ? '&autoplay=1' : ''}`;
function ytIframe(id, title, autoplay) {
  return `<iframe src="${ytEmbed(id, autoplay)}" title="${esc(title)}" loading="lazy"
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
    referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
}

/* ---------- Google Drive ---------- */
// ตรวจลิงก์ Drive ฝั่งหน้าเว็บ (ฝั่ง Apps Script ตรวจซ้ำและแปลงเป็นลิงก์ดาวน์โหลดตรง)
function parseDriveLink(url) {
  url = String(url || '').trim();
  let m = url.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/(?:u\/\d+\/)?d\/([\w-]{20,})/);
  if (m) return { id: m[2], kind: { document: 'Google Docs', presentation: 'Google Slides', spreadsheets: 'Google Sheets' }[m[1]] + ' (จะดาวน์โหลดเป็น PDF)' };
  m = url.match(/drive\.google\.com\/(?:file\/(?:u\/\d+\/)?d\/|open\?(?:.*&)?id=|uc\?(?:.*&)?id=)([\w-]{20,})/)
    || url.match(/drive\.usercontent\.google\.com\/(?:download|u\/\d+\/uc)\?(?:.*&)?id=([\w-]{20,})/);
  return m ? { id: m[1], kind: 'ไฟล์ใน Google Drive' } : null;
}

function docIcon(doc) {
  const t = String(doc.mime_type || doc.file_name || '').toLowerCase();
  if (t.includes('pdf')) return '📕';
  if (t.includes('word') || t.endsWith('docx')) return '📘';
  if (t.includes('image') || /\.(png|jpe?g|gif|webp)$/.test(t)) return '🖼️';
  return '📄';
}

/* ---------- Auth ---------- */
// ตรวจว่า login แล้วหรือยัง และ role ตรงกับหน้าที่เปิดหรือไม่ (ฝั่งเซิร์ฟเวอร์ตรวจซ้ำทุกครั้งอยู่แล้ว)
function requireAuth(role) {
  const s = API.session();
  if (!s) { location.replace('index.html'); return null; }
  if (role && s.user.role !== role) { location.replace(s.user.role === 'admin' ? 'admin.html' : 'student.html'); return null; }
  return s;
}
function homeFor(user) { return user.role === 'admin' ? 'admin.html' : 'student.html'; }

/** ปุ่มบัญชี: แสดงชื่อ เปลี่ยนรหัสผ่าน ออกจากระบบ */
function setupAccount(session) {
  const name = session.user.display_name || session.user.username;
  $$('[data-username]').forEach(el => el.textContent = name);
  $$('[data-logout]').forEach(b => b.addEventListener('click', async () => {
    const r = await confirmDialog({ title: 'ออกจากระบบ', message: 'ต้องการออกจากระบบใช่หรือไม่?', confirmText: 'ออกจากระบบ', danger: false });
    if (r) API.logout();
  }));
  $$('[data-account]').forEach(b => b.addEventListener('click', () => {
    openModal(`
      <h2>บัญชีของฉัน</h2>
      <div class="glass-flat" style="padding:14px 16px;margin-bottom:14px">
        <div style="font-weight:500">${esc(name)}</div>
        <div class="muted" style="font-size:.9rem">${session.user.role === 'admin'
          ? '@' + esc(session.user.username) + ' · ผู้ดูแลระบบ'
          : 'นักเรียน · เลขประจำตัว ' + esc(session.user.username)}</div>
      </div>
      <div class="btn-row">
        ${session.user.role === 'admin' ? '<button class="btn" id="accPw">🔑 เปลี่ยนรหัสผ่าน</button>' : ''}
        ${session.user.role === 'admin' ? (document.body.dataset.page === 'admin'
          ? '<a class="btn" href="student.html">👀 ดูหน้านักเรียน</a>'
          : '<a class="btn" href="admin.html">⚙️ หน้า Admin</a>') : ''}
        <button class="btn btn-danger" id="accOut">ออกจากระบบ</button>
      </div>
      <div class="modal-actions"><button class="btn" data-close>ปิด</button></div>`, {
      onMount(el, m) {
        $('#accOut', el).addEventListener('click', () => API.logout());
        const pw = $('#accPw', el);
        pw && pw.addEventListener('click', () => { m.close(); changePasswordModal(); });
      },
    });
  }));
}

function changePasswordModal() {
  formModal({
    title: 'เปลี่ยนรหัสผ่าน',
    fields: [
      { name: 'old_password', label: 'รหัสผ่านเดิม', type: 'password', required: true, attrs: 'autocomplete="current-password"' },
      { name: 'new_password', label: 'รหัสผ่านใหม่', type: 'password', required: true, hint: 'อย่างน้อย 6 ตัวอักษร', attrs: 'autocomplete="new-password" minlength="6"' },
      { name: 'confirm', label: 'ยืนยันรหัสผ่านใหม่', type: 'password', required: true, attrs: 'autocomplete="new-password"' },
    ],
    async onSubmit(v) {
      if (v.new_password.length < 6) throw new Error('รหัสผ่านใหม่ต้องยาวอย่างน้อย 6 ตัวอักษร');
      if (v.new_password !== v.confirm) throw new Error('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน');
      await API.call('changePassword', { old_password: v.old_password, new_password: v.new_password });
      toast('เปลี่ยนรหัสผ่านเรียบร้อย', 'success');
    },
  });
}

/** ไฮไลต์เมนูที่กำลังเปิดอยู่ (ทั้งแถบบนและ tab bar) */
function setActiveNav(key) {
  $$('[data-nav]').forEach(a => {
    const on = a.dataset.nav === key;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

/* =============================================================
   หน้า Login (index.html)
   ============================================================= */
function initLogin() {
  const s = API.session();
  if (s) { location.replace(homeFor(s.user)); return; }
  if (new URLSearchParams(location.search).get('expired')) toast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่', 'info');

  // ---------- สลับโหมด นักเรียน / ครู (จำโหมดล่าสุดไว้ในเครื่อง) ----------
  const setMode = mode => {
    const isStudent = mode !== 'admin';
    $('#tabStudent').setAttribute('aria-selected', isStudent);
    $('#tabAdmin').setAttribute('aria-selected', !isStudent);
    $('#studentForm').hidden = !isStudent;
    $('#loginForm').hidden = isStudent;
    localStorage.setItem('mathclip_login_mode', isStudent ? 'student' : 'admin');
    setTimeout(() => (isStudent ? $('#studentId') : $('#username')).focus(), 30);
  };
  $('#tabStudent').addEventListener('click', () => setMode('student'));
  $('#tabAdmin').addEventListener('click', () => setMode('admin'));
  setMode(localStorage.getItem('mathclip_login_mode') || 'student');

  const goHome = user => {
    toast('ยินดีต้อนรับ ' + (user.display_name || user.username), 'success', 1500);
    setTimeout(() => location.replace(homeFor(user)), 400); // แยกพาไปหน้าตาม role
  };

  // ---------- นักเรียน: เลขประจำตัวอย่างเดียว ----------
  const sForm = $('#studentForm');
  sForm.addEventListener('submit', async e => {
    e.preventDefault();
    const sid = $('#studentId').value.replace(/\s+/g, '');
    if (!sid) return toast('กรุณากรอกเลขประจำตัวนักเรียน', 'error');
    await withBusy($('button[type=submit]', sForm), async () => {
      try { goHome(await API.loginStudent(sid)); } catch (err) { toast(err.message, 'error'); $('#studentId').select(); }
    });
  });

  // ---------- ครู / admin: ชื่อผู้ใช้ + รหัสผ่าน ----------
  const form = $('#loginForm');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const username = $('#username').value.trim();
    const password = $('#password').value;
    if (!username || !password) return toast('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน', 'error');
    await withBusy($('button[type=submit]', form), async () => {
      try {
        goHome(await API.login(username, password));
      } catch (err) {
        toast(err.message, 'error');
        $('#password').select();
      }
    });
  });
}

/* =============================================================
   ข้อมูลบทเรียน (ใช้ร่วมกันทั้งหน้านักเรียนและ admin)
   ============================================================= */
const Store = {
  data: null,
  // นักเรียนใช้ cache ใน sessionStorage 5 นาที เพื่อให้เปิดหน้าเร็ว
  async load({ fresh = false } = {}) {
    const KEY = 'mathclip_catalog';
    if (!fresh) {
      try {
        const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
        if (c && Date.now() - c.t < 5 * 60 * 1000) return (Store.data = c.d);
      } catch (e) { /* ข้าม */ }
    }
    const d = await API.call('catalog');
    sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d }));
    return (Store.data = d);
  },
  grade(id) { return Store.data.grades.find(g => g.id === id); },
  topic(id) { return Store.data.topics.find(t => t.id === id); },
  video(id) { return Store.data.videos.find(v => v.id === id); },
  topicsOf(gradeId) { return Store.data.topics.filter(t => t.grade_id === gradeId).sort(byOrder('order')); },
  videosOf(topicId) { return Store.data.videos.filter(v => v.topic_id === topicId).sort(byOrder('episode_no')); },
  docsOf(topicId) { return Store.data.documents.filter(d => d.topic_id === topicId); },
  grades() { return [...Store.data.grades].sort(byOrder('order')); },
};

/* =============================================================
   หน้านักเรียน (student.html) — ใช้ hash routing
   #/            หน้าแรก (ระดับชั้น)
   #/g/<id>      รายการเรื่องของชั้น
   #/t/<id>      รายการคลิป + เอกสารของเรื่อง
   #/v/<id>      เล่นคลิป
   (ช่องค้นหาอยู่ในหน้าแรก ไม่มีหน้าค้นหาแยก)
   ============================================================= */
function initStudent() {
  const session = requireAuth(null); // admin เข้าดูหน้านักเรียนได้ด้วย
  if (!session) return;
  setupAccount(session);
  if (session.user.role === 'admin') $$('[data-admin-only]').forEach(el => el.hidden = false);

  const view = $('#view');

  const crumbs = items => `<nav aria-label="breadcrumb"><ol class="breadcrumb glass">${items.map((it, i) =>
    i < items.length - 1 ? `<li><a href="${it.href}">${esc(it.label)}</a></li>` : `<li aria-current="page">${esc(it.label)}</li>`).join('')}</ol></nav>`;

  const notFound = msg => `<div class="glass section empty fade-up"><span class="big">🔍</span>${esc(msg)}<p style="margin-top:14px"><a class="btn" href="#/">กลับหน้าแรก</a></p></div>`;

  const videoCard = (v, i) => `
    <a class="glass card video-card liquid fade-up" style="animation-delay:${Math.min(i, 10) * 40}ms" href="#/v/${esc(v.id)}">
      <div class="thumb">
        <img src="${ytThumb(v.youtube_id)}" alt="" loading="lazy">
        <span class="ep-badge">ตอนที่ ${esc(v.episode_no)}</span>
        <span class="play" aria-hidden="true">▶</span>
      </div>
      <h3>${esc(v.title)}</h3>
      ${v.description ? `<p class="meta">${esc(v.description.slice(0, 80))}${v.description.length > 80 ? '…' : ''}</p>` : ''}
    </a>`;

  const topicCard = (t, i, showGrade) => {
    const n = Store.videosOf(t.id).length;
    const g = showGrade ? Store.grade(t.grade_id) : null;
    return `
    <a class="glass card topic-card liquid fade-up" style="animation-delay:${Math.min(i, 10) * 40}ms" href="#/t/${esc(t.id)}">
      <span class="topic-ico" aria-hidden="true">📐</span>
      <span>
        <h3>${esc(t.name)}</h3>
        ${t.description ? `<p>${esc(t.description)}</p>` : ''}
        <div class="meta">${g ? esc(g.name) + ' · ' : ''}${n} คลิป</div>
      </span>
    </a>`;
  };

  // ---------- views ----------
  function viewHome() {
    setActiveNav('home');
    const name = session.user.display_name || session.user.username;
    return `
      <div class="page-head fade-up"><div><h1>สวัสดี ${esc(name)} 👋</h1><p>เลือกระดับชั้นที่ต้องการเรียน</p></div></div>
      <div class="search glass fade-up" style="border-radius:999px;margin-bottom:20px">
        <input id="homeSearch" type="search" placeholder="ค้นหาชื่อเรื่องหรือชื่อคลิป..." aria-label="ค้นหาชื่อเรื่องหรือชื่อคลิป" autocomplete="off">
      </div>
      <div id="homeBody">${gradeGrid()}</div>`;
  }

  // การ์ดระดับชั้น (แสดงในหน้าแรกเมื่อไม่ได้ค้นหา)
  function gradeGrid() {
    const grades = Store.grades();
    return `${grades.length ? `<div class="grid grid-grades">${grades.map((g, i) => {
        const topics = Store.topicsOf(g.id);
        const clips = topics.reduce((s, t) => s + Store.videosOf(t.id).length, 0);
        return `<a class="glass card grade-card liquid fade-up" style="animation-delay:${i * 50}ms" href="#/g/${esc(g.id)}">
          <span class="grade-name">${esc(g.name)}</span>
          <span class="meta">${topics.length} เรื่อง · ${clips} คลิป</span></a>`;
      }).join('')}</div>` : `<div class="glass section empty"><span class="big">📚</span>ยังไม่มีบทเรียน</div>`}`;
  }

  function viewGrade(id) {
    const g = Store.grade(id);
    if (!g) return notFound('ไม่พบระดับชั้นนี้');
    setActiveNav('home');
    const topics = Store.topicsOf(id);
    return `
      ${crumbs([{ href: '#/', label: 'หน้าแรก' }, { label: g.name }])}
      <div class="page-head fade-up"><div><h1>${esc(g.name)}</h1><p>${topics.length} เรื่อง</p></div></div>
      ${topics.length ? `<div class="grid grid-topics">${topics.map((t, i) => topicCard(t, i)).join('')}</div>`
        : `<div class="glass section empty"><span class="big">🗂️</span>ยังไม่มีเรื่องในระดับชั้นนี้</div>`}`;
  }

  function viewTopic(id) {
    const t = Store.topic(id);
    const g = t && Store.grade(t.grade_id);
    if (!t || !g) return notFound('ไม่พบเรื่องนี้');
    setActiveNav('home');
    const videos = Store.videosOf(id);
    const docs = Store.docsOf(id);
    return `
      ${crumbs([{ href: '#/', label: 'หน้าแรก' }, { href: '#/g/' + g.id, label: g.name }, { label: t.name }])}
      <div class="page-head fade-up">
        <div><h1>${esc(t.name)}</h1><p>${t.description ? esc(t.description) : videos.length + ' คลิป'}</p></div>
        ${docs.length ? `<button class="btn btn-primary" id="dlBtn">⬇️ ดาวน์โหลดเอกสาร (${docs.length})</button>` : ''}
      </div>
      ${videos.length ? `<div class="grid grid-videos">${videos.map(videoCard).join('')}</div>`
        : `<div class="glass section empty"><span class="big">🎬</span>ยังไม่มีคลิปในเรื่องนี้</div>`}
      ${docs.length ? `
      <section class="glass section fade-up" id="docs" style="margin-top:22px">
        <h2>📎 เอกสารประกอบ</h2>
        <div class="doc-list">${docs.map(d => `
          <div class="glass-flat doc-item">
            <span class="doc-ico" aria-hidden="true">${docIcon(d)}</span>
            <span class="doc-title">${esc(d.title)}</span>
            <a class="btn btn-sm btn-primary" href="${esc(d.file_url)}" rel="noopener" download>ดาวน์โหลด</a>
          </div>`).join('')}</div>
      </section>` : ''}`;
  }

  function viewVideo(id) {
    const v = Store.video(id);
    const t = v && Store.topic(v.topic_id);
    const g = t && Store.grade(t.grade_id);
    if (!v || !t || !g) return notFound('ไม่พบคลิปนี้');
    setActiveNav('home');
    const list = Store.videosOf(t.id);
    const idx = list.findIndex(x => x.id === id);
    const prev = list[idx - 1], next = list[idx + 1];
    const docs = Store.docsOf(t.id);
    return `
      ${crumbs([{ href: '#/', label: 'หน้าแรก' }, { href: '#/g/' + g.id, label: g.name }, { href: '#/t/' + t.id, label: t.name }, { label: 'ตอนที่ ' + v.episode_no }])}
      <div class="player-wrap fade-up">
        <div class="glass player-frame"><div class="ratio">${ytIframe(v.youtube_id, v.title, false)}</div></div>
        <div class="ep-nav">
          ${prev ? `<a class="btn" href="#/v/${esc(prev.id)}">‹ ตอนก่อนหน้า</a>` : `<button class="btn" disabled>‹ ตอนก่อนหน้า</button>`}
          ${next ? `<a class="btn btn-primary" href="#/v/${esc(next.id)}">ตอนถัดไป ›</a>` : `<button class="btn" disabled>ตอนถัดไป ›</button>`}
        </div>
        <div class="glass player-info">
          <div class="muted" style="font-size:.9rem">${esc(g.name)} · ${esc(t.name)} · ตอนที่ ${esc(v.episode_no)} จาก ${list.length}</div>
          <h1 style="margin:4px 0 0">${esc(v.title)}</h1>
          ${v.description ? `<p class="desc">${esc(v.description)}</p>` : ''}
          ${docs.length ? `<div class="btn-row" style="margin-top:14px">${docs.map(d =>
            `<a class="btn btn-sm" href="${esc(d.file_url)}" rel="noopener" download>${docIcon(d)} ${esc(d.title)}</a>`).join('')}</div>` : ''}
        </div>
        ${list.length > 1 ? `<h2 style="margin:26px 4px 12px">ตอนทั้งหมดในเรื่องนี้</h2>
        <div class="grid grid-videos">${list.filter(x => x.id !== id).map(videoCard).join('')}</div>` : ''}
      </div>`;
  }

  // ผลการค้นหา (แสดงแทนการ์ดระดับชั้นในหน้าแรก)
  function searchResults(q) {
    const query = q.trim().toLowerCase();
    if (!query) return gradeGrid();
    const topics = Store.data.topics.filter(t => Store.grade(t.grade_id) && (t.name + ' ' + t.description).toLowerCase().includes(query));
    const videos = Store.data.videos.filter(v => Store.topic(v.topic_id) && (v.title + ' ' + v.description).toLowerCase().includes(query));
    if (!topics.length && !videos.length) return `<div class="glass section empty"><span class="big">🤔</span>ไม่พบผลลัพธ์สำหรับ “${esc(q)}”</div>`;
    return `${topics.length ? `<h2 style="margin:6px 4px 12px">เรื่อง (${topics.length})</h2><div class="grid grid-topics">${topics.map((t, i) => topicCard(t, i, true)).join('')}</div>` : ''}
      ${videos.length ? `<h2 style="margin:24px 4px 12px">คลิป (${videos.length})</h2><div class="grid grid-videos">${videos.map(videoCard).join('')}</div>` : ''}`;
  }

  // ---------- router ----------
  function route() {
    const hash = location.hash.replace(/^#\/?/, '');
    const [kind, ...rest] = hash.split('/');
    const arg = decodeURIComponent(rest.join('/'));
    let html;
    if (kind === 'g') html = viewGrade(arg);
    else if (kind === 't') html = viewTopic(arg);
    else if (kind === 'v') html = viewVideo(arg);
    else html = viewHome();

    view.innerHTML = html;
    window.scrollTo(0, 0);

    // ช่องค้นหาในหน้าแรก: อัปเดตเฉพาะส่วนผลลัพธ์ (ไม่วาดช่องค้นหาใหม่ กันเคอร์เซอร์กระโดด)
    const homeSearch = $('#homeSearch');
    if (homeSearch) {
      homeSearch.addEventListener('input', debounce(() => {
        $('#homeBody').innerHTML = searchResults(homeSearch.value);
      }, 250));
    }
    const dl = $('#dlBtn');
    dl && dl.addEventListener('click', () => $('#docs').scrollIntoView({ behavior: 'smooth', block: 'start' }));
    document.title = (($('h1', view) || {}).textContent || 'คณิตศาสตร์ By ครูทรงสิทธิ์ SS') + ' · คณิตศาสตร์ By ครูทรงสิทธิ์ SS';
  }

  // ---------- โหลดข้อมูลครั้งแรก ----------
  view.innerHTML = skeleton('card', 6);
  Store.load()
    .then(() => { route(); window.addEventListener('hashchange', route); })
    .catch(err => {
      view.innerHTML = `<div class="glass section empty"><span class="big">😵</span>${esc(err.message)}<p style="margin-top:14px"><button class="btn" onclick="location.reload()">ลองใหม่</button></p></div>`;
      toast(err.message, 'error');
    });
}

/* =============================================================
   หน้า Admin (admin.html)
   #/            ภาพรวม
   #/grades      ระดับชั้น
   #/topics      เรื่อง
   #/videos      คลิป
   #/docs        เอกสาร
   #/users       ผู้ใช้
   ============================================================= */
function initAdmin() {
  const session = requireAuth('admin');
  if (!session) return;
  setupAccount(session);

  const view = $('#view');
  const MAX_MB = 10;
  // จำระดับชั้น/เรื่องที่เลือกไว้ข้ามแท็บ
  const sel = { grade: sessionStorage.getItem('adm_grade') || '', topic: sessionStorage.getItem('adm_topic') || '' };
  const setSel = (k, v) => { sel[k] = v; sessionStorage.setItem('adm_' + k, v); };
  let users = null;
  let docMode = sessionStorage.getItem('adm_docmode') || 'upload'; // วิธีเพิ่มเอกสาร: upload | link

  const reload = async () => { await Store.load({ fresh: true }); render(); };
  const run = async (promise, okMsg) => {
    try { await promise; okMsg && toast(okMsg, 'success'); } catch (e) { toast(e.message, 'error'); }
    await reload().catch(e => toast(e.message, 'error'));
  };

  const head = (title, desc, actions = '') =>
    `<div class="page-head fade-up"><div><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div><div class="btn-row">${actions}</div></div>`;

  const empty = (icon, msg) => `<div class="glass-flat empty"><span class="big">${icon}</span>${msg}</div>`;

  const actionBtns = (id, i, len) => `
    <div class="row-actions">
      <button class="btn btn-sm btn-icon" data-act="up" data-id="${esc(id)}" ${i === 0 ? 'disabled' : ''} aria-label="เลื่อนขึ้น" title="เลื่อนขึ้น">↑</button>
      <button class="btn btn-sm btn-icon" data-act="down" data-id="${esc(id)}" ${i === len - 1 ? 'disabled' : ''} aria-label="เลื่อนลง" title="เลื่อนลง">↓</button>
      <button class="btn btn-sm" data-act="edit" data-id="${esc(id)}">✏️ แก้ไข</button>
      <button class="btn btn-sm btn-danger" data-act="del" data-id="${esc(id)}">🗑 ลบ</button>
    </div>`;

  // เลื่อนลำดับ ขึ้น/ลง แล้วส่งลำดับใหม่ทั้งหมดไปบันทึก
  function move(list, id, dir, action) {
    const ids = list.map(x => x.id);
    const i = ids.indexOf(id), j = i + (dir === 'up' ? -1 : 1);
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run(API.call(action, { ids }));
  }

  const gradeSelect = () => {
    const grades = Store.grades();
    if (!grades.find(g => g.id === sel.grade)) setSel('grade', grades[0] ? grades[0].id : '');
    return `<select class="input" id="selGrade" aria-label="เลือกระดับชั้น">${grades.map(g =>
      `<option value="${esc(g.id)}" ${g.id === sel.grade ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>`;
  };
  const topicSelect = () => {
    const topics = Store.topicsOf(sel.grade);
    if (!topics.find(t => t.id === sel.topic)) setSel('topic', topics[0] ? topics[0].id : '');
    return `<select class="input" id="selTopic" aria-label="เลือกเรื่อง">${topics.length ? topics.map(t =>
      `<option value="${esc(t.id)}" ${t.id === sel.topic ? 'selected' : ''}>${esc(t.name)}</option>`).join('') : '<option value="">— ยังไม่มีเรื่อง —</option>'}</select>`;
  };
  const bindSelects = () => {
    const g = $('#selGrade'), t = $('#selTopic');
    g && g.addEventListener('change', () => { setSel('grade', g.value); setSel('topic', ''); render(); });
    t && t.addEventListener('change', () => { setSel('topic', t.value); render(); });
  };

  /* ---------- ภาพรวม ---------- */
  function viewDashboard() {
    const d = Store.data;
    const stat = (n, label, href) => `<a class="glass stat card liquid" href="${href}"><b>${n}</b><span>${label}</span></a>`;
    view.innerHTML = `
      ${head('แดชบอร์ด', 'สวัสดี ' + esc(session.user.display_name || session.user.username) + ' — จัดการบทเรียนทั้งหมดได้ที่นี่')}
      <div class="stats fade-up">
        ${stat(d.grades.length, 'ระดับชั้น', '#/grades')}
        ${stat(d.topics.length, 'เรื่อง', '#/topics')}
        ${stat(d.videos.length, 'คลิป', '#/videos')}
        ${stat(d.documents.length, 'เอกสาร', '#/docs')}
      </div>
      <section class="glass section fade-up">
        <h2>เริ่มต้นใช้งาน</h2>
        <ol class="muted" style="padding-left:20px;margin:0">
          <li>เพิ่ม/จัดลำดับ <a href="#/grades">ระดับชั้น</a></li>
          <li>เพิ่ม <a href="#/topics">เรื่อง</a> ในแต่ละระดับชั้น</li>
          <li>วางลิงก์ YouTube ในหน้า <a href="#/videos">คลิป</a></li>
          <li>อัปโหลด <a href="#/docs">เอกสาร</a> ประกอบแต่ละเรื่อง</li>
          <li>สร้าง <a href="#/users">บัญชีนักเรียน</a> แล้วแจกให้นักเรียน</li>
        </ol>
      </section>`;
  }

  /* ---------- ระดับชั้น ---------- */
  function viewGrades() {
    const grades = Store.grades();
    view.innerHTML = `
      ${head('ระดับชั้น', 'เพิ่ม แก้ไข ลบ และจัดลำดับการแสดงผล', '<button class="btn btn-primary" id="addBtn">＋ เพิ่มระดับชั้น</button>')}
      <section class="glass section fade-up"><div class="rows">
        ${grades.length ? grades.map((g, i) => `
          <div class="glass-flat row">
            <span class="order-no">${i + 1}</span>
            <div class="row-main"><div class="row-title">${esc(g.name)}</div><div class="row-sub">${Store.topicsOf(g.id).length} เรื่อง</div></div>
            ${actionBtns(g.id, i, grades.length)}
          </div>`).join('') : empty('🏫', 'ยังไม่มีระดับชั้น')}
      </div></section>`;

    const edit = g => formModal({
      title: g ? 'แก้ไขระดับชั้น' : 'เพิ่มระดับชั้น',
      fields: [{ name: 'name', label: 'ชื่อระดับชั้น', required: true, value: g ? g.name : '', placeholder: 'เช่น ม.1' }],
      async onSubmit(v) { await API.call('grade.save', { id: g ? g.id : '', name: v.name }); toast('บันทึกแล้ว', 'success'); reload(); },
    });
    $('#addBtn').onclick = () => edit(null);
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const g = Store.grade(b.dataset.id);
      if (b.dataset.act === 'edit') edit(g);
      if (b.dataset.act === 'up' || b.dataset.act === 'down') move(grades, g.id, b.dataset.act, 'grade.reorder');
      if (b.dataset.act === 'del') {
        const topics = Store.topicsOf(g.id);
        const r = await confirmDialog({
          title: `ลบระดับชั้น “${g.name}”?`,
          message: topics.length
            ? `ระดับชั้นนี้มี ${topics.length} เรื่อง เรื่องทั้งหมดรวมถึงคลิปและเอกสารในชั้นนี้จะถูกลบด้วย และกู้คืนไม่ได้`
            : 'การลบไม่สามารถย้อนกลับได้',
          confirmText: 'ลบ',
        });
        if (r) run(API.call('grade.delete', { id: g.id, cascade: true }), 'ลบระดับชั้นแล้ว');
      }
    };
  }

  /* ---------- เรื่อง ---------- */
  function viewTopics() {
    const gs = gradeSelect();
    const topics = Store.topicsOf(sel.grade);
    view.innerHTML = `
      ${head('เรื่อง', 'เลือกระดับชั้นก่อน แล้วจัดการเรื่องในชั้นนั้น', sel.grade ? '<button class="btn btn-primary" id="addBtn">＋ เพิ่มเรื่อง</button>' : '')}
      <section class="glass section fade-up">
        <div class="toolbar"><span class="muted">ระดับชั้น:</span>${gs}</div>
        <div class="rows">
        ${!sel.grade ? empty('🏫', 'กรุณาเพิ่มระดับชั้นก่อน') : topics.length ? topics.map((t, i) => `
          <div class="glass-flat row">
            <span class="order-no">${i + 1}</span>
            <div class="row-main"><div class="row-title">${esc(t.name)}</div>
              <div class="row-sub">${Store.videosOf(t.id).length} คลิป · ${Store.docsOf(t.id).length} เอกสาร${t.description ? ' · ' + esc(t.description) : ''}</div></div>
            ${actionBtns(t.id, i, topics.length)}
          </div>`).join('') : empty('🗂️', 'ยังไม่มีเรื่องในระดับชั้นนี้')}
        </div>
      </section>`;
    bindSelects();

    const edit = t => formModal({
      title: t ? 'แก้ไขเรื่อง' : 'เพิ่มเรื่อง',
      fields: [
        { name: 'grade_id', label: 'ระดับชั้น', type: 'select', value: t ? t.grade_id : sel.grade, options: Store.grades().map(g => ({ value: g.id, label: g.name })) },
        { name: 'name', label: 'ชื่อเรื่อง', required: true, value: t ? t.name : '', placeholder: 'เช่น สมการเชิงเส้นตัวแปรเดียว' },
        { name: 'description', label: 'คำอธิบาย', type: 'textarea', value: t ? t.description : '' },
      ],
      async onSubmit(v) {
        await API.call('topic.save', Object.assign({ id: t ? t.id : '' }, v));
        toast('บันทึกแล้ว', 'success'); reload();
      },
    });
    const add = $('#addBtn'); add && (add.onclick = () => edit(null));
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const t = Store.topic(b.dataset.id);
      if (b.dataset.act === 'edit') edit(t);
      if (b.dataset.act === 'up' || b.dataset.act === 'down') move(topics, t.id, b.dataset.act, 'topic.reorder');
      if (b.dataset.act === 'del') {
        const nv = Store.videosOf(t.id).length, nd = Store.docsOf(t.id).length;
        // ถามว่าจะลบคลิปและเอกสารในเรื่องนั้นด้วยหรือไม่
        const r = await confirmDialog({
          title: `ลบเรื่อง “${t.name}”?`,
          message: 'การลบไม่สามารถย้อนกลับได้',
          confirmText: 'ลบเรื่อง',
          checkbox: (nv || nd) ? { label: `ลบคลิป (${nv}) และเอกสาร (${nd}) ในเรื่องนี้ด้วย (ไฟล์ใน Drive จะถูกย้ายไปถังขยะ)`, checked: true } : null,
        });
        if (r) run(API.call('topic.delete', { id: t.id, cascade: r.checked }), 'ลบเรื่องแล้ว');
      }
    };
  }

  /* ---------- คลิป ---------- */
  function viewVideos() {
    const gs = gradeSelect(), ts = topicSelect();
    const videos = sel.topic ? Store.videosOf(sel.topic) : [];
    view.innerHTML = `
      ${head('คลิป', 'เลือกเรื่อง แล้ววางลิงก์ YouTube', sel.topic ? '<button class="btn btn-primary" id="addBtn">＋ เพิ่มคลิป</button>' : '')}
      <section class="glass section fade-up">
        <div class="toolbar">${gs}${ts}</div>
        <div class="rows">
        ${!sel.topic ? empty('🗂️', 'กรุณาเพิ่มเรื่องในระดับชั้นนี้ก่อน') : videos.length ? videos.map((v, i) => `
          <div class="glass-flat row">
            <img class="row-thumb" src="${ytThumb(v.youtube_id)}" alt="" loading="lazy">
            <div class="row-main"><div class="row-title">ตอนที่ ${esc(v.episode_no)} · ${esc(v.title)}</div>
              <div class="row-sub">${esc(v.youtube_url)}</div></div>
            ${actionBtns(v.id, i, videos.length)}
          </div>`).join('') : empty('🎬', 'ยังไม่มีคลิปในเรื่องนี้')}
        </div>
      </section>`;
    bindSelects();

    const edit = v => formModal({
      title: v ? 'แก้ไขคลิป' : 'เพิ่มคลิป',
      fields: [
        { name: 'youtube_url', label: 'ลิงก์ YouTube', required: true, value: v ? v.youtube_url : '', placeholder: 'https://youtu.be/...',
          hint: 'รองรับ youtube.com/watch?v=, youtu.be/, /shorts/, /embed/', attrs: 'inputmode="url" autocomplete="off"' },
        { name: 'title', label: 'ชื่อคลิป', required: true, value: v ? v.title : '' },
        { name: 'episode_no', label: 'ตอนที่', type: 'number', value: v ? v.episode_no : videos.length + 1, attrs: 'min="1"' },
        { name: 'description', label: 'คำอธิบาย', type: 'textarea', value: v ? v.description : '' },
      ],
      extraHTML: '<div class="yt-preview" id="ytPreview" hidden></div>',
      onMount(el) {
        const input = $('#f_youtube_url', el), hint = $('#f_youtube_url_hint', el), box = $('#ytPreview', el);
        let shown = '';
        // ดึง video ID อัตโนมัติ + แสดงตัวอย่างคลิปก่อนบันทึก
        const check = () => {
          const raw = input.value.trim();
          const id = parseYouTubeId(raw);
          input.classList.toggle('invalid', !!raw && !id);
          if (!raw) { hint.className = 'hint'; hint.textContent = 'รองรับ youtube.com/watch?v=, youtu.be/, /shorts/, /embed/'; box.hidden = true; shown = ''; return; }
          if (!id) { hint.className = 'hint error'; hint.textContent = '⚠️ ลิงก์ไม่ถูกต้อง — ไม่พบรหัสคลิป YouTube'; box.hidden = true; shown = ''; return; }
          hint.className = 'hint ok'; hint.textContent = '✓ พบคลิป ID: ' + id;
          if (shown !== id) { box.innerHTML = ytIframe(id, 'ตัวอย่างคลิป', false); box.hidden = false; shown = id; }
        };
        input.addEventListener('input', debounce(check, 300));
        check();
      },
      async onSubmit(val) {
        if (!parseYouTubeId(val.youtube_url)) throw new Error('ลิงก์ YouTube ไม่ถูกต้อง');
        await API.call('video.save', Object.assign({ id: v ? v.id : '', topic_id: v ? v.topic_id : sel.topic }, val));
        toast('บันทึกคลิปแล้ว', 'success'); reload();
      },
    });
    const add = $('#addBtn'); add && (add.onclick = () => edit(null));
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const v = Store.video(b.dataset.id);
      if (b.dataset.act === 'edit') edit(v);
      if (b.dataset.act === 'up' || b.dataset.act === 'down') move(videos, v.id, b.dataset.act, 'video.reorder');
      if (b.dataset.act === 'del') {
        const r = await confirmDialog({ title: `ลบคลิป “${v.title}”?`, message: 'การลบไม่สามารถย้อนกลับได้ (คลิปบน YouTube ไม่ถูกลบ)', confirmText: 'ลบคลิป' });
        if (r) run(API.call('video.delete', { id: v.id }), 'ลบคลิปแล้ว');
      }
    };
  }

  /* ---------- เอกสาร ---------- */
  function viewDocs() {
    const gs = gradeSelect(), ts = topicSelect();
    const docs = sel.topic ? Store.docsOf(sel.topic) : [];
    view.innerHTML = `
      ${head('เอกสาร', `อัปโหลดไฟล์ (ไม่เกิน ${MAX_MB}MB) หรือวางลิงก์ Google Drive`)}
      <section class="glass section fade-up">
        <div class="toolbar">${gs}${ts}</div>
        ${sel.topic ? `
        <div class="glass-flat" style="padding:16px;margin-bottom:16px">
        <div class="segmented" role="tablist" aria-label="วิธีเพิ่มเอกสาร" style="max-width:420px">
          <button type="button" role="tab" data-mode="upload" aria-selected="${docMode === 'upload'}">⬆️ อัปโหลดไฟล์</button>
          <button type="button" role="tab" data-mode="link" aria-selected="${docMode === 'link'}">🔗 วางลิงก์ Drive</button>
        </div>
        <form id="linkForm" ${docMode === 'link' ? '' : 'hidden'}>
          <div class="form-row">
            <label class="field"><span>ชื่อเอกสาร *</span><input id="linkTitle" required placeholder="เช่น ใบงานที่ 1"></label>
            <label class="field"><span>ลิงก์ Google Drive *</span><input id="linkUrl" required inputmode="url" autocomplete="off"
              placeholder="https://drive.google.com/file/d/..."><small class="hint" id="linkHint">รองรับลิงก์ไฟล์ใน Drive, Google Docs, Slides และ Sheets</small></label>
          </div>
          <button class="btn btn-primary" type="submit">🔗 เพิ่มเอกสาร</button>
        </form>
        <form id="upForm" ${docMode === 'upload' ? '' : 'hidden'}>
          <div class="form-row">
            <label class="field"><span>ชื่อเอกสาร *</span><input id="docTitle" required placeholder="เช่น ใบงานที่ 1"></label>
            <label class="field"><span>ไฟล์ *</span><input id="docFile" type="file" required
              accept=".pdf,.docx,.jpg,.jpeg,.png,.gif,.webp,application/pdf,image/*,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></label>
          </div>
          <button class="btn btn-primary" type="submit">⬆️ อัปโหลด</button>
        </form>
        </div>` : ''}
        <div class="rows">
        ${!sel.topic ? empty('🗂️', 'กรุณาเพิ่มเรื่องในระดับชั้นนี้ก่อน') : docs.length ? docs.map(d => `
          <div class="glass-flat row">
            <span class="order-no" aria-hidden="true">${docIcon(d)}</span>
            <div class="row-main"><div class="row-title">${esc(d.title)}</div><div class="row-sub">${d.source === 'link' ? '🔗 ลิงก์ Drive' : '⬆️ อัปโหลด'}${d.file_name ? ' · ' + esc(d.file_name) : ''} · ${fmtDate(d.created_at)}</div></div>
            <div class="row-actions">
              <a class="btn btn-sm" href="${esc(d.file_url)}" target="_blank" rel="noopener">เปิด</a>
              <button class="btn btn-sm" data-act="edit" data-id="${esc(d.id)}">✏️ ชื่อ</button>
              <button class="btn btn-sm btn-danger" data-act="del" data-id="${esc(d.id)}">🗑 ลบ</button>
            </div>
          </div>`).join('') : empty('📎', 'ยังไม่มีเอกสารในเรื่องนี้')}
        </div>
      </section>`;
    bindSelects();

    // สลับโหมด อัปโหลดไฟล์ / วางลิงก์
    $$('[data-mode]', view).forEach(b => b.addEventListener('click', () => {
      docMode = b.dataset.mode; sessionStorage.setItem('adm_docmode', docMode);
      $$('[data-mode]', view).forEach(x => x.setAttribute('aria-selected', x === b));
      $('#upForm').hidden = docMode !== 'upload';
      $('#linkForm').hidden = docMode !== 'link';
    }));

    // วางลิงก์ Google Drive: ตรวจลิงก์ทันทีที่วาง
    const lform = $('#linkForm');
    if (lform) {
      const url = $('#linkUrl'), hint = $('#linkHint');
      url.addEventListener('input', debounce(() => {
        const raw = url.value.trim(), r = parseDriveLink(raw);
        url.classList.toggle('invalid', !!raw && !r);
        hint.className = 'hint' + (!raw ? '' : r ? ' ok' : ' error');
        hint.textContent = !raw ? 'รองรับลิงก์ไฟล์ใน Drive, Google Docs, Slides และ Sheets'
          : r ? '✓ ' + r.kind : '⚠️ ลิงก์ไม่ถูกต้อง — ต้องเป็นลิงก์จาก Google Drive / Docs';
      }, 250));
      lform.addEventListener('submit', async e => {
        e.preventDefault();
        const title = $('#linkTitle').value.trim(), link = url.value.trim();
        if (!title || !link) return toast('กรุณากรอกชื่อและวางลิงก์', 'error');
        if (!parseDriveLink(link)) return toast('ลิงก์ Google Drive ไม่ถูกต้อง', 'error');
        await withBusy($('button[type=submit]', lform), async () => {
          try {
            const r = await API.call('doc.link', { topic_id: sel.topic, title, url: link });
            toast('เพิ่มเอกสารแล้ว', 'success');
            if (r.warning) toast(r.warning, 'info', 8000);
            await reload();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    }

    const form = $('#upForm');
    if (form) {
      $('#docFile').addEventListener('change', e => {
        const f = e.target.files[0];
        if (f && !$('#docTitle').value) $('#docTitle').value = f.name.replace(/\.[^.]+$/, '');
      });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const title = $('#docTitle').value.trim(), file = $('#docFile').files[0];
        if (!title || !file) return toast('กรุณากรอกชื่อและเลือกไฟล์', 'error');
        if (file.size > MAX_MB * 1024 * 1024) return toast(`ไฟล์ใหญ่เกิน ${MAX_MB}MB`, 'error');
        const mime = guessMime(file);
        if (!mime) return toast('รองรับเฉพาะ PDF, DOCX และรูปภาพ', 'error');
        await withBusy($('button[type=submit]', form), async () => {
          try {
            const data = await fileToBase64(file); // ส่งไฟล์เป็น base64 ไปให้ Apps Script
            await API.call('doc.upload', { topic_id: sel.topic, title, file_name: file.name, mime_type: mime, data });
            toast('อัปโหลดเอกสารแล้ว', 'success');
            await reload();
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    }
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const d = Store.data.documents.find(x => x.id === b.dataset.id);
      if (b.dataset.act === 'edit') formModal({
        title: 'เปลี่ยนชื่อเอกสาร',
        fields: [{ name: 'title', label: 'ชื่อเอกสาร', required: true, value: d.title }],
        async onSubmit(v) { await API.call('doc.rename', { id: d.id, title: v.title }); toast('บันทึกแล้ว', 'success'); reload(); },
      });
      if (b.dataset.act === 'del') {
        const r = await confirmDialog({ title: `ลบเอกสาร “${d.title}”?`, message: d.source === 'link' ? 'ลบออกจากเว็บเท่านั้น ไฟล์ใน Google Drive ของคุณจะไม่ถูกลบ' : 'ไฟล์ใน Google Drive จะถูกย้ายไปถังขยะ', confirmText: 'ลบเอกสาร' });
        if (r) run(API.call('doc.delete', { id: d.id }), 'ลบเอกสารแล้ว');
      }
    };
  }

  function guessMime(file) {
    const ok = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (ok.includes(file.type)) return file.type;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    return { pdf: ok[0], docx: ok[1], jpg: ok[2], jpeg: ok[2], png: ok[3], gif: ok[4], webp: ok[5] }[ext] || null;
  }
  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1]);
      r.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ'));
      r.readAsDataURL(file);
    });
  }

  /* ---------- ผู้ใช้ ---------- */
  async function viewUsers() {
    if (!users) {
      view.innerHTML = skeleton('row', 5);
      try { users = await API.call('user.list'); } catch (e) { toast(e.message, 'error'); users = []; }
      if (currentRoute() !== 'users') return;
    }
    const list = [...users].sort((a, b) => (a.role === b.role ? String(a.username).localeCompare(b.username) : a.role === 'admin' ? -1 : 1));
    view.innerHTML = `
      ${head('ผู้ใช้', `ทั้งหมด ${list.length} บัญชี · นักเรียนเข้าระบบด้วยเลขประจำตัวอย่างเดียว`,
        '<button class="btn" id="addAdminBtn">🛡️ เพิ่มผู้ดูแล</button><button class="btn" id="bulkBtn">📋 เพิ่มหลายคน</button><button class="btn btn-primary" id="addBtn">＋ เพิ่มนักเรียน</button>')}
      <section class="glass section fade-up">
        <div class="toolbar"><input class="input" id="userFilter" type="search" placeholder="ค้นหาชื่อหรือเลขประจำตัว..." aria-label="ค้นหาผู้ใช้"></div>
        <div class="rows" id="userRows">
        ${list.map(u => `
          <div class="glass-flat row" data-q="${esc((u.username + ' ' + u.display_name).toLowerCase())}">
            <span class="order-no" aria-hidden="true">${u.role === 'admin' ? '🛡️' : '🎓'}</span>
            <div class="row-main"><div class="row-title">${esc(u.display_name || u.username)} ${u.role === 'admin' ? '<span class="badge-role">admin</span>' : ''}</div>
              <div class="row-sub">${u.role === 'admin' ? '@' + esc(u.username) : 'เลขประจำตัว ' + esc(u.username)} · สร้างเมื่อ ${fmtDate(u.created_at)}</div></div>
            <div class="row-actions">
              ${u.role === 'admin' ? `<button class="btn btn-sm" data-act="reset" data-id="${esc(u.id)}">🔑 รีเซ็ตรหัส</button>` : ''}
              ${u.id === session.user.id ? '' : `<button class="btn btn-sm btn-danger" data-act="del" data-id="${esc(u.id)}">🗑 ลบ</button>`}
            </div>
          </div>`).join('')}
        </div>
      </section>`;

    $('#userFilter').addEventListener('input', e => {
      const q = e.target.value.trim().toLowerCase();
      $$('#userRows .row').forEach(r => r.hidden = !r.dataset.q.includes(q));
    });
    const genPw = () => Array.from(crypto.getRandomValues(new Uint32Array(8)), n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
    const pwGenButton = el => {
      const pw = $('#f_password', el);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn-sm'; b.textContent = '🎲 สุ่มรหัสผ่าน'; b.style.marginTop = '8px';
      b.onclick = () => { pw.type = 'text'; pw.value = genPw(); };
      pw.parentElement.append(b);
    };
    const refreshUsers = async () => { users = null; await viewUsers(); };

    // เพิ่มนักเรียน: แค่เลขประจำตัว + ชื่อ (ไม่มีรหัสผ่าน)
    $('#addBtn').onclick = () => formModal({
      title: 'เพิ่มนักเรียน',
      fields: [
        { name: 'username', label: 'เลขประจำตัวนักเรียน', required: true, placeholder: 'เช่น 12345', hint: 'นักเรียนใช้เลขนี้เข้าสู่ระบบ', attrs: 'inputmode="numeric" autocomplete="off"' },
        { name: 'display_name', label: 'ชื่อ-นามสกุล', placeholder: 'เช่น ด.ช.สมชาย ใจดี' },
      ],
      submitText: 'เพิ่มนักเรียน',
      async onSubmit(v) {
        await API.call('user.create', Object.assign({ role: 'student' }, v));
        toast(`เพิ่มนักเรียน ${v.username} แล้ว`, 'success');
        refreshUsers();
      },
    });
    // เพิ่มนักเรียนหลายคน: วางรายชื่อบรรทัดละคน "เลขประจำตัว ชื่อ-นามสกุล"
    // (คัดลอกสองคอลัมน์จาก Excel / Google Sheets มาวางได้เลย)
    $('#bulkBtn').onclick = () => openModal(`
      <h2>เพิ่มนักเรียนหลายคน</h2>
      <p class="muted" style="font-size:.92rem">วางรายชื่อบรรทัดละ 1 คน: <b>เลขประจำตัว</b> ตามด้วย <b>ชื่อ-นามสกุล</b><br>
        คัดลอก 2 คอลัมน์จาก Excel หรือ Google Sheets มาวางได้เลย</p>
      <label class="field" for="bulkText"><span>รายชื่อ</span>
        <textarea id="bulkText" rows="9" placeholder="12345  ด.ช.สมชาย ใจดี&#10;12346  ด.ญ.สมหญิง รักเรียน&#10;12347, ด.ช.มานะ ขยัน" spellcheck="false" style="font-family:ui-monospace,Consolas,monospace;font-size:.9rem"></textarea>
        <small class="hint" id="bulkHint">ยังไม่มีรายชื่อ</small>
      </label>
      <div id="bulkResult"></div>
      <div class="modal-actions">
        <button class="btn" data-close>ปิด</button>
        <button class="btn btn-primary" id="bulkOk" disabled>เพิ่มนักเรียน</button>
      </div>`, {
      onMount(el, m) {
        const ta = $('#bulkText', el), hint = $('#bulkHint', el), ok = $('#bulkOk', el), out = $('#bulkResult', el);
        let parsed = [];
        // แยกแต่ละบรรทัดเป็น เลขประจำตัว + ชื่อ (คั่นด้วย tab, จุลภาค หรือช่องว่าง)
        const parse = () => {
          parsed = ta.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
            const m2 = line.match(/^([^\t,;\s]+)[\t,;\s]*(.*)$/);
            return { username: m2[1], display_name: (m2[2] || '').replace(/^[\t,;\s]+/, '').trim() };
          });
          // ตัดหัวตารางที่ติดมา เช่น "เลขประจำตัว  ชื่อ"
          if (parsed.length && !/\d/.test(parsed[0].username)) parsed.shift();
          const bad = parsed.filter(p => !/^[0-9A-Za-z-]{1,20}$/.test(p.username)).length;
          ok.disabled = !parsed.length;
          ok.textContent = parsed.length ? `เพิ่มนักเรียน ${parsed.length} คน` : 'เพิ่มนักเรียน';
          hint.className = 'hint' + (bad ? ' error' : parsed.length ? ' ok' : '');
          hint.textContent = !parsed.length ? 'ยังไม่มีรายชื่อ'
            : `พบ ${parsed.length} คน` + (bad ? ` · ${bad} บรรทัดเลขประจำตัวไม่ถูกต้อง (จะถูกข้าม)` : '');
        };
        ta.addEventListener('input', debounce(parse, 200));
        ok.addEventListener('click', async () => { await withBusy(ok, async () => {
          try {
            const r = await API.call('user.bulkCreate', { students: parsed });
            toast(`เพิ่มนักเรียนแล้ว ${r.added} คน`, 'success');
            out.innerHTML = `<div class="glass-flat" style="padding:12px 14px;margin-bottom:6px">
              <b>เพิ่มสำเร็จ ${r.added} คน</b>${r.skipped.length ? ` · ข้าม ${r.skipped.length} คน
              <ul class="muted" style="margin:6px 0 0;padding-left:20px;max-height:140px;overflow:auto;font-size:.88rem">
                ${r.skipped.map(x => `<li>${esc(x.username || '(ว่าง)')}: ${esc(x.reason)}</li>`).join('')}</ul>` : ''}</div>`;
            ta.value = '';
            users = null; // ให้รายชื่อโหลดใหม่ตอนปิดหน้าต่าง
          } catch (err) { toast(err.message, 'error'); }
        }); parse(); }); // อัปเดตปุ่มหลัง withBusy คืนข้อความเดิมแล้ว
        m.onClose = () => { if (!users) refreshUsers(); };
      },
    });

    // เพิ่มผู้ดูแล: ชื่อผู้ใช้ + รหัสผ่าน
    $('#addAdminBtn').onclick = () => formModal({
      title: 'เพิ่มผู้ดูแลระบบ',
      fields: [
        { name: 'username', label: 'ชื่อผู้ใช้ (ใช้ login)', required: true, placeholder: 'เช่น teacher01', hint: 'a-z, 0-9, . _ - ยาว 3–32 ตัว', attrs: 'autocomplete="off" autocapitalize="none"' },
        { name: 'display_name', label: 'ชื่อที่แสดง', placeholder: 'เช่น ครูสมศรี' },
        { name: 'password', label: 'รหัสผ่าน', type: 'text', required: true, hint: 'อย่างน้อย 6 ตัวอักษร', attrs: 'autocomplete="new-password"' },
      ],
      onMount: pwGenButton,
      async onSubmit(v) {
        await API.call('user.create', Object.assign({ role: 'admin' }, v));
        toast(`สร้างบัญชีผู้ดูแล ${v.username} แล้ว`, 'success');
        refreshUsers();
      },
    });
    view.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const u = users.find(x => x.id === b.dataset.id);
      if (b.dataset.act === 'reset') formModal({
        title: `รีเซ็ตรหัสผ่าน @${u.username}`,
        fields: [{ name: 'password', label: 'รหัสผ่านใหม่', type: 'text', required: true, hint: 'ผู้ใช้จะต้องเข้าสู่ระบบใหม่ทุกอุปกรณ์', attrs: 'autocomplete="new-password"' }],
        onMount: pwGenButton,
        async onSubmit(v) { await API.call('user.resetPassword', { id: u.id, password: v.password }); toast('รีเซ็ตรหัสผ่านแล้ว', 'success'); },
      });
      if (b.dataset.act === 'del') {
        const r = await confirmDialog({ title: `ลบบัญชี ${u.role === 'admin' ? '@' : ''}${u.username} (${u.display_name || ''})?`, message: 'ผู้ใช้นี้จะเข้าสู่ระบบไม่ได้อีก และกู้คืนไม่ได้', confirmText: 'ลบบัญชี' });
        if (r) {
          try { await API.call('user.delete', { id: u.id }); toast('ลบบัญชีแล้ว', 'success'); } catch (err) { toast(err.message, 'error'); }
          refreshUsers();
        }
      }
    };
  }

  /* ---------- router ---------- */
  const VIEWS = { '': viewDashboard, grades: viewGrades, topics: viewTopics, videos: viewVideos, docs: viewDocs, users: viewUsers };
  const TITLES = { '': 'แดชบอร์ด', grades: 'ระดับชั้น', topics: 'เรื่อง', videos: 'คลิป', docs: 'เอกสาร', users: 'ผู้ใช้' };
  const currentRoute = () => { const r = location.hash.replace(/^#\/?/, '').split('/')[0]; return VIEWS[r] ? r : ''; };
  let lastRoute = null;
  function render() {
    const r = currentRoute();
    view.onclick = null;
    setActiveNav(r || 'dashboard');
    document.title = TITLES[r] + ' · Admin · คณิตศาสตร์ By ครูทรงสิทธิ์ SS';
    VIEWS[r]();
    if (lastRoute !== r) window.scrollTo(0, 0);
    lastRoute = r;
  }

  view.innerHTML = skeleton('row', 5);
  Store.load({ fresh: true })
    .then(() => { render(); window.addEventListener('hashchange', render); })
    .catch(err => {
      view.innerHTML = `<div class="glass section empty"><span class="big">😵</span>${esc(err.message)}<p style="margin-top:14px"><button class="btn" onclick="location.reload()">ลองใหม่</button></p></div>`;
      toast(err.message, 'error');
    });
}

/* =============================================================
   เริ่มทำงานตามหน้า
   ============================================================= */
document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  if (page === 'login') initLogin();
  else if (page === 'student') initStudent();
  else if (page === 'admin') initAdmin();
});
