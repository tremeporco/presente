# ValeLove ❤️

Projeto inicial de uma lojinha privada de vales para casal, com frontend instalável (PWA) e API backend.

## O que vem pronto
- Loja de vales com visual romântico e responsivo.
- Saldo de pontos e carteira de vales.
- Resgate de vale com desconto automático dos pontos.
- Painel administrativo para cadastrar vales, adicionar pontos, consultar resgates e marcar vales como utilizados.
- Notificação dentro do painel quando um vale é resgatado.
- Backend Express com Prisma ORM e PostgreSQL.
- PWA: pode ser instalada na tela inicial do celular quando publicada em HTTPS.

O projeto usa PostgreSQL. Configure `DATABASE_URL` em `backend/.env` antes de iniciar.

## Requisitos
- Node.js 20 ou superior
- Um computador para executar o backend
- Celular e computador na mesma rede Wi-Fi para testar localmente

## 1. Iniciar o backend
Abra um terminal na pasta `backend`:

```bash
npm install
copy .env.example .env
npx prisma migrate dev --name init
npm run db:seed
npm run dev
```

No PowerShell, se `copy` não funcionar:
```powershell
Copy-Item .env.example .env
```

A API inicia em `http://localhost:3000`.

A senha administrativa inicial fica em `backend/.env`:
```env
ADMIN_KEY=troque-esta-chave
PORT=3000
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/valelove?schema=public"
```
Altere `ADMIN_KEY` antes de publicar.

## 2. Abrir o frontend
Para testar no próprio computador, abra `frontend/index.html` no navegador. Algumas funções PWA exigem servidor HTTPS ou `localhost`, então é melhor iniciar um servidor local:

```bash
cd frontend
npx serve .
```

Abra o endereço mostrado pelo comando. Por padrão o frontend tenta acessar `http://localhost:3000`.

Se estiver testando pelo celular na mesma rede Wi-Fi:
1. Descubra o IP local do computador (`ipconfig` no Windows).
2. No arquivo `frontend/config.js`, troque `API_URL` por `http://IP-DO-PC:3000`.
3. No backend, permita o acesso pela rede. O Express já escuta em todas as interfaces.
4. Abra no celular o endereço do frontend servido pelo computador.

A instalação PWA em celular normalmente exige HTTPS. O teste via IP local pode não permitir instalar.

## 3. Como usar
- Abra a loja.
- Para acessar a administração, toque em `Admin` no rodapé.
- Informe a chave definida em `backend/.env`.
- No painel, adicione pontos e cadastre vales.
- A namorada pode comprar os vales usando os pontos disponíveis.
- O painel administrativo mostra os resgates recentes e permite marcar como utilizado.

## 4. Publicar para instalar no celular
Para instalar como aplicativo de verdade, o frontend precisa estar hospedado em um endereço HTTPS e o backend também precisa estar online.

Uma opção simples para começar:
- Frontend: hospedagem estática com HTTPS (ex.: Netlify ou Vercel).
- Backend: serviço Node.js (ex.: Render).
- Banco: PostgreSQL gerenciado em produção. Configure `DATABASE_URL` e aplique as migrações com `npm run db:deploy`.

Depois de publicar:
1. Atualize `frontend/config.js` com a URL pública da API.
2. Publique novamente o frontend.
3. Abra o site no Chrome do Android.
4. Use o menu do navegador > **Instalar app** ou **Adicionar à tela inicial**.

No iPhone, abra no Safari > Compartilhar > **Adicionar à Tela de Início**.

## Importante
- Não publique com a chave administrativa padrão.
- Não coloque a chave administrativa no frontend.
- Este é um MVP inicial, não um sistema com autenticação profissional. O painel envia a chave administrativa em cada requisição. Use HTTPS ao publicar.
- O navegador precisa estar online para comprar vales e sincronizar dados. O PWA guarda os arquivos da interface em cache, não faz compras offline.
