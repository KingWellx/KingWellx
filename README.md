# Agenda de Sobrancelhas & Pestanas com WhatsApp

Sistema de agendamentos com **chatbot no WhatsApp**, **lembretes automáticos** e **painel de gestão**.

## O que faz

**Para a cliente (pelo WhatsApp)**
- Menu automático: marcar, ver marcações, cancelar, preços, falar com a atendente
- Escolhe serviço → dia → horário (só aparecem horários realmente livres)
- Recebe lembrete **24h antes** (com botão 1 = confirmo / 2 = cancelar) e **2h antes**
- Ao pedir "atendente", o bot fica em silêncio para a dona responder pessoalmente

**Para a dona do negócio (painel web)**
- Agenda do dia/semana com estados: marcado, confirmado, concluído, faltou, cancelado
- Marcações manuais (telefone/balcão), sem conflitos de horário
- Gestão de serviços, preços e durações
- Bloqueio de horários (férias, folgas)
- Caixa de conversas para responder às clientes
- Aviso no próprio WhatsApp de cada nova marcação, cancelamento ou pedido de atendente

## Começar (5 minutos)

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm start
```

Abra http://localhost:3000 (utilizador: qualquer, senha: `ADMIN_SENHA`).
Sem credenciais da Meta, o sistema corre em **modo simulador**: abra
http://localhost:3000/simulador.html e converse com o bot como se fosse uma cliente.

Testes automáticos: `npm test`

## Ligar ao WhatsApp real

Siga o **[guia passo a passo](GUIA-WHATSAPP.md)**. O sistema liga-se ao **mesmo número da app
WhatsApp Business** (coexistência, através da 360dialog): o bot responde às clientes e, quando a dona
responde pela app, o bot fica calado nessa conversa. Também suporta ligação direta à Meta com um
número dedicado.

## Estrutura

| Ficheiro | Função |
|---|---|
| `src/server.js` | Servidor, webhook do WhatsApp, API do painel |
| `src/bot.js` | Conversa do chatbot (menus e estados) |
| `src/agenda.js` | Regras: horários livres, marcações, conflitos |
| `src/lembretes.js` | Envio automático de lembretes (verifica a cada minuto) |
| `src/whatsapp.js` | Envio pela Cloud API / modo simulador |
| `src/db.js` | Base de dados SQLite (cria-se sozinha em `data/`) |
| `public/` | Painel admin e simulador |

Requer Node.js 22.13 ou superior (usa o SQLite incluído no Node).
