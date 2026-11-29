const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

let db;

function abrir(caminho = config.dbPath) {
  if (caminho !== ':memory:') fs.mkdirSync(path.dirname(caminho), { recursive: true });
  db = new DatabaseSync(caminho);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS servicos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'Sobrancelhas',
      duracao_min INTEGER NOT NULL,
      preco REAL NOT NULL,
      ativo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telefone TEXT NOT NULL UNIQUE,
      nome TEXT,
      criado_em INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agendamentos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_id INTEGER NOT NULL REFERENCES clientes(id),
      servico_id INTEGER NOT NULL REFERENCES servicos(id),
      inicio INTEGER NOT NULL,          -- epoch ms
      fim INTEGER NOT NULL,             -- epoch ms
      estado TEXT NOT NULL DEFAULT 'marcado', -- marcado | confirmado | cancelado | concluido | faltou
      origem TEXT NOT NULL DEFAULT 'whatsapp',
      notas TEXT,
      lembretes_enviados TEXT NOT NULL DEFAULT '[]',
      criado_em INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ag_inicio ON agendamentos(inicio);

    CREATE TABLE IF NOT EXISTS bloqueios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inicio INTEGER NOT NULL,
      fim INTEGER NOT NULL,
      motivo TEXT
    );

    CREATE TABLE IF NOT EXISTS conversas (
      telefone TEXT PRIMARY KEY,
      estado TEXT NOT NULL DEFAULT 'inicio',
      dados TEXT NOT NULL DEFAULT '{}',
      humano_ate INTEGER NOT NULL DEFAULT 0,
      atualizado_em INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mensagens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telefone TEXT NOT NULL,
      direcao TEXT NOT NULL,            -- entrada | saida
      texto TEXT NOT NULL,
      criado_em INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_msg_tel ON mensagens(telefone, id);
  `);

  // Migrações
  const colunas = db.prepare('PRAGMA table_info(agendamentos)').all().map((c) => c.name);
  if (!colunas.includes('token')) db.exec('ALTER TABLE agendamentos ADD COLUMN token TEXT');
  if (!colunas.includes('confirmacao_enviada')) db.exec('ALTER TABLE agendamentos ADD COLUMN confirmacao_enviada INTEGER NOT NULL DEFAULT 1');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_ag_token ON agendamentos(token)');

  const { n } = db.prepare('SELECT COUNT(*) AS n FROM servicos').get();
  if (n === 0) {
    const ins = db.prepare('INSERT INTO servicos (nome, categoria, duracao_min, preco) VALUES (?, ?, ?, ?)');
    [
      ['Design de sobrancelhas', 'Sobrancelhas', 30, 12],
      ['Design + henna', 'Sobrancelhas', 45, 18],
      ['Brow lamination', 'Sobrancelhas', 60, 35],
      ['Micropigmentação de sobrancelhas', 'Sobrancelhas', 120, 180],
      ['Lifting de pestanas', 'Pestanas', 60, 35],
      ['Extensão de pestanas fio a fio', 'Pestanas', 120, 55],
      ['Extensão volume russo', 'Pestanas', 150, 70],
      ['Manutenção de extensão', 'Pestanas', 60, 30],
    ].forEach((s) => ins.run(...s));
  }
  return db;
}

function get() {
  if (!db) abrir();
  return db;
}

module.exports = { abrir, get };
