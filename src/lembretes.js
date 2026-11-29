// Agendador de lembretes: verifica a cada minuto as marcações que se aproximam
const { get: db } = require('./db');
const config = require('./config');
const ag = require('./agenda');
const wa = require('./whatsapp');
const bot = require('./bot');

const HORA = 60 * ag.MIN;

function textoLembrete(a, horas, pedirConfirmacao) {
  const quando = horas >= 20 ? 'amanhã' : `daqui a ${horas}h`;
  const linhas = [
    `⏰ Lembrete: ${a.cliente ? a.cliente.split(' ')[0] + ', ' : ''}tem marcação ${quando} no *${config.nomeNegocio}*!`,
    '',
    ag.resumo(a),
  ];
  if (config.endereco) linhas.push(`📍 ${config.endereco}`);
  if (pedirConfirmacao) linhas.push('', 'Responda:\n1️⃣ Confirmo presença\n2️⃣ Preciso cancelar');
  return linhas.join('\n');
}

/** Envia os lembretes devidos. Retorna quantos foram enviados. */
async function verificar(agora = Date.now()) {
  if (!config.lembretes.length) return 0;
  const maior = config.lembretes[0];
  const candidatos = db()
    .prepare(`SELECT id FROM agendamentos WHERE estado IN ('marcado','confirmado') AND inicio > ? AND inicio <= ?`)
    .all(agora, agora + maior * HORA);

  let enviados = 0;
  for (const { id } of candidatos) {
    const a = ag.obterAgendamento(id);
    const jaEnviados = JSON.parse(a.lembretes_enviados || '[]');
    const faltam = a.inicio - agora;
    // Lembretes que já "venceram" e que fazem sentido (marcação feita antes dessa janela)
    const devidos = config.lembretes.filter(
      (h) => !jaEnviados.includes(h) && faltam <= h * HORA && a.inicio - a.criado_em > h * HORA,
    );
    if (!devidos.length) continue;
    const h = Math.min(...devidos); // envia só o mais próximo, marca os outros como enviados
    const pedirConfirmacao = h === maior && a.estado === 'marcado';
    const texto = textoLembrete(a, h, pedirConfirmacao);

    // Marca primeiro, para nunca enviar em duplicado se o envio falhar a meio
    const novos = [...new Set([...jaEnviados, ...devidos])];
    db().prepare('UPDATE agendamentos SET lembretes_enviados = ? WHERE id = ?').run(JSON.stringify(novos), a.id);

    try {
      if (config.whatsapp.templateLembrete) {
        await wa.enviarTemplate(a.telefone, config.whatsapp.templateLembrete,
          [a.cliente || '', a.servico, ag.fmtDia(a.inicio), ag.fmtHora(a.inicio)], texto);
      } else {
        await wa.enviarTexto(a.telefone, texto);
      }
      if (pedirConfirmacao) bot.definirEstado(a.telefone, 'lembrete', { agendamentoId: a.id });
      enviados++;
    } catch (e) {
      console.error(`Falha ao enviar lembrete do agendamento ${a.id}:`, e.message);
    }
  }
  return enviados;
}

function iniciar() {
  const tick = () => verificar().catch((e) => console.error('Erro nos lembretes:', e));
  tick();
  return setInterval(tick, 60 * 1000);
}

module.exports = { verificar, iniciar, textoLembrete };
