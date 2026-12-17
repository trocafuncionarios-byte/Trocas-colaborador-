import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig, DOMINIO_LOGIN } from "./firebase-config.js";

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const $ = id => document.getElementById(id);
// O login do colaborador é a matrícula; o Firebase exige o formato de e-mail
export const emailDe = mat => mat.trim().toLowerCase() + '@colab.' + DOMINIO_LOGIN;
// Quem recuperou a senha recebe um login novo (versão 2, 3...); a versão atual fica em acessos/{matrícula}
export async function emailAcesso(mat) {
  let n = 1;
  try { n = (await getDoc(doc(db, 'acessos', mat.trim().toLowerCase()))).data()?.n || 1; } catch (x) { console.error(x); }
  return n > 1 ? mat.trim().toLowerCase() + '.v' + n + '@colab.' + DOMINIO_LOGIN : emailDe(mat);
}
export const emailSup = usuario => usuario.trim().toLowerCase() + '@sup.' + DOMINIO_LOGIN;
// Nome de quem decidiu: o supervisor só aprova trocas dele (regra do banco), então é o supervisor da troca
export const nomeAnalise = t => !t.analisadoPor ? '' :
  /@sup\./.test(t.analisadoPor) ? t.sSup : 'Administrador';
export const quemAnalisou = t => !t.analisadoPor ? '' :
  /@sup\./.test(t.analisadoPor) ? ` por ${t.sSup} (supervisor)` : ' pelo administrador';
export const vazio = () => ({ colabs: [], supervisores: [], postos: [], motivos: [] });
export function opcoes(id, lista) {
  const el = $(id), atual = el.value;
  el.replaceChildren(new Option('Selecione...', ''), ...lista.map(([v, t]) => new Option(t, v)));
  el.value = lista.some(([v]) => v === atual) ? atual : '';
}
export const simples = l => l.map(v => [v, v]);
document.querySelectorAll('input.ver').forEach(c => c.onchange = () => $('senha').type = c.checked ? 'text' : 'password');

// ---------- Avisos na tela (substituem as janelas padrão do navegador) ----------
function janela(texto, { tipo = 'info', cancelar = false, campo = null, valor = '', ok = 'OK' } = {}) {
  return new Promise(resolver => {
    const d = document.createElement('dialog');
    d.className = tipo;
    d.innerHTML = '<form method="dialog"><div class="icone"></div><p></p><div class="row"></div></form>';
    d.querySelector('.icone').textContent = { erro: '!', sucesso: '✓', pergunta: '?' }[tipo] || 'i';
    d.querySelector('p').textContent = texto;
    const form = d.querySelector('form'), botoes = d.querySelector('.row');
    let entrada;
    if (campo) {
      entrada = document.createElement('input');
      entrada.type = campo;
      entrada.value = valor;
      entrada.readOnly = Boolean(valor);
      form.insertBefore(entrada, botoes);
    }
    const novo = (rotulo, valorRetorno, classe) => {
      const b = document.createElement('button');
      b.value = valorRetorno; b.textContent = rotulo; b.className = classe;
      botoes.append(b);
    };
    novo(ok, 'ok', tipo === 'erro' ? 'del' : '');
    if (cancelar) novo('Cancelar', '', 'sec');
    d.onclose = () => {
      const confirmou = d.returnValue === 'ok';
      d.remove();
      resolver(campo ? (confirmou ? entrada.value : null) : confirmou);
    };
    document.body.append(d);
    d.showModal();
  });
}
// Janela de recusa: a observação é opcional ("" = sem observação); null = cancelou
export function pedirRecusa(nome) {
  return new Promise(resolver => {
    const d = document.createElement('dialog');
    d.className = 'pergunta';
    d.innerHTML = '<form method="dialog"><div class="icone">?</div><p></p><textarea rows="3" maxlength="300" placeholder="Observação (opcional)"></textarea><div class="row"></div></form>';
    d.querySelector('p').textContent = 'Recusar a troca de ' + nome + '? Se quiser, deixe uma observação para o colaborador.';
    const txt = d.querySelector('textarea'), linha = d.querySelector('.row');
    const ok = document.createElement('button'); ok.type = 'button'; ok.textContent = 'Recusar'; ok.className = 'del';
    const cancela = document.createElement('button'); cancela.type = 'button'; cancela.textContent = 'Cancelar'; cancela.className = 'sec';
    linha.append(ok, cancela);
    const fim = v => { d.remove(); resolver(v); };
    cancela.onclick = () => fim(null);
    d.oncancel = e => { e.preventDefault(); fim(null); };
    ok.onclick = () => fim(txt.value.trim());
    document.body.append(d); d.showModal();
  });
}
export const aviso = (texto, tipo = 'info') => janela(texto, { tipo });
export const confirmar = texto => janela(texto, { tipo: 'pergunta', cancelar: true, ok: 'Confirmar' });
export const pedir = (texto, campo = 'password', valor = '') =>
  janela(texto, { tipo: 'pergunta', cancelar: !valor, campo, valor });

// Explica a falha de login e mostra o código do Firebase
export function erroLogin(x) {
  const motivos = {
    'auth/invalid-credential': 'Usuário ou senha não conferem.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
    'auth/network-request-failed': 'Falha de conexão com o Firebase.',
    'auth/user-disabled': 'Este usuário está desativado.',
    'auth/operation-not-allowed': 'O login por e-mail e senha está desativado no Firebase.'
  };
  return (motivos[x.code] || 'Não foi possível entrar.') + '\n\nCódigo: ' + (x.code || x.message);
}
