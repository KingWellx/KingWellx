// Chatbot de atendimento por WhatsApp (máquina de estados com menus numerados)
const { get: db } = require('./db');
const config = require('./config');
const ag = require('./agenda');

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const SAUDACOES = ['oi', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'hello', 'hi', 'menu', 'inicio', '0', 'voltar'];

function lerConversa(telefone) {
  let c = db().prepare('SELECT * FROM conversas WHERE telefone = ?').get(telefone);
  if (!c) {
    db().prepare('INSERT INTO conversas (telefone, atualizado_em) VALUES (?, ?)').run(telefone, Date.now());
    c = db().prepare('SELECT * FROM conversas WHERE telefone = ?').get(telefone);
  }
  return { ...c, dados: JSON.parse(c.dados || '{}') };
}

function salvar(telefone, estado, dados = {}, humanoAte) {
  const sets = ['estado = ?', 'dados = ?', 'atualizado_em = ?'];
  const vals = [estado, JSON.stringify(dados), Date.now()];
  if (humanoAte !== undefined) { sets.push('humano_ate = ?'); vals.push(humanoAte); }
  db().prepare(`UPDATE conversas SET ${sets.join(', ')} WHERE telefone = ?`).run(...vals, telefone);
}

function definirEstado(telefone, estado, dados) {
  lerConversa(telefone);
  salvar(telefone, estado, dados);
}

