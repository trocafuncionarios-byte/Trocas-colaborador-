// Pedidos de cadastro e de nova senha enviados pelos colaboradores.
// Usado pelo administrador e pelo supervisor: quem aprova cria o acesso e entrega a senha provisória.
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut, setPersistence, inMemoryPersistence }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { collection, onSnapshot, doc, getDoc, setDoc, deleteDoc, runTransaction, getDocs, query, where }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { db, $, emailDe, aviso, confirmar, pedir } from "./comum.js";
import { firebaseConfig, DOMINIO_LOGIN } from "./firebase-config.js";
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
const refListas = doc(db, 'publico', 'listas'), refAcessos = doc(db, 'publico', 'acessos');
const erroMsg = x => x.code === 'auth/email-already-in-use' ? 'esta matrícula já tem um login. Peça ao administrador para conferir.'
  : x.code === 'permission-denied' ? 'sem permissão. Confira se as regras do Firebase foram atualizadas.' : x.message;

async function aprovarCadastro(p) {
  const c = { mat: p.mat, nome: p.nome, cpf: p.cpf, re: p.re, posto: p.posto };
  if (!cpfValido(c.cpf)) return aviso('O CPF deste pedido é inválido. Recuse o pedido e peça para o colaborador refazer.', 'erro');
  if (!await confirmar(`Cadastrar ${c.nome} (matrícula ${c.mat}) e criar o acesso?`)) return;
  try {
    await runTransaction(db, async tx => {
      const colabs = (await tx.get(refListas)).data()?.colabs || [];
      if (colabs.some(x => x.mat === c.mat || x.re === c.re)) throw new Error('matrícula ou RE já cadastrado.');
      tx.set(doc(db, 'colaboradores', c.mat), c);
      tx.update(refListas, { colabs: [...colabs, { mat: c.mat, nome: c.nome, cpf: mascara(c.cpf), re: c.re, posto: c.posto }] });
    });
    const senha = gerarSenha();
    await criarLogin(emailDe(c.mat), senha, c.mat);
    await deleteDoc(doc(db, 'pedidos', p.id));
    await pedir(`Anote e entregue a ${c.nome}.\nUsuário: ${c.mat}\nSenha provisória (não será mostrada de novo):`, 'text', senha);
  } catch (x) { console.error(x); aviso('Não foi possível aprovar: ' + erroMsg(x), 'erro'); }
}

// Sem servidor não dá para trocar a senha de um login existente: cria-se um login novo (versão 2, 3...) e o antigo perde o acesso
async function novaSenha(p, nome) {
  if (!await confirmar(`Gerar uma nova senha provisória para ${nome || 'matrícula ' + p.mat}? A senha antiga deixa de valer.`)) return;
  try {
    const chave = p.mat.trim().toLowerCase();
    const n = ((await getDoc(refAcessos)).data()?.[chave] || 1) + 1;
    const senha = gerarSenha();
    const uid = await criarLogin(`${chave}.v${n}@colab.${DOMINIO_LOGIN}`, senha, p.mat);
    await setDoc(refAcessos, { [chave]: n }, { merge: true });
    const antigos = await getDocs(query(collection(db, 'usuarios'), where('mat', '==', p.mat)));
    await Promise.all(antigos.docs.filter(d => d.id !== uid).map(d => deleteDoc(d.ref)));
    await deleteDoc(doc(db, 'pedidos', p.id));
    await pedir(`Anote e entregue a ${nome || 'matrícula ' + p.mat}.\nUsuário: ${p.mat}\nNova senha provisória (não será mostrada de novo):`, 'text', senha);
  } catch (x) { console.error(x); aviso('Não foi possível gerar a senha: ' + erroMsg(x), 'erro'); }
}
async function recusar(p) {
  if (!await confirmar('Recusar e apagar este pedido?')) return;
  deleteDoc(doc(db, 'pedidos', p.id)).catch(x => { console.error(x); aviso('Não foi possível apagar.', 'erro'); });
}

const botao = (t, c, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.className = c; b.onclick = f; return b; };
const abertos = new Set();
function linha(p, nomes) {
  const cad = p.tipo === 'cad', nome = cad ? p.nome : nomes.get(p.mat);
  const li = document.createElement('li'); li.className = 'troca Pendente';
  const cab = document.createElement('button'); cab.type = 'button'; cab.className = 'cab';
  const n = document.createElement('span'); n.className = 'nome'; n.textContent = nome || 'Matrícula ' + p.mat;
  const bd = document.createElement('span'); bd.className = 'bd'; bd.textContent = cad ? 'Cadastro' : 'Nova senha';
  const sub = document.createElement('span'); sub.className = 'sub';
  sub.textContent = cad ? `Matrícula ${p.mat} · ${p.posto}` : `Esqueci a senha · matrícula ${p.mat}`;
  cab.append(n, bd, sub);
  const corpo = document.createElement('div'); corpo.className = 'corpo' + (abertos.has(p.id) ? '' : ' hide');
  const det = cad
    ? [['Matrícula', p.mat], ['Nome', p.nome], ['CPF', fmtCpf(p.cpf)], ['RE', p.re], ['Posto', p.posto], ['Enviado em', hora(p.criado)]]
    : [['Matrícula', p.mat], ['Nome no cadastro', nome || '(não encontrado)'], ['CPF', 'informado e conferido com o cadastro'], ['Enviado em', hora(p.criado)]];
  det.forEach(([k, v]) => { const d = document.createElement('div'), b = document.createElement('b'); b.textContent = k; d.append(b, document.createTextNode(v)); corpo.append(d); });
  const ac = document.createElement('div'); ac.className = 'acoes';
  ac.append(cad ? botao('Aprovar cadastro', 'ok', () => aprovarCadastro(p)) : botao('Gerar nova senha', 'ok', () => novaSenha(p, nome)),
    botao('Recusar', 'del', () => recusar(p)));
  corpo.append(ac);
  cab.onclick = () => { const abre = corpo.classList.toggle('hide') === false; abre ? abertos.add(p.id) : abertos.delete(p.id); };
  li.append(cab, corpo);
  return li;
}

// painel: objeto devolvido por criarPainel (para atualizar o número no menu)
export function observarPedidos(painel) {
  let pronto = false, nomes = new Map();
  return onSnapshot(collection(db, 'pedidos'), async s => {
    const ps = s.docs.map(d => ({ ...d.data(), id: d.id }));
    estado.n = ps.length;
    try { nomes = new Map(((await getDoc(refListas)).data()?.colabs || []).map(c => [c.mat, c.nome])); } catch (x) { console.error(x); }
    if (pronto) s.docChanges().forEach(c => {
      if (c.type === 'added') notificar('Novo pedido de acesso', c.doc.data().tipo === 'cad' ? `${c.doc.data().nome} pediu cadastro.` : `Matrícula ${c.doc.data().mat} pediu nova senha.`, c.doc.id);
    });
    pronto = true;
    ps.sort((a, b) => (b.criado?.seconds ?? 1e12) - (a.criado?.seconds ?? 1e12));
    const ul = $('listaPedidos');
    ul.replaceChildren(...ps.map(p => linha(p, nomes)));
    if (!ps.length) { const v = document.createElement('li'); v.className = 'vazia'; v.textContent = 'Nenhum pedido no momento.'; ul.append(v); }
    painel.menu();
  }, x => { console.error(x); aviso('Não foi possível carregar os pedidos.', 'erro'); });
}
