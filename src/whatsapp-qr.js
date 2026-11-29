// Ligação ao WhatsApp por QR code (como um "dispositivo ligado", tal como o WhatsApp Web),
// usando a biblioteca Baileys. Gratuito e no mesmo número da app, mas NÃO oficial:
// o WhatsApp pode bloquear o número. Por isso as mensagens são enviadas com pausas
// e "a escrever…" para parecerem naturais, e nunca para quem não é cliente.
const path = require('node:path');
const fs = require('node:fs');
const QRCode = require('qrcode');
const config = require('./config');

const pasta = () => path.join(path.dirname(config.dbPath === ':memory:' ? 'data/x' : config.dbPath), 'whatsapp-sessao');

const estado = { estado: 'desligado', qr: null, numero: null, erro: null };
let sock = null;
let aoReceber = null; // ({telefone, texto, nome}) => Promise
let aoEco = null;     // ({telefone, texto}) => void   (dona escreveu pela app)
const enviadosPeloBot = new Set();
const jidPorTelefone = new Map();
let tentativas = 0;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const aleatorio = (min, max) => min + Math.floor(Math.random() * (max - min));

// Fila: uma mensagem de cada vez, com intervalo mínimo entre envios
let fila = Promise.resolve();
function naFila(fn) {
  const p = fila.then(fn, fn);
  fila = p.catch(() => {}).then(() => espera(aleatorio(800, 2000)));
  return p;
}

function textoDe(msg) {
  const m = msg.message || {};
  const inner = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m;
  return inner.conversation
    || inner.extendedTextMessage?.text
    || inner.buttonsResponseMessage?.selectedButtonId
    || inner.listResponseMessage?.singleSelectReply?.selectedRowId
    || inner.templateButtonReplyMessage?.selectedId
    || (inner.imageMessage && (inner.imageMessage.caption || '[imagem]'))
    || (inner.audioMessage && '[áudio]')
    || (inner.stickerMessage && '[autocolante]')
    || (inner.documentMessage && '[documento]')
    || null;
}

async function telefoneDe(key) {
  const jid = key.remoteJid || '';
  if (jid.endsWith('@s.whatsapp.net')) return jid.split('@')[0].split(':')[0];
  if (jid.endsWith('@lid')) {
    const alt = key.remoteJidAlt;
    if (alt && alt.endsWith('@s.whatsapp.net')) return alt.split('@')[0].split(':')[0];
    const pn = await sock?.signalRepository?.lidMapping?.getPNForLID(jid).catch(() => null);
    if (pn) return pn.split('@')[0].split(':')[0];
  }
  return null; // grupos, estados, canais, etc. -> ignorar
}

async function ligar() {
  const baileys = await import('baileys');
  const makeWASocket = baileys.makeWASocket || baileys.default;
  const { useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestBaileysVersion } = baileys;
  const pino = require('pino');

  fs.mkdirSync(pasta(), { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(pasta());
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  estado.estado = 'a_ligar';
  sock = makeWASocket({
    auth: state,
    version,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Agenda'),
    markOnlineOnConnect: false, // não aparecer "online" o tempo todo (as notificações continuam no telemóvel)
    syncFullHistory: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (u) => {
    if (u.qr) {
      estado.estado = 'qr';
      estado.qr = await QRCode.toDataURL(u.qr, { margin: 1, width: 320 });
    }
    if (u.connection === 'open') {
      tentativas = 0;
      Object.assign(estado, { estado: 'ligado', qr: null, erro: null, numero: sock.user?.id?.split(':')[0].split('@')[0] || null });
      console.log(`✅ WhatsApp ligado por QR code (${estado.numero})`);
    }
    if (u.connection === 'close') {
      const codigo = u.lastDisconnect?.error?.output?.statusCode;
      sock = null;
      if (codigo === DisconnectReason.loggedOut) {
        Object.assign(estado, { estado: 'desligado', qr: null, numero: null, erro: 'Sessão terminada no telemóvel. Volte a ler o QR code.' });
        fs.rmSync(pasta(), { recursive: true, force: true });
        console.log('⚠️  WhatsApp desligado no telemóvel. Abra o painel para ler o QR code de novo.');
        setTimeout(() => ligar().catch(erroLigar), 2000);
        return;
      }
      estado.estado = 'a_ligar';
      const atraso = Math.min(60000, 2000 * 2 ** tentativas++);
      setTimeout(() => ligar().catch(erroLigar), atraso);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return; // ignora histórico sincronizado
    for (const msg of messages) {
      try {
        const key = msg.key || {};
        const idade = Date.now() / 1000 - Number(msg.messageTimestamp || 0);
        if (idade > 15 * 60) continue; // não responde a mensagens antigas (ex.: depois de reiniciar)
        const telefone = await telefoneDe(key);
        if (!telefone) continue;
        const texto = textoDe(msg);
        if (texto === null) continue; // reações, apagadas, chamadas, etc.

        if (key.fromMe) {
          // Escrito pela dona na app/telemóvel (e não pelo bot) -> o bot cala-se nessa conversa
          if (enviadosPeloBot.has(key.id)) { enviadosPeloBot.delete(key.id); continue; }
          if (telefone === estado.numero) continue; // conversa consigo própria
          aoEco?.({ telefone, texto });
          continue;
        }
        jidPorTelefone.set(telefone, key.remoteJid);
        await sock?.readMessages([key]).catch(() => {});
        await aoReceber?.({ telefone, texto, nome: msg.pushName || undefined });
      } catch (e) {
        console.error('Erro ao processar mensagem do WhatsApp:', e);
      }
    }
  });
}

function erroLigar(e) {
  estado.estado = 'erro';
  estado.erro = e.message;
  console.error('Erro ao ligar ao WhatsApp:', e);
  setTimeout(() => ligar().catch(erroLigar), 30000);
}

function iniciar({ receber, eco }) {
  aoReceber = receber;
  aoEco = eco;
  ligar().catch(erroLigar);
}

/** Envia texto com "a escrever…" e uma pausa proporcional ao tamanho, para parecer natural */
function enviarTexto(telefone, texto) {
  return naFila(async () => {
    if (!sock || estado.estado !== 'ligado') {
      throw Object.assign(new Error('WhatsApp não está ligado (leia o QR code no painel)'), { code: 'DESLIGADO' });
    }
    const jid = jidPorTelefone.get(telefone) || `${telefone}@s.whatsapp.net`;
    await sock.presenceSubscribe(jid).catch(() => {});
    await sock.sendPresenceUpdate('composing', jid).catch(() => {});
    await espera(Math.min(4000, 700 + texto.length * 15));
    await sock.sendPresenceUpdate('paused', jid).catch(() => {});
    const r = await sock.sendMessage(jid, { text: texto });
    if (r?.key?.id) {
      enviadosPeloBot.add(r.key.id);
      setTimeout(() => enviadosPeloBot.delete(r.key.id), 10 * 60000).unref?.();
    }
    return r;
  });
}

async function desligar() {
  if (sock) await sock.logout().catch(() => {});
  fs.rmSync(pasta(), { recursive: true, force: true });
}

module.exports = { iniciar, enviarTexto, desligar, estado: () => ({ ...estado }) };
