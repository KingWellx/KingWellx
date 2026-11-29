# Guia: pôr a página de marcações online (Hetzner)

No fim deste guia terá:
- a página de marcação em `https://o-seu-nome.duckdns.org`
- o painel em `https://o-seu-nome.duckdns.org/admin`
- as confirmações a sair **do seu número de WhatsApp Business**

Custo: **servidor Hetzner CX23, cerca de 5,50 a 6 € por mês** (confirme o preço na Hetzner).
O endereço e o WhatsApp são grátis. Tempo: cerca de 45 minutos.

> ⚠️ **Sobre o WhatsApp por QR code:** o sistema liga-se ao seu WhatsApp Business como um
> "dispositivo ligado" (como o WhatsApp Web). É grátis e continua a usar a app normalmente, mas
> **não é uma ligação oficial**: o WhatsApp pode bloquear números que enviam mensagens automáticas.
> O risco é baixo neste uso (só mensagens para clientes que acabaram de marcar), mas existe.
> Ver as boas práticas no fim.

---

## Passo 1 — Criar uma chave SSH (no seu computador)

A chave SSH é a "chave de casa" para entrar no servidor, mais segura do que uma senha.

**Windows:** abra o **PowerShell** (procure "PowerShell" no menu Iniciar).
**Mac:** abra o **Terminal**.

Crie a chave (carregue **Enter** em todas as perguntas):

```bash
ssh-keygen -t ed25519
```

Mostre a parte pública da chave, para copiar no passo seguinte.

No Windows (PowerShell):
```bash
type $env:USERPROFILE\.ssh\id_ed25519.pub
```

No Mac:
```bash
cat ~/.ssh/id_ed25519.pub
```

Aparece uma linha a começar por `ssh-ed25519 …`. Deixe a janela aberta, porque vai copiar essa linha.

## Passo 2 — Criar o servidor na Hetzner

1. Crie conta em https://www.hetzner.com/cloud → **Sign up**. A Hetzner pode pedir uma
   verificação de identidade (documento ou pagamento por PayPal) antes de deixar criar servidores.
