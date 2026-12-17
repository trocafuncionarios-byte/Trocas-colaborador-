// Dashboard do administrador: números e gráficos em 3D, com filtros por supervisor, posto e período
import { doc, getDoc, getDocs, collection } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { db } from "./comum.js";
import { lerCiclo, cicloDe, usadas, textoCiclo } from "./ciclo.js";
const $ = id => document.getElementById(id);
const COR = { Pendente: 'amb', Aprovada: 'ver', Recusada: 'verm' };
const DIA = 86400;
const seg = t => t.criado?.seconds ?? Date.now() / 1000;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const pct = (a, b) => b ? Math.round(a * 100 / b) + '%' : '-';
const dataBr = d => d ? d.split('-').reverse().join('/') : '';
const contar = (lista, f) => { const m = new Map(); lista.forEach(t => { const k = f(t); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
const tempo = s => s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min' : s < DIA ? (s / 3600).toFixed(1).replace('.', ',') + ' h' : (s / DIA).toFixed(1).replace('.', ',') + ' dias';

export function criarDashboard(abrir) {
  let trocas = [];
  const f = { sup: '', posto: '', colab: '', dias: '0' };
  const doColab = t => !f.colab || t.sNome === f.colab || t.tNome === f.colab;
  const ligar = (id, k) => $(id).onchange = e => { f[k] = e.target.value; desenhar(); };
  $('dColab').onchange = e => { f.colab = e.target.value; desenhar(); };
  let cadastrados = [], excecoes = [], cfg = { limite: 0, diaInicio: 1 }, ultimaCarga = 0;
  async function carregarExtras() {
    ultimaCarga = Date.now();
    try {
      cfg = await lerCiclo();
      excecoes = (await getDocs(collection(db, 'excecoes'))).docs.map(d => d.data());
      if (!cadastrados.length) cadastrados = (await getDoc(doc(db, 'publico', 'listas'))).data()?.colabs?.map(c => c.nome) || [];
    } catch (x) { console.error(x); }
    desenhar();
  }
  ligar('dSup', 'sup'); ligar('dPosto', 'posto'); ligar('dPeriodo', 'dias');
  $('dLimpar').onclick = () => { Object.assign(f, { sup: '', posto: '', colab: '', dias: '0' }); $('dPeriodo').value = '0'; $('dColab').value = ''; desenhar(); };

  function opcoes(id, valores, rotulo) {
    const s = $(id), atual = f[id === 'dSup' ? 'sup' : 'posto'];
    s.replaceChildren(new Option(rotulo, ''), ...valores.map(v => new Option(v, v)));
    s.value = valores.includes(atual) ? atual : '';
    f[id === 'dSup' ? 'sup' : 'posto'] = s.value;
  }

  let pred = () => true, rotulo = '';
  function cartao(rotulo, valor, cor, nota, status, extra) {
    const c = el('div', 'kpi ' + cor);
    if (status) {
      c.classList.add('clic'); c.tabIndex = 0; c.setAttribute('role', 'button');
      c.onclick = () => abrir(status, t => pred(t) && (!extra || extra(t)), rotuloFiltros());
      c.onkeydown = e => { if (e.key === 'Enter') c.onclick(); };
    }
    c.append(el('span', 'kr', rotulo), el('b', 'kv', valor), el('small', '', nota || ''));
    return c;
  }
  const barraEmpilhada = (a, p, r) => {
    const t = a + p + r || 1, b = el('div', 'pilha');
    [['ver', a, 'Aprovadas'], ['amb', p, 'Pendentes'], ['verm', r, 'Recusadas']].forEach(([c, n, nome]) => {
      if (!n) return;
      const s = el('i', 'seg ' + c, n); s.style.flex = n / t; s.title = `${nome}: ${n}`; b.append(s);
    });
    return b;
  };

  const rotuloFiltros = () => [f.sup, f.posto, f.colab, +f.dias ? 'últimos ' + f.dias + ' dias' : ''].filter(Boolean).join(' · ');
  function desenhar() {
    opcoes('dSup', [...new Set(trocas.map(t => t.sSup))].sort((a, b) => a.localeCompare(b)), 'Todos os supervisores');
    opcoes('dPosto', [...new Set(trocas.map(t => t.sPosto))].sort((a, b) => a.localeCompare(b)), 'Todos os postos');
    const nomes = [...new Set([...cadastrados, ...trocas.flatMap(t => [t.sNome, t.tNome])])].sort((a, b) => a.localeCompare(b));
    $('dColab').replaceChildren(new Option('Todos os colaboradores', ''), ...nomes.map(v => new Option(v, v)));
    $('dColab').value = nomes.includes(f.colab) ? f.colab : ''; f.colab = $('dColab').value;
    const corte = +f.dias ? Date.now() / 1000 - f.dias * DIA : 0;
    const base = trocas.filter(t => (!f.posto || t.sPosto === f.posto) && doColab(t) && seg(t) >= corte);
    const L = base.filter(t => !f.sup || t.sSup === f.sup);
    pred = t => doColab(t) && (!f.sup || t.sSup === f.sup) && (!f.posto || t.sPosto === f.posto) && seg(t) >= (+f.dias ? Date.now() / 1000 - f.dias * DIA : 0);
    const n = s => L.filter(t => t.status === s).length;
    const ap = n('Aprovada'), pe = n('Pendente'), re = n('Recusada');
    const dec = L.filter(t => t.analisadoEm?.seconds && t.criado?.seconds);
    const medio = dec.length ? dec.reduce((s, t) => s + t.analisadoEm.seconds - t.criado.seconds, 0) / dec.length : 0;

    // exceções ao limite: quem recebeu trocas extras, em qual ciclo e quanto já usou
    const nomeDe = new Map(trocas.map(t => [t.sMat, t.sNome]));
    const hojeIso = new Date().toISOString().slice(0, 10), cicloHoje = cicloDe(hojeIso, cfg.diaInicio);
    const exc = excecoes.map(e => ({ ...e, nome: nomeDe.get(e.mat) || e.mat, ci: cicloDe(e.ini, cfg.diaInicio) }))
      .filter(e => !f.colab || e.nome === f.colab).sort((a, b) => b.ini.localeCompare(a.ini) || a.nome.localeCompare(b.nome));
    const excAtivas = exc.filter(e => e.ci.fim >= cicloHoje.ini).length;
    const ul = el('ul', 'lista');
    exc.forEach(e => {
      const li = el('li', 'troca ' + (e.ci.fim >= cicloHoje.ini ? 'Pendente' : 'Aprovada')), c = el('div', 'cab');
      c.append(el('span', 'nome', e.nome), el('span', 'bd', `+${e.extra}`),
        el('span', 'sub', `Ciclo ${textoCiclo(e.ci)} · usou ${usadas(trocas, e.mat, e.ci)} de ${cfg.limite + e.extra} · ${e.ci.fim >= cicloHoje.ini ? 'ativa' : 'encerrada'}`));
      li.append(c); ul.append(li);
    });
    if (!exc.length) ul.append(el('li', 'vazia', 'Nenhuma exceção liberada.'));
    $('dExc').replaceChildren(ul);

    $('dKpis').replaceChildren(
      cartao('Total de trocas', L.length, 'azul', f.sup || ($('dSup').closest('label').classList.contains('hide') ? 'Todas as suas trocas' : 'Todos os supervisores'), 'todas'),
      cartao('Aprovadas', ap, 'ver', pct(ap, L.length) + ' do total', 'Aprovada'),
      cartao('Pendentes', pe, 'amb', 'aguardando análise', 'Pendente'),
      cartao('Recusadas', re, 'verm', pct(re, L.length) + ' do total', 'Recusada'),
      cartao('Taxa de aprovação', pct(ap, ap + re), 'azul', 'entre as analisadas', 'todas', t => t.status !== 'Pendente'),
      cartao('Exceções ativas', excAtivas, 'azul', 'trocas extras liberadas'),
      cartao('Tempo médio', dec.length ? tempo(medio) : '-', 'cinza', 'até a decisão', 'todas', t => t.status !== 'Pendente'));

    // por supervisor (ignora o filtro de supervisor, para comparar; clicar filtra)
    if (!$('dSups').closest('.soAdmin')?.classList.contains('hide')) {
    const sups = [...new Set(base.map(t => t.sSup))].map(s => {
      const x = base.filter(t => t.sSup === s);
      return { s, total: x.length, a: x.filter(t => t.status === 'Aprovada').length, p: x.filter(t => t.status === 'Pendente').length, r: x.filter(t => t.status === 'Recusada').length };
    }).sort((a, b) => b.total - a.total);
    const max = Math.max(1, ...sups.map(x => x.total));
    const ul = el('div', 'barras');
    sups.forEach(x => {
      const l = el('button', 'brow' + (f.sup === x.s ? ' sel' : '')); l.type = 'button';
      const cab = el('div', 'bcab'); cab.append(el('b', '', x.s), el('span', '', `${x.total} troca(s) · ${pct(x.a, x.a + x.r)} aprovadas`));
      const trilho = el('div', 'trilho'), p = barraEmpilhada(x.a, x.p, x.r); p.style.width = (x.total * 100 / max) + '%'; trilho.append(p);
      const leg = el('small', '', `✅ ${x.a}  ⏳ ${x.p}  ❌ ${x.r}`);
      l.append(cab, trilho, leg);
      l.onclick = () => { f.sup = f.sup === x.s ? '' : x.s; desenhar(); };
      ul.append(l);
    });
    if (!sups.length) ul.append(el('p', 'vazia', 'Nenhuma troca no período.'));
    $('dSups').replaceChildren(ul);
    }

    // últimos 14 dias
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const dias = Array.from({ length: 14 }, (_, i) => new Date(hoje.getTime() - (13 - i) * DIA * 1000));
    const porDia = dias.map(d => L.filter(t => { const s = seg(t) * 1000; return s >= d && s < +d + DIA * 1000; }).length);
    const mx = Math.max(1, ...porDia), col = el('div', 'colunas');
    dias.forEach((d, i) => {
      const c = el('div', 'col'), b = el('i', 'pilar'); b.style.height = Math.max(porDia[i] ? 6 : 2, porDia[i] * 100 / mx) + '%';
      c.append(el('small', 'cn', porDia[i] || ''), b, el('small', 'cd', String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0')));
      col.append(c);
    });
    $('dDias').replaceChildren(col);

    const rank = (id, itens) => {
      const m = Math.max(1, ...itens.map(i => i[1])), box = el('div', 'rank');
      itens.slice(0, 6).forEach(([k, v]) => {
        const r = el('div', 'rk'), b = el('i', 'fita'); b.style.width = (v * 100 / m) + '%';
        r.append(el('span', '', k), el('b', '', v), b); box.append(r);
      });
      if (!itens.length) box.append(el('p', 'vazia', 'Sem dados.'));
      $(id).replaceChildren(box);
    };
    rank('dMotivos', contar(L, t => t.motivo));
    rank('dPostos', contar(L, t => t.sPosto));

    // últimas trocas liberadas
    const lib = L.filter(t => t.status === 'Aprovada').sort((a, b) => (b.analisadoEm?.seconds || 0) - (a.analisadoEm?.seconds || 0)).slice(0, 8);
    const u = el('ul', 'lista');
    lib.forEach(t => {
      const li = el('li', 'troca Aprovada'), c = el('div', 'cab');
      c.append(el('span', 'nome', t.sNome), el('span', 'bd', 'Aprovada'),
        el('span', 'sub', `${t.sSup} · folga ${dataBr(t.sData)} · cobre ${t.tNome}`));
      li.append(c); u.append(li);
    });
    if (!lib.length) u.append(el('li', 'vazia', 'Nenhuma troca liberada neste filtro.'));
    $('dLiberadas').replaceChildren(u);
  }
  window.addEventListener('excecoes-mudou', carregarExtras);
  carregarExtras();
  return { atualizar(t) { trocas = t; desenhar(); if (Date.now() - ultimaCarga > 60000) carregarExtras(); }, recarregar: carregarExtras };
}
