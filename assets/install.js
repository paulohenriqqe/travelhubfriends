/* The site as an app on the phone: one tap where the browser lets it, and the steps with their icons where it does not (iPhone). */
const Install = (() => {
  const LATER = 'thf:install', agent = navigator.userAgent, REST_DAYS = 30;
  const apple = /iPhone|iPad|iPod/.test(agent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1, android = /Android/.test(agent), phone = apple || android;
  // Links opened inside Instagram or Facebook are in a small browser of theirs, which cannot install.
  const inside = /FBAN|FBAV|Instagram|Line\//.test(agent);
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let offer = null;
  const resting = () => { try { return Date.now() - Number(localStorage.getItem(LATER)) < REST_DAYS * 86400000; } catch { return false; } };
  const step = (picture, title, detail = '') => `<li>${tile(icon(picture))}<span class="row-text"><strong>${title}</strong>${detail ? `<small>${detail}</small>` : ''}</span></li>`;
  function steps() {
    const leave = inside ? step('ellipsis', 'Abra no navegador do celular', `Toque nos três pontinhos e em “Abrir no ${apple ? 'Safari' : 'Chrome'}”`) : '';
    if (apple) return leave + step('share', 'Toque em Compartilhar', 'Se não achar, toque antes nos três pontinhos ao lado do endereço') + step('square-plus', 'Escolha “Adicionar à Tela de Início”', 'Fica mais embaixo na lista') + step('check', 'Toque em Adicionar', 'Se aparecer “Abrir como App da Web”, deixe ligado');
    if (android) return leave + step('ellipsis-vertical', 'Abra o menu do navegador', 'Os três pontinhos no canto') + step('smartphone', 'Toque em “Instalar app”', 'Ou “Adicionar à tela inicial”') + step('check', 'Confirme em Instalar');
    return step('monitor-down', 'Toque no ícone de instalar', 'No fim da barra de endereço, no Edge e no Chrome') + step('check', 'Confirme em Instalar');
  }
  async function open() {
    if (offer) { const asked = offer; offer = null; await asked.prompt(); draw(); return; }
    Panel.open({ title: phone ? 'Instalar no celular' : 'Instalar no computador', body: `<ol class="steps">${steps()}</ol>${apple ? '<p class="empty">Na primeira vez que abrir pelo ícone, entre na sua conta.</p>' : ''}` });
  }
  /* On the phone, one line over the Home until it is installed or put off for a month. */
  function draw() {
    const root = document.getElementById('home-install');
    root.innerHTML = phone && !installed() && !resting() ? `<div class="install"><img src="icons/icon-192.png" alt=""><span class="row-text"><strong>Instale o app</strong><small>Abre da tela inicial</small></span><button type="button" class="button soft" data-install="open">Instalar</button><button type="button" class="icon-button" data-install="later" aria-label="Agora não">${icon('x')}</button></div>` : '';
    refreshIcons();
  }
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); offer = event; });
  window.addEventListener('appinstalled', () => { offer = null; document.getElementById('home-install').innerHTML = ''; showToast('O app está na sua tela inicial.', 'success', 'Instalado'); });
  document.addEventListener('click', event => {
    const action = event.target.closest('[data-install]')?.dataset.install;
    if (action === 'open') open();
    if (action === 'later') { try { localStorage.setItem(LATER, String(Date.now())); } catch {} draw(); showToast('Quando quiser, está em Perfil, Conta.'); }
  });
  return { draw, phone, installed };
})();
