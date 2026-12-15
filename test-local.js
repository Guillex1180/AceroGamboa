// Pruebas locales sin base de datos (memoria demo): endpoints, folio y panel.
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'clave-de-prueba-local';
const assert = require('assert');
const app = require('./server/index');

async function main() {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let checks = 0;
  const ok = (cond, label) => { assert(cond, label); checks++; console.log('✓', label); };
  try {
    let res = await fetch(`${base}/api/health`);
    let data = await res.json();
    ok(res.ok && data.ok && data.service === 'aceros-gamboa', 'health ok');

    res = await fetch(`${base}/api/health/ready`);
    data = await res.json();
    ok(res.ok && data.ok, 'health/ready ok');

    res = await fetch(`${base}/api/site`);
    data = await res.json();
    ok(data.materials.length === 6, 'catálogo: 6 materiales');
    ok(data.services.length >= 15, 'catálogo: servicios');
    ok(data.projects.length >= 10, 'catálogo: proyectos');
    ok(data.contact.whatsapp === '50768535726', 'contacto WhatsApp real');
    ok(data.materials.some((m) => m.slug === 'acero-inoxidable'), 'material acero inoxidable');

    res = await fetch(`${base}/`);
    const html = await res.text();
    ok(res.ok && html.includes('Transformamos materiales'), 'página principal sirve HTML');
    ok(html.includes('50768535726'), 'página incluye WhatsApp real');

    // Cotización válida con folio único
    const quoteBody = {
      name: 'Cliente Prueba', company: 'Empresa Demo', whatsapp: '50760000000',
      email: 'cliente@ejemplo.com', clientType: 'Empresa',
      materials: ['Acero inoxidable', 'Vidrio'], projectType: 'Servibar',
      dimensions: '3.20 × 0.90 m', thickness: '1.5 mm', quantity: '1',
      finish: 'Satinado', location: 'Ciudad de Panamá',
      description: 'Servibar a medida para restaurante',
      attachments: [{ name: 'plano.pdf', size: 12345, type: 'application/pdf' }],
    };
    res = await fetch(`${base}/api/quotes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quoteBody),
    });
    data = await res.json();
    ok(res.status === 201 && /^AG-\d{4}-[0-9A-F]{6}$/.test(data.folio), `cotización con folio ${data.folio}`);
    ok(data.whatsappUrl.startsWith('https://wa.me/50768535726'), 'enlace WhatsApp de la cotización');
    ok(data.mailtoUrl.startsWith('mailto:Acerosgamboa@gmail.com'), 'enlace correo de la cotización');
    const folio1 = data.folio;

    res = await fetch(`${base}/api/quotes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quoteBody),
    });
    data = await res.json();
    ok(data.folio && data.folio !== folio1, 'folios únicos entre solicitudes');

    // Validaciones
    res = await fetch(`${base}/api/quotes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ materials: ['Vidrio'] }),
    });
    ok(res.status === 400, 'cotización sin nombre/contacto rechazada');

    // Asistente
    res = await fetch(`${base}/api/assistant`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '¿Cuánto cuesta un barandal de acero inoxidable?' }),
    });
    data = await res.json();
    ok(res.ok && /sin compromiso|no manejamos precios/i.test(data.answer), 'asistente no inventa precios');

    res = await fetch(`${base}/api/assistant`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'diferencia entre acero inoxidable y galvanizado' }),
    });
    data = await res.json();
    ok(/inoxidable/i.test(data.answer) && /galvanizado/i.test(data.answer), 'asistente compara materiales');

    // Panel: sin sesión y con contraseña incorrecta
    res = await fetch(`${base}/api/admin/quotes`);
    ok(res.status === 401, 'panel sin sesión rechazado');
    res = await fetch(`${base}/api/admin/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'incorrecta' }),
    });
    ok(res.status === 401, 'login con contraseña incorrecta rechazado');

    res = await fetch(`${base}/api/admin/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
    });
    data = await res.json();
    ok(res.ok && data.token, 'login del panel correcto');
    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${data.token}` };

    res = await fetch(`${base}/api/admin/quotes`, { headers: auth });
    data = await res.json();
    ok(data.quotes.length === 2 && data.dashboard.total === 2, 'panel lista cotizaciones y dashboard');
    ok(data.statuses.length === 9, 'panel: 9 estados de cotización');
    const quoteId = data.quotes[0].id;

    res = await fetch(`${base}/api/admin/quotes/${quoteId}`, {
      method: 'PATCH', headers: auth,
      body: JSON.stringify({ status: 'En revisión', assignee: 'Ventas Panamá', amount: 1500, notes: 'Llamar lunes' }),
    });
    data = await res.json();
    ok(res.ok && data.quote.status === 'En revisión' && data.quote.amount === 1500, 'panel actualiza estado/asignación/monto');

    res = await fetch(`${base}/api/admin/quotes/${quoteId}`, {
      method: 'PATCH', headers: auth, body: JSON.stringify({ status: 'Estado inventado' }),
    });
    ok(res.status === 400, 'estado de cotización inválido rechazado');

    res = await fetch(`${base}/api/admin/export.csv`, { headers: auth });
    const csv = await res.text();
    ok(res.ok && csv.includes(folio1) && csv.includes('Cliente Prueba'), 'exportación CSV con cotizaciones');

    // Edición de catálogo
    res = await fetch(`${base}/api/admin/content`, {
      method: 'POST', headers: auth,
      body: JSON.stringify({ kind: 'project', title: 'Proyecto de prueba', description: 'Demo', tags: ['Comercial'], items: ['Acero inoxidable'] }),
    });
    data = await res.json();
    ok(res.ok && data.item.slug === 'proyecto-de-prueba', 'panel crea contenido');
    const newId = data.item.id;

    res = await fetch(`${base}/api/site`);
    data = await res.json();
    ok(data.projects.some((p) => p.id === newId), 'contenido nuevo visible en la página');

    res = await fetch(`${base}/api/admin/content/${newId}`, { method: 'DELETE', headers: auth });
    ok(res.ok, 'panel elimina contenido');

    console.log(`\n${checks} comprobaciones OK`);
  } finally {
    server.close();
  }
}

main().catch((err) => { console.error('FALLO:', err.message); process.exit(1); });
