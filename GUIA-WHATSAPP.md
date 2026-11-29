# Guia: pôr o sistema a funcionar no WhatsApp (API oficial da Meta)

Tempo estimado: 1 a 2 horas, a maior parte à espera de aprovações da Meta.

## O que vai precisar

- Uma conta de Facebook (pessoal, serve para entrar no portal da Meta)
- Um **número de telemóvel para o negócio** que possa receber SMS ou chamada para verificação
  - ⚠️ Um número ligado à API **deixa de poder ser usado na app WhatsApp normal**. Se o número que
    quer usar já está no WhatsApp, a Meta pede para apagar essa conta primeiro, ou (em alguns casos,
    para números da app *WhatsApp Business*) oferece uma opção de "coexistência" no momento da ligação.
    Se tiver dúvidas, use um número novo só para o bot.
- Um cartão para pagamentos na Meta (os lembretes são mensagens pagas; as respostas do bot
  às clientes, dentro de 24h, não são)
- Um alojamento para o servidor (passo 2)

---

## Passo 1 — Criar a app na Meta (com número de teste)

1. Entre em https://developers.facebook.com e clique em **As minhas apps → Criar app**.
2. Escolha o caso de uso **"Conectar-se com clientes através do WhatsApp"** (ou tipo **Business**).
3. Associe a app a um **portfólio empresarial** (cria-se ali mesmo, com o nome do seu negócio).
4. No menu da app, vá a **WhatsApp → Configuração da API** (API Setup). Vai ver:
   - um **número de teste** gratuito da Meta
   - o **ID do número de telefone** (Phone number ID) → guarde para `WHATSAPP_PHONE_NUMBER_ID`
   - um **token temporário** (dura 24h, serve só para testar) → `WHATSAPP_TOKEN`
5. Em **"Para"**, adicione o seu telemóvel pessoal como destinatário de teste.

## Passo 2 — Pôr o servidor online

O servidor tem de estar num endereço **HTTPS** público e guardar a base de dados num disco
que não se apague. Duas opções simples:

**Opção A — Railway (mais fácil)**
1. Crie conta em https://railway.app e escolha **New Project → Deploy from GitHub repo** → este repositório.
2. O Railway deteta o `Dockerfile` automaticamente.
3. Em **Settings → Volumes**, adicione um volume montado em `/app/data` (é onde fica a base de dados).
4. Em **Variables**, adicione as variáveis do ficheiro `.env.example` (ver passo 6).
5. Em **Settings → Networking**, clique em **Generate Domain**. Fica com um endereço tipo
   `https://o-seu-projeto.up.railway.app`.

