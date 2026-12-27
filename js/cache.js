/* Última versão vista de cada tela, para abrir sem internet (só leitura).
   Fica no aparelho, separada por conta, e é apagada ao sair. */
const PREFIX = 'bora:';
const attempt = action => { try { return action(); } catch { return null; } };

export const cache = {
  save(user, key, value) { attempt(() => localStorage.setItem(`${PREFIX}${user}:${key}`, JSON.stringify(value))); },
  read(user, key) { return attempt(() => JSON.parse(localStorage.getItem(`${PREFIX}${user}:${key}`))); },
  clear() { attempt(() => Object.keys(localStorage).filter(key => key.startsWith(PREFIX)).forEach(key => localStorage.removeItem(key))); }
};

/* Convite aberto antes do login: espera a pessoa entrar. */
export const pendingInvite = {
  set(code) { attempt(() => sessionStorage.setItem('bora-invite', code)); },
  waiting: () => !!attempt(() => sessionStorage.getItem('bora-invite')),
  take() { return attempt(() => { const code = sessionStorage.getItem('bora-invite'); sessionStorage.removeItem('bora-invite'); return code; }); }
};
