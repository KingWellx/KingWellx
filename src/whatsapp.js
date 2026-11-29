// Envio de mensagens pela WhatsApp Cloud API (Meta).
// Sem WHATSAPP_TOKEN configurado, entra em "modo simulador": as mensagens
// ficam só registadas na base de dados e aparecem em /simulador.html
const crypto = require('node:crypto');
const config = require('./config');
const { get: db } = require('./db');

const modoSimulador = () => !config.whatsapp.token || !config.whatsapp.phoneNumberId;

function registar(telefone, direcao, texto) {
  db().prepare('INSERT INTO mensagens (telefone, direcao, texto, criado_em) VALUES (?, ?, ?, ?)')
    .run(telefone, direcao, texto, Date.now());
}

async function chamarApi(payload) {
  const { apiVersion, phoneNumberId, token } = config.whatsapp;
  const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
  });
  if (!res.ok) {
    const corpo = await res.text();
    throw new Error(`WhatsApp API ${res.status}: ${corpo}`);
  }
  return res.json();
}

async function enviarTexto(telefone, texto) {
  registar(telefone, 'saida', texto);
  if (modoSimulador()) {
    console.log(`[simulador] → ${telefone}:\n${texto}\n`);
    return { simulado: true };
  }
  return chamarApi({ to: telefone, type: 'text', text: { body: texto, preview_url: false } });
}

/**
 * Envia um template aprovado (necessário para mensagens iniciadas pelo negócio
 * fora da janela de 24h, como lembretes). `textoFallback` fica no histórico.
 */
async function enviarTemplate(telefone, nome, parametros, textoFallback) {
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

module.exports = { enviarTexto, enviarTemplate, assinaturaValida, extrairMensagens, registar, modoSimulador };
