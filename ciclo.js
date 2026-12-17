// Limite de trocas por colaborador em um ciclo (ex.: dia 1 ao último dia do mês). Configuração em publico/ciclo.
import { doc, getDoc, setDoc, deleteDoc, getDocs, collection } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { db, $, aviso } from "./comum.js";

const p2 = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const br = s => s.split('-').reverse().join('/');

export const lerCiclo = async () => {
  const d = (await getDoc(doc(db, 'publico', 'ciclo'))).data();
  return { limite: d?.limite || 0, diaInicio: d?.diaInicio || 1 };
};
// ciclo que contém a data (texto AAAA-MM-DD): do diaInicio de um mês até a véspera do diaInicio do mês seguinte
export function cicloDe(data, diaInicio) {
  const [a, m, d] = data.split('-').map(Number);
  const ini = new Date(a, m - 1 - (d < diaInicio ? 1 : 0), diaInicio);
  const fim = new Date(ini.getFullYear(), ini.getMonth() + 1, diaInicio - 1);
  return { ini: iso(ini), fim: iso(fim) };
}
// trocas pedidas pelo colaborador, com folga dentro do ciclo (recusadas não contam)
export const usadas = (trocas, mat, c) =>
  trocas.filter(t => t.sMat === mat && t.status !== 'Recusada' && t.sData >= c.ini && t.sData <= c.fim).length;
// trocas extras liberadas pelo administrador para o colaborador neste ciclo
export async function lerExtra(mat, c) {
  try { return (await getDoc(doc(db, 'excecoes', mat + '_' + c.ini))).data()?.extra || 0; } catch (x) { return 0; }
}
export const textoCiclo = c => `${br(c.ini)} a ${br(c.fim)}`;

