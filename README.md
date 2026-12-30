# Miliarium

O TravelHub para usar em grupo: os mesmos momentos, mapa e calendário, com login, convites, roteiro e contas divididas. Abre no navegador e instala na tela inicial do celular. Custo: R$ 0.

**Abrir o app:** https://paulohenriqqe.github.io/travelhubfriends/

## Como funciona

- O site é publicado pelo GitHub Pages: o que está na `main` é o que está no ar, sem etapa de montagem.
- Os momentos ficam no Supabase. Cada pessoa só vê os momentos de que participa.
- **Nome fixo e conta:** os acompanhantes de um momento são nomes fixos. Ao convidar um deles, quem abre o link passa a ser aquela pessoa, e aparecem o nome fixo e a conta.
- O convite é **da pessoa**: um link só, em *Conexões* ou no momento, com todos os momentos em que ela está com você, inclusive os em sigilo. Quem abre vê quem chamou e o que já tem junto antes de criar a conta, e não digita código nenhum. Dá para deixar momentos de fora.
- **Nada entra sem aceite:** todo momento para o qual alguém é chamado espera em *Avisos > Pendentes*, um por um ou todos de uma vez. Quem já tem conta é chamado ao ser marcado num momento; quem recusa só é chamado de novo por um toque seu.
- **Cores das pessoas:** verde é quem tem conta e recebe o convite; cinza é só um nome.
- Dá para **preparar momentos para um amigo** (os que ele viveu sem você): na página dele, *Pedir os momentos* manda a lista do que ele precisa contar e *Preparar um momento* cadastra. Entram na conta dele quando ele abre o convite e aceita; daí em diante só ele vê e muda. Se o amigo autorizar (uma caixa no cadastro, ou na sua página no app dele), entram direto, sem ele tocar em nada; ele desliga quando quiser.
- **Perfil, conexões e avisos:** o botão redondo abre o seu perfil, com quanto do Brasil e do mundo você já fez e as pessoas dos seus momentos; o sino mostra o que os outros fizeram. Os avisos aparecem dentro do app, não chegam como notificação no celular.
- **Quem pagou:** em *Custos*, cada gasto diz quem pagou, em qualquer moeda, e como divide: por igual, por partes ou por valor. *Acerto* mostra quem deve para quem, já abatido, e guarda os pagamentos entre vocês. Se cada um pagou o seu, ninguém deve nada. A cotação é a do dia, ou a que vocês escreverem.
- **Só em parte da viagem:** ao editar o momento, toque numa cidade e em *Quem vai*. Os custos daquela cidade são divididos só entre quem está nela. Quem tem conta continua vendo o momento inteiro.
- **Retrospectiva:** todos os anos lado a lado (dias, artistas, tags e UFs novas) e, dentro de cada ano, só o que teve naquele ano.
- **Tags e artistas:** em *Perfil > Tags* dá para mudar o nome, apagar ou trocar por outra em todos os seus momentos de uma vez.
- **Apagar a conta:** em *Perfil > Conta*, com a senha. O que é só da pessoa some; os momentos que ela criou e têm amigos ficam com eles, com o nome dela sem conta.
- **Privacidade:** a conta nasce privada: cada pessoa vê só os momentos em que está. Quem abrir a conta mostra um resumo (nome, datas e cidades) só para quem está ligado a ela. Um momento **em sigilo** nunca aparece nesse resumo, e ninguém é chamado sozinho para ele.
- **Nomes repetidos:** na página da pessoa, *Corrigir nome* muda em todos os momentos e junta duas pessoas que são a mesma.
- **Montar com uma IA:** em *Perfil > Conta > Montar momentos com uma IA*, copie o pedido, cole na IA que você usa com suas anotações e traga a resposta. O app diz o que entrou e o que faltou.
- **Modo dia e modo noite:** o sol ou a lua no topo. Vale só naquele aparelho.
- **Trazer do TravelHub:** no navegador em que você usa o TravelHub, o app acha a cópia que ele guarda e oferece trazer. O TravelHub não é alterado, e os dois não ficam sincronizados.

## Quem pode o quê

| | Vê o momento | Edita: cidades, datas, pessoas, roteiro e custos | Cancela, apaga, põe em sigilo e tira pessoas |
| --- | --- | --- | --- |
| Quem criou | sim | sim | sim |
| Participante que aceitou | sim | sim | não |
| Quem ainda não aceitou | só nome, datas, cidades e quem vai | não | não |
| Quem está de fora | não | não | não |

As regras estão no banco (`supabase/schema.sql`), não só na tela.

## Atualizar o banco

Quando o `supabase/schema.sql` mudar, abra o **SQL Editor** do Supabase, cole o arquivo inteiro e toque em **Run**. Pode rodar de novo sem perder dados.

## O que tem aqui

