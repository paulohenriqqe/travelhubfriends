/* Day or night. It runs before the page is drawn, so the screen never blinks in the other colour. Night is how the app starts. */
const Theme = (() => {
  const KEY = 'thf:theme', root = document.documentElement;
  let day = false;
  try { day = localStorage.getItem(KEY) === 'day'; } catch {}
  function apply() {
    if (day) root.dataset.theme = 'day'; else delete root.dataset.theme;
    const bar = document.querySelector('meta[name="theme-color"]'); if (bar) bar.content = day ? '#f4f5ef' : '#0c0e12';
    const button = document.getElementById('theme-button'); if (button) button.title = button.ariaLabel = day ? 'Mudar para o modo noite' : 'Mudar para o modo dia';
  }
  apply();
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', event => {
    if (!event.target.closest('#theme-button')) return;
    day = !day;
    try { localStorage.setItem(KEY, day ? 'day' : 'night'); } catch {}
    apply();
    document.dispatchEvent(new Event('thf:theme'));
  });
  return { isDay: () => day };
})();
