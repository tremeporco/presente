# ValeLove ❤️

Projeto inicial de uma lojinha privada de vales para casal, com frontend instalável (PWA) e API backend.

## O que vem pronto
- Loja de vales com visual romântico e responsivo.
- Saldo de pontos e carteira de vales.
- Resgate de vale com desconto automático dos pontos.
- Painel administrativo para cadastrar vales, adicionar pontos, consultar resgates e marcar vales como utilizados.
- Notificações internas por destinatário e push para resgates, pontos e vales utilizados.
- Backend Express com Prisma ORM e PostgreSQL.
- PWA: pode ser instalada na tela inicial do celular quando publicada em HTTPS.

O projeto usa PostgreSQL com Prisma. Configure `DATABASE_URL`, `DIRECT_URL` e as variáveis VAPID em `backend/.env` antes de iniciar. Para Neon, use a URL pooled em `DATABASE_URL` e a URL direta em `DIRECT_URL`.

## Requisitos
- Node.js 20 ou superior
- Um computador para executar o backend
- Celular e computador na mesma rede Wi-Fi para testar localmente

## 1. Iniciar o backend
Abra um terminal na pasta `backend`:

```bash
copy .env.example .env
```

No PowerShell, se `copy` não funcionar:
```powershell
Copy-Item .env.example .env
```

Preencha `DATABASE_URL`, `DIRECT_URL` e `ADMIN_KEY` no `.env` com seus valores reais antes de instalar e inicializar:

```bash
npm install
npm run db:deploy
npm run db:seed
npm run dev
```

A API inicia em `http://localhost:3000`.

A senha administrativa inicial fica em `backend/.env`:
```env
ADMIN_KEY=troque-esta-chave
PORT=3000
DATABASE_URL="postgresql://USUARIO:SENHA@HOST-NEON/BANCO?sslmode=require"
DIRECT_URL="postgresql://USUARIO:SENHA@HOST-NEON/BANCO?sslmode=require"
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=
```
Copie as URLs correspondentes do painel Neon; não use os valores de exemplo literalmente. `DATABASE_URL` é usada pelo backend, e os comandos Prisma usam `DIRECT_URL` para operações de migração. Altere `ADMIN_KEY` antes de publicar.

O seed é opcional, não é executado ao iniciar o backend e não remove dados. Execute `npm run db:seed` apenas se quiser inserir o usuário inicial e as recompensas padrão ausentes.

### Notificações push

Gere um par VAPID uma vez, a partir de `backend`:

```bash
npx web-push generate-vapid-keys
```

Configure as duas chaves e `VAPID_SUBJECT` no `backend/.env` e no Render. Guarde `VAPID_PRIVATE_KEY` apenas no backend; o frontend obtém a chave pública por uma rota da API. Não publique a chave privada no Vercel nem no código frontend.

Os botões **Ativar notificações** solicitam permissão somente após o toque do usuário. O site precisa estar em HTTPS; no iPhone, o push requer iOS 16.4 ou posterior e o PWA instalado na tela inicial. O destinatário administrador registra dispositivos por uma rota protegida pela `ADMIN_KEY`. Como o ValeLove não possui login da namorada, as notificações dela e o registro de dispositivos `PARTNER` ficam acessíveis publicamente, conforme o modelo atual da loja.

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

## 4. Neon e Render

1. Crie um banco PostgreSQL vazio no Neon e copie a URL pooled para `DATABASE_URL` e a URL direta para `DIRECT_URL`.
2. Configure as URLs, `ADMIN_KEY` e variáveis VAPID localmente. Antes de iniciar ou publicar a API pela primeira vez, execute, a partir de `backend`:

   ```bash
   npm install
   npm run db:deploy
   npm run db:seed
   ```

   O seed é idempotente e não apaga dados; executá-lo com o banco vazio cria o usuário inicial e as recompensas padrão.
3. Crie o Web Service do Render usando o `render.yaml` da raiz. Cadastre no Render `DATABASE_URL`, `DIRECT_URL`, uma `ADMIN_KEY` forte, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`. O blueprint executa `npm ci && npm run db:deploy` no build e `npm start` ao iniciar.
4. Verifique `/api/health` e confirme os dados no banco antes de considerar a inicialização concluída.

O arquivo `render.yaml` prepara o serviço, mas não contém credenciais nem configura um banco Neon. Migrações são aplicadas no build; o seed não é executado automaticamente. Se as variáveis VAPID não estiverem configuradas, o backend mantém as notificações internas e registra que o push está desativado.

## 5. Publicar o frontend para instalar no celular
Para instalar como aplicativo de verdade, o frontend precisa estar hospedado em um endereço HTTPS e o backend também precisa estar online.

Depois de publicar a API:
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