2. Entre na **Cloud Console** (https://console.hetzner.cloud) → **New project** → dê-lhe um nome
   (ex.: `agenda`) e abra-o.
3. Clique em **Add Server** (ou *Create resource → Servers*) e escolha:
   - **Location:** Nuremberg ou Falkenstein (Alemanha)
   - **Image:** **Ubuntu 24.04**
   - **Type:** *Shared vCPU* → **x86** → **CX23**
   - **Networking:** deixe **Public IPv4** e **IPv6** ligados
   - **SSH keys:** **Add SSH key** → cole a linha `ssh-ed25519 …` do passo 1 → dê-lhe um nome → **Add SSH key**
   - **Firewalls:** **Create firewall** com estas regras de entrada (*Inbound*):
     - TCP **22** (já vem por omissão: é a porta por onde entra no servidor)
     - TCP **80**
     - TCP **443**

     Guarde e selecione essa firewall para o servidor.
   - **Name:** `agenda`
4. Clique em **Create & Buy now**. Em menos de um minuto o servidor está pronto. Copie o
   **endereço IPv4** (ex.: `116.203.x.x`).

> A Hetzner cobra à hora, com um máximo mensal. Se apagar o servidor, deixa de pagar.

## Passo 3 — Endereço grátis com DuckDNS

1. Entre em https://www.duckdns.org (com Google ou GitHub).
2. Escreva um nome (ex.: `studioolhar`) → **add domain**. Fica `studioolhar.duckdns.org`.
3. No campo **current ip**, ponha o **IPv4 do servidor** → **update ip**.

(Se mais tarde comprar um domínio próprio, como `studioolhar.pt`, basta apontá-lo para o mesmo IP
e mudar `DOMINIO` e `URL_PUBLICA` no `.env`.)

## Passo 4 — Instalar o sistema no servidor

No PowerShell ou Terminal, entre no servidor, substituindo o IP:

```bash
ssh root@O_SEU_IP
```

Na primeira vez pergunta *"Are you sure you want to continue connecting?"*: escreva `yes` e Enter.

Já dentro do servidor, corra um comando de cada vez:

```bash
apt update && apt upgrade -y
```

```bash
curl -fsSL https://get.docker.com | sh
```

```bash
git clone -b claude/magical-wozniak-vcsqx0 https://github.com/kingwellx/KingWellx.git agenda && cd agenda
```

(Se o repositório for privado, o GitHub pede utilizador e um *token* em vez da senha. Crie-o em
GitHub → Settings → Developer settings → Personal access tokens, com acesso de leitura ao repositório.)

```bash
cp .env.example .env && nano .env
```

No editor, preencha pelo menos:
- `DOMINIO` com o seu endereço do DuckDNS, ex.: `studioolhar.duckdns.org` (sem `https://`)
- `URL_PUBLICA` com o mesmo endereço, mas com `https://` à frente
- `NOME_NEGOCIO`, `ENDERECO` e o horário
- `ADMIN_SENHA`: uma senha forte, porque o painel fica na internet
- `ADMIN_TELEFONE`: o seu número (ex.: `351912345678`), para receber o aviso de cada marcação

Guarde com **Ctrl+O, Enter** e saia com **Ctrl+X**. Depois:

```bash
docker compose up -d --build
```

Espere 1 a 2 minutos (o HTTPS é configurado sozinho) e abra `https://o-seu-nome.duckdns.org`.
Deve aparecer a página de marcação. 🎉

Se não abrir, veja os registos:
```bash
docker compose logs --tail 50
```

## Passo 5 — Ligar o seu WhatsApp Business

1. No computador, abra `https://o-seu-nome.duckdns.org/admin` (utilizador: qualquer; senha: `ADMIN_SENHA`).
2. Vá ao separador **WhatsApp**. Aparece um QR code.
3. No telemóvel do negócio: **WhatsApp Business → ⋮ (ou Definições) → Dispositivos ligados →
   Ligar um dispositivo** e aponte para o QR code.
4. O painel passa a mostrar **✅ Ligado**.

👉 **Teste:** faça uma marcação na página com o seu número pessoal. A confirmação deve chegar
em segundos, enviada do número do negócio.

## Passo 6 — Ajustar e divulgar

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

Entrar no servidor: `ssh root@O_SEU_IP`

Atualizar para uma versão nova:
```bash
cd ~/agenda && git pull && docker compose up -d --build
```

Ver os registos (se algo não funcionar):
```bash
cd ~/agenda && docker compose logs --tail 100 app
```

Cópia de segurança da base de dados (marcações e clientes) para a pasta atual:
```bash
cd ~/agenda && docker compose cp app:/app/data/agenda.db ./copia-agenda.db
```

Copiar essa cópia para o seu computador (corra no seu computador, não no servidor):
```bash
scp root@O_SEU_IP:agenda/copia-agenda.db .
```

> 💡 Na Hetzner pode ativar os **Backups** automáticos do servidor (na página do servidor →
> *Backups*). Custam cerca de 20 % do preço do servidor, ou seja, cerca de 1 € por mês.

## Anexo A — Alternativa grátis (Oracle Cloud)

Os mesmos passos funcionam num servidor "Always Free" da Oracle Cloud (Ubuntu), com três diferenças:
- entra-se com `ssh -i chave.key ubuntu@IP` e os comandos levam `sudo` à frente;
- é preciso abrir as portas 80 e 443 na *Security List* da rede da Oracle;
- também é preciso abri-las dentro do servidor:
  `sudo iptables -I INPUT 6 -p tcp -m multiport --dports 80,443 -j ACCEPT && sudo netfilter-persistent save`

## Anexo B — Ligações oficiais do WhatsApp (pagas)

Se um dia preferir a API oficial do WhatsApp (sem risco de bloqueio), o sistema também a suporta:
- **Número dedicado, ligação direta à Meta:** `WHATSAPP_PROVEDOR=meta` com `WHATSAPP_TOKEN`,
  `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` e `WHATSAPP_APP_SECRET`. O webhook fica em
  `https://o-seu-endereco/webhook/<WEBHOOK_SEGREDO>`.
- **Mesmo número da app (coexistência), através da 360dialog:** `WHATSAPP_PROVEDOR=360dialog` com `D360_API_KEY`
  e `WEBHOOK_SEGREDO`.

Em ambos os casos os lembretes precisam de um modelo de mensagem aprovado pela Meta
(`WHATSAPP_TEMPLATE_LEMBRETE`). Os parâmetros são, por esta ordem: nome, serviço, dia e hora.
