# Guia: ligar o bot ao seu WhatsApp Business (mesmo número)

Este guia liga o sistema ao **número que já usa na app WhatsApp Business**, sem deixar de usar a app.
A Meta chama a isto **coexistência**. Só é possível através de um parceiro oficial da Meta. Usamos
a **360dialog**, mas o sistema funciona também com ligação direta à Meta (ver o fim do guia).

## Como fica a funcionar

- As clientes escrevem para o seu número de sempre. O **bot responde sozinho** com o menu,
  faz marcações, cancela e envia lembretes.
- **Continua a ver tudo na app WhatsApp Business** e pode responder quando quiser.
- **Quando responde pela app a uma cliente, o bot fica calado nessa conversa** durante 12h
  (`PAUSA_ATENDENTE_HORAS`), para não se meter. Se a cliente escrever *menu*, o bot volta.
- Todas as conversas (as do bot e as suas) ficam no separador **Conversas** do painel.

⚠️ **O bot responde a todas as mensagens** que não estejam numa conversa sua recente. Uma cliente
habitual que escreva "olá" recebe o menu automático. Se preferir outro comportamento (por exemplo,
o bot só responder a quem escrever "marcar"), é fácil de mudar. Basta pedir.

## Antes de começar

- App **WhatsApp Business** atualizada (versão 2.24.17 ou superior). Veja em
  *Definições → Ajuda → Informação da app*.
- Uma conta no **Facebook** e um **portfólio empresarial** da Meta (cria-se durante o processo).
- Um cartão para pagamentos (os lembretes enviados pelo sistema são mensagens pagas à Meta;
  as mensagens que envia pela app continuam grátis).
- O servidor já online (passo 1).

Segundo a documentação dos parceiros, convém saber três coisas sobre a coexistência:
- **O WhatsApp Web e os outros dispositivos ligados são desligados** durante a ligação. Fica só
  o telemóvel principal. Pode voltar a ligá-los depois, mas confirme com a 360dialog se as
  mensagens enviadas a partir deles também chegam ao sistema.
- **Tem de abrir a app WhatsApp Business pelo menos de 13 em 13 dias** para a ligação se manter ativa.
- Não apague nem volte a registar o número na app enquanto estiver ligado.

---

## Passo 1 — Pôr o servidor online

O servidor tem de estar num endereço **HTTPS** público, com um disco que não se apague.

**Railway (mais fácil)**
1. Crie conta em https://railway.app → **New Project → Deploy from GitHub repo** → este repositório.
2. O Railway usa o `Dockerfile` automaticamente.
3. **Settings → Volumes**: adicione um volume montado em `/app/data`.
4. **Settings → Networking → Generate Domain**. Fica com um endereço tipo `https://agenda-xxxx.up.railway.app`.
5. Em **Variables**, comece por estas (as do WhatsApp vêm nos passos seguintes):
   ```
   NOME_NEGOCIO=O nome do seu espaço
   ENDERECO=A sua morada
   ADMIN_SENHA=uma-senha-forte
   WEBHOOK_SEGREDO=uma-frase-longa-e-aleatoria-sem-espacos
   ```
6. Abra `https://o-seu-endereco/saude`. Deve aparecer `{"ok":true,...}`.

(Alternativa: qualquer servidor com Docker, ver o fim do guia.)

## Passo 2 — Ligar o número através da 360dialog

1. Crie conta em https://hub.360dialog.com e escolha um plano (a 360dialog cobra uma mensalidade
   pelo número; veja os preços no site).
2. Comece a ligação do número. Quando perguntar se o número **já está em uso no WhatsApp**,
   escolha a opção de **ligar o número da app WhatsApp Business** (coexistência).
3. Siga o assistente da Meta que se abre: entre com o Facebook, crie ou escolha o portfólio
   empresarial e indique o seu número.
4. No telemóvel, a app WhatsApp Business mostra um pedido (ou um QR code a ler) para autorizar
   a ligação. Aceite.
5. No fim, na 360dialog, gere a **API key** desse número e guarde-a.

> Os nomes exatos dos botões podem variar, porque a 360dialog e a Meta mudam o assistente com
> alguma frequência. Se ficar com dúvidas, o suporte da 360dialog ajuda nesta parte.

## Passo 3 — Ligar a 360dialog ao servidor

1. No Railway, acrescente as variáveis:
   ```
   WHATSAPP_PROVEDOR=360dialog
   D360_API_KEY=a-api-key-do-passo-2
   ```
   e reinicie. Nos registos deve aparecer `✅ WhatsApp configurado (360dialog)`.
