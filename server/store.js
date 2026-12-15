// Almacén de datos: PostgreSQL (esquema propio aceros_gamboa) si hay
// DATABASE_URL; si no, memoria local para demostración/pruebas.
const { materials, services, projects } = require('./seed');

const SCHEMA = 'aceros_gamboa';

function seedContent() {
  const rows = [];
  let sort = 0;
  for (const [kind, list] of [['material', materials], ['service', services], ['project', projects]]) {
    for (const item of list) {
      rows.push({
        kind, slug: item.slug, title: item.title, subtitle: item.subtitle || '',
        description: item.description || '', image: item.image || '', imageUrl: null,
        items: item.items || [], tags: item.tags || [],
        active: true, demo: !!item.demo, sort: sort++,
      });
    }
  }
  return rows;
}

class MemoryStore {
  constructor() {
    this.mode = 'memory';
    this.content = seedContent().map((r, i) => ({ id: i + 1, ...r }));
    this.nextContentId = this.content.length + 1;
    this.quotes = [];
    this.nextQuoteId = 1;
  }
  async ready() { return true; }
  async listContent() { return this.content.map((r) => ({ ...r })); }
  async saveContent(data) {
    if (data.id) {
      const row = this.content.find((r) => r.id === Number(data.id));
      if (!row) return null;
      Object.assign(row, data, { id: row.id });
      return { ...row };
    }
    const { id: _ignored, ...rest } = data;
    const row = { sort: this.content.length, active: true, demo: false, ...rest, id: this.nextContentId++ };
    this.content.push(row);
    return { ...row };
  }
  async deleteContent(id) {
    const before = this.content.length;
    this.content = this.content.filter((r) => r.id !== Number(id));
    return this.content.length < before;
  }
  async createQuote(quote) {
    const row = { id: this.nextQuoteId++, createdAt: new Date().toISOString(), ...quote };
    this.quotes.unshift(row);
    return { ...row };
  }
  async listQuotes() { return this.quotes.map((q) => ({ ...q })); }
  async updateQuote(id, patch) {
    const row = this.quotes.find((q) => q.id === Number(id));
    if (!row) return null;
    Object.assign(row, patch);
    return { ...row };
  }
}

