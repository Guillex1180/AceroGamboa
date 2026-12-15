'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const imgSrc = (item) => item.imageUrl || (item.image ? `img/${item.image}.jpg` : 'img/servibar.jpg');

let site = { materials: [], services: [], projects: [] };
let activeFilter = 'Todos';

// ---------- Catálogo ----------
async function loadSite() {
  try {
    const res = await fetch('/api/site');
    site = await res.json();
    renderMaterials(); renderServices(); renderFilters(); renderProjects(); renderQuoteMaterials();
  } catch {
    $('#materials-grid').innerHTML = '<p class="loading">No se pudo cargar el catálogo. Escríbenos por WhatsApp al +507 6853-5726.</p>';
  }
}

function renderMaterials() {
  $('#materials-grid').innerHTML = site.materials.map((m) => `
    <article class="card material-card">
      <img src="${esc(imgSrc(m))}" alt="${esc(m.title)} — Aceros Gamboa" loading="lazy">
      <div class="material-body">
        <h3>${esc(m.title)}</h3>
        <p class="material-sub">${esc(m.subtitle)}</p>
        <p>${esc(m.description)}</p>
        <div class="chips">${(m.items || []).map((i) => `<span class="chip">${esc(i)}</span>`).join('')}</div>
        <button class="btn btn-ghost btn-sm" data-quote-material="${esc(m.title)}">Cotizar ${esc(m.title.toLowerCase())}</button>
      </div>
    </article>`).join('');
  document.querySelectorAll('[data-quote-material]').forEach((btn) =>
    btn.addEventListener('click', () => preselectMaterial(btn.dataset.quoteMaterial)));
}

function renderServices() {
  $('#services-grid').innerHTML = site.services.map((s) => `
    <article class="card service-card"><h3>${esc(s.title)}</h3><p>${esc(s.description)}</p></article>`).join('');
}

function renderFilters() {
  const tags = ['Todos', ...new Set(site.projects.flatMap((p) => p.tags || []))];
  $('#project-filters').innerHTML = tags.map((t) =>
    `<button class="filter-btn ${t === activeFilter ? 'active' : ''}" data-filter="${esc(t)}">${esc(t)}</button>`).join('');
  document.querySelectorAll('[data-filter]').forEach((btn) =>
    btn.addEventListener('click', () => { activeFilter = btn.dataset.filter; renderFilters(); renderProjects(); }));
}

function renderProjects() {
  const list = activeFilter === 'Todos'
    ? site.projects
    : site.projects.filter((p) => (p.tags || []).includes(activeFilter));
  $('#projects-grid').innerHTML = list.length ? list.map((p) => `
    <button class="card project-card" data-project="${p.id}">
      <img src="${esc(imgSrc(p))}" alt="${esc(p.title)}" loading="lazy">
      <div class="project-body"><h3>${esc(p.title)}</h3><span>${esc(p.subtitle)} · ${(p.tags || []).join(' · ')}</span></div>
    </button>`).join('')
    : '<p class="loading">No hay proyectos con ese filtro todavía.</p>';
  document.querySelectorAll('[data-project]').forEach((el) =>
    el.addEventListener('click', () => openProject(Number(el.dataset.project))));
}

function openProject(id) {
  const p = site.projects.find((x) => x.id === id);
  if (!p) return;
  $('#dialog-body').innerHTML = `
    <img src="${esc(imgSrc(p))}" alt="${esc(p.title)}">
    <div class="dialog-body">
      <h3>${esc(p.title)}</h3>
      <p class="material-sub">${esc(p.subtitle)}</p>
      <p>${esc(p.description)}</p>
      <div class="chips">${(p.items || []).map((i) => `<span class="chip">${esc(i)}</span>`).join('')}</div>
      <button class="btn btn-copper" id="dialog-quote">Cotizar un proyecto similar</button>
    </div>`;
  const dlg = $('#project-dialog');
  if (!dlg.open) dlg.showModal();
  $('#dialog-quote').addEventListener('click', () => {
    dlg.close();
    const form = $('#quote-form');
    form.projectType.value = p.title;
    form.description.value = `Quiero cotizar un proyecto similar a: ${p.title}. `;
    document.getElementById('cotizar').scrollIntoView({ behavior: 'smooth' });
  });
}
$('#dialog-close').addEventListener('click', () => $('#project-dialog').close());

// ---------- Cotización ----------
function renderQuoteMaterials() {
  $('#quote-materials').innerHTML = site.materials.map((m) =>
    `<label><input type="checkbox" name="materials" value="${esc(m.title)}"> ${esc(m.title)}</label>`).join('') +
    '<label><input type="checkbox" name="materials" value="Combinación de materiales"> Combinación de materiales</label>';
}
function preselectMaterial(title) {
  document.querySelectorAll('input[name="materials"]').forEach((c) => { if (c.value === title) c.checked = true; });
  document.getElementById('cotizar').scrollIntoView({ behavior: 'smooth' });
}