2. Na 360dialog, defina o **webhook** do número para:
   ```
   https://o-seu-endereco/webhook/O-SEU-WEBHOOK_SEGREDO
   ```
   (é o endereço do passo 1, mais `/webhook/` e a frase de `WEBHOOK_SEGREDO`).
   - Pode fazê-lo no painel da 360dialog ou com este comando (confirme o endereço na
     documentação da 360dialog, em *Webhooks*):
     ```bash
     curl -X POST https://waba-v2.360dialog.io/v1/configs/webhook -H "D360-API-KEY: A_SUA_API_KEY" -H "Content-Type: application/json" -d '{"url":"https://o-seu-endereco/webhook/O-SEU-WEBHOOK_SEGREDO"}'
     ```
   - Se gerar uma API key nova, o webhook é apagado e tem de o definir outra vez.
3. Confirme com a 360dialog que os **ecos de mensagens da app** (`smb_message_echoes`) estão
   ativos para o número. É isto que faz o bot calar-se quando responde pela app.

👉 **Teste:** de outro telemóvel, escreva "olá" para o número do negócio. O bot deve responder com
o menu, e a conversa aparece também na sua app. Depois responda-lhe pela app e escreva outra
coisa do outro telemóvel: o bot deve ficar calado.

## Passo 4 — Modelo de mensagem para os lembretes

O WhatsApp só deixa o negócio escrever livremente até 24h depois da última mensagem da cliente.
Os lembretes chegam normalmente mais tarde, por isso precisam de um **modelo aprovado** pela Meta.
Na 360dialog (secção de *Templates*) ou no WhatsApp Manager da Meta:

1. **Categoria:** Utilidade · **Nome:** `lembrete_marcacao` · **Idioma:** Português (PT)
2. **Corpo** (os números entre chavetas são preenchidos automaticamente, por esta ordem):
   ```
   Olá {{1}}! Lembramos a sua marcação de {{2}} em {{3}} às {{4}}.
   Responda 1 para confirmar presença ou 2 se precisar de cancelar.
   ```
   {{1}} nome · {{2}} serviço · {{3}} dia · {{4}} hora
3. (Opcional) **Botões de resposta rápida:** `Confirmo presença` e `Preciso cancelar`. O bot entende os dois.
4. Depois de aprovado, acrescente:
   ```
   WHATSAPP_TEMPLATE_LEMBRETE=lembrete_marcacao
   WHATSAPP_TEMPLATE_IDIOMA=pt_PT
   ```

## Passo 5 — Ajustar ao seu negócio

| Variável | Para quê |
|---|---|
| `HORARIO_ABERTURA`, `HORARIO_FECHO` | Ex.: `09:00` e `19:00` |
| `PAUSA_INICIO`, `PAUSA_FIM` | Almoço (deixe vazio se não fechar) |
| `DIAS_FUNCIONAMENTO` | `0`=Dom … `6`=Sáb, ex.: `2,3,4,5,6` (terça a sábado) |
| `ANTECEDENCIA_MINIMA_MIN` | Com quanta antecedência aceita marcações (minutos) |
| `PAUSA_ATENDENTE_HORAS` | Quanto tempo o bot fica calado depois de responder pela app |
| `ADMIN_TELEFONE` | Um **segundo** telemóvel seu para receber avisos de marcações. Deixe vazio se não tiver: vê tudo na app e no painel |

Os serviços, preços e durações mudam-se no painel: `https://o-seu-endereco/` (senha = `ADMIN_SENHA`).

---

## Anexo A — Servidor próprio com Docker

```bash
docker build -t agenda .
```
```bash
docker run -d --restart unless-stopped -p 3000:3000 -v agenda-dados:/app/data --env-file .env agenda
```
Ponha um proxy com HTTPS à frente (Caddy ou Nginx com Let's Encrypt).

## Anexo B — Ligação direta à Meta (sem parceiro, sem coexistência)

Serve para um **número dedicado ao bot**, que deixa de funcionar na app. Em developers.facebook.com:
crie uma app com o produto WhatsApp e obtenha o *Phone number ID* e um token permanente (utilizador
do sistema com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`).
Configure o webhook para `https://o-seu-endereco/webhook/O-SEU-WEBHOOK_SEGREDO`, com o token de
verificação igual a `WHATSAPP_VERIFY_TOKEN`, e subscreva **messages**. Variáveis:
```
WHATSAPP_PROVEDOR=meta
WHATSAPP_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_VERIFY_TOKEN=...
WHATSAPP_APP_SECRET=...
```