const escolha = (texto, max) => {
  const n = Number.parseInt(norm(texto), 10);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

// ---------- Textos ----------
function textoMenu(nome) {
  return [
    `Olá${nome ? `, ${nome.split(' ')[0]}` : ''}! 👋 Seja bem-vindo(a) ao *${config.nomeNegocio}* ✨`,
    'Como posso ajudar? Responda com o número:',
    '',
    '1️⃣ Fazer uma marcação',
    '2️⃣ Ver as minhas marcações',
    '3️⃣ Cancelar uma marcação',
    '4️⃣ Serviços e preços',
    '5️⃣ Falar com a atendente',
  ].join('\n');
}

function textoServicos(numerado) {
  const servicos = ag.listarServicos();
  let cat = '';
  const linhas = [];
  servicos.forEach((s, i) => {
    if (s.categoria !== cat) { cat = s.categoria; linhas.push('', `*${cat}*`); }
    linhas.push(`${numerado ? `${i + 1}. ` : '• '}${s.nome} — ${ag.fmtPreco(s.preco)} (${ag.fmtDuracao(s.duracao_min)})`);
  });
  return { servicos, texto: linhas.join('\n').trim() };
}

const RODAPE = '\n\n_0 para voltar ao menu_';

// ---------- Fluxos ----------
function menu(telefone, nome) {
  salvar(telefone, 'menu', {});
  return [textoMenu(nome)];
}

function iniciarAgendamento(telefone) {
  const { servicos, texto } = textoServicos(true);
  salvar(telefone, 'escolher_servico', { servicos: servicos.map((s) => s.id) });
  return [`Qual serviço deseja? 💖\n\n${texto}${RODAPE}`];
}

function mostrarDias(telefone, servicoId, agora) {
  const dias = ag.diasDisponiveis(servicoId, agora);
  const s = ag.obterServico(servicoId);
  if (!dias.length) {
    salvar(telefone, 'menu', {});
    return [`😔 Não há horários livres para *${s.nome}* nos próximos ${config.diasParaAgendar} dias. Escreva 5 para falar com a atendente.`];
  }
  salvar(telefone, 'escolher_dia', { servicoId, dias });
  const linhas = dias.map((d, i) => `${i + 1}. ${ag.fmtDia(d)}`);
  return [`*${s.nome}* ✅\nEscolha o dia:\n\n${linhas.join('\n')}${RODAPE}`];
}

function mostrarHoras(telefone, dados, dia, agora) {
  const horas = ag.horariosLivres(dados.servicoId, dia, agora).slice(0, 20);
  if (!horas.length) return mostrarDias(telefone, dados.servicoId, agora);
  salvar(telefone, 'escolher_hora', { ...dados, dia, horas });
  const linhas = horas.map((h, i) => `${i + 1}. ${ag.fmtHora(h)}`);
  return [`📅 ${ag.fmtDia(dia)}\nHorários disponíveis:\n\n${linhas.join('\n')}${RODAPE}`];
}

function pedirConfirmacao(telefone, dados) {
  const s = ag.obterServico(dados.servicoId);
  salvar(telefone, 'confirmar', dados);
  const prev = { servico: s.nome, inicio: dados.inicio, duracao_min: s.duracao_min, preco: s.preco };
  return [`Confirma a marcação?\n\n${ag.resumo(prev)}\n\n1️⃣ Sim, confirmar\n2️⃣ Não, escolher outro horário`];
}

function listarMeus(telefone, agora) {
  const lista = ag.proximosDoCliente(telefone, agora);
  salvar(telefone, 'menu', {});
  if (!lista.length) return ['Não tem marcações futuras. Escreva *1* para marcar 😊'];
  const blocos = lista.map((a) => `${ag.resumo(a)}\n${a.estado === 'confirmado' ? '✅ Confirmado' : '🕒 Marcado'}`);
  return [`As suas próximas marcações:\n\n${blocos.join('\n\n')}${RODAPE}`];
}

function iniciarCancelamento(telefone, agora) {
  const lista = ag.proximosDoCliente(telefone, agora);
  if (!lista.length) { salvar(telefone, 'menu', {}); return ['Não tem marcações para cancelar.']; }
  salvar(telefone, 'cancelar', { ids: lista.map((a) => a.id) });
  const linhas = lista.map((a, i) => `${i + 1}. ${a.servico} — ${ag.fmtDia(a.inicio)} às ${ag.fmtHora(a.inicio)}`);
  return [`Qual deseja cancelar?\n\n${linhas.join('\n')}${RODAPE}`];
}

function cancelar(telefone, id) {
  const a = ag.mudarEstado(id, 'cancelado');
  salvar(telefone, 'menu', {});
  return {
    respostas: [`❌ Marcação cancelada:\n${a.servico} — ${ag.fmtDia(a.inicio)} às ${ag.fmtHora(a.inicio)}\n\nQuando quiser remarcar, escreva *1* 💖`],
    avisos: [`❌ Cancelamento: ${a.cliente || a.telefone} (${a.telefone})\n${a.servico} — ${ag.fmtDia(a.inicio)} às ${ag.fmtHora(a.inicio)}`],
  };
}

function finalizar(telefone, dados, agora) {
  const cliente = ag.obterCliente(telefone);
  try {
    const a = ag.criarAgendamento({ telefone, nome: cliente?.nome, servicoId: dados.servicoId, inicio: dados.inicio, agora });
    salvar(telefone, 'menu', {});
    return {
      respostas: [
        `🎉 Marcação feita!\n\n${ag.resumo(a)}${config.endereco ? `\n📍 ${config.endereco}` : ''}\n\nVai receber um lembrete antes do horário. Até breve! ✨`,
      ],
      avisos: [`🆕 Nova marcação: ${a.cliente || telefone} (${telefone})\n${a.servico} — ${ag.fmtDia(a.inicio)} às ${ag.fmtHora(a.inicio)}`],
    };
  } catch (e) {
    if (e.code !== 'OCUPADO') throw e;
    const r = mostrarHoras(telefone, dados, dados.dia, agora);
    return { respostas: ['😕 Esse horário acabou de ficar ocupado. Escolha outro:', ...r] };
  }
}

/**
 * Processa uma mensagem recebida.
 * @returns {{respostas: string[], avisos: string[]}} respostas para a cliente e avisos para a dona do negócio
 */
function processar(telefone, texto, { nomePerfil, agora = Date.now() } = {}) {
  const conv = lerConversa(telefone);
  const t = norm(texto);
  const cliente = ag.obterCliente(telefone);
  const nome = cliente?.nome || null;
  const R = (respostas, avisos = []) => ({ respostas, avisos });

  // Modo atendente humano: o bot fica em silêncio até expirar ou a cliente pedir "menu"
  if (conv.humano_ate > agora) {
    if (t === 'menu') { salvar(telefone, 'menu', {}, 0); return R([textoMenu(nome)]); }
    return R([]);
  }

  if (SAUDACOES.includes(t) && conv.estado !== 'pedir_nome') return R(menu(telefone, nome));

  switch (conv.estado) {
    case 'escolher_servico': {
      const n = escolha(texto, conv.dados.servicos.length);
      if (!n) return R(['Por favor responda com o número do serviço.' + RODAPE]);
      return R(mostrarDias(telefone, conv.dados.servicos[n - 1], agora));
    }
    case 'escolher_dia': {
      const n = escolha(texto, conv.dados.dias.length);
      if (!n) return R(['Responda com o número do dia.' + RODAPE]);
      return R(mostrarHoras(telefone, conv.dados, conv.dados.dias[n - 1], agora));
    }
    case 'escolher_hora': {
      const n = escolha(texto, conv.dados.horas.length);
      if (!n) return R(['Responda com o número do horário.' + RODAPE]);
      const dados = { ...conv.dados, inicio: conv.dados.horas[n - 1] };
      delete dados.horas;
      if (!nome) {
        salvar(telefone, 'pedir_nome', dados);
        const sugestao = nomePerfil ? `\n(ou responda *1* para usar "${nomePerfil}")` : '';
        return R([`Para finalizar, qual é o seu nome? 😊${sugestao}`]);
      }
      return R(pedirConfirmacao(telefone, dados));
    }
    case 'pedir_nome': {
      const nomeNovo = t === '1' && nomePerfil ? nomePerfil : String(texto).trim().slice(0, 60);
      if (nomeNovo.length < 2) return R(['Pode escrever o seu nome, por favor?']);
      ag.definirNomeCliente(telefone, nomeNovo);
      return R(pedirConfirmacao(telefone, conv.dados));
    }
    case 'confirmar': {
      if (t === '1' || t === 'sim' || t === 's') return finalizar(telefone, conv.dados, agora);
      if (t === '2' || t === 'nao' || t === 'n') return R(mostrarDias(telefone, conv.dados.servicoId, agora));
      return R(['Responda *1* para confirmar ou *2* para escolher outro horário.']);
    }
    case 'cancelar': {
      const n = escolha(texto, conv.dados.ids.length);
      if (!n) return R(['Responda com o número da marcação.' + RODAPE]);
      return cancelar(telefone, conv.dados.ids[n - 1]);
    }
    case 'lembrete': {
      const a = ag.obterAgendamento(conv.dados.agendamentoId);
      if (a && ['marcado', 'confirmado'].includes(a.estado)) {
        // Aceita "1", "sim" ou o texto dos botões do template ("Confirmo presença", "Preciso cancelar")
        if (['1', 'sim', 's'].includes(t) || t.startsWith('1 ') || t.startsWith('confirm')) {
          ag.mudarEstado(a.id, 'confirmado');
          salvar(telefone, 'menu', {});
          return R([`✅ Obrigada! Presença confirmada para ${ag.fmtDia(a.inicio)} às ${ag.fmtHora(a.inicio)}. Até lá! 💖`],
            [`✅ ${a.cliente || telefone} confirmou ${a.servico} — ${ag.fmtDia(a.inicio)} às ${ag.fmtHora(a.inicio)}`]);
        }
        if (['2', 'nao'].includes(t) || t.startsWith('2 ') || t.includes('cancel')) return cancelar(telefone, a.id);
      }
      break; // qualquer outra coisa: trata como menu
    }
    default:
      break;
  }

  // Estado "menu"/"inicio" ou resposta fora de contexto
  if (t === '1' || t.includes('agendar') || t.includes('marcar')) return R(iniciarAgendamento(telefone));
  if (t === '2' || t.includes('meus')) return R(listarMeus(telefone, agora));
  if (t === '3' || t.includes('cancel')) return R(iniciarCancelamento(telefone, agora));
  if (t === '4' || t.includes('preco') || t.includes('servico') || t.includes('valor')) {
    salvar(telefone, 'menu', {});
    return R([`💖 *Serviços e preços*\n\n${textoServicos(false).texto}\n\nEscreva *1* para marcar.`]);
  }
  if (t === '5' || t.includes('atendente') || t.includes('humano')) {
    salvar(telefone, 'menu', {}, agora + config.pausaHumanoHoras * 60 * ag.MIN);
    return R(['👩 Certo! A atendente vai responder assim que possível. (Para voltar ao menu automático, escreva *menu*.)'],
      [`🙋 ${nome || nomePerfil || telefone} (${telefone}) pediu para falar com a atendente.`]);
  }
  return R(menu(telefone, nome));
}

/** A dona respondeu pela app: o bot fica calado nesta conversa durante PAUSA_ATENDENTE_HORAS */
function pausarParaHumano(telefone, agora = Date.now()) {
  const conv = lerConversa(telefone);
  salvar(telefone, 'menu', {}, Math.max(conv.humano_ate, agora + config.pausaHumanoHoras * 60 * ag.MIN));
}

module.exports = { processar, definirEstado, pausarParaHumano, norm };
