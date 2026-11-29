// Configuração lida das variáveis de ambiente (ver .env.example)
process.env.TZ = process.env.TZ || 'Europe/Lisbon';

const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);

module.exports = {
  port: Number(env('PORT', 3000)),
  dbPath: env('DB_PATH', 'data/agenda.db'),
  nomeNegocio: env('NOME_NEGOCIO', 'Studio Olhar'),
  slogan: env('SLOGAN', 'Sobrancelhas & pestanas'),
  endereco: env('ENDERECO', ''),
  telefoneNegocio: env('TELEFONE_NEGOCIO', ''), // para o botão "Falar no WhatsApp" na página (ex: 351912345678)
  urlPublica: env('URL_PUBLICA', ''), // ex: https://agenda.studioolhar.pt (usado nos links das mensagens)
  // false = o WhatsApp serve só para enviar confirmações e lembretes; as mensagens recebidas são para si
  botAtivo: env('BOT_ATIVO', 'false') === 'true',
  // Até quantas horas antes a cliente pode cancelar sozinha pelo link
  cancelamentoMinHoras: Number(env('CANCELAMENTO_MIN_HORAS', 24)),
  moeda: env('MOEDA', 'EUR'),
  locale: env('LOCALE', 'pt-PT'),

  // Horário de funcionamento
  abertura: env('HORARIO_ABERTURA', '09:00'),
  fecho: env('HORARIO_FECHO', '19:00'),
  pausaInicio: env('PAUSA_INICIO', '13:00'), // almoço (deixe vazio para não ter pausa)
  pausaFim: env('PAUSA_FIM', '14:00'),
  diasFuncionamento: env('DIAS_FUNCIONAMENTO', '2,3,4,5,6') // 0=Dom ... 6=Sáb
    .split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n)),
  intervaloSlots: Number(env('INTERVALO_SLOTS', 30)), // minutos
  antecedenciaMinimaMin: Number(env('ANTECEDENCIA_MINIMA_MIN', 120)),
  diasParaAgendar: Number(env('DIAS_PARA_AGENDAR', 14)),

  // Lembretes (horas antes)
  lembretes: env('LEMBRETES_HORAS', '24').split(',').map(Number).filter(Boolean).sort((a, b) => b - a),

  // WhatsApp Cloud API (Meta)
  whatsapp: {
    // 'qrcode' = mesmo número da app, grátis, não oficial (Baileys)
    // 'meta' = ligação direta à Cloud API; '360dialog' = através do parceiro (coexistência oficial)
    provedor: env('WHATSAPP_PROVEDOR', 'meta').toLowerCase(),
    d360ApiKey: env('D360_API_KEY', ''),
    d360Url: env('D360_URL', 'https://waba-v2.360dialog.io'),
    // Segredo no endereço do webhook (/webhook/<segredo>) — obrigatório com 360dialog
    webhookSegredo: env('WEBHOOK_SEGREDO', ''),
    token: env('WHATSAPP_TOKEN', ''),
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID', ''),
    verifyToken: env('WHATSAPP_VERIFY_TOKEN', 'troque-este-token'),
    appSecret: env('WHATSAPP_APP_SECRET', ''),
    apiVersion: env('WHATSAPP_API_VERSION', 'v21.0'),
    // Template aprovado para lembretes fora da janela de 24h (opcional)
    templateLembrete: env('WHATSAPP_TEMPLATE_LEMBRETE', ''),
    templateIdioma: env('WHATSAPP_TEMPLATE_IDIOMA', 'pt_PT'),
  },

  adminTelefone: env('ADMIN_TELEFONE', ''), // recebe avisos de novas marcações (ex: 351912345678)
  adminSenha: env('ADMIN_SENHA', 'admin'),
  pausaHumanoHoras: Number(env('PAUSA_ATENDENTE_HORAS', 12)),
};
