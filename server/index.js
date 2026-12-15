// Aceros Gamboa — plataforma industrial y arquitectónica (standalone).
// Node + Express + PostgreSQL (esquema aceros_gamboa) o memoria demo local.
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { createStore } = require('./store');
const { QUOTE_STATUSES } = require('./seed');

const app = express();
const store = createStore();

const WHATSAPP = '50768535726';
const EMAIL = 'Acerosgamboa@gmail.com';
// Contraseña del panel: definir ADMIN_PASSWORD en el entorno (Render).
// El valor por defecto es SOLO de demostración y debe cambiarse antes de uso real.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'gamboa-demo-2026';
const ADMIN_SECRET = process.env.ADMIN_SECRET || ADMIN_PASSWORD;
const DEMO_PASSWORD = !process.env.ADMIN_PASSWORD;

app.use((req, res, next) => {
  if (!req.headers['content-length'] || req.headers['content-length'] === '0') return next();
  express.json({ limit: '3mb' })(req, res, next);
});
app.use(express.static(path.join(__dirname, '..', 'public')));

const clean = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const cleanList = (v, max = 20) =>
  (Array.isArray(v) ? v : []).map((x) => clean(x, 120)).filter(Boolean).slice(0, max);

// ---------- Salud ----------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'aceros-gamboa', storage: store.mode, demoPassword: DEMO_PASSWORD });
});
app.get('/api/health/ready', async (req, res) => {
  try {
    await store.ready();
    res.json({ ok: true, db: store.mode === 'postgres' ? 'up' : 'memory' });
  } catch (err) {
    res.status(503).json({ ok: false, error: 'Base de datos no disponible' });
  }
});

// ---------- Catálogo público ----------
app.get('/api/site', async (req, res) => {
  try {
    const content = await store.listContent();
    const active = content.filter((r) => r.active);
    res.json({
      materials: active.filter((r) => r.kind === 'material'),
      services: active.filter((r) => r.kind === 'service'),
      projects: active.filter((r) => r.kind === 'project'),
      contact: { whatsapp: WHATSAPP, email: EMAIL, instagram: 'acerosgamboa' },
    });
  } catch (err) {
    res.status(500).json({ error: 'No se pudo cargar el catálogo' });
  }
});

// ---------- Cotizaciones ----------
function makeFolio() {
  const year = new Date().getFullYear();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `AG-${year}-${rand}`;
}

app.post('/api/quotes', async (req, res) => {
  const b = req.body || {};
  const quote = {
    name: clean(b.name, 120),
    company: clean(b.company, 160),
    phone: clean(b.phone, 40),
    whatsapp: clean(b.whatsapp, 40),
    email: clean(b.email, 160),
    clientType: clean(b.clientType, 60),
    materials: cleanList(b.materials, 12),
    projectType: clean(b.projectType, 120),
    dimensions: clean(b.dimensions, 200),
    thickness: clean(b.thickness, 80),
    quantity: clean(b.quantity, 80),
    finish: clean(b.finish, 120),
    location: clean(b.location, 160),
    deliveryDate: clean(b.deliveryDate, 40),
    budget: clean(b.budget, 80),
    description: clean(b.description, 2000),
    // Solo metadatos de adjuntos (nombre/tamaño/tipo); el archivo se comparte
    // por WhatsApp o correo hasta configurar almacenamiento de documentos.
    attachments: (Array.isArray(b.attachments) ? b.attachments : []).slice(0, 10).map((a) => ({
      name: clean(a && a.name, 180), size: Number(a && a.size) || 0, type: clean(a && a.type, 80),
    })).filter((a) => a.name),
  };
  if (!quote.name || (!quote.phone && !quote.whatsapp && !quote.email)) {
    return res.status(400).json({ error: 'Indica tu nombre y al menos un medio de contacto (teléfono, WhatsApp o correo).' });
  }
  if (quote.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(quote.email)) {
    return res.status(400).json({ error: 'El correo electrónico no parece válido.' });
  }
  if (!quote.materials.length && !quote.description) {
    return res.status(400).json({ error: 'Selecciona al menos un material o describe tu proyecto.' });
  }
  try {
    let saved = null;
    for (let attempt = 0; attempt < 5 && !saved; attempt++) {
      try {
        saved = await store.createQuote({
          folio: makeFolio(), status: 'Nueva solicitud', assignee: '', notes: '', amount: null, ...quote,
        });
      } catch (err) {
        if (!/unique|duplicate/i.test(String(err.message))) throw err;
      }
    }
    if (!saved) return res.status(500).json({ error: 'No se pudo generar el folio, intenta de nuevo.' });
    const lines = [
      `Hola Aceros Gamboa, quiero cotizar. Folio: ${saved.folio}`,
      `Nombre: ${quote.name}${quote.company ? ` (${quote.company})` : ''}`,
      quote.materials.length ? `Materiales: ${quote.materials.join(', ')}` : '',
      quote.projectType ? `Proyecto: ${quote.projectType}` : '',
      quote.dimensions ? `Dimensiones: ${quote.dimensions}` : '',
      quote.description ? `Detalle: ${quote.description}` : '',
      quote.attachments.length ? `Adjuntos a compartir: ${quote.attachments.map((a) => a.name).join(', ')}` : '',
    ].filter(Boolean).join('\n');
    res.status(201).json({
      ok: true, folio: saved.folio, status: saved.status,
      whatsappUrl: `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(lines)}`,
      mailtoUrl: `mailto:${EMAIL}?subject=${encodeURIComponent('Cotización ' + saved.folio)}&body=${encodeURIComponent(lines)}`,
      message: 'Solicitud registrada. La cotización definitiva la revisa y autoriza el equipo comercial; no se generan precios automáticos.',
    });
  } catch (err) {
    res.status(500).json({ error: 'No se pudo registrar la solicitud' });
  }
});