| Arquivo | Para que serve |
| --- | --- |
| `config.js` | As duas chaves do Supabase, os endereços dos mapas e a versão |
| `index.html`, `assets/app.css` | A página e o visual |
| `assets/account.js` | Login, convites abertos por link e início do app |
| `assets/journey-source.js` | Ler e gravar os momentos no Supabase |
| `assets/bring.js` | O pedido para a IA e a leitura da resposta |
| `assets/theme.js` | Modo dia e modo noite |
| `assets/feed.js` | Momentos que chegam em lista: acha as cidades, evita repetidos e prepara para os amigos |
| `assets/social.js` | Pessoas, convites, avisos e cópias |
| `assets/plan.js` | O roteiro, um dia por vez, o que falta reservar, os custos e o caminho do dia |
| `assets/split.js` | Quem pagou, quanto é de cada um e quem deve para quem |
| `assets/money.js` | As moedas e a cotação do dia |
| `assets/reach.js` | Quanto do Brasil (27 UFs) e do mundo (195 países) |
| `assets/capitals.js` | As cidades visitadas acesas no mapa à noite |
| `assets/homes.js` | Local de partida: onde a pessoa mora e onde já morou, com as datas |
| `assets/ways.js` | Como foi a ida, as paradas e a volta de cada momento |
| `assets/videos.js` | A janela que faz os vídeos, quadro a quadro, no próprio navegador |
| `assets/mp4.js` | Junta os quadros num arquivo MP4 |
| `assets/trip-video.js` | O vídeo dos momentos, no globo |
| `assets/show-video.js` | O vídeo dos shows |
| `assets/globe.js` | O globo com imagens de satélite da NASA (Blue Marble, domínio público) |
| `assets/retro.js` | Retrospectiva: os anos e cada ano |
| `assets/` (o resto) | As telas do TravelHub |
| `sw.js`, `manifest.json`, `icons/` | Instalar e abrir sem internet |
| `supabase/schema.sql` | Tabelas, permissões e segurança (RLS) |
| `tests/`, `tools/`, `AGENTS.md` | Testes, gerador dos ícones e regras para quem for mexer |

As cidades e os contornos dos mapas são lidos do repositório `app_travelhub`, no mesmo endereço (veja `SHARED` no `config.js`). Não apague aquele repositório sem copiar as pastas `assets/data` e `assets/geo` para cá.

```sh
node --test tests/*.cjs    # testes (com app_travelhub na pasta ao lado)
```

**Instalar no celular:** o próprio app mostra como, no Início e em *Perfil > Conta* (`assets/install.js`).

## Esqueci a senha: mandar e-mail para todo mundo

O botão já funciona, mas o Supabase sozinho só manda e-mail para quem é da equipe do projeto (você) e no máximo 2 por hora. Para os amigos também receberem, ligue um remetente grátis:

1. No [Brevo](https://www.brevo.com) (grátis), crie a conta, confirme o seu e-mail como remetente e abra **SMTP & API > SMTP** para gerar uma chave.
2. No Supabase, abra **Authentication > Emails > SMTP Settings**, ligue **Enable custom SMTP** e preencha com o servidor, a porta, o usuário e a chave que o Brevo mostrou, e o seu e-mail como remetente.

A chave fica só no Supabase. Nunca coloque neste repositório.

## Entrar com o Google (opcional)

1. Em https://console.cloud.google.com crie um projeto e configure a tela de consentimento como **External**.
2. Crie um **OAuth client ID** do tipo **Web application**. Em *Authorized redirect URIs*, cole a *Callback URL* que aparece no Supabase em **Authentication > Sign In / Providers > Google**.
3. Cole o Client ID e o Client secret nessa mesma tela do Supabase e ligue o Google.
4. No `config.js`, mude `GOOGLE_LOGIN` para `true`.

Usar o login do Google não pede faturamento. Se o Google pedir cartão em alguma tela, é de outro serviço: pode sair.

## Limites do plano grátis

- O projeto **pausa depois de uma semana quase sem uso**. Para isso não acontecer, o GitHub visita o banco duas vezes por dia (`.github/workflows/visita.yml`, em *Actions > Visita ao banco*). A visita não lê nem grava nada de ninguém.
- O GitHub desliga essa visita se o repositório ficar 60 dias sem mudança, e avisa por e-mail: abra *Actions > Visita ao banco* e toque em *Enable workflow*.
- Se o banco pausar mesmo assim, abra o painel do Supabase e toque em *Resume project*. Os dados continuam lá.
- Até 2 projetos ativos, 500 MB de banco e 50 mil usuários por mês.
- **Esqueci a senha** manda um e-mail pelo Brevo (a chave fica só no Supabase, em Authentication). O e-mail pode cair no spam.
- **Sem cópia automática dos dados.** De vez em quando, use *Pessoas e conta > Baixar uma cópia dos momentos*.
- Qualquer pessoa com o endereço pode criar conta (sem ver momento nenhum). Quando a turma toda estiver dentro, desligue "Allow new users to sign up" em Authentication.

## Créditos

Cidades: [Countries States Cities Database](https://github.com/dr5hn/countries-states-cities-database) (ODbL v1.0), municípios do IBGE e coordenadas de [kelvins/Municipios-Brasileiros](https://github.com/kelvins/Municipios-Brasileiros) (MIT). Mapa: [Leaflet](https://leafletjs.com). Cotação: bancos centrais, pela [Frankfurter](https://frankfurter.dev). Letra: [Fira Sans](https://fonts.google.com/specimen/Fira+Sans) (OFL). Ícones: [Lucide](https://lucide.dev) (ISC).

## Direitos

Todos os direitos reservados. O código está visível aqui porque o GitHub Pages grátis exige, mas não é aberto: copiar, modificar ou reusar precisa de autorização por escrito. Veja [LICENSE](LICENSE).
