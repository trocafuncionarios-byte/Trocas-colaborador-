// Botão de tema claro/escuro (a escolha fica guardada neste aparelho)
const b = document.getElementById('tema'), raiz = document.documentElement;
const meta = document.querySelector('meta[name=theme-color]'), corClara = meta?.content;
function aplicar(escuro) {
  if (escuro) raiz.dataset.tema = 'escuro'; else delete raiz.dataset.tema;
  b.textContent = escuro ? '☀️' : '🌙';
  b.title = escuro ? 'Mudar para o tema claro' : 'Mudar para o tema escuro';
  if (meta) meta.content = escuro ? '#0b1523' : corClara;
}
aplicar(raiz.dataset.tema === 'escuro');
b.onclick = () => {
  const escuro = raiz.dataset.tema !== 'escuro';
  aplicar(escuro);
  try { localStorage.setItem('tema', escuro ? 'escuro' : 'claro'); } catch (x) { /* sem armazenamento: vale só nesta sessão */ }
};
