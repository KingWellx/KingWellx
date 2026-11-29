// Envio de mensagens pela WhatsApp Cloud API, diretamente (Meta) ou através da 360dialog
// (necessário para usar o mesmo número na app WhatsApp Business — "coexistência").
// Sem credenciais configuradas, entra em "modo simulador": as mensagens
// ficam só registadas na base de dados e aparecem em /simulador.html
const crypto = require('node:crypto');
const config = require('./config');
const { get: db } = require('./db');

const usa360 = () => config.whatsapp.provedor === '360dialog';
const usaQr = () => config.whatsapp.provedor === 'qrcode';
const modoSimulador = () => {
  if (usaQr()) return false;
  return usa360() ? !config.whatsapp.d360ApiKey : !config.whatsapp.token || !config.whatsapp.phoneNumberId;
};

function registar(telefone, direcao, texto) {
  db().prepare('INSERT INTO mensagens (telefone, direcao, texto, criado_em) VALUES (?, ?, ?, ?)')
    .run(telefone, direcao, texto, Date.now());
}

async function chamarApi(payload) {
  const { apiVersion, phoneNumberId, token, d360ApiKey, d360Url } = config.whatsapp;
  const [url, auth] = usa360()
    ? [`${d360Url}/messages`, { 'D360-API-KEY': d360ApiKey }]
    : [`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, { Authorization: `Bearer ${token}` }];
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
  });
  if (!res.ok) {
    const corpo = await res.text();
    throw new Error(`WhatsApp API ${res.status}: ${corpo}`);
  }
  return res.json();
}

async function enviarTexto(telefone, texto) {
  let r;
  if (modoSimulador()) {
    console.log(`[simulador] → ${telefone}:\n${texto}\n`);
    r = { simulado: true };
  } else if (usaQr()) {
    r = await require('./whatsapp-qr').enviarTexto(telefone, texto);
  } else {
    r = await chamarApi({ to: telefone, type: 'text', text: { body: texto, preview_url: false } });
  }
  registar(telefone, 'saida', texto); // só fica no histórico se foi mesmo enviada
  return r;
}

/**
 * Envia um template aprovado (necessário para mensagens iniciadas pelo negócio
 * fora da janela de 24h, como lembretes). `textoFallback` fica no histórico.
 */
async function enviarTemplate(telefone, nome, parametros, textoFallback) {
  if (usaQr()) return enviarTexto(telefone, textoFallback); // por QR code não há templates nem regra das 24h
  registar(telefone, 'saida', textoFallback);
  if (modoSimulador()) {
    console.log(`[simulador] → ${telefone} (template ${nome}):\n${textoFallback}\n`);
    return { simulado: true };
  }
  return chamarApi({
    to: telefone,
    type: 'template',
    template: {
      name: nome,
      language: { code: config.whatsapp.templateIdioma },
      components: [{ type: 'body', parameters: parametros.map((p) => ({ type: 'text', text: String(p) })) }],
    },
  });
}

/** Valida o segredo no caminho do webhook (/webhook/<segredo>) */
function segredoValido(recebido) {
  const esperado = config.whatsapp.webhookSegredo;
  if (!esperado) return true;
  const a = Buffer.from(String(recebido || ''));
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Valida a assinatura X-Hub-Signature-256 enviada pela Meta */
function assinaturaValida(rawBody, assinatura) {
  if (!config.whatsapp.appSecret) return true; // validação desligada
  if (!assinatura || !rawBody) return false;
  const esperado = 'sha256=' + crypto.createHmac('sha256', config.whatsapp.appSecret).update(rawBody).digest('hex');
  const a = Buffer.from(esperado);
  const b = Buffer.from(assinatura);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Extrai mensagens recebidas do payload do webhook */
function extrairMensagens(body) {
  const out = [];
  for (const entry of body?.entry || []) {
    for (const change of entry.changes || []) {
      const v = change.value || {};
      const nomes = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile?.name]));
      for (const m of v.messages || []) {
        let texto = '';
        if (m.type === 'text') texto = m.text?.body || '';
        else if (m.type === 'interactive') texto = m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || '';
        else if (m.type === 'button') texto = m.button?.payload || m.button?.text || '';
        else texto = `[${m.type}]`;
        out.push({ telefone: m.from, nome: nomes[m.from], texto, id: m.id });
      }
    }
  }
  return out;
}

/**
 * Mensagens que a dona escreveu na app WhatsApp Business (coexistência).
 * Chegam no campo "smb_message_echoes": value.message_echoes[] com from = negócio, to = cliente.
 */
function extrairEcos(body) {
  const out = [];
  for (const entry of body?.entry || []) {
    for (const change of entry.changes || []) {
      for (const m of change.value?.message_echoes || []) {
        const texto = m.type === 'text' ? m.text?.body || '' : `[${m.type || 'mensagem'}]`;
        if (m.to) out.push({ telefone: String(m.to).replace(/\D/g, ''), texto, id: m.id });
      }
    }
  }
  return out;
}

module.exports = {
  usaQr, enviarTexto, enviarTemplate, assinaturaValida, segredoValido, extrairMensagens, extrairEcos, registar, modoSimulador,
};
