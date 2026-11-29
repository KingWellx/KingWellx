# Guia: pôr a página de marcações online (grátis)

No fim deste guia terá:
- a página de marcação em `https://o-seu-nome.duckdns.org`
- o painel em `https://o-seu-nome.duckdns.org/admin`
- as confirmações a sair **do seu número de WhatsApp Business**

Custo: **0 €**. Tempo: cerca de 1 hora.

> ⚠️ **Sobre o WhatsApp por QR code:** o sistema liga-se ao seu WhatsApp Business como um
> "dispositivo ligado" (como o WhatsApp Web). É grátis e continua a usar a app normalmente, mas
> **não é uma ligação oficial**: o WhatsApp pode bloquear números que enviam mensagens automáticas.
> O risco é baixo neste uso (só mensagens para clientes que acabaram de marcar), mas existe.
> Ver as boas práticas no fim.

---

## Passo 1 — Criar o servidor grátis na Oracle Cloud

1. Crie conta em https://www.oracle.com/cloud/free/ (**"Start for free"**).
   - Pede um cartão **só para verificar a identidade**. A conta "Always Free" não cobra nada.
   - Na **região**, escolha uma perto de si (ex.: *Spain Central – Madrid*). Não dá para mudar depois.
2. No painel da Oracle: **☰ → Compute → Instances → Create instance**.
   - **Name:** `agenda`
   - **Image:** clique em *Change image* → **Ubuntu** (24.04).
   - **Shape:** *Change shape* → **Ampere → VM.Standard.A1.Flex** com 1 OCPU e 6 GB.
     Se disser que não há capacidade, escolha **AMD → VM.Standard.E2.1.Micro**, que também é grátis e chega.
   - **SSH keys:** *Generate a key pair for me* → **Save private key** (guarde bem este ficheiro).
   - Clique em **Create**. Quando ficar verde (*Running*), copie o **Public IP address**.
3. Abrir as portas do site: na página da instância, clique na **Subnet** → **Security Lists** →
   **Default Security List** → **Add Ingress Rules**:
   - Source CIDR `0.0.0.0/0`, IP Protocol TCP, Destination Port Range **`80,443`** → **Add**.

## Passo 2 — Endereço grátis com DuckDNS

1. Entre em https://www.duckdns.org (com Google ou GitHub).
2. Escreva um nome (ex.: `studioolhar`) → **add domain**. Fica `studioolhar.duckdns.org`.
3. No campo **current ip**, ponha o **IP público** da Oracle → **update ip**.

## Passo 3 — Instalar o sistema no servidor

Ligue-se ao servidor (no Windows use o *PowerShell*; no Mac o *Terminal*), substituindo o caminho
da chave e o IP:

```bash
ssh -i caminho/para/a-chave.key ubuntu@O_SEU_IP
```

(Se disser que a chave tem permissões demasiado abertas, no Mac/Linux corra antes
`chmod 600 caminho/para/a-chave.key`.)

Já dentro do servidor, corra um comando de cada vez:

```bash
sudo iptables -I INPUT 6 -p tcp -m multiport --dports 80,443 -j ACCEPT && sudo netfilter-persistent save
```

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
git clone -b claude/magical-wozniak-vcsqx0 https://github.com/kingwellx/KingWellx.git agenda && cd agenda
```

(Se o repositório for privado, o GitHub pede utilizador e um *token* em vez da senha. Crie-o em
GitHub → Settings → Developer settings → Personal access tokens.)

```bash
cp .env.example .env && nano .env
```

No editor, preencha pelo menos:
- `DOMINIO` e `URL_PUBLICA` com o seu endereço do DuckDNS
- `NOME_NEGOCIO`, `ENDERECO` e o horário
- `ADMIN_SENHA`: uma senha forte, porque o painel fica na internet
- `ADMIN_TELEFONE`: o seu número (ex.: `351912345678`), para receber o aviso de cada marcação

Guarde com **Ctrl+O, Enter** e saia com **Ctrl+X**. Depois:

```bash
sudo docker compose up -d --build
```

Espere 1 a 2 minutos e abra `https://o-seu-nome.duckdns.org`. Deve aparecer a página de marcação. 🎉

## Passo 4 — Ligar o seu WhatsApp Business

1. No computador, abra `https://o-seu-nome.duckdns.org/admin` (utilizador: qualquer; senha: `ADMIN_SENHA`).
2. Vá ao separador **WhatsApp**. Aparece um QR code.
3. No telemóvel do negócio: **WhatsApp Business → ⋮ (ou Definições) → Dispositivos ligados →
   Ligar um dispositivo** e aponte para o QR code.
4. O painel passa a mostrar **✅ Ligado**.

👉 **Teste:** faça uma marcação na página com o seu número pessoal. A confirmação deve chegar
em segundos, enviada do número do negócio.

## Passo 5 — Ajustar e divulgar

- No painel, em **Serviços**, ajuste nomes, preços e durações.
- Em **Bloqueios**, marque férias e folgas.
- Ponha o link `https://o-seu-nome.duckdns.org` na bio do Instagram, no Google Maps e na
  mensagem de ausência do WhatsApp Business.

---

## Boas práticas para não ter problemas com o WhatsApp

- O sistema só envia mensagens a **quem acabou de marcar** (confirmação) e um lembrete na véspera.
  **Não o use para promoções ou envios em massa.**
- As mensagens saem com intervalos e com "a escrever…", para parecerem naturais.
- Abra a app WhatsApp Business no telemóvel com regularidade. Se o telemóvel estiver muito tempo
  sem internet, o WhatsApp desliga os dispositivos ligados. Se isso acontecer, o painel mostra
  outra vez o QR code: basta voltar a ler. As mensagens que ficaram por enviar saem quando voltar a ligar.
- Para reduzir ainda mais as mensagens, pode desligar os lembretes com `LEMBRETES_HORAS=` (vazio).

## Manutenção

Atualizar para uma versão nova:
```bash
cd ~/agenda && git pull && sudo docker compose up -d --build
```

Ver os registos (se algo não funcionar):
```bash
cd ~/agenda && sudo docker compose logs --tail 100 app
```

Cópia de segurança da base de dados (marcações e clientes) para a pasta atual:
```bash
sudo docker compose cp app:/app/data/agenda.db ./copia-agenda.db
```

## Anexo — Ligações oficiais (pagas)

Se um dia preferir a API oficial do WhatsApp (sem risco de bloqueio), o sistema também a suporta:
- **Número dedicado ao bot, ligação direta à Meta:** `WHATSAPP_PROVEDOR=meta` com
  `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` e `WHATSAPP_APP_SECRET`.
  Webhook em `https://o-seu-endereco/webhook/<WEBHOOK_SEGREDO>`.
- **Mesmo número da app (coexistência), através da 360dialog:** `WHATSAPP_PROVEDOR=360dialog` com `D360_API_KEY`
  e `WEBHOOK_SEGREDO`.

Em ambos os casos os lembretes precisam de um modelo de mensagem aprovado pela Meta
(`WHATSAPP_TEMPLATE_LEMBRETE`). Os parâmetros são, por esta ordem: nome, serviço, dia e hora.
