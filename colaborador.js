import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, setPersistence, browserSessionPersistence,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, setDoc, updateDoc, collection, addDoc, serverTimestamp, query, where, onSnapshot }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { criarPainel } from "./lista.js";
import { registrarPwa } from "./pwa.js";
import { emailAcesso, app, db, $, vazio, opcoes, simples, emailDe, quemAnalisou, aviso, pedir, erroLogin } from "./comum.js";

const auth = getAuth(app);
let L = vazio(), eu = '', parar = [], partes = [];
const dataBr = d => d ? d.split('-').reverse().join('/') : '';
const hora = t => t ? t.toDate().toLocaleString('pt-BR') : '';
const achar = m => L.colabs.find(c => c.mat === m);
function preencher(ids, posto, mat) {
  const c = achar(mat);
  ids.forEach(i => $(i).value = c ? c.mat : '');
  $(posto).value = c ? c.posto : '';
  if (posto === 'tPosto') rotuloPaga(c?.nome);
}
function rotuloPaga(nome) {
  $('rotuloPaga').textContent = `Data em que eu vou pagar a troca para ${nome || 'o colaborador'} (trabalhar no lugar dele)`;
}
const solic = ['sMat', 'sNome', 'sCpf'], subst = ['tNome', 'tRe'];
solic.forEach(i => $(i).onchange = e => preencher(solic, 'sPosto', e.target.value));
subst.forEach(i => $(i).onchange = e => preencher(subst, 'tPosto', e.target.value));

$('fTroca').onsubmit = async e => {
  e.preventDefault();
  const s = achar($('sMat').value), t = achar($('tNome').value);
  if (!s || !t) return aviso('Selecione os dois colaboradores.');
  if (s === t) return aviso('O colaborador não pode trocar com ele mesmo.');
  const botao = e.target.querySelector('button');
  botao.disabled = true;
  try {
    const ref = await addDoc(collection(db, 'trocas'), {
      sMat: s.mat, sNome: s.nome, sPosto: $('sPosto').value, motivo: $('sMotivo').value,
      sData: $('sData').value, sSup: $('sSup').value,
      tMat: t.mat, tNome: t.nome, tRe: t.re, tPosto: $('tPosto').value,
      tData: $('tData').value, tSup: $('sSup').value,
      liberada: $('liberada').checked, status: 'Pendente', criado: serverTimestamp()
    });
    e.target.reset();
    preencher(solic, 'sPosto', eu);
    aviso('Solicitação registrada. Protocolo: ' + ref.id, 'sucesso');
    painel.selecionar('Pendente');
  } catch (x) {
    aviso('Não foi possível enviar. Atualize a página e tente novamente.', 'erro');
    console.error(x);
  }
  botao.disabled = false;
};

$('fTroca').onreset = () => setTimeout(() => { preencher(solic, 'sPosto', eu); rotuloPaga(); });

const painel = criarPainel({
  extras: [{ id: 'nova', rotulo: 'Nova solicitação', icone: '➕', vista: 'vistaNova' }],
  extrasAntes: true, inicial: 'nova', prefixo: 'Meu histórico - ',
  detalhes: t => [
    ['Protocolo', t.id], ['Registrada em', hora(t.criado) || 'agora'],
    ['Status', t.status + quemAnalisou(t)], ['Analisada em', hora(t.analisadoEm) || '-'],
    ['Solicitante', `${t.sNome} (matrícula ${t.sMat})`], ['Posto do solicitante', t.sPosto],
    ['Motivo', t.motivo], ['Supervisor', t.sSup === t.tSup ? t.sSup : t.sSup + ' / ' + t.tSup],
    ['Quem vai cobrir a folga', `${t.tNome} (RE ${t.tRe}) - ${t.tPosto}`],
    [`Data da folga (${t.tNome} trabalha no lugar de ${t.sNome})`, dataBr(t.sData)],
    [`Data em que ${t.sNome} paga a troca para ${t.tNome}`, dataBr(t.tData)]
  ],
  botoes: () => []
});

function mostrarHistorico() {
  const todas = new Map(partes.flat().map(t => [t.id, t]));
  painel.atualizar([...todas.values()]);
}

async function carregar(acesso) {
  eu = acesso.data().mat;
  const meu = (await getDoc(doc(db, 'colaboradores', eu))).data();
  L = { ...vazio(), ...(await getDoc(doc(db, 'publico', 'listas'))).data() };
  const cs = [...L.colabs].sort((a, b) => a.nome.localeCompare(b.nome));
  const por = (k, l = cs) => l.map(c => [c.mat, c[k]]);
  const proprio = cs.filter(c => c.mat === eu), outros = cs.filter(c => c.mat !== eu);
  opcoes('sMat', por('mat', proprio)); opcoes('sNome', por('nome', proprio)); opcoes('sCpf', por('cpf', proprio));
  opcoes('tNome', por('nome', outros)); opcoes('tRe', por('re', outros));
  opcoes('sPosto', simples(L.postos)); opcoes('tPosto', simples(L.postos));
  opcoes('sSup', simples(L.supervisores));
  opcoes('sMotivo', simples(L.motivos));
  preencher(solic, 'sPosto', eu);
  $('eu').textContent = meu.nome;
  $('euDet').textContent = `Matrícula ${meu.mat} - CPF ***.${meu.cpf.slice(3, 6)}.${meu.cpf.slice(6, 9)}-** - RE ${meu.re} - ${meu.posto}`;
  parar = ['sMat', 'tMat'].map((campo, i) => onSnapshot(
    query(collection(db, 'trocas'), where(campo, '==', eu)),
    s => { partes[i] = s.docs.map(d => ({ ...d.data(), id: d.id })); mostrarHistorico(); },
    x => { console.error(x); aviso('Não foi possível carregar o histórico.', 'erro'); }));
}

