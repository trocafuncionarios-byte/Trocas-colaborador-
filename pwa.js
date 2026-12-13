// PWA + avisos de nova troca (funcionam com o app aberto ou em segundo plano recente)
const dataBr = d => d ? d.split('-').reverse().join('/') : '';
let titulo0 = document.title, pendentes = 0;

export async function registrarPwa() {
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('./sw.js'); }
  catch (x) { console.error(x); return null; }
}

export async function notificar(titulo, corpo, tag) {
  if (document.hidden) {
    pendentes++; document.title = '(' + pendentes + ') ' + titulo0;
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const icone = document.querySelector('link[rel=icon]')?.href;
  const opcoes = { body: corpo, tag, icon: icone, badge: 'badge-96.png',
    vibrate: [200, 100, 200], data: { url: location.href } };
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(titulo, opcoes);
  } catch (x) { console.error(x); try { new Notification(titulo, opcoes); } catch (y) { console.error(y); } }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { pendentes = 0; document.title = titulo0; }
});

// Botão para o usuário permitir avisos (o navegador exige um toque)
export function botaoAvisos(onde) {
  if (!('Notification' in window) || Notification.permission === 'granted' || onde.querySelector('.btn-avisos')) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sec btn-avisos';
  b.textContent = Notification.permission === 'denied' ? '🔕 Avisos bloqueados no navegador' : '🔔 Ativar avisos';
  b.onclick = async () => {
    if (Notification.permission === 'denied') {
      return alert('Os avisos estão bloqueados. Toque no cadeado ao lado do endereço do site, vá em Permissões e permita Notificações.');
    }
    const r = await Notification.requestPermission();
    if (r === 'granted') { b.remove(); notificar('Avisos ativados', 'Você será avisado quando chegar uma nova troca.', 'teste'); }
  };
  onde.prepend(b);
}

// Devolve uma função para usar dentro do onSnapshot de 'trocas'.
// Ignora a primeira carga e avisa só das trocas novas pendentes.
export function detectorDeNovas(titulo) {
  let pronto = false;
  return s => {
    if (pronto) s.docChanges().forEach(c => {
      const t = c.doc.data();
      if (c.type === 'added' && t.status === 'Pendente' && !c.doc.metadata.hasPendingWrites) {
        notificar(titulo, `${t.sNome} pediu folga em ${dataBr(t.sData)}, coberta por ${t.tNome}. Paga em ${dataBr(t.tData)}.`, c.doc.id);
      }
    });
    pronto = true;
  };
}
