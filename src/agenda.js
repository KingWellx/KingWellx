// Regras de negócio: serviços, horários livres, marcações
const crypto = require('node:crypto');
const { get: db } = require('./db');
const config = require('./config');

const MIN = 60 * 1000;

function hm(str) {
  const [h, m] = String(str).split(':').map(Number);
  return h * 60 + (m || 0);
}

function inicioDoDia(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function emMinutos(diaTs, minutos) {
  const d = new Date(diaTs);
  d.setHours(0, 0, 0, 0);
  d.setMinutes(minutos);
  return d.getTime();
}

// ---------- Formatação ----------
const fmtPreco = (v) =>
  new Intl.NumberFormat(config.locale, { style: 'currency', currency: config.moeda }).format(v);
const fmtHora = (ts) =>
  new Date(ts).toLocaleTimeString(config.locale, { hour: '2-digit', minute: '2-digit' });
const fmtDia = (ts) =>
  new Date(ts).toLocaleDateString(config.locale, { weekday: 'long', day: '2-digit', month: '2-digit' });
const fmtDuracao = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : `${min} min`);

// ---------- Serviços ----------
function listarServicos({ incluirInativos = false } = {}) {
  const sql = `SELECT * FROM servicos ${incluirInativos ? '' : 'WHERE ativo = 1'} ORDER BY categoria DESC, id`;
  return db().prepare(sql).all();
}
const obterServico = (id) => db().prepare('SELECT * FROM servicos WHERE id = ?').get(id);

// ---------- Clientes ----------
function obterOuCriarCliente(telefone, nome) {
  let c = db().prepare('SELECT * FROM clientes WHERE telefone = ?').get(telefone);
  if (!c) {
    db().prepare('INSERT INTO clientes (telefone, nome, criado_em) VALUES (?, ?, ?)').run(telefone, nome || null, Date.now());
    c = db().prepare('SELECT * FROM clientes WHERE telefone = ?').get(telefone);
  } else if (nome && !c.nome) {
    db().prepare('UPDATE clientes SET nome = ? WHERE id = ?').run(nome, c.id);
    c.nome = nome;
  }
  return c;
}
const obterCliente = (telefone) => db().prepare('SELECT * FROM clientes WHERE telefone = ?').get(telefone);
function definirNomeCliente(telefone, nome) {
  obterOuCriarCliente(telefone);
  db().prepare('UPDATE clientes SET nome = ? WHERE telefone = ?').run(nome, telefone);
}

// ---------- Disponibilidade ----------
function ocupacoes(de, ate) {
  const ags = db()
    .prepare(`SELECT inicio, fim FROM agendamentos WHERE estado NOT IN ('cancelado') AND inicio < ? AND fim > ?`)
    .all(ate, de);
  const blq = db().prepare('SELECT inicio, fim FROM bloqueios WHERE inicio < ? AND fim > ?').all(ate, de);
  return [...ags, ...blq];
}

function diaAberto(ts) {
  return config.diasFuncionamento.includes(new Date(ts).getDay());
}

/** Horários livres (epoch ms) para um serviço num dia */
function horariosLivres(servicoId, diaTs, agora = Date.now()) {
  const servico = obterServico(servicoId);
  if (!servico || !diaAberto(diaTs)) return [];
  const dia = inicioDoDia(diaTs);
  const abre = emMinutos(dia, hm(config.abertura));
  const fecha = emMinutos(dia, hm(config.fecho));
  const pausa = config.pausaInicio && config.pausaFim
    ? { inicio: emMinutos(dia, hm(config.pausaInicio)), fim: emMinutos(dia, hm(config.pausaFim)) }
    : null;
  const ocup = ocupacoes(abre, fecha);
  if (pausa) ocup.push(pausa);

  const dur = servico.duracao_min * MIN;
  const limite = agora + config.antecedenciaMinimaMin * MIN;
  const livres = [];
  for (let t = abre; t + dur <= fecha; t += config.intervaloSlots * MIN) {
    if (t < limite) continue;
    const fim = t + dur;
    if (ocup.some((o) => t < o.fim && fim > o.inicio)) continue;
    livres.push(t);
  }
  return livres;
}

