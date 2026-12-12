(() => {
  const world = document.getElementById('world'), garden = document.getElementById('garden'), room = document.getElementById('room');
  function go(right) {
    world.classList.toggle('right', right);
    garden.inert = right; room.inert = !right;
    try { history.replaceState(null, '', right ? '#masa' : location.pathname + location.search); } catch (e) {}
  }
  document.getElementById('goRight').onclick = () => go(true);
  document.getElementById('goLeft').onclick = () => go(false);
  // oyundan dönünce doğrudan masada aç
  if (location.hash === '#masa') { world.classList.add('instant'); go(true); requestAnimationFrame(() => requestAnimationFrame(() => world.classList.remove('instant'))); }
})();
