const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const config = require('./config');
const db = require('./db');
const ag = require('./agenda');
const bot = require('./bot');
const wa = require('./whatsapp');
const lembretes = require('./lembretes');

async function tratarMensagem({ telefone, texto, nome }) {
  wa.registar(telefone, 'entrada', texto);
  const { respostas, avisos } = bot.processar(telefone, texto, { nomePerfil: nome });
  for (const r of respostas) await wa.enviarTexto(telefone, r);
  if (config.adminTelefone && config.adminTelefone !== telefone) {
    for (const a of avisos) await wa.enviarTexto(config.adminTelefone, a).catch((e) => console.error('Aviso admin:', e.message));
  }
  return respostas;
}

function criarApp() {
  const app = express();
  app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));

  app.get('/saude', (_req, res) => res.json({ ok: true, whatsapp: !wa.modoSimulador() }));

  // ---------- Webhook do WhatsApp ----------
  app.get(['/webhook', '/webhook/:segredo'], (req, res) => {
    if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === config.whatsapp.verifyToken) {
      return res.status(200).send(req.query['hub.challenge']);
    }
    res.sendStatus(403);
  });

  const receberWebhook = (req, res) => {
    if (!wa.segredoValido(req.params.segredo)) return res.sendStatus(404);
    if (!wa.assinaturaValida(req.rawBody, req.get('x-hub-signature-256'))) return res.sendStatus(401);
    res.sendStatus(200); // responde já; a Meta reenvia se demorar
    // Coexistência: a dona escreveu pela app -> regista e põe o bot em pausa nessa conversa
    for (const e of wa.extrairEcos(req.body)) {
      wa.registar(e.telefone, 'saida', `👩 ${e.texto}`);
      bot.pausarParaHumano(e.telefone);
    }
    for (const m of wa.extrairMensagens(req.body)) {
      tratarMensagem(m).catch((e) => console.error('Erro ao tratar mensagem:', e));
    }
  };
  app.post('/webhook', (req, res, next) => (config.whatsapp.webhookSegredo ? res.sendStatus(404) : receberWebhook(req, res, next)));
  app.post('/webhook/:segredo', receberWebhook);

  // ---------- Autenticação do painel ----------
  const auth = (req, res, next) => {
    const [tipo, valor] = (req.get('authorization') || '').split(' ');
    const senha = tipo === 'Basic' && valor ? Buffer.from(valor, 'base64').toString().split(':').slice(1).join(':') : '';
    const a = Buffer.from(senha), b = Buffer.from(config.adminSenha);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Painel"').sendStatus(401);
  };

  const api = express.Router();
  api.use(auth);

  api.get('/info', (_req, res) => res.json({
    nomeNegocio: config.nomeNegocio, simulador: wa.modoSimulador(), moeda: config.moeda, locale: config.locale,
  }));

  api.get('/agendamentos', (req, res) => {
    const de = req.query.de ? new Date(`${req.query.de}T00:00:00`).getTime() : ag.inicioDoDia(Date.now());
    const ate = req.query.ate ? new Date(`${req.query.ate}T00:00:00`).getTime() + 86400000 : de + 7 * 86400000;
    res.json(ag.listarAgendamentos(de, ate));
  });

  api.post('/agendamentos', (req, res) => {
    const { telefone, nome, servicoId, inicio, notas } = req.body || {};
    if (!telefone || !servicoId || !inicio) return res.status(400).json({ erro: 'telefone, servicoId e inicio são obrigatórios' });
    try {
      const a = ag.criarAgendamento({
        telefone: String(telefone).replace(/\D/g, ''), nome, servicoId: Number(servicoId),
        inicio: new Date(inicio).getTime(), notas, origem: 'admin',
      });
      res.status(201).json(a);
    } catch (e) {
      res.status(e.code === 'OCUPADO' ? 409 : 400).json({ erro: e.message });
    }
  });

  api.patch('/agendamentos/:id', async (req, res) => {
    try {
      const antes = ag.obterAgendamento(Number(req.params.id));
      if (!antes) return res.sendStatus(404);
      const a = ag.mudarEstado(antes.id, req.body.estado);
      if (req.body.avisarCliente && a.estado === 'cancelado' && antes.estado !== 'cancelado') {
        await wa.enviarTexto(a.telefone,
          `Olá${a.cliente ? ' ' + a.cliente.split(' ')[0] : ''}! Infelizmente a sua marcação de *${a.servico}* em ${ag.fmtDia(a.inicio)} às ${ag.fmtHora(a.inicio)} foi cancelado. Escreva *1* para remarcar 💖`)
          .catch((e) => console.error(e.message));
      }
      res.json(a);
    } catch (e) {
      res.status(400).json({ erro: e.message });
    }
  });

  api.get('/servicos', (_req, res) => res.json(ag.listarServicos({ incluirInativos: true })));
  api.post('/servicos', (req, res) => {
    const { nome, categoria = 'Sobrancelhas', duracao_min, preco } = req.body || {};
    if (!nome || !duracao_min || preco === undefined) return res.status(400).json({ erro: 'nome, duracao_min e preco são obrigatórios' });
    const r = db.get().prepare('INSERT INTO servicos (nome, categoria, duracao_min, preco) VALUES (?, ?, ?, ?)')
      .run(nome, categoria, Number(duracao_min), Number(preco));
    res.status(201).json(ag.obterServico(Number(r.lastInsertRowid)));
  });
  api.put('/servicos/:id', (req, res) => {
    const s = ag.obterServico(Number(req.params.id));
    if (!s) return res.sendStatus(404);
    const n = { ...s, ...req.body };
    db.get().prepare('UPDATE servicos SET nome=?, categoria=?, duracao_min=?, preco=?, ativo=? WHERE id=?')
      .run(n.nome, n.categoria, Number(n.duracao_min), Number(n.preco), n.ativo ? 1 : 0, s.id);
    res.json(ag.obterServico(s.id));
  });

  api.get('/horarios', (req, res) => {
    const dia = new Date(`${req.query.dia}T12:00:00`).getTime();
    res.json(ag.horariosLivres(Number(req.query.servicoId), dia, 0).map((t) => ({ inicio: t, hora: ag.fmtHora(t) })));
  });

  api.get('/bloqueios', (_req, res) => res.json(db.get().prepare('SELECT * FROM bloqueios WHERE fim > ? ORDER BY inicio').all(Date.now())));
  api.post('/bloqueios', (req, res) => {
    const { inicio, fim, motivo } = req.body || {};
    const i = new Date(inicio).getTime(), f = new Date(fim).getTime();
    if (!(f > i)) return res.status(400).json({ erro: 'Intervalo inválido' });
    db.get().prepare('INSERT INTO bloqueios (inicio, fim, motivo) VALUES (?, ?, ?)').run(i, f, motivo || null);
    res.sendStatus(201);
  });
  api.delete('/bloqueios/:id', (req, res) => {
    db.get().prepare('DELETE FROM bloqueios WHERE id = ?').run(Number(req.params.id));
    res.sendStatus(204);
  });

  // Conversas: lista e envio manual pela atendente
  api.get('/conversas', (_req, res) => res.json(db.get().prepare(`
    SELECT m.telefone, c.nome, MAX(m.id) AS ultimo_id, MAX(m.criado_em) AS ultima, cv.humano_ate
    FROM mensagens m LEFT JOIN clientes c ON c.telefone = m.telefone LEFT JOIN conversas cv ON cv.telefone = m.telefone
    GROUP BY m.telefone ORDER BY ultimo_id DESC LIMIT 100`).all()));
  api.get('/conversas/:tel', (req, res) => res.json(
    db.get().prepare('SELECT * FROM mensagens WHERE telefone = ? AND id > ? ORDER BY id').all(req.params.tel, Number(req.query.depois || 0))));
  api.post('/conversas/:tel', async (req, res) => {
    try {
      await wa.enviarTexto(req.params.tel, String(req.body.texto || ''));
      res.sendStatus(201);
    } catch (e) { res.status(502).json({ erro: e.message }); }
  });

  // Simulador: finge ser uma cliente a escrever no WhatsApp
  api.post('/simulador', async (req, res) => {
    const telefone = String(req.body.telefone || '351900000000').replace(/\D/g, '');
    const respostas = await tratarMensagem({ telefone, texto: String(req.body.texto || ''), nome: req.body.nome });
    res.json({ respostas });
  });
  api.post('/lembretes/verificar', async (_req, res) => res.json({ enviados: await lembretes.verificar() }));

  app.use('/api', api);
  app.use(['/admin.html', '/simulador.html'], auth);
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.get('/', (_req, res) => res.redirect('/admin.html'));
  return app;
}

if (require.main === module) {
  db.abrir();
  criarApp().listen(config.port, () => {
    console.log(`✨ ${config.nomeNegocio} a correr em http://localhost:${config.port}`);
    console.log(wa.modoSimulador()
      ? '⚠️  WhatsApp não configurado: modo simulador (abra /simulador.html)'
      : `✅ WhatsApp configurado (${config.whatsapp.provedor})`);
    if (!wa.modoSimulador() && !config.whatsapp.appSecret && !config.whatsapp.webhookSegredo) {
      console.log('⚠️  Webhook sem proteção: defina WEBHOOK_SEGREDO (ou WHATSAPP_APP_SECRET na ligação direta à Meta)');
    }
    if (config.adminSenha === 'admin') console.log('⚠️  Defina ADMIN_SENHA no .env antes de pôr em produção!');
  });
  lembretes.iniciar();
}

module.exports = { criarApp, tratarMensagem };
