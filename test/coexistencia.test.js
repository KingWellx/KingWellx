process.env.DB_PATH = ':memory:';
process.env.TZ = 'Europe/Lisbon';
process.env.BOT_ATIVO = 'true';
process.env.LEMBRETES_HORAS = '24,2';
process.env.WHATSAPP_PROVEDOR = '360dialog';
process.env.D360_API_KEY = ''; // sem chave -> modo simulador (não envia nada para fora)
process.env.WEBHOOK_SEGREDO = 'segredo-teste-123';

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/db');
db.abrir(':memory:');
const { criarApp } = require('../src/server');

const CLIENTE = '351977777777';

const msgCliente = (texto) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'messages', value: {
    contacts: [{ wa_id: CLIENTE, profile: { name: 'Sofia' } }],
    messages: [{ from: CLIENTE, id: `wamid.${Math.random()}`, type: 'text', text: { body: texto } }],
  } }] }],
});

const ecoDaApp = (texto) => ({
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ field: 'smb_message_echoes', value: {
    messaging_product: 'whatsapp',
    message_echoes: [{ from: '351910000000', to: CLIENTE, id: 'wamid.eco', type: 'text', text: { body: texto } }],
  } }] }],
});

let base, servidor;
test.before(() => new Promise((ok) => {
  servidor = criarApp().listen(0, () => { base = `http://127.0.0.1:${servidor.address().port}`; ok(); });
}));
test.after(() => servidor.close());

const post = (caminho, corpo) => fetch(base + caminho, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
});
const espera = () => new Promise((r) => setTimeout(r, 100));
const saidas = () => db.get().prepare("SELECT texto FROM mensagens WHERE telefone = ? AND direcao = 'saida' ORDER BY id").all(CLIENTE).map((m) => m.texto);

test('webhook exige o segredo no endereço', async () => {
  assert.equal((await post('/webhook', msgCliente('oi'))).status, 404);
  assert.equal((await post('/webhook/errado', msgCliente('oi'))).status, 404);
  assert.equal(saidas().length, 0);
});

test('bot responde à cliente pelo webhook da 360dialog', async () => {
  assert.equal((await post('/webhook/segredo-teste-123', msgCliente('olá'))).status, 200);
  await espera();
  assert.match(saidas().at(-1), /Fazer uma marcação/);
});

test('quando a dona responde pela app, o bot fica calado nessa conversa', async () => {
  await post('/webhook/segredo-teste-123', ecoDaApp('Olá Sofia! Sou eu, diga 😊'));
  await espera();
  assert.equal(saidas().at(-1), '👩 Olá Sofia! Sou eu, diga 😊'); // fica no histórico do painel

  const antes = saidas().length;
  await post('/webhook/segredo-teste-123', msgCliente('queria saber se fazem sobrancelhas para noivas'));
  await espera();
  assert.equal(saidas().length, antes, 'o bot não deve responder enquanto a dona conversa');

  // a cliente pode voltar ao menu automático
  await post('/webhook/segredo-teste-123', msgCliente('menu'));
  await espera();
  assert.match(saidas().at(-1), /Fazer uma marcação/);
});
