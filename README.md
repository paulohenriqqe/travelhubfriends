# Bora

App de viagens e eventos em grupo. Abre no navegador e instala na tela inicial do celular. Custo: R$ 0.

## 1. Criar o banco no Supabase

> Os nomes dos botões podem mudar um pouco: o Supabase atualiza o painel com frequência.

1. Entre em https://supabase.com/dashboard, crie a conta (dá para usar o GitHub) e escolha o plano **Free**.
2. **New project**: nome `bora`, uma senha forte para o banco (guarde; o app não usa) e região **South America (São Paulo)**. Deixe a **Data API ligada**. Espere uns dois minutos.
3. **SQL Editor > New query**: cole o conteúdo inteiro de `supabase/schema.sql` e toque em **Run**. Deve aparecer *Success*.
4. **Authentication > Sign In / Providers > Email**: deixe o Email ligado e **desligue "Confirm email"**. Em "Minimum password length", ponha 8.
   Sem isso seus amigos não conseguem se cadastrar: o e-mail grátis do Supabase só entrega para membros do seu projeto e manda 2 por hora.
5. **Project Settings > API Keys**: copie a **Publishable key** (`sb_publishable_...`). Ela substitui a antiga *anon key*, que está sendo aposentada. A **Project URL** está no botão **Connect**.

## 2. Ligar o app

Abra `config.js` e cole:

```js
export const SUPABASE_URL = 'https://SEU-PROJETO.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_...';
```

Essa chave pode ficar pública: quem protege os dados são as regras do `schema.sql`. **Nunca** coloque aqui a *Secret key* nem a *service_role*.

Para testar no computador: `python3 -m http.server 8000` dentro da pasta e abra http://localhost:8000. Abrir o arquivo direto, com dois cliques, não funciona.

## 3. Publicar no GitHub Pages

1. Crie um repositório **público** chamado `bora` e envie todos os arquivos desta pasta.
2. **Settings > Pages > Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Em um ou dois minutos o app abre em `https://SEU-USUARIO.github.io/bora/`.
4. No Supabase, em **Authentication > URL Configuration**, ponha esse endereço em **Site URL** e em **Redirect URLs**, com a barra no final.

**Instalar:** no iPhone, abra no Safari e use Compartilhar > Adicionar à Tela de Início. No Android, abra no Chrome e use o menu > Instalar app.

## 4. Conferir a segurança

Crie duas contas. Com a primeira, crie uma viagem e copie o endereço dela. Com a segunda, abra esse endereço: o app deve dizer que você não participa. Depois entre com o código e confira que ela aparece.

## 5. Entrar com o Google (opcional)

1. Em https://console.cloud.google.com crie um projeto e configure a tela de consentimento como **External**.
2. Crie um **OAuth client ID** do tipo **Web application**. Em *Authorized redirect URIs*, cole a *Callback URL* que aparece no Supabase em **Authentication > Sign In / Providers > Google**.
3. Cole o Client ID e o Client secret nessa mesma tela do Supabase e ligue o Google.
4. No `config.js`, mude `GOOGLE_LOGIN` para `true`.

Usar o login do Google não pede faturamento. Se o Google pedir cartão em alguma tela, é de outro serviço: pode sair.

## O que tem em cada arquivo

| Arquivo | Para que serve |
| --- | --- |
| `config.js` | As duas chaves e os endereços do mapa |
| `index.html`, `style.css` | A página e o visual |
| `app.js` | Decide a tela e liga os botões |
| `js/api.js` | Tudo que fala com o Supabase |
| `js/views.js`, `js/dialogs.js` | As telas e os formulários |
| `js/map.js` | Mapa, busca de endereço e link do Google Maps |
| `js/costs.js` | Conta por pessoa |
| `js/cache.js`, `sw.js` | Abrir sem internet |
| `js/util.js`, `js/icons.js` | Datas, dinheiro, avisos e desenhos |
| `manifest.json`, `icons/` | Instalação no celular |
| `supabase/schema.sql` | Tabelas, permissões e segurança (RLS) |

## Quem pode o quê

- **Participante:** vê, adiciona, edita e apaga qualquer item do roteiro, convida e pode sair.
- **Quem criou:** também edita e apaga a viagem, tira pessoas e troca o código do convite.
- **Quem está de fora:** não vê nada, nem o nome da viagem.

## Limites do plano grátis

- O projeto **pausa depois de uma semana sem uso**. Para voltar, abra o painel e toque em *Restore*. Os dados continuam lá.
- Até 2 projetos ativos, 500 MB de banco e 50 mil usuários por mês.
- **Sem recuperação de senha por e-mail.** Se alguém esquecer, troque você mesmo no SQL Editor:
  ```sql
  update auth.users set encrypted_password = extensions.crypt('nova-senha', extensions.gen_salt('bf'))
  where email = 'pessoa@exemplo.com';
  ```
- Qualquer pessoa com o endereço pode criar conta (sem ver viagem nenhuma). Quando a turma toda estiver dentro, desligue "Allow new users to sign up" em Authentication.

## Regras do mapa (leia antes de divulgar o app)

O mapa e a busca de endereço usam servidores mantidos por doação para o OpenStreetMap.

- **Busca (Nominatim):** no máximo **1 busca por segundo somando todas as pessoas do app**, proibido buscar a cada letra digitada e proibido buscar em massa. O app só busca quando alguém toca em "Achar no mapa" e guarda o resultado. Leia: https://operations.osmfoundation.org/policies/nominatim/
- **Mapa:** o crédito "© OpenStreetMap" precisa continuar visível, e não vale baixar o mapa para uso sem internet. Leia: https://operations.osmfoundation.org/policies/tiles/

Para um grupo de amigos está dentro das regras. Se o app crescer muito, troque os endereços no `config.js` e na linha `Content-Security-Policy` do `index.html`.

## Créditos

Mapa: [Leaflet](https://leafletjs.com) e © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright). Ícones: [Lucide](https://lucide.dev) (ISC).
