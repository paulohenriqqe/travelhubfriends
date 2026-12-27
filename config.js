/* =====================================================================
   CONFIGURAÇÃO: é o único arquivo que você precisa editar.
   Painel do Supabase > botão "Connect" (ou Project Settings > API Keys).
   ===================================================================== */

// COLE AQUI a "Project URL". Exemplo: 'https://abcdefgh.supabase.co'
export const SUPABASE_URL = 'https://ykuncuhuecwzoufvgboj.supabase.co';

// COLE AQUI a "Publishable key", que começa com sb_publishable_
// Ela substitui a antiga "anon key" e pode ficar pública: quem protege os dados é o RLS.
// NUNCA cole a "Secret key" (sb_secret_...) nem a "service_role".
export const SUPABASE_ANON_KEY = 'sb_publishable_CyrIdT1pJnlsNcMRQqzkiQ_K9MbPL_0';

// Mude para true só depois de ligar o Google no painel do Supabase (veja o README).
export const GOOGLE_LOGIN = false;

// Endereços do mapa. Se um dia o serviço pedir para parar de usar, basta trocar aqui
// (e na linha "Content-Security-Policy" do index.html).
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const GEOCODER_URL = 'https://nominatim.openstreetmap.org/search';