$('#quote-files').addEventListener('change', (e) => {
  const files = [...e.target.files];
  $('#quote-files-note').textContent = files.length
    ? `Adjuntos registrados: ${files.map((f) => f.name).join(', ')}. Compártelos por WhatsApp o correo al enviar el resumen.`
    : '';
});

$('#quote-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form).entries());
  data.materials = [...form.querySelectorAll('input[name="materials"]:checked')].map((c) => c.value);
  data.attachments = [...$('#quote-files').files].map((f) => ({ name: f.name, size: f.size, type: f.type }));
  const box = $('#quote-result');
  box.classList.remove('hidden');
  box.innerHTML = 'Registrando tu solicitud…';
  try {
    const res = await fetch('/api/quotes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'No se pudo registrar la solicitud.');
    box.innerHTML = `<strong>¡Solicitud registrada! Tu folio es ${esc(out.folio)}</strong>
      <p>${esc(out.message)}</p>
      <a class="btn btn-whatsapp" href="${esc(out.whatsappUrl)}" target="_blank" rel="noopener">Enviar resumen por WhatsApp</a>
      <a class="btn btn-ghost" href="${esc(out.mailtoUrl)}">Enviar por correo</a>`;
    form.reset();
    $('#quote-files-note').textContent = '';
  } catch (err) {
    box.innerHTML = `<strong>No se pudo registrar:</strong> ${esc(err.message)}
      También puedes escribirnos directo por <a href="https://wa.me/50768535726" target="_blank" rel="noopener">WhatsApp</a>.`;
  }
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

// ---------- Calculadora ----------
function calc() {
  const density = Number($('#calc-material').value);
  const materialName = $('#calc-material').selectedOptions[0].textContent;
  const kind = $('#calc-kind').value;
  const qty = Math.max(1, Number($('#calc-qty').value) || 1);
  $('#calc-sheet-fields').classList.toggle('hidden', kind !== 'sheet');
  $('#calc-tube-fields').classList.toggle('hidden', kind !== 'tube');
  let text = '', summary = '';
  if (kind === 'sheet') {
    const L = Number($('#calc-length').value) || 0, W = Number($('#calc-width').value) || 0;
    const t = Number($('#calc-thickness').value) || 0;
    const area = L * W, weight = area * t * density, volume = area * t / 1000;
    text = `Superficie por lámina: <strong>${area.toFixed(2)} m²</strong> · Peso estimado por lámina:
      <strong>${weight.toFixed(2)} kg</strong> · Volumen: <strong>${volume.toFixed(4)} m³</strong><br>
      Total ${qty} pieza(s): <strong>${(area * qty).toFixed(2)} m²</strong> ·
      <strong>${(weight * qty).toFixed(2)} kg</strong> estimados.`;
    summary = `Cálculo: ${qty} lámina(s) de ${materialName} ${L}×${W} m, espesor ${t} mm ≈ ${(weight * qty).toFixed(2)} kg.`;
  } else {
    const D = Number($('#calc-diameter').value) || 0, wall = Number($('#calc-wall').value) || 0;
    const L = Number($('#calc-tube-length').value) || 0;
    const inner = Math.max(0, D - 2 * wall);
    const areaMm2 = Math.PI / 4 * (D * D - inner * inner);
    const weight = areaMm2 * L * density / 1000;
    text = `Sección del tubo: <strong>${areaMm2.toFixed(1)} mm²</strong> · Peso estimado por tubo:
      <strong>${weight.toFixed(2)} kg</strong> (${(weight / (L || 1)).toFixed(2)} kg/m)<br>
      Total ${qty} pieza(s): <strong>${(L * qty).toFixed(2)} m</strong> ·
      <strong>${(weight * qty).toFixed(2)} kg</strong> estimados.`;
    summary = `Cálculo: ${qty} tubo(s) de ${materialName} Ø${D} mm, pared ${wall} mm, largo ${L} m ≈ ${(weight * qty).toFixed(2)} kg.`;
  }
  $('#calc-result').innerHTML = text +
    '<br><small>Estimado de planificación con densidades estándar; no es una cotización.</small>';
  return summary;
}
['calc-material', 'calc-kind', 'calc-length', 'calc-width', 'calc-thickness',
 'calc-diameter', 'calc-wall', 'calc-tube-length', 'calc-qty']
  .forEach((id) => document.getElementById(id).addEventListener('input', calc));
$('#calc-to-quote').addEventListener('click', () => {
  const form = $('#quote-form');
  const materialName = $('#calc-material').selectedOptions[0].textContent.replace(' (aprox.)', '');
  preselectMaterial(materialName);
  form.description.value = (form.description.value ? form.description.value + '\n' : '') + calc();
});
calc();

// ---------- Asistente ----------
$('#assistant-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#assistant-input');
  const message = input.value.trim();
  if (!message) return;
  const log = $('#assistant-log');
  log.insertAdjacentHTML('beforeend', `<div class="msg msg-user">${esc(message)}</div>`);
  input.value = '';
  log.scrollTop = log.scrollHeight;
  try {
    const res = await fetch('/api/assistant', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }),
    });
    const out = await res.json();
    log.insertAdjacentHTML('beforeend',
      `<div class="msg msg-bot">${esc(out.answer || out.error || 'Sin respuesta.')}</div>`);
  } catch {
    log.insertAdjacentHTML('beforeend',
      '<div class="msg msg-bot">No pude responder ahora. Escríbenos por WhatsApp al +507 6853-5726.</div>');
  }
  log.scrollTop = log.scrollHeight;
});

