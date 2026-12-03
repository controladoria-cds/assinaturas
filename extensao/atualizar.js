// Auto-atualizacao: baixa os arquivos publicados no GitHub Pages e grava na pasta da extensao (permissao dada uma vez pelo usuario).
// shortcut: extensao "sem pacote" nao se atualiza sozinha no Chrome/Edge; este arquivo faz isso via File System Access. Quem publica no repo controla o codigo de todos.
const BASE = 'https://controladoria-cds.github.io/termos-treinamento-spa/extensao/';
const NOME_EXT = 'Termos - Agente Outlook';

const PastaDB = {
  abrir: () => new Promise((res, rej) => { const q = indexedDB.open('tt', 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }),
  async pegar() { const db = await this.abrir(); return new Promise((res, rej) => { const q = db.transaction('k').objectStore('k').get('pasta'); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); },
  async guardar(h) { const db = await this.abrir(); return new Promise((res, rej) => { const q = db.transaction('k', 'readwrite').objectStore('k').put(h, 'pasta'); q.onsuccess = () => res(); q.onerror = () => rej(q.error); }); },
};

const maisNova = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };

async function versaoPublicada() {
  const r = await fetch(BASE + 'versao.json?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('versao.json ' + r.status);
  return r.json();
}

// Confere que a pasta escolhida e mesmo a desta extensao antes de gravar qualquer coisa.
async function pastaValida(dir) {
  try { const m = JSON.parse(await (await (await dir.getFileHandle('manifest.json')).getFile()).text()); return m.name === NOME_EXT && m.version === chrome.runtime.getManifest().version; } catch (e) { return false; }   // versao igual a instalada: tem de ser a pasta que esta rodando agora
}

// Baixa tudo primeiro e so entao grava (manifest por ultimo), para nunca deixar a pasta pela metade.
async function aplicar(pub, dir) {
  const arq = [];
  for (const nome of pub.arquivos) {
    if (!/^[\w.-]+$/.test(nome)) throw new Error('arquivo invalido: ' + nome);
    const r = await fetch(BASE + nome + '?v=' + pub.versao, { cache: 'no-store' });
    if (!r.ok) throw new Error(nome + ' ' + r.status);
    arq.push([nome, await r.arrayBuffer()]);
  }
  // O manifest novo nao pode trazer permissoes/sites novos nem outra versao: sem pedir nada ao usuario, uma extensao sem pacote ganha tudo ao recarregar.
  const mNovo = JSON.parse(new TextDecoder().decode(arq.find((a) => a[0] === 'manifest.json')[1])), mAtual = chrome.runtime.getManifest();
  if (mNovo.version !== pub.versao) throw new Error('manifest publicado esta em outra versao (' + mNovo.version + ')');
  // getManifest() devolve o content_scripts com campos padrao acrescentados pelo Chrome (run_at, all_frames...): compara so sites e arquivos
  const sigM = (m) => JSON.stringify({ p: m.permissions || [], h: m.host_permissions || [], c: (m.content_scripts || []).map((x) => ({ m: x.matches, j: x.js })) });
  if (sigM(mNovo) !== sigM(mAtual)) throw new Error('a versao nova muda permissoes, sites ou scripts: reinstale pelo zip do app');
  arq.sort((a, b) => (a[0] === 'manifest.json') - (b[0] === 'manifest.json'));
  for (const [nome, buf] of arq) { const w = await (await dir.getFileHandle(nome, { create: true })).createWritable(); await w.write(buf); await w.close(); }
}