class PgStore {
  constructor(url) {
    this.mode = 'postgres';
    const { Pool } = require('pg');
    this.pool = new Pool({
      connectionString: url,
      ssl: /render\.com|sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined,
    });
    this.initPromise = this.init();
  }
  async init() {
    await this.pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ${SCHEMA}.content (
        id SERIAL PRIMARY KEY, kind TEXT NOT NULL, slug TEXT NOT NULL,
        title TEXT NOT NULL, subtitle TEXT DEFAULT '', description TEXT DEFAULT '',
        image TEXT DEFAULT '', image_url TEXT, items JSONB DEFAULT '[]',
        tags JSONB DEFAULT '[]', active BOOLEAN DEFAULT true,
        demo BOOLEAN DEFAULT false, sort INT DEFAULT 0,
        UNIQUE(kind, slug))`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ${SCHEMA}.quotes (
        id SERIAL PRIMARY KEY, folio TEXT UNIQUE NOT NULL, data JSONB NOT NULL,
        status TEXT NOT NULL DEFAULT 'Nueva solicitud', assignee TEXT DEFAULT '',
        notes TEXT DEFAULT '', amount NUMERIC, created_at TIMESTAMPTZ DEFAULT now())`);
    const { rows } = await this.pool.query(`SELECT COUNT(*)::int AS n FROM ${SCHEMA}.content`);
    if (rows[0].n === 0) {
      for (const r of seedContent()) await this.insertContent(r);
    }
  }
  async ready() { await this.initPromise; await this.pool.query('SELECT 1'); return true; }
  rowToContent(r) {
    return {
      id: r.id, kind: r.kind, slug: r.slug, title: r.title, subtitle: r.subtitle,
      description: r.description, image: r.image, imageUrl: r.image_url,
      items: r.items || [], tags: r.tags || [], active: r.active, demo: r.demo, sort: r.sort,
    };
  }
  async insertContent(r) {
    const { rows } = await this.pool.query(
      `INSERT INTO ${SCHEMA}.content (kind,slug,title,subtitle,description,image,image_url,items,tags,active,demo,sort)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [r.kind, r.slug, r.title, r.subtitle, r.description, r.image, r.imageUrl || null,
       JSON.stringify(r.items || []), JSON.stringify(r.tags || []),
       r.active !== false, !!r.demo, r.sort || 0]);
    return this.rowToContent(rows[0]);
  }
  async listContent() {
    await this.initPromise;
    const { rows } = await this.pool.query(`SELECT * FROM ${SCHEMA}.content ORDER BY sort, id`);
    return rows.map((r) => this.rowToContent(r));
  }
  async saveContent(data) {
    await this.initPromise;
    if (data.id) {
      const { rows } = await this.pool.query(
        `UPDATE ${SCHEMA}.content SET kind=$2,slug=$3,title=$4,subtitle=$5,description=$6,
         image=$7,image_url=$8,items=$9,tags=$10,active=$11,demo=$12 WHERE id=$1 RETURNING *`,
        [data.id, data.kind, data.slug, data.title, data.subtitle || '', data.description || '',
         data.image || '', data.imageUrl || null, JSON.stringify(data.items || []),
         JSON.stringify(data.tags || []), data.active !== false, !!data.demo]);
      return rows[0] ? this.rowToContent(rows[0]) : null;
    }
    const { rows } = await this.pool.query(`SELECT COALESCE(MAX(sort),0)+1 AS s FROM ${SCHEMA}.content`);
    return this.insertContent({ ...data, sort: rows[0].s });
  }
  async deleteContent(id) {
    await this.initPromise;
    const res = await this.pool.query(`DELETE FROM ${SCHEMA}.content WHERE id=$1`, [id]);
    return res.rowCount > 0;
  }
  rowToQuote(r) {
    return {
      id: r.id, folio: r.folio, status: r.status, assignee: r.assignee || '',
      notes: r.notes || '', amount: r.amount === null ? null : Number(r.amount),
      createdAt: r.created_at, ...r.data,
    };
  }
  async createQuote(quote) {
    await this.initPromise;
    const { folio, status, assignee, notes, amount, ...data } = quote;
    const { rows } = await this.pool.query(
      `INSERT INTO ${SCHEMA}.quotes (folio,data,status,assignee,notes,amount)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [folio, JSON.stringify(data), status, assignee || '', notes || '', amount ?? null]);
    return this.rowToQuote(rows[0]);
  }
  async listQuotes() {
    await this.initPromise;
    const { rows } = await this.pool.query(`SELECT * FROM ${SCHEMA}.quotes ORDER BY created_at DESC, id DESC`);
    return rows.map((r) => this.rowToQuote(r));
  }
  async updateQuote(id, patch) {
    await this.initPromise;
    const { rows } = await this.pool.query(
      `UPDATE ${SCHEMA}.quotes SET status=COALESCE($2,status), assignee=COALESCE($3,assignee),
       notes=COALESCE($4,notes), amount=CASE WHEN $6 THEN $5 ELSE amount END
       WHERE id=$1 RETURNING *`,
      [id, patch.status ?? null, patch.assignee ?? null, patch.notes ?? null,
       patch.amount === undefined ? null : patch.amount, patch.amount !== undefined]);
    return rows[0] ? this.rowToQuote(rows[0]) : null;
  }
}

function createStore() {
  if (process.env.DATABASE_URL) return new PgStore(process.env.DATABASE_URL);
  return new MemoryStore();
}

module.exports = { createStore, MemoryStore, PgStore, SCHEMA };