$('fLogin').onsubmit = async e => {
  e.preventDefault();
  try {
    await setPersistence(auth, browserSessionPersistence);
    await signInWithEmailAndPassword(auth, await emailAcesso($('mat').value), $('senha').value);
    $('senha').value = '';
  } catch (x) { console.error(x); aviso(erroLogin(x), 'erro'); }
};
// ---- pedidos de cadastro e de nova senha (sem login) ----
const telas = ['fLogin', 'fCad', 'fEsq'];
const ir = t => telas.forEach(i => $(i).classList.toggle('hide', i !== t));
document.querySelectorAll('.voltar').forEach(b => b.onclick = () => ir('fLogin'));
$('irEsq').onclick = () => ir('fEsq');
$('irCad').onclick = async () => {
  ir('fCad');
  try {
    const postos = (await getDoc(doc(db, 'publico', 'postos'))).data()?.postos || [];
    opcoes('pcPosto', postos.map(p => [p, p]));
  } catch (x) { console.error(x); aviso('Não foi possível carregar os postos. Tente de novo mais tarde.', 'erro'); }
};
const cpfOk = c => {
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  return [9, 10].every(n => { let s = 0; for (let i = 0; i < n; i++) s += c[i] * (n + 1 - i); return (s * 10 % 11) % 10 == c[n]; });
};
const matOk = m => /^[A-Za-z0-9_-]{1,30}$/.test(m);
async function enviarPedido(e, id, dados, erro, ok) {
  e.preventDefault();
  const botao = e.target.querySelector('button');
  botao.disabled = true;
  try {
    await setDoc(doc(db, 'pedidos', id), { ...dados, criado: serverTimestamp() });
    e.target.reset(); ir('fLogin');
    aviso(ok, 'sucesso');
  } catch (x) { console.error(x); aviso(erro, 'erro'); }
  botao.disabled = false;
}
$('fCad').onsubmit = e => {
  const mat = $('pcMat').value.trim(), cpf = $('pcCpf').value.replace(/\D/g, '');
  if (!matOk(mat)) { e.preventDefault(); return aviso('A matrícula deve ter só letras, números, - ou _.', 'erro'); }
  if (!cpfOk(cpf)) { e.preventDefault(); return aviso('CPF inválido.', 'erro'); }
  return enviarPedido(e, 'cad_' + mat, { tipo: 'cad', mat, nome: $('pcNome').value.trim(), cpf, re: $('pcRe').value.trim(), posto: $('pcPosto').value },
    'Não foi possível enviar. Talvez essa matrícula já esteja cadastrada ou você já enviou um pedido. Fale com o administrador.',
    'Pedido enviado. Aguarde o administrador ou o supervisor liberar o seu acesso.');
};
$('fEsq').onsubmit = e => {
  const mat = $('peMat').value.trim(), cpf = $('peCpf').value.replace(/\D/g, '');
  if (!matOk(mat)) { e.preventDefault(); return aviso('Matrícula inválida.', 'erro'); }
  return enviarPedido(e, 'senha_' + mat, { tipo: 'senha', mat, cpf },
    'Não foi possível enviar. Confira a matrícula e o CPF, ou veja se você já enviou um pedido. Fale com o administrador.',
    'Pedido enviado. O administrador ou o supervisor vai gerar uma nova senha e entregar a você.');
};

$('sair').onclick = () => signOut(auth).then(() => location.reload());
$('trocarSenha').onclick = async () => {
  const atual = await pedir('Digite a senha atual:'), nova = atual && await pedir('Digite a nova senha (mínimo 8 caracteres):');
  if (!nova) return;
  if (nova.length < 8) return aviso('A nova senha precisa ter pelo menos 8 caracteres.');
  try {
    await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, atual));
    await updatePassword(auth.currentUser, nova);
    aviso('Senha alterada.', 'sucesso');
  } catch (x) { console.error(x); aviso('Não foi possível alterar a senha.', 'erro'); }
};

async function entrar(acesso) {
  await carregar(acesso);
  $('area').classList.remove('hide'); $('fLogin').classList.add('hide'); $('fNova').classList.add('hide');
}

$('fNova').onsubmit = async e => {
  e.preventDefault();
  const atual = $('provisoria').value, nova = $('nova1').value, user = auth.currentUser;
  if (nova !== $('nova2').value) return aviso('As senhas não são iguais.', 'erro');
  if (nova === atual) return aviso('A nova senha deve ser diferente da recebida.');
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, atual));
    await updatePassword(user, nova);
    const ref = doc(db, 'usuarios', user.uid);
    await updateDoc(ref, { trocarSenha: false });
    e.target.reset();
    await entrar(await getDoc(ref));
    aviso('Senha criada com sucesso.', 'sucesso');
  } catch (x) {
    console.error(x);
    aviso('Não foi possível salvar. Confira a senha recebida. Se continuar, fale com o administrador.', 'erro');
  }
};

onAuthStateChanged(auth, async user => {
  parar.forEach(p => p()); parar = []; partes = [];
  $('area').classList.add('hide'); $('fNova').classList.add('hide'); $('fCad').classList.add('hide'); $('fEsq').classList.add('hide'); $('fLogin').classList.remove('hide');
  if (!user) return;
  try {
    const acesso = await getDoc(doc(db, 'usuarios', user.uid));
    if (!acesso.exists()) throw new Error('sem acesso');
    if (acesso.data().trocarSenha) {
      $('fNova').classList.remove('hide'); $('fLogin').classList.add('hide');
      return;
    }
    await entrar(acesso);
  } catch (x) {
    console.error(x);
    aviso('Seu acesso não está liberado. Fale com o administrador.', 'erro');
    signOut(auth);
  }
});

registrarPwa();
