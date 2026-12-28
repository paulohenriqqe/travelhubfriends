/* =====================================================================
   CONFIGURAÇÃO: as chaves do Supabase deste app.
   Painel do Supabase > Project Settings > API Keys.
   ===================================================================== */
const SUPABASE_URL = 'https://ykuncuhuecwzoufvgboj.supabase.co';
// "Publishable key": pode ficar pública, quem protege os dados é o RLS (supabase/schema.sql).
// NUNCA cole aqui a "Secret key" (sb_secret_...) nem a "service_role".
const SUPABASE_ANON_KEY = 'sb_publishable_CyrIdT1pJnlsNcMRQqzkiQ_K9MbPL_0';
// Mude para true só depois de ligar o Google no painel do Supabase (veja o README).
const GOOGLE_LOGIN = false;

// Cidades do mundo e contornos dos mapas: são os mesmos arquivos do TravelHub, no mesmo endereço.
// Se um dia o repositório app_travelhub sair do ar, copie as pastas assets/data e assets/geo dele para cá e troque por 'assets/'.
const SHARED = '../app_travelhub/assets/';

// Mapa de ruas e busca de endereço do roteiro (OpenStreetMap). Regras de uso no README.
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const GEOCODER_URL = 'https://nominatim.openstreetmap.org/search';

const APP_VERSION = '2026-12-28-amigos-19';
