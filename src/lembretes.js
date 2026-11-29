// Mensagens automáticas: confirmação da marcação (logo a seguir) e lembretes antes do horário.
// Corre a cada minuto; se o WhatsApp estiver desligado, volta a tentar no minuto seguinte.
const { get: db } = require('./db');
const config = require('./config');
const ag = require('./agenda');
const wa = require('./whatsapp');
const bot = require('./bot');

const HORA = 60 * ag.MIN;

const link = (a) => (config.urlPublica && a.token ? `${config.urlPublica.replace(/\/$/, '')}/m/${a.token}` : null);
const primeiroNome = (a) => (a.cliente ? a.cliente.trim().split(/\s+/)[0] : '');

function textoConfirmacao(a) {
  const l = link(a);
  return [
    `✅ Olá${primeiroNome(a) ? ' ' + primeiroNome(a) : ''}! A sua marcação no *${config.nomeNegocio}* está confirmada:`,
    '',
    ag.resumo(a),
    config.endereco ? `📍 ${config.endereco}` : null,
    '',
    l ? `Para ver ou cancelar a marcação: ${l}` : 'Se precisar de alterar ou cancelar, responda a esta mensagem.',
    'Até breve! 💖',
  ].filter((x) => x !== null).join('\n');
}

function textoLembrete(a, horas, pedirConfirmacao) {
  const quando = horas >= 20 ? 'amanhã' : `daqui a ${horas}h`;
  const l = link(a);
  const linhas = [
    `⏰ Lembrete: ${primeiroNome(a) ? primeiroNome(a) + ', ' : ''}tem marcação ${quando} no *${config.nomeNegocio}*!`,
    '',
    ag.resumo(a),
  ];
  if (config.endereco) linhas.push(`📍 ${config.endereco}`);
  if (pedirConfirmacao) linhas.push('', 'Responda:\n1️⃣ Confirmo presença\n2️⃣ Preciso cancelar');
  else linhas.push('', l ? `Se não puder vir, cancele aqui: ${l}` : 'Se não puder vir, avise-nos respondendo a esta mensagem.');
  return linhas.join('\n');
}

const desligado = (e) => e.code === 'DESLIGADO';

async function enviarConfirmacoes(agora) {
  const pendentes = db().prepare(`
    SELECT id FROM agendamentos
    WHERE confirmacao_enviada = 0 AND estado IN ('marcado','confirmado') AND inicio > ?`).all(agora);
  let enviados = 0;
  for (const { id } of pendentes) {
    const a = ag.obterAgendamento(id);
    db().prepare('UPDATE agendamentos SET confirmacao_enviada = 1 WHERE id = ?').run(id);
    try {
      await wa.enviarTexto(a.telefone, textoConfirmacao(a));
      enviados++;
    } catch (e) {
      if (desligado(e)) db().prepare('UPDATE agendamentos SET confirmacao_enviada = 0 WHERE id = ?').run(id);
      console.error(`Falha ao enviar confirmação da marcação ${id}:`, e.message);
      continue;
    }
    if (a.origem === 'online' && config.adminTelefone) {
      await wa.enviarTexto(config.adminTelefone,
        `🆕 Nova marcação online: ${a.cliente || ''} (+${a.telefone})\n${a.servico} — ${ag.fmtDia(a.inicio)} às ${ag.fmtHora(a.inicio)}`)
        .catch((e) => console.error('Aviso à dona:', e.message));
    }
  }
  return enviados;
}

async function enviarLembretes(agora) {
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
    const pedirConfirmacao = config.botAtivo && h === maior && a.estado === 'marcado';
    const texto = textoLembrete(a, h, pedirConfirmacao);

    // Marca primeiro, para nunca enviar em duplicado se o envio falhar a meio
    const novos = [...new Set([...jaEnviados, ...devidos])];
    db().prepare('UPDATE agendamentos SET lembretes_enviados = ? WHERE id = ?').run(JSON.stringify(novos), a.id);

    try {
      if (config.whatsapp.templateLembrete && !wa.usaQr()) {
        await wa.enviarTemplate(a.telefone, config.whatsapp.templateLembrete,
          [a.cliente || '', a.servico, ag.fmtDia(a.inicio), ag.fmtHora(a.inicio)], texto);
      } else {
        await wa.enviarTexto(a.telefone, texto);
      }
      if (pedirConfirmacao) bot.definirEstado(a.telefone, 'lembrete', { agendamentoId: a.id });
      enviados++;
    } catch (e) {
      // WhatsApp desligado: nada foi enviado, tenta outra vez no próximo minuto
      if (desligado(e)) {
        db().prepare('UPDATE agendamentos SET lembretes_enviados = ? WHERE id = ?').run(JSON.stringify(jaEnviados), a.id);
      }
      console.error(`Falha ao enviar lembrete da marcação ${a.id}:`, e.message);
    }
  }
  return enviados;
}

// As verificações correm uma de cada vez, para nunca enviar a mesma mensagem duas vezes
let corrente = Promise.resolve(0);
function verificar(agora) {
  corrente = corrente.catch(() => 0).then(async () => {
    const t = agora ?? Date.now();
    return (await enviarConfirmacoes(t)) + (await enviarLembretes(t));
  });
  return corrente;
}

function iniciar() {
  const tick = () => verificar().catch((e) => console.error('Erro nas mensagens automáticas:', e));
  tick();
  return setInterval(tick, 60 * 1000);
}

module.exports = { verificar, iniciar, textoLembrete, textoConfirmacao };