// ---------- Asistente orientativo (solo catálogo, sin inventar) ----------
app.post('/api/assistant', async (req, res) => {
  const message = clean((req.body || {}).message, 600).toLowerCase();
  if (!message) return res.status(400).json({ error: 'Escribe tu pregunta.' });
  try {
    const content = (await store.listContent()).filter((r) => r.active);
    const materials = content.filter((r) => r.kind === 'material');
    const services = content.filter((r) => r.kind === 'service');
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const q = norm(message);
    const hits = [...materials, ...services].filter((r) =>
      norm(r.title).split(/\s+/).some((w) => w.length > 3 && q.includes(w)) ||
      (r.tags || []).some((t) => q.includes(norm(t))));
    let answer;
    if (/precio|cuesta|costo|cuanto vale/.test(q)) {
      answer = 'No manejamos precios automáticos: cada proyecto se cotiza a medida y sin compromiso. Cuéntanos material, medidas y ubicación en el formulario de cotización o por WhatsApp al +507 6853-5726 y el equipo comercial te responde con la cotización revisada.';
    } else if (/diferencia|versus| vs |mejor/.test(q) && hits.length >= 2) {
      answer = hits.slice(0, 3).map((r) => `${r.title}: ${r.description}`).join('\n\n') +
        '\n\nSi me dices el tipo de proyecto (cocina, barandal, fachada, estructura…), te oriento sobre cuál conviene.';
    } else if (hits.length) {
      const r = hits[0];
      answer = `${r.title}${r.subtitle ? ' — ' + r.subtitle : ''}. ${r.description}` +
        (r.items && r.items.length ? `\n\nIncluye: ${r.items.join(', ')}.` : '') +
        '\n\n¿Quieres cotizarlo? Usa el formulario de cotización y te generamos un folio sin compromiso.';
    } else if (/cotiz|presupuesto|pedido/.test(q)) {
      answer = 'Para cotizar, completa el formulario de esta página: nombre, contacto, materiales, tipo de proyecto y medidas. Recibirás un folio único y podrás enviar el resumen por WhatsApp (+507 6853-5726) o correo. La cotización es sin compromiso.';
    } else if (/donde|ubicaci|direccion|panama/.test(q)) {
      answer = 'Estamos en Pueblo Nuevo, Ciudad de Panamá, Panamá. Escríbenos por WhatsApp al +507 6853-5726 o a Acerosgamboa@gmail.com y coordinamos tu proyecto.';
    } else {
      answer = `Trabajamos ${materials.map((m) => m.title.toLowerCase()).join(', ')} y servicios como ${services.slice(0, 5).map((s) => s.title.toLowerCase()).join(', ')}. Pregúntame por un material o un tipo de proyecto y te oriento; para precios, la cotización es a medida y sin compromiso.`;
    }
    res.json({ ok: true, answer });
  } catch (err) {
    res.status(500).json({ error: 'El asistente no está disponible en este momento' });
  }
});

// ---------- Panel administrativo ----------
function signToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + 8 * 60 * 60 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
function validToken(token) {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); }
  catch { return false; }
}
function requireAdmin(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!validToken(token)) return res.status(401).json({ error: 'Sesión no válida. Inicia sesión en el panel.' });
  next();
}