/** Próximos dias (com pelo menos um horário livre) */
function diasDisponiveis(servicoId, agora = Date.now(), max = 7) {
  const dias = [];
  for (let i = 0; i <= config.diasParaAgendar && dias.length < max; i++) {
    const d = new Date(agora);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + i);
    const dia = inicioDoDia(d.getTime());
    if (horariosLivres(servicoId, dia, agora).length) dias.push(dia);
  }
  return dias;
}

// ---------- Marcações ----------
/** Normaliza um telemóvel para o formato internacional só com dígitos (ex.: 912 345 678 -> 351912345678) */
function normalizarTelefone(valor) {
  let s = String(valor || '').trim().replace(/[\s().-]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  else if (s.startsWith('00')) s = s.slice(2);
  else if (/^[29]\d{8}$/.test(s)) s = '351' + s; // número português sem indicativo
  if (!/^\d{8,15}$/.test(s)) return null;
  if (s.startsWith('351') && !/^351[29]\d{8}$/.test(s)) return null;
  return s;
}

function criarAgendamento({ telefone, nome, servicoId, inicio, origem = 'whatsapp', notas = null, enviarConfirmacao = false, agora = Date.now() }) {
  const servico = obterServico(servicoId);
  if (!servico) throw new Error('Serviço inválido');
  const fim = inicio + servico.duracao_min * MIN;
  const d = db();
  d.exec('BEGIN IMMEDIATE');
  try {
    const livre = horariosLivres(servicoId, inicio, origem === 'admin' ? 0 : agora).includes(inicio);
    if (!livre) throw Object.assign(new Error('Horário indisponível'), { code: 'OCUPADO' });
    const cliente = obterOuCriarCliente(telefone, nome);
    const r = d
      .prepare(`INSERT INTO agendamentos (cliente_id, servico_id, inicio, fim, origem, notas, token, confirmacao_enviada, criado_em)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(cliente.id, servicoId, inicio, fim, origem, notas, crypto.randomBytes(12).toString('base64url'),
        enviarConfirmacao ? 0 : 1, Date.now());
    d.exec('COMMIT');
    return obterAgendamento(Number(r.lastInsertRowid));
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

const SELECT_AG = `
  SELECT a.*, s.nome AS servico, s.preco, s.duracao_min, c.nome AS cliente, c.telefone
  FROM agendamentos a JOIN servicos s ON s.id = a.servico_id JOIN clientes c ON c.id = a.cliente_id`;

const obterAgendamento = (id) => db().prepare(`${SELECT_AG} WHERE a.id = ?`).get(id);
const obterPorToken = (token) => db().prepare(`${SELECT_AG} WHERE a.token = ?`).get(String(token || ''));

function proximosDoCliente(telefone, agora = Date.now()) {
  return db()
    .prepare(`${SELECT_AG} WHERE c.telefone = ? AND a.inicio > ? AND a.estado IN ('marcado','confirmado') ORDER BY a.inicio`)
    .all(telefone, agora);
}

function listarAgendamentos(de, ate) {
  return db().prepare(`${SELECT_AG} WHERE a.inicio >= ? AND a.inicio < ? ORDER BY a.inicio`).all(de, ate);
}

function mudarEstado(id, estado) {
  const validos = ['marcado', 'confirmado', 'cancelado', 'concluido', 'faltou'];
  if (!validos.includes(estado)) throw new Error('Estado inválido');
  db().prepare('UPDATE agendamentos SET estado = ? WHERE id = ?').run(estado, id);
  return obterAgendamento(id);
}

function resumo(ag) {
  return `💅 *${ag.servico}*\n📅 ${fmtDia(ag.inicio)} às ${fmtHora(ag.inicio)}\n⏱️ ${fmtDuracao(ag.duracao_min)} · ${fmtPreco(ag.preco)}`;
}

module.exports = {
  MIN, hm, inicioDoDia,
  fmtPreco, fmtHora, fmtDia, fmtDuracao, resumo,
  listarServicos, obterServico,
  obterCliente, obterOuCriarCliente, definirNomeCliente,
  horariosLivres, diasDisponiveis,
  normalizarTelefone, criarAgendamento, obterAgendamento, obterPorToken, proximosDoCliente, listarAgendamentos, mudarEstado,
};
