// Gaveta lateral (categorias) + lista de trocas, usada no administrador e no supervisor
const $ = id => document.getElementById(id);
const dataBr = d => d ? d.split('-').reverse().join('/') : '';
const ST = [
  { id: 'Pendente', rotulo: 'Pendentes', icone: '⏳' },
  { id: 'Aprovada', rotulo: 'Aprovadas', icone: '✅' },
  { id: 'Recusada', rotulo: 'Recusadas', icone: '❌' },
  { id: 'todas', rotulo: 'Todas', icone: '📋' }
];
const recente = t => t.criado?.seconds ?? 1e12;   // troca recém-enviada (ainda sem horário) vai ao topo

// detalhes(t) -> [[rótulo, valor], ...]; botoes(t) -> [elementos]; extras -> itens extras da gaveta
export function criarPainel({ detalhes, botoes, extras = [], extrasAntes = false, inicial = 'Pendente', prefixo = '' }) {
  let trocas = [], atual = inicial, filtro = null, rotFiltro = '';
  const abertos = new Set();
  const itens = extrasAntes ? [...extras, ...ST] : [...ST, ...extras];

  const abrirGaveta = f => {
    $('gaveta').classList.toggle('aberta', f);
    $('fundoGaveta').classList.toggle('aberta', f);
  };
  $('abrirGaveta').onclick = () => abrirGaveta(true);
  // o botão ⋮ do cabeçalho só aparece quando a área logada está visível
  const raiz = $('gaveta').closest('#area, #painel');
  const sincronizar = () => $('abrirGaveta').classList.toggle('hide', raiz.classList.contains('hide'));
  new MutationObserver(sincronizar).observe(raiz, { attributes: true, attributeFilter: ['class'] });
  sincronizar();
  $('fundoGaveta').onclick = () => abrirGaveta(false);
  $('fecharGaveta').onclick = () => abrirGaveta(false);

  function menu() {
    const nav = $('gavetaItens');
    nav.replaceChildren();
    itens.forEach(i => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'item' + (i.id === atual ? ' ativo' : '');
      const n = i.contar ? i.contar() : i.vista ? '' : (i.id === 'todas' ? trocas.length : trocas.filter(t => t.status === i.id).length);
      b.innerHTML = `<span class="ic">${i.icone}</span><span class="tx"></span>${n === '' ? '' : '<span class="n"></span>'}`;
      b.querySelector('.tx').textContent = i.rotulo;
      if (n !== '') b.querySelector('.n').textContent = n;
      b.onclick = () => { atual = i.id; filtro = null; rotFiltro = ''; abrirGaveta(false); desenhar(); };
      nav.append(b);
    });
  }

  function linha(t) {
    const li = document.createElement('li');
    li.className = 'troca ' + t.status;
    const cab = document.createElement('button');
    cab.type = 'button'; cab.className = 'cab';
    const aberto = abertos.has(t.id);
    cab.setAttribute('aria-expanded', aberto);
    const nome = document.createElement('span'); nome.className = 'nome'; nome.textContent = t.sNome;
    const sub = document.createElement('span'); sub.className = 'sub'; sub.textContent = `Folga ${dataBr(t.sData)} · ${t.motivo}`;
    const bd = document.createElement('span'); bd.className = 'bd'; bd.textContent = t.status;
    cab.append(nome, bd, sub);
    const corpo = document.createElement('div');
    corpo.className = 'corpo' + (aberto ? '' : ' hide');
    detalhes(t).forEach(([k, v]) => {
      const d = document.createElement('div');
      const r = document.createElement('b'); r.textContent = k;
      d.append(r, document.createTextNode(v));
      corpo.append(d);
    });
    const bs = botoes(t);
    if (bs.length) { const r = document.createElement('div'); r.className = 'acoes noprint'; r.append(...bs); corpo.append(r); }
    cab.onclick = () => {
      const abre = corpo.classList.toggle('hide') === false;
      cab.setAttribute('aria-expanded', abre);
      abre ? abertos.add(t.id) : abertos.delete(t.id);
    };
    li.append(cab, corpo);
    return li;
  }

  function desenhar() {
    menu();
    const extra = extras.find(e => e.id === atual);
    $('vistaTrocas').classList.toggle('hide', !!extra);
    extras.forEach(e => $(e.vista).classList.toggle('hide', e.id !== atual));
    if (extra) return;
    const nome = ST.find(s => s.id === atual).rotulo;
    const lista = trocas.filter(t => (atual === 'todas' || t.status === atual) && (!filtro || filtro(t)))
      .sort((a, b) => recente(b) - recente(a));
    $('tituloLista').textContent = `${prefixo}${nome} (${lista.length})${rotFiltro ? ' · ' + rotFiltro : ''}`;
    const ul = $('lista');
    ul.replaceChildren(...lista.map(linha));
    if (!lista.length) { const v = document.createElement('li'); v.className = 'vazia'; v.textContent = 'Nenhuma troca nesta categoria.'; ul.append(v); }
  }

  return { menu: desenhar, atualizar(t) { trocas = t; desenhar(); }, selecionar(id) { atual = id; filtro = null; rotFiltro = ''; desenhar(); },
    abrir(id, fn, rot) { atual = id; filtro = fn; rotFiltro = rot || ''; desenhar(); window.scrollTo({ top: 0, behavior: 'smooth' }); } };
}
