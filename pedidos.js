// Pedidos de cadastro enviados pelos colaboradores.
// Usado pelo administrador e pelo supervisor: quem aprova cria o acesso e entrega a senha provisória.
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut, setPersistence, inMemoryPersistence }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { collection, onSnapshot, doc, getDoc, setDoc, deleteDoc, runTransaction }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { db, $, emailDe, aviso, confirmar, pedir } from "./comum.js";
import { firebaseConfig } from "./firebase-config.js";
import { notificar } from "./pwa.js";

export const estado = { n: 0 };   // quantidade de pedidos, para o número no menu
const digitos = s => String(s).replace(/\D/g, '');
const fmtCpf = s => digitos(s).replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
const mascara = c => '***.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-**';
const hora = t => t?.toDate ? t.toDate().toLocaleString('pt-BR') : 'agora';
function cpfValido(c) {
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  return [9, 10].every(n => {
    let s = 0;
    for (let i = 0; i < n; i++) s += c[i] * (n + 1 - i);
    return (s * 10 % 11) % 10 == c[n];
  });
}
function gerarSenha() {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint32Array(10))].map(n => letras[n % letras.length]).join('');
}
// Cria o login numa segunda conexão, para quem aprova não ser desconectado
let authNovo;
async function criarLogin(email, senha, mat) {
  authNovo ??= getAuth(getApps().find(a => a.name === 'pedidos') || initializeApp(firebaseConfig, 'pedidos'));
  await setPersistence(authNovo, inMemoryPersistence);
  const { user } = await createUserWithEmailAndPassword(authNovo, email, senha);
  try { await setDoc(doc(db, 'usuarios', user.uid), { mat, trocarSenha: true }); }
  catch (x) { await user.delete(); throw x; }
  await signOut(authNovo);
  return user.uid;
}
const refListas = doc(db, 'publico', 'listas');
const erroMsg = x => x.code === 'auth/email-already-in-use' ? 'esta matrícula já tem um login. Peça ao administrador para conferir.'
  : x.code === 'permission-denied' ? 'sem permissão. Confira se as regras do Firebase foram atualizadas.' : x.message;

async function aprovarCadastro(p) {
  if (!cpfValido(p.cpf)) return aviso('O CPF deste pedido é inválido. Recuse o pedido e peça para o colaborador refazer.', 'erro');
  const mat = (await pedir(`Informe a matrícula de ${p.nome}:`, 'text', ''))?.trim();
  if (!mat) return;
  if (!/^[A-Za-z0-9_-]{1,30}$/.test(mat)) return aviso('A matrícula deve ter só letras, números, - ou _.', 'erro');
  const c = { mat, nome: p.nome, cpf: p.cpf, re: p.re, posto: p.posto };
  if (!await confirmar(`Cadastrar ${c.nome} com a matrícula ${c.mat} e criar o acesso?`)) return;
  try {
    await runTransaction(db, async tx => {
      const colabs = (await tx.get(refListas)).data()?.colabs || [];
      if (colabs.some(x => x.mat.toLowerCase() === c.mat.toLowerCase() || x.re === c.re)) throw new Error('matrícula ou RE já cadastrado.');
      tx.set(doc(db, 'colaboradores', c.mat), c);
      tx.update(refListas, { colabs: [...colabs, { mat: c.mat, nome: c.nome, cpf: mascara(c.cpf), re: c.re, posto: c.posto }] });
    });
    const senha = gerarSenha();
    await criarLogin(emailDe(c.mat), senha, c.mat);
    await deleteDoc(doc(db, 'pedidos', p.id));
    await pedir(`Anote e entregue a ${c.nome}.\nUsuário (matrícula): ${c.mat}\nSenha provisória (não será mostrada de novo):`, 'text', senha);
  } catch (x) { console.error(x); aviso('Não foi possível aprovar: ' + erroMsg(x), 'erro'); }
}
async function recusar(p) {
  if (!await confirmar('Recusar e apagar este pedido?')) return;
  deleteDoc(doc(db, 'pedidos', p.id)).catch(x => { console.error(x); aviso('Não foi possível apagar.', 'erro'); });
}

const botao = (t, c, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.className = c; b.onclick = f; return b; };
const abertos = new Set();
function linha(p) {
  const li = document.createElement('li'); li.className = 'troca Pendente';
  const cab = document.createElement('button'); cab.type = 'button'; cab.className = 'cab';
  const n = document.createElement('span'); n.className = 'nome'; n.textContent = p.nome;
  const bd = document.createElement('span'); bd.className = 'bd'; bd.textContent = 'Cadastro';
  const sub = document.createElement('span'); sub.className = 'sub'; sub.textContent = `RE ${p.re} · ${p.posto}`;
  cab.append(n, bd, sub);
  const corpo = document.createElement('div'); corpo.className = 'corpo' + (abertos.has(p.id) ? '' : ' hide');
  [['Nome', p.nome], ['CPF', fmtCpf(p.cpf)], ['RE', p.re], ['Posto', p.posto], ['Enviado em', hora(p.criado)]]
    .forEach(([k, v]) => { const d = document.createElement('div'), b = document.createElement('b'); b.textContent = k; d.append(b, document.createTextNode(v)); corpo.append(d); });
  const ac = document.createElement('div'); ac.className = 'acoes';
  ac.append(botao('Aprovar cadastro', 'ok', () => aprovarCadastro(p)), botao('Recusar', 'del', () => recusar(p)));
  corpo.append(ac);
  cab.onclick = () => { const abre = corpo.classList.toggle('hide') === false; abre ? abertos.add(p.id) : abertos.delete(p.id); };
  li.append(cab, corpo);
  return li;
}

// painel: objeto devolvido por criarPainel (para atualizar o número no menu)
export function observarPedidos(painel) {
  let pronto = false;
  return onSnapshot(collection(db, 'pedidos'), async s => {
    const ps = s.docs.map(d => ({ ...d.data(), id: d.id }));
    estado.n = ps.length;
    if (pronto) s.docChanges().forEach(c => {
      if (c.type === 'added') notificar('Novo pedido de acesso', `${c.doc.data().nome} pediu cadastro.`, c.doc.id);
    });
    pronto = true;
    ps.sort((a, b) => (b.criado?.seconds ?? 1e12) - (a.criado?.seconds ?? 1e12));
    const ul = $('listaPedidos');
    ul.replaceChildren(...ps.map(p => linha(p)));
    if (!ps.length) { const v = document.createElement('li'); v.className = 'vazia'; v.textContent = 'Nenhum pedido no momento.'; ul.append(v); }
    painel.menu();
  }, x => { console.error(x); aviso('Não foi possível carregar os pedidos.', 'erro'); });
}