// ---------- Panel administrativo ----------
let adminToken = sessionStorage.getItem('ag-admin-token') || '';
let adminStatuses = [];
let adminContent = [];
let pendingImageUrl = null;

async function adminFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, ...(options.headers || {}) },
  });
  if (res.status === 401) { logoutAdmin(); throw new Error('Sesión vencida, inicia sesión de nuevo.'); }
  return res;
}

$('#admin-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = $('#admin-password').value;
  const res = await fetch('/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
  });
  const out = await res.json();
  if (!res.ok) { $('#admin-login-error').textContent = out.error || 'No se pudo entrar.'; return; }
  adminToken = out.token;
  sessionStorage.setItem('ag-admin-token', adminToken);
  $('#admin-login-error').textContent = out.demoPassword
    ? 'Aviso: estás usando la contraseña de demostración. Define ADMIN_PASSWORD en el servidor antes del uso real.' : '';
  showAdmin();
});

function logoutAdmin() {
  adminToken = '';
  sessionStorage.removeItem('ag-admin-token');
  $('#admin-panel').classList.add('hidden');
  $('#admin-login-box').classList.remove('hidden');
}
$('#admin-logout').addEventListener('click', logoutAdmin);

async function showAdmin() {
  $('#admin-login-box').classList.add('hidden');
  $('#admin-panel').classList.remove('hidden');
  await Promise.all([loadAdminQuotes(), loadAdminContent()]);
}

async function loadAdminQuotes() {
  const res = await adminFetch('/api/admin/quotes');
  const out = await res.json();
  adminStatuses = out.statuses;
  $('#admin-stats').innerHTML =
    `<span class="stat-chip">Total <strong>${out.dashboard.total}</strong></span>` +
    Object.entries(out.dashboard.byStatus).filter(([, n]) => n > 0)
      .map(([s, n]) => `<span class="stat-chip">${esc(s)} <strong>${n}</strong></span>`).join('');
  $('#admin-quotes').innerHTML = out.quotes.length ? out.quotes.map((q) => `
    <article class="card admin-quote" data-quote="${q.id}">
      <div class="admin-quote-head">
        <strong>${esc(q.folio)} · ${esc(q.name)}${q.company ? ' (' + esc(q.company) + ')' : ''}</strong>
        <span>${new Date(q.createdAt).toLocaleString('es-PA')}</span>
      </div>
      <p>${esc([q.projectType, (q.materials || []).join(', '), q.dimensions, q.location].filter(Boolean).join(' · '))}</p>
      ${q.description ? `<p>${esc(q.description)}</p>` : ''}
      <p class="form-note">${esc([q.phone, q.whatsapp, q.email, q.clientType,
        q.attachments && q.attachments.length ? 'Adjuntos: ' + q.attachments.map((a) => a.name).join(', ') : '']
        .filter(Boolean).join(' · '))}</p>
      <div class="admin-quote-grid">
        <label>Estado<select data-field="status">
          ${adminStatuses.map((s) => `<option ${s === q.status ? 'selected' : ''}>${esc(s)}</option>`).join('')}
        </select></label>
        <label>Vendedor asignado<input data-field="assignee" value="${esc(q.assignee || '')}"></label>
        <label>Monto cotizado (USD)<input data-field="amount" type="number" min="0" step="0.01"
          value="${q.amount ?? ''}" placeholder="Sin monto aún"></label>
        <label>Notas internas<input data-field="notes" value="${esc(q.notes || '')}"></label>
      </div>
      <div class="admin-actions" style="margin-top:.8rem">
        <button class="btn btn-copper btn-sm" data-save-quote>Guardar cambios</button>
        <span class="form-note" data-quote-msg></span>
      </div>
    </article>`).join('')
    : '<p class="loading">Aún no hay solicitudes de cotización.</p>';
  document.querySelectorAll('[data-quote]').forEach((card) => {
    card.querySelector('[data-save-quote]').addEventListener('click', async () => {
      const patch = {};
      card.querySelectorAll('[data-field]').forEach((f) => { patch[f.dataset.field] = f.value; });
      const res = await adminFetch(`/api/admin/quotes/${card.dataset.quote}`, {
        method: 'PATCH', body: JSON.stringify(patch),
      });
      const out2 = await res.json();
      card.querySelector('[data-quote-msg]').textContent = res.ok
        ? 'Guardado ✓' : (out2.error || 'No se pudo guardar.');
      if (res.ok) loadAdminQuotes();
    });
  });
}