**Opção B — Servidor próprio (VPS)**, com Docker:
```bash
docker build -t agenda .
```
```bash
docker run -d --restart unless-stopped -p 3000:3000 -v agenda-dados:/app/data --env-file .env agenda
```
(e um proxy com HTTPS à frente, por exemplo Caddy ou Nginx + Let's Encrypt).

Confirme que funciona abrindo `https://o-seu-endereco/saude`. Deve aparecer `{"ok":true,...}`.

## Passo 3 — Ligar o webhook

1. Na app da Meta: **WhatsApp → Configuração** (Configuration) → **Webhook → Editar**.
2. **URL de callback:** `https://o-seu-endereco/webhook`
3. **Token de verificação:** invente uma palavra secreta e ponha a mesma em `WHATSAPP_VERIFY_TOKEN`.
4. Clique em **Verificar e guardar**.
5. Em **Campos do webhook**, subscreva **messages**.
6. Em **Definições da app → Básico**, copie a **Chave secreta da app** → `WHATSAPP_APP_SECRET`
   (o servidor usa-a para garantir que as mensagens vêm mesmo da Meta).

👉 **Teste agora:** envie "olá" do seu telemóvel para o número de teste. O bot deve responder com o menu.

## Passo 4 — Token permanente

O token do passo 1 expira em 24h. Para um definitivo:
1. Vá a https://business.facebook.com/settings → **Utilizadores → Utilizadores do sistema → Adicionar**
   (função: Administrador).
2. **Atribuir ativos** → a sua app → controlo total.
3. **Gerar token** → escolha a app → marque as permissões
   `whatsapp_business_messaging` e `whatsapp_business_management` → validade **Nunca**.
4. Substitua `WHATSAPP_TOKEN` por este token e reinicie o servidor.

## Passo 5 — Número real do negócio

1. Em **WhatsApp → Configuração da API**, clique em **Adicionar número de telefone**.
2. Preencha o **nome de apresentação** (o nome que as clientes veem, ex.: *Studio Olhar*). A Meta
   aprova-o, normalmente em poucas horas ou dias.
3. Verifique o número por SMS ou chamada.
4. Copie o novo **ID do número de telefone** para `WHATSAPP_PHONE_NUMBER_ID`.
5. Em **Faturação**, adicione um método de pagamento.

## Passo 6 — Modelo de mensagem para os lembretes

O WhatsApp só deixa o negócio escrever livremente até 24h depois da última mensagem da cliente.
Os lembretes chegam normalmente mais tarde, por isso precisam de um **modelo aprovado**.

1. Vá a **WhatsApp Manager → Modelos de mensagem → Criar modelo**.
2. **Categoria:** Utilidade · **Nome:** `lembrete_marcacao` · **Idioma:** Português (PT)
3. **Corpo** (os números entre chavetas são preenchidos automaticamente, por esta ordem):
   ```
   Olá {{1}}! Lembramos a sua marcação de {{2}} em {{3}} às {{4}}.
   Responda 1 para confirmar presença ou 2 se precisar de cancelar.
   ```
   - {{1}} nome · {{2}} serviço · {{3}} dia · {{4}} hora
4. (Opcional) **Botões → Resposta rápida:** `Confirmo presença` e `Preciso cancelar`.
   O bot entende os dois botões.
5. Submeta. Depois de aprovado, defina:
   ```
   WHATSAPP_TEMPLATE_LEMBRETE=lembrete_marcacao
   WHATSAPP_TEMPLATE_IDIOMA=pt_PT
   ```

## Variáveis a configurar (resumo)

| Variável | Valor |
|---|---|
| `NOME_NEGOCIO` | Nome do seu espaço |
| `ENDERECO` | Morada (aparece na confirmação e nos lembretes) |
| `ADMIN_SENHA` | Senha do painel. **Mude obrigatoriamente!** |
| `ADMIN_TELEFONE` | O seu telemóvel, ex.: `351912345678` (recebe avisos) |
| `HORARIO_ABERTURA` / `HORARIO_FECHO` / `PAUSA_*` / `DIAS_FUNCIONAMENTO` | O seu horário |
| `WHATSAPP_TOKEN` | Token permanente (passo 4) |
| `WHATSAPP_PHONE_NUMBER_ID` | ID do número (passo 5) |
| `WHATSAPP_VERIFY_TOKEN` | A palavra secreta do webhook (passo 3) |
| `WHATSAPP_APP_SECRET` | Chave secreta da app (passo 3) |
| `WHATSAPP_TEMPLATE_LEMBRETE` | `lembrete_marcacao` (passo 6) |

## Bom saber

- **Avisos para si (`ADMIN_TELEFONE`)**: a regra das 24h também se aplica a si. Os avisos
  de novas marcações só chegam se tiver escrito ao número do negócio nas últimas 24h. Uma dica é
  mandar um "olá" de manhã. De qualquer forma, tudo aparece sempre no painel.
- **Responder pessoalmente**: no painel, separador **Conversas**. Quando uma cliente escolhe
  "5 – Falar com a atendente", o bot fica em silêncio 12h nessa conversa.
- **Painel**: `https://o-seu-endereco/` (qualquer utilizador, senha = `ADMIN_SENHA`).
- **Link para as clientes**: `https://wa.me/351XXXXXXXXX?text=Olá` (ponha no Instagram e no Google).