app.post('/api/admin/login', (req, res) => {
  const password = String((req.body || {}).password || '');
  const a = Buffer.from(password); const b = Buffer.from(ADMIN_PASSWORD);
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) return res.status(401).json({ error: 'Contraseña incorrecta.' });
  res.json({ ok: true, token: signToken(), demoPassword: DEMO_PASSWORD });
});

app.get('/api/admin/quotes', requireAdmin, async (req, res) => {
  const quotes = await store.listQuotes();
  const byStatus = {};
  for (const s of QUOTE_STATUSES) byStatus[s] = 0;
  for (const q of quotes) if (byStatus[q.status] !== undefined) byStatus[q.status]++;
  res.json({ quotes, statuses: QUOTE_STATUSES, dashboard: { total: quotes.length, byStatus } });
});

app.patch('/api/admin/quotes/:id', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const patch = {};
  if (b.status !== undefined) {
    if (!QUOTE_STATUSES.includes(b.status)) return res.status(400).json({ error: 'Estado no válido.' });
    patch.status = b.status;
  }
  if (b.assignee !== undefined) patch.assignee = clean(b.assignee, 120);
  if (b.notes !== undefined) patch.notes = clean(b.notes, 2000);
  if (b.amount !== undefined) {
    patch.amount = b.amount === null || b.amount === '' ? null : Number(b.amount);
    if (patch.amount !== null && (!Number.isFinite(patch.amount) || patch.amount < 0)) {
      return res.status(400).json({ error: 'Monto no válido.' });
    }
  }
  const updated = await store.updateQuote(req.params.id, patch);
  if (!updated) return res.status(404).json({ error: 'Cotización no encontrada.' });
  res.json({ ok: true, quote: updated });
});

app.get('/api/admin/export.csv', requireAdmin, async (req, res) => {
  const quotes = await store.listQuotes();
  const cols = ['folio', 'createdAt', 'status', 'assignee', 'amount', 'name', 'company', 'phone',
    'whatsapp', 'email', 'clientType', 'materials', 'projectType', 'dimensions', 'thickness',
    'quantity', 'finish', 'location', 'deliveryDate', 'budget', 'description', 'notes'];
  const esc = (v) => `"${String(Array.isArray(v) ? v.join('; ') : v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...quotes.map((q) => cols.map((c) => esc(q[c])).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cotizaciones-aceros-gamboa.csv"');
  res.send('﻿' + csv);
});

app.get('/api/admin/content', requireAdmin, async (req, res) => {
  res.json({ content: await store.listContent() });
});

app.post('/api/admin/content', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const kind = clean(b.kind, 20);
  if (!['material', 'service', 'project'].includes(kind)) {
    return res.status(400).json({ error: 'Tipo de contenido no válido.' });
  }
  const title = clean(b.title, 160);
  if (!title) return res.status(400).json({ error: 'El título es obligatorio.' });
  const slug = clean(b.slug, 120).toLowerCase().replace(/[^a-z0-9-]+/g, '-') ||
    title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const data = {
    id: b.id ? Number(b.id) : undefined, kind, slug, title,
    subtitle: clean(b.subtitle, 200), description: clean(b.description, 2000),
    image: clean(b.image, 80), imageUrl: b.imageUrl ? clean(b.imageUrl, 2000000) : null,
    items: cleanList(b.items, 30), tags: cleanList(b.tags, 20),
    active: b.active !== false, demo: !!b.demo,
  };
  try {
    const saved = await store.saveContent(data);
    if (!saved) return res.status(404).json({ error: 'Elemento no encontrado.' });
    res.json({ ok: true, item: saved });
  } catch (err) {
    if (/unique|duplicate/i.test(String(err.message))) {
      return res.status(409).json({ error: 'Ya existe un elemento con ese identificador (slug).' });
    }
    res.status(500).json({ error: 'No se pudo guardar el contenido' });
  }
});

app.delete('/api/admin/content/:id', requireAdmin, async (req, res) => {
  const deleted = await store.deleteContent(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Elemento no encontrado.' });
  res.json({ ok: true });
});

// Subida de fotografía: se guarda como data URL en la base (límite ~1.4 MB).
app.post('/api/admin/upload-image', requireAdmin, (req, res) => {
  const dataUrl = String((req.body || {}).dataUrl || '');
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl)) {
    return res.status(400).json({ error: 'Formato de imagen no válido (JPEG, PNG o WebP).' });
  }
  if (dataUrl.length > 1900000) {
    return res.status(413).json({ error: 'La imagen es demasiado grande; usa una de menos de ~1.4 MB.' });
  }
  res.json({ ok: true, imageUrl: dataUrl });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Aceros Gamboa escuchando en puerto ${port} (storage: ${store.mode})`));
}

module.exports = app;
