process.env.DB_PATH = ':memory:';
process.env.TZ = 'Europe/Lisbon';
process.env.BOT_ATIVO = 'true';
process.env.LEMBRETES_HORAS = '24,2';
process.env.DIAS_FUNCIONAMENTO = '2,3,4,5,6';
process.env.WHATSAPP_TOKEN = '';

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/db');
db.abrir(':memory:');
const ag = require('../src/agenda');
const bot = require('../src/bot');
const lembretes = require('../src/lembretes');

// "Agora" fixo: uma terça-feira às 08:00, daqui a ~60 dias
function proximaTerca() {
  const d = new Date(Date.now() + 60 * 86400000);
  while (d.getDay() !== 2) d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}
const AGORA = proximaTerca();
const H = 3600000;

test('horários livres respeitam abertura, pausa e antecedência', () => {
  const livres = ag.horariosLivres(1, AGORA, AGORA); // design 30 min
  const horas = livres.map(ag.fmtHora);
  assert.equal(horas[0], '10:00'); // abre 09:00 mas antecedência mínima 2h a partir das 08:00
  assert.ok(!horas.includes('13:00') && !horas.includes('13:30'), 'pausa de almoço');
  assert.equal(horas.at(-1), '18:30');
});

test('domingo e segunda estão fechados', () => {
  const dom = AGORA - 2 * 24 * H;
  assert.deepEqual(ag.horariosLivres(1, dom, 0), []);
});

test('fluxo completo de agendamento pelo WhatsApp', () => {
  const tel = '351911111111';
  const opts = { nomePerfil: 'Maria Silva', agora: AGORA };
  let r = bot.processar(tel, 'Olá', opts);
  assert.match(r.respostas[0], /Fazer uma marcação/);

  r = bot.processar(tel, '1', opts);
  assert.match(r.respostas[0], /Qual serviço/);

  const servicos = ag.listarServicos();
  const idx = servicos.findIndex((s) => s.nome === 'Lifting de pestanas') + 1;
  r = bot.processar(tel, String(idx), opts);
  assert.match(r.respostas[0], /Escolha o dia/);

  r = bot.processar(tel, '1', opts); // hoje (terça)
  assert.match(r.respostas[0], /10:00/);

  r = bot.processar(tel, '1', opts); // 10:00
  assert.match(r.respostas[0], /nome/);

  r = bot.processar(tel, '1', opts); // usa nome do perfil
  assert.match(r.respostas[0], /Confirma/);

  r = bot.processar(tel, '1', opts);
  assert.match(r.respostas[0], /Marcação feita/);
  assert.match(r.avisos[0], /Nova marcação: Maria Silva/);

  const meus = ag.proximosDoCliente(tel, AGORA);
  assert.equal(meus.length, 1);
  assert.equal(ag.fmtHora(meus[0].inicio), '10:00');

  // 10:00–11:00 agora ocupado para qualquer serviço
  const livres = ag.horariosLivres(1, AGORA, AGORA).map(ag.fmtHora);
  assert.ok(!livres.includes('10:00') && !livres.includes('10:30'));
  assert.ok(livres.includes('11:00'));
});

test('não permite marcação dupla no mesmo horário', () => {
  const inicio = ag.horariosLivres(1, AGORA + 24 * H, AGORA)[0];
  ag.criarAgendamento({ telefone: '351922222222', servicoId: 1, inicio, agora: AGORA });
  assert.throws(() => ag.criarAgendamento({ telefone: '351933333333', servicoId: 1, inicio, agora: AGORA }), /indisponível/);
});

test('lembrete 24h pede confirmação e a cliente confirma', async () => {
  const tel = '351944444444';
  const amanha = AGORA + 24 * H;
  const inicio = ag.horariosLivres(5, amanha, AGORA).find((t) => ag.fmtHora(t) === '15:00');
  const a = ag.criarAgendamento({ telefone: tel, nome: 'Joana', servicoId: 5, inicio, agora: AGORA });

  const enviadas = () => db.get().prepare("SELECT COUNT(*) AS n FROM mensagens WHERE telefone = ? AND direcao = 'saida'").get(tel).n;
  await lembretes.verificar(inicio - 30 * H);
  assert.equal(enviadas(), 0); // ainda cedo
  await lembretes.verificar(inicio - 23 * H);
  assert.equal(enviadas(), 1);
  await lembretes.verificar(inicio - 23 * H);
  assert.equal(enviadas(), 1); // não repete

  // resposta pelo botão do template
  const r = bot.processar(tel, 'Confirmo presença', { agora: inicio - 22 * H });
  assert.match(r.respostas[0], /Presença confirmada/);
  assert.equal(ag.obterAgendamento(a.id).estado, 'confirmado');

  // lembrete das 2h é enviado sem pedir confirmação
  await lembretes.verificar(inicio - 1.5 * H);
  assert.equal(enviadas(), 2); // lembrete 24h + lembrete 2h
  const ultima = db.get().prepare('SELECT texto FROM mensagens WHERE telefone = ? ORDER BY id DESC LIMIT 1').get(tel);
  assert.match(ultima.texto, /daqui a 2h/);
  assert.doesNotMatch(ultima.texto, /Confirmo/);
});

test('cancelamento pelo WhatsApp liberta o horário', () => {
  const tel = '351955555555';
  const dia = AGORA + 3 * 24 * H;
  const inicio = ag.horariosLivres(1, dia, AGORA)[0];
  ag.criarAgendamento({ telefone: tel, nome: 'Rita', servicoId: 1, inicio, agora: AGORA });
  assert.ok(!ag.horariosLivres(1, dia, AGORA).includes(inicio));

  bot.processar(tel, 'menu', { agora: AGORA });
  let r = bot.processar(tel, '3', { agora: AGORA });
  assert.match(r.respostas[0], /Qual deseja cancelar/);
  r = bot.processar(tel, '1', { agora: AGORA });
  assert.match(r.respostas[0], /cancelada/);
  assert.match(r.avisos[0], /Cancelamento/);
  assert.ok(ag.horariosLivres(1, dia, AGORA).includes(inicio));
});

test('pedir atendente silencia o bot até escrever "menu"', () => {
  const tel = '351966666666';
  let r = bot.processar(tel, '5', { agora: AGORA });
  assert.match(r.avisos[0], /atendente/);
  r = bot.processar(tel, 'tenho uma dúvida sobre alergias', { agora: AGORA + 60000 });
  assert.deepEqual(r.respostas, []);
  r = bot.processar(tel, 'menu', { agora: AGORA + 120000 });
  assert.match(r.respostas[0], /Fazer uma marcação/);
});
