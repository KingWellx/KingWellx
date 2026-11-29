// Página de marcação online + confirmação por WhatsApp (bot desligado)
process.env.DB_PATH = ':memory:';
process.env.TZ = 'Europe/Lisbon';
process.env.BOT_ATIVO = 'false';
process.env.WHATSAPP_PROVEDOR = 'meta';
process.env.WHATSAPP_TOKEN = ''; // modo simulador: nada sai para fora, mas fica registado
process.env.URL_PUBLICA = 'https://agenda.exemplo.pt';
process.env.ADMIN_TELEFONE = '351910000000';
process.env.DIAS_FUNCIONAMENTO = '1,2,3,4,5,6';

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/db');
db.abrir(':memory:');
const { criarApp } = require('../src/server');
const lembretes = require('../src/lembretes');

let base, servidor;
test.before(() => new Promise((ok) => {
  servidor = criarApp().listen(0, () => { base = `http://127.0.0.1:${servidor.address().port}`; ok(); });
}));
test.after(() => servidor.close());

const get = async (c) => { const r = await fetch(base + c); return { status: r.status, json: await r.json() }; };
const post = async (c, corpo) => {
  const r = await fetch(base + c, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const mensagens = (tel) => db.get().prepare("SELECT texto FROM mensagens WHERE telefone = ? AND direcao = 'saida' ORDER BY id").all(tel).map((m) => m.texto);

let horario, servico;

test('página pública mostra o negócio e os serviços', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Escolha o serviço/);
  const { json } = await get('/api/publico/info');
  assert.ok(json.servicos.length >= 8);
  assert.equal(json.servicos[0].ativo, undefined, 'só expõe os campos necessários');
  servico = json.servicos.find((s) => s.nome === 'Lifting de pestanas');
});

test('lista dias e horários livres (a pelo menos 2 dias de distância)', async () => {
  const { json: dias } = await get(`/api/publico/dias?servicoId=${servico.id}`);
  const dia = dias.find((d) => d.livre && d.ts > Date.now() + 2 * 86400000);
  assert.ok(dia, 'há dias livres');
  const { json: horas } = await get(`/api/publico/horarios?servicoId=${servico.id}&dia=${dia.dia}`);
  assert.ok(horas.length > 3);
  horario = horas[2];
});

test('valida nome, telemóvel e o campo anti-robô', async () => {
  const ok = { servicoId: servico.id, inicio: horario.inicio, nome: 'Inês Costa', telefone: '912 345 678' };
  assert.equal((await post('/api/publico/marcar', { ...ok, telefone: '123' })).status, 400);
  assert.equal((await post('/api/publico/marcar', { ...ok, nome: '' })).status, 400);
  assert.equal((await post('/api/publico/marcar', { ...ok, website: 'http://spam' })).status, 400);
});

let token;
test('marcação online envia confirmação por WhatsApp com o link', async () => {
  const r = await post('/api/publico/marcar', {
    servicoId: servico.id, inicio: horario.inicio, nome: 'Inês Costa', telefone: '912 345 678', notas: 'primeira vez',
  });
  assert.equal(r.status, 201);
  token = r.json.token;
  assert.ok(token && token.length >= 16);
  await lembretes.verificar();

  const msgs = mensagens('351912345678');
  assert.equal(msgs.length, 1, 'uma única confirmação');
  assert.match(msgs[0], /Olá Inês! A sua marcação .* está confirmada/);
  assert.match(msgs[0], /Lifting de pestanas/);
  assert.ok(msgs[0].includes(`https://agenda.exemplo.pt/m/${token}`));
  assert.match(mensagens('351910000000').at(-1), /Nova marcação online: Inês Costa/);

  await lembretes.verificar();
  assert.equal(mensagens('351912345678').length, 1, 'não repete a confirmação');
});

test('o mesmo horário não pode ser marcado duas vezes', async () => {
  const r = await post('/api/publico/marcar', { servicoId: servico.id, inicio: horario.inicio, nome: 'Outra', telefone: '+351 935555555' });
  assert.equal(r.status, 409);
  const { json } = await get(`/api/publico/horarios?servicoId=${servico.id}&dia=${new Date(horario.inicio).toISOString().slice(0, 10)}`);
  assert.ok(!json.some((h) => h.inicio === horario.inicio));
});

test('a cliente vê e cancela a marcação pelo link', async () => {
  const pagina = await fetch(`${base}/m/${token}`);
  assert.equal(pagina.status, 200);
  const { json: m } = await get(`/api/publico/marcacao/${token}`);
  assert.equal(m.servico, 'Lifting de pestanas');
  assert.equal(m.nome, 'Inês');
  assert.equal(m.telefone, undefined, 'não mostra o telefone');
  assert.equal(m.podeCancelar, true);

  const r = await post(`/api/publico/marcacao/${token}/cancelar`);
  assert.equal(r.status, 200);
  assert.equal(r.json.estado, 'cancelado');
  assert.match(mensagens('351910000000').at(-1), /Cancelamento online/);
  assert.equal((await post(`/api/publico/marcacao/${token}/cancelar`)).status, 400, 'não cancela duas vezes');
  assert.equal((await get('/api/publico/marcacao/token-inventado')).status, 404);
});

test('com o bot desligado, mensagens recebidas não têm resposta automática', async () => {
  const r = await fetch(base + '/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: '351966000000', id: 'x', type: 'text', text: { body: 'olá' } }] } }] }] }),
  });
  assert.equal(r.status, 200);
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual(mensagens('351966000000'), []);
});