// Tela do administrador e do supervisor
export function criarLimite() {
  let trocas = [], cfg = { limite: 0, diaInicio: 1 }, extras = [], pessoas = [];
  const hoje = () => iso(new Date());
  function desenhar() {
    const c = cicloDe(hoje(), cfg.diaInicio);
    $('lCiclo').textContent = cfg.limite ? `Ciclo atual: ${textoCiclo(c)}. Limite: ${cfg.limite} troca(s) por colaborador.` : 'Sem limite definido.';
    const extraDe = m => extras.filter(e => e.mat === m && e.ini === c.ini).reduce((s, e) => s + e.extra, 0);
    const porMat = new Map();
    trocas.filter(t => t.status !== 'Recusada' && t.sData >= c.ini && t.sData <= c.fim)
      .forEach(t => { const x = porMat.get(t.sMat) || { nome: t.sNome, n: 0, mat: t.sMat }; x.n++; porMat.set(t.sMat, x); });
    const lista = [...porMat.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome));
    const ul = $('lUso'); ul.replaceChildren();
    lista.forEach(x => {
      const max = cfg.limite + extraDe(x.mat);
      const li = document.createElement('li'); li.className = 'troca ' + (cfg.limite && x.n >= max ? 'Recusada' : 'Aprovada');
      const cab = document.createElement('div'); cab.className = 'cab';
      const n = document.createElement('span'); n.className = 'nome'; n.textContent = x.nome;
      const b = document.createElement('span'); b.className = 'bd'; b.textContent = cfg.limite ? `${x.n} de ${max}` + (max > cfg.limite ? ' (exceção)' : '') : String(x.n);
      cab.append(n, b); li.append(cab); ul.append(li);
    });
    if (!lista.length) { const li = document.createElement('li'); li.className = 'vazia'; li.textContent = 'Nenhuma troca com folga neste ciclo.'; ul.append(li); }
  }
  // exceções (só existe na tela do administrador)
  async function carregarExcecoes() {
    if (!$('eLista')) return;
    try { extras = (await getDocs(collection(db, 'excecoes'))).docs.map(d => d.data()); } catch (x) { console.error(x); return; }
    const c = cicloDe(hoje(), cfg.diaInicio), ul = $('eLista'); ul.replaceChildren();
    extras.filter(e => e.ini >= c.ini).sort((a, b) => a.ini.localeCompare(b.ini)).forEach(e => {
      const li = document.createElement('li'); li.className = 'troca Pendente';
      const cab = document.createElement('div'); cab.className = 'cab';
      const n = document.createElement('span'); n.className = 'nome';
      n.textContent = (pessoas.find(p => p.mat === e.mat)?.nome || e.mat) + ' · ciclo de ' + textoCiclo(cicloDe(e.ini, cfg.diaInicio));
      const b = document.createElement('button'); b.type = 'button'; b.className = 'del'; b.textContent = `+${e.extra} · Remover`;
      b.onclick = async () => { try { await deleteDoc(doc(db, 'excecoes', e.mat + '_' + e.ini)); await carregarExcecoes(); window.dispatchEvent(new Event('excecoes-mudou')); } catch (x) { console.error(x); aviso('Não foi possível remover.', 'erro'); } };
      cab.append(n, b); li.append(cab); ul.append(li);
    });
    if (!ul.children.length) { const li = document.createElement('li'); li.className = 'vazia'; li.textContent = 'Nenhuma exceção ativa.'; ul.append(li); }
    desenhar();
  }
  if ($('eSalvar')) {
    $('eData').value = hoje();
    getDoc(doc(db, 'publico', 'listas')).then(s => {
      pessoas = (s.data()?.colabs || []).slice().sort((a, b) => a.nome.localeCompare(b.nome));
      $('eColab').replaceChildren(new Option('Selecione o colaborador...', ''), ...pessoas.map(p => new Option(`${p.nome} - ${p.mat}`, p.mat)));
    }).catch(x => console.error(x));
    $('eSalvar').onclick = async () => {
      const mat = $('eColab').value;
      const p = pessoas.find(x => x.mat === mat), extra = Math.floor(+$('eExtra').value);
      if (!p) return aviso('Selecione o colaborador na lista.', 'erro');
      if (!$('eData').value) return aviso('Informe uma data dentro do ciclo.', 'erro');
      if (!(extra >= 1 && extra <= 50)) return aviso('Informe de 1 a 50 trocas extras.', 'erro');
      const ci = cicloDe($('eData').value, cfg.diaInicio);
      try {
        await setDoc(doc(db, 'excecoes', mat + '_' + ci.ini), { mat, ini: ci.ini, extra });
        aviso(`Exceção liberada: ${p.nome} pode fazer +${extra} troca(s) no ciclo de ${textoCiclo(ci)}.`, 'sucesso');
        $('eColab').value = ''; await carregarExcecoes(); window.dispatchEvent(new Event('excecoes-mudou'));
      } catch (x) { console.error(x); aviso('Não foi possível liberar a exceção.', 'erro'); }
    };
  }
  $('lSalvar').onclick = async () => {
    const limite = Math.floor(+$('lLimite').value), dia = Math.floor(+$('lDia').value);
    if (!(limite >= 0 && limite <= 99)) return aviso('Informe o limite de 0 a 99 (0 = sem limite).', 'erro');
    if (!(dia >= 1 && dia <= 28)) return aviso('O ciclo deve começar entre os dias 1 e 28.', 'erro');
    try {
      await setDoc(doc(db, 'publico', 'ciclo'), { limite, diaInicio: dia });
      cfg = { limite, diaInicio: dia }; desenhar(); carregarExcecoes(); aviso('Limite salvo.', 'sucesso');
    } catch (x) { console.error(x); aviso('Não foi possível salvar.', 'erro'); }
  };
  ['lLimite', 'lDia'].forEach(i => $(i).oninput = () => { const d = Math.floor(+$('lDia').value); if (d >= 1 && d <= 28) $('lPrev').textContent = 'Ciclo atual com este dia: ' + textoCiclo(cicloDe(hoje(), d)); });
  getDoc(doc(db, 'publico', 'ciclo')).then(s => {
    cfg = { limite: s.data()?.limite || 0, diaInicio: s.data()?.diaInicio || 1 };
    $('lLimite').value = cfg.limite; $('lDia').value = cfg.diaInicio;
    $('lPrev').textContent = 'Ciclo atual com este dia: ' + textoCiclo(cicloDe(hoje(), cfg.diaInicio));
    desenhar(); carregarExcecoes();
  }).catch(x => console.error(x));
  return { atualizar(t) { trocas = t; desenhar(); } };
}
