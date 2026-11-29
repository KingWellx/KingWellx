# Agenda de Sobrancelhas & Pestanas com WhatsApp

Sistema de agendamentos com **chatbot no WhatsApp**, **lembretes automáticos** e **painel de gestão**.

## O que faz

**Para a cliente (pelo WhatsApp)**
- Menu automático: agendar, ver marcações, cancelar, preços, falar com a atendente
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

## Ligar ao WhatsApp real (WhatsApp Cloud API da Meta)

1. Crie uma app em https://developers.facebook.com → tipo **Business** → adicione o produto **WhatsApp**.
2. Em *WhatsApp → API Setup* copie o **Phone number ID** e gere um **token permanente**
   (System User no Business Manager) → `WHATSAPP_PHONE_NUMBER_ID` e `WHATSAPP_TOKEN`.
3. Em *App settings → Basic* copie o **App secret** → `WHATSAPP_APP_SECRET`.
4. Publique o servidor num endereço HTTPS (Render, Railway, VPS…). Em *WhatsApp → Configuration*:
   - Callback URL: `https://o-seu-dominio/webhook`
   - Verify token: o mesmo de `WHATSAPP_VERIFY_TOKEN`
   - Subscreva o campo **messages**.
5. Adicione o seu número de negócio verdadeiro e verifique-o.

### ⚠️ Lembretes e a regra das 24h
O WhatsApp só permite mensagens livres até 24h após a última mensagem da cliente.
Lembretes enviados depois disso precisam de um **template aprovado** pela Meta. Crie um template
(categoria *Utility*), por exemplo:

> Olá {{1}}! Lembrete da sua marcação de {{2}} em {{3}} às {{4}}. Responda 1 para confirmar ou 2 para cancelar.

e defina `WHATSAPP_TEMPLATE_LEMBRETE` com o nome do template.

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
