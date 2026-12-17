import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, setPersistence, browserSessionPersistence,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, updateDoc, collection, query, where, onSnapshot, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { criarPainel } from "./lista.js";
import { criarDashboard } from "./dashboard.js";
import { criarLimite } from "./ciclo.js";
import { observarPedidos, estado as estadoPed } from "./pedidos.js";
import { registrarPwa, botaoAvisos, detectorDeNovas } from "./pwa.js";
import { app, db, $, emailSup, quemAnalisou, aviso, confirmar, pedirRecusa, erroLogin } from "./comum.js";

const auth = getAuth(app);
let parar = null;
const dataBr = d => d ? d.split('-').reverse().join('/') : '';
const hora = t => t ? t.toDate().toLocaleString('pt-BR') : '';
function mostrar(parte) {
  ['fLogin', 'fNova', 'area'].forEach(i => $(i).classList.toggle('hide', i !== parte));
}

const limite = criarLimite();
const dash = criarDashboard((st, fn, r) => painel.abrir(st, fn, r));
const painel = criarPainel({
  extras: [{ id: 'dash', rotulo: 'Dashboard', icone: '📊', vista: 'vistaDash' },
    { id: 'limite', rotulo: 'Limite de trocas', icone: '⏱️', vista: 'vistaLimite' },
    { id: 'pedidos', rotulo: 'Pedidos de acesso', icone: '🔑', vista: 'vistaPedidos', contar: () => estadoPed.n }],
  detalhes: t => [
    ['Solicitante', `${t.sNome} (matrícula ${t.sMat}) - ${t.sPosto}`],
    ['Motivo', t.motivo], ['Folga em', dataBr(t.sData)],
    ['Quem vai cobrir', `${t.tNome} (RE ${t.tRe}) - ${t.tPosto}`],
    ['Cobertura', `${t.tNome} trabalha em ${dataBr(t.sData)} no lugar de ${t.sNome}, que paga em ${dataBr(t.tData)}`],
    ['Status', t.analisadoEm ? `${t.status}${quemAnalisou(t)} em ${hora(t.analisadoEm)}` : t.status],
    ...(t.motivoRecusa ? [['Observação do supervisor', t.motivoRecusa]] : [])
  ],
  botoes: t => (t.status !== 'Pendente' ? [] : [['Aprovar', 'ok', 'Aprovada'], ['Recusar', 'del', 'Recusada']].map(([rotulo, classe, status]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = rotulo; b.className = classe;
    b.onclick = async () => {
      const dados = { status, analisadoPor: auth.currentUser.email, analisadoEm: serverTimestamp() };
      if (status === 'Recusada') { const m = await pedirRecusa(t.sNome); if (m === null) return; if (m) dados.motivoRecusa = m; }
      else if (!await confirmar('Aprovar a troca de ' + t.sNome + '?')) return;
      try {
        await updateDoc(doc(db, 'trocas', t.id), dados);
      } catch (x) { console.error(x); aviso('Não foi possível registrar a decisão.', 'erro'); }
    };
    return b;
  }))
});

function entrar(nome) {
  $('eu').textContent = nome;
  mostrar('area');
  botaoAvisos($('sair').parentNode);
  const novas = detectorDeNovas('Nova troca para aprovar');
  const pararTrocas = onSnapshot(query(collection(db, 'trocas'), where('sSup', '==', nome)),
    s => { novas(s); { const l = s.docs.map(d => ({ ...d.data(), id: d.id })); painel.atualizar(l); dash.atualizar(l); limite.atualizar(l); } },
    x => { console.error(x); aviso('Não foi possível carregar as trocas.', 'erro'); });
  const pararPedidos = observarPedidos(painel);
  parar = () => { pararTrocas(); pararPedidos(); };
}

$('fLogin').onsubmit = async e => {
  e.preventDefault();
  try {
    await setPersistence(auth, browserSessionPersistence);
    await signInWithEmailAndPassword(auth, emailSup($('usuario').value), $('senha').value);
    $('senha').value = '';
  } catch (x) { console.error(x); aviso(erroLogin(x), 'erro'); }
};
$('fNova').onsubmit = async e => {
  e.preventDefault();
  const atual = $('provisoria').value, nova = $('nova1').value, user = auth.currentUser;
  if (nova !== $('nova2').value) return aviso('As senhas não são iguais.', 'erro');
  if (nova === atual) return aviso('A nova senha deve ser diferente da recebida.', 'erro');
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, atual));
    await updatePassword(user, nova);
    const ref = doc(db, 'aprovadores', user.uid);
    await updateDoc(ref, { trocarSenha: false });
    e.target.reset();
    entrar((await getDoc(ref)).data().nome);
  } catch (x) { console.error(x); aviso('Não foi possível salvar. Confira a senha recebida.', 'erro'); }
};
$('sair').onclick = () => signOut(auth).then(() => location.reload());

onAuthStateChanged(auth, async user => {
  parar?.(); parar = null;
  mostrar('fLogin');
  if (!user) return;
  try {
    const acesso = await getDoc(doc(db, 'aprovadores', user.uid));
    if (!acesso.exists()) throw new Error('sem acesso');
    acesso.data().trocarSenha ? mostrar('fNova') : entrar(acesso.data().nome);
  } catch (x) {
    console.error(x);
    aviso('Seu acesso não está liberado. Fale com o administrador.', 'erro');
    signOut(auth);
  }
});

registrarPwa();