$('#admin-export').addEventListener('click', async () => {
  const res = await adminFetch('/api/admin/export.csv');
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'cotizaciones-aceros-gamboa.csv';
  a.click();
  URL.revokeObjectURL(a.href);
});

async function loadAdminContent() {
  const res = await adminFetch('/api/admin/content');
  const out = await res.json();
  adminContent = out.content;
  const kindName = { material: 'Material', service: 'Servicio', project: 'Proyecto' };
  $('#admin-content').innerHTML = adminContent.map((item) => `
    <div class="admin-content-row">
      <div><strong>${esc(item.title)}</strong>
        <small>${kindName[item.kind]} · ${item.active ? 'Activo' : 'Oculto'}${item.demo ? ' · Demostración editable' : ''}</small></div>
      <div class="admin-actions">
        <button class="btn btn-ghost btn-sm" data-edit-content="${item.id}">Editar</button>
        <button class="btn btn-ghost btn-sm btn-danger" data-delete-content="${item.id}">Eliminar</button>
      </div>
    </div>`).join('');
  document.querySelectorAll('[data-edit-content]').forEach((b) =>
    b.addEventListener('click', () => openContentForm(adminContent.find((i) => i.id === Number(b.dataset.editContent)))));
  document.querySelectorAll('[data-delete-content]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('¿Eliminar este elemento del catálogo?')) return;
      await adminFetch(`/api/admin/content/${b.dataset.deleteContent}`, { method: 'DELETE' });
      await loadAdminContent(); loadSite();
    }));
}

function openContentForm(item) {
  const form = $('#admin-content-form');
  form.classList.remove('hidden');
  pendingImageUrl = item ? item.imageUrl : null;
  $('#admin-content-form-title').textContent = item ? `Editar: ${item.title}` : 'Nuevo elemento';
  form.id.value = item ? item.id : '';
  form.kind.value = item ? item.kind : 'project';
  form.title.value = item ? item.title : '';
  form.subtitle.value = item ? item.subtitle : '';
  form.image.value = item ? item.image : '';
  form.description.value = item ? item.description : '';
  form.items.value = item ? (item.items || []).join('\n') : '';
  form.tags.value = item ? (item.tags || []).join('\n') : '';
  form.active.checked = item ? item.active : true;
  $('#admin-image-file').value = '';
  $('#admin-content-error').textContent = '';
  form.scrollIntoView({ behavior: 'smooth' });
}
$('#admin-new-content').addEventListener('click', () => openContentForm(null));
$('#admin-content-cancel').addEventListener('click', () => $('#admin-content-form').classList.add('hidden'));

$('#admin-image-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    const res = await adminFetch('/api/admin/upload-image', {
      method: 'POST', body: JSON.stringify({ dataUrl: reader.result, name: file.name }),
    });
    const out = await res.json();
    if (res.ok) {
      pendingImageUrl = out.imageUrl;
      $('#admin-content-error').textContent = 'Fotografía cargada; se aplicará al guardar.';
    } else {
      $('#admin-content-error').textContent = out.error || 'No se pudo subir la imagen.';
    }
  };
  reader.readAsDataURL(file);
});

$('#admin-content-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = {
    id: form.id.value ? Number(form.id.value) : undefined,
    kind: form.kind.value, title: form.title.value, subtitle: form.subtitle.value,
    image: form.image.value, imageUrl: pendingImageUrl, description: form.description.value,
    items: form.items.value.split('\n').map((s) => s.trim()).filter(Boolean),
    tags: form.tags.value.split('\n').map((s) => s.trim()).filter(Boolean),
    active: form.active.checked,
  };
  const existing = adminContent.find((i) => i.id === data.id);
  if (existing) { data.slug = existing.slug; data.demo = existing.demo; }
  const res = await adminFetch('/api/admin/content', { method: 'POST', body: JSON.stringify(data) });
  const out = await res.json();
  if (!res.ok) { $('#admin-content-error').textContent = out.error || 'No se pudo guardar.'; return; }
  form.classList.add('hidden');
  await loadAdminContent(); loadSite();
});

loadSite();
if (adminToken) showAdmin().catch(() => logoutAdmin());
