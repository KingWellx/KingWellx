# Marcações de Sobrancelhas & Pestanas

Página de marcação online com **confirmação automática por WhatsApp**.

## Como funciona

1. A cliente abre o link da página (no Instagram, no Google, na bio…).
2. Escolhe o **serviço → dia → hora**, e indica o nome e o telemóvel.
3. Recebe logo a **confirmação no WhatsApp**, enviada do número do negócio, com um link para
   ver ou cancelar a marcação.
4. Na véspera recebe um **lembrete** (pode desligar).
5. Você recebe um aviso de cada marcação e gere tudo no **painel**.

O WhatsApp **não responde automaticamente** às mensagens: as conversas continuam a ser suas.
(Se um dia quiser um menu automático no WhatsApp, basta `BOT_ATIVO=true`.)

## Páginas

| Endereço | Para quem |
|---|---|
| `/` | Clientes: fazer uma marcação |
| `/m/<código>` | Clientes: ver ou cancelar a marcação (link enviado no WhatsApp) |
| `/admin` | Você: agenda, marcações manuais, serviços e preços, bloqueios, ligação ao WhatsApp |

## Experimentar no computador

```bash
npm install
```

```bash
cp .env.example .env
```

Para testar sem WhatsApp, ponha `WHATSAPP_PROVEDOR=meta` no `.env` (sem token fica em modo
simulador: as mensagens aparecem só no terminal).

```bash
npm start
```

Abra http://localhost:3000 (página de marcação) e http://localhost:3000/admin
(qualquer utilizador, senha = `ADMIN_SENHA`).

Testes automáticos: `npm test`

## Pôr a funcionar a sério

Siga o **[guia passo a passo](GUIA-WHATSAPP.md)**: servidor na Hetzner (~6 €/mês, ou grátis na Oracle Cloud), endereço com
HTTPS grátis e ligação do seu WhatsApp Business por QR code.

## Estrutura

| Ficheiro | Função |
|---|---|
| `public/marcar.html` | Página de marcação |
| `public/marcacao.html` | Página "a minha marcação" (ver/cancelar) |
| `public/admin.html` | Painel de gestão |
| `src/server.js` | Servidor e API |
| `src/agenda.js` | Regras: horários livres, marcações, conflitos |
| `src/lembretes.js` | Confirmações e lembretes por WhatsApp (verifica a cada minuto) |
| `src/whatsapp-qr.js` | Ligação ao WhatsApp por QR code |
| `src/whatsapp.js` | Envio de mensagens (QR code, Meta ou 360dialog) |
| `src/bot.js` | Menu automático no WhatsApp (desligado por omissão) |
| `src/db.js` | Base de dados SQLite (cria-se sozinha em `data/`) |

Requer Node.js 22.13 ou superior.
