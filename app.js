/* Controle financeiro — HTML + JavaScript + Supabase
 * Telas: Caixa, Envios do Guga, Vendas UniTv, Histórico.
 * Toda regra de permissão e validação também está no banco (schema_financeiro_v2.sql);
 * a tela só esconde o que o usuário não pode fazer.
 */
'use strict';

const CFG = window.APP_CONFIG || {};
// loja atual: admin escolhe no menu; quem tem empresa no perfil (funcionária) fica presa à loja dela
let EMPRESA = CFG.EMPRESA_ID || 2;
const LOJAS = { 1: 'Zen Banca', 3: 'Zen Loja', 2: "Story's" };   // Zen: uma empresa por loja do GestãoClick
const ehStorys = () => EMPRESA === 2;   // UniTv e Bling são só da Story's
const ehZen = () => EMPRESA === 1 || EMPRESA === 3;
// Zen Banca e Zen Loja usam as mesmas contas: saldos e extratos somam as duas (caixas continuam separados)
const empresasSaldo = () => ehZen() ? [1, 3] : [EMPRESA];
const somaSaldo = linhas => Math.round(linhas.reduce((t, s) => t + Number(s.saldo), 0) * 100) / 100;
// sistema de vendas de cada loja: Story's = Bling, Zen = GestãoClick (mesmas telas, função e origem diferentes)
const ERP = () => ehStorys() ? { fn: 'bling', nome: 'Bling', origem: 'bling' } : { fn: 'gestaoclick', nome: 'GestãoClick', origem: 'gestaoclick' };
const deErp = l => l.origem === 'bling' || l.origem === 'gestaoclick';
// textos das telas do Bling reaproveitadas na Zen: troca o nome do sistema
const erpTxt = s => ehStorys() ? String(s).replace(/GestãoClick/g, 'Bling') : String(s).replace(/Bling/g, 'GestãoClick');
function trocaNomeErp(...ids) {
  for (const id of ids) {
    const raiz = $(id); if (!raiz) continue;
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const v = erpTxt(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
    raiz.querySelectorAll('[placeholder],[aria-label]').forEach(el => {
      ['placeholder', 'aria-label'].forEach(a => { if (el.hasAttribute(a)) el.setAttribute(a, erpTxt(el.getAttribute(a))); });
    });
  }
}
// visual da loja: logo e menu (Zen = menu escuro com dourado, ver .loja-zen no CSS)
function aplicarLoja() {
  document.body.classList.toggle('loja-zen', ehZen());
  $('marcaLogo').src = ehZen() ? 'img/logo-zen.webp' : 'img/logo-storys.png';
  $('marcaLogo').alt = LOJAS[EMPRESA] || '';
  $('marcaEmpresa').textContent = LOJAS[EMPRESA] || '';
  // categorias dos itens do pedido de compra mudam com a loja
  if ($('itemCat')) { $('itemCat').innerHTML = opcoesCat(catPadrao()); $('impCat').innerHTML = opcoesCat(catPadrao()); st.faixaCat = null; }
}
// nomes de todas as categorias (para mostrar itens antigos); cada loja escolhe só as suas
const CATEGORIAS = { perfume: 'Perfume', grife: 'Perfume de grife', nicho: 'Perfume nicho', cosmetico: 'Cosmético', celular: 'Celular' };
const catsDaLoja = () => ehStorys() ? ['celular'] : ['perfume', 'grife', 'nicho', 'cosmetico'];
const catPadrao = () => catsDaLoja()[0];
const opcoesCat = sel => catsDaLoja().map(k => `<option value="${k}"${k === sel ? ' selected' : ''}>${CATEGORIAS[k]}</option>`).join('');
const COM = Object.assign({ VALOR_POR_CODIGO: 1, VALOR_UNITARIO_ESPECIAL: 30, VALOR_POR_CODIGO_ESPECIAL: 2 }, CFG.COMISSAO_UNITV || {});
const $ = id => document.getElementById(id);

const TIPOS_CAIXA = [
  { id: 'venda',       nome: 'Venda',                sinal: 1 },
  { id: 'recebimento', nome: 'Recebimento de fiado', sinal: 1 },
  { id: 'despesa',     nome: 'Despesa',              sinal: -1 },
  { id: 'retirada',    nome: 'Retirada',             sinal: -1 },
  { id: 'troco',       nome: 'Troco',                sinal: 1 },   // fundo de troco: entra na gaveta
];
const tipoPor = id => TIPOS_CAIXA.find(t => t.id === id);

// Lançamentos de conta corrente feitos à mão (só admin). Os automáticos dos pedidos
// (nota_compra, comissao_frete, mercadoria_faltante, mercadoria_chegou) só aparecem no extrato.
const TIPOS_CC = [
  { id: 'pagamento_enviado',     nome: 'Pagamento enviado',   ajuda: 'Você mandou dinheiro (Pix/dinheiro). O saldo dele sobe: passa a te dever, ou seu crédito com o fornecedor aumenta.' },
  { id: 'pagamento_recebido',    nome: 'Pagamento recebido',  ajuda: 'Ele te pagou por fora do caixa do dia. O saldo dele desce.' },
  { id: 'material_retirado',     nome: 'Material retirado',   ajuda: 'Ele levou material para pagar depois. Passa a dever mais.' },
  { id: 'mercadoria_recebida',   nome: 'Mercadoria recebida', ajuda: 'Você recebeu mercadoria para pagar depois. O saldo desce (você passa a dever).' },
  { id: 'pedido_fornecedor',     nome: 'Pedido com crédito',  ajuda: 'Usou o crédito guardado no fornecedor num pedido. O crédito diminui.' },
  { id: 'transferencia_credito', nome: 'Transferência',       ajuda: 'Passa crédito de um fornecedor para outro, na mesma moeda.' },
  { id: 'fechamento_cambio',     nome: 'Fechar dólar',        ajuda: 'Converte crédito em reais para dólar no mesmo fornecedor, pela cotação combinada.' },
  { id: 'cambio_usd',            nome: 'Dólar → Real',        ajuda: 'Converte crédito em dólar para reais no mesmo fornecedor, pela cotação combinada.' },
  { id: 'ajuste_a_favor',        nome: 'Ajuste +',            ajuda: 'Correção: ele passa a dever mais.' },
  { id: 'ajuste_contra',         nome: 'Ajuste −',            ajuda: 'Correção: ele passa a dever menos.' },
];
const ccTipoPor = id => TIPOS_CC.find(t => t.id === id);
// "Dólar → Real" é o mesmo lançamento fechamento_cambio, só que com moeda USD (migração 024).
// Marcando "passar dívida", vira cambio_divida (sinais invertidos, migração 025).
const ehCambio = t => t === 'fechamento_cambio' || t === 'cambio_usd';
const moedaCambio = t => t === 'cambio_usd' ? 'USD' : 'BRL';
const ehLancCambio = l => l.tipo === 'fechamento_cambio' || l.tipo === 'cambio_divida';
const ccTipoDe = l => ehLancCambio(l) ? (l.moeda === 'USD' ? 'cambio_usd' : 'fechamento_cambio') : l.tipo;

// ---------- utilidades ----------
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const usd = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'USD' });
const moedaFmt = (v, m) => m === 'USD' ? usd(v) : brl(v);
// pedido de compra: sem freteiro é em reais (moeda BRL); com freteiro, em dólar
const vNota = (v, n = st.nota) => n?.moeda === 'BRL' ? brl(v) : usd(v);
const simNota = (n = st.nota) => n?.moeda === 'BRL' ? 'R$' : 'US$';
const centavos = v => Math.round(Number(v || 0) * 100);
const hora = s => new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dataBR = s => s.split('-').reverse().join('/');
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function parseValor(s) {
  if (s === null || s === undefined) return NaN;
  s = String(s).trim().replace(/\s|R\$/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');   // 2.300 = dois mil e trezentos
  return Number(s);
}
// ---------- datas no formato brasileiro ----------
// O <input type="date"> mostra a data no formato do navegador (às vezes mês/dia/ano).
// Por isso os campos de data são texto dd/mm/aaaa, com um botão que abre o calendário.
const isoParaBR = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
function brParaISO(s) {
  const m = String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  const a = m[3].length === 2 ? '20' + m[3] : m[3];
  const iso = `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(iso + 'T12:00:00');
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
const lerData = id => brParaISO($(id).value);
const porData = (id, iso) => { $(id).value = isoParaBR(iso); };
function mascaraData(e) {
  let d = e.target.value.replace(/\D/g, '').slice(0, 8);
  if (d.length > 4) d = `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  else if (d.length > 2) d = `${d.slice(0, 2)}/${d.slice(2)}`;
  e.target.value = d;
}
(function prepararDatas() {
  const icone = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/></svg>';
  document.querySelectorAll('input.campo-data').forEach(inp => {
    inp.type = 'text'; inp.inputMode = 'numeric'; inp.placeholder = 'dd/mm/aaaa'; inp.maxLength = 10; inp.autocomplete = 'off';
    const caixa = document.createElement('span'); caixa.className = 'data-br';
    inp.replaceWith(caixa); caixa.append(inp);
    const pick = document.createElement('input'); pick.type = 'date'; pick.tabIndex = -1; pick.className = 'data-pick'; pick.setAttribute('aria-hidden', 'true');
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'data-btn'; btn.setAttribute('aria-label', 'Abrir calendário'); btn.innerHTML = icone;
    caixa.append(btn, pick);
    btn.addEventListener('click', () => {
      pick.value = brParaISO(inp.value) || hojeISO();
      try { pick.showPicker(); } catch { pick.focus(); pick.click(); }
    });
    pick.addEventListener('change', () => {
      if (!pick.value) return;
      inp.value = isoParaBR(pick.value);
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    });
    inp.addEventListener('input', mascaraData);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && inp.id === 'dia') { e.preventDefault(); inp.blur(); } });
  });
})();
const paraCampo = v => (v === null || v === undefined || v === '') ? '' : String(v).replace('.', ',');
function toast(msg) { const t = $('toast'); t.textContent = typeof ERP === 'function' ? erpTxt(msg) : msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 3000); }
function msgErro(e) { return (e && (e.message || e.error_description)) || 'Algo deu errado. Tente de novo.'; }

// ---------- estado ----------
const st = {
  user: null, perfil: null, perfis: {}, contas: [], contrapartes: [], produtoUnitv: null, faixas: [],
  view: 'caixa', dia: hojeISO(), fechado: null,
  lanc: [], envios: [], uni: [], estoqueUni: null, comissao: [], saldoGuga: null, audit: [],
  tipo: 'venda', conta: null, uniConta: null,
  editando: null, envEditando: null, uniEditando: null,
  cancelando: null, filtro: 'todos', filtroForma: '', uniMes: hojeISO().slice(0, 7),
  tipos: {}, saldos: [], extrato: [], cpSel: null, ccTipo: 'pagamento_enviado', ccConta: null, ccEditando: null,
  ccFiltro: 'saldo', ccBusca: '',
  notas: [], notaSel: null, nota: null, itens: [], chegadas: [], notaLanc: [], faixasMk: [], regrasPreco: [],
  saldoFornUSD: null, pedFiltro: 'andamento', pedForm: null, itemEditando: null,
  formas: [], fpEditando: null,
};
const papel = () => st.perfil?.papel;
const ehAdmin = () => papel() === 'admin';
const podeLancar = () => ehAdmin() || (papel() === 'caixa' && !st.fechado);
// funcionária corrige o que ela lançou e as vendas vindas do Bling (para pôr frete/cliente), com o caixa aberto
const podeEditar = l => !l.cancelado && (ehAdmin() || (papel() === 'caixa' && (l.criado_por === st.user.id || deErp(l)) && !st.fechado));
const podeConferir = () => ehAdmin() || (papel() === 'conferente' && !st.fechado);
const podeFechar = () => ehAdmin() || papel() === 'conferente';
const nomeUsuario = id => id ? (st.perfis[id]?.nome || '—') : 'Automático';
const contaPor = id => (st.contasGrupo || st.contas).find(c => c.id === id);
const cpPor = id => st.contrapartes.find(c => c.id === id);
const cpPorNome = n => st.contrapartes.find(c => c.nome.toLowerCase() === String(n).trim().toLowerCase());
const contaReal = c => c && ['dinheiro', 'banco', 'maquininha'].includes(c.tipo);

// ---------- Supabase ----------
let sb = null;
function configurado() {
  return CFG.SUPABASE_URL && !CFG.SUPABASE_URL.includes('SEU-PROJETO') && CFG.SUPABASE_ANON_KEY && !CFG.SUPABASE_ANON_KEY.includes('COLE_AQUI');
}
async function q(promessa) {
  const { data, error } = await promessa;
  if (error) throw error;
  return data;
}

// ---------- login ----------
$('formLogin').addEventListener('submit', async e => {
  e.preventDefault();
  $('loginErro').textContent = '';
  $('btnEntrar').disabled = true;
  try {
    const limite = new Promise((_, rej) => setTimeout(() => rej(new Error('sem resposta')), 20000));
    const { error } = await Promise.race([
      sb.auth.signInWithPassword({ email: $('loginEmail').value.trim(), password: $('loginSenha').value }), limite]);
    if (error) {
      console.error('Login:', error);
      $('loginErro').textContent = /invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.'
        : /email not confirmed/i.test(error.message) ? 'E-mail ainda não confirmado. Confirme o usuário no Supabase (Authentication > Users).'
        : 'Erro do Supabase: ' + error.message;
    }
  } catch (err) {
    console.error('Login:', err);
    $('loginErro').textContent = 'O Supabase não respondeu. Confira a SUPABASE_URL e a chave no config.js e a sua internet.';
  } finally {
    $('btnEntrar').disabled = false;
  }
});
$('btnSair').addEventListener('click', async () => { document.body.classList.remove('loja-zen'); await sb.auth.signOut(); });

async function entrar(user) {
  st.user = user;
  try {
    const perfis = await q(sb.from('perfis').select('id,nome,papel,empresa_id'));
    st.perfis = Object.fromEntries(perfis.map(p => [p.id, p]));
    st.perfil = st.perfis[user.id];
    if (!st.perfil) {
      $('v-login').hidden = false; $('v-app').hidden = true;
      $('loginErro').textContent = 'Seu usuário ainda não tem perfil. Peça para o administrador cadastrar.';
      await sb.auth.signOut();
      return;
    }
    if (st.perfil.empresa_id) EMPRESA = st.perfil.empresa_id;
    else { try { const s = +localStorage.getItem('loja'); if (LOJAS[s]) EMPRESA = s; } catch { /* sem storage */ } }
    $('lojaSel').hidden = !!st.perfil.empresa_id || !ehAdmin();
    $('lojaSel').value = String(EMPRESA);
    const tela = lerTela();
    // os dados da tela já vão carregando junto com os cadastros (Envios precisa do Guga, que vem dos cadastros)
    const dados = st.view === 'envios' ? null : carregar().then(() => null, e => e);
    await carregarCadastros();
    $('v-login').hidden = true; $('v-app').hidden = false;
    $('quemNome').textContent = `${st.perfil.nome} · ${papel()}`;
    aplicarLoja();
    if (dados) { const e = await dados; if (e) toast(msgErro(e)); render(); salvarTela(); }
    else await mostrar();
    if (tela?.y) requestAnimationFrame(() => window.scrollTo(0, tela.y));
  } catch (e) { console.error('Entrar:', e); $('v-login').hidden = false; $('v-app').hidden = true; $('loginErro').textContent = 'Entrou, mas falhou ao carregar os dados: ' + msgErro(e); }
}

async function carregarCadastros() {
  // todas as formas (as desativadas também, para os lançamentos antigos mostrarem o nome);
  // nas listas de escolha só entram as ativas
  // tudo junto (em paralelo): cada consulta em fila custava uma ida e volta ao servidor
  const [contas, cps, tipos, prods, comUni, comInicio] = await Promise.all([
    q(sb.from('contas').select('*').in('empresa_id', empresasSaldo()).order('ordem').order('id')),
    q(sb.from('contrapartes').select('id,nome,tipo').eq('ativo', true).order('nome')),
    q(sb.from('tipos_lancamento').select('codigo,descricao')),
    q(sb.from('produtos').select('id,nome').eq('empresa_id', EMPRESA).eq('codigo', 'UNITV')),
    q(sb.from('comissao_unitv').select('*').eq('empresa_id', EMPRESA).order('desde')).catch(() => []),
    q(sb.from('comissao_unitv_inicio').select('*').eq('empresa_id', EMPRESA)),
  ]);
  st.comUni = comUni; st.comInicio = comInicio;
  // st.contas = formas da loja aberta (caixa); st.contasGrupo = também as da outra loja da Zen (nomes no extrato)
  st.contasGrupo = contas; st.contas = contas.filter(c => c.empresa_id === EMPRESA); st.contrapartes = cps;
  st.tipos = Object.fromEntries(tipos.map(t => [t.codigo, t.descricao]));
  st.produtoUnitv = prods[0] || null;
  st.faixas = st.produtoUnitv ? await q(sb.from('comissao_faixas').select('*').eq('produto_id', st.produtoUnitv.id).order('unit_acima_de')) : [];
  const ativas = st.contas.filter(c => c.ativo);
  const din = ativas.find(c => c.tipo === 'dinheiro');
  st.conta = din?.id ?? ativas[0]?.id;
  st.uniConta = (ativas.find(c => c.nome === 'UniTv') || din || ativas[0])?.id;
}

// ---------- carregar dados do dia ----------
// Todas as consultas da tela saem juntas (em paralelo). Antes iam uma atrás da outra,
// e cada uma esperava a ida e volta ao servidor — era isso que deixava a troca de tela lenta.
async function carregar() {
  const t = [];
  t.push(q(sb.from('caixa_fechamentos').select('*').eq('empresa_id', EMPRESA).eq('data', st.dia).maybeSingle()).then(f => { st.fechado = f; }));
  if (st.view === 'caixa' || st.view === 'unitv') {
    t.push(q(sb.from('lancamentos').select('*').eq('empresa_id', EMPRESA).eq('data', st.dia)
      .in('tipo', TIPOS_CAIXA.map(x => x.id)).order('criado_em', { ascending: false })).then(r => { st.lanc = r; }));
  }
  if (st.view === 'caixa') {
    // sincronização automática com o Bling (migração 006): última rodada e avisos para o admin
    t.push((ehStorys() ? sb.rpc('bling_status') : sb.rpc('gestaoclick_status', { p_empresa: EMPRESA })).then(({ data }) => {
      st.blingSync = data?.[0] ? { conectado: true, ...data[0] } : null;
    }));
    if (ehAdmin()) t.push(sb.from('bling_avisos').select('*').eq('empresa_id', EMPRESA).eq('resolvido', false).order('data')
      .then(({ data }) => { st.blingAvisos = data || []; }));
    else st.blingAvisos = [];
  }
  if (st.view === 'envios') {
    t.push(q(sb.from('lancamentos').select('*').eq('empresa_id', EMPRESA).eq('data', st.dia)
      .eq('tipo', 'intermediacao').order('criado_em', { ascending: false })).then(r => { st.envios = r; }));
    st.saldoGuga = null;
    const guga = cpPorNome('Guga');
    if (ehAdmin() && guga) {
      t.push(q(sb.from('saldos').select('saldo').in('empresa_id', empresasSaldo()).eq('contraparte_id', guga.id).eq('moeda', 'BRL'))
        .then(s => { st.saldoGuga = somaSaldo(s); }));
    }
  }
  if (st.view === 'unitv') {
    t.push(q(sb.from('unitv_vendas').select('*').eq('empresa_id', EMPRESA).eq('data', st.dia).order('criado_em', { ascending: false }))
      .then(r => { st.uni = r; }));
    t.push(q(sb.from('unitv_estoque').select('*').eq('empresa_id', EMPRESA)).then(est => { st.estoqueUni = est[0] || null; }));
  }
  if (st.view === 'comissoes' && ehAdmin()) {
      const [a, m] = st.uniMes.split('-').map(Number);
      const ini = `${st.uniMes}-01`, fim = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, '0')}-01`;
      t.push(q(sb.from('unitv_vendas').select('data,quantidade,valor,faixa_comissao')
        .eq('empresa_id', EMPRESA).eq('cancelado', false).gte('data', ini).lt('data', fim)).then(r => { st.comissao = r; }));
    t.push(lerComVend());
    comCarregar();   // sem esperar: a leitura no Bling demora e mostra o andamento na tela
  }
  if (st.view === 'contas' && ehAdmin()) {
    t.push(q(sb.from('saldos').select('*').in('empresa_id', empresasSaldo())).then(r => { st.saldos = r; }));
    if (st.cpSel) t.push(q(sb.from('lancamentos').select('*').in('empresa_id', empresasSaldo())
      .or(`contraparte_id.eq.${st.cpSel},contraparte_destino_id.eq.${st.cpSel}`)
      .order('data').order('id')).then(r => { st.extrato = r; }));
    else st.extrato = [];
  }
  if (st.view === 'pedidos' && ehAdmin()) t.push(carregarPedidos());
  if (st.view === 'compras' && ehAdmin()) t.push(carregarCompras());
  if (st.view === 'formas' && ehAdmin()) {
    // todas, inclusive as desativadas
    t.push(q(sb.from('contas').select('*').eq('empresa_id', EMPRESA).order('ordem').order('id')).then(r => { st.formas = r; }));
    // conexão com o Bling (a função bling_status vem da migração 004)
    if (ehStorys()) t.push(sb.rpc('bling_status').then(({ data, error }) => {
      st.blingStatus = error ? { erro: error.message } : (data?.[0] || { conectado: false });
    }));
    else st.blingStatus = { conectado: false };
  }
  if (st.view === 'historico' && ehAdmin()) {
    t.push(q(sb.from('auditoria').select('*').order('em', { ascending: false }).limit(200)).then(r => { st.audit = r; }));
  }
  await Promise.all(t);
}

async function carregarPedidos() {
  // lista de pedidos e o pedido aberto saem juntos
  const [lista, nota] = await Promise.all([
    Promise.all([
      q(sb.from('notas_resumo').select('*').eq('empresa_id', EMPRESA).order('data_compra', { ascending: false }).order('nota_id', { ascending: false })),
      q(sb.from('faixas_markup').select('*').order('valor_minimo')),
      q(sb.from('regras_preco_sugerido').select('*').eq('empresa_id', EMPRESA)),
    ]),
    st.notaSel ? q(sb.from('notas_entrada').select('*').eq('id', st.notaSel).maybeSingle()) : null,
  ]);
  [st.notas, st.faixasMk, st.regrasPreco] = lista;
  st.nota = null; st.itens = []; st.chegadas = []; st.notaLanc = []; st.saldoFornUSD = null;
  if (!st.notaSel) return;
  if (!nota) { st.notaSel = null; return; }
  st.nota = nota;
  let saldo;
  [st.itens, st.notaLanc, saldo] = await Promise.all([
    q(sb.from('notas_itens_calc').select('*').eq('nota_id', st.notaSel).order('item_id')),
    q(sb.from('lancamentos').select('*').eq('nota_id', st.notaSel).order('data').order('id')),
    q(sb.from('saldos').select('saldo').in('empresa_id', empresasSaldo()).eq('contraparte_id', st.nota.fornecedor_id).eq('moeda', st.nota.moeda || 'USD')),
  ]);
  st.saldoFornUSD = somaSaldo(saldo);
  const ids = st.itens.map(i => i.item_id);
  st.chegadas = ids.length ? await q(sb.from('notas_chegadas').select('*').in('item_id', ids).order('data').order('id')) : [];
  // chegadas já enviadas ao estoque do Bling (migração 007)
  const chIds = st.chegadas.map(c => c.id);
  const [env, errs] = await Promise.all([
    chIds.length ? sb.from('bling_envios_estoque').select('chegada_id').in('chegada_id', chIds) : { data: [] },
    sb.from('erp_envio_erros').select('item_id,etapa,erro,em').eq('nota_id', st.notaSel).order('em', { ascending: false }).limit(200),
  ]);
  st.erpErros = errs.data || [];
  st.blingEnviadas = new Set((env.data || []).map(e => e.chegada_id));
  if (st.blingEst && st.blingEst.nota_id !== st.notaSel) st.blingEst = null;
}

async function mostrar() {
  document.body.classList.add('carregando');
  try { await carregar(); } catch (e) { toast(msgErro(e)); }
  document.body.classList.remove('carregando');
  render();
  salvarTela();
}

// ---------- lembrar onde estava: recarregar a página volta para a mesma tela ----------
// Guarda pasta, dia, extrato aberto, pedido aberto, filtro de forma e a rolagem (por usuário, no navegador).
const chaveTela = () => 'tela:' + (st.user?.id || '');
function salvarTela() {
  if (!st.user) return;
  try {
    localStorage.setItem(chaveTela(), JSON.stringify({
      view: st.view, dia: st.dia, loja: EMPRESA, cpSel: st.cpSel || null, notaSel: st.notaSel || null,
      filtroForma: st.filtroForma || '', y: Math.round(window.scrollY), em: Date.now(),
    }));
  } catch { /* sem storage */ }
}
function lerTela() {
  let t = null;
  try { t = JSON.parse(localStorage.getItem(chaveTela()) || 'null'); } catch { /* sem storage */ }
  if (!t) return null;
  if (t.view) st.view = t.view;
  // o dia só volta se a página foi aberta há pouco; no dia seguinte abre em hoje
  if (t.dia && Date.now() - (t.em || 0) < 6 * 3600e3) st.dia = t.dia;
  if (t.loja === EMPRESA) { st.cpSel = t.cpSel || null; st.notaSel = t.notaSel || null; st.filtroForma = t.filtroForma || ''; }
  // mesmas regras do menu: funcionária só vê caixa/envios/UniTv; UniTv só na Story's
  if (!ehAdmin() && !['caixa', 'envios', 'unitv'].includes(st.view)) st.view = 'caixa';
  if (!ehStorys() && st.view === 'unitv') st.view = 'caixa';
  return t;
}
window.addEventListener('pagehide', salvarTela);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') salvarTela(); });

// ---------- navegação ----------
const PLACEHOLDERS = {};
function renderNav() {
  const adm = ehAdmin();
  document.querySelectorAll('.adm').forEach(el => el.hidden = !adm);
  if (!adm && !['caixa', 'envios', 'unitv'].includes(st.view)) st.view = 'caixa';
  // Envios do Guga, UniTv e Bling só existem na Story's
  if (!ehStorys() && ['unitv', 'comissoes'].includes(st.view)) st.view = 'caixa';
  document.querySelectorAll('.pasta[data-view="unitv"]').forEach(b => b.hidden = !ehStorys());
  document.querySelectorAll('.pasta[data-view="comissoes"]').forEach(b => b.hidden = !adm || !ehStorys());
  $('blingConexaoPainel').hidden = !ehStorys();
  document.querySelectorAll('.pasta[data-view]').forEach(b => b.setAttribute('aria-current', b.dataset.view === st.view));
  ['caixa', 'envios', 'unitv', 'historico', 'contas', 'pedidos', 'formas', 'compras', 'comissoes'].forEach(v => $('v-' + v).hidden = st.view !== v);
  $('v-outro').hidden = !PLACEHOLDERS[st.view];
  const comData = ['caixa', 'envios', 'unitv'].includes(st.view);
  $('dataNav').hidden = !comData; $('status').hidden = !comData;
  const nomes = { caixa: `Caixa ${LOJAS[EMPRESA] || ''}`, envios: 'Envios do Guga', unitv: 'Vendas UniTv', historico: 'Histórico', contas: 'Contas e saldos', comissoes: 'Comissões', compras: ehZen() ? 'Compras Zen (Banca + Loja)' : 'Compras Story\'s', pedidos: 'Pedidos de compra', formas: 'Formas de pagamento' };
  $('titulo').textContent = nomes[st.view];
  if (PLACEHOLDERS[st.view]) $('placeholder').innerHTML = `<h2>${PLACEHOLDERS[st.view][0]}</h2><p>${PLACEHOLDERS[st.view][1]}</p>`;
  if (document.activeElement !== $('dia')) porData('dia', st.dia);
  const s = $('status'); s.className = 'status ' + (st.fechado ? 'fechado' : 'aberto'); s.textContent = st.fechado ? 'Caixa fechado' : 'Caixa aberto';
}
$('lojaSel').addEventListener('change', async () => {
  EMPRESA = +$('lojaSel').value;
  try { localStorage.setItem('loja', String(EMPRESA)); } catch { /* sem storage */ }
  aplicarLoja();
  st.notaSel = null; st.cpSel = null; st.blingImp = null; st.blingEst = null; limparTudo();
  try { await carregarCadastros(); } catch (e) { toast(msgErro(e)); }
  await mostrar();
  toast(`Loja: ${LOJAS[EMPRESA]}`);
});
document.querySelector('nav.pastas').addEventListener('click', e => {
  const b = e.target.closest('.pasta[data-view]'); if (!b) return;
  st.view = b.dataset.view; limparTudo(); mostrar();
});
function mudaDia(n) { const d = new Date(st.dia + 'T12:00:00'); d.setDate(d.getDate() + n); st.dia = d.toISOString().slice(0, 10); limparTudo(); mostrar(); }
$('diaAnt').addEventListener('click', () => mudaDia(-1));
$('diaProx').addEventListener('click', () => mudaDia(1));
$('dia').addEventListener('change', e => {
  const iso = brParaISO(e.target.value);
  if (iso && iso !== st.dia) { st.dia = iso; limparTudo(); mostrar(); }
  else porData('dia', st.dia);   // data inválida: volta para o dia atual da tela
});

function render() {
  renderNav();
  if (st.view === 'caixa') { renderForm(); renderLista(); renderResumo(); renderBling(); renderBlingImp(); renderBlingSync(); trocaNomeErp('blingAside', 'blingImpPainel', 'blingPainel'); }
  if (st.view === 'envios') renderEnvios();
  if (st.view === 'unitv') renderUnitv();
  if (st.view === 'historico') renderHist();
  if (st.view === 'contas') renderContas();
  if (st.view === 'pedidos') renderPedidos();
  if (st.view === 'formas') renderFormas();
  if (st.view === 'compras') renderCompras();
  if (st.view === 'comissoes') renderComissoes();
}
function limparTudo() { limparForm(); limparEnv(); limparUni(); limparCC(); limparItem(); limparFp(); st.cancelando = null; }

// helpers de linha (conferência / ações), usados nas três listas
// cor do OK por quem conferiu: Kauã roxo; Ana ciano; Flavio e os demais no verde padrão
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const classeConf = l => {
  if (!l.conferido) return '';
  const n = semAcento(nomeUsuario(l.conferido_por));
  return n.startsWith('kaua') ? 'por-kaua' : n === 'ana' || n.startsWith('ana ') ? 'por-ana' : '';
};
function celConf(l) {
  if (l.cancelado) return `<span class="pill canc">cancelado</span>`;
  const cls = classeConf(l);
  return `<label class="conf"><input type="checkbox" class="${cls}" data-conf="${l.id}" ${l.conferido ? 'checked' : ''} ${podeConferir() ? '' : 'disabled'} aria-label="Conferido">
    ${l.conferido ? `<span class="pill ok ${cls}">ok ${esc(nomeUsuario(l.conferido_por).toLowerCase())}</span>` : `<span class="pill pend">pendente</span>`}</label>`;
}
function celAcoes(l) {
  if (st.cancelando === l.id) return `<div class="cancel-box"><input id="motivo" placeholder="Motivo do cancelamento"><button data-confcancel="${l.id}">Cancelar lançamento</button><button data-voltar>Voltar</button></div>`;
  if (l.cancelado) return `<small style="color:var(--muted)">${esc(l.motivo_cancelamento || '')}</small>`;
  const ok = podeEditar(l) ? '' : 'disabled';
  return `<button data-edit="${l.id}" ${ok}>Corrigir</button><button data-cancel="${l.id}" ${ok}>Cancelar</button>`;
}
async function acoesLista(e, lista, aoEditar, rerender) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit) aoEditar(lista.find(x => x.id === +b.dataset.edit));
  const lista_ = e.currentTarget;   // procura o campo de motivo só nesta lista (outras telas podem ter um escondido)
  if (b.dataset.cancel) { st.cancelando = +b.dataset.cancel; rerender(); lista_.querySelector('#motivo')?.focus(); }
  if (b.hasAttribute('data-voltar')) { st.cancelando = null; rerender(); }
  if (b.dataset.confcancel) {
    const campo = lista_.querySelector('#motivo'), motivo = campo.value.trim();
    if (!motivo) { campo.placeholder = 'Escreva o motivo para cancelar'; campo.focus(); return; }
    try {
      await q(sb.from('lancamentos').update({ cancelado: true, motivo_cancelamento: motivo }).eq('id', +b.dataset.confcancel));
      st.cancelando = null; toast('Lançamento cancelado. Ele continua visível e no histórico.'); await mostrar();
    } catch (err) { toast(msgErro(err)); }
  }
}
async function conferirLista(e) {
  const id = +e.target.dataset.conf; if (!id) return;
  try { await q(sb.from('lancamentos').update({ conferido: e.target.checked }).eq('id', id)); await mostrar(); }
  catch (err) { toast(msgErro(err)); e.target.checked = !e.target.checked; }
}

// =====================================================================
// CAIXA
// =====================================================================
// Venda com entrega: o valor gravado é o do COMPROVANTE (produto + frete). O frete sai só do caixa;
// no saldo (fiado ou conta de fornecedor, ex.: Liz) entra o valor inteiro do comprovante.
const freteDo = l => l.tipo === 'venda' && l.entrega_tipo ? Number(l.valor_frete || 0) : 0;
const liquidoCaixa = l => Number(l.valor) * tipoPor(l.tipo).sinal - freteDo(l);
// Venda vinda do Bling: o Bling tem só o PRODUTO. O campo valor mostra o produto (travado) e o frete
// informado aqui é somado para formar o comprovante: Bling 100 + frete 30 → comprovante 130, caixa 100.
const vendaBling = () => !!st.editandoBling;
function atualizarFreteInfo() {
  const ent = $('entrega').value, mostra = !!ent && st.tipo === 'venda';
  $('valorLabel').textContent = vendaBling() ? 'Valor no Bling (produto)' : mostra ? 'Valor do comprovante (R$)' : 'Valor (R$)';
  $('valor').readOnly = vendaBling();
  $('freteInfo').hidden = !mostra;
  if (!mostra) return;
  if (vendaBling()) {
    const p = parseValor($('valor').value) || 0, f = parseValor($('frete').value) || 0, c = contaPor(st.conta);
    const saldo = c?.tipo === 'terceiro' ? ` ${c.nome} recebe ${brl(p + f)}.` : c?.tipo === 'a_prazo' ? ` O cliente fica devendo ${brl(p + f)}.` : '';
    $('freteInfo').textContent = `Comprovante ${brl(p + f)} = produto ${brl(p)} (Bling, entra no caixa) + ${ent} ${brl(f)}.${saldo}`;
    return;
  }
  const v = parseValor($('valor').value), f = parseValor($('frete').value) || 0, c = contaPor(st.conta);
  if (!(v > 0)) { $('freteInfo').textContent = 'Informe o valor do comprovante (produto + frete).'; return; }
  const saldo = c?.tipo === 'terceiro' ? ` ${c.nome} recebe o valor inteiro (${brl(v)}).`
    : c?.tipo === 'a_prazo' ? ` O cliente fica devendo o valor inteiro (${brl(v)}).` : '';
  $('freteInfo').innerHTML = f > v ? '<span class="erro">O frete é maior que o comprovante.</span>'
    : `Produto ${brl(v - f)} entra no caixa · ${esc(ent)} ${brl(f)} sai do caixa.${esc(saldo)}`;
}
$('valor').addEventListener('input', atualizarFreteInfo);
$('frete').addEventListener('input', atualizarFreteInfo);

function contasCaixa() {
  // forma desativada só aparece ao corrigir um lançamento que já usa ela
  return st.contas.filter(c => (c.ativo || c.id === st.editandoConta) && (st.tipo === 'venda' ? c.nome !== 'UniTv' : contaReal(c) && c.nome !== 'UniTv'));
}
function rotuloConta(c) {
  return c.tipo === 'a_prazo' ? ' <span class="sub">fiado</span>' : c.tipo === 'terceiro' ? ' <span class="sub">fornecedor</span>' : '';
}
function renderForm() {
  $('tipos').innerHTML = TIPOS_CAIXA.map(t => `<button type="button" data-t="${t.id}" aria-pressed="${st.tipo === t.id}">${t.nome}</button>`).join('');
  const lista = contasCaixa();
  if (!lista.find(c => c.id === st.conta)) st.conta = lista[0]?.id;
  $('contas').innerHTML = lista.map(c => `<button type="button" class="chip" data-c="${c.id}" aria-pressed="${st.conta === c.id}"><i style="background:${esc(c.cor || '#888')}"></i>${esc(c.nome)}${rotuloConta(c)}</button>`).join('');
  const c = contaPor(st.conta);
  const precisaCliente = (st.tipo === 'venda' && c?.tipo === 'a_prazo' && !c.contraparte_id) || st.tipo === 'recebimento';
  $('linhaCliente').hidden = !precisaCliente;
  $('descLabel').textContent = c?.tipo === 'terceiro' ? `Nome do cliente (obrigatório, pagou na conta de ${c.nome})` : st.tipo === 'venda' ? 'Cliente / observação' : 'Observação';
  $('listaClientes').innerHTML = st.contrapartes.filter(x => x.tipo === 'cliente').map(x => `<option value="${esc(x.nome)}">`).join('');
  $('campoFrete').hidden = !$('entrega').value;
  const bloq = !podeLancar() && !st.editando;
  $('form').hidden = bloq; $('formBloqueio').hidden = !bloq;
  $('formBloqueio').textContent = papel() === 'conferente' ? 'Conferente não lança valores. Marque a conferência na lista.' : 'O caixa deste dia está fechado. Só um administrador pode alterar.';
  $('formTitulo').textContent = st.editando ? `Corrigindo lançamento #${st.editando}` : 'Novo lançamento';
  $('btnSalvar').textContent = st.editando ? 'Salvar correção' : 'Lançar';
  $('btnCancelarEdicao').hidden = !st.editando;
  atualizarFreteInfo();
}
function limparForm() {
  ['valor', 'descricao', 'cliente', 'pedido', 'frete'].forEach(id => $(id).value = '');
  $('entrega').value = ''; $('erro').textContent = ''; st.editando = null; st.editandoConta = null; st.editandoBling = null; st.tipo = 'venda';
}
$('tipos').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.tipo = b.dataset.t; renderForm(); });
$('contas').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.conta = +b.dataset.c; renderForm(); });
$('entrega').addEventListener('change', renderForm);
$('btnCancelarEdicao').addEventListener('click', () => { limparForm(); render(); });

async function garantirCp(nome, tipo) {
  const existe = cpPorNome(nome);
  if (existe) return existe.id;
  const novo = await q(sb.from('contrapartes').insert({ nome: nome.trim(), tipo }).select('id,nome,tipo').single());
  st.contrapartes.push(novo); st.contrapartes.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  toast(`"${novo.nome}" cadastrado como ${tipo}.`);
  return novo.id;
}
const garantirCliente = nome => garantirCp(nome, 'cliente');

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = m => { $('erro').textContent = m; };
  erro('');
  let valor = parseValor($('valor').value);
  if (!(valor > 0)) return erro('Informe um valor maior que zero.');
  const c = contaPor(st.conta);
  if (!c) return erro('Escolha a forma de pagamento.');
  const descricao = $('descricao').value.trim();
  if (c.tipo === 'terceiro' && !descricao) return erro(`Pagamento na conta de ${c.nome} precisa do nome do cliente.`);
  const precisaCliente = (st.tipo === 'venda' && c.tipo === 'a_prazo' && !c.contraparte_id) || st.tipo === 'recebimento';
  const entrega = $('entrega').value || null;
  const frete = entrega ? (parseValor($('frete').value) || 0) : null;
  if (vendaBling()) valor = Math.round((valor + (frete || 0)) * 100) / 100;   // produto do Bling + frete = comprovante
  else if (frete > valor) return erro('O frete não pode ser maior que o valor do comprovante.');
  const dados = {
    empresa_id: EMPRESA, data: st.dia, tipo: st.tipo, conta_id: c.id, valor,
    descricao: descricao || null, numero_pedido: $('pedido').value.trim() || null,
    entrega_tipo: entrega, valor_frete: frete,
    contraparte_id: null,
  };
  $('btnSalvar').disabled = true;
  try {
    if (precisaCliente) {
      const nome = $('cliente').value.trim();
      if (!nome) { $('btnSalvar').disabled = false; return erro(st.tipo === 'recebimento' ? 'Escolha de qual cliente é o recebimento.' : 'Venda em aberto precisa do nome do cliente.'); }
      dados.contraparte_id = await garantirCliente(nome);
    }
    if (st.editando) {
      delete dados.empresa_id;
      await q(sb.from('lancamentos').update(dados).eq('id', st.editando));
      toast(`Lançamento #${st.editando} corrigido. A alteração ficou no histórico.`);
    } else {
      await q(sb.from('lancamentos').insert(dados));
      toast(st.tipo === 'venda' && frete ? `Lançado em ${c.nome}: comprovante ${brl(valor)}, produto ${brl(valor - frete)} no caixa.`
        : `Lançado: ${brl(valor * tipoPor(st.tipo).sinal)} em ${c.nome}.`);
    }
    limparForm(); await mostrar(); $('valor').focus();
  } catch (err) { erro(msgErro(err)); }
  $('btnSalvar').disabled = false;
});

function editarCaixa(l) {
  st.editando = l.id; st.tipo = l.tipo; st.conta = l.conta_id; st.editandoConta = l.conta_id;
  st.editandoBling = deErp(l) ? l : null;
  // venda do Bling: o campo mostra só o produto (o que está no Bling); o frete é somado ao salvar
  $('valor').value = paraCampo(st.editandoBling ? Number(l.valor) - freteDo(l) : l.valor);
  $('descricao').value = l.descricao || ''; $('pedido').value = l.numero_pedido || '';
  const c = contaPor(l.conta_id);
  $('cliente').value = (!c?.contraparte_id && l.contraparte_id) ? (cpPor(l.contraparte_id)?.nome || '') : '';
  $('entrega').value = l.entrega_tipo || ''; $('frete').value = paraCampo(l.valor_frete);
  render(); $('valor').focus(); window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderLista() {
  let rows = st.lanc.filter(l => !l.produto_id);   // UniTv tem pasta própria
  // filtro por forma de pagamento: só as formas que aparecem no dia (e a escolhida, mesmo sem lançamento)
  const idsDia = new Set(rows.map(l => l.conta_id));
  if (st.filtroForma && !st.contas.some(c => String(c.id) === st.filtroForma)) st.filtroForma = '';
  const opcoesForma = st.contas.filter(c => idsDia.has(c.id) || String(c.id) === st.filtroForma);
  $('filtroForma').innerHTML = '<option value="">Todas as formas</option>' +
    opcoesForma.map(c => `<option value="${c.id}" ${String(c.id) === st.filtroForma ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
  $('filtroForma').classList.toggle('ativo', !!st.filtroForma);
  if (st.filtroForma) rows = rows.filter(l => String(l.conta_id) === st.filtroForma);
  if (st.filtro === 'pend') rows = rows.filter(l => !l.conferido && !l.cancelado);
  if (st.filtro === 'prazo') rows = rows.filter(l => contaPor(l.conta_id)?.tipo === 'a_prazo' && !l.cancelado);
  if (!rows.length) { $('linhas').innerHTML = `<tr><td colspan="5" class="vazio">${st.filtro === 'todos' && !st.filtroForma ? 'Nenhum lançamento neste dia ainda. Use o formulário acima para lançar o primeiro.' : 'Nada nesse filtro.'}</td></tr>`; return; }
  $('linhas').innerHTML = rows.map(l => {
    const c = contaPor(l.conta_id) || { nome: '?', cor: '#888' }, t = tipoPor(l.tipo), v = liquidoCaixa(l);
    const cliente = l.contraparte_id && !c.contraparte_id ? 'conta de ' + (cpPor(l.contraparte_id)?.nome || '?') : '';
    const entrega = !l.entrega_tipo ? '' : freteDo(l) ? `comprovante ${brl(l.valor)} − ${l.entrega_tipo} ${brl(l.valor_frete)}`
      : `${l.entrega_tipo} ${brl(l.valor_frete)}`;
    const sub = [t.id !== 'venda' ? t.nome : '', cliente, l.origem === 'bling' ? 'Bling' : l.origem === 'gestaoclick' ? 'GestãoClick' : '', l.numero_pedido ? 'ped. ' + l.numero_pedido : '',
      entrega,`${nomeUsuario(l.criado_por)} ${hora(l.criado_em)}`].filter(Boolean).map(esc).join(' · ');
    // venda do Bling sem entrega: atalho para informar o frete
    const btnFrete = deErp(l) && l.tipo === 'venda' && !l.entrega_tipo && podeEditar(l) && st.cancelando !== l.id
      ? `<button data-frete="${l.id}">Frete</button>` : '';
    return `<tr class="${l.cancelado ? 'cancelado' : ''}">
      <td><span class="chip" style="pointer-events:none"><i style="background:${esc(c.cor || '#888')}"></i>${esc(c.nome)}</span></td>
      <td class="desc">${l.descricao ? esc(l.descricao) : '<span style="color:var(--muted)">—</span>'}<small>${sub}</small></td>
      <td class="v ${v < 0 ? 'neg' : ''}">${brl(v)}</td><td>${celConf(l)}</td><td class="acts">${btnFrete}${celAcoes(l)}</td></tr>`;
  }).join('') + (st.filtroForma ? (() => {
    // total da forma filtrada (sem cancelados), para bater com o extrato/maquininha
    const vivos = rows.filter(l => !l.cancelado), tot = vivos.reduce((s, l) => s + liquidoCaixa(l), 0);
    const pend = vivos.filter(l => !l.conferido);
    const quebra = quebraPorTipo(vivos).map(([n, v]) => `${n} ${v > 0 && n !== 'vendas' ? '+' : ''}${brl(v)}`).join(' · ');
    return `<tr class="total-filtro"><td colspan="2">${vivos.length} lançamento(s) em ${esc(contaPor(+st.filtroForma)?.nome || '')}${quebra ? `<small>${esc(quebra)}</small>` : ''}</td>
      <td class="v ${tot < 0 ? 'neg' : ''}">${brl(tot)}</td>
      <td colspan="2">${pend.length && podeConferir() ? `<button class="btn prim" id="confTodos">Dar OK nos ${pend.length} pendente(s)</button>`
        : vivos.length && !pend.length ? '<span class="pill ok">tudo conferido</span>' : ''}</td></tr>`;
  })() : '');
}
// OK de uma vez em todos os lançamentos pendentes da forma filtrada (ex.: bate o total da maquininha e confere tudo)
async function conferirTodosDaForma() {
  const forma = contaPor(+st.filtroForma); if (!forma || !podeConferir()) return;
  let rows = st.lanc.filter(l => !l.produto_id && String(l.conta_id) === st.filtroForma && !l.cancelado);
  if (st.filtro === 'prazo') rows = rows.filter(() => forma.tipo === 'a_prazo');
  const pend = rows.filter(l => !l.conferido);
  if (!pend.length) return;
  const tot = pend.reduce((s, l) => s + liquidoCaixa(l), 0);
  if (!confirm(`Dar OK em ${pend.length} lançamento(s) de ${forma.nome} em ${dataBR(st.dia)}?\n\nTotal: ${brl(tot)}`)) return;
  const b = $('confTodos'); if (b) { b.disabled = true; b.textContent = 'Conferindo...'; }
  try {
    await q(sb.from('lancamentos').update({ conferido: true }).in('id', pend.map(l => l.id)));
    toast(`${pend.length} lançamento(s) de ${forma.nome} conferido(s).`);
    await mostrar();
  } catch (err) { toast(msgErro(err)); renderLista(); }
}
$('filtroForma').addEventListener('change', e => { st.filtroForma = e.target.value; renderLista(); });
$('linhas').addEventListener('change', conferirLista);
$('linhas').addEventListener('click', e => {
  if (e.target.closest('#confTodos')) { conferirTodosDaForma(); return; }
  const f = e.target.closest('button[data-frete]');
  if (f) {
    editarCaixa(st.lanc.find(x => x.id === +f.dataset.frete));
    $('entrega').value = 'motoboy'; renderForm(); $('frete').focus();
    return;
  }
  acoesLista(e, st.lanc, editarCaixa, renderLista);
});
$('filtros').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; st.filtro = b.dataset.f;
  [...$('filtros').children].forEach(x => x.setAttribute('aria-pressed', x === b)); renderLista();
});

// Quebra o total de uma forma por tipo (vendas, troco, despesa, retirada...), para comparar as vendas com o Bling.
// Só devolve algo quando a forma tem outro tipo além de venda.
function quebraPorTipo(rows) {
  const por = {};
  rows.forEach(l => { por[l.tipo] = (por[l.tipo] || 0) + liquidoCaixa(l); });
  const tipos = Object.keys(por);
  if (!tipos.some(t => t !== 'venda')) return [];
  return tipos.sort((a, b) => (a === 'venda' ? -1 : b === 'venda' ? 1 : 0))
    .map(t => [t === 'venda' ? 'vendas' : tipoPor(t).nome.toLowerCase(), por[t]]);
}
const linhasQuebra = itens => itens.map(([n, v]) => `<div class="tl det"><span>${esc(n)}</span><span class="num ${v < 0 ? 'neg' : ''}">${v > 0 && n !== 'vendas' ? '+' : ''}${brl(v)}</span></div>`).join('');

function renderResumo() {
  const rows = st.lanc.filter(l => !l.cancelado);
  const por = {};
  rows.forEach(l => { por[l.conta_id] = (por[l.conta_id] || 0) + liquidoCaixa(l); });
  let html = '', proprio = 0, prazo = 0, terc = 0;
  st.contas.forEach(c => {
    if (por[c.id] === undefined) return; const v = por[c.id];
    if (contaReal(c)) proprio += v; else if (c.tipo === 'a_prazo') prazo += v; else terc += v;
    html += `<div class="tl"><span class="n"><i style="background:${esc(c.cor || '#888')}"></i>${esc(c.nome)}${c.tipo === 'a_prazo' ? ' <small>fiado</small>' : c.tipo === 'terceiro' ? ' <small>fornecedor</small>' : ''}</span><span class="num ${v < 0 ? 'neg' : ''}">${brl(v)}</span></div>`
      + linhasQuebra(quebraPorTipo(rows.filter(l => l.conta_id === c.id)));
  });
  if (!html) html = `<div class="tl sub"><span>Sem movimento</span><span class="num">${brl(0)}</span></div>`;
  const frete = tp => rows.filter(l => l.entrega_tipo === tp).reduce((s, l) => s + Number(l.valor_frete || 0), 0);
  html += `<div class="tl total"><span>Total do dia</span><span class="num">${brl(proprio + prazo + terc)}</span></div>
    <div class="tl sub"><span>Nas contas da loja</span><span class="num ${proprio < 0 ? 'neg' : ''}">${brl(proprio)}</span></div>
    <div class="tl sub"><span>Vendido fiado</span><span class="num">${brl(prazo)}</span></div>
    <div class="tl sub"><span>Pago direto a fornecedores</span><span class="num">${brl(terc)}</span></div>
    <div class="tl sub"><span>Frete motoboy / correio</span><span class="num">${brl(frete('motoboy'))} / ${brl(frete('correio'))}</span></div>`;
  $('totais').innerHTML = html;

  const naoConf = rows.filter(l => !l.conferido).length;
  const abertos = rows.filter(l => contaPor(l.conta_id)?.tipo === 'a_prazo').length;
  $('pendencias').innerHTML = `<div><b class="${naoConf ? 'alerta' : ''}">${naoConf}</b><span>não conferidos no dia</span></div><div><b>${abertos}</b><span>vendas fiadas no dia</span></div>`;

  let f;
  if (st.fechado) {
    f = `<p>Caixa fechado por ${esc(nomeUsuario(st.fechado.fechado_por))} às ${hora(st.fechado.fechado_em)}. Só administrador altera este dia.</p>`;
    if (ehAdmin()) f += `<button class="btn" id="btnReabrir">Reabrir caixa</button>`;
  } else {
    f = `<p>${naoConf ? `Faltam ${naoConf} lançamento(s) para conferir antes de fechar.` : 'Tudo conferido. O caixa pode ser fechado.'}</p>
      <button class="btn prim" id="btnFechar" ${podeFechar() && !naoConf ? '' : 'disabled'}>Fechar caixa de ${dataBR(st.dia)}</button>
      ${podeFechar() ? '' : '<p>Só administrador ou conferente fecham o caixa.</p>'}`;
  }
  $('fechar').innerHTML = f;
}
$('fechar').addEventListener('click', async e => {
  try {
    if (e.target.id === 'btnFechar') { await q(sb.from('caixa_fechamentos').insert({ empresa_id: EMPRESA, data: st.dia })); toast('Caixa fechado.'); await mostrar(); }
    if (e.target.id === 'btnReabrir') { await q(sb.from('caixa_fechamentos').delete().eq('empresa_id', EMPRESA).eq('data', st.dia)); toast('Caixa reaberto.'); await mostrar(); }
  } catch (err) { toast(msgErro(err)); }
});

// =====================================================================
// ENVIOS DO GUGA
// =====================================================================
function limparEnv() { $('envValor').value = ''; $('envNome').value = ''; $('envErro').textContent = ''; st.envEditando = null; st.envDestino = null; }
// fornecedores que podem receber o envio do Guga (Liz vem marcada)
function opcoesDestino() {
  const liz = cpPorNome('Liz'), atual = st.envDestino ?? $('envDestino').value ?? '';
  const forn = st.contrapartes.filter(c => c.tipo === 'fornecedor');
  const sel = forn.some(c => String(c.id) === String(atual)) ? String(atual) : String(liz?.id ?? forn[0]?.id ?? '');
  $('envDestino').innerHTML = forn.map(c => `<option value="${c.id}" ${String(c.id) === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
}
function renderEnvios() {
  const bloq = !!st.fechado && !ehAdmin();
  $('envForm').hidden = bloq || papel() === 'conferente'; $('envBloqueio').hidden = !bloq;
  $('envFormTitulo').textContent = st.envEditando ? `Corrigindo envio #${st.envEditando}` : 'Novo envio';
  $('envSalvar').textContent = st.envEditando ? 'Salvar correção' : 'Lançar envio';
  $('envDescartar').hidden = !st.envEditando;
  opcoesDestino();
  $('envLinhas').innerHTML = st.envios.length ? st.envios.map(l => `<tr class="${l.cancelado ? 'cancelado' : ''}">
      <td class="desc">${esc(l.descricao || '')}<small>${esc(nomeUsuario(l.criado_por))} ${hora(l.criado_em)}</small></td>
      <td>${esc(cpPor(l.contraparte_destino_id)?.nome || '?')}</td>
      <td class="v">${brl(l.valor)}</td><td>${celConf(l)}</td><td class="acts">${celAcoes(l)}</td></tr>`).join('')
    : `<tr><td colspan="5" class="vazio">Nenhum envio do Guga neste dia ainda.</td></tr>`;
  const vivos = st.envios.filter(l => !l.cancelado);
  const total = vivos.reduce((s, l) => s + Number(l.valor), 0), naoConf = vivos.filter(l => !l.conferido).length;
  let h = `<div class="tl total" style="border-top:0;margin-top:0;padding-top:6px"><span>Envio do dia</span><span class="num">${brl(total)}</span></div>
    <div class="tl sub"><span>Comprovantes</span><span class="num">${vivos.length}</span></div>
    <div class="tl sub"><span>Não conferidos</span><span class="num ${naoConf ? 'neg' : ''}">${naoConf}</span></div>
    ${naoConf ? `<p style="margin:6px 0 0;font-size:12px;color:var(--muted)">Envio sem OK ainda não entra no saldo do Guga nem do fornecedor.</p>` : ''}`;
  if (st.saldoGuga !== null) h += `<div class="tl" style="margin-top:8px"><span>Saldo do Guga</span><span class="num ${st.saldoGuga < 0 ? 'neg' : ''}">${brl(st.saldoGuga)}</span></div>
    <p style="margin:6px 0 0;font-size:12px;color:var(--muted)">${st.saldoGuga < 0 ? 'Ele tem crédito com você.' : st.saldoGuga > 0 ? 'Ele deve para você.' : 'Zerado.'}</p>`;
  $('envTotais').innerHTML = h;
}
$('envForm').addEventListener('submit', async e => {
  e.preventDefault();
  const valor = parseValor($('envValor').value), nome = $('envNome').value.trim();
  if (!(valor > 0)) { $('envErro').textContent = 'Informe um valor maior que zero.'; return; }
  if (!nome) { $('envErro').textContent = 'Escreva o nome que aparece no comprovante.'; return; }
  const guga = cpPorNome('Guga'), destino = cpPor(Number($('envDestino').value));
  if (!guga) { $('envErro').textContent = 'Cadastre a contraparte "Guga" no banco.'; return; }
  if (!destino) { $('envErro').textContent = 'Escolha em qual fornecedor o Guga pagou.'; return; }
  try {
    if (st.envEditando) {
      await q(sb.from('lancamentos').update({ valor, descricao: nome, contraparte_destino_id: destino.id }).eq('id', st.envEditando));
      toast(`Envio #${st.envEditando} corrigido. A alteração ficou no histórico.`);
    } else {
      await q(sb.from('lancamentos').insert({ empresa_id: EMPRESA, data: st.dia, tipo: 'intermediacao', contraparte_id: guga.id, contraparte_destino_id: destino.id, valor, descricao: nome }));
      toast(`Envio de ${brl(valor)} para ${destino.nome} lançado. Entra no saldo depois do OK.`);
    }
    limparEnv(); await mostrar(); $('envValor').focus();
  } catch (err) { $('envErro').textContent = msgErro(err); }
});
$('envDescartar').addEventListener('click', () => { limparEnv(); render(); });
$('envDestino').addEventListener('change', e => { st.envDestino = Number(e.target.value); });
$('envLinhas').addEventListener('change', conferirLista);
$('envLinhas').addEventListener('click', e => acoesLista(e, st.envios, l => {
  st.envEditando = l.id; st.envDestino = l.contraparte_destino_id; $('envValor').value = paraCampo(l.valor); $('envNome').value = l.descricao || ''; render(); $('envValor').focus();
}, renderEnvios));

// =====================================================================
// VENDAS UNITV
// =====================================================================
function faixaDe(unit) { return st.faixas.find(f => unit > Number(f.unit_acima_de) && unit <= Number(f.unit_ate)); }
// Comissão da atendente (valores no config.js): só vendas dentro de uma faixa (mensal/anual);
// R$ VALOR_POR_CODIGO por código, ou R$ VALOR_POR_CODIGO_ESPECIAL quando o unitário é exatamente VALOR_UNITARIO_ESPECIAL.
// Valores da comissão vêm do banco (comissao_unitv, migração 022): vale a linha mais recente com `desde` <= data da venda;
// sem nada no banco, usa os valores do config.js.
function comPara(data) {
  const r = (st.comUni || []).filter(x => x.desde <= (data || hojeISO())).pop();
  return r ? { VALOR_POR_CODIGO: Number(r.valor_por_codigo), VALOR_UNITARIO_ESPECIAL: r.valor_unitario_especial == null ? null : Number(r.valor_unitario_especial),
    VALOR_POR_CODIGO_ESPECIAL: r.valor_por_codigo_especial == null ? null : Number(r.valor_por_codigo_especial), desde: r.desde } : COM;
}
// Primeiro dia pago do mês (comissao_unitv_inicio, migração 032): venda antes dele não tem comissão. Mês sem data = mês inteiro.
const comInicioDe = data => (st.comInicio || []).find(x => x.mes.slice(0, 7) === data.slice(0, 7))?.desde;
const comNaoPaga = (data = hojeISO()) => data < (comInicioDe(data) || '');
function ehEspecial(qtd, valor, c = COM) {
  return c.VALOR_UNITARIO_ESPECIAL != null && c.VALOR_POR_CODIGO_ESPECIAL != null
    && Math.round(Number(valor) * 100) === Math.round(Number(c.VALOR_UNITARIO_ESPECIAL) * qtd * 100);
}
function comissaoVenda(qtd, valor, temFaixa, data) {
  if (!temFaixa || !(qtd > 0) || comNaoPaga(data)) return 0;
  const c = comPara(data);
  return qtd * Number(ehEspecial(qtd, valor, c) ? c.VALOR_POR_CODIGO_ESPECIAL : c.VALOR_POR_CODIGO);
}
function limparUni() { ['uniQtd', 'uniValor', 'uniNome'].forEach(id => $(id).value = ''); $('uniErro').textContent = ''; st.uniEditando = null; atualizarUnit(); }
function atualizarUnit() {
  const qtd = parseInt($('uniQtd').value, 10), v = parseValor($('uniValor').value);
  if (qtd > 0 && v > 0) { const u = v / qtd, f = faixaDe(u); $('uniUnit').textContent = `${brl(u)} por código · ${f && !comNaoPaga(st.dia) ? `${f.nome.toLowerCase()}, comissão ${brl(comissaoVenda(qtd, v, true, st.dia))}` : 'sem comissão'}`; }
  else $('uniUnit').textContent = '';
}
$('uniQtd').addEventListener('input', atualizarUnit);
$('uniValor').addEventListener('input', atualizarUnit);
function renderUnitv() {
  if (!st.produtoUnitv) { $('uniLinhas').innerHTML = `<tr><td colspan="7" class="vazio">Produto UniTv não encontrado no banco (código UNITV).</td></tr>`; return; }
  const bloq = !podeLancar() && !st.uniEditando;
  $('uniForm').hidden = bloq; $('uniBloqueio').hidden = !bloq || papel() === 'conferente';
  $('uniFormTitulo').textContent = st.uniEditando ? `Corrigindo venda #${st.uniEditando}` : 'Nova venda UniTv';
  $('uniSalvar').textContent = st.uniEditando ? 'Salvar correção' : 'Lançar venda';
  $('uniDescartar').hidden = !st.uniEditando;
  const contas = st.contas.filter(c => c.ativo && (c.nome === 'UniTv' || contaReal(c)));
  $('uniContas').innerHTML = contas.map(c => `<button type="button" class="chip" data-c="${c.id}" aria-pressed="${st.uniConta === c.id}"><i style="background:${esc(c.cor || '#888')}"></i>${esc(c.nome)}</button>`).join('');

  $('uniLinhas').innerHTML = st.uni.length ? st.uni.map(l => {
    const c = contaPor(l.conta_id);
    const faixa = l.faixa_comissao && !comNaoPaga(l.data) ? `<span class="pill faixa">${esc(l.faixa_comissao)} · ${brl(comissaoVenda(l.quantidade, l.valor, true, l.data))}</span>` : `<span class="pill semcom">sem comissão</span>`;
    return `<tr class="${l.cancelado ? 'cancelado' : ''}">
      <td class="desc">${esc(l.descricao || '')}<small>${esc([c && c.nome !== 'UniTv' ? c.nome : '', nomeUsuario(l.criado_por) + ' ' + hora(l.criado_em)].filter(Boolean).join(' · '))}</small></td>
      <td class="v">${l.quantidade}</td><td class="v">${brl(l.valor_unitario)}</td><td class="v">${brl(l.valor)}</td>
      <td>${faixa}</td><td>${celConf(l)}</td><td class="acts">${celAcoes(l)}</td></tr>`;
  }).join('') : `<tr><td colspan="7" class="vazio">Nenhuma venda de UniTv neste dia ainda.</td></tr>`;

  const vivos = st.uni.filter(l => !l.cancelado);
  const e = st.estoqueUni;
  const saldo = e ? Number(e.entradas) - Number(e.vendidos) : 0;
  $('uniEstoque').innerHTML = `
    <div class="tl total" style="border-top:0;margin-top:0;padding-top:6px"><span>Códigos em estoque</span><span class="num ${saldo < 0 ? 'neg' : ''}">${saldo}</span></div>
    <div class="tl sub"><span>Vendidos hoje</span><span class="num">${vivos.reduce((s, l) => s + l.quantidade, 0)}</span></div>
    <div class="tl sub"><span>Vendido hoje (R$)</span><span class="num">${brl(vivos.reduce((s, l) => s + Number(l.valor), 0))}</span></div>`;

}
// Comissão da atendente (pasta Comissões, só admin). Devolve o total do mês.
function comUniLinhas() {
  return st.faixas.map(f => {
      const vs = st.comissao.filter(x => x.faixa_comissao === f.nome && !comNaoPaga(x.data));
      const cod = vs.reduce((t, x) => t + x.quantidade, 0);
      const com = vs.reduce((t, x) => t + comissaoVenda(x.quantidade, x.valor, true, x.data), 0);
      // cálculo: códigos agrupados pelo valor pago por código (normal/especial, e valores que mudaram no mês)
      const grupos = new Map();
      for (const x of vs) {
        const c = comPara(x.data), esp = ehEspecial(x.quantidade, x.valor, c);
        const v = Number(esp ? c.VALOR_POR_CODIGO_ESPECIAL : c.VALOR_POR_CODIGO);
        const k = (esp ? c.VALOR_UNITARIO_ESPECIAL : '') + '|' + v;
        const g = grupos.get(k) || { esp: esp ? c.VALOR_UNITARIO_ESPECIAL : null, v, n: 0 };
        g.n += x.quantidade; grupos.set(k, g);
      }
      const calc = [...grupos.values()].map(g => `${g.n}${g.esp != null ? ` a ${brl(g.esp)}` : ''} × ${brl(g.v)}`).join('<br>') || '—';
      return { f, cod, calc, vendido: vs.reduce((t, x) => t + Number(x.valor), 0), com };
    });
}
function renderComUni() {
    const linhas = comUniLinhas();
    $('comUniMes').textContent = `paga por mês · ${st.uniMes.split('-').reverse().join('/')}`;
    $('uniComissao').innerHTML = linhas.map(r => `<tr><td>${esc(r.f.nome)}</td><td>acima de ${brl(r.f.unit_acima_de)} até ${brl(r.f.unit_ate)}</td>
        <td class="v">${r.cod}</td><td class="v">${brl(r.vendido)}</td>
        <td>${r.calc}</td>
        <td class="v">${brl(r.com)}</td></tr>`).join('')
      + `<tr><td colspan="5"><b>Total a pagar no mês</b></td><td class="v"><b>${brl(linhas.reduce((t, r) => t + r.com, 0))}</b></td></tr>`;
    renderInicioCom();
    renderValoresCom();
}
// Primeiro dia pago no mês escolhido (só admin)
function renderInicioCom() {
  const mes = st.uniMes, ini = comInicioDe(mes) || `${mes}-01`;
  if (st.comIniMes !== mes) { st.comIniMes = mes; porData('comIni', ini); $('comIniErro').textContent = ''; }
  const fora = st.comissao.filter(x => x.faixa_comissao && comNaoPaga(x.data)), cod = fora.reduce((t, x) => t + x.quantidade, 0);
  $('comIniInfo').textContent = ini.endsWith('-01') ? 'Mês inteiro com comissão.'
    : `Vendas de 01/${mes.slice(5)} a ${dataBR(maisDias(ini, -1)).slice(0, 5)} ficam sem comissão${cod ? `: ${cod} código(s), ${brl(fora.reduce((t, x) => t + Number(x.valor), 0))} vendidos` : ''}.`;
}
$('comIniForm').addEventListener('submit', async e => {
  e.preventDefault();
  const desde = lerData('comIni'), mes = st.uniMes, erro = t => { $('comIniErro').textContent = t; };
  if (!desde) return erro('Data inválida.');
  if (desde.slice(0, 7) !== mes) return erro(`A data precisa ser do mês escolhido (${mes.split('-').reverse().join('/')}).`);
  try {
    await q(sb.from('comissao_unitv_inicio').upsert({ empresa_id: EMPRESA, mes: `${mes}-01`, desde }, { onConflict: 'empresa_id,mes' }));
    st.comInicio = await q(sb.from('comissao_unitv_inicio').select('*').eq('empresa_id', EMPRESA));
    erro(''); st.comIniMes = null;
    toast(`Comissão paga a partir de ${dataBR(desde)}.`); render(); atualizarUnit();
  } catch (err) { erro(msgErro(err)); }
});
$('uniContas').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.uniConta = +b.dataset.c; renderUnitv(); });
$('uniForm').addEventListener('submit', async e => {
  e.preventDefault();
  const qtd = parseInt($('uniQtd').value, 10), valor = parseValor($('uniValor').value), nome = $('uniNome').value.trim();
  if (!(qtd > 0)) { $('uniErro').textContent = 'Informe a quantidade de códigos.'; return; }
  if (!(valor > 0)) { $('uniErro').textContent = 'Informe o valor total da venda.'; return; }
  if (!nome) { $('uniErro').textContent = 'Escreva o nome que aparece no comprovante.'; return; }
  const dados = { quantidade: qtd, valor, descricao: nome, conta_id: st.uniConta };
  try {
    if (st.uniEditando) {
      await q(sb.from('lancamentos').update(dados).eq('id', st.uniEditando));
      toast(`Venda #${st.uniEditando} corrigida. A alteração ficou no histórico.`);
    } else {
      await q(sb.from('lancamentos').insert({ ...dados, empresa_id: EMPRESA, data: st.dia, tipo: 'venda', produto_id: st.produtoUnitv.id }));
      toast(`Venda de ${qtd} código(s) lançada.`);
    }
    limparUni(); await mostrar(); $('uniQtd').focus();
  } catch (err) { $('uniErro').textContent = msgErro(err); }
});
$('uniDescartar').addEventListener('click', () => { limparUni(); render(); });
$('uniLinhas').addEventListener('change', conferirLista);
$('uniLinhas').addEventListener('click', e => acoesLista(e, st.uni, l => {
  st.uniEditando = l.id; st.uniConta = l.conta_id;
  $('uniQtd').value = l.quantidade; $('uniValor').value = paraCampo(l.valor); $('uniNome').value = l.descricao || '';
  atualizarUnit(); render(); $('uniQtd').focus();
}, renderUnitv));
$('uniMes').addEventListener('change', e => { if (e.target.value) { st.uniMes = e.target.value; mostrar(); } });

// ---------- pasta Comissões: vendedores do Bling ----------
// A função do servidor soma vendas e comissões por vendedor (a comissão de cada item é a do Bling); aqui junta por pessoa (comissao_vendedores).
// Pago por semana (segunda a domingo), menos quem está como 'mensal' (Celular Emerson) e a UniTv.
const maisDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const segundaDe = iso => maisDias(iso, -((new Date(iso + 'T12:00:00').getDay() + 6) % 7));
const comPeriodo = p => {
  if (p === 'semana') { const ini = st.comSem || segundaDe(hojeISO()); return { ini, fim: maisDias(ini, 6) }; }
  const [a, m] = st.uniMes.split('-').map(Number);
  return { ini: `${st.uniMes}-01`, fim: `${st.uniMes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}` };
};
const lerComVend = () => q(sb.from('comissao_vendedores').select('*').eq('empresa_id', EMPRESA).order('nome')).then(r => { st.comVend = r; });
let comVez = 0, comRodando = null, comFila = Promise.resolve();
// Uma leitura do Bling por vez: a próxima só sai quando a anterior volta (o Bling aceita umas 3 consultas por segundo).
// Se o admin já trocou de semana ou mês enquanto esperava, a chamada velha nem sai (devolve null).
function comPedir(vez, corpo) {
  const p = comFila.then(() => vez === comVez ? chamarBling(corpo) : null);
  comFila = p.catch(() => {});
  return p;
}
async function comCarregar(forcar) {
  const alvo = JSON.stringify([comPeriodo('semana'), comPeriodo('mes')]);
  if (!forcar && comRodando === alvo) return;
  const vez = ++comVez; comRodando = alvo; st.com ??= {};
  const mostra = () => { if (st.view === 'comissoes') renderComissoes(); };
  for (const p of ['semana', 'mes']) {
    const { ini, fim } = comPeriodo(p);
    if (!forcar && st.com[p]?.ini === ini && st.com[p].dados) continue;
    st.com[p] = { ini, lendo: 'Lendo vendas do Bling…' }; mostra();
    try {
      let onde = '';
      for (let antes = Infinity, calmas = 0, voltas = 0; ; voltas++) {
        const r = await comPedir(vez, { acao: 'comissoes', ini, fim, continua: voltas > 0 });
        if (!r || vez !== comVez) return;
        if (r.calma) {   // Bling cheio: o que já foi lido está guardado; espera e continua
          if (r.total) onde = ` Lidas ${r.total - r.faltam} de ${r.total}.`;
          if (++calmas > 20) throw new Error('O Bling está recusando as consultas. Clique em Atualizar daqui a alguns minutos.');
          st.com[p] = { ini, lendo: `O Bling pediu para esperar um pouco. Continuo sozinho em alguns segundos.${onde}` }; mostra();
          await new Promise(ok => setTimeout(ok, 10000));
          if (vez !== comVez) return;
          if (st.view !== 'comissoes') { comRodando = null; return; }
          continue;
        }
        calmas = 0;
        if (r.ok) { await lerComVend(); if (vez !== comVez) return; st.com[p] = { ini, dados: r.vendedores, aviso: r.aviso }; break; }
        if (r.faltam >= antes) throw new Error('A leitura do Bling não avançou. Clique em Atualizar daqui a alguns minutos.');
        antes = r.faltam; onde = ` Lidas ${r.total - r.faltam} de ${r.total}.`; st.com[p] = { ini, lendo: `Lendo vendas do Bling: ${r.total - r.faltam} de ${r.total}. Só demora na primeira vez.` }; mostra();
        if (st.view !== 'comissoes') { comRodando = null; return; }   // saiu da pasta: continua quando voltar
      }
    } catch (e) { if (vez !== comVez) return; st.com[p] = { ini, erro: msgErro(e) }; }
    mostra();
  }
  comRodando = null;
}
// linhas de um período já com nome, pessoa e forma de pagamento
function comLinhas(p) {
  return (st.com?.[p]?.dados || []).map(d => {
    const v = (st.comVend || []).find(x => x.id === d.id), nome = v?.nome || (d.id ? `Vendedor ${d.id}` : 'Sem vendedor');
    const fixo = v?.percentual ?? null, porCel = v?.por_aparelho ?? null;
    const comissao = porCel !== null ? Math.round((d.celulares + d.tablets) * porCel * 100) / 100 : fixo === null ? d.comissao : Math.round(d.base * fixo) / 100;
    // valor por aparelho (celular ou tablet), porcentagem fixa do app ou a média do que o Bling calculou
    const regra = porCel !== null ? `${brl(porCel)} por aparelho` : comPct(fixo ?? (d.base ? Math.round(d.comissao / d.base * 10000) / 100 : 0));
    return { ...d, comissao, regra, nome, pessoa: v?.pessoa || nome, periodo: v?.periodo || 'semanal' };
  });
}
function comPorPessoa(linhas) {
  const g = new Map();
  for (const l of linhas) g.set(l.pessoa, [...(g.get(l.pessoa) || []), l]);
  return [...g].map(([pessoa, ls]) => ({ pessoa, ls: ls.sort((a, b) => b.comissao - a.comissao), com: comSoma(ls, 'comissao') })).sort((a, b) => b.com - a.com || a.pessoa.localeCompare(b.pessoa));
}
const comPct = n => String(Number(n)).replace('.', ',') + '%';
const comSoma = (ls, c) => Math.round(ls.reduce((t, l) => t + Number(l[c]), 0) * 100) / 100;
function renderComissoes() {
  const s = comPeriodo('semana'), c = st.com || {};
  $('comSemana').textContent = `${dataBR(s.ini)} a ${dataBR(s.fim)}`;
  $('comSemProx').disabled = s.ini >= segundaDe(hojeISO());
  if (document.activeElement !== $('uniMes')) $('uniMes').value = st.uniMes;
  const aviso = (p, n) => c[p]?.dados ? '' : `<tr><td colspan="${n}" class="vazio">${c[p]?.erro ? `<span class="erro">${esc(c[p].erro)}</span>` : esc(c[p]?.lendo || (p === 'mes' ? 'Esperando a semana terminar de carregar…' : 'Lendo vendas do Bling…'))}</td></tr>`;
  // celulares e tablets só no quadro do mês (é por aparelho que o usuário acompanha o Celular Emerson)
  const tabela = (p, periodo, cols) => {
    const ls = comLinhas(p).filter(l => l.periodo === periodo), n = cols.length + 1;
    const cel = l => cols.map(k => `<td class="v">${['vendido', 'comissao'].includes(k) ? brl(comSoma(l, k)) : comSoma(l, k)}</td>`).join('');
    return aviso(p, n) || (!ls.length ? `<tr><td colspan="${n}" class="vazio">Nenhuma venda neste período.</td></tr>`
      : comPorPessoa(ls).map(g => g.ls.length > 1 || g.ls[0].nome !== g.pessoa
        ? `<tr><td><b>${esc(g.pessoa)}</b></td>${cel(g.ls)}</tr>` + g.ls.map(l => `<tr class="com-sub"><td>${esc(l.nome)} · ${l.regra}</td>${cel([l])}</tr>`).join('')
        : `<tr><td><b>${esc(g.pessoa)}</b> <span class="com-pct">· ${g.ls[0].regra}</span></td>${cel(g.ls)}</tr>`).join('')
        + `<tr><td><b>Total a pagar</b></td>${cel(ls).replace(/<td class="v">/g, '<td class="v" style="font-weight:700">')}</tr>`);
  };
  if (!$('comVendErro').textContent || $('comVendErro').dataset.auto) { const a = c.mes?.aviso || c.semana?.aviso || ''; $('comVendErro').textContent = a; $('comVendErro').dataset.auto = a ? '1' : ''; }
  $('comSemLinhas').innerHTML = tabela('semana', 'semanal', ['comissao', 'vendas', 'vendido']);
  $('comMesLinhas').innerHTML = tabela('mes', 'mensal', ['comissao', 'celulares', 'tablets', 'vendido']);
  renderComUni();
  const uni = Math.round(comUniLinhas().reduce((t, r) => t + r.com, 0) * 100) / 100;
  const pes = comPorPessoa(comLinhas('mes')).map(g => ({ pessoa: g.pessoa, sem: comSoma(g.ls.filter(l => l.periodo === 'semanal'), 'comissao'), mes: comSoma(g.ls.filter(l => l.periodo === 'mensal'), 'comissao') }));
  pes.push({ pessoa: 'UniTv (atendente)', sem: 0, mes: uni });
  const tot = k => pes.reduce((t, x) => t + x[k], 0);
  $('comPessoas').innerHTML = aviso('mes', 4) || pes.map(x => `<tr><td>${esc(x.pessoa)}</td><td class="v"><b>${brl(x.sem + x.mes)}</b></td><td class="v">${brl(x.sem)}</td><td class="v">${brl(x.mes)}</td></tr>`).join('')
    + `<tr><td><b>Total</b></td><td class="v"><b>${brl(tot('sem') + tot('mes'))}</b></td><td class="v"><b>${brl(tot('sem'))}</b></td><td class="v"><b>${brl(tot('mes'))}</b></td></tr>`;
  if (!$('comVendLinhas').contains(document.activeElement)) $('comVendLinhas').innerHTML = (st.comVend || []).map(v => `<tr><td>${esc(v.nome)}</td>
      <td><input data-vp="${v.id}" value="${esc(v.pessoa)}" aria-label="Somar ${esc(v.nome)} em" autocomplete="off"></td>
      <td><select data-vq="${v.id}" aria-label="Pagamento de ${esc(v.nome)}"><option value="semanal">Por semana</option><option value="mensal"${v.periodo === 'mensal' ? ' selected' : ''}>Por mês</option></select></td>
      <td><input data-vc="${v.id}" value="${v.percentual == null ? '' : String(Number(v.percentual)).replace('.', ',')}" placeholder="${v.por_aparelho == null ? 'do Bling' : '—'}" inputmode="decimal" style="width:90px" aria-label="Porcentagem de ${esc(v.nome)}" autocomplete="off"></td>
      <td><input data-vf="${v.id}" value="${v.por_aparelho == null ? '' : String(Number(v.por_aparelho)).replace('.', ',')}" placeholder="—" inputmode="decimal" style="width:90px" aria-label="R$ por aparelho de ${esc(v.nome)}" autocomplete="off"></td></tr>`).join('')
    || '<tr><td colspan="5" class="vazio">Os vendedores aparecem depois da primeira leitura do Bling.</td></tr>';
}
const comMudaSem = n => { st.comSem = maisDias(comPeriodo('semana').ini, n * 7); comCarregar(); renderComissoes(); };
$('comSemAnt').addEventListener('click', () => comMudaSem(-1));
$('comSemProx').addEventListener('click', () => comMudaSem(1));
$('comAtualizar').addEventListener('click', () => { comCarregar(true); });
$('comVendLinhas').addEventListener('change', async e => {
  const { vp, vq, vc, vf } = e.target.dataset, id = Number(vp || vq || vc || vf); if (!id) return;
  const txt = e.target.value.replace(/%|R\$/g, '').trim().replace(',', '.');
  if (vc && txt && !(/^\d+(\.\d{1,2})?$/.test(txt) && Number(txt) <= 100)) { $('comVendErro').textContent = 'Porcentagem inválida. Exemplo: 2 ou 0,3. Vazio usa a do Bling.'; return; }
  if (vf && txt && !/^\d{1,5}(\.\d{1,2})?$/.test(txt)) { $('comVendErro').textContent = 'Valor por aparelho inválido. Exemplo: 2 ou 2,50.'; return; }
  // porcentagem e valor por aparelho não valem juntos: preencher um limpa o outro
  const v = st.comVend.find(x => x.id === id), dados = vc ? { percentual: txt ? Number(txt) : null, ...(txt && { por_aparelho: null }) }
    : vf ? { por_aparelho: txt ? Number(txt) : null, ...(txt && { percentual: null }) } : vp ? { pessoa: e.target.value.trim() || v.nome } : { periodo: e.target.value };
  $('comVendErro').textContent = ''; $('comVendErro').dataset.auto = '';
  try { await q(sb.from('comissao_vendedores').update(dados).eq('id', id)); Object.assign(v, dados); toast(`${v.nome}: salvo.`); }
  catch (err) { $('comVendErro').textContent = msgErro(err); }
  e.target.blur(); renderComissoes();
});

// Valores da comissão (só admin): cada mudança vale a partir de uma data; meses anteriores mantêm o valor antigo
function renderValoresCom() {
  const c = comPara(hojeISO());
  if (!st.comEditando) {
    $('comValor').value = paraCampo(c.VALOR_POR_CODIGO);
    $('comUnitEsp').value = c.VALOR_UNITARIO_ESPECIAL != null ? paraCampo(c.VALOR_UNITARIO_ESPECIAL) : '';
    $('comValorEsp').value = c.VALOR_POR_CODIGO_ESPECIAL != null ? paraCampo(c.VALOR_POR_CODIGO_ESPECIAL) : '';
    if (!$('comDesde').value) $('comDesde').value = hojeISO().slice(0, 8) + '01';
  }
  const hist = [...(st.comUni || [])].reverse();
  $('comHist').innerHTML = hist.length ? hist.map(r => `<div class="tl sub"><span>${r.desde <= '2000-12-31' ? 'Desde o início' : 'A partir de ' + dataBR(r.desde)}</span>
      <span class="num">${brl(r.valor_por_codigo)}/código${r.valor_unitario_especial != null && r.valor_por_codigo_especial != null ? ` · ${brl(r.valor_por_codigo_especial)} se unit. ${brl(r.valor_unitario_especial)}` : ''}</span></div>`).join('')
    : '<p style="font-size:12px;color:var(--muted)">Usando os valores do config.js.</p>';
}
['comValor', 'comUnitEsp', 'comValorEsp', 'comDesde'].forEach(id => $(id).addEventListener('input', () => { st.comEditando = true; }));
$('comForm').addEventListener('submit', async e => {
  e.preventDefault();
  const valor = parseValor($('comValor').value), desde = $('comDesde').value;
  const unitEsp = $('comUnitEsp').value.trim() ? parseValor($('comUnitEsp').value) : null;
  const valorEsp = $('comValorEsp').value.trim() ? parseValor($('comValorEsp').value) : null;
  if (!(valor >= 0)) { $('comErro').textContent = 'Informe o valor por código.'; return; }
  if ((unitEsp == null) !== (valorEsp == null) || (unitEsp != null && !(unitEsp > 0 && valorEsp >= 0))) { $('comErro').textContent = 'Preencha os dois campos do valor especial, ou deixe os dois vazios.'; return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) { $('comErro').textContent = 'Informe a partir de quando vale.'; return; }
  try {
    await q(sb.from('comissao_unitv').upsert({ empresa_id: EMPRESA, desde, valor_por_codigo: valor, valor_unitario_especial: unitEsp, valor_por_codigo_especial: valorEsp }, { onConflict: 'empresa_id,desde' }));
    st.comUni = await q(sb.from('comissao_unitv').select('*').eq('empresa_id', EMPRESA).order('desde'));
    st.comEditando = false; $('comErro').textContent = '';
    toast(`Comissão atualizada a partir de ${dataBR(desde)}.`); render();
  } catch (err) { $('comErro').textContent = msgErro(err); }
});
$('uniEntForm').addEventListener('submit', async e => {
  e.preventDefault();
  const qtd = parseInt($('uniEntQtd').value, 10), custo = parseValor($('uniEntCusto').value);
  if (!(qtd > 0)) { $('uniEntErro').textContent = 'Informe a quantidade.'; return; }
  try {
    await q(sb.from('movimentos_estoque').insert({ empresa_id: EMPRESA, produto_id: st.produtoUnitv.id, data: st.dia, tipo: 'compra', quantidade: qtd, custo_unit_brl: isNaN(custo) ? null : custo }));
    $('uniEntQtd').value = ''; $('uniEntCusto').value = ''; $('uniEntErro').textContent = '';
    toast(`Entrada de ${qtd} código(s) registrada.`); await mostrar();
  } catch (err) { $('uniEntErro').textContent = msgErro(err); }
});

// =====================================================================
// CONTAS E SALDOS (só admin)
// =====================================================================
// Junta o cadastro com a view `saldos` (que só tem quem já teve movimento).
function linhasSaldo() {
  const por = new Map();
  st.contrapartes.forEach(c => por.set(c.id, { id: c.id, nome: c.nome, tipo: c.tipo, BRL: 0, USD: 0, ult: null }));
  st.saldos.forEach(s => {
    const r = por.get(s.contraparte_id) || { id: s.contraparte_id, nome: s.nome, tipo: s.tipo, BRL: 0, USD: 0, ult: null };
    r[s.moeda] = Math.round((r[s.moeda] + Number(s.saldo)) * 100) / 100;   // Zen: soma Banca + Loja
    if (s.ultimo_movimento && (!r.ult || s.ultimo_movimento > r.ult)) r.ult = s.ultimo_movimento;
    por.set(s.contraparte_id, r);
  });
  return [...por.values()];
}
const situacao = v => centavos(v) > 0 ? 'deve a você' : centavos(v) < 0 ? 'você deve' : 'zerado';
const celSaldo = (v, m) => `<td class="v ${centavos(v) < 0 ? 'neg' : ''}">${centavos(v) ? moedaFmt(v, m) : '<span style="color:var(--muted)">—</span>'}</td>`;

function renderContas() { renderCCForm(); renderSaldos(); renderExtrato(); renderRelatorio(); }

function renderSaldos() {
  const todas = linhasSaldo();
  let rows = todas;
  const busca = st.ccBusca.trim().toLowerCase();
  if (st.ccFiltro === 'saldo') rows = rows.filter(r => centavos(r.BRL) || centavos(r.USD));
  else if (st.ccFiltro !== 'todos') rows = rows.filter(r => r.tipo === st.ccFiltro);
  if (busca) rows = rows.filter(r => r.nome.toLowerCase().includes(busca));
  rows.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  $('ccSaldos').innerHTML = rows.length ? rows.map(r => `<tr class="${st.cpSel === r.id ? 'sel' : ''}">
      <td class="desc"><button type="button" class="linkcp" data-cp="${r.id}">${esc(r.nome)}</button><small>${esc(r.tipo)}</small></td>
      ${celSaldo(r.BRL, 'BRL')}${celSaldo(r.USD, 'USD')}
      <td>${r.ult ? dataBR(r.ult) : '<span style="color:var(--muted)">—</span>'}</td></tr>`).join('')
    : `<tr><td colspan="4" class="vazio">${st.ccFiltro === 'saldo' && !busca ? 'Ninguém com saldo em aberto.' : 'Nada nesse filtro.'}</td></tr>`;

  const soma = (m, pos) => todas.reduce((t, r) => t + ((pos ? r[m] > 0 : r[m] < 0) ? r[m] : 0), 0);
  const bloco = (m, rotulo) => {
    const rec = soma(m, true), pag = -soma(m, false);
    return `<div class="tl total" style="${m === 'BRL' ? 'border-top:0;margin-top:0;padding-top:6px' : ''}"><span>${rotulo}</span><span class="num ${rec - pag < 0 ? 'neg' : ''}">${moedaFmt(rec - pag, m)}</span></div>
      <div class="tl sub"><span>Devem a você</span><span class="num">${moedaFmt(rec, m)}</span></div>
      <div class="tl sub"><span>Você deve</span><span class="num ${pag ? 'neg' : ''}">${moedaFmt(pag, m)}</span></div>`;
  };
  $('ccTotais').innerHTML = bloco('BRL', 'Líquido em reais') + bloco('USD', 'Líquido em dólar');
}

// Venda do Bling/GestãoClick e envio do Guga (intermediação) só entram no saldo depois que o admin confere
// (mesma regra da view `saldos`, migrações 006 e 021)
const contaNoSaldo = l => !l.cancelado && !((deErp(l) || l.tipo === 'intermediacao') && !l.conferido);
// Quanto um lançamento mexe no saldo da contraparte `id`, em cada moeda.
// Ela pode estar dos dois lados (fechamento de dólar: sai R$ e entra US$ no mesmo fornecedor).
function efeitoPara(l, id) {
  const d = { BRL: 0, USD: 0 };
  if (l.contraparte_id === id && l.efeito_saldo) d[l.moeda] += Number(l.valor) * l.efeito_saldo;
  if (l.contraparte_destino_id === id && l.efeito_destino && l.moeda_destino) d[l.moeda_destino] += Number(l.valor_destino) * l.efeito_destino;
  return d;
}
function nomeTipo(l) {
  if (l.tipo === 'venda') return contaPor(l.conta_id)?.tipo === 'terceiro' ? `Venda paga na conta de ${contaPor(l.conta_id).nome}` : 'Venda fiado';
  const n = ccTipoPor(ccTipoDe(l))?.nome;
  return n ? n + (l.tipo === 'cambio_divida' ? ' (dívida)' : '') : st.tipos[l.tipo] || l.tipo;
}
function subExtrato(l) {
  const nome = id => cpPor(id)?.nome || '?';
  return [
    l.descricao,
    ['intermediacao', 'transferencia_credito'].includes(l.tipo) ? `${nome(l.contraparte_id)} → ${nome(l.contraparte_destino_id)}` : '',
    ehLancCambio(l) ? (l.moeda === 'USD' ? `${usd(l.valor)} × ${paraCampo(l.cotacao)} = ${brl(l.valor_destino)}` : `${brl(l.valor)} ÷ ${paraCampo(l.cotacao)} = ${usd(l.valor_destino)}`) : '',
    l.conta_id && l.tipo !== 'venda' ? contaPor(l.conta_id)?.nome : '',
    l.origem === 'nota' && l.quantidade ? `${l.quantidade} peça(s)` : '',
    l.numero_pedido ? 'ped. ' + l.numero_pedido : '',
    ehZen() ? LOJAS[l.empresa_id] : '',
    `${nomeUsuario(l.criado_por)} ${hora(l.criado_em)}`,
  ].filter(Boolean).map(esc).join(' · ');
}
const sinalFmt = (v, m) => centavos(v) ? `${v > 0 ? '+' : ''}${moedaFmt(v, m)}` : '';

function renderExtrato() {
  const cp = st.cpSel ? linhasSaldo().find(r => r.id === st.cpSel) : null;
  $('ccExtratoPainel').hidden = !cp;
  if (!cp) return;
  $('ccExtratoTitulo').textContent = `Extrato — ${cp.nome}`;
  $('ccLancarPara').textContent = `Lançar para ${cp.nome}`;
  $('ccExtratoSaldo').innerHTML = ['BRL', 'USD'].map(m => `<div class="tl"><span>Saldo em ${m === 'BRL' ? 'reais' : 'dólar'} <small style="color:var(--muted)">${situacao(cp[m])}</small></span><span class="num ${centavos(cp[m]) < 0 ? 'neg' : ''}">${moedaFmt(cp[m], m)}</span></div>`).join('');

  // saldo acumulado em centavos (sem erro de arredondamento), do mais antigo ao mais novo
  const ac = { BRL: 0, USD: 0 };
  const linhas = st.extrato.map(l => {
    const d = efeitoPara(l, cp.id);
    if (contaNoSaldo(l)) { ac.BRL += centavos(d.BRL); ac.USD += centavos(d.USD); }
    return { l, d, s: { BRL: ac.BRL / 100, USD: ac.USD / 100 } };
  }).reverse();
  $('ccExtrato').innerHTML = linhas.length ? linhas.map(({ l, d, s }) => {
    const editavel = ccTipoPor(ccTipoDe(l)) && l.origem === 'manual';
    const acts = editavel || l.cancelado ? celAcoes(l) : `<small style="color:var(--muted)">${l.origem === 'nota' ? 'automático (pedido)' : 'corrigir pelo caixa'}</small>`;
    const aguardando = !l.cancelado && !contaNoSaldo(l);
    return `<tr class="${l.cancelado ? 'cancelado' : ''}" ${aguardando ? 'style="opacity:.6"' : ''}>
      <td>${dataBR(l.data)}</td>
      <td class="desc">${esc(nomeTipo(l))}${aguardando ? ' <span class="pill pend">aguardando confirmação</span>' : ''}<small>${subExtrato(l)}</small></td>
      <td class="v ${d.BRL < 0 ? 'neg' : ''}">${sinalFmt(d.BRL, 'BRL')}</td>
      <td class="v ${d.USD < 0 ? 'neg' : ''}">${sinalFmt(d.USD, 'USD')}</td>
      <td class="v ${centavos(s.BRL) < 0 ? 'neg' : ''}">${brl(s.BRL)}</td>
      <td class="v ${centavos(s.USD) < 0 ? 'neg' : ''}">${usd(s.USD)}</td>
      <td class="acts">${acts}</td></tr>`;
  }).join('') : `<tr><td colspan="7" class="vazio">Nenhum lançamento com ${esc(cp.nome)} ainda.</td></tr>`;
}

function renderCCForm() {
  const t = st.ccTipo, transf = t === 'transferencia_credito', cambio = ehCambio(t);
  $('ccTipos').innerHTML = TIPOS_CC.map(x => `<button type="button" data-t="${x.id}" aria-pressed="${t === x.id}">${x.nome}</button>`).join('');
  $('ccAjuda').textContent = ccTipoPor(t).ajuda;
  $('ccCpLabel').textContent = transf ? 'De (sai o crédito)' : cambio ? 'Fornecedor' : 'Cliente / fornecedor / freteiro';
  $('ccDestCampo').hidden = !transf;
  $('ccCotCampo').hidden = !cambio;
  $('ccMoedaCampo').hidden = cambio;
  $('ccDividaCampo').hidden = !cambio;
  const moeda = cambio ? moedaCambio(t) : $('ccMoeda').value;
  $('ccValorLabel').textContent = `Valor (${moeda === 'USD' ? 'US$' : 'R$'})`;
  $('ccContaCampo').hidden = !(t === 'pagamento_enviado' && moeda === 'BRL');
  $('ccContas').innerHTML = st.contas.filter(c => c.ativo && contaReal(c) && c.nome !== 'UniTv').map(c =>
    `<button type="button" class="chip" data-c="${c.id}" aria-pressed="${st.ccConta === c.id}"><i style="background:${esc(c.cor || '#888')}"></i>${esc(c.nome)}</button>`).join('');
  $('ccListaCp').innerHTML = st.contrapartes.map(x => `<option value="${esc(x.nome)}">${esc(x.tipo)}</option>`).join('');
  $('ccFormTitulo').textContent = st.ccEditando ? `Corrigindo lançamento #${st.ccEditando}` : 'Novo lançamento';
  $('ccSalvar').textContent = st.ccEditando ? 'Salvar correção' : 'Lançar';
  $('ccDescartar').hidden = !st.ccEditando;
  if (!$('ccData').value) porData('ccData', hojeISO());
  atualizarCotacao();
  atualizarSaldoInfo();
}
// Fechar dólar / transferência / pedido com crédito: mostra o saldo de quem sai o crédito
// e oferece "Usar saldo inteiro".
const TIPOS_SALDO_INTEIRO = ['fechamento_cambio', 'cambio_usd', 'transferencia_credito', 'pedido_fornecedor'];
function saldoDisponivel() {
  const cp = cpPorNome($('ccCp').value);
  if (!cp) return null;
  const moeda = ehCambio(st.ccTipo) ? moedaCambio(st.ccTipo) : $('ccMoeda').value;
  let v = Number(linhasSaldo().find(r => r.id === cp.id)?.[moeda] || 0);
  // corrigindo: o próprio lançamento já tirou do saldo; devolve para calcular o disponível
  const orig = st.ccEditando && st.extrato.find(l => l.id === st.ccEditando);
  if (orig && !orig.cancelado && orig.contraparte_id === cp.id && orig.moeda === moeda && orig.efeito_saldo) v -= Number(orig.valor) * orig.efeito_saldo;
  return { cp, moeda, v: Math.round(v * 100) / 100 };
}
function atualizarSaldoInfo() {
  const mostra = TIPOS_SALDO_INTEIRO.includes(st.ccTipo);
  const s = mostra ? saldoDisponivel() : null;
  $('ccSaldoLinha').hidden = !s;
  if (!s) return;
  $('ccSaldoInfo').textContent = `Saldo de ${s.cp.nome}: ${moedaFmt(s.v, s.moeda)}`;
  // no câmbio, saldo negativo (a loja deve) também serve: vira "passar dívida"
  $('ccTudo').disabled = ehCambio(st.ccTipo) ? !centavos(s.v) : !(s.v > 0);
}
$('ccTudo').addEventListener('click', () => {
  const s = saldoDisponivel();
  const cambio = ehCambio(st.ccTipo);
  if (!s || !(cambio ? centavos(s.v) : s.v > 0)) { $('ccErro').textContent = cambio ? 'Não há saldo para converter.' : 'Não há saldo positivo para usar.'; return; }
  if (cambio) $('ccDivida').checked = s.v < 0;
  $('ccValor').value = paraCampo(Math.abs(s.v).toFixed(2)); $('ccErro').textContent = '';
  atualizarCotacao(); $('ccValor').focus();
});
$('ccCp').addEventListener('input', atualizarSaldoInfo);
function atualizarCotacao() {
  const v = parseValor($('ccValor').value), c = parseValor($('ccCot').value);
  const [de, para] = st.ccTipo === 'cambio_usd' ? [usd(v), brl(Math.round(v * c * 100) / 100)] : [brl(v), usd(Math.round(v / c * 100) / 100)];
  $('ccCotPrev').textContent = !(v > 0 && c > 0) ? ''
    : $('ccDivida').checked ? `Dívida de ${de} vira dívida de ${para}` : `${de} viram ${para}`;
}
function limparCC() {
  ['ccCp', 'ccDest', 'ccValor', 'ccCot', 'ccDesc'].forEach(id => $(id).value = '');
  $('ccMoeda').value = 'BRL'; $('ccDivida').checked = false; porData('ccData', hojeISO()); $('ccErro').textContent = '';
  st.ccEditando = null; st.ccConta = null;
}
function editarCC(l) {
  st.ccEditando = l.id; st.ccTipo = ccTipoDe(l); st.ccConta = l.conta_id;
  $('ccCp').value = cpPor(l.contraparte_id)?.nome || '';
  $('ccDest').value = l.tipo === 'transferencia_credito' ? (cpPor(l.contraparte_destino_id)?.nome || '') : '';
  $('ccMoeda').value = l.moeda; $('ccValor').value = paraCampo(l.valor); $('ccCot').value = paraCampo(l.cotacao);
  $('ccDivida').checked = l.tipo === 'cambio_divida';
  porData('ccData', l.data); $('ccDesc').value = l.descricao || ''; $('ccErro').textContent = '';
  renderCCForm(); $('ccForm').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('ccValor').focus({ preventScroll: true });
}

$('ccTipos').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.ccTipo = b.dataset.t; renderCCForm(); });
$('ccMoeda').addEventListener('change', renderCCForm);
$('ccContas').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  st.ccConta = st.ccConta === +b.dataset.c ? null : +b.dataset.c; renderCCForm();
});
$('ccValor').addEventListener('input', atualizarCotacao);
$('ccCot').addEventListener('input', atualizarCotacao);
$('ccDivida').addEventListener('change', atualizarCotacao);
$('ccDescartar').addEventListener('click', () => { limparCC(); renderCCForm(); });
$('ccFiltros').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; st.ccFiltro = b.dataset.f;
  [...$('ccFiltros').children].forEach(x => x.setAttribute('aria-pressed', x === b)); renderSaldos();
});
$('ccBusca').addEventListener('input', e => { st.ccBusca = e.target.value; renderSaldos(); });
$('ccSaldos').addEventListener('click', async e => {
  const b = e.target.closest('[data-cp]'); if (!b) return;
  st.cpSel = +b.dataset.cp; st.cancelando = null;
  await mostrar(); $('ccExtratoPainel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('ccFecharExtrato').addEventListener('click', () => { st.cpSel = null; st.extrato = []; st.cancelando = null; renderContas(); });
$('ccLancarPara').addEventListener('click', () => {
  const cp = cpPor(st.cpSel); if (!cp) return;
  if (!st.ccEditando) $('ccCp').value = cp.nome;
  $('ccForm').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('ccValor').focus({ preventScroll: true });
});
$('ccExtrato').addEventListener('click', e => acoesLista(e, st.extrato, editarCC, renderExtrato));

$('ccForm').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = m => { $('ccErro').textContent = m; };
  erro('');
  const t = st.ccTipo, transf = t === 'transferencia_credito', cambio = ehCambio(t);
  const valor = parseValor($('ccValor').value);
  if (!(valor > 0)) return erro('Informe um valor maior que zero.');
  const nomeCp = $('ccCp').value.trim();
  if (!nomeCp) return erro('Escolha com quem é o lançamento.');
  const cp = cpPorNome(nomeCp);
  if (!cp) return erro(`"${nomeCp}" não está cadastrado. Cadastre em "Novo cadastro" e tente de novo.`);
  let dest = null;
  if (transf) {
    const nomeDest = $('ccDest').value.trim();
    if (!nomeDest) return erro('Escolha para quem vai o crédito.');
    dest = cpPorNome(nomeDest);
    if (!dest) return erro(`"${nomeDest}" não está cadastrado.`);
    if (dest.id === cp.id) return erro('A transferência precisa ser entre dois cadastros diferentes.');
  }
  let cotacao = null;
  if (cambio) {
    cotacao = parseValor($('ccCot').value);
    if (!(cotacao > 0)) return erro('Informe a cotação do dólar.');
  }
  const moeda = cambio ? moedaCambio(t) : $('ccMoeda').value;
  const data = $('ccData').value.trim() ? lerData('ccData') : hojeISO();
  if (!data) return erro('Data inválida. Use dia/mês/ano, ex.: 05/11/2026.');
  const dados = {
    tipo: cambio ? ($('ccDivida').checked ? 'cambio_divida' : 'fechamento_cambio') : t, contraparte_id: cp.id, contraparte_destino_id: dest?.id ?? null,
    valor, moeda, cotacao,
    conta_id: t === 'pagamento_enviado' && moeda === 'BRL' ? st.ccConta : null,
    data,
    descricao: $('ccDesc').value.trim() || null,
  };
  $('ccSalvar').disabled = true;
  try {
    if (st.ccEditando) {
      await q(sb.from('lancamentos').update(dados).eq('id', st.ccEditando));
      toast(`Lançamento #${st.ccEditando} corrigido. A alteração ficou no histórico.`);
    } else {
      await q(sb.from('lancamentos').insert({ ...dados, empresa_id: EMPRESA }));
      toast(`${ccTipoPor(t).nome}${cambio && $('ccDivida').checked ? ' (dívida)' : ''}: ${moedaFmt(valor, moeda)} — ${cp.nome}.`);
    }
    limparCC();
    if (!st.cpSel) st.cpSel = cp.id;   // abre o extrato de quem acabou de receber o lançamento
    await mostrar();
  } catch (err) { erro(msgErro(err)); }
  $('ccSalvar').disabled = false;
});

$('ccNovoForm').addEventListener('submit', async e => {
  e.preventDefault();
  const nome = $('ccNovoNome').value.trim(), tipo = $('ccNovoTipo').value;
  $('ccNovoErro').textContent = '';
  if (!nome) { $('ccNovoErro').textContent = 'Escreva o nome.'; return; }
  if (cpPorNome(nome)) { $('ccNovoErro').textContent = `"${nome}" já está cadastrado.`; return; }
  try {
    const novo = await q(sb.from('contrapartes').insert({ nome, tipo }).select('id,nome,tipo').single());
    st.contrapartes.push(novo); st.contrapartes.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    $('ccNovoNome').value = ''; toast(`${novo.nome} cadastrado como ${tipo}.`); renderContas();
  } catch (err) { $('ccNovoErro').textContent = msgErro(err); }
});

// ---------- Relatório em PDF para fornecedor, freteiro e cliente ----------
// Mesmo modelo para todos (o "resumo no topo", escolhido pelo usuário), com as cores e a logo da loja aberta.
// Saldo anterior + entradas + notas/pedidos + acertos = saldo final, separado em R$ e US$, com a mesma regra da view `saldos`.
const REL_MARCAS = {
  storys: { nome: "Story's", logo: 'img/logo-storys.png', faixa: [20, 48, 28], faixaSub: [190, 220, 195], cab: [31, 125, 58], cabTxt: [255, 255, 255], titulo: [31, 125, 58], claro: [240, 246, 239], pe: [221, 235, 219], final: [31, 125, 58], finalTxt: [255, 255, 255], deve: [176, 42, 42], linha: [214, 222, 213], txt: [20, 48, 28], apagado: [98, 113, 103], fundoLogo: [255, 255, 255] },
  zen: { nome: 'Zen', logo: 'img/logo-zen.webp', faixa: [35, 47, 43], faixaSub: [212, 190, 140], cab: [35, 47, 43], cabTxt: [236, 217, 160], titulo: [134, 100, 28], claro: [250, 246, 235], pe: [240, 230, 204], final: [35, 47, 43], finalTxt: [236, 217, 160], deve: [35, 47, 43], linha: [226, 217, 194], txt: [35, 40, 36], apagado: [112, 106, 90], fundoLogo: null, borda: '#c9a14a' },
};
// nome todo em maiúscula ou minúscula vira "Nome de Pessoa"
function relNome(s) {
  s = String(s || '').trim().replace(/\s+/g, ' ');
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  return s.toLowerCase().replace(/(^|[\s(/-])(\p{L}+)/gu, (t, a, p, i) => i && /^(d[aeo]s?|e)$/.test(p) ? t : a + p[0].toUpperCase() + p.slice(1));
}
// markup que foi cobrado numa comissão: a porcentagem está no próprio lançamento ("Produto (16%)");
// o valor das peças vem do item do pedido, para não dividir um valor já arredondado
function relMarkup(l, nota) {
  const m = String(l.descricao || '').match(/^(.*) \((\d+(?:[.,]\d+)?)%\)$/s); if (!m) return null;
  const pct = Number(m[2].replace(',', '.')), valor = Number(l.valor), qtd = Number(l.quantidade) || 0; if (!pct) return null;
  const cambio = nota.moeda === 'BRL' ? 1 : Number(nota.cambio), conta = i => qtd * Number(i.preco_unit_usd) * cambio * pct / 100;
  const item = (nota.itens || []).filter(i => i.descricao === m[1]).sort((a, b) => Math.abs(conta(a) - valor) - Math.abs(conta(b) - valor))[0];
  const bate = item && Math.abs(conta(item) - valor) < .02;
  return { pct, qtd, base: Math.round((bate ? qtd * Number(item.preco_unit_usd) * cambio : valor * 100 / pct) * 100) };
}
// separa os lançamentos do período; o que veio antes vira "saldo anterior"
function relMontar(cp, lancs, notas, ini, fim, comTexto) {
  const r = { cp, ini, fim, freteiro: cp.tipo === 'freteiro', cliente: cp.tipo === 'cliente', compras: [], semItens: 0, ent: [], notas: [], outros: [], t: {}, esperando: 0, depois: false };
  const zero = () => ({ BRL: 0, USD: 0 }), ant = zero(), porNota = new Map();
  for (const l of lancs) {
    if (l.cancelado) continue;
    const e = efeitoPara(l, cp.id), d = { BRL: centavos(e.BRL), USD: centavos(e.USD) };
    if (!d.BRL && !d.USD) continue;
    if (l.data > fim) { r.depois = true; continue; }
    if (!contaNoSaldo(l)) { r.esperando++; continue; }
    if (l.data < ini) { ant.BRL += d.BRL; ant.USD += d.USD; continue; }
    const m = d.BRL ? 'BRL' : 'USD', nota = l.nota_id && notas.get(l.nota_id);
    const pix = (l.tipo === 'venda' && contaPor(l.conta_id)?.tipo === 'terceiro') || ['intermediacao', 'pagamento_enviado', 'transferencia_credito'].includes(l.tipo);
    if (r.cliente && d[m] > 0 && ['venda', 'material_retirado'].includes(l.tipo)) {
      // uma compra por venda (a mesma venda pode ter mais de uma parcela)
      const c = l.bling_pedido_id && r.compras.find(x => x.id === l.bling_pedido_id && x.emp === l.empresa_id);
      if (c) c.v += d[m];
      else r.compras.push({ id: l.bling_pedido_id, emp: l.empresa_id, data: l.data, numero: l.numero_pedido, desc: l.bling_pedido_id ? '' : l.descricao || 'Compra na loja', v: d[m], m });
    } else if (r.cliente && d[m] < 0 && ['recebimento', 'pagamento_recebido', 'intermediacao'].includes(l.tipo)) {
      const forma = contaPor(l.conta_id)?.nome || 'Pagamento';
      r.ent.push({ data: l.data, nome: l.tipo === 'intermediacao' ? relNome(l.descricao) || 'Pix' : forma + (comTexto && l.descricao ? ` - ${relNome(l.descricao)}` : ''), v: -d[m], m });
    } else if (!r.cliente && pix && d[m] > 0) {
      const nome = l.tipo === 'transferencia_credito' ? `Crédito vindo de ${cpPor(l.contraparte_id)?.nome || 'outro fornecedor'}` : relNome(l.descricao) || contaPor(l.conta_id)?.nome || 'Pagamento';
      r.ent.push({ data: l.data, nome, v: d[m], m });
    } else if (nota && (l.tipo === 'nota_compra' || l.tipo === 'comissao_frete')) {
      let x = porNota.get(l.nota_id);
      if (!x) porNota.set(l.nota_id, x = { ...nota, datas: new Set(), com: 0, pago: zero(), mk: new Map() });
      if (l.tipo === 'comissao_frete') {
        x.com += d.BRL; x.datas.add(l.data);
        const k = relMarkup(l, nota), g = x.mk.get(k ? k.pct : 0) || { pct: k ? k.pct : 0, qtd: 0, base: 0, com: 0 };
        g.qtd += k ? k.qtd : Number(l.quantidade) || 0; g.base += k ? k.base : 0; g.com += d.BRL; x.mk.set(g.pct, g);
      } else { x.pago.BRL += d.BRL; x.pago.USD += d.USD; x.compra = x.compra || l.data; }
    } else if (!r.freteiro && ['pedido_fornecedor', 'mercadoria_recebida'].includes(l.tipo)) {
      r.notas.push({ descricao: l.descricao || nomeTipo(l), numero: l.numero_pedido, compra: l.data, datas: new Set(), com: 0, pago: d, avulso: true });
    } else {
      let desc = { mercadoria_faltante: 'Peças que faltaram', mercadoria_chegou: 'Peças que chegaram depois', fechamento_cambio: 'Conversão de dólar', cambio_divida: 'Conversão de dólar', transferencia_credito: 'Crédito passado para outro', ajuste_a_favor: 'Ajuste', ajuste_contra: 'Ajuste', venda: 'Compra na loja' }[l.tipo] || nomeTipo(l);
      if (ehLancCambio(l)) desc += ` a R$ ${Number(l.cotacao).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
      if (nota) desc += ` (nota ${nota.id})`;
      else if (comTexto && l.descricao) desc += `: ${l.descricao}`;
      const igual = nota && r.outros.find(o => o.data === l.data && o.desc === desc);   // uma linha por nota e dia, não por peça
      if (igual) { igual.BRL += d.BRL; igual.USD += d.USD; } else r.outros.push({ data: l.data, desc, ...d });
    }
  }
  r.notas = [...porNota.values(), ...r.notas].map(n => ({ ...n, datas: [...n.datas].sort(), mk: [...(n.mk || new Map()).values()].sort((a, b) => a.pct - b.pct) })).sort((a, b) => (a.datas[0] || a.compra).localeCompare(b.datas[0] || b.compra) || (a.id || 0) - (b.id || 0));
  for (const m of ['BRL', 'USD']) {
    const soma = (a, f) => a.reduce((t, x) => t + f(x), 0);
    const x = { ant: ant[m], ent: soma(r.ent, e => e.m === m ? (r.cliente ? -e.v : e.v) : 0), notas: soma(r.compras, c => c.m === m ? c.v : 0) + soma(r.notas, n => n.pago[m] + (m === 'BRL' ? n.com : 0)), outros: soma(r.outros, o => o[m]) };
    r.t[m] = { ...x, fim: x.ant + x.ent + x.notas + x.outros };
  }
  r.moedas = ['BRL', 'USD'].filter(m => Object.values(r.t[m]).some(Boolean));
  if (!r.moedas.length) r.moedas = ['BRL'];
  return r;
}
// produtos de cada compra do cliente: ficam no Bling/GestãoClick, o app só guarda o número da venda
const relItens = new Map();   // já buscados nesta sessão (a chave tem o valor: venda alterada é buscada de novo)
async function relProdutos(r, andamento) {
  const chave = c => `${c.emp}:${c.id}:${c.v}`, buscar = r.compras.filter(c => c.id && !relItens.has(chave(c)));
  let feitas = 0;
  for (const emp of new Set(buscar.map(c => c.emp))) {
    const l = buscar.filter(c => c.emp === emp);
    for (let i = 0; i < l.length; i += 20) {
      andamento(feitas, buscar.length);
      const parte = l.slice(i, i + 20), { vendas } = await chamarBling({ acao: 'itens_vendas', empresa: emp, ids: parte.map(c => c.id) });
      for (const c of parte) { const v = (vendas || []).find(x => Number(x.id) === Number(c.id)); if (v && !v.erro && v.itens?.length) relItens.set(chave(c), v); }
      feitas += parte.length;
    }
  }
  for (const c of r.compras) {
    const v = c.id && relItens.get(chave(c));
    if (!v) { if (c.id) r.semItens++; continue; }
    // as linhas fecham com o valor da compra no caixa: frete, desconto e parte paga em outra forma aparecem à parte
    const itens = v.itens.map(i => ({ nome: i.nome || 'Produto', qtd: Number(i.qtd), v: centavos(i.total) })), frete = centavos(v.frete), total = centavos(v.total);
    const resto = total - frete - itens.reduce((t, i) => t + i.v, 0), dif = c.v - total;
    if (frete) itens.push({ nome: 'Frete', v: frete });
    if (resto) itens.push({ nome: resto < 0 ? 'Desconto' : 'Acréscimo', v: resto });
    if (dif) itens.push({ nome: dif < 0 ? 'Pago na hora, em outra forma' : 'Frete ou acréscimo', v: dif });
    c.itens = itens;
  }
}
// a logo vira PNG no tamanho do papel (o PDF não aceita webp)
function relLogo(src, borda) {
  return new Promise((ok, falha) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 320 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d');
      if (borda) { g.beginPath(); g.roundRect(3, 3, c.width - 6, c.height - 6, 26); g.save(); g.clip(); }   // logo de fundo escuro: cantos redondos e fio dourado
      g.drawImage(img, 0, 0, c.width, c.height);
      if (borda) { g.restore(); g.lineWidth = 5; g.strokeStyle = borda; g.stroke(); }
      ok({ url: c.toDataURL('image/png'), prop: c.height / c.width });
    };
    img.onerror = () => falha(new Error('Não consegui abrir a logo.')); img.src = src;
  });
}
// modelo 'resumo' = quadros no topo; 'dias' = compacto, entradas somadas por dia em duas colunas e fechamento no fim
function relPdf(r, marca, logo, { markup: comMarkup = true, produtos: comProdutos = true, modelo = 'resumo' } = {}) {
  const dias = modelo === 'dias';
  const d = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true }), W = 210, M = 14, C = REL_MARCAS[marca];
  // a fonte do PDF não tem todos os símbolos: troca traços e tira o que ela não desenha (emoji)
  const limpo = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7e\xa0-\xff]/g, '').trim();
  const T = (s, x, y, o = {}) => { d.setFont('helvetica', o.b ? 'bold' : 'normal'); d.setFontSize(o.t || 9); d.setTextColor(...(o.c || C.txt)); d.text(limpo(s), x, y, { align: o.a || 'left' }); };
  const caixa = (x, y, w, h, cor, raio = 1.5) => { d.setFillColor(...cor); d.roundedRect(x, y, w, h, raio, raio, 'F'); };
  const val = (v, m) => (m === 'USD' ? 'US$ ' : 'R$ ') + (Math.abs(v) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const comSinal = (v, m, mais = true) => !v ? (mais ? '-' : val(0, m)) : (v < 0 ? '- ' : mais ? '+ ' : '') + val(v, m);
  const periodo = `${dataBR(r.ini)} a ${dataBR(r.fim)}`, nome = limpo(r.cp.nome);

  const pagouNota = r.notas.some(n => n.pago.BRL || n.pago.USD);
  const rotEnt = r.cliente ? 'Pagamentos' : 'Entradas', quadros = [['Saldo anterior', 'ant'], [rotEnt, 'ent'], [r.cliente ? 'Compras' : !r.freteiro ? 'Pedidos' : pagouNota ? 'Notas e comissões' : 'Comissões', 'notas']];
  if (r.outros.length) quadros.push(['Acertos', 'outros']);
  quadros.push(['Saldo final', 'fim']);
  const fraseDe = v => !v ? 'Conta zerada' : r.cliente ? (v > 0 ? `${nome} deve à ${C.nome}` : `Crédito de ${nome} na ${C.nome}`) : v < 0 ? `${C.nome} deve a ${nome}` : `Saldo a favor da ${C.nome}`;
  const somaTxt = f => ['BRL', 'USD'].filter(m => f(m)).map(m => val(f(m), m)).join(' / ');
  const cabeNaLargura = (s, w, t, min = 6.5) => { d.setFont('helvetica', 'bold'); d.setFontSize(t); while (t > min && d.getTextWidth(limpo(s)) > w) d.setFontSize(t -= .5); return t; };
  let y;
  if (dias) {
    const lado = C.fundoLogo ? 18 : 24;
    T(nome, M, 19, { t: nome.length > 24 ? 16 : 22, b: 1 });
    T(`${{ freteiro: 'Freteiro', fornecedor: 'Fornecedor', cliente: 'Cliente' }[r.cp.tipo] || 'Conta'}  |  ${periodo}`, M, 25.5, { t: 10, c: C.apagado });
    d.addImage(logo.url, 'PNG', W - M - lado, 18 - lado * logo.prop / 2, lado, lado * logo.prop, 'logo', 'FAST');
    y = 40;
  } else {
    d.setFillColor(...C.faixa); d.rect(0, 0, W, 34, 'F');
    if (C.fundoLogo) caixa(M, 7, 21, 20, C.fundoLogo, 2);
    const lado = C.fundoLogo ? 18 : 26, xl = C.fundoLogo ? M + 1.5 : M, xt = C.fundoLogo ? M + 27 : M + 32;
    d.addImage(logo.url, 'PNG', xl, 17 - lado * logo.prop / 2, lado, lado * logo.prop, 'logo', 'FAST');
    T(nome, xt, 17, { t: nome.length > 24 ? 14 : 20, b: 1, c: [255, 255, 255] });
    T({ freteiro: 'Relatório do freteiro', fornecedor: 'Relatório do fornecedor', cliente: 'Relatório do cliente' }[r.cp.tipo] || 'Relatório de conta', xt, 24, { t: 10, c: C.faixaSub });
    T('Período', W - M, 14, { t: 8.5, c: C.faixaSub, a: 'right' }); T(periodo, W - M, 20.5, { t: 12, b: 1, c: [255, 255, 255], a: 'right' });

    // quadros do topo
    const vao = 3, lq = (W - 2 * M - vao * (quadros.length - 1)) / quadros.length, aq = 10 + r.moedas.length * 6.5;
    quadros.forEach(([rotulo, k], i) => {
      const x = M + i * (lq + vao), ult = k === 'fim', cor = ult ? C.finalTxt : C.txt;
      caixa(x, 41, lq, aq, ult ? C.final : C.claro);
      T(rotulo, x + 3, 46.5, { t: 8, c: ult ? C.finalTxt : C.apagado });
      r.moedas.forEach((m, j) => {
        const s = comSinal(r.t[m][k], m, !['ant', 'fim'].includes(k)); let t = 10;
        d.setFont('helvetica', 'bold'); d.setFontSize(t); while (t > 7 && d.getTextWidth(s) > lq - 5) d.setFontSize(t -= .5);
        T(s, x + 3, 53 + j * 6.5, { t, b: 1, c: cor });
      });
    });
    y = 41 + aq + 11;
  }

  const cabe = h => { if (y + h > 280) { d.addPage(); y = 20; } };
  const secao = (t, h = 26, total = '') => {
    cabe(h);
    if (dias) {
      d.setFillColor(...C.titulo); d.rect(M, y - 4.6, 1.4, 6, 'F');
      T(t, M + 4, y, { t: 12, b: 1 }); if (total) T(total, W - M, y, { t: 12, b: 1, c: C.titulo, a: 'right' });
      y += 3;
    } else { T(t, M, y, { t: 12.5, b: 1, c: C.titulo }); y += 2.5; }
  };
  const tabela = (head, body, foot, cols, fonte = 9, linha) => {
    const lado = dias ? { left: 0, right: 1 } : fonte < 9 ? { left: 2, right: 2 } : { left: 2.5, right: 2.5 };
    d.autoTable({
      startY: y, margin: { left: M, right: M, top: 16, bottom: 17 }, theme: 'plain', showFoot: 'lastPage', rowPageBreak: 'avoid', columnStyles: cols,
      head: [head], body: body.map(l => l.map(limpo)), foot: dias ? undefined : foot,
      styles: { font: 'helvetica', fontSize: dias ? 8.5 : fonte, textColor: C.txt, cellPadding: { top: 1.3, bottom: 1.3, ...lado }, ...(dias && { lineColor: C.linha, lineWidth: { bottom: .15 } }) },
      headStyles: dias ? { textColor: C.apagado, fontStyle: 'normal', fontSize: 8 } : { fillColor: C.cab, textColor: C.cabTxt, fontStyle: 'bold', fontSize: 8.5 },
      alternateRowStyles: dias ? {} : { fillColor: C.claro }, footStyles: { fontStyle: 'bold', fillColor: C.pe, textColor: C.txt },
      didParseCell: h => { if (linha && !dias) linha(h); if (h.section !== 'body' && cols[h.column.index]?.halign) h.cell.styles.halign = cols[h.column.index].halign; },
    });
    y = d.lastAutoTable.finalY + 10;
  };
  const dir = w => ({ halign: 'right', cellWidth: w }), alturaTab = n => 14 + Math.min(n, 8) * 6;
  const vazio = t => { T(t, M, y + 4, { c: C.apagado }); y += 14; };

  secao(dias ? `${rotEnt} por dia` : rotEnt, 26, somaTxt(m => r.t[m].ent));
  if (!r.ent.length) vazio(r.cliente ? 'Nenhum pagamento no período.' : 'Nenhuma entrada no período.');
  else if (dias) {
    // dia (com o total) e embaixo as entradas dele; enche a coluna da esquerda e depois a da direita
    const vaoCol = 8, larg = (W - 2 * M - vaoCol) / 2, alt = 4.7, itens = [];
    for (const dia of new Set(r.ent.map(x => x.data))) {
      const l = r.ent.filter(x => x.data === dia);
      itens.push({ dia, total: somaTxt(m => l.reduce((t, x) => t + (x.m === m ? x.v : 0), 0)) }, ...l);
    }
    // distribui a partir do item i em duas colunas de altura h; devolve onde cada um cai e o próximo item
    const distribui = (i, h) => {
      const pos = []; let maior = 0;
      for (let col = 0; col < 2 && i < itens.length; col++) {
        let yy = 0;
        if (!itens[i].dia) { pos.push({ col, y: 0, dia: itens[i].data, total: '', segue: true }); yy = 6.2; }
        while (i < itens.length) {
          const x = itens[i], topo = x.dia && yy ? 1.2 : 0;
          if (yy + topo + (x.dia ? 6.2 + alt : alt) > h) break;   // o dia não fica sozinho no pé da coluna
          pos.push({ ...x, col, y: yy + topo }); yy += topo + (x.dia ? 6.2 : alt); i++;
        }
        maior = Math.max(maior, yy);
      }
      return { pos, i, maior };
    };
    const encurta = (s, w) => { s = limpo(s); d.setFont('helvetica', 'normal'); d.setFontSize(8.5); if (d.getTextWidth(s) <= w) return s; while (d.getTextWidth(s + '...') > w) s = s.slice(0, -1); return s.trimEnd() + '...'; };
    y += 2;
    for (let i = 0; i < itens.length;) {
      const max = 279 - y; let h = 12, f = distribui(i, h);
      while (f.i < itens.length && h < max) f = distribui(i, h = Math.min(max, h + 2));   // menor altura em que tudo cabe
      for (const p of f.pos) {
        const x = M + p.col * (larg + vaoCol), yy = y + p.y + 3.2;
        if (p.dia) {
          T(dataBR(p.dia) + (p.segue ? ' (continua)' : ''), x, yy, { b: 1, c: C.titulo }); if (p.total) T(p.total, x + larg, yy, { b: 1, c: C.titulo, a: 'right' });
          d.setDrawColor(...C.linha); d.setLineWidth(.25); d.line(x, yy + 1.5, x + larg, yy + 1.5);
        } else { const v = val(p.v, p.m); T(encurta(p.nome, larg - 28), x, yy, { t: 8.5 }); T(v, x + larg, yy, { t: 8.5, a: 'right' }); }
      }
      i = f.i;
      if (i < itens.length) { d.addPage(); y = 18; } else y += f.maior + 10;
    }
  } else tabela(['Data', r.cliente ? 'Pagamento' : 'Nome no Pix', 'Valor'], r.ent.map(x => [dataBR(x.data), x.nome, val(x.v, x.m)]),
    r.moedas.filter(m => r.t[m].ent).map((m, i) => ['', i ? '' : `Total (${r.ent.length} ${r.cliente ? 'pagamento' : 'entrada'}${r.ent.length > 1 ? 's' : ''})`, val(r.t[m].ent, m)]), { 0: { cellWidth: 28 }, 2: dir(36) });

  secao(r.cliente ? 'Compras' : r.freteiro ? 'Notas e comissões' : 'Pedidos', alturaTab(r.cliente ? r.compras.length : r.notas.length), somaTxt(m => r.t[m].notas));
  const curta = s => dataBR(s).slice(0, 5), titulo = n => [n.id || n.numero, n.descricao].filter(Boolean).join(' - ');
  const cambio = n => n.avulso || n.moeda === 'BRL' ? '-' : Number(n.cambio).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  if (r.cliente) {
    const n2 = v => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }), menos = (v, m) => (v < 0 ? '- ' : '') + val(v, m);
    const totais = r.moedas.filter(m => r.t[m].notas), vendas = `Total (${r.compras.length} compra${r.compras.length > 1 ? 's' : ''})`;
    const cor = l => h => { if (h.section === 'body') h.cell.styles.fillColor = l[h.row.index].k % 2 ? [255, 255, 255] : C.claro; };   // uma cor por compra
    if (!r.compras.length) vazio('Nenhuma compra no período.');
    else if (comProdutos) {
      const l = r.compras.flatMap((c, k) => (c.itens || [{ nome: c.desc || 'Produtos não encontrados', v: c.v }]).map((i, j) => ({ c, i, j, k })));
      const pecas = l.reduce((t, x) => t + (x.i.qtd || 0), 0);
      tabela(['Data', 'Venda', 'Produto', 'Qtd.', 'Unitário', 'Total'],
        l.map(({ c, i, j }) => [j ? '' : dataBR(c.data), j ? '' : c.numero || '-', i.nome, i.qtd ? n2(i.qtd) : '', i.qtd ? val(Math.round(i.v / i.qtd), c.m) : '', menos(i.v, c.m)]),
        totais.map((m, i) => ['', '', i ? '' : vendas, i ? '' : n2(pecas), '', val(r.t[m].notas, m)]),
        { 0: { cellWidth: 23 }, 1: { cellWidth: 17 }, 3: dir(13), 4: dir(27), 5: dir(29) }, 9, cor(l));
      if (dias && pecas) { y -= 6; T(`${n2(pecas)} peça${pecas > 1 ? 's' : ''} em ${r.compras.length} compra${r.compras.length > 1 ? 's' : ''}`, M, y, { t: 8, c: C.apagado }); y += 11; }
    } else tabela(['Data', 'Venda', 'Valor'], r.compras.map(c => [dataBR(c.data), c.numero || c.desc || '-', val(c.v, c.m)]), totais.map((m, i) => ['', i ? '' : vendas, val(r.t[m].notas, m)]), { 0: { cellWidth: 28 }, 2: dir(36) });
  } else if (!r.notas.length) vazio(r.freteiro ? 'Nenhuma nota no período.' : 'Nenhum pedido no período.');
  else if (r.freteiro) {
    const reais = n => n.moeda === 'BRL' ? n.total : Math.round(n.total * Number(n.cambio)), usd = r.notas.filter(n => n.moeda !== 'BRL');
    // nota que ele mesmo pagou, mas lançada antes do início: já está no saldo anterior
    const antes = n => n.freteiro_id === n.fornecedor_id && !n.pago.BRL && !n.pago.USD;
    // porcentagens cobradas na nota: "16%" ou "5% a 16%"
    const p = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%', pcts = n => { const x = n.mk.filter(k => k.pct).map(k => k.pct); return !x.length ? '-' : x.length > 1 ? `${p(x[0])} a ${p(x.at(-1))}` : p(x[0]); };
    const mk = (a, ...v) => comMarkup ? [...a.slice(0, 5), ...v, a[5]] : a;
    tabela(mk(['Chegada', 'Nota', 'Valor da nota', 'Dólar', 'Valor em R$', 'Comissão'], 'Markup'),
      r.notas.map(n => mk([!n.datas.length ? 'a caminho' : n.datas.length > 1 ? `${curta(n.datas[0])} a ${curta(n.datas.at(-1))}` : curta(n.datas[0]), titulo(n) + (antes(n) ? ' *' : ''), val(n.total, n.moeda), cambio(n), val(reais(n), 'BRL'), n.com ? val(n.com, 'BRL') : '-'], pcts(n))),
      [mk(['', 'Total', usd.length ? val(usd.reduce((t, n) => t + n.total, 0), 'USD') : '', '', val(r.notas.reduce((t, n) => t + reais(n), 0), 'BRL'), val(r.notas.reduce((t, n) => t + n.com, 0), 'BRL')], '')],
      comMarkup ? { 0: { cellWidth: 25 }, 2: dir(27), 3: dir(13), 4: dir(28), 5: dir(21), 6: dir(26) } : { 0: { cellWidth: 27 }, 2: dir(30), 3: dir(15), 4: dir(32), 5: dir(29) }, comMarkup ? 8.5 : 9);
    const obs = [];
    if (r.notas.some(antes)) obs.push('* Nota lançada antes deste período: o valor dela já está no saldo anterior.');
    if (r.notas.some(n => n.freteiro_id !== n.fornecedor_id)) obs.push(pagouNota || r.notas.some(antes) ? 'Notas pagas a outro fornecedor: no saldo entra só a comissão.' : 'O valor das notas é informativo: no saldo entram as comissões.');
    if (obs.length) { y -= 6; obs.forEach(o => { T(o, M, y, { t: 8, c: C.apagado }); y += 4; }); y += 7; }
    const comCom = r.notas.filter(n => n.mk.length);
    if (comMarkup && comCom.length) {   // conta aberta: valor das peças que chegaram x porcentagem = comissão
      const linhas = comCom.flatMap(n => n.mk.map((k, i) => ({ n, k, i })));
      secao('Markup cobrado', alturaTab(linhas.length), somaTxt(m => m === 'BRL' && linhas.reduce((t, x) => t + x.k.com, 0)));
      tabela(['Nota', 'Markup', 'Peças', 'Valor que chegou', 'Comissão'],
        linhas.map(({ n, k, i }) => [i ? '' : titulo(n), k.pct ? p(k.pct) : '-', k.qtd.toLocaleString('pt-BR'), k.base ? val(k.base, 'BRL') : '-', val(k.com, 'BRL')]),
        [['Total', '', linhas.reduce((t, x) => t + x.k.qtd, 0).toLocaleString('pt-BR'), val(linhas.reduce((t, x) => t + x.k.base, 0), 'BRL'), val(linhas.reduce((t, x) => t + x.k.com, 0), 'BRL')]],
        { 1: dir(22), 2: dir(20), 3: dir(36), 4: dir(34) }, 9,
        h => { if (h.section === 'body') h.cell.styles.fillColor = comCom.indexOf(linhas[h.row.index].n) % 2 ? [255, 255, 255] : C.claro; });   // uma cor por nota
    }
  } else {
    const v = n => ['BRL', 'USD'].filter(m => n.pago[m]).map(m => val(n.pago[m], m)).join(' / ');
    tabela(['Data', 'Pedido', 'Dólar', 'Valor do pedido'], r.notas.map(n => [dataBR(n.compra), titulo(n), cambio(n), v(n)]),
      r.moedas.filter(m => r.t[m].notas).map((m, i) => ['', i ? '' : 'Total', '', val(r.t[m].notas, m)]), { 0: { cellWidth: 28 }, 2: dir(20), 3: dir(40) });
  }
  if (r.outros.length) {
    secao('Acertos', alturaTab(r.outros.length));
    tabela(['Data', 'Descrição', ...r.moedas.map(m => m === 'BRL' ? 'Reais' : 'Dólar')], r.outros.map(o => [dataBR(o.data), o.desc, ...r.moedas.map(m => comSinal(o[m], m))]), undefined, { 0: { cellWidth: 28 }, 2: dir(36), 3: dir(36) });
  }
  if (dias) {
    // fechamento: a conta inteira numa linha por moeda
    const alt = 22, final = 62, passos = quadros.slice(0, -1), w = (W - 2 * M - final) / passos.length;
    y += 2; cabe(r.moedas.length * 26 + 3); secao('Fechamento'); y += 1;
    for (const m of r.moedas) {
      const v = r.t[m].fim, x0 = W - M - final, cor = marca === 'zen' ? C.finalTxt : [255, 255, 255];
      d.setDrawColor(...C.linha); d.setLineWidth(.3); d.rect(M, y, W - 2 * M - final, alt);
      passos.forEach(([rotulo, k], j) => {
        const x = M + j * w, s = comSinal(r.t[m][k], m, k !== 'ant');
        if (j) d.line(x, y, x, y + alt);
        T(rotulo, x + 2.5, y + 8, { t: 8, c: C.apagado }); T(s, x + 2.5, y + 14.5, { t: cabeNaLargura(s, w - 4, 8.5), b: 1 });
      });
      const frase = fraseDe(v);
      d.setFillColor(...((r.cliente ? v > 0 : v < 0) ? C.deve : C.final)); d.rect(x0, y, final, alt, 'F');
      T(frase, x0 + final / 2, y + 8.5, { t: cabeNaLargura(frase, final - 5, 9.5), c: [255, 255, 255], a: 'center' });
      T(val(v, m), x0 + final / 2, y + 16.5, { t: 14, b: 1, c: cor, a: 'center' });
      y += alt + 4;
    }
  } else {
    const linhas = r.moedas.filter(m => r.t[m].fim), alt = 8 + Math.max(1, linhas.length) * 11; y -= 3; cabe(alt - 4);
    caixa(M, y, W - 2 * M, alt, C.faixa, 2);
    if (!linhas.length) T('Conta zerada', M + 6, y + 11, { t: 12, c: [255, 255, 255] });
    linhas.forEach((m, i) => {
      const v = r.t[m].fim, yy = y + 11 + i * 11;
      T(fraseDe(v), M + 6, yy, { t: 12, c: [255, 255, 255] });
      T(val(v, m), W - M - 6, yy + .3, { t: 17, b: 1, c: marca === 'zen' ? C.finalTxt : [255, 255, 255], a: 'right' });
    });
  }
  const pags = d.getNumberOfPages();
  for (let i = 1; i <= pags; i++) { d.setPage(i); T(`${nome}  |  ${periodo}`, M, 290, { t: 7.5, c: C.apagado }); T(`Página ${i} de ${pags}`, W - M, 290, { t: 7.5, c: C.apagado, a: 'right' }); }
  d.setProperties({ title: `${nome} - ${periodo}` });
  return d;
}
const relArquivo = r => `${r.cp.nome.replace(/[\\/:*?"<>|]+/g, '-').trim()} ${dataBR(r.ini).replace(/\//g, '-')} a ${dataBR(r.fim).replace(/\//g, '-')}.pdf`;
// o servidor devolve no máximo 1000 linhas por vez
async function relTudo(consulta) {
  const tudo = [];
  for (let de = 0; ; de += 1000) { const p = await q(consulta().range(de, de + 999)); tudo.push(...p); if (p.length < 1000) return tudo; }
}
async function relDados(cp, ini, fim, comTexto) {
  const lancs = await relTudo(() => sb.from('lancamentos').select('*').in('empresa_id', empresasSaldo()).or(`contraparte_id.eq.${cp.id},contraparte_destino_id.eq.${cp.id}`).order('data').order('id'));
  const ids = [...new Set(lancs.map(l => l.nota_id).filter(Boolean))], notas = new Map();
  if (ids.length) {
    const [ns, vs, itens] = await Promise.all([
      q(sb.from('notas_entrada').select('id,descricao,cambio,moeda,freteiro_id,fornecedor_id').in('id', ids)),
      q(sb.from('lancamentos').select('nota_id,valor').eq('tipo', 'nota_compra').eq('cancelado', false).in('nota_id', ids)),
      cp.tipo === 'freteiro' ? relTudo(() => sb.from('notas_itens').select('id,nota_id,descricao,preco_unit_usd').in('nota_id', ids).order('id')) : [],
    ]);
    ns.forEach(n => notas.set(n.id, { ...n, itens: itens.filter(i => i.nota_id === n.id), total: vs.filter(v => v.nota_id === n.id).reduce((t, v) => t + centavos(v.valor), 0) }));
  }
  const r = relMontar(cp, lancs, notas, ini, fim, comTexto);
  // sem nada depois da data final, o saldo do relatório tem de ser igual ao da tela
  if (!r.depois) {
    const s = await q(sb.from('saldos').select('moeda,saldo').in('empresa_id', empresasSaldo()).eq('contraparte_id', cp.id));
    for (const m of ['BRL', 'USD']) if (centavos(somaSaldo(s.filter(x => x.moeda === m))) !== r.t[m].fim) throw new Error('O saldo do relatório não bateu com o da tela, então não gerei o PDF. Atualize a página e tente de novo.');
  }
  return r;
}
// markup só existe para freteiro; produtos, para cliente
const relOpcoes = () => { const t = cpPor(+$('relCp').value)?.tipo; $('relMarkupOp').hidden = t !== 'freteiro'; $('relProdutosOp').hidden = t !== 'cliente'; };
function renderRelatorio() {
  const sel = $('relCp'), antes = sel.value, grupos = [['freteiro', 'Freteiros'], ['fornecedor', 'Fornecedores'], ['cliente', 'Clientes'], ['', 'Outros']];
  const doGrupo = g => st.contrapartes.filter(c => g ? c.tipo === g : !['freteiro', 'fornecedor', 'cliente'].includes(c.tipo));
  sel.innerHTML = '<option value="">Escolha um nome</option>' + grupos.map(([g, t]) => { const l = doGrupo(g); return l.length ? `<optgroup label="${t}">${l.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</optgroup>` : ''; }).join('');
  sel.value = antes; if (sel.selectedIndex < 0) sel.value = '';
  if (!$('relFim').value) { porData('relFim', hojeISO()); porData('relIni', hojeISO().slice(0, 8) + '01'); }
  relOpcoes();
  $('ccRelatorio').hidden = !cpPor(st.cpSel);
}
$('ccRelatorio').addEventListener('click', () => {
  $('relCp').value = st.cpSel; relOpcoes(); $('relErro').textContent = ''; $('relPronto').hidden = true;
  $('relForm').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('relIni').focus({ preventScroll: true });
});
try { $('relModelo').value = localStorage.getItem('relModelo') === 'dias' ? 'dias' : 'resumo'; } catch { /* sem storage */ }
$('relModelo').addEventListener('change', e => { try { localStorage.setItem('relModelo', e.target.value); } catch { /* sem storage */ } });
$('relForm').addEventListener('input', () => { relOpcoes(); $('relPronto').hidden = true; $('relErro').textContent = ''; });
$('relForm').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = m => { $('relErro').textContent = m; }, cp = cpPor(+$('relCp').value), ini = lerData('relIni'), fim = lerData('relFim');
  erro(''); $('relPronto').hidden = true;
  if (!cp) return erro('Escolha um nome.');
  if (!ini || !fim) return erro('Preencha as duas datas (dd/mm/aaaa).');
  if (ini > fim) return erro('A data de início é depois da data final.');
  const marca = ehZen() ? 'zen' : 'storys', bt = $('relGerar'); bt.disabled = true; bt.textContent = 'Gerando...';
  try {
    const [r, logo] = await Promise.all([relDados(cp, ini, fim, $('relTexto').checked), relLogo(REL_MARCAS[marca].logo, REL_MARCAS[marca].borda), cmpScript('jspdf').then(() => cmpScript('autotable'))]);
    if (!r.ent.length && !r.notas.length && !r.compras.length && !r.outros.length && !r.t.BRL.fim && !r.t.USD.fim) throw new Error(r.esperando ? `${cp.nome} só tem lançamento sem o seu OK até ${dataBR(fim)} (${r.esperando}). Confira no caixa antes.` : `${cp.nome} não tem movimento nem saldo até ${dataBR(fim)}.`);
    const produtos = $('relProdutos').checked;
    if (r.cliente && produtos) {
      try { await relProdutos(r, (n, t) => { bt.textContent = `Buscando produtos ${n}/${t}...`; }); }
      catch (e) { throw new Error(`Não consegui buscar os produtos: ${msgErro(e).replace(/[.\s]+$/, "")}. Tente de novo ou desmarque "Mostrar os produtos".`); }
    }
    const nome = relArquivo(r), url = URL.createObjectURL(relPdf(r, marca, logo, { markup: $('relMarkup').checked, produtos, modelo: $('relModelo').value }).output('blob'));
    if (renderRelatorio.url) URL.revokeObjectURL(renderRelatorio.url);
    renderRelatorio.url = url;
    const a = document.createElement('a'); a.href = url; a.download = nome; document.body.append(a); a.click(); a.remove();
    $('relAbrir').href = url; $('relNomeArq').textContent = nome;
    $('relEspera').textContent = [r.esperando && `${r.esperando} lançamento(s) até ${dataBR(fim)} ainda sem o seu OK ficaram de fora.`, r.semItens && `${r.semItens} compra(s) sem a lista de produtos: a venda não foi encontrada no ${ERP().nome}.`].filter(Boolean).join(' ');
    $('relPronto').hidden = false;
  } catch (err) { erro(msgErro(err)); }
  bt.disabled = false; bt.textContent = 'Gerar PDF';
});

// =====================================================================
// PEDIDOS DE COMPRA (só admin)
// =====================================================================
// Fluxo (cálculos e lançamentos ficam no banco):
//   aberta → confirmar_nota → em_transito → chegadas → receber_nota → recebida → encerrar_nota → encerrada
//   reabrir_nota volta um passo: encerrada → recebida → em_transito
const STATUS_PED = {
  aberta: ['Aberto', 'pend'], em_transito: ['Em trânsito', 'faixa'], recebida: ['Recebido', 'ok'],
  encerrada: ['Encerrado', 'semcom'], cancelada: ['Cancelado', 'canc'],
};
const pillStatus = s => `<span class="pill ${STATUS_PED[s]?.[1] || ''}">${STATUS_PED[s]?.[0] || esc(s)}</span>`;
const num = v => Number(v || 0);
const arred = v => Math.round(v * 100) / 100;
// preço sugerido: arredonda para cima, terminando em 0 ou 5 (igual à função arredondar_preco do banco)
const arredPreco = v => Math.ceil(arred(v) / 5) * 5;
const pctFmt = v => `${String(num(v)).replace('.', ',')}%`;
// mesma regra das funções markup_percentual / preco_sugerido_percentual do banco:
// vale a faixa de maior valor_minimo que o valor atinge (> ou, se inclusivo, =)
const atinge = (v, min, incl) => centavos(v) > centavos(min) || (incl && centavos(v) === centavos(min));
const faixaPara = (lista, v) => lista.filter(f => atinge(v, f.valor_minimo, f.inclusivo)).sort((a, b) => num(b.valor_minimo) - num(a.valor_minimo))[0];
const faixasDo = fret => st.faixasMk.filter(f => f.freteiro_id === fret);
// faixas da categoria; se o freteiro não tem nenhuma nela, usa as de perfume (igual ao banco)
const faixasCat = (fret, cat = 'perfume') => { const fx = faixasDo(fret).filter(f => (f.categoria || 'perfume') === cat); return fx.length || cat === 'perfume' ? fx : faixasCat(fret, 'perfume'); };
const markupDe = (fret, preco, cat) => num(faixaPara(faixasCat(fret, cat), preco)?.percentual);
// fornecedor = freteiro: foi ele que pagou a nota. O que não vier é descontado, não vira dívida (migração 029)
const freteiroPagou = n => !!n?.freteiro_id && n.freteiro_id === n.fornecedor_id;
// item que ficou em 0% sem ninguém escolher: markup automático e a faixa do freteiro não existe (ou foi cadastrada depois)
const faixaItem = (fret, i) => faixaPara(faixasCat(fret, i.categoria || 'perfume'), i.preco_unit_usd);
const semMarkup = (n, itens) => !n?.freteiro_id ? [] : itens.filter(i => !i.markup_manual && !num(i.markup_pct) && num(i.preco_unit_usd) > 0
  && (!faixaItem(n.freteiro_id, i) || num(faixaItem(n.freteiro_id, i).percentual) > 0));
const sugeridoPct = custo => num(faixaPara(st.regrasPreco, custo)?.percentual);
const atrasado = n => n.previsao_chegada && n.previsao_chegada < hojeISO() && ['aberta', 'em_transito'].includes(n.status);

function renderPedidos() { renderPedLista(); renderLogistica(); renderPedForm(); renderNota(); renderFaixas(); }

function renderPedLista() {
  let rows = st.notas;
  if (st.pedFiltro === 'andamento') rows = rows.filter(n => ['aberta', 'em_transito', 'recebida'].includes(n.status));
  else if (st.pedFiltro !== 'todos') rows = rows.filter(n => n.status === st.pedFiltro);
  $('pedLinhas').innerHTML = rows.length ? rows.map(n => {
    const semFalta = ['aberta', 'cancelada'].includes(n.status);
    return `<tr class="${st.notaSel === n.nota_id ? 'sel' : ''}">
      <td class="desc"><button type="button" class="linkcp" data-nota="${n.nota_id}">${esc(n.descricao)}</button><small>${esc(n.fornecedor)} · ${n.freteiro_id ? `frete ${esc(n.freteiro)} · dólar ${esc(paraCampo(n.cambio))}` : 'sem freteiro · em R$'}</small></td>
      <td>${pillStatus(n.status)}</td>
      <td>${dataBR(n.data_compra)}</td>
      <td class="${atrasado(n) ? 'neg' : ''}">${n.previsao_chegada ? dataBR(n.previsao_chegada) : '—'}${atrasado(n) ? '<small style="display:block">atrasado</small>' : ''}</td>
      <td class="v">${num(n.pecas_chegaram)}/${num(n.pecas_nota)}</td>
      <td class="v">${vNota(n.total_nota_usd, n)}</td>
      <td class="v ${!semFalta && num(n.pecas_faltando) ? 'neg' : ''}">${semFalta ? '—' : num(n.pecas_faltando)}</td></tr>`;
  }).join('') : `<tr><td colspan="7" class="vazio">${st.notas.length ? 'Nada nesse filtro.' : 'Nenhum pedido ainda. Clique em "Novo pedido".'}</td></tr>`;
}

function renderLogistica() {
  const vivos = st.notas.filter(n => n.status !== 'cancelada');
  const abertos = vivos.filter(n => n.status === 'aberta');
  const transito = vivos.filter(n => n.status === 'em_transito');
  const atras = vivos.filter(atrasado);
  const faltou = vivos.filter(n => ['recebida', 'encerrada'].includes(n.status) && num(n.pecas_faltando) && n.freteiro_id && !freteiroPagou(n));
  const soma = (l, k) => l.reduce((t, n) => t + num(n[k]), 0);
  let h = `<div class="tl"><span>Abertos (não confirmados)</span><span class="num">${abertos.length}</span></div>
    <div class="tl"><span>Em trânsito</span><span class="num">${transito.length}</span></div>
    <div class="tl sub"><span>Peças a caminho</span><span class="num">${soma(transito, 'pecas_faltando')} · ${[usd(soma(transito.filter(n => n.moeda !== 'BRL'), 'falta_usd')), ...(transito.some(n => n.moeda === 'BRL') ? [brl(soma(transito.filter(n => n.moeda === 'BRL'), 'falta_usd'))] : [])].join(' + ')}</span></div>
    <div class="tl"><span>Previsão vencida</span><span class="num ${atras.length ? 'neg' : ''}">${atras.length}</span></div>`;
  h += atras.map(n => `<div class="tl sub"><span>${esc(n.descricao)}</span><span class="num neg">${dataBR(n.previsao_chegada)}</span></div>`).join('');
  h += `<div class="tl"><span>Faltaram em pedidos recebidos</span><span class="num ${faltou.length ? 'neg' : ''}">${soma(faltou, 'pecas_faltando')} peça(s)</span></div>
    <div class="tl sub"><span>Dívida dos freteiros por falta</span><span class="num">${brl(soma(faltou, 'falta_brl'))}</span></div>`;
  $('pedLogistica').innerHTML = h;
}

// ---------- dados do pedido (novo / editar) ----------
function renderPedForm() {
  $('pedFormPainel').hidden = !st.pedForm;
  if (!st.pedForm) return;
  const editar = st.pedForm === 'editar', travado = editar && st.nota?.status !== 'aberta';
  // confirmado: só o fornecedor ainda troca (o banco passa a compra para a conta do novo — migração 027)
  ['pedFret', 'pedCambio', 'pedSemFret'].forEach(id => $(id).disabled = travado);
  const semFret = $('pedSemFret').checked;
  $('pedFretCampo').hidden = semFret; $('pedCambioCampo').hidden = semFret;
  $('pedFornLabel').textContent = semFret ? 'Fornecedor (paga em R$)' : 'Fornecedor (paga em US$)';
  $('pedFormTitulo').textContent = editar ? `Editando ${st.nota?.descricao || 'pedido'}` : 'Novo pedido';
  $('pedSalvar').textContent = editar ? 'Salvar' : 'Criar pedido';
  $('pedFormAviso').textContent = travado ? 'Pedido já confirmado: freteiro e dólar da compra não mudam mais. Se trocar o fornecedor, o valor da compra passa para a conta do novo.'
    : editar ? 'Ao salvar, o markup dos itens é recalculado pelas faixas do freteiro.'
    : 'Depois de criar, adicione os itens do pedido.';
  renderFretAviso();
  $('pedListaForn').innerHTML = st.contrapartes.filter(c => ['fornecedor', 'freteiro'].includes(c.tipo)).map(c => `<option value="${esc(c.nome)}">`).join('');
  $('pedListaFret').innerHTML = st.contrapartes.filter(c => c.tipo === 'freteiro').map(c => `<option value="${esc(c.nome)}">`).join('');
}
// freteiro escolhido sem faixa de markup: avisa já no formulário
function renderFretAviso() {
  const nome = $('pedFret').value.trim(), c = nome ? cpPorNome(nome) : null;
  const falta = !$('pedSemFret').checked && !!nome && (!c || (c.tipo === 'freteiro' && !faixasDo(c.id).length));
  $('pedFretAviso').hidden = !falta;
  if (!falta) return;
  $('pedFretAviso').innerHTML = c ? `<b>${esc(c.nome)} não tem markup cadastrado.</b> O pedido não confirma sem ele. <button type="button" class="linkcp" data-mk-cad="${c.id}">Cadastrar markup</button>`
    : `<b>${esc(nome)} é freteiro novo.</b> Depois de criar o pedido, cadastre o markup dele em "Freteiros e markup".`;
}
function irCadastrarFaixa(fret) {
  st.faixaFret = fret; st.faixaCat = catPadrao(); renderFaixas();
  if (!$('faixaMin').value) $('faixaMin').value = '0';
  $('faixasPainel').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('faixaPct').focus({ preventScroll: true });
}
$('pedFretAviso').addEventListener('click', e => { const b = e.target.closest('[data-mk-cad]'); if (b) irCadastrarFaixa(+b.dataset.mkCad); });
$('pedFret').addEventListener('input', renderFretAviso);
function abrirPedForm(modo) {
  st.pedForm = modo; $('pedErro').textContent = '';
  const n = modo === 'editar' ? st.nota : null;
  $('pedDesc').value = n?.descricao || '';
  porData('pedData', n?.data_compra || hojeISO());
  $('pedForn').value = n ? (cpPor(n.fornecedor_id)?.nome || '') : '';
  $('pedFret').value = n ? (cpPor(n.freteiro_id)?.nome || '') : '';
  $('pedSemFret').checked = n?.moeda === 'BRL';
  $('pedCambio').value = n && n.moeda !== 'BRL' ? paraCampo(n.cambio) : '';
  porData('pedPrev', n?.previsao_chegada || '');
  $('pedObs').value = n?.observacao || '';
  renderPedForm();
  $('pedFormPainel').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('pedDesc').focus({ preventScroll: true });
}
// Markup é copiado para o item quando ele é gravado. Reenviar o preço com markup nulo
// faz o trigger do banco buscar de novo a faixa do freteiro.
async function recalcularMarkup(notaId) {
  const itens = await q(sb.from('notas_itens').select('id,preco_unit_usd').eq('nota_id', notaId).eq('markup_manual', false));
  for (const i of itens) await q(sb.from('notas_itens').update({ preco_unit_usd: i.preco_unit_usd, markup_pct: null }).eq('id', i.id));
  return itens.length;
}

$('pedNovo').addEventListener('click', () => abrirPedForm('novo'));
$('pedFormFechar').addEventListener('click', () => { st.pedForm = null; renderPedForm(); });
$('pedSemFret').addEventListener('change', renderPedForm);
$('pedForm').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = m => { $('pedErro').textContent = m; };
  erro('');
  const editar = st.pedForm === 'editar', travado = editar && st.nota?.status !== 'aberta';
  const descricao = $('pedDesc').value.trim();
  if (!descricao) return erro('Dê um nome ao pedido (ex.: "Nilda 23/09").');
  const dataCompra = $('pedData').value.trim() ? lerData('pedData') : hojeISO();
  const previsao = $('pedPrev').value.trim() ? lerData('pedPrev') : null;
  if (!dataCompra) return erro('Data da compra inválida. Use dia/mês/ano.');
  if ($('pedPrev').value.trim() && !previsao) return erro('Previsão de chegada inválida. Use dia/mês/ano.');
  const dados = { descricao, data_compra: dataCompra, previsao_chegada: previsao, observacao: $('pedObs').value.trim() || null };
  if (!travado) {
    const semFret = $('pedSemFret').checked;
    const forn = $('pedForn').value.trim(), fret = $('pedFret').value.trim(), cambio = semFret ? 1 : parseValor($('pedCambio').value);
    if (!forn) return erro('Escolha o fornecedor.');
    if (!semFret && !fret) return erro('Escolha o freteiro (ou marque "Sem freteiro").');
    if (!(cambio > 0)) return erro('Informe o dólar da compra.');
    dados.cambio = cambio; dados.moeda = semFret ? 'BRL' : 'USD';
  }
  const nomeForn = $('pedForn').value.trim();
  if (travado) {
    if (!nomeForn) return erro('Escolha o fornecedor.');
    const novo = cpPorNome(nomeForn), antigo = cpPor(st.nota.fornecedor_id)?.nome || '?';
    if (novo?.id !== st.nota.fornecedor_id) {
      const compras = st.notaLanc.filter(l => l.tipo === 'nota_compra' && !l.cancelado);   // pode ter itens fora da nota
      const valor = compras.length ? moedaFmt(compras.reduce((t, l) => t + num(l.valor), 0), compras[0].moeda) : 'O valor da compra';
      if (!confirm(`Trocar o fornecedor de ${antigo} para ${novo?.nome || nomeForn + ' (cadastro novo)'}?\n\n${valor} volta para a conta de ${antigo} e sai da conta de ${novo?.nome || nomeForn}.\n\nSe a compra já foi enviada ao ${ERP().nome}, troque o fornecedor lá também.`)) return;
    }
  }
  $('pedSalvar').disabled = true;
  try {
    if (travado) dados.fornecedor_id = await garantirCp(nomeForn, 'fornecedor');
    if (!travado) {
      dados.fornecedor_id = await garantirCp($('pedForn').value, 'fornecedor');
      dados.freteiro_id = $('pedSemFret').checked ? null : await garantirCp($('pedFret').value, 'freteiro');
    }
    if (editar) {
      await q(sb.from('notas_entrada').update(dados).eq('id', st.nota.id));
      if (!travado) await recalcularMarkup(st.nota.id);
      toast('Pedido atualizado.');
    } else {
      const novo = await q(sb.from('notas_entrada').insert({ ...dados, empresa_id: EMPRESA, criado_por: st.user.id }).select('id').single());
      st.notaSel = novo.id;
      toast('Pedido criado. Agora adicione os itens.');
    }
    st.pedForm = null; limparItem();
    await mostrar();
    $('notaPainel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!editar) $('itemDesc').focus({ preventScroll: true });
  } catch (err) { erro(msgErro(err)); }
  $('pedSalvar').disabled = false;
});

// ---------- pedido aberto na tela ----------
function renderNota() {
  const n = st.nota;
  ['notaPainel', 'notaMovPainel', 'notaResumoPainel'].forEach(id => $(id).hidden = !n);
  renderBlingEst(); renderMkPrevia();
  if (!n) return;
  const aberta = n.status === 'aberta', chegando = ['em_transito', 'recebida'].includes(n.status);
  const r = st.notas.find(x => x.nota_id === n.id) || {};
  const forn = cpPor(n.fornecedor_id)?.nome || '?', fret = n.freteiro_id ? (cpPor(n.freteiro_id)?.nome || '?') : null;
  const M = simNota(n);
  $('itemPrecoLabel').textContent = `Preço unit. (${M})`;
  $('impThUnit').textContent = `Unit. ${M}`; $('impThTotal').textContent = `Total ${M}`;
  $('impTotalLabel').textContent = `Total da nota (${M})`;

  $('notaTitulo').innerHTML = `${esc(n.descricao)} ${pillStatus(n.status)}`;
  $('notaEditar').hidden = ['encerrada', 'cancelada'].includes(n.status);
  $('notaInfo').innerHTML = [
    ['Fornecedor', forn], ...(freteiroPagou(n) ? [['Quem pagou', `${fret} (o próprio freteiro)`]] : []), ...(fret ? [['Freteiro', fret], ['Dólar da compra', brl(n.cambio)]] : [['Freteiro', 'sem freteiro (compra em R$)']]),
    ['Compra', dataBR(n.data_compra)], ['Previsão', n.previsao_chegada ? dataBR(n.previsao_chegada) : '—'],
    ...(n.recebida_em ? [['Conferido em', new Date(n.recebida_em).toLocaleDateString('pt-BR')]] : []),
    ...(n.observacao ? [['Observação', n.observacao]] : []),
  ].map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('');

  // itens
  $('itemForm').hidden = !aberta;
  $('impBox').hidden = !aberta;
  $('bipeBarra').hidden = !chegando;
  if (st.extraNota && (!chegando || st.extraNota !== n.id)) fecharExtra();
  $('extraForm').hidden = st.extraNota !== n.id;
  if (st.extraNota === n.id) renderExtra();
  $('itemTitulo').textContent = st.itemEditando ? `Corrigindo item #${st.itemEditando}` : 'Item';
  $('itemSalvar').textContent = st.itemEditando ? 'Salvar correção' : 'Adicionar item';
  $('itemDescartar').hidden = !st.itemEditando;
  atualizarItemPrev();
  $('chegadaBarra').hidden = !chegando;
  if (!$('chegadaData').value) porData('chegadaData', hojeISO());

  if (aberta) {
    $('itensCab').innerHTML = `<tr><th>Item</th><th class="v">Qtd</th><th class="v">Unit. ${M}</th><th class="v">Markup</th><th class="v">Custo R$</th><th class="v">Sugerido R$</th><th class="v">Total ${M}</th><th></th></tr>`;
    $('itensLinhas').innerHTML = st.itens.length ? st.itens.map(i => `<tr class="${st.itemEditando === i.item_id ? 'sel' : ''}">
        <td class="desc">${esc(i.descricao)}<small>${CATEGORIAS[i.categoria] || ''}${i.markup_manual ? ' · markup manual' : ''}</small></td><td class="v">${i.qtd_nota}</td><td class="v">${vNota(i.preco_unit_usd, n)}</td>
        <td class="v">${pctFmt(i.markup_pct)}</td><td class="v">${brl(i.preco_markup_brl)}</td><td class="v">${brl(i.preco_sugerido_brl)}</td>
        <td class="v">${vNota(i.total_nota_usd, n)}</td>
        <td class="acts"><button type="button" data-item-edit="${i.item_id}">Corrigir</button><button type="button" data-item-del="${i.item_id}">Remover</button></td></tr>`).join('')
      : `<tr><td colspan="8" class="vazio">Nenhum item ainda. Use o formulário acima.</td></tr>`;
  } else {
    $('itensCab').innerHTML = `<tr><th>Item</th><th class="v">Qtd</th><th class="v">Chegou</th><th class="v">Falta</th><th class="v">Comissão R$</th><th>Código de barras</th>${chegando ? '<th>Chegou agora</th>' : ''}</tr>`;
    $('itensLinhas').innerHTML = st.itens.map(i => {
      const sub = [CATEGORIAS[i.categoria] || '', vNota(i.preco_unit_usd, n), fret ? 'markup ' + pctFmt(i.markup_pct) : '',
        'custo ' + brl(i.preco_markup_brl), 'sugerido ' + brl(i.preco_sugerido_brl), 'total ' + vNota(i.total_nota_usd, n)].filter(Boolean).map(esc).join(' · ');
      return `<tr>
        <td class="desc">${esc(i.descricao)}${i.extra ? ' <span class="pill pend">fora da nota</span>' : ''}<small>${sub}</small></td>
        <td class="v">${i.qtd_nota}</td><td class="v">${i.qtd_chegou}</td><td class="v ${i.qtd_falta ? 'neg' : ''}">${i.qtd_falta}</td>
        <td class="v">${brl(i.comissao_brl)}</td>
        <td>${chegando ? `<input class="cod-barras" data-item="${i.item_id}" value="${esc(i.codigo_barras || '')}" inputmode="numeric" placeholder="EAN" autocomplete="off" aria-label="Código de barras: ${esc(i.descricao)}">`
          : `<span class="num">${esc(i.codigo_barras || '—')}</span>`}</td>
        ${chegando ? `<td>${i.qtd_falta ? `<input class="qtd-chegada" data-item="${i.item_id}" data-max="${i.qtd_falta}" inputmode="numeric" placeholder="0" aria-label="Chegou agora: ${esc(i.descricao)}">` : '<span class="pill ok">completo</span>'}</td>` : ''}</tr>`;
    }).join('');
  }

  // fluxo
  const totalUSD = num(r.total_nota_usd), faltaUSD = num(r.falta_usd);
  let f = '';
  const semMk = semMarkup(n, st.itens), semFx = semMk.filter(i => !faixaItem(n.freteiro_id, i));
  const btnCad = `<button type="button" class="btn prim" data-mk-cad="${n.freteiro_id}">Cadastrar markup de ${esc(fret)}</button>`;
  const btnMk = fret && chegando ? `<button type="button" class="btn" id="notaMarkup">Corrigir markup</button>` : '';
  const avisoMk = !semMk.length || !(aberta || chegando) ? '' : `<div class="alerta" role="alert"><b>${semMk.length} item(ns) sem o markup de ${esc(fret)} (0%).</b>
      ${semFx.length ? `${esc(fret)} não tem faixa para ${semFx.length === semMk.length ? 'eles' : `${semFx.length} deles`}. Cadastre a faixa${aberta ? ' (ou digite 0 no markup do item, se for 0% mesmo)' : ''}.`
        : aberta ? 'A faixa já está cadastrada: recalcule antes de confirmar.' : 'A faixa já está cadastrada: use "Corrigir markup".'}
      ${chegando ? `Custo, preço sugerido e comissão estão baixos: corrija antes de enviar ao ${ERP().nome}.` : ''}
      <div class="acoes-form">${semFx.length ? btnCad : aberta ? '<button type="button" class="btn prim" id="notaRecalc">Recalcular markup</button>' : ''}</div></div>`;
  if (aberta) {
    f = `<p>Confirmar tira ${vNota(totalUSD, n)} do crédito em ${fret ? 'dólar' : 'reais'} com ${esc(forn)} (hoje ${vNota(st.saldoFornUSD, n)}, depois ${vNota(num(st.saldoFornUSD) - totalUSD, n)}). Depois de confirmado, itens e preços não mudam mais.</p>
      <div class="acoes-form"><button type="button" class="btn prim" id="notaConfirmar" ${st.itens.length && !semMk.length ? '' : 'disabled'}>Confirmar pedido</button>
      <button type="button" class="btn perigo" id="notaCancelar">Cancelar pedido</button></div>`;
  } else if (n.status === 'em_transito') {
    f = `<p>Registre as chegadas acima (pode ser em partes). Quando terminar a conferência, finalize: ${num(r.pecas_faltando) ? (freteiroPagou(n) ? `as ${num(r.pecas_faltando)} peça(s) que não vieram (${vNota(faltaUSD, n)}) são descontadas do que ${esc(fret)} pagou e não viram dívida` : fret ? `as ${num(r.pecas_faltando)} peça(s) que faltam viram dívida de ${esc(fret)} de ${brl(arred(faltaUSD * num(n.cambio)))}` : `as ${num(r.pecas_faltando)} peça(s) que faltam ficam só anotadas (pedido sem freteiro, não vira dívida)`) : 'não falta nenhuma peça'}.</p>
      <div class="acoes-form"><button type="button" class="btn prim" id="notaReceber">Finalizar conferência</button>${btnMk}</div>`;
  } else if (n.status === 'recebida') {
    f = `<p>${num(r.pecas_faltando) ? `Faltam ${num(r.pecas_faltando)} peça(s). Se chegarem, registre acima${freteiroPagou(n) ? `: o valor volta para a conta de ${esc(fret)}` : fret ? `: a dívida de ${esc(fret)} baixa sozinha` : ''}.` : 'Tudo chegou.'} Encerre quando não esperar mais nada.</p>
      <div class="acoes-form"><button type="button" class="btn prim" id="notaEncerrar">Encerrar pedido</button>
      <button type="button" class="btn" id="notaDesfazer">Desfazer conferência</button>${btnMk}</div>`;
  } else if (n.status === 'encerrada') {
    f = `<p>Pedido encerrado${n.encerrada_em ? ` em ${new Date(n.encerrada_em).toLocaleDateString('pt-BR')}` : ''}${num(r.pecas_faltando) ? `; ${num(r.pecas_faltando)} peça(s) ${fret && !freteiroPagou(n) ? `ficaram como dívida de ${esc(fret)}` : 'não chegaram'}` : ''}.</p>
      <div class="acoes-form"><button type="button" class="btn" id="notaReabrir">Reabrir pedido</button></div>`;
  } else f = '<p>Pedido cancelado.</p>';
  $('notaFluxo').innerHTML = avisoMk + f;
  renderMkPrevia();

  // resumo
  const cambio = num(n.cambio);
  const custoTotal = st.itens.reduce((t, i) => t + num(i.preco_markup_brl) * i.qtd_nota, 0);
  const comPrevista = st.itens.reduce((t, i) => t + num(i.total_nota_usd) * num(i.markup_pct) / 100 * cambio, 0);
  $('notaResumo').innerHTML = `
    <div class="tl total" style="border-top:0;margin-top:0;padding-top:6px"><span>Total do pedido</span><span class="num">${vNota(totalUSD, n)}</span></div>
    ${fret ? `<div class="tl sub"><span>Em reais (dólar da compra)</span><span class="num">${brl(arred(totalUSD * cambio))}</span></div>` : ''}
    <div class="tl sub"><span>Custo com markup</span><span class="num">${brl(custoTotal)}</span></div>
    <div class="tl"><span>Peças</span><span class="num">${num(r.pecas_chegaram)} de ${num(r.pecas_nota)}</span></div>
    ${fret ? `<div class="tl"><span>Comissão de ${esc(fret)}</span><span class="num">${brl(aberta ? comPrevista : r.comissao_brl)}</span></div>
    <div class="tl sub"><span>${aberta ? 'prevista, se tudo chegar' : `prevista total ${brl(comPrevista)}`}</span><span></span></div>` : ''}
    ${aberta ? '' : `<div class="tl"><span>Faltando</span><span class="num ${num(r.pecas_faltando) ? 'neg' : ''}">${num(r.pecas_faltando)} · ${freteiroPagou(n) ? vNota(r.falta_usd, n) : brl(r.falta_brl)}</span></div>`}
    <div class="tl"><span>Crédito ${M} com ${esc(forn)}</span><span class="num ${centavos(st.saldoFornUSD) < 0 ? 'neg' : ''}">${vNota(st.saldoFornUSD, n)}</span></div>`;


  // movimento: chegadas + lançamentos gerados pelo pedido
  const itemNome = id => st.itens.find(i => i.item_id === id)?.descricao || '?';
  const cpNome = id => cpPor(id)?.nome || '?';
  const mov = [
    ...st.chegadas.map(c => ({ data: c.data, em: c.criado_em, html: `<span><span class="acao">Chegada</span> · ${c.quantidade} × ${esc(itemNome(c.item_id))}</span><span class="det">${esc(nomeUsuario(c.criado_por))}</span>` })),
    ...st.notaLanc.map(l => ({ data: l.data, em: l.criado_em, html: `<span class="${l.cancelado ? 'riscado' : ''}"><span class="acao">${esc(l.tipo === 'mercadoria_faltante' && l.moeda !== 'BRL' ? 'Não veio (descontado da compra)' : st.tipos[l.tipo] || l.tipo)}</span> · ${esc(cpNome(l.contraparte_id))}</span>
        <span class="det">${l.efeito_saldo < 0 ? '−' : '+'}${moedaFmt(l.valor, l.moeda)} no saldo de ${esc(cpNome(l.contraparte_id))}${l.descricao ? ' · ' + esc(l.descricao) : ''}${l.cancelado ? ' · cancelado' : ''}</span>` })),
  ].sort((a, b) => (b.data + b.em).localeCompare(a.data + a.em));
  $('notaMov').innerHTML = mov.length ? mov.map(m => `<li><time>${dataBR(m.data)}</time>${m.html}</li>`).join('')
    : `<li><span class="det">Nada ainda. ${aberta ? 'Ao confirmar, o custo sai do crédito do fornecedor.' : ''}</span></li>`;
}

function atualizarItemPrev() {
  const n = st.nota; if (!n) return;
  const preco = parseValor($('itemPreco').value), qtd = parseInt($('itemQtd').value, 10);
  if (!(preco >= 0) || $('itemPreco').value.trim() === '') { $('itemPrev').textContent = !n.freteiro_id || faixasDo(n.freteiro_id).length ? '' : `${cpPor(n.freteiro_id)?.nome || 'Freteiro'} não tem faixas de markup (fica 0%). Cadastre ao lado.`; return; }
  const mkTxt = $('itemMk').value.trim(), mkMan = mkTxt === '' ? null : parseValor(mkTxt);
  const m = mkMan ?? (n.freteiro_id ? markupDe(n.freteiro_id, preco, $('itemCat').value) : 0), custo = arred(preco * (1 + m / 100) * num(n.cambio));
  const sug = arredPreco(custo * (1 + sugeridoPct(custo) / 100));
  $('itemPrev').textContent = `Markup ${pctFmt(m)}${mkMan != null ? ' (manual)' : ''} · custo ${brl(custo)} por peça · sugerido ${brl(sug)}${qtd > 0 ? ` · total ${vNota(preco * qtd, n)}` : ''}`;
}
function limparItem() { ['itemDesc', 'itemPreco', 'itemQtd', 'itemMk'].forEach(id => $(id).value = ''); $('itemErro').textContent = ''; st.itemEditando = null; }

$('pedFiltros').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; st.pedFiltro = b.dataset.f;
  [...$('pedFiltros').children].forEach(x => x.setAttribute('aria-pressed', x === b)); renderPedLista();
});
$('pedLinhas').addEventListener('click', async e => {
  const b = e.target.closest('[data-nota]'); if (!b) return;
  st.notaSel = +b.dataset.nota; st.pedForm = null; limparItem(); limparImp(); $('chegadaErro').textContent = '';
  $('bipeMsg').textContent = 'Cada bipe soma 1 peça no item daquele código.';
  await mostrar(); $('notaPainel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('notaFechar').addEventListener('click', () => { st.notaSel = null; st.nota = null; st.pedForm = null; limparItem(); limparImp(); renderPedidos(); });
$('notaEditar').addEventListener('click', () => abrirPedForm('editar'));
$('itemPreco').addEventListener('input', atualizarItemPrev);
$('itemQtd').addEventListener('input', atualizarItemPrev);
$('itemDescartar').addEventListener('click', () => { limparItem(); renderNota(); });

$('itemForm').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = m => { $('itemErro').textContent = m; };
  erro('');
  const descricao = $('itemDesc').value.trim(), preco = parseValor($('itemPreco').value), qtd = parseInt($('itemQtd').value, 10);
  if (!descricao) return erro('Escreva o nome do item.');
  if (!(preco >= 0)) return erro('Informe o preço unitário em dólar.');
  if (!(qtd > 0)) return erro('Informe a quantidade.');
  const mkTxt = $('itemMk').value.trim(), mkMan = mkTxt === '' ? null : parseValor(mkTxt);
  if (mkTxt !== '' && !(mkMan >= 0)) return erro('Markup inválido. Deixe vazio para usar o do freteiro.');
  // markup vazio = automático (o banco busca a faixa do freteiro para a categoria)
  const campos = { descricao, preco_unit_usd: preco, qtd_nota: qtd, categoria: $('itemCat').value,
    markup_pct: mkMan, markup_manual: mkMan != null };
  $('itemSalvar').disabled = true;
  try {
    if (st.itemEditando) {
      await q(sb.from('notas_itens').update(campos).eq('id', st.itemEditando));
      toast('Item corrigido.');
    } else {
      await q(sb.from('notas_itens').insert({ nota_id: st.nota.id, ...campos }));
    }
    limparItem(); await mostrar(); $('itemDesc').focus();
  } catch (err) { erro(msgErro(err)); }
  $('itemSalvar').disabled = false;
});

$('itensLinhas').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.itemEdit) {
    const i = st.itens.find(x => x.item_id === +b.dataset.itemEdit); if (!i) return;
    st.itemEditando = i.item_id;
    $('itemDesc').value = i.descricao; $('itemPreco').value = paraCampo(i.preco_unit_usd); $('itemQtd').value = i.qtd_nota;
    $('itemCat').value = catsDaLoja().includes(i.categoria) ? i.categoria : catPadrao(); $('itemMk').value = i.markup_manual ? paraCampo(i.markup_pct) : '';
    renderNota(); $('itemForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); $('itemPreco').focus({ preventScroll: true });
  }
  if (b.dataset.itemDel) {
    const i = st.itens.find(x => x.item_id === +b.dataset.itemDel); if (!i) return;
    if (!confirm(`Remover "${i.descricao}" do pedido?`)) return;
    try { await q(sb.from('notas_itens').delete().eq('id', i.item_id)); if (st.itemEditando === i.item_id) limparItem(); toast('Item removido.'); await mostrar(); }
    catch (err) { toast(msgErro(err)); }
  }
});

// chegadas
$('chegadaTudo').addEventListener('click', () => {
  document.querySelectorAll('#itensLinhas .qtd-chegada').forEach(inp => inp.value = inp.dataset.max);
});
// ---------- Bling fase 3: chegadas → entrada no estoque do Bling ----------
// Corrigir markup de pedido já confirmado (migração 028): o banco devolve a prévia e, no OK, grava a mesma conta.
async function abrirMkPrevia(b) {
  const id = st.nota.id;
  if (b) b.disabled = true;
  try {
    const previa = await q(sb.rpc('corrigir_markup_nota', { p_nota: id, p_gravar: false }));
    if (st.nota?.id === id) { st.mkPrevia = { nota_id: id, ...previa }; renderMkPrevia(); $('mkPainel').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  } catch (err) { toast(msgErro(err)); }
  if (b) b.disabled = false;
}
function renderMkPrevia() {
  const p = st.mkPrevia, n = st.nota;
  if (p && p.nota_id !== n?.id) st.mkPrevia = null;
  $('mkPainel').hidden = !st.mkPrevia;
  if (!st.mkPrevia) return;
  const fret = cpPor(n.freteiro_id)?.nome || '?', muda = (a, b, fmt) => `${fmt(a)} <span aria-label="passa para">→</span> <b>${fmt(b)}</b>`;
  $('mkErro').textContent = '';
  $('mkLinhas').innerHTML = p.itens.length ? p.itens.map(i => `<tr><td class="desc">${esc(i.descricao)}</td><td class="v">${muda(i.de, i.para, pctFmt)}</td>
      <td class="v">${muda(i.custo_de, i.custo_para, brl)}</td><td class="v">${muda(i.sugerido_de, i.sugerido_para, brl)}</td></tr>`).join('')
    : '<tr><td colspan="4" class="vazio">Nada a corrigir: os itens já seguem as faixas atuais do freteiro.</td></tr>';
  const dif = arred(num(p.comissao_para) - num(p.comissao_de));
  $('mkResumo').innerHTML = [
    p.itens.length ? `Comissão de ${esc(fret)} (só do que já chegou): ${muda(p.comissao_de, p.comissao_para, brl)}${dif ? `. O saldo dele muda ${brl(Math.abs(dif))} ${dif > 0 ? 'a pagar a mais' : 'a pagar a menos'}` : ''}.` : '',
    'Compra, chegadas, dívida por falta e markup digitado à mão não mudam.',
    p.sem_faixa.length ? `<b class="neg">${p.sem_faixa.length} item(ns) sem faixa de ${esc(fret)}: ${p.sem_faixa.slice(0, 3).map(esc).join(', ')}${p.sem_faixa.length > 3 ? '…' : ''}. Cadastre a faixa e abra de novo.</b>` : '',
    p.enviados.length ? `<b class="neg">Já enviado(s) ao ${ERP().nome} com o custo antigo: ${p.enviados.map(esc).join(', ')}. Acerte custo, preço e conta a pagar lá à mão.</b>` : '',
  ].filter(Boolean).map(x => `<p>${x}</p>`).join('');
  $('mkGravar').disabled = !p.itens.length || p.sem_faixa.length > 0;
}
$('mkFechar').addEventListener('click', () => { st.mkPrevia = null; renderMkPrevia(); });
$('mkGravar').addEventListener('click', async () => {
  const p = st.mkPrevia; if (!p || p.nota_id !== st.nota?.id) return;
  if (!confirm(`Corrigir o markup de ${p.itens.length} item(ns) de ${st.nota.descricao}?\n\nComissão de ${cpPor(st.nota.freteiro_id)?.nome}: ${brl(p.comissao_de)} passa para ${brl(p.comissao_para)}.`)) return;
  $('mkGravar').disabled = true;
  try {
    await q(sb.rpc('corrigir_markup_nota', { p_nota: p.nota_id, p_gravar: true }));
    st.mkPrevia = null; st.blingEst = null;   // revisão de envio aberta estava com o custo antigo
    toast('Markup corrigido.'); await mostrar();
  } catch (err) { $('mkErro').textContent = msgErro(err); $('mkGravar').disabled = false; }
});

// Revisão antes de enviar: produto achado no Bling (código de barras/SKU) ou criado; preço de venda
// no Bling vira o sugerido do app; custo = custo R$ com markup.
function renderBlingEst() {
  const n = st.nota;
  const mostra = !!n && !['aberta', 'cancelada'].includes(n.status);
  $('blingEstPainel').hidden = !mostra;
  if (!mostra) return;
  queueMicrotask(() => trocaNomeErp('blingEstPainel'));
  const pend = st.chegadas.filter(c => !st.blingEnviadas?.has(c.id));
  const pecas = pend.reduce((t, c) => t + c.quantidade, 0), itens = new Set(pend.map(c => c.item_id)).size;
  const est = st.blingEst && st.blingEst.nota_id === n.id ? st.blingEst : null;
  $('blingEstPreparar').disabled = !pend.length;
  $('blingEstPreparar').textContent = est ? 'Buscar de novo' : 'Preparar envio';
  $('blingEstAviso').innerHTML = !st.chegadas.length ? 'Nenhuma chegada registrada ainda. Cada chegada pode ser enviada ao estoque do Bling.'
    : pend.length ? `<b>${pecas} peça(s) de ${itens} item(ns)</b> chegaram e ainda não estão no estoque do Bling. Clique em <b>Preparar envio</b> para revisar.`
    : 'Todas as chegadas deste pedido já estão no estoque do Bling.';
  // itens que ficaram de fora de um envio anterior: nome e motivo, até serem resolvidos
  const idsPend = [...new Set(pend.map(c => c.item_id))];
  const motivo = id => st.erpErros?.find(x => x.item_id === id && x.etapa !== 'preco')?.erro;
  const houveEnvio = st.chegadas.some(c => st.blingEnviadas?.has(c.id));
  const fora = idsPend.filter(id => houveEnvio || motivo(id));
  if (fora.length) $('blingEstAviso').insertAdjacentHTML('beforeend', `<div class="alerta" style="margin:8px 0 0"><b>${fora.length} item(ns) ainda fora do Bling:</b><br>${fora.map(id =>
    esc(st.itens.find(i => i.item_id === id)?.descricao || '?') + (motivo(id) ? ` <small>(${esc(motivo(id))})</small>` : '')).join('<br>')}<br>Se você já lançou algum à mão lá, marque-o em "Preparar envio" e use "Já lancei à mão" para não duplicar o estoque.</div>`);
  if (st.erpMsgs?.nota_id === n.id) $('blingEstAviso').insertAdjacentHTML('beforeend', `<div class="erro" style="margin-top:6px">${st.erpMsgs.msgs.map(esc).join('<br>')}</div>`);
  $('blingEstRevisao').hidden = !est || !est.itens.length;
  if (!est || !est.itens.length) return;
  $('blingEstDeposito').innerHTML = est.depositos.map(d => `<option value="${d.id}" ${d.id === est.deposito ? 'selected' : ''}>${esc(d.descricao)}${d.padrao ? ' (padrão)' : ''}</option>`).join('');
  $('blingEstLinhas').innerHTML = est.itens.map((it, k) => {
    const b = it.bling;
    const prod = b
      ? `<span class="pill ok">achado</span> ${esc(b.nome)}<small style="display:block;color:var(--muted)">SKU ${esc(b.codigo || '—')}${b.situacao === 'I' ? ' · inativo no Bling' : ''}</small>`
      : `<span class="pill pend">novo</span> será criado no Bling`;
    const precoAtual = b ? `<small style="display:block;color:var(--muted)">hoje ${brl(b.preco)}</small>` : '';
    return `<tr>
      <td class="desc"><label style="display:flex;gap:6px;align-items:flex-start"><input type="checkbox" data-k="${k}" data-campo="enviar" ${it.enviar ? 'checked' : ''} aria-label="Enviar este item">
        <span>${esc(it.descricao)}<small>chegada ${[...new Set(it.chegadas)].map(dataBR).join(', ')}${it.codigo_barras ? ' · EAN ' + esc(it.codigo_barras) : ''}</small></span></label></td>
      <td class="v">${it.quantidade}</td><td class="v">${brl(it.custo)}</td><td class="v">${brl(it.preco)}${precoAtual}</td>
      <td>${prod}<input data-k="${k}" data-campo="sku" value="${esc(it.skuDigitado ?? it.sku)}" placeholder="SKU no Bling" autocomplete="off" aria-label="SKU no Bling: ${esc(it.descricao)}" style="margin-top:4px;max-width:180px"></td></tr>`;
  }).join('');
  const marcados = est.itens.filter(it => it.enviar);
  $('blingEstEnviar').disabled = !marcados.length || !est.deposito;
  $('blingEstMarcar').disabled = !marcados.length;
  $('blingEstEnviar').textContent = marcados.length ? `Enviar ${marcados.length} item(ns) ao Bling · ${marcados.reduce((t, it) => t + it.quantidade, 0)} peça(s)` : 'Enviar ao Bling';
}
$('blingEstPreparar').addEventListener('click', async () => {
  const b = $('blingEstPreparar'); b.disabled = true; b.textContent = 'Buscando no Bling…'; $('blingEstErro').textContent = '';
  try {
    // SKU digitado à mão: busca esse código no Bling (se não existir, o produto é criado com ele)
    const antes = st.blingEst?.nota_id === st.notaSel ? st.blingEst.itens : [];
    const skus = {};
    antes.forEach(it => { if (it.skuDigitado !== undefined && it.skuDigitado.trim() && it.skuDigitado.trim() !== it.sku) skus[it.item_id] = it.skuDigitado.trim(); });
    const res = await chamarBling({ acao: 'compras_preparar', nota_id: st.notaSel, skus });
    const dep = res.depositos.find(d => d.padrao) || res.depositos[0];
    st.blingEst = { nota_id: st.notaSel, depositos: res.depositos, deposito: st.blingEst?.deposito || dep?.id || null,
      itens: res.itens.map(it => ({ ...it, enviar: true })) };
    if (!res.itens.length) toast('Nada para enviar: as chegadas já estão no Bling.');
  } catch (err) { toast(msgErro(err)); }
  renderBlingEst();
});
$('blingEstDeposito').addEventListener('change', e => { if (st.blingEst) st.blingEst.deposito = +e.target.value; });
$('blingEstLinhas').addEventListener('change', e => {
  const el = e.target, it = st.blingEst?.itens[+el.dataset.k]; if (!it) return;
  if (el.dataset.campo === 'enviar') { it.enviar = el.checked; renderBlingEst(); }
  if (el.dataset.campo === 'sku') {
    it.skuDigitado = el.value;
    if (el.value.trim() !== it.sku) toast('SKU alterado: clique em "Buscar de novo" para procurar esse código no Bling antes de enviar.');
  }
});
$('blingEstEnviar').addEventListener('click', async () => {
  const est = st.blingEst; if (!est) return;
  const mudouSku = est.itens.find(it => it.enviar && it.skuDigitado !== undefined && it.skuDigitado.trim() !== it.sku);
  if (mudouSku) return $('blingEstErro').textContent = `O SKU de "${mudouSku.descricao}" foi alterado: clique em "Buscar de novo" antes de enviar.`;
  const vao = est.itens.filter(it => it.enviar);
  const novos = vao.filter(it => !it.bling).length;
  const dep = est.depositos.find(d => d.id === est.deposito)?.descricao || '';
  if (!confirm(erpTxt(`Enviar ao estoque do Bling (depósito ${dep}):\n\n`) +
    `• ${vao.length} item(ns), ${vao.reduce((t, it) => t + it.quantidade, 0)} peça(s) entrando no estoque\n` +
    (novos ? erpTxt(`• ${novos} produto(s) novo(s) criado(s) no Bling\n`) : '') +
    (ehStorys() ? `• um PEDIDO DE COMPRA (Em aberto, fornecedor "compra") é criado no Bling com todos esses itens\n• o estoque e as contas a pagar são lançados pelo pedido de compra\n• preço de venda no Bling = preço sugerido do app\n\nO app não desfaz isso no Bling.`
      : `• UMA compra só, com todos esses itens\n• custo = custo com markup; preços das tabelas (Varejo, Atacado...) recalculados pelo % de cada tabela, arredondados para o próximo real\n• a Compra entra "Confirmada" (gera a conta a pagar lá)\n\nO app não desfaz isso no GestãoClick.`))) return;
  const b = $('blingEstEnviar'); b.disabled = true; $('blingEstErro').textContent = '';
  const tot = { enviados: 0, criados: 0, avisos: [], erros: [], pedidos: [] };
  // Bling: tudo numa chamada só = UM pedido de compra.
  if (!ehStorys()) await enviarGestaoClick(est, vao, tot, b);
  else {
    b.textContent = 'Criando o pedido de compra no Bling…';
    try {
      const r = await chamarBling({ acao: 'compras_enviar', nota_id: est.nota_id, deposito_id: est.deposito,
        itens: vao.map(it => ({ item_id: it.item_id, bling_produto_id: it.bling?.id || null, sku: it.sku })) });
      tot.enviados += r.enviados; tot.criados += r.criados; tot.avisos.push(...r.avisos); tot.erros.push(...r.erros);
      if (r.pedido) tot.pedidos.push(r.pedido.numero || r.pedido.id);
    } catch (err) { tot.erros.push(msgErro(err)); }
  }
  st.blingEst = null;
  // fica na tela até o próximo envio (antes sumia ao atualizar)
  const msgs = [...tot.erros, ...tot.avisos];
  st.erpMsgs = msgs.length ? { nota_id: est.nota_id, msgs } : null;
  await mostrar();
  toast(`${tot.pedidos.length ? `Pedido de compra ${tot.pedidos.join(', ')} criado no Bling. ` : ''}${tot.enviados} item(ns) no estoque do Bling${tot.criados ? `, ${tot.criados} produto(s) criado(s)` : ''}.${tot.erros.length ? ` ${tot.erros.length} com erro.` : ''}`);
});

// GestãoClick em duas etapas: 1) produtos, em lotes; 2) uma compra só, com tudo.
// Se algum produto falhar, nenhuma compra nasce sem a pessoa decidir.
async function enviarGestaoClick(est, vao, tot, b) {
  const falhas = [], prontos = new Set(), lote = 8;
  for (let k = 0; k < vao.length; k += lote) {
    b.textContent = `Produtos: ${Math.min(k + lote, vao.length)} de ${vao.length}…`;
    try {
      const r = await chamarBling({ acao: 'compras_produtos', nota_id: est.nota_id,
        itens: vao.slice(k, k + lote).map(it => ({ item_id: it.item_id, bling_produto_id: it.bling?.id || null, sku: it.sku })) });
      r.prontos.forEach(id => prontos.add(id)); falhas.push(...r.falhas); tot.criados += r.criados; tot.avisos.push(...r.avisos);
    } catch (err) { tot.erros.push(`${msgErro(err)} Nenhuma compra foi criada.`); return; }
  }
  tot.erros.push(...falhas.map(f => `${f.descricao}: ${f.erro}`));
  const bons = vao.filter(it => prontos.has(it.item_id));
  if (falhas.length) {
    const lista = falhas.map(f => `• ${f.descricao}: ${f.erro}`).join('\n');
    if (!bons.length || !confirm(`${falhas.length} item(ns) não puderam ser preparados:\n\n${lista}\n\nCriar a compra só com os outros ${bons.length}? Os que faltarem irão em OUTRA compra.\n\nCancelar = nada é criado; corrija e envie tudo junto.`)) {
      tot.erros.push('Nenhuma compra foi criada.'); return;
    }
  }
  b.textContent = 'Criando a compra…';
  try {
    const r = await chamarBling({ acao: 'compras_fechar', nota_id: est.nota_id, itens: bons.map(it => ({ item_id: it.item_id, quantidade: it.quantidade })) });
    tot.enviados += r.enviados; tot.avisos.push(...r.avisos); tot.erros.push(...r.erros);
  } catch (err) { tot.erros.push(`${msgErro(err)} Não sei se a compra foi criada: ao enviar de novo, o app confere antes e não duplica.`); }
}
$('blingEstMarcar').addEventListener('click', async () => {
  const est = st.blingEst; if (!est) return;
  const vao = est.itens.filter(it => it.enviar); if (!vao.length) return;
  if (!confirm(erpTxt(`Marcar ${vao.length} item(ns) como já lançados à mão no Bling?\n\n${vao.map(it => `• ${it.descricao} (${it.quantidade})`).join('\n')}\n\nNada é enviado; eles só saem da lista de pendentes.`))) return;
  $('blingEstMarcar').disabled = true;
  try {
    await q(sb.rpc('marcar_ja_lancado', { p_itens: vao.map(it => it.item_id) }));
    st.blingEst = null; st.erpMsgs = null; toast('Marcado(s) como já lançado(s).'); await mostrar();
  } catch (err) { $('blingEstErro').textContent = msgErro(err); $('blingEstMarcar').disabled = false; }
});

$('chegadaSalvar').addEventListener('click', async () => {
  const erro = m => { $('chegadaErro').textContent = m; };
  erro('');
  const data = $('chegadaData').value.trim() ? lerData('chegadaData') : hojeISO();
  if (!data) return erro('Data da chegada inválida. Use dia/mês/ano.');
  const linhas = [...document.querySelectorAll('#itensLinhas .qtd-chegada')].filter(inp => inp.value.trim())
    .map(inp => ({ item_id: +inp.dataset.item, quantidade: parseInt(inp.value, 10), max: +inp.dataset.max, inp }));
  // códigos de barras digitados/bipados (ficam gravados no item)
  const cods = [...document.querySelectorAll('#itensLinhas .cod-barras')].map(inp => ({ id: +inp.dataset.item, cod: inp.value.trim(), inp }));
  // item fora da nota pode repetir o código de um da nota (vieram peças a mais)
  const daNota = cods.filter(c => !st.itens.find(i => i.item_id === c.id)?.extra);
  const repetido = daNota.find((c, k) => c.cod && daNota.findIndex(o => o.cod === c.cod) !== k);
  if (repetido) { repetido.inp.focus(); return erro(`O código ${repetido.cod} está em dois itens.`); }
  const mudou = cods.filter(c => c.cod !== (st.itens.find(i => i.item_id === c.id)?.codigo_barras || ''));
  if (!linhas.length && !mudou.length) return erro('Digite quantas peças chegaram de cada item (ou bipe os códigos).');
  const ruim = linhas.find(l => !(l.quantidade > 0) || l.quantidade > l.max || String(l.quantidade) !== l.inp.value.trim());
  if (ruim) { ruim.inp.focus(); return erro(`Quantidade inválida: no máximo ${ruim.max} para esse item.`); }
  const total = linhas.reduce((t, l) => t + l.quantidade, 0);
  if (linhas.length && !confirm(`Registrar a chegada de ${total} peça(s) em ${dataBR(data)}?\n\n${st.nota?.freteiro_id ? 'Isso lança a comissão do freteiro e não' : 'Isso não'} pode ser desfeito.`)) return;
  $('chegadaSalvar').disabled = true;
  try {
    for (const c of mudou) await q(sb.from('notas_itens').update({ codigo_barras: c.cod || null }).eq('id', c.id));
    if (linhas.length) await q(sb.from('notas_chegadas').insert(linhas.map(l => ({ item_id: l.item_id, quantidade: l.quantidade, data }))));
    toast(linhas.length ? `Chegada de ${total} peça(s) registrada.` : 'Códigos de barras salvos.');
    $('bipeMsg').textContent = 'Cada bipe soma 1 peça no item daquele código.';
    await mostrar();
  } catch (err) { erro(msgErro(err)); }
  $('chegadaSalvar').disabled = false;
});

// Perfume que veio e não estava na nota (migração 029): entra como item extra, já com a chegada.
function abrirExtra(cod = '') {
  st.extraNota = st.nota.id;
  ['extraDesc', 'extraPreco', 'extraQtd', 'extraMk'].forEach(id => $(id).value = '');
  $('extraCod').value = cod; $('extraSomar').checked = true; $('extraErro').textContent = '';
  $('extraCat').innerHTML = opcoesCat(catPadrao());
  $('extraForm').hidden = false; renderExtra();
  $('extraForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); $('extraDesc').focus({ preventScroll: true });
}
function fecharExtra() { st.extraNota = null; $('extraForm').hidden = true; }
function lerExtra() {
  const mkTxt = $('extraMk').value.trim();
  return { descricao: $('extraDesc').value.trim(), codigo: $('extraCod').value.trim(), categoria: $('extraCat').value, somar: $('extraSomar').checked,
    preco: $('extraPreco').value.trim() === '' ? NaN : parseValor($('extraPreco').value), qtd: /^\d+$/.test($('extraQtd').value.trim()) ? +$('extraQtd').value : NaN,
    mk: mkTxt === '' ? null : parseValor(mkTxt) };
}
function renderExtra() {
  const n = st.nota; if (!n) return;
  const x = lerExtra(), quem = cpPor(n.fornecedor_id)?.nome || '?', fret = n.freteiro_id ? cpPor(n.freteiro_id)?.nome : null;
  $('extraPrecoLabel').textContent = `Preço unit. (${simNota(n)})`;
  $('extraSomarTxt').textContent = `Somar na compra (conta de ${quem}). Desmarque se já estava pago.`;
  $('extraMkCampo').hidden = !fret;
  if (!(x.preco >= 0) || !(x.qtd > 0)) { $('extraPrev').textContent = 'Entra no pedido com a chegada já registrada, na data da chegada informada acima.'; return; }
  const faixa = fret ? faixaPara(faixasCat(n.freteiro_id, x.categoria), x.preco) : null;
  if (fret && x.mk == null && !faixa && x.preco > 0) { $('extraPrev').textContent = `${fret} não tem faixa de markup para esse item: cadastre a faixa ou digite o markup.`; return; }
  const m = fret ? x.mk ?? num(faixa?.percentual) : 0, custo = arred(x.preco * (1 + m / 100) * num(n.cambio));
  $('extraPrev').textContent = [fret ? `Markup ${pctFmt(m)}` : '', `custo ${brl(custo)} por peça`, `sugerido ${brl(arredPreco(custo * (1 + sugeridoPct(custo) / 100)))}`,
    fret ? `comissão de ${fret} ${brl(arred(x.preco * x.qtd * m / 100 * num(n.cambio)))}` : '',
    x.somar ? `soma ${vNota(x.preco * x.qtd, n)} na conta de ${quem}` : 'não soma na compra'].filter(Boolean).join(' · ');
}
$('chegadaExtra').addEventListener('click', () => st.extraNota === st.nota?.id ? fecharExtra() : abrirExtra());
$('extraFechar').addEventListener('click', fecharExtra);
$('extraForm').addEventListener('input', renderExtra);
$('extraForm').addEventListener('change', renderExtra);
$('extraForm').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = m => { $('extraErro').textContent = m; }; erro('');
  const n = st.nota, x = lerExtra();
  if (!x.descricao) return erro('Escreva o nome do perfume.');
  if (!(x.preco >= 0)) return erro('Informe o preço unitário.');
  if (!(x.qtd > 0)) return erro('Informe quantas peças chegaram.');
  if (x.mk != null && !(x.mk >= 0)) return erro('Markup inválido. Deixe vazio para usar o do freteiro.');
  const data = $('chegadaData').value.trim() ? lerData('chegadaData') : hojeISO();
  if (!data) return erro('Data da chegada inválida. Use dia/mês/ano.');
  // quantidades já digitadas na tabela se perdem ao recarregar
  if ([...document.querySelectorAll('#itensLinhas .qtd-chegada')].some(i => i.value.trim())) return erro('Há quantidades digitadas na tabela: clique em "Registrar chegada" antes.');
  const igual = x.codigo && st.itens.find(i => i.codigo_barras === x.codigo && i.qtd_falta > 0);
  if (igual && !confirm(`"${igual.descricao}" já está na nota com esse código e ainda faltam ${igual.qtd_falta} peça(s).\n\nMesmo assim adicionar como item fora da nota?`)) return;
  if (!confirm(`Adicionar ${x.qtd} × ${x.descricao} ao pedido, com a chegada em ${dataBR(data)}?\n\n${$('extraPrev').textContent}\n\nNão dá para desfazer.`)) return;
  $('extraSalvar').disabled = true;
  try {
    await q(sb.rpc('adicionar_item_chegada', { p_nota: n.id, p_descricao: x.descricao, p_preco: x.preco, p_qtd: x.qtd, p_categoria: x.categoria,
      p_codigo: x.codigo || null, p_markup: n.freteiro_id ? x.mk : null, p_somar: x.somar, p_data: data }));
    fecharExtra(); st.blingEst = null; toast('Item fora da nota adicionado, com a chegada.'); await mostrar();
  } catch (err) { erro(msgErro(err)); }
  $('extraSalvar').disabled = false;
});

// ---------- Compras: lista do que comprar (migração 030) ----------
// Vendas e estoque vêm prontos de compras_analise (Edge Functions); "a caminho" vem dos pedidos do app.
const grupoCompras = () => ehStorys() ? 2 : 1;   // a compra da Zen é uma só para Banca e Loja
const CORES_AP = { preto: 'preto', black: 'preto', pre: 'preto', branco: 'branco', white: 'branco', azul: 'azul', blue: 'azul', azu: 'azul', zul: 'azul', teal: 'azul', verde: 'verde', green: 'verde', vrd: 'verde',
  roxa: 'roxo', preta: 'preto', branca: 'branco', pr: 'preto', aul: 'azul', grafite: 'cinza', vinho: 'bordô', roxo: 'roxo', purple: 'roxo', rox: 'roxo', lilas: 'roxo', cinza: 'cinza', gray: 'cinza', grey: 'cinza', prata: 'prata', silver: 'prata', dourado: 'dourado', gold: 'dourado', doura: 'dourado',
  laranja: 'laranja', orange: 'laranja', lar: 'laranja', rosa: 'rosa', pink: 'rosa', amarelo: 'amarelo', yellow: 'amarelo', vermelho: 'vermelho', red: 'vermelho', titanio: 'titânio', titanium: 'titânio',
  marrom: 'marrom', brown: 'marrom', bordo: 'bordô', iron: 'iron man' };
// "Celular Xiaomi Pocophone C71 4G 4/128 AZUL" → { modelo: 'poco c71', mem: '4/128', rede: '4G', cor: 'azul' }. Sem memória no nome = null.
// Serve para o nome do Bling, o do sistema do fornecedor ("CEL XIAOMI POCO C85 DUAL 6.9" 8GB+256GB LTE 50MP/13MP GLOBAL PRETO")
// e o das listas de WhatsApp ("Not 17 pro Max 512/8 5g verde"). semCor = o texto não diz a cor.
const coresDe = s => [...new Set(normalizaNome(s).split(/[^a-z]+/).map(p => Object.hasOwn(CORES_AP, p) && CORES_AP[p]).filter(Boolean))];
const limpaMem = s => s.replace(/(\d)\s*(gb|ram)\b/g, '$1').replace(/(\d{2,4})\s*g\b/g, '$1').replace(/\b(\d{1,2})\s*g(?=\s*[\/+]\s*\d)/g, '$1');
const RE_MEM = /\b(\d{1,4})\s*[\/+]\s*(\d{1,4})\b/;
function lerAparelho(nome) {
  let n = normalizaNome(nome).replace(/[*_]/g, ' ').replace(/pocophone/g, 'poco').replace(/xiao mi\b|\bxia[a-z]mi\b/g, 'xiaomi').replace(/^\W*ablet\b/, 'tablet').replace(/\bz56/g, '256').replace(/\b1z8/g, '128').replace(/\b5[il]2/g, '512').replace(/\bredime\b/g, 'redmi').replace(/\bnot\b/g, 'note')
    .replace(/\bouktel\b/g, 'oukitel').replace(/\bhotwan\b/g, 'hotwav').replace(/\b(sm-\w+|rmx\d+)\b/g, ' ')
    .replace(/\b\d{1,2}([.,]\d{1,2})?\s*(["”“’‘']{1,2}|pol\b)/g, ' ').replace(/\b\d{1,2}\.\d{1,2}\b/g, ' ');
  n = limpaMem(n).replace(/\+(?=\s|$)/g, ' plus ');
  const m = n.match(RE_MEM);
  if (!m) return null;
  const [ram, rom] = [+m[1], +m[2]].map(v => v === 265 ? 256 : v).sort((a, b) => a - b);
  const antes = n.slice(0, m.index), depois = n.slice(m.index + m[0].length);
  const rede = /\b(5g|sg)\b/.test(n) ? '5G' : /\b(4g|lte)\b/.test(n) ? '4G' : '';   // "SG" no sistema do fornecedor = 5G
  const xiaomi = /\bxiaomi\b/.test(antes);
  let modelo = antes.replace(/\b(celular|cel|smartphone|tablete?|xiaomi|5g|sg|4g|lte|wifi|wi-fi|dual|ds|global|anatel|nfc|bundle|with|cover|c\/\s*capa|com capa|c\/\s*chip)\b/g, ' ')
    .replace(/[^a-z0-9. ]+/g, ' ').replace(/\s+/g, ' ').trim();
  modelo = modelo.replace(/^mi ?(?=\d)/, '').replace(/^poco (pad )?([a-z]) (\d)/, 'poco $1$2$3');
  if (/^note \d/.test(modelo)) modelo = (+modelo.match(/\d+/)[0] >= 50 ? 'realme ' : 'redmi ') + modelo;   // Note 60/70/80 é Realme; Note 12 a 17 é Redmi
  else if (xiaomi && /^(a\d|\d+c\b)/.test(modelo)) modelo = 'redmi ' + modelo;
  if (/\bpad\b/.test(modelo)) {
    modelo = modelo.replace(/ (9|10|11|12)$/, '');
    if (/\bcapa\b|\bcover\b/.test(n)) modelo += ' com capa';
    if (/\bchip\b/.test(n)) modelo += ' com chip';
  }
  const cores = coresDe(depois);
  return { modelo, mem: `${ram}/${rom}`, rede, cor: cores[0] || depois.trim(), semCor: !cores.length };
}
// Lista de preços de WhatsApp: cada um escreve de um jeito (cor na mesma linha, cores embaixo, preço por cor, memória invertida).
// Sai um item por cor: { descricao, qtd, preco }. O título da seção ("REALME") entra no nome quando a linha não diz a marca.
const MARCAS_AP = [['xiaomi', /xiao ?mi|\bredmi\b|\bpoco\b/], ['realme', /realme/], ['hotwav', /hotwa[vn]/], ['oukitel', /ou?kitel|ouktel/], ['itel', /\bitel\b/], ['doogee', /doogee/], ['samsung', /samsung/], ['amazon', /amazon/],
  ['honor', /honor/], ['motorola', /motorola/], ['positivo', /positivo/], ['nokia', /nokia/], ['lg', /\blg\b/], ['cat', /\bcat\b/], ['blu', /\bblu\b/], ['apple', /iphone|apple|\bipad\b/], ['infinix', /infinix/], ['tecno', /\btecno\b/], ['jepk', /jepk/]];
function lerListaPrecos(texto) {
  const itens = []; let marca = '', atual = null;
  const marcaDe = s => MARCAS_AP.find(([, re]) => re.test(normalizaNome(s)))?.[0] || '';
  const solta = () => { if (atual && !atual.saiu && atual.preco > 0) itens.push({ descricao: atual.nome, qtd: NaN, preco: atual.preco }); atual = null; };
  const poe = (nome, cor, preco) => { if (preco > 0) itens.push({ descricao: `${nome}${cor ? ' ' + cor : ''}`, qtd: NaN, preco }); };
  for (const bruta of String(texto).split(/\r?\n/)) {
    let l = bruta.replace(/[*_~`]/g, ' ').replace(/[^\p{L}\p{N}\p{P}\p{Zs}$+]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\d]/u.test(l) || /^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(l)) continue;
    // preço no fim: "R$ 850,00", "$ 1520", "-1230", "- 970 (1peça)", "750,00"
    const mp = l.match(/(?:(?:r|us|u)?\$\s*|[-–—]\s*)(\d[\d.,]*)\s*(?:\([^)]*\))?\s*$/i) || l.match(/\s(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})\s*$/);
    const preco = mp ? lerPrecoNota(mp[1].replace(/[.,]$/, '')) : NaN;
    if (mp) l = l.slice(0, mp.index).trim();
    const n = limpaMem(normalizaNome(l)), temMem = RE_MEM.test(n);
    const cores = coresDe(temMem ? n.slice(n.match(RE_MEM).index) : n);
    const resto = n.replace(/\([^)]*\)/g, ' ').split(/[^a-z]+/).filter(p => p.length > 1 && !Object.hasOwn(CORES_AP, p));
    if (temMem) {   // linha de produto
      solta();
      const m = marcaDe(l), nome = !m && marca ? `${marca} ${l}` : l;
      if (!cores.length) { atual = { nome, preco, saiu: false }; continue; }
      const base = nome.split(/\s+/).filter(p => !coresDe(p).length || /[\d]/.test(p)).join(' ');
      cores.forEach(c => poe(base, c, preco));
      atual = { nome: base, preco, saiu: true };
    } else if (atual && cores.length && !resto.length) {   // cor(es) do produto de cima, às vezes com preço próprio
      cores.forEach(c => poe(atual.nome, c, preco > 0 ? preco : atual.preco)); atual.saiu = true;
    } else if (preco > 0 && resto.length) {   // sem memória: perfume, acessório, celular simples
      solta(); itens.push({ descricao: !marcaDe(l) && marca && !/\s/.test(l) ? `${marca} ${l}` : l, qtd: NaN, preco });
    } else if (/^\(/.test(l) && atual) continue;   // "(C/nfc)"
    else if (!mp) { const m = marcaDe(l); if (m && !/sabor/i.test(l)) { solta(); marca = m; } }   // título da seção
  }
  solta();
  return itens;
}
const mesmoAparelho = (a, b) => a && b && a.modelo === b.modelo && a.mem === b.mem && a.cor === b.cor && (!a.rede || !b.rede || a.rede === b.rede);

async function carregarCompras() {
  const g = grupoCompras(), emps = ehStorys() ? [2] : [1, 3];
  const [regra, an, notas, cotacoes, apelidos, faixas] = await Promise.all([
    q(sb.from('compras_regras').select('*').eq('id', g).maybeSingle()),
    q(sb.from('compras_analise').select('*').eq('id', g).maybeSingle()),
    q(sb.from('notas_entrada').select('id,descricao,status').in('empresa_id', emps).in('status', ['aberta', 'em_transito'])),
    q(sb.from('compras_cotacoes').select('*').eq('grupo', g).is('arquivada_em', null).order('id', { ascending: false }).limit(100)),
    q(sb.from('compras_apelidos').select('texto,chave').eq('grupo', g)),
    q(sb.from('faixas_markup').select('*').order('valor_minimo')),
  ]);
  st.faixasMk = faixas;
  const itens = notas.length ? await q(sb.from('notas_itens_calc').select('item_id,nota_id,descricao,codigo_barras,qtd_falta').in('nota_id', notas.map(n => n.id)).gt('qtd_falta', 0)) : [];
  if (st.cmp?.g !== g) { st.cmpQtd = {}; st.cot = null; cotStatus(''); }   // outra loja: quantidades marcadas e cotação não salva não valem
  st.cmp = { g, regra, an, notas, itens, cotacoes, apelidos };
  calcularCompras();
}
// quanto comprar = venda por dia × (prazo + dias de estoque) − estoque − o que já vem
// parado só conta com código de barras numérico: código com letra (CFOP5102…) é fica de fora (regra do usuário)
const codNumerico = l => /^\d+$/.test(String(l.codigo || '').trim());
function calcularCompras() {
  const { regra, an, itens, notas } = st.cmp, d = an?.dados;
  st.cmpLinhas = []; st.cmpSoltos = [];
  if (!d || !regra) return;
  const linhas = d.produtos.filter(p => ehStorys() || !/decant|fracionad/i.test(`${p.nome} ${p.variacao}`)).map(p => ({ ...p, chave: `${p.id}|${p.codigo}`, ap: ehStorys() ? lerAparelho(p.nome) : null, caminho: 0, pedidos: [] }));
  // cadastro sem "4G/5G" no nome: se só existe uma rede para aquele modelo, é ela
  const redes = new Map(), semRede = l => `${l.ap.modelo} ${l.ap.mem}`;
  linhas.forEach(l => { if (l.ap?.rede) redes.set(semRede(l), (redes.get(semRede(l)) || new Set()).add(l.ap.rede)); });
  linhas.forEach(l => { const s = l.ap && !l.ap.rede && redes.get(semRede(l)); if (s?.size === 1) l.ap.rede = [...s][0]; });
  const porCod = new Map(linhas.filter(l => l.codigo).map(l => [l.codigo.replace(/^0+/, ''), l]));
  const porNome = new Map(linhas.map(l => [normalizaNome(l.nome), l]));
  for (const i of itens) {
    const ap = ehStorys() ? lerAparelho(i.descricao) : null;
    const iguais = ap ? linhas.filter(l => mesmoAparelho(l.ap, ap)) : [];
    const l = (i.codigo_barras && porCod.get(i.codigo_barras.replace(/^0+/, ''))) || porNome.get(normalizaNome(i.descricao)) || (iguais.length === 1 ? iguais[0] : null);
    const nota = notas.find(n => n.id === i.nota_id);
    if (l) { l.caminho += num(i.qtd_falta); l.pedidos.push(`${nota?.descricao || ''}${nota?.status === 'aberta' ? ' (aberto)' : ''}: ${i.qtd_falta}`); }
    else st.cmpSoltos.push({ ...i, nota: nota?.descricao || '', duvida: iguais.length > 1 });
  }
  const alvo = num(regra.prazo) + num(regra.cobertura);
  for (const l of linhas) {
    const est = Math.max(0, num(l.estoque));
    let taxa = num(l.atual) / d.janela;
    // lançamento: começou a vender dentro do período; divide pelos dias em que de fato vendeu
    if (!num(l.anterior) && num(l.atual) >= 5 && l.primeira) {
      const dias = Math.round((new Date(d.fim + 'T12:00') - new Date(l.primeira + 'T12:00')) / 864e5) + 1;
      l.novo = dias < d.janela; taxa = num(l.atual) / Math.max(5, Math.min(d.janela, dias));
    }
    // zerado vende menos do que poderia: usa o melhor dos dois períodos
    if (!est) taxa = Math.max(taxa, num(l.anterior) / d.janela);
    l.taxa = Math.max(0, taxa);
    l.dura = l.taxa ? est / l.taxa : null;
    l.sugestao = Math.max(0, Math.ceil(l.taxa * alvo - est - l.caminho - 1e-9));
    l.cai = est > 0 && num(l.anterior) >= 4 && num(l.atual) <= num(l.anterior) * 0.6;
    l.sobe = num(l.anterior) >= 2 && num(l.atual) >= num(l.anterior) * 1.5 && num(l.atual) >= 4;
    l.parado = est > 0 && !num(l.atual) && !num(l.anterior) && codNumerico(l);
  }
  // modelo mais novo da mesma linha já vendendo (Note 15 Pro → Note 17 Pro)
  if (ehStorys()) {
    const linha = l => { const m = l.ap?.modelo.match(/^(.*?)\b([a-z]?)(\d{1,3})([a-z]?)\b(.*)$/); return m ? { k: `${m[1]}|${m[2]}|${m[4]}|${m[5].trim()}`, n: +m[3] } : null; };
    const topo = new Map();
    linhas.forEach(l => { const x = linha(l); if (x && num(l.atual) > 0 && x.n > (topo.get(x.k) || 0)) topo.set(x.k, x.n); });
    linhas.forEach(l => { const x = linha(l); if (x && topo.get(x.k) > x.n && topo.get(x.k) - x.n <= 5) l.sucessor = topo.get(x.k); });
  }
  st.cmpLinhas = linhas;
}
const cmpQtd = l => st.cmpQtd?.[l.chave] ?? l.sugestao;
const cmpGrupo = l => l.ap ? `${l.ap.modelo} ${l.ap.mem}${l.ap.rede ? ' ' + l.ap.rede : ''}` : null;
function cmpVisiveis() {
  const f = st.cmpFiltro || 'comprar', b = normalizaNome($('cmpBusca').value);
  return st.cmpLinhas.filter(l => (f === 'comprar' ? cmpQtd(l) > 0 || st.cmpQtd?.[l.chave] !== undefined : f === 'zerados' ? !(l.estoque > 0) && (l.atual > 0 || l.anterior > 0) : f === 'parados' ? l.parado : true)
    && (!b || b.split(' ').every(p => normalizaNome(`${l.nome} ${l.variacao || ''} ${l.codigo}`).includes(p))));
}
// colunas da lista: clique no título ordena (1º clique = maior primeiro; no nome, A a Z), outro clique inverte.
// grupo (modelo de celular) soma as cores; preço e duração usam o maior ou o menor delas. Custo e atacado só na Zen: o Bling não tem.
function cmpColunas() {
  const J = st.cmp?.an?.dados?.janela || '', cols = [['nome', 'Produto'], ['atual', `Vendeu ${J}d`, l => num(l.atual)], ['anterior', 'Antes', l => num(l.anterior)], ['estoque', 'Estoque', l => num(l.estoque)],
    ['caminho', 'A caminho', l => l.caminho], ['dura', 'Dura', l => l.dura, true], ['custo', 'Custo', l => num(l.custo) || null, true], ['preco', ehStorys() ? 'Preço' : 'Varejo', l => num(l.preco) || null, true],
    ['atacado', 'Atacado', l => num(l.atacado) || null, true], ['comprar', 'Comprar', cmpQtd]];
  return cols.filter(c => !ehStorys() || !['custo', 'atacado'].includes(c[0]));
}
function cmpOrdenar(lista) {
  const o = st.cmpOrd, col = o && cmpColunas().find(c => c[0] === o.c); if (!col) return lista;
  const s = o.desc ? -1 : 1, f = col[2], nome = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true });
  const cmp = (a, b) => a == null ? (b == null ? 0 : 1) : b == null ? -1 : (a - b) * s;   // sem valor fica sempre no fim
  const doGrupo = ls => { const v = ls.map(f).filter(x => x != null); return !v.length ? null : col[3] ? Math[o.desc ? 'max' : 'min'](...v) : v.reduce((t, x) => t + x, 0); };
  const rot = g => g.ls[0].ap ? g.k : g.ls[0].nome;
  if (!f) { lista.forEach(g => g.ls.sort((a, b) => nome(a.ap?.cor || a.nome, b.ap?.cor || b.nome) * s)); return lista.sort((a, b) => nome(rot(a), rot(b)) * s); }
  for (const g of lista) { g.ls.sort((a, b) => cmp(f(a), f(b))); g.o = doGrupo(g.ls); }
  return lista.sort((a, b) => cmp(a.o, b.o) || nome(rot(a), rot(b)));
}
function renderCompras() {
  const aba = st.cmpAba || 'lista';
  document.querySelectorAll('#cmpAbas button').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === aba));
  $('cmpPainel').hidden = aba !== 'painel'; $('cmpLista').hidden = aba !== 'lista'; $('cmpCot').hidden = aba !== 'cotar'; $('cmpDica').hidden = true;
  if (aba === 'painel') renderCmpPainel();
  if (aba === 'cotar') renderCotacoes();
  const { regra, an } = st.cmp || {}, d = an?.dados, zen = !ehStorys();
  $('cmpPrazo').value = regra?.prazo ?? ''; $('cmpCobertura').value = regra?.cobertura ?? '';
  $('cmpQuando').textContent = !regra ? 'Rode a migração 030 no Supabase.' : !an ? `Ainda não li as vendas do ${ERP().nome}. Clique em "Atualizar".`
    : `${ERP().nome} lido em ${new Date(an.gerado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · vendas dos últimos ${d.janela} dias comparadas com os ${d.janela} anteriores`;
  document.querySelectorAll('#cmpFiltros button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === (st.cmpFiltro || 'comprar')));
  const cols = cmpColunas(), ord = st.cmpOrd;
  $('cmpCab').innerHTML = `<tr>${cols.map(([c, t]) => { const on = ord?.c === c;
    return `<th class="${c === 'nome' ? '' : 'v'}"${on ? ` aria-sort="${ord.desc ? 'descending' : 'ascending'}"` : ''}><button type="button" class="ord" data-ord="${c}" title="Ordenar por ${t}">${t}<i aria-hidden="true">${on ? (ord.desc ? '▼' : '▲') : ''}</i></button></th>`; }).join('')}</tr>`;
  const preco = v => num(v) > 0 ? brl(num(v)) : '—';
  const linhas = cmpVisiveis(), grupos = new Map();
  for (const l of linhas) { const k = cmpGrupo(l) || l.chave; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(l); }
  const urg = l => l.dura == null ? 9999 : l.dura;
  const lista = [...grupos].map(([k, ls]) => ({ k, ls: ls.sort((a, b) => num(b.atual) - num(a.atual)), v: ls.reduce((t, l) => t + num(l.atual), 0), u: Math.min(...ls.map(urg)) }))
    .sort((a, b) => (st.cmpFiltro === 'parados' ? 0 : a.u - b.u) || b.v - a.v || a.k.localeCompare(b.k));
  cmpOrdenar(lista);
  const max = 400; let n = 0;
  const pills = l => [l.novo && '<span class="pill ok">novo</span>', !(l.estoque > 0) && '<span class="pill canc" title="Zerado vende menos do que poderia">zerado</span>', l.cai && '<span class="pill pend">caindo</span>',
    l.sobe && '<span class="pill ok">subindo</span>', l.sucessor && `<span class="pill pend" title="Modelo mais novo da mesma linha já está vendendo">já saiu o ${l.sucessor}</span>`].filter(Boolean).join(' ');
  const duraTxt = l => l.dura == null ? '—' : l.dura >= 99 ? '99+ dias' : `${Math.floor(l.dura)} dia${Math.floor(l.dura) === 1 ? '' : 's'}`;
  const soma = (ls, f) => ls.reduce((t, l) => t + num(f(l)), 0);
  $('cmpLinhas').innerHTML = lista.map(({ k, ls }) => {
    if (n >= max) return ''; n += ls.length;
    const cab = ls[0].ap ? `<tr class="cmp-grupo"><td><b>${esc(k.replace(/\b[a-z]/g, c => c.toUpperCase()))}</b></td><td class="v">${soma(ls, l => l.atual)}</td><td class="v">${soma(ls, l => l.anterior)}</td><td class="v">${soma(ls, l => l.estoque)}</td><td class="v">${soma(ls, l => l.caminho) || ''}</td><td colspan="${cols.length - 6}"></td><td class="v" data-g="${esc(k)}">${soma(ls, cmpQtd) || ''}</td></tr>` : '';
    return cab + ls.map(l => `<tr>
      <td class="desc">${l.ap ? `<span style="padding-left:14px">${esc(l.ap.cor || l.nome)}</span>` : esc(l.nome)} ${pills(l)}<small>${esc([l.variacao, l.codigo].filter(Boolean).join(' · '))}${zen && l.lojas ? ` · Banca: vendeu ${num(l.lojas[1]?.v)}, tem ${num(l.lojas[1]?.e)} · Loja: vendeu ${num(l.lojas[3]?.v)}, tem ${num(l.lojas[3]?.e)}` : ''}</small></td>
      <td class="v">${num(l.atual)}</td><td class="v">${num(l.anterior)}</td><td class="v ${l.estoque > 0 ? '' : 'neg'}">${num(l.estoque)}</td>
      <td class="v" title="${esc(l.pedidos.join('\n'))}">${l.caminho || ''}</td><td class="v ${l.dura != null && l.dura <= num(regra.prazo) ? 'neg' : ''}">${duraTxt(l)}</td>
      ${zen ? `<td class="v">${preco(l.custo)}</td>` : ''}<td class="v">${preco(l.preco)}</td>${zen ? `<td class="v">${preco(l.atacado)}</td>` : ''}
      <td class="v"><input class="num cmp-qtd" data-ch="${esc(l.chave)}" inputmode="numeric" autocomplete="off" aria-label="Comprar: ${esc(l.nome)}" value="${cmpQtd(l) || ''}" placeholder="0"></td></tr>`).join('');
  }).join('') || `<tr><td colspan="${cols.length}" style="color:var(--muted)">${an ? 'Nada aqui com esse filtro.' : 'Sem leitura ainda.'}</td></tr>`;
  if (linhas.length > max) $('cmpLinhas').insertAdjacentHTML('beforeend', `<tr><td colspan="${cols.length}" style="color:var(--muted)">Mostrando os primeiros ${max} de ${linhas.length}. Use a busca.</td></tr>`);
  $('cmpSoltos').hidden = !st.cmpSoltos?.length;
  if (st.cmpSoltos?.length) $('cmpSoltos').innerHTML = `<b>${st.cmpSoltos.length} item(ns) já comprados e a caminho que não aparecem na lista</b>, porque estão sem estoque e sem venda recente no ${ERP().nome} (ou com outro nome). Não precisa fazer nada, só não compre de novo:<br>${st.cmpSoltos.map(i => `${esc(i.descricao)} (${i.qtd_falta}) · ${esc(i.nota)}${i.duvida ? ' · mais de um parecido' : ''}`).join('<br>')}`;
  renderCmpTotal();
}
function renderCmpTotal() {
  const vao = st.cmpLinhas.filter(l => cmpQtd(l) > 0);
  $('cmpTotal').textContent = vao.length ? `${vao.length} produto(s), ${vao.reduce((t, l) => t + cmpQtd(l), 0)} peça(s) para comprar` : 'Nada para comprar agora.';
  $('cmpCopiar').disabled = !vao.length;
}
// ---------- Compras: aba Painel (gráficos) ----------
const cmpPct = (a, b) => b ? Math.round((a - b) / b * 100) : null;
const cmpReais = v => Math.abs(v) >= 10000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: v >= 1e5 ? 0 : 1 })} mil` : num(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const cmpTeto = v => { if (v <= 4) return 4; const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 3, 4, 6, 8, 10].map(m => m * p).find(x => x >= v); };
// estoque impossível (cadastro errado, ex.: 100 milhões de peças) fica fora das somas
const cmpEst = l => num(l.estoque) > 5000 ? 0 : Math.max(0, num(l.estoque));
// Zen: valor pelo custo. Story's: o Bling não traz custo confiável, vai pelo preço de venda.
const cmpValor = l => cmpEst(l) * num(ehStorys() ? l.preco : l.custo);
function cmpSaude(l) {
  const { prazo, cobertura } = st.cmp.regra, est = cmpEst(l);
  if (!est) return l.taxa > 0 ? 'zerado' : null;
  if (!l.taxa) return codNumerico(l) ? 'parado' : null;
  return l.dura <= num(prazo) ? 'acaba' : l.dura <= (num(prazo) + num(cobertura)) * 2 ? 'bom' : 'sobra';
}
const CMP_SAUDE = [['zerado', 'Zerado, mas vende'], ['acaba', 'Acaba antes de chegar outro'], ['bom', 'Na medida'], ['sobra', 'Sobrando'], ['parado', 'Parado, sem venda']];
function renderCmpPainel() {
  const d = st.cmp?.an?.dados, linhas = st.cmpLinhas || [];
  $('cmpPainelVazio').hidden = !!d; $('cmpPainelCorpo').hidden = !d;
  if (!d) return;
  const zen = !ehStorys(), soma = f => linhas.reduce((t, l) => t + num(f(l)), 0);
  const vend = soma(l => l.atual), antes = soma(l => l.anterior), est = soma(cmpEst), taxa = soma(l => l.taxa);
  const dias = d.dias || [], reais = dias.reduce((t, x) => t + num(x.v), 0), pct = cmpPct(vend, antes);
  const zerados = linhas.filter(l => cmpSaude(l) === 'zerado'), parados = linhas.filter(l => cmpSaude(l) === 'parado');
  const tile = (r, v, s, f) => `<${f ? `button type="button" data-ir="${f}"` : 'div'} class="cmp-tile"><span>${r}</span><strong>${v}</strong><small>${s}</small></${f ? 'button' : 'div'}>`;
  $('cmpTiles').innerHTML = tile(`Vendeu em ${d.janela} dias`, `${vend.toLocaleString('pt-BR')} peças`, `${pct == null ? '' : `<b class="${pct < 0 ? 'desce' : 'sobe'}">${pct < 0 ? '▼' : '▲'} ${Math.abs(pct)}%</b> que os ${d.janela} anteriores`}${dias.length ? ` · ${cmpReais(reais)}` : ''}`)
    + tile('Em estoque', `${est.toLocaleString('pt-BR')} peças`, `${cmpReais(soma(cmpValor))} ${zen ? 'a preço de custo' : 'a preço de venda'}`)
    + tile('Estoque dura', taxa ? `${Math.round(est / taxa)} dias` : '—', 'no ritmo de venda de hoje')
    + tile('Vendendo e zerado', `${zerados.length} produto${zerados.length === 1 ? '' : 's'}`, 'ver quais são', 'zerados')
    + tile('Dinheiro parado', cmpReais(parados.reduce((t, l) => t + cmpValor(l), 0)), `${parados.length} produto${parados.length === 1 ? '' : 's'} sem venda · ver`, 'parados');

  // vendas por dia: colunas (na Zen, Banca e Loja empilhadas)
  const u = st.cmpUn || 'q', fmt = v => u === 'v' ? cmpReais(v) : `${num(v).toLocaleString('pt-BR')}`;
  document.querySelectorAll('#cmpUn button').forEach(b => b.setAttribute('aria-pressed', b.dataset.u === u));
  const series = zen ? [['1', 'Banca', 1], ['3', 'Loja', 2]] : [[null, 'Vendas', 1]];
  const val = (x, k) => Math.max(0, num(k ? x.l?.[k]?.[u] : x[u]));
  const totalDia = x => series.reduce((t, [k]) => t + val(x, k), 0);
  const teto = cmpTeto(Math.max(0, ...dias.map(totalDia))), media = dias.length ? dias.reduce((t, x) => t + totalDia(x), 0) / dias.length : 0;
  $('cmpDiasLeg').innerHTML = zen ? series.map(([, n, c]) => `<span><i class="s${c}"></i>${n}</span>`).join('') : '';
  const pulo = Math.ceil(dias.length / 7), sem = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  $('cmpDias').innerHTML = !dias.length ? '<p class="ajuda">Clique em "Atualizar" para ler as vendas por dia.</p>' : `
    <div class="cmp-eixo">${[teto, teto / 2, 0].map(v => `<span>${fmt(v)}</span>`).join('')}</div>
    <div class="cmp-plot"><div class="cmp-media" style="bottom:${media / teto * 100}%"><span>média ${fmt(Math.round(media))}</span></div>
      ${dias.map((x, i) => { const dt = x.d.split('-').reverse().slice(0, 2).join('/'), t = totalDia(x);
        const dica = [`${fmt(t)}${u === 'q' ? ' peças' : ''}`, `${sem[new Date(x.d + 'T12:00').getDay()]} ${dt}`, ...(zen ? series.map(([k, n]) => `${n}: ${fmt(val(x, k))}`) : [])].join('\n');
        return `<div class="cmp-col" tabindex="0" role="img" aria-label="${esc(dica.replace(/\n/g, ', '))}" data-dica="${esc(dica)}"><div class="cmp-pilha">${[...series].reverse().map(([k, , c]) => val(x, k) ? `<i class="s${c}" style="height:${val(x, k) / teto * 100}%"></i>` : '').join('')}</div>${(dias.length - 1 - i) % pulo ? '' : `<small>${dt}</small>`}</div>`; }).join('')}</div>`;

  // vendas x estoque dos mais vendidos (celular por modelo, perfume por produto)
  const gs = new Map();
  for (const l of linhas) { const k = cmpGrupo(l) || l.chave, g = gs.get(k) || { nome: l.ap ? k.replace(/\b[a-z]/g, c => c.toUpperCase()) : l.nome, v: 0, a: 0, e: 0, c: 0 };
    g.v += num(l.atual); g.a += num(l.anterior); g.e += cmpEst(l); g.c += l.caminho; gs.set(k, g); }
  const top = [...gs.values()].filter(g => g.v > 0).sort((a, b) => b.v - a.v || a.e - b.e).slice(0, 10), mx = Math.max(1, ...top.map(g => Math.max(g.v, g.e + g.c)));
  $('cmpTop').innerHTML = top.map(g => { const p = n => `width:${n / mx * 100}%`, dica = `${g.nome}\nVendeu: ${g.v}\nEstoque: ${g.e}\nA caminho: ${g.c}`;
    return `<div class="cmp-barra" tabindex="0" role="img" aria-label="${esc(dica.replace(/\n/g, ', '))}" data-dica="${esc(dica)}"><span class="cmp-nome">${esc(g.nome)}</span>
      <div class="cmp-trilhos"><div class="cmp-trilho"><i class="s1" style="${p(g.v)}"></i><b>${g.v}</b></div><div class="cmp-trilho">${g.e ? `<i class="s2" style="${p(g.e)}"></i>` : ''}${g.c ? `<i class="s3" style="${p(g.c)}"></i>` : ''}<b>${g.e + g.c}</b></div></div></div>`; }).join('') || '<p class="ajuda">Sem vendas no período.</p>';

  // saúde do estoque
  const cont = Object.fromEntries(CMP_SAUDE.map(([k]) => [k, linhas.filter(l => cmpSaude(l) === k).length])), tot = Object.values(cont).reduce((a, b) => a + b, 0) || 1;
  $('cmpSaude').innerHTML = `<div class="cmp-seg">${CMP_SAUDE.filter(([k]) => cont[k]).map(([k, n]) => { const dica = `${cont[k]} produtos\n${n}\n${Math.round(cont[k] / tot * 100)}% do total`; return `<i class="h-${k}" tabindex="0" role="img" aria-label="${esc(dica.replace(/\n/g, ', '))}" data-dica="${esc(dica)}" style="flex:${cont[k]} 1 0"></i>`; }).join('')}</div>
    <ul class="cmp-leg2">${CMP_SAUDE.map(([k, n]) => `<li><i class="h-${k}"></i><span>${n}</span><b>${cont[k]}</b></li>`).join('')}</ul>`;

  // listas curtas
  const nomeL = l => l.ap ? `${cmpGrupo(l).replace(/\b[a-z]/g, c => c.toUpperCase())} ${l.ap.cor}` : l.nome;
  const lista = (id, ls, dir) => { $(id).innerHTML = ls.map(x => `<li><span>${esc(x.nome)}</span>${dir(x)}</li>`).join('') || '<li class="vazio">Nada por aqui.</li>'; };
  lista('cmpAcaba', linhas.filter(l => cmpEst(l) && l.dura != null && num(l.atual) >= 2 && !l.caminho).sort((a, b) => a.dura - b.dura || b.atual - a.atual).slice(0, 6).map(l => ({ nome: nomeL(l), l })), x => { const n = Math.floor(x.l.dura); return `<b>${n} dia${n === 1 ? '' : 's'}</b>`; });
  const mov = [...gs.values()].filter(g => g.v + g.a >= 6);
  const seta = x => `<b class="${x.v >= x.a ? 'sobe' : 'desce'}">${x.v >= x.a ? '▲' : '▼'} ${x.a} para ${x.v}</b>`;
  lista('cmpSobe', mov.filter(g => g.v > g.a).sort((a, b) => (b.v - b.a) - (a.v - a.a)).slice(0, 6), seta);
  // zerado vende menos por falta de produto: não é perda de procura
  lista('cmpDesce', mov.filter(g => g.v < g.a && g.e).sort((a, b) => (a.v - a.a) - (b.v - b.a)).slice(0, 6), seta);
}
$('cmpAbas').addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (!b) return; st.cmpAba = b.dataset.a; renderCompras(); });
$('cmpUn').addEventListener('click', e => { const b = e.target.closest('button[data-u]'); if (!b) return; st.cmpUn = b.dataset.u; renderCmpPainel(); });
$('cmpTiles').addEventListener('click', e => { const b = e.target.closest('[data-ir]'); if (!b) return; st.cmpAba = 'lista'; st.cmpFiltro = b.dataset.ir; $('cmpBusca').value = ''; renderCompras(); });
// dica ao passar o mouse, tocar ou focar pelo teclado
{
  const dica = $('cmpDica'), some = () => { dica.hidden = true; };
  const mostra = e => {
    const alvo = e.target.closest?.('[data-dica]'); if (!alvo) return some();
    const [a, ...r] = alvo.dataset.dica.split('\n'), b = document.createElement('b'); b.textContent = a;
    dica.replaceChildren(b, ...r.map(t => { const x = document.createElement('span'); x.textContent = t; return x; }));
    dica.hidden = false;
    const c = alvo.getBoundingClientRect(), w = dica.offsetWidth, h = dica.offsetHeight;
    dica.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, c.left + c.width / 2 - w / 2))}px`;
    dica.style.top = `${c.top - h - 8 > 8 ? c.top - h - 8 : c.bottom + 8}px`;
  };
  ['pointerover', 'focusin', 'click'].forEach(t => $('cmpPainel').addEventListener(t, mostra));
  ['pointerleave', 'focusout'].forEach(t => $('cmpPainel').addEventListener(t, some));
  window.addEventListener('scroll', some, { passive: true });
}

// ---------- Compras: aba Cotações (custo final por fornecedor x meu preço x concorrentes) ----------
const CMP_SCRIPTS = {
  pdf: ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e', () => window.pdfjsLib],
  xlsx: ['https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', 'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT', () => window.XLSX],
  // relatório em PDF das contas: jspdf primeiro, depois as tabelas
  jspdf: ['https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js', 'sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3', () => window.jspdf],
  autotable: ['https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.9/dist/jspdf.plugin.autotable.min.js', 'sha384-A77YsHWitrPuAj8E0AuB033EXzymUxIajnWKPzrrzqFoYYSCEpFennDUjMG2R1L3', () => window.jspdf?.jsPDF.API.autoTable],
};
// baixado só na hora de usar (PDF, planilha, relatório); o integrity recusa arquivo diferente do testado
function cmpScript(qual) {
  const [src, integrity, pronto] = CMP_SCRIPTS[qual];
  if (pronto()) return Promise.resolve();
  return new Promise((ok, falha) => {
    const s = document.createElement('script'); s.src = src; s.integrity = integrity; s.crossOrigin = 'anonymous';
    s.onload = ok; s.onerror = () => { s.remove(); falha(new Error(`Não consegui baixar o ${{ pdf: 'leitor de PDF', xlsx: 'leitor de planilha' }[qual] || 'gerador de PDF'}. Confira a internet.`)); };
    document.head.append(s);
  });
}
// coluna cortada na borda do print ("4 | 1618334 | CEL ...") não é do produto
const semColunaCortada = t => t.replace(/^[^\p{L}\d\n]*\S{1,2}[ |]+(?=\d{6,}[ |])/gmu, '').replace(/^[^\p{L}\d\n]*(T?O?TAL)(?=[.: ])/gmu, 'TOTAL');
// erros típicos do leitor de imagem: rodapé ("P$ 54,883,000") virando produto e quantidade grudada no nome ("... SG 2 | 431 | 40")
function acertaOcr(itens) {
  return itens.filter(i => !/^.{0,3}\$/.test(i.descricao)).map(i => {
    const m = i.qtd >= 100 && i.preco < i.qtd && i.descricao.match(/^(.*\D) (\d{1,2})$/);
    return m ? { ...i, descricao: m[1], qtd: +m[2], preco: i.qtd, revisar: true, motivo: 'quantidade e preço deduzidos; confira' } : i;
  });
}
// texto → itens, pelo formato que mais entender
function lerTextoPrecos(txt) {
  const colada = lerListaColada(txt);
  if (colada?.length) return colada;
  const nota = lerLinhasNota(semColunaCortada(txt)).filter(i => !i.ilegivel), lista = lerListaPrecos(txt);
  return nota.filter(i => i.qtd > 0 && (i.codigo || i.confere)).length >= Math.max(1, lista.length * 0.5) ? nota : lista;
}
// planilha: acha a linha de títulos (produto/preço); sem títulos, lê cada linha como texto
function lerPlanilha(linhas) {
  const acha = (l, re) => l.findIndex(c => re.test(normalizaNome(c)));
  const T = { d: /^(produto|descri|nome|item|modelo|mercadoria|nombre)/, p: /^(preco|pr\.? ?unit|valor|unit|price|custo|us\$|r\$)/, q: /^(qtd|qtde|quant|cant)/, c: /^(cod|ean|sku|barra|ref|gtin)/ };
  const cab = linhas.findIndex(l => acha(l, T.d) >= 0 && acha(l, T.p) >= 0);
  if (cab < 0) return lerTextoPrecos(linhas.map(l => l.filter(c => String(c).trim()).map(c => typeof c === 'number' && !Number.isInteger(c) ? c.toFixed(2) : c).join(' ')).join('\n'));
  const k = Object.fromEntries(Object.entries(T).map(([n, re]) => [n, acha(linhas[cab], re)]));
  const numero = v => typeof v === 'number' ? v : /\d/.test(v ?? '') ? lerPrecoNota(v) : NaN;
  return linhas.slice(cab + 1).filter(l => /\p{L}{2}/u.test(String(l[k.d] ?? '')) && numero(l[k.p]) > 0)
    .map(l => ({ codigo: k.c >= 0 ? String(l[k.c] ?? '').trim() : '', descricao: String(l[k.d]).trim(), qtd: k.q >= 0 ? numero(l[k.q]) : NaN, preco: numero(l[k.p]) }));
}
// PDF com texto: junta as palavras da mesma altura em linhas. PDF escaneado: vira imagem e vai para o leitor de fotos.
async function lerPdf(arq, status) {
  await cmpScript('pdf');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: await arq.arrayBuffer(), isEvalSupported: false }).promise;
  if (pdf.numPages > 30) throw new Error('PDF com mais de 30 páginas. Mande só as páginas da cotação.');
  let texto = ''; const imagens = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    status(`Lendo PDF: página ${p} de ${pdf.numPages}...`);
    const pag = await pdf.getPage(p), linhas = [];
    for (const i of (await pag.getTextContent()).items) {
      if (!i.str.trim()) continue;
      const y = i.transform[5], l = linhas.find(x => Math.abs(x.y - y) < 3);
      if (l) l.t.push([i.transform[4], i.str]); else linhas.push({ y, t: [[i.transform[4], i.str]] });
    }
    if (linhas.length) { texto += linhas.sort((a, b) => b.y - a.y).map(l => l.t.sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' ')).join('\n') + '\n'; continue; }
    const v = pag.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
    await pag.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; imagens.push(c);
  }
  return { itens: texto ? lerTextoPrecos(texto) : [], imagens };
}

const cotNova = tipo => ({ tipo: tipo || st.cot?.tipo || 'fornecedor', itens: [], total: null });
const cotStatus = t => { $('cotStatus').hidden = !t; $('cotStatus').textContent = t || ''; };
async function cotLer(arquivos, texto) {
  $('cotErro').textContent = '';
  const bts = ['cotArqBtn', 'cotLer'].map($), dona = st.cot, novos = [];
  bts.forEach(b => { b.disabled = true; });
  try {
    if (texto) novos.push(...lerTextoPrecos(texto));
    const fotos = []; let total = 0;
    for (const a of arquivos || []) {
      if (a.size > 25e6) throw new Error(`"${a.name}" é grande demais (máximo 25 MB).`);
      if (a.type.startsWith('image/')) fotos.push(a);
      else if (a.type === 'application/pdf' || /\.pdf$/i.test(a.name)) { const r = await lerPdf(a, cotStatus); novos.push(...r.itens); fotos.push(...r.imagens); }
      else if (/\.(xlsx?|ods|csv)$/i.test(a.name)) {
        cotStatus('Lendo planilha...'); await cmpScript('xlsx');
        const wb = XLSX.read(await a.arrayBuffer());
        for (const n of wb.SheetNames) novos.push(...lerPlanilha(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' })));
      } else if (a.type.startsWith('text/') || /\.txt$/i.test(a.name)) novos.push(...lerTextoPrecos(await a.text()));
      else throw new Error(`Não sei ler "${a.name}". Use foto, PDF, planilha ou texto.`);
    }
    // uma imagem por vez: cada uma tem o seu total no rodapé
    for (const f of fotos) { const r = await ocrFotos([f], cotStatus, semColunaCortada); novos.push(...acertaOcr(r.itens)); total += r.total?.total || 0; }
    if (st.cot !== dona) return cotStatus('');   // trocou de loja ou descartou no meio da leitura
    const { itens, removidos } = tirarRepetidos(novos.map(i => ({ codigo: i.codigo || '', descricao: i.descricao, qtd: i.qtd, preco: i.preco, revisar: !!i.revisar, motivo: i.motivo || '', ok: true })), st.cot.itens);
    st.cot.itens.push(...itens);
    if (total) st.cot.total = (st.cot.total || 0) + total;
    cotStatus(itens.length ? `${itens.length} linha(s) lida(s).${removidos ? ` ${removidos} repetida(s) tirada(s).` : ''} Confira antes de salvar.` : 'Não encontrei produtos com preço. Tente uma imagem mais nítida ou cole o texto.');
    if (itens.length) $('cotTexto').value = '';
  } catch (err) { cotStatus(''); $('cotErro').textContent = msgErro(err); }
  finally { bts.forEach(b => { b.disabled = false; }); if (st.cot) cotRevisao(); }
}

// "Eau de Parfum", "EDP" etc. não dizem qual perfume é e atrapalham a comparação dos nomes
const semEnfeite = s => normalizaNome(s).replace(/\b(eau|de|parfum|perfume|toilette|edp|edt|spray)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
// de qual produto é o nome da cotação. ls = produtos do Bling/GestãoClick; ap = aparelho sem cadastro; talvez = parecido, a pessoa confirma
function cotReconhecer(itens) {
  const { porChave, porCod, porNome, porModelo, apelidos, quase } = st.cmpIdx;
  const diz5g = itens.some(i => /\b(5g|sg)\b/i.test(i.d));
  return itens.map(i => {
    const nome = normalizaNome(i.d), certo = porChave.get(apelidos.get(nome)) || (i.c && porCod.get(String(i.c).replace(/^0+/, ''))) || porNome.get(nome);
    if (certo) return { ls: [certo], ap: certo.ap };
    if (!ehStorys()) {
      if (!quase.has(nome)) {
        let m = null, n = 0; const alvo = semEnfeite(i.d);
        for (const l of st.cmpLinhas) { const s = parecido(l.limpo ??= semEnfeite(l.nome), alvo); if (s > n) { n = s; m = l; } }
        quase.set(nome, n >= 0.5 ? m : null);
      }
      return { ls: [], talvez: quase.get(nome) };
    }
    const ap = lerAparelho(i.d);
    if (!ap) return { ls: [] };
    // lista que marca o 5G: sem nada escrito é 4G
    if (!ap.rede && diz5g && !/\bpad\b/.test(ap.modelo)) ap.rede = '4G';
    const irmaos = (porModelo.get(`${ap.modelo}|${ap.mem}`) || []).filter(l => !ap.rede || !l.ap.rede || l.ap.rede === ap.rede);
    return { ls: ap.semCor ? irmaos : irmaos.filter(l => l.ap.cor === ap.cor), ap };   // sem cor: o preço vale para todas
  });
}
function cotIndices() {
  const linhas = st.cmpLinhas || [], porModelo = new Map();
  for (const l of linhas) if (l.ap) { const k = `${l.ap.modelo}|${l.ap.mem}`; porModelo.set(k, [...(porModelo.get(k) || []), l]); }
  st.cmpIdx = { porModelo, quase: new Map(), porChave: new Map(linhas.map(l => [l.chave, l])), porCod: new Map(linhas.filter(l => /^\d{5,}$/.test(l.codigo || '')).map(l => [l.codigo.replace(/^0+/, ''), l])),
    porNome: new Map(linhas.map(l => [normalizaNome(`${l.nome} ${l.variacao || ''}`), l])), apelidos: new Map((st.cmp.apelidos || []).map(a => [a.texto, a.chave])) };
}
// custo final em R$: preço × dólar + markup do freteiro (mesma conta do pedido)
function cotCusto(c, preco) {
  if (c.moeda === 'BRL') return { custo: num(preco), mk: 0, semFaixa: false };
  const faixa = c.freteiro_id ? faixaPara(faixasCat(c.freteiro_id, c.categoria), preco) : null, mk = num(faixa?.percentual);
  return { custo: arred(num(preco) * num(c.cambio) * (1 + mk / 100)), mk, semFaixa: !!c.freteiro_id && !faixa };
}
const cotDias = c => Math.round((new Date(hojeISO() + 'T12:00') - new Date(new Date(c.criado_em).toLocaleDateString('sv') + 'T12:00')) / 864e5);
const cotOrigem = d => d.match(/\((br|us)\)|\b(us|br)\s*$/i)?.slice(1).find(Boolean)?.toUpperCase() || '';
function cotComparar() {
  cotIndices();
  const porK = new Map(), soltos = [], conc = new Map(), vistos = new Set();
  const linhaDe = (l, ap) => {
    const k = l ? l.chave : `novo|${ap.modelo}|${ap.mem}|${ap.rede}|${ap.semCor ? '' : ap.cor}`;
    if (!porK.has(k)) porK.set(k, { k, l, ap, ofertas: [] });
    return porK.get(k);
  };
  for (const c of st.cmp.cotacoes || []) {   // da mais nova para a mais velha
    const nome = normalizaNome(c.concorrente);
    if (c.tipo === 'concorrente' && vistos.has(nome)) continue;   // vale só a última lista de cada concorrente
    const rec = cotReconhecer(c.itens);
    if (c.tipo === 'concorrente') {
      vistos.add(nome);
      rec.forEach((r, j) => {
        const poe = (k, cor) => conc.set(k, [...(conc.get(k) || []), { nome: c.concorrente, p: num(c.itens[j].p), cor, dias: cotDias(c) }]);
        if (r.ap) poe(`${r.ap.modelo}|${r.ap.mem}|${r.ap.rede || r.ls[0]?.ap?.rede || ''}`, r.ap.semCor ? '' : r.ap.cor);
        else r.ls.forEach(l => poe(l.chave, ''));
      });
      continue;
    }
    rec.forEach((r, j) => {
      const i = c.itens[j], origem = cotOrigem(i.d);
      if (!r.ls.length && !r.ap) return soltos.push({ c, i, talvez: r.talvez });
      for (const x of r.ls.length ? r.ls.map(l => linhaDe(l, l.ap)) : [linhaDe(null, r.ap)]) {
        // já tem preço mais novo do mesmo fornecedor, freteiro e origem
        if (x.ofertas.some(o => o.c !== c && o.c.fornecedor_id === c.fornecedor_id && o.c.freteiro_id === c.freteiro_id && o.origem === origem)) continue;
        x.ofertas.push({ c, preco: num(i.p), qtd: i.q, origem, ...cotCusto(c, i.p) });
      }
    });
  }
  const min = num(st.cmp.regra?.margem_min ?? 2);
  const fecha = x => {
    x.ofertas.sort((a, b) => a.semFaixa - b.semFaixa || a.custo - b.custo);
    const ap = x.ap, todos = ap ? conc.get(`${ap.modelo}|${ap.mem}|${ap.rede || ''}`) || (ap.rede && conc.get(`${ap.modelo}|${ap.mem}|`)) || [] : conc.get(x.l?.chave) || [];
    const mesma = todos.filter(o => !o.cor || !ap || o.cor === ap.cor), base = mesma.length ? mesma : todos;
    x.conc = base.length ? base.reduce((a, b) => b.p < a.p ? b : a) : null; x.outraCor = !!x.conc && !mesma.length;
    x.meu = num(x.l?.preco); x.ref = Math.min(x.meu || Infinity, x.conc?.p || Infinity);
    const o = x.ofertas[0];
    x.margem = o && !o.semFaixa && isFinite(x.ref) ? (x.ref - o.custo) / o.custo * 100 : null;
    x.sinal = !o ? 'falta' : o.semFaixa ? 'faixa' : x.margem == null ? 'sempreco' : x.margem >= min - 1e-9 ? 'sim' : 'nao';
    return x;
  };
  for (const l of st.cmpLinhas) if (cmpQtd(l) > 0) linhaDe(l, l.ap);   // o que precisa comprar e ninguém cotou também aparece
  st.cotLinhas = [...porK.values()].map(fecha); st.cotSoltos = soltos;
}
const cotDolarTxt = c => num(c.cambio).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const cotNome = x => x.ap ? `${x.ap.modelo} ${x.ap.mem}${x.ap.rede ? ' ' + x.ap.rede : ''}`.replace(/\b[a-z]/g, c => c.toUpperCase()) + (x.ap.semCor && !x.l ? '' : ` ${x.ap.cor}`) : `${x.l.nome}${x.l.variacao ? ` (${x.l.variacao})` : ''}`;
const cotQuem = c => c.tipo === 'concorrente' ? c.concorrente : cpPor(c.fornecedor_id)?.nome || 'Fornecedor';

function cotRevisao() {
  const its = st.cot.itens, forn = st.cot.tipo === 'fornecedor';
  $('cotRevisao').hidden = !its.length; if (!its.length) { $('cotLinhas').innerHTML = ''; return; }
  if (!st.cmpIdx) cotIndices();
  const rec = cotReconhecer(its.map(i => ({ d: i.descricao, c: i.codigo })));
  $('cotLinhas').innerHTML = its.map((x, k) => { const r = rec[k];
    const eh = r.ls.length ? `<span class="pill ok">${r.ls.length > 1 ? `${r.ls.length} produtos` : esc(cotNome({ l: r.ls[0], ap: r.ls[0].ap }))}</span>` : r.ap ? '<span class="pill semcom">sem cadastro</span>' : '<span class="pill pend">não reconhecido</span>';
    return `<tr data-k="${k}" class="${x.ok ? '' : 'desligado'} ${x.revisar || !(x.preco > 0) ? 'revisar' : ''}"><td><input type="checkbox" data-f="ok" ${x.ok ? 'checked' : ''} aria-label="Incluir"></td>
      <td><input class="imp-in" data-f="descricao" value="${esc(x.descricao)}" style="width:100%;min-width:260px" aria-label="Produto">${x.motivo ? `<small class="motivo">${esc(x.motivo)}</small>` : ''}</td><td>${eh}</td>
      <td class="v" ${forn ? '' : 'hidden'}><input class="imp-in num" data-f="qtd" value="${x.qtd > 0 ? x.qtd : ''}" inputmode="numeric" style="width:58px;text-align:right" aria-label="Quantidade"></td>
      <td class="v"><input class="imp-in num" data-f="preco" value="${x.preco > 0 ? esc(paraCampo(x.preco)) : ''}" placeholder="?" inputmode="decimal" style="width:92px;text-align:right" aria-label="Preço"></td></tr>`; }).join('');
  $('cotThQtd').hidden = !forn; $('cotTodos').checked = its.every(x => x.ok);
  cotTotal();
}
function cotTotal() {
  const sel = st.cot.itens.filter(x => x.ok), soma = sel.reduce((t, x) => t + (x.qtd > 0 && x.preco > 0 ? x.qtd * x.preco : 0), 0), T = st.cot.total, m = $('cotTotalMsg');
  $('cotSalvar').textContent = `Salvar ${sel.length} item(ns)`; m.className = 'ajuda'; m.textContent = '';
  if (!T || st.cot.tipo !== 'fornecedor') return;
  const bate = centavos(T) === centavos(soma), f = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  m.className = `ajuda ${bate ? 'certo' : 'erro'}`; m.textContent = bate ? `✓ A soma bate com o total da imagem (${f(T)}).` : `A soma dá ${f(soma)} e o total da imagem é ${f(T)}. Confira quantidades e preços.`;
}
function renderCotacoes() {
  st.cot ??= cotNova();
  const forn = st.cot.tipo === 'fornecedor', real = $('cotMoeda').value === 'BRL', cps = st.contrapartes.filter(c => c.ativo !== false);
  document.querySelectorAll('#cotTipo button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === st.cot.tipo));
  document.querySelectorAll('#cotForm [data-so]').forEach(e => { const s = e.dataset.so; e.hidden = s === 'conc' ? forn : !forn || (s === 'usd' && real) || (s === 'zen' && (ehStorys() || real)); });
  const opc = (id, tipos, vazio) => { const v = $(id).value; $(id).innerHTML = `<option value="">${vazio}</option>${cps.filter(c => tipos.includes(c.tipo)).map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}`; $(id).value = v; };
  opc('cotForn', ['fornecedor', 'freteiro'], 'Escolha…'); opc('cotFret', ['freteiro'], 'Sem freteiro');
  const cat = $('cotCat'); if (cat.dataset.g !== String(grupoCompras())) { cat.dataset.g = grupoCompras(); cat.innerHTML = catsDaLoja().map(c => `<option value="${c}">${c[0].toUpperCase() + c.slice(1)}</option>`).join(''); }
  const cots = st.cmp?.cotacoes || [];
  $('cotConcLista').innerHTML = [...new Set(cots.filter(c => c.tipo === 'concorrente').map(c => c.concorrente))].map(n => `<option value="${esc(n)}">`).join('');
  if (document.activeElement !== $('cotMargem')) $('cotMargem').value = paraCampo(num(st.cmp?.regra?.margem_min ?? 2));
  if (!st.cmp?.regra) return;
  cotComparar(); cotRevisao();

  const jaTem = new Set();
  $('cotAtivas').innerHTML = cots.map(c => { const d = cotDias(c), k = normalizaNome(c.concorrente), velha = c.tipo === 'concorrente' && jaTem.has(k); if (c.tipo === 'concorrente') jaTem.add(k);
    const info = c.tipo === 'concorrente' ? `concorrente${velha ? ' · já tem lista mais nova, esta não conta' : ''}` : c.moeda === 'BRL' ? 'em R$' : `dólar ${cotDolarTxt(c)} · ${c.freteiro_id ? `frete ${esc(cpPor(c.freteiro_id)?.nome || '')}` : 'sem freteiro'}`;
    return `<li><div><b>${esc(cotQuem(c))}</b><small>${info} · ${c.itens.length} item(ns)</small></div><span class="pill ${d > 3 ? 'pend' : 'semcom'}">${d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`}</span>
      ${c.moeda === 'USD' ? `<button type="button" class="btn" data-dolar="${c.id}">Mudar dólar</button>` : ''}<button type="button" class="btn" data-arq="${c.id}">Tirar</button></li>`; }).join('') || '<li class="vazio">Nenhuma ainda. Adicione a primeira cotação acima.</li>';

  const rot = l => `${l.nome}${l.variacao ? ` ${l.variacao}` : ''} [${l.chave}]`, so = st.cotSoltos;
  $('cotSoltos').hidden = !so.length;
  $('cotProdutos').innerHTML = so.length ? st.cmpLinhas.map(l => `<option value="${esc(rot(l))}">`).join('') : '';
  $('cotSoltosLinhas').innerHTML = so.slice(0, 100).map((s, k) => `<li data-k="${k}"><span>${esc(s.i.d)}<small>${esc(cotQuem(s.c))}</small></span><input class="imp-in" list="cotProdutos" placeholder="Qual produto é?" aria-label="Produto de ${esc(s.i.d)}" value="${s.talvez ? esc(rot(s.talvez)) : ''}"><button type="button" class="btn" data-ligar>É este</button></li>`).join('');
  renderCotTabela();
}
function renderCotTabela() {
  if (!st.cotLinhas) return;
  const f = st.cotFiltro || 'comprar', b = normalizaNome($('cotBusca').value), todas = st.cotLinhas;
  const passa = { comprar: x => x.l && cmpQtd(x.l) > 0 && x.ofertas.length, falta: x => !x.ofertas.length, todos: x => x.ofertas.length, sim: x => x.sinal === 'sim' };
  document.querySelectorAll('#cotFiltros button').forEach(e => { e.setAttribute('aria-pressed', e.dataset.f === f); e.querySelector('b').textContent = todas.filter(passa[e.dataset.f]).length; });
  const vis = todas.filter(passa[f]).filter(x => !b || b.split(' ').every(p => normalizaNome(`${cotNome(x)} ${x.l?.nome || ''} ${x.l?.codigo || ''}`).includes(p)))
    .sort((a, c) => (c.margem ?? -999) - (a.margem ?? -999) || cotNome(a).localeCompare(cotNome(c)));
  const oferta = (o, forte) => `<div class="cot-of ${forte ? 'melhor' : ''}"><span>${esc(cotQuem(o.c))}${o.origem ? ` <span class="pill faixa" title="Origem do aparelho">${o.origem}</span>` : ''}</span><b>${o.semFaixa ? '—' : brl(o.custo)}</b><small>${o.c.moeda === 'USD' ? `${usd(o.preco)} × ${cotDolarTxt(o.c)}${o.semFaixa ? ' · freteiro sem faixa de markup' : o.c.freteiro_id ? ` + ${pctFmt(o.mk)}` : ''}` : 'em R$'}${cotDias(o.c) > 3 ? ` · há ${cotDias(o.c)} dias` : ''}</small></div>`;
  const SINAL = { sim: ['ok', 'compensa'], nao: ['canc', 'não compensa'], sempreco: ['semcom', 'sem preço de venda'], faixa: ['pend', 'sem markup'], falta: ['pend', 'falta cotar'] };
  $('cotTabela').innerHTML = vis.slice(0, 300).map(x => { const [c, t] = SINAL[x.sinal];
    const melhores = new Set([...new Set(x.ofertas.map(o => o.origem))].map(og => x.ofertas.find(o => o.origem === og)));   // mais barato de cada origem (BR / US)
    return `<tr><td class="desc">${esc(cotNome(x))}${x.l ? `<small>estoque ${num(x.l.estoque)}${x.l.caminho ? ` + ${x.l.caminho} a caminho` : ''} · vendeu ${num(x.l.atual)} em ${st.cmp.an.dados.janela} dias</small>` : `<small>sem cadastro no ${ERP().nome}</small>`}</td>
      <td class="v">${x.l ? cmpQtd(x.l) || '—' : '—'}</td><td>${x.ofertas.map(o => oferta(o, melhores.has(o) && !o.semFaixa)).join('') || '<span style="color:var(--muted)">ninguém cotou</span>'}</td>
      <td class="v">${x.meu ? brl(x.meu) : '—'}</td><td class="v">${x.conc ? `${brl(x.conc.p)}<small>${esc(x.conc.nome)}${x.outraCor ? ' · outra cor' : ''}${x.conc.dias > 3 ? ` · há ${x.conc.dias} dias` : ''}</small>` : '—'}</td>
      <td class="v ${x.margem < 0 ? 'neg' : ''}">${x.margem == null ? '—' : `${x.margem.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%<small>${brl(x.ref - x.ofertas[0].custo)} por peça</small>`}<span class="pill ${c}">${t}</span>${x.sinal === 'nao' && x.conc && x.meu && x.conc.p < x.meu ? '<small class="motivo">concorrente vende mais barato que você</small>' : ''}</td></tr>`; }).join('')
    || `<tr><td colspan="6" style="color:var(--muted)">${st.cmp.cotacoes?.length ? 'Nada aqui com esse filtro.' : 'Adicione uma cotação para comparar.'}</td></tr>`;
  if (vis.length > 300) $('cotTabela').insertAdjacentHTML('beforeend', `<tr><td colspan="6" style="color:var(--muted)">Mostrando 300 de ${vis.length}. Use a busca.</td></tr>`);
}

$('cotTipo').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b) return; st.cot.tipo = b.dataset.t; renderCotacoes(); });
$('cotMoeda').addEventListener('change', () => renderCotacoes());
$('cotArqBtn').addEventListener('click', () => $('cotArq').click());
$('cotArq').addEventListener('change', e => { const a = [...e.target.files]; e.target.value = ''; if (a.length) cotLer(a); });
$('cotLer').addEventListener('click', () => { const t = $('cotTexto').value; if (t.trim()) cotLer(null, t); else $('cotErro').textContent = 'Cole o texto da lista primeiro.'; });
// Ctrl+V de um print direto na tela
document.addEventListener('paste', e => {
  if (st.view !== 'compras' || st.cmpAba !== 'cotar' || $('cotArqBtn').disabled) return;
  const a = [...(e.clipboardData?.files || [])]; if (a.length) { e.preventDefault(); cotLer(a); }
});
$('cotTodos').addEventListener('change', e => { st.cot.itens.forEach(x => { x.ok = e.target.checked; }); cotRevisao(); });
$('cotLinhas').addEventListener('input', e => {
  const tr = e.target.closest('tr'), f = e.target.dataset.f, x = tr && st.cot.itens[+tr.dataset.k]; if (!x || !f) return;
  if (f === 'ok') x.ok = e.target.checked; else if (f === 'qtd') x.qtd = parseInt(e.target.value, 10); else if (f === 'preco') x.preco = parseValor(e.target.value); else x.descricao = e.target.value;
  if (f !== 'ok') x.revisar = false;   // mexeu na linha = conferiu
  tr.className = `${x.ok ? '' : 'desligado'} ${x.revisar || !(x.preco > 0) ? 'revisar' : ''}`; cotTotal();
});
$('cotLinhas').addEventListener('change', e => { if (e.target.dataset.f === 'descricao') cotRevisao(); });
$('cotDescartar').addEventListener('click', () => { st.cot = cotNova(); cotStatus(''); $('cotErro').textContent = ''; cotRevisao(); });
$('cotSalvar').addEventListener('click', async () => {
  const erro = m => { $('cotErro').textContent = m; }, sel = st.cot.itens.filter(x => x.ok), forn = st.cot.tipo === 'fornecedor', emUsd = forn && $('cotMoeda').value === 'USD'; erro('');
  if (!sel.length) return erro('Marque ao menos um item.');
  const ruim = sel.find(x => !x.descricao.trim() || !(x.preco > 0)); if (ruim) return erro(`Confira o nome e o preço de "${ruim.descricao || 'item sem nome'}", ou desmarque a linha.`);
  const cambio = emUsd ? parseValor($('cotDolar').value) : 1, conc = $('cotConc').value.trim();
  if (forn && !$('cotForn').value) return erro('Escolha o fornecedor.');
  if (!forn && !conc) return erro('Digite o nome do concorrente.');
  if (emUsd && !(cambio >= 1 && cambio <= 20)) return erro('Digite o dólar desta cotação (ex.: 5,40).');
  const duv = sel.filter(x => x.revisar).length;
  if (duv && !confirm(`${duv} linha(s) em amarelo ainda não foram conferidas. Salvar mesmo assim?`)) return;
  $('cotSalvar').disabled = true;
  try {
    await q(sb.from('compras_cotacoes').insert({ grupo: grupoCompras(), tipo: st.cot.tipo, fornecedor_id: forn ? +$('cotForn').value : null, concorrente: forn ? null : conc,
      freteiro_id: emUsd && $('cotFret').value ? +$('cotFret').value : null, moeda: emUsd ? 'USD' : 'BRL', cambio, categoria: $('cotCat').value || 'celular',
      itens: sel.map(x => ({ d: x.descricao.trim(), c: x.codigo || '', q: x.qtd > 0 ? x.qtd : null, p: x.preco })) }));
    st.cot = cotNova(); cotStatus(''); await mostrar(); toast(forn ? 'Cotação salva.' : 'Lista do concorrente salva.');
  } catch (err) { erro(msgErro(err)); }
  $('cotSalvar').disabled = false;
});
$('cotAtivas').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const id = +(b.dataset.arq || b.dataset.dolar), c = st.cmp.cotacoes.find(x => x.id === id); if (!c) return;
  let muda;
  if (b.dataset.arq) { if (!confirm(`Tirar "${cotQuem(c)}" da comparação?`)) return; muda = { arquivada_em: new Date().toISOString() }; }
  else {
    const t = prompt(`Dólar da cotação de ${cotQuem(c)}:`, paraCampo(num(c.cambio))); if (t === null) return;
    const v = parseValor(t); if (!(v >= 1 && v <= 20)) return toast('Dólar inválido. Use, por exemplo, 5,40.'); muda = { cambio: v };
  }
  try { await q(sb.from('compras_cotacoes').update(muda).eq('id', id)); await mostrar(); } catch (err) { toast(msgErro(err)); }
});
$('cotFiltros').addEventListener('click', e => { const b = e.target.closest('button[data-f]'); if (!b) return; st.cotFiltro = b.dataset.f; renderCotTabela(); });
$('cotBusca').addEventListener('input', renderCotTabela);
$('cotMargem').addEventListener('change', async () => {
  const v = parseValor($('cotMargem').value); if (!(v >= 0 && v <= 100)) return toast('Margem mínima: de 0 a 100%.');
  try { await q(sb.from('compras_regras').update({ margem_min: v }).eq('id', grupoCompras())); await mostrar(); toast('Margem mínima salva.'); } catch (err) { toast(msgErro(err)); }
});
$('cotSoltosLinhas').addEventListener('click', async e => {
  const b = e.target.closest('[data-ligar]'); if (!b) return; const li = b.closest('li'), s = st.cotSoltos[+li.dataset.k], v = li.querySelector('input').value.trim();
  const l = st.cmpLinhas.find(x => v.endsWith(`[${x.chave}]`)); if (!l) return toast('Escolha um produto da lista que aparece ao digitar.');
  try {
    await q(sb.from('compras_apelidos').upsert({ grupo: grupoCompras(), texto: normalizaNome(s.i.d), chave: l.chave }, { onConflict: 'grupo,texto' }));
    await mostrar(); toast('Guardado: na próxima cotação esse nome já entra certo.');
  } catch (err) { toast(msgErro(err)); }
});

$('cmpFiltros').addEventListener('click', e => { const b = e.target.closest('button[data-f]'); if (!b) return; st.cmpFiltro = b.dataset.f; renderCompras(); });
$('cmpBusca').addEventListener('input', () => { if (st.cmp) renderCompras(); });
// só guarda a quantidade; a tabela não é redesenhada enquanto a pessoa digita
$('cmpCab').addEventListener('click', e => {
  const c = e.target.closest('[data-ord]')?.dataset.ord; if (!c) return;
  st.cmpOrd = { c, desc: st.cmpOrd?.c === c ? !st.cmpOrd.desc : c !== 'nome' };
  renderCompras(); document.querySelector(`#cmpCab [data-ord="${c}"]`)?.focus({ preventScroll: true });
});
$('cmpLinhas').addEventListener('input', e => {
  const ch = e.target.dataset?.ch; if (!ch) return;
  const t = e.target.value.trim(); (st.cmpQtd ??= {})[ch] = /^\d+$/.test(t) ? +t : 0; renderCmpTotal();
  const k = cmpGrupo(st.cmpLinhas.find(l => l.chave === ch) || {}), alvo = k && [...document.querySelectorAll('#cmpLinhas [data-g]')].find(c => c.dataset.g === k);
  if (alvo) alvo.textContent = cmpVisiveis().filter(l => cmpGrupo(l) === k).reduce((s, l) => s + cmpQtd(l), 0) || '';
});
$('cmpRegras').addEventListener('submit', async e => {
  e.preventDefault(); $('cmpErro').textContent = '';
  const prazo = $('cmpPrazo').value.trim(), cobertura = $('cmpCobertura').value.trim();
  if (!/^\d+$/.test(prazo) || +prazo > 90) return $('cmpErro').textContent = 'Prazo de entrega: de 0 a 90 dias.';
  if (!/^\d+$/.test(cobertura) || +cobertura < 1 || +cobertura > 180) return $('cmpErro').textContent = 'Dias de estoque: de 1 a 180.';
  if (Object.keys(st.cmpQtd || {}).length && !confirm('Recalcular apaga as quantidades que você digitou. Continuar?')) return;
  try {
    await q(sb.from('compras_regras').update({ prazo: +prazo, cobertura: +cobertura }).eq('id', grupoCompras()));
    st.cmpQtd = {}; await mostrar(); toast('Sugestão recalculada.');
  } catch (err) { $('cmpErro').textContent = msgErro(err); }
});
$('cmpAtualizar').addEventListener('click', async () => {
  const b = $('cmpAtualizar'), loja = EMPRESA; b.disabled = true; $('cmpErro').textContent = '';
  try {
    // na primeira vez a Story's tem centenas de vendas para abrir: vai em partes
    for (let k = 0, antes = Infinity; k < 20; k++) {
      const r = await chamarBling({ acao: 'compras_analise' });
      if (r.ok || EMPRESA !== loja) break;
      if (r.faltam >= antes) throw new Error(`A leitura do ${ERP().nome} não avançou. Tente de novo em alguns minutos.`);
      antes = r.faltam; b.textContent = `Lendo vendas: faltam ${r.faltam}…`;
    }
    if (EMPRESA === loja && st.view === 'compras') { await mostrar(); toast('Vendas e estoque atualizados.'); }
  } catch (err) { $('cmpErro').textContent = msgErro(err); }
  b.disabled = false; b.textContent = 'Atualizar';
});
$('cmpCopiar').addEventListener('click', async () => {
  const vao = st.cmpLinhas.filter(l => cmpQtd(l) > 0), grupos = new Map();
  for (const l of vao) { const k = cmpGrupo(l) || l.chave; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(l); }
  const txt = [...grupos].map(([k, ls]) => ls[0].ap ? `${k.toUpperCase()}\n${ls.map(l => `- ${l.ap.cor}: ${cmpQtd(l)}`).join('\n')}` : ls.map(l => `${cmpQtd(l)} x ${l.nome}${l.variacao ? ` (${l.variacao})` : ''}`).join('\n')).join(ehStorys() ? '\n\n' : '\n');
  try { await navigator.clipboard.writeText(`Bom dia! Pode me cotar, por favor?\n\n${txt}`); toast('Lista copiada. É só colar no WhatsApp.'); }
  catch { $('cmpErro').textContent = 'O navegador não deixou copiar. Tente de novo.'; }
});

// Bipe: o leitor de código de barras "digita" o código e aperta Enter.
// Código conhecido → +1 no "chegou agora" do item. Desconhecido → pergunta de qual item é.
function bipar(cod) {
  cod = String(cod || '').trim(); if (!cod) return;
  const msg = (t, ruim) => { $('bipeMsg').innerHTML = ruim ? `<span class="erro">${t}</span>` : t; };
  const campoCod = id => document.querySelector(`#itensLinhas .cod-barras[data-item="${id}"]`);
  const alvo = [...document.querySelectorAll('#itensLinhas .cod-barras')].find(i => i.value.trim() === cod);
  if (!alvo) {
    const livres = st.itens.filter(i => !campoCod(i.item_id)?.value.trim());
    const btnExtra = `<button type="button" class="btn" id="bipeExtra" data-cod="${esc(cod)}">Não está na nota: adicionar</button>`;
    if (!livres.length) { $('bipeMsg').innerHTML = `<span class="erro">O código ${esc(cod)} não é de nenhum item deste pedido.</span> ${btnExtra}`; return; }
    $('bipeMsg').innerHTML = `<span class="erro">Código ${esc(cod)} ainda não tem item.</span> É de qual?
      <select id="bipeItem">${livres.map(i => `<option value="${i.item_id}">${esc(i.descricao)}</option>`).join('')}</select>
      <button type="button" class="btn" id="bipeAssociar" data-cod="${esc(cod)}">Associar e contar</button> ${btnExtra}`;
    return;
  }
  const id = alvo.dataset.item, item = st.itens.find(i => i.item_id === +id);
  const qtd = document.querySelector(`#itensLinhas .qtd-chegada[data-item="${id}"]`);
  if (!qtd) return msg(`${esc(item.descricao)} já chegou completo.`, true);
  const n = (parseInt(qtd.value, 10) || 0) + 1;
  if (n > +qtd.dataset.max) return msg(`${esc(item.descricao)}: só faltavam ${qtd.dataset.max}. Esse bipe não foi contado.`, true);
  qtd.value = n;
  const tr = qtd.closest('tr'); tr.classList.remove('bipou'); void tr.offsetWidth; tr.classList.add('bipou');
  msg(`+1 ${esc(item.descricao)} — ${n} de ${qtd.dataset.max}`);
}
$('bipe').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault(); bipar($('bipe').value); $('bipe').value = '';
});
$('bipeMsg').addEventListener('click', e => {
  if (e.target.id === 'bipeExtra') return abrirExtra(e.target.dataset.cod);
  if (e.target.id !== 'bipeAssociar') return;
  const cod = e.target.dataset.cod, inp = document.querySelector(`#itensLinhas .cod-barras[data-item="${$('bipeItem').value}"]`);
  if (!inp) return;
  inp.value = cod; bipar(cod); $('bipe').focus();
});

// ---------- importar itens da foto da nota (leitura automática no navegador) ----------
// Usa o Tesseract.js (OCR gratuito, roda no próprio navegador; nada é enviado para fora).
// Baixado só na primeira leitura. Depois da leitura a pessoa confere numa tabela antes de gravar.
let impItens = [];
let tesseractPromessa = null;
function carregarTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!tesseractPromessa) tesseractPromessa = new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    s.onload = ok;
    s.onerror = () => { tesseractPromessa = null; falha(new Error('Não consegui baixar o leitor de imagem. Confira a internet.')); };
    document.head.append(s);
  });
  return tesseractPromessa;
}
// Cada leitura usa um pré-processamento e uma ampliação diferentes; os erros de uma não são os da outra,
// e combinarLeituras compara as duas. (Escolhidos testando com uma nota real do fornecedor.)
const LEITURAS_OCR = [{ modo: 'mediana', largura: 3400 }, { modo: 'normal', largura: 2800 }];
async function prepararImagem(bmp, modo, largura) {
  const escala = Math.max(1, Math.min(3, largura / bmp.width));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
  if (modo === 'cru') return c;   // imagem original, sem tratamento (para achar a linha selecionada)
  const img = g.getImageData(0, 0, c.width, c.height);
  ajustarPixels(img.data, c.width, c.height, modo);
  g.putImageData(img, 0, 0);
  return c;
}
function pixelsParaCanvas(im) {
  const c = document.createElement('canvas'); c.width = im.w; c.height = im.h;
  c.getContext('2d').putImageData(new ImageData(im.d, im.w, im.h), 0, 0);
  return c;
}
// "118.0000", "1,234.50", "118,00" → número (o último separador é o decimal, exceto "1.000" = mil)
function lerPrecoNota(s) {
  s = String(s).replace(/[^\d.,]/g, '');
  const ult = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (ult < 0) return Number(s);
  const dec = s.length - ult - 1, seps = (s.match(/[.,]/g) || []).length;
  if (dec === 3 && seps === 1) return Number(s.replace(/[.,]/g, ''));
  return Number(s.slice(0, ult).replace(/[.,]/g, '') + '.' + s.slice(ult + 1));
}
// Pré-processamento da imagem antes do OCR. d = RGBA da imagem (alterado no lugar).
//  'normal'  : cinza + clareia o fundo. Trecho de fundo escuro (letra branca em fundo preto, linha
//              selecionada no sistema do fornecedor) é invertido; fundo colorido (ciano) vira ~branco.
//  'binario' : preto e branco pelo fundo local (mediana de blocos): o que destoa do fundo vira letra.
function ajustarPixels(d, w, h, modo = 'normal') {
  const cinza = new Uint8ClampedArray(w * h);
  for (let p = 0, k = 0; p < cinza.length; p++, k += 4) cinza[p] = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2];
  // fundo de cada bloco = mediana dos pixels ao redor (a letra é minoria, então a mediana é o fundo)
  const bloco = Math.max(8, Math.round(w / 240)), bw = Math.ceil(w / bloco), bh = Math.ceil(h / bloco);
  // clara[]: a letra do bloco é mais clara que o fundo (letra branca em fundo escuro)?
  const med = new Uint8Array(bw * bh), clara = new Uint8Array(bw * bh), letra = new Uint8Array(bw * bh), hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    hist.fill(0); let n = 0;
    const y0 = Math.max(0, (by - 1) * bloco), y1 = Math.min(h, (by + 2) * bloco);
    const x0 = Math.max(0, (bx - 2) * bloco), x1 = Math.min(w, (bx + 3) * bloco);
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { hist[cinza[y * w + x]]++; n++; }
    let acc = 0, v = 0, p5 = -1, p50 = -1, p95 = -1;
    for (; v < 256; v++) {
      acc += hist[v];
      if (p5 < 0 && acc >= n * 0.05) p5 = v;
      if (p50 < 0 && acc * 2 >= n) p50 = v;
      if (p95 < 0 && acc >= n * 0.95) { p95 = v; break; }
    }
    const escura = p50 - p5, clr = p95 - p50, k = by * bw + bx;
    med[k] = p50;
    clara[k] = Math.max(escura, clr) < 30 ? (p50 < 100 ? 1 : 0) : (clr > escura ? 1 : 0);
    letra[k] = clara[k] ? 255 - p95 : p5;   // tom da letra (já invertido quando a letra é clara)
  }
  const fundoDe = (x, y) => med[((y / bloco) | 0) * bw + ((x / bloco) | 0)];
  const claraEm = (x, y) => clara[((y / bloco) | 0) * bw + ((x / bloco) | 0)];
  if (modo === 'binario') {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x, dif = Math.abs(cinza[p] - fundoDe(x, y));
      const v = 255 - Math.max(0, Math.min(255, (dif - 35) * 255 / 50));
      d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = v;
    }
    return;
  }
  if (modo === 'mediana' || modo === 'contraste') {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x, b = ((y / bloco) | 0) * bw + ((x / bloco) | 0);
      let f = med[b], v = cinza[p];
      if (clara[b]) { v = 255 - v; f = 255 - f; }   // letra clara em fundo escuro → inverte
      if (modo === 'mediana') v = Math.min(255, v * 235 / Math.max(f, 1));
      else {
        // estica do tom da letra (preto) até o fundo (branco): pega letra de pouco contraste (ex.: fundo ciano)
        const lo = letra[b], faixa = f - lo;
        v = faixa < 25 ? 255 : Math.max(0, Math.min(255, (v - lo) * 255 / faixa));
      }
      d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = v;
    }
    return;
  }
  const raio = Math.max(20, Math.round(w / 60)), soma = new Float64Array(w + 1);
  for (let y = 0; y < h; y++) {
    const base = y * w;
    for (let x = 0; x < w; x++) soma[x + 1] = soma[x] + cinza[base + x];
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - raio), b = Math.min(w, x + raio + 1);
      let fundo = (soma[b] - soma[a]) / (b - a), v = cinza[base + x];
      if (fundo < 80) { v = 255 - v; fundo = 255 - fundo; }   // vizinhança escura → inverte
      v = Math.min(255, v * 235 / Math.max(fundo, 1));         // fundo vira ~branco, letra continua escura
      const k = (base + x) * 4; d[k] = d[k + 1] = d[k + 2] = v;
    }
  }
}
// ---------- linha selecionada na tela do fornecedor ----------
// O sistema do fornecedor pinta a linha do cursor (letra branca em fundo preto, letra escura em ciano...).
// acharSelecao acha essas faixas; lerFaixaPixels recorta a faixa e separa a letra do fundo pela COR
// (não pelo brilho), amplia e devolve uma imagem preto no branco só daquela linha, para ler à parte.
function medianaCanal(hist, n) { let a = 0; for (let v = 0; v < 256; v++) { a += hist[v]; if (a * 2 >= n) return v; } return 255; }
function acharSelecao(d, w, h) {
  // cor de fundo de cada bloco 4×4 = mediana da vizinhança 20×20 (a letra é minoria e não conta)
  const B = 4, bw = Math.floor(w / B), bh = Math.floor(h / B), cor = new Uint8Array(bw * bh * 3);
  const hr = new Uint32Array(256), hg = new Uint32Array(256), hb = new Uint32Array(256);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    hr.fill(0); hg.fill(0); hb.fill(0); let n = 0;
    for (let y = Math.max(0, (by - 2) * B); y < Math.min(h, (by + 3) * B); y += 2) for (let x = Math.max(0, (bx - 2) * B); x < Math.min(w, (bx + 3) * B); x += 2) {
      const p = (y * w + x) * 4; hr[d[p]]++; hg[d[p + 1]]++; hb[d[p + 2]]++; n++;
    }
    const k = (by * bw + bx) * 3;
    cor[k] = medianaCanal(hr, n); cor[k + 1] = medianaCanal(hg, n); cor[k + 2] = medianaCanal(hb, n);
  }
  // fundo da tabela = cor de bloco mais comum
  const conta = new Map();
  for (let k = 0; k < cor.length; k += 3) { const c = (cor[k] >> 4) << 8 | (cor[k + 1] >> 4) << 4 | (cor[k + 2] >> 4); conta.set(c, (conta.get(c) || 0) + 1); }
  const top = [...conta.entries()].sort((a, b) => b[1] - a[1])[0][0];
  // cor exata: média dos blocos daquela faixa de cor
  let fr = 0, fg = 0, fb = 0, nt = 0;
  for (let k = 0; k < cor.length; k += 3) if (((cor[k] >> 4) << 8 | (cor[k + 1] >> 4) << 4 | (cor[k + 2] >> 4)) === top) { fr += cor[k]; fg += cor[k + 1]; fb += cor[k + 2]; nt++; }
  fr = Math.round(fr / nt); fg = Math.round(fg / nt); fb = Math.round(fb / nt);
  const dif = new Uint8Array(bw * bh);
  for (let i = 0; i < dif.length; i++) dif[i] = Math.hypot(cor[i * 3] - fr, cor[i * 3 + 1] - fg, cor[i * 3 + 2] - fb) > 60 ? 1 : 0;
  // trechos horizontais de cor diferente (pelo menos 6 blocos seguidos) em cada linha de blocos
  const trechos = [];
  for (let by = 0; by < bh; by++) {
    const l = [];
    for (let bx = 0; bx < bw;) {
      if (!dif[by * bw + bx]) { bx++; continue; }
      let e = bx; while (e < bw && dif[by * bw + e]) e++;
      if (e - bx >= 6) l.push([bx, e]);
      bx = e;
    }
    trechos.push(l);
  }
  // faixa = linhas de blocos seguidas com trechos; altura de uma linha de texto; acima e abaixo o fundo é o normal
  const faixas = [];
  for (let by = 0; by < bh;) {
    if (!trechos[by].length) { by++; continue; }
    let e = by; while (e < bh && trechos[e].length) e++;
    const alt = (e - by) * B;
    if (alt >= 8 && alt <= Math.max(h * 0.08, 44)) {
      const livre = (yy, [x0, x1]) => {
        if (yy < 0 || yy >= bh) return true;
        let n = 0; for (let x = x0; x < x1; x++) n += dif[yy * bw + x];
        return n / (x1 - x0) <= 0.3;
      };
      const isolada = trechos.slice(by, e).flat().some(t => livre(by - 2, t) && livre(e + 1, t));
      if (isolada) {
        // borda exata: linhas de pixel em que a maior parte do trecho tem a cor da seleção
        const meio = Math.floor((by + e) / 2), t = trechos[meio].slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0] || trechos[by][0];
        // cor da seleção = cor de pixel mais frequente no trecho que NÃO é o fundo da tabela
        const conta2 = new Map();
        for (let y = by * B; y < e * B; y++) for (let x = t[0] * B; x < t[1] * B; x++) {
          const p = (y * w + x) * 4;
          if (Math.hypot(d[p] - fr, d[p + 1] - fg, d[p + 2] - fb) < 50) continue;
          const c = (d[p] >> 4) << 8 | (d[p + 1] >> 4) << 4 | (d[p + 2] >> 4);
          const q = conta2.get(c) || [0, 0, 0, 0]; q[0]++; q[1] += d[p]; q[2] += d[p + 1]; q[3] += d[p + 2]; conta2.set(c, q);
        }
        const mc = [...conta2.values()].sort((a, b) => b[0] - a[0])[0] || [1, fr, fg, fb];
        const hc = [mc[1] / mc[0], mc[2] / mc[0], mc[3] / mc[0]];
        const naCor = y => {
          let n = 0, tot = 0;
          for (let x = t[0] * B; x < t[1] * B; x += 2) { const p = (y * w + x) * 4; tot++; if (Math.hypot(d[p] - hc[0], d[p + 1] - hc[1], d[p + 2] - hc[2]) < 70) n++; }
          return n / tot > 0.35;
        };
        // começa numa linha que tem a cor da seleção (perto do meio da faixa)
        let y0 = meio * B + 2;
        for (let dy = 0; dy < (e - by) * B && !naCor(y0); dy++) y0 = meio * B + 2 + (dy % 2 ? dy : -dy);
        let y1 = y0;
        while (y0 > Math.max(0, by * B - 16) && naCor(y0 - 1)) y0--;
        while (y1 < Math.min(h - 1, e * B + 16) && naCor(y1 + 1)) y1++;
        if (y1 - y0 < 6) { y0 = by * B; y1 = e * B; }
        faixas.push({ y0: Math.max(0, y0 - 1), y1: Math.min(h, y1 + 2), yRel: (y0 + y1) / 2 / h, fundo: [fr, fg, fb] });
      }
    }
    by = e;
  }
  return faixas;
}
function ampliar(d, w, h, esc) {
  const W = Math.round(w * esc), H = Math.round(h * esc), o = new Uint8ClampedArray(W * H * 4);
  for (let Y = 0; Y < H; Y++) {
    const fy = Math.min(h - 1, Math.max(0, (Y + 0.5) / esc - 0.5)), y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
    for (let X = 0; X < W; X++) {
      const fx = Math.min(w - 1, Math.max(0, (X + 0.5) / esc - 0.5)), x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
      const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4, p = (Y * W + X) * 4;
      for (let ch = 0; ch < 3; ch++) o[p + ch] = (d[a + ch] * (1 - tx) + d[b + ch] * tx) * (1 - ty) + (d[c + ch] * (1 - tx) + d[e + ch] * tx) * ty;
      o[p + 3] = 255;
    }
  }
  return { d: o, w: W, h: H };
}
// fator < 1 pega letra mais fraca; > 1 só a mais forte (tenta variações se a 1ª leitura falhar)
function lerFaixaPixels(d, w, h, faixa, fator = 1) {
  const ya = Math.max(0, faixa.y0), yb = Math.min(h, faixa.y1), hh = yb - ya;
  const [tr, tg, tb] = faixa.fundo || [255, 255, 255];   // fundo normal da tabela (as bordas da faixa)
  const A = ampliar(d.subarray(ya * w * 4, yb * w * 4), w, hh, Math.max(2, Math.min(4, 90 / hh)));
  // fundo de cada pedaço (coluna estreita da faixa) = cor dominante dele (a letra é minoria)
  const B = Math.max(8, Math.round(A.h / 3)), nb = Math.ceil(A.w / B), fundo = new Uint8Array(nb * 3);
  for (let bx = 0; bx < nb; bx++) {
    const conta = new Map();
    for (let y = 0; y < A.h; y += 2) for (let x = bx * B; x < Math.min(A.w, (bx + 1) * B); x += 2) {
      const p = (y * A.w + x) * 4, c = (A.d[p] >> 3) << 10 | (A.d[p + 1] >> 3) << 5 | (A.d[p + 2] >> 3);
      const e = conta.get(c) || [0, 0, 0, 0]; e[0]++; e[1] += A.d[p]; e[2] += A.d[p + 1]; e[3] += A.d[p + 2]; conta.set(c, e);
    }
    const top = [...conta.values()].sort((a, b) => b[0] - a[0])[0] || [1, tr, tg, tb];
    fundo[bx * 3] = top[1] / top[0]; fundo[bx * 3 + 1] = top[2] / top[0]; fundo[bx * 3 + 2] = top[3] / top[0];
  }
  const dist = new Float32Array(A.w * A.h);
  for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
    const p = y * A.w + x, bx = (x / B) | 0, r = A.d[p * 4], g = A.d[p * 4 + 1], b = A.d[p * 4 + 2];
    // distância ao fundo mais próximo: o do pedaço, o dos pedaços vizinhos (troca de célula) ou o normal da tabela
    let m = Math.hypot(r - tr, g - tg, b - tb);
    for (let j = Math.max(0, bx - 1); j <= Math.min(nb - 1, bx + 1); j++) m = Math.min(m, Math.hypot(r - fundo[j * 3], g - fundo[j * 3 + 1], b - fundo[j * 3 + 2]));
    dist[p] = m;
  }
  // contraste de cada trecho = percentil 97 da distância ao fundo. A letra é o que passa da metade do
  // contraste DO TRECHO: assim letra fraca (escura em ciano) e forte (branca em preto) saem iguais.
  const contraste = new Float32Array(nb), hd = new Uint32Array(442);
  for (let bx = 0; bx < nb; bx++) {
    hd.fill(0); let n = 0;
    for (let y = 0; y < A.h; y++) for (let x = Math.max(0, (bx - 1) * B); x < Math.min(A.w, (bx + 2) * B); x++) { hd[dist[y * A.w + x] | 0]++; n++; }
    let a = 0, v = 0; for (; v < 442; v++) { a += hd[v]; if (a >= n * 0.97) break; }
    contraste[bx] = v;
  }
  const M = 24, W = A.w + 2 * M, H = A.h + 2 * M, o = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
    const c = contraste[(x / B) | 0];
    if (c < 30) continue;                                    // trecho sem letra
    // tom de cinza suave (não preto/branco puro): o próprio OCR decide a borda da letra, o que preserva traço fino
    const lo = Math.max(14, c * 0.18 * fator), hi = Math.max(lo + 12, c * 0.55 * fator);
    const v = 255 - Math.max(0, Math.min(255, (dist[y * A.w + x] - lo) * 255 / (hi - lo)));
    const p = ((y + M) * W + x + M) * 4; o[p] = o[p + 1] = o[p + 2] = v;
  }
  // células: trechos seguidos com a mesma cor de fundo (código, nome, qtd, preço...). Cada uma é lida
  // sozinha, porque o OCR costuma pular número curto isolado entre as bordas das células.
  const cel = [];
  for (let bx = 0; bx < nb;) {
    let e = bx + 1;
    while (e < nb && Math.hypot(fundo[e * 3] - fundo[bx * 3], fundo[e * 3 + 1] - fundo[bx * 3 + 1], fundo[e * 3 + 2] - fundo[bx * 3 + 2]) < 40) e++;
    cel.push([bx, e]); bx = e;
  }
  const largas = cel.filter(([a, b]) => (b - a) * B >= A.h * 0.9);   // borda/linha fina não é célula
  const celulas = largas.map(([a, b]) => ({ x0: Math.max(0, a * B + M - 6), x1: Math.min(W, b * B + M + 6) }));
  return { d: o, w: W, h: H, celulas };
}
// Recorta uma célula da faixa já tratada (com margem branca) para ler sozinha
function recortarCelula(im, c) {
  const M = 24, w = c.x1 - c.x0, W = w + 2 * M, o = new Uint8ClampedArray(W * im.h * 4).fill(255);
  for (let y = 0; y < im.h; y++) o.set(im.d.subarray((y * im.w + c.x0) * 4, (y * im.w + c.x1) * 4), (y * W + M) * 4);
  return { d: o, w: W, h: im.h };
}
// Melhor item entre as tentativas de leitura de uma faixa.
// tentativas = [[texto da célula 1, célula 2, ...], ...] (uma lista por limiar testado).
// Monta também uma linha escolhendo, célula por célula, a leitura mais confiável:
// célula de número → o número válido mais repetido (empate: o mais comprido); célula de texto → o mais repetido.
function itemDaFaixa(tentativas) {
  const limpa = t => String(t || '').replace(/[|[\]{}_=~«»—®“”]+/g, ' ').replace(/\s+/g, ' ').trim();
  const comoNumero = t => { const s = limpa(t).replace(/\s/g, '').replace(/[Oo¢€©]/g, '0').replace(/[Il]/g, '1').replace(/[Ss]/g, '5'); return /^\d[\d.,-]*\d$|^\d$/.test(s) ? s : null; };
  const nCel = Math.max(0, ...tentativas.map(t => t.length));
  const escolhidas = [];
  for (let c = 0; c < nCel; c++) {
    const cands = tentativas.map(t => limpa(t[c])).filter(Boolean);
    if (!cands.length) continue;
    const nums = cands.map(comoNumero).filter(Boolean);
    if (nums.length && nums.length * 2 >= cands.length) {
      const r = maisComum(nums);
      escolhidas.push(r.empate ? nums.slice().sort((a, b) => b.length - a.length)[0] : r.valor);
    } else {
      const textos = cands.filter(t => /[a-z]{2}/i.test(t));
      if (textos.length) escolhidas.push(maisComum(textos).valor);
    }
  }
  const linhas = [escolhidas.join('   '), ...tentativas.map(t => t.map(limpa).filter(Boolean).join('   '))];
  const its = linhas.flatMap(l => lerLinhasNota(l)).filter(i => !i.ilegivel && i.preco >= 0 && i.qtd > 0);
  return its.find(i => i.confere) || its.find(i => i.codigo) || its[0] || null;
}
// Põe na lista as linhas lidas à parte: completa/corrige a linha em dúvida correspondente ou,
// se a linha nem apareceu, insere no lugar dela.
function encaixarSelecao(saida, lidas, dicionario) {
  const nomes = saida.map(i => i.descricao);
  const tams = saida.map(i => i.codigo.length).filter(Boolean), tamModa = maisComum(tams).valor;
  for (const { item: f0, yRel } of lidas) {
    if (!(f0.preco >= 0) || !(f0.qtd > 0) || !f0.descricao) continue;
    const f = corrigirNomes([f0], nomes.concat(f0.descricao), dicionario)[0];
    // pontas do nome: tira pedacinhos soltos (até 2 letras ou só números) que não aparecem em outra linha
    // nem no dicionário — costumam ser a borda da célula lida como letra
    const cont = contarPalavras(nomes, dicionario), p = f.descricao.split(' ');
    const sujeira = t => (cont.get(t) || 0) < 2 && (t.length <= 2 || !/[a-z]/i.test(t));
    while (p.length > 1 && sujeira(p[0])) p.shift();
    while (p.length > 1 && sujeira(p[p.length - 1])) p.pop();
    f.descricao = p.join(' ');
    const aplicar = r => {
      const motivos = [];
      if (!f.confere) motivos.push('linha selecionada na tela, lida à parte: confira quantidade e preço');
      // código do fornecedor só serve para casar as linhas (não aparece nem é gravado)
      const codOk = f.codigo && (!tamModa || f.codigo.length === tamModa);
      Object.assign(r, { qtd: f.qtd, preco: f.preco, descricao: f.descricao, revisar: motivos.length > 0, motivo: motivos.join(' · ') });
      if (!r.codigo && codOk) r.codigo = f.codigo;
    };
    const igual = saida.find(r => f.codigo && r.codigo === f.codigo);
    if (igual) { if (igual.revisar) aplicar(igual); continue; }
    const duvida = saida.filter(r => r.revisar).map(r => ({ r, s: parecido(r.descricao, f.descricao) + (r.codigo && f.codigo && difUmDigito(r.codigo, f.codigo) ? 0.5 : 0) }))
      .sort((a, b) => b.s - a.s)[0];
    if (duvida && duvida.s >= 0.5) { aplicar(duvida.r); continue; }
    // linha nova só se não for repetição de uma que já está na lista (código lido diferente, mesmo produto)
    const repetida = saida.some(r => r.qtd === f.qtd && centavos(r.preco) === centavos(f.preco) && parecido(r.descricao, f.descricao) >= 0.6);
    if (!repetida && f.codigo && (!tamModa || f.codigo.length === tamModa)) {
      const r = { codigo: '', descricao: '', qtd: NaN, preco: NaN, ok: true };
      aplicar(r);
      saida.splice(Math.round(yRel * saida.length), 0, r);
    }
  }
  return saida;
}

// Cada linha da nota vira um item. Entende as colunas em qualquer ordem:
//   código  nome  qtd  preço  [total]          (ex.: sistema CEC/Consoft)
//   código  qtd  nome  preço  total  [devol.]  (ex.: Datajal)
// Quando a linha tem o total, qtd × preço = total é a prova de que a leitura está certa ("confere").
// Linha que parece produto mas não deu para ler entra sem qtd/preço — nunca some calada.
function lerLinhasNota(texto) {
  // ¢ € © = o zero "com ponto no meio" das telas de sistema, lido errado
  const pareceNumero = t => /\d/.test(t) && /^[\dOoIlSs|.,¢€©-]+$/.test(t);
  const numero = t => pareceNumero(t) ? t.replace(/[Oo¢€©]/g, '0').replace(/[Il|]/g, '1').replace(/[Ss]/g, '5') : t;
  const ehNum = t => /^\d[\d.,]*$/.test(t) && !/[.,]{2}/.test(t);
  const ehInt = t => /^\d{1,5}$/.test(t);
  const comDecimal = t => /^\d[\d.,]*[.,]\d{2,4}$/.test(t);
  const ehCodigo = t => /^\d{3,14}(-\d{1,2})?$/.test(t);
  const temLetras = t => /[a-z]{2}/i.test(t);
  const perto = (a, b) => Math.abs(centavos(a) - centavos(b)) <= 1;
  let itens = [];
  for (const bruta of String(texto).split(/\r?\n/)) {
    if (/total/i.test(bruta) && !/^\s*\d{3,}/.test(bruta)) continue;   // linha de total da nota (rodapé)
    // lista colada no formato ["Nome", 15, 118.00]: tira aspas das pontas e a vírgula/ponto e vírgula
    // que separa as colunas ("15," vira "15"); vírgula de decimal ("118,00") não tem espaço depois, então fica
    const s = bruta.replace(/[|[\]{}_=~«»—]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ')
      .map(t => t.replace(/^["“”]+/, '').replace(/["“”]*[,;]?["“”]*$/, '')).filter(Boolean).map(numero);
    // sujeira depois do último valor (barra de rolagem, coluna cortada, "devol. 0")
    const ip = s.map(comDecimal).lastIndexOf(true);
    if (ip > 0 && s.slice(ip + 1).every(t => t.length <= 2)) s.length = ip + 1;
    // quantidade lida como "S" isolado = 5
    for (let j = 1; j < s.length; j++) if (/^[Ss]$/.test(s[j]) && s.slice(j + 1).length && s.slice(j + 1).every(ehNum)) s[j] = '5';
    let ok = false;
    if (s.length >= 3) {
      let i0 = 0, codigo = '', qtdAntes = NaN;
      if (ehCodigo(s[0])) { codigo = s[0]; i0 = 1; }
      if (codigo && ehInt(s[i0]) && s[i0 + 1] && temLetras(s[i0 + 1])) qtdAntes = parseInt(s[i0++], 10);
      let k = s.length;
      while (k > i0 && ehNum(s[k - 1])) k--;
      const nums = s.slice(k), v = nums.map(lerPrecoNota), n = nums.length;
      let qtd = NaN, preco = NaN, fim = k, confere = false, txtPreco = '', naoBate = false;
      const usar = (q, a, f) => { qtd = q; preco = v[a]; txtPreco = nums[a]; fim = k + f; };
      if (qtdAntes > 0) {
        achar: for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++)
          if (comDecimal(nums[b]) && perto(qtdAntes * v[a], v[b])) { usar(qtdAntes, a, a); confere = true; break achar; }
        if (!confere) { const a = nums.findIndex(comDecimal); if (a >= 0) { usar(qtdAntes, a, a); naoBate = n - a >= 2; } }
      } else {
        for (let a = 0; a + 2 < n; a++)
          if (ehInt(nums[a]) && perto(v[a] * v[a + 1], v[a + 2])) { usar(v[a], a + 1, a); confere = true; break; }
        if (!confere) {
          if (n >= 3 && ehInt(nums[n - 3]) && comDecimal(nums[n - 2]) && comDecimal(nums[n - 1])) { usar(v[n - 3], n - 2, n - 3); naoBate = true; }
          else if (n >= 2 && ehInt(nums[n - 2])) usar(v[n - 2], n - 1, n - 2);
          else if (n >= 2 && comDecimal(nums[n - 2]) && comDecimal(nums[n - 1])) { usar(NaN, n - 2, n - 2); naoBate = true; }
          else if (n >= 1 && comDecimal(nums[n - 1])) usar(NaN, n - 1, n - 1);
        }
      }
      const ds = s.slice(i0, fim);
      // pontuação solta nas pontas (borda da linha destacada etc.); ")" fica se fecha um "(" do nome
      while (ds.length && !/[a-z0-9]/i.test(ds[ds.length - 1]) && !(ds[ds.length - 1] === ')' && ds.join(' ').includes('('))) ds.pop();
      while (ds.length && !/[a-z0-9]/i.test(ds[0]) && ds[0] !== '(') ds.shift();
      const descricao = ds.join(' ');
      if (temLetras(descricao) && descricao.length >= 3 && preco >= 0) {
        const dec = txtPreco.match(/[.,](\d+)$/);
        itens.push({ codigo, descricao, qtd, preco, casas: dec ? dec[1].length : 0, confere, naoBate, ok: true });
        ok = true;
      }
    }
    if (ok) continue;
    // parece produto mas não deu para separar quantidade/preço (ex.: linha destacada na tela)
    const util = bruta.replace(/<[^>]*>/g, ' ').replace(/[|[\]{}_=~«»—©®“”]+/g, ' ').replace(/\s+/g, ' ').trim();
    const ws = util.split(' ');
    if (util.length >= 30 && ws.filter(t => /\d/.test(t)).length >= 2 && ws.filter(t => /[a-z]{3}/i.test(t)).length >= 3) {
      const limpo = ws.slice();
      while (limpo.length && (limpo[limpo.length - 1].length <= 2 || !/[a-z0-9]{2}/i.test(limpo[limpo.length - 1]))) limpo.pop();
      while (limpo.length && limpo[0].length <= 2 && !/^\d{4,}$/.test(limpo[0])) limpo.shift();
      const cod = ehCodigo(limpo[0] || '') ? limpo.shift() : '';
      itens.push({ codigo: cod, descricao: limpo.join(' '), qtd: NaN, preco: NaN, casas: 0, ok: true, ilegivel: true });
    }
  }
  // Na maioria das notas toda linha de produto tem código. Se é o caso desta, linha sem código
  // (cabeçalho, nome do cliente, rodapé) só fica se for parecida com algum produto.
  const bons = itens.filter(i => !i.ilegivel), comCod = bons.filter(i => i.codigo);
  if (bons.length >= 3 && comCod.length / bons.length >= 0.6)
    itens = itens.filter(i => i.codigo || comCod.some(o => parecido(o.descricao, i.descricao) >= 0.4));
  itens.forEach((x, k) => { x.pos = k / Math.max(1, itens.length); });
  return itens;
}
// Total da nota no rodapé ("TOTAL..: 61 US$ 8,931.00", "TOTAL U$ 2.420,00"), para conferir a soma.
function lerTotalNota(texto) {
  const vals = [];
  for (const l of String(texto).split(/\r?\n/)) {
    if (!/total/i.test(l)) continue;
    for (const m of l.matchAll(/\d{1,3}(?:[.,]\d{3})*[.,]\d{2}(?!\d)/g)) vals.push(lerPrecoNota(m[0]));
  }
  if (!vals.length) return null;
  const r = maisComum(vals, (a, b) => centavos(a) === centavos(b));
  return { total: r.empate ? Math.max(...vals) : r.valor };
}

// ---------- várias leituras → uma lista conferida ----------
// Letras que o OCR troca por números (e vice-versa). Duas palavras com a mesma "chave" são a mesma
// palavra lida de jeitos diferentes (ex.: SOMP = 50MP, 3ZMP = 32MP, 46B = 4GB, 177 = 17T).
const chaveConf = t => t.toUpperCase().replace(/O/g, '0').replace(/[IL|]/g, '1').replace(/S/g, '5')
  .replace(/B/g, '8').replace(/Z/g, '2').replace(/G/g, '6').replace(/T/g, '7');
// chave mais solta: também junta letras que o OCR confunde entre si (I/L/T/1, E/F/C)
const chaveLetras = t => chaveConf(t).replace(/[7J!]/g, '1').replace(/[FC]/g, 'E').replace(/R/g, '8');
// chave sem a letra/número "lido duas vezes" (S50OMP → 50MP): só junta repetição que envolve um dígito
function chaveSemDuplo(t) {
  const k = chaveConf(t); let s = '';
  for (let i = 0; i < k.length; i++) {
    if (i > 0 && k[i] === k[i - 1] && (/\d/.test(t[i]) || /\d/.test(t[i - 1])) && t[i] !== t[i - 1]) continue;
    s += k[i];
  }
  return s;
}
const partesNome = s => String(s).split(/([ /+])/).filter(t => t !== '');
const ehSeparador = t => / |\/|\+/.test(t) && t.length === 1;
function contarPalavras(nomes, dicionario) {
  const cont = new Map();
  nomes.forEach(n => partesNome(n).forEach(t => { if (!ehSeparador(t)) cont.set(t, (cont.get(t) || 0) + 1); }));
  // palavra conhecida (dicionário) pesa como se tivesse aparecido mais 3 vezes — só se já está na nota
  if (dicionario) for (const t of cont.keys()) if (dicionario.has(t.toUpperCase())) cont.set(t, cont.get(t) + 3);
  if (dicionario) for (const t of dicionario) if (!cont.has(t)) cont.set(t, 3);
  return cont;
}
// Palavras comuns nas notas (celular e perfume). O app junta a isso os nomes dos itens já gravados.
const VOCAB_NOTAS = `CEL CELULAR SMARTPHONE XIAOMI REDMI POCO REALME SAMSUNG GALAXY MOTOROLA MOTO APPLE IPHONE INFINIX
  TECNO HONOR OPPO NOTE PRO PLUS MAX ULTRA LITE MINI DUAL GLOBAL LTE ANATEL LEICA DS SG BLACK WHITE BLUE GREEN GOLD SILVER
  GRAY GREY PURPLE PINK RED YELLOW BROWN ORANGE PRETO BRANCO AZUL VERDE DOURADO PRATA ROXO ROSA CINZA AMARELO
  LATTAFA ARMAF AFNAN HARAMAIN RASASI AJMAL ALHAMBRA MAISON WATANIAH ASSAD ASAD ELIXIR YARA KHAMRAH CLUB NUIT INTENSE
  INTENSO EDP EDT EDC PARFUM PERFUME EAU DE MEN MAN WOMAN WOMEN FEM MASC UNISEX ML BADEE OUD ATHEERI NEBRAS HAWAS
  RAYHAAN SUPREMACY THARWAH LONDON MAYAR ZIMAYA RABAB NICHE PRIDE GEMS ROSE BLANC NOIR`.split(/\s+/).filter(Boolean);
// Corrige palavras lidas errado usando as outras linhas da mesma nota:
// troca uma palavra rara pela forma frequente que tem a mesma chave.
function corrigirNomes(itens, todosNomes, dicionario) {
  const cont = contarPalavras(todosNomes, dicionario);
  const lista = [...cont.keys()];
  const troca = new Map();
  for (const t of lista) {
    const c = cont.get(t), kt = chaveConf(t), temLetra = /[a-z]/i.test(t);
    if (t.length < 2) continue;
    let melhor = null;
    for (const u of lista) {
      if (u === t) continue;
      const cu = cont.get(u);
      if (cu <= c || /[a-z]/i.test(u) !== temLetra) continue;
      const forte = cu >= Math.max(2, 2 * c);
      const ku = chaveConf(u);
      const igual = (forte && ku === kt)
        || (forte && Math.abs(u.length - t.length) <= 2 && chaveSemDuplo(u) === chaveSemDuplo(t))
        // letras parecidas (REAIME/RFAIME = REALME, XTAOMI = XIAOMI, EEL = CEL): só palavra que aparece 1 vez
        || (u.length === t.length && t.length >= 3 && chaveLetras(u) === chaveLetras(t)
            && (c <= 2 || (dicionario?.has(u.toUpperCase()) && !dicionario.has(t.toUpperCase()))));
      if (igual && (!melhor || cu > cont.get(melhor))) melhor = u;
    }
    if (melhor) troca.set(t, melhor);
  }
  return itens.map(i => {
    const novo = partesNome(i.descricao).map(t => troca.get(t) || t).join('');
    return novo === i.descricao ? i : { ...i, descricao: novo, corrigido: true };
  });
}
const palavrasDe = s => new Set(String(s).toUpperCase().split(/[ /+]+/).filter(t => t.length > 1).map(chaveConf));
function parecido(a, b) {
  const A = palavrasDe(a), B = palavrasDe(b); let comum = 0;
  A.forEach(t => { if (B.has(t)) comum++; });
  return comum / Math.max(1, Math.max(A.size, B.size));
}
const difUmDigito = (a, b) => a.length === b.length && [...a].filter((ch, k) => ch !== b[k]).length === 1;
const ultimaPalavra = s => chaveConf(String(s).split(' ').filter(t => /[a-z]{3}/i.test(t)).pop() || '');
function mesmoItem(g, it, exato) {
  const r = g.itens[0];
  if (it.codigo && r.codigo) {
    if (it.codigo === r.codigo) return true;
    // código com 1 dígito lido errado: mesmo nome (inclusive a cor, que costuma ser a última palavra)
    return !exato && difUmDigito(it.codigo, r.codigo) && parecido(it.descricao, r.descricao) >= 0.75
      && ultimaPalavra(it.descricao) === ultimaPalavra(r.descricao);
  }
  if (exato) return false;
  const pos = g.pos.reduce((t, p) => t + p, 0) / g.pos.length;
  const minimo = it.ilegivel && g.itens.every(i => i.ilegivel) ? 0.35 : 0.6;   // duas leituras ruins da mesma linha
  return Math.abs(pos - it.pos) < 0.06 && parecido(it.descricao, r.descricao) >= minimo;
}
function maisComum(vals, igual = (a, b) => a === b) {
  const grupos = [];
  vals.forEach(v => { const g = grupos.find(x => igual(x.v, v)); if (g) g.n++; else grupos.push({ v, n: 1 }); });
  grupos.sort((a, b) => b.n - a.n);
  return { valor: grupos[0]?.v, empate: grupos.length > 1 && grupos[0].n === grupos[1].n, varios: grupos.length > 1 };
}
// Junta as leituras (cada uma com um pré-processamento diferente) e marca o que ficou em dúvida.
// dicionario: Set de palavras em MAIÚSCULAS (VOCAB_NOTAS + nomes de itens já gravados)
function combinarLeituras(leituras, dicionario = new Set(VOCAB_NOTAS)) {
  const grupos = [];
  leituras.forEach((lista, li) => lista.forEach(it => {
    let g = grupos.find(x => !x.leituras.has(li) && mesmoItem(x, it, true)) || grupos.find(x => !x.leituras.has(li) && mesmoItem(x, it, false));
    if (!g) { g = { itens: [], leituras: new Set(), pos: [] }; grupos.push(g); }
    g.itens.push(it); g.leituras.add(li); g.pos.push(it.pos);
  }));
  // grupo só de linha ilegível, colado num grupo bom na mesma posição → é a mesma linha
  const media = g => g.pos.reduce((t, p) => t + p, 0) / g.pos.length;
  for (const g of grupos.filter(x => x.itens.every(i => i.ilegivel))) {
    const dono = grupos.find(o => o !== g && !o.morto && o.itens.some(i => !i.ilegivel) && Math.abs(media(o) - media(g)) < 0.03
      && [...g.leituras].every(l => !o.leituras.has(l))   // só junta se essa leitura não achou a linha boa
      && parecido(o.itens[0].descricao, g.itens[0].descricao) >= 0.4);
    if (dono) { dono.itens.push(...g.itens); dono.pos.push(...g.pos); g.morto = true; }
  }
  const vivos = grupos.filter(g => !g.morto).sort((a, b) => media(a) - media(b));
  const todosNomes = vivos.flatMap(g => g.itens.map(i => i.descricao));
  const cont = contarPalavras(todosNomes);
  // nota do nome: palavra que aparece em outra leitura/linha soma, palavra que só aparece ali (sujeira) desconta
  const apoio = s => partesNome(s).filter(t => !ehSeparador(t)).reduce((t, p) => t + ((cont.get(p) || 0) >= 2 ? 1 : -2), 0);
  const n = leituras.length;
  let saida = vivos.map(g => {
    const bons = g.itens.filter(i => !i.ilegivel), motivos = [];
    const cod = maisComum(g.itens.map(i => i.codigo).filter(Boolean));
    let qtd = maisComum(bons.map(i => i.qtd).filter(q => q > 0));
    let preco = maisComum(bons.map(i => i.preco).filter(p => p >= 0), (a, b) => centavos(a) === centavos(b));
    // nome: de preferência de uma leitura em que a linha "fechou" (qtd × preço = total separa bem o nome dos números)
    const candidatos = bons.some(i => i.confere) ? bons.filter(i => i.confere) : g.itens;
    const nome = candidatos.slice().sort((a, b) => apoio(b.descricao) - apoio(a.descricao))[0].descricao;
    // código: uma leitura pode ter lido o código com sujeira (ex.: "06200)"); compara os dígitos do começo da linha
    const codsBrutos = new Set(g.itens.map(i => i.codigo || (String(i.descricao).match(/^\D?(\d{4,14})\D?\s/) || [])[1]).filter(Boolean));
    // leitura em que qtd × preço = total da linha: está provada, vale ela
    const prova = maisComum(bons.filter(i => i.confere).map(i => `${i.qtd}|${centavos(i.preco)}`));
    if (prova.valor && !prova.varios) {
      const [q, c] = prova.valor.split('|');
      qtd = { valor: Number(q) }; preco = { valor: Number(c) / 100 };
    } else if (!bons.length) motivos.push('linha difícil de ler: complete quantidade e preço');
    else {
      if (qtd.valor === undefined) motivos.push('quantidade ilegível');
      else if (qtd.varios) motivos.push('quantidade lida diferente nas leituras');
      if (preco.valor === undefined) motivos.push('preço ilegível');
      else if (preco.varios) motivos.push('preço lido diferente nas leituras');
      if (bons.some(i => i.naoBate)) motivos.push('quantidade × preço não bate com o total da linha');
      if (g.leituras.size < n && n > 1) motivos.push(`lida em ${g.leituras.size} de ${n} leituras`);
    }
    return {
      codigo: cod.valor || '', descricao: nome, qtd: qtd.valor ?? NaN, preco: preco.valor ?? NaN,
      casas: bons[0]?.casas ?? 0, ok: true, motivos,
    };
  });
  saida = corrigirNomes(saida, todosNomes, dicionario);
  // linha ilegível: tira a sujeira das pontas (fica do 1º ao último pedaço que aparece em outras linhas)
  // e sugere a quantidade/preço da linha mais parecida (só como dica; não preenche sozinho)
  const contFinal = contarPalavras(saida.filter(i => !i.ilegivel).map(i => i.descricao));
  saida.forEach((i, k) => {
    if (!vivos[k].itens.every(x => x.ilegivel)) return;
    const p = partesNome(i.descricao), conhecida = t => !ehSeparador(t) && (contFinal.get(t) || 0) >= 2;
    const a = p.findIndex(conhecida), b = p.length - 1 - [...p].reverse().findIndex(conhecida);
    if (a >= 0) {
      let novo = p.slice(a, b + 1).join('');
      // palavra que quase sempre vem antes (ex.: "CEL" antes de "XIAOMI") e se perdeu na sujeira
      const antes = maisComum(saida.filter(o => !o.ilegivel).map(o => { const q = partesNome(o.descricao); const j = q.indexOf(p[a]); return j > 1 ? q[j - 2] : null; }).filter(Boolean)).valor;
      if (a > 0 && antes) novo = antes + ' ' + novo;
      i.descricao = novo;
    }
    const viz = saida.filter(o => o !== i && o.qtd > 0 && o.preco >= 0).sort((x, y) => parecido(y.descricao, i.descricao) - parecido(x.descricao, i.descricao))[0];
    if (viz) {
      // mesma estrutura de nome: palavra que não aparece em nenhuma outra linha vira a da linha parecida
      const pi = partesNome(i.descricao), pv = partesNome(viz.descricao);
      if (pi.length === pv.length && pi.every((t, j) => ehSeparador(t) === ehSeparador(pv[j]))) {
        const novo = pi.map((t, j) => !ehSeparador(t) && !(contFinal.get(t) >= 2) && contFinal.get(pv[j]) >= 2 ? pv[j] : t).join('');
        if (novo !== i.descricao) { i.descricao = novo; i.motivos.push('nome completado pela linha parecida'); }
      }
      i.motivos.push(`a mais parecida é ${viz.qtd} × ${String(viz.preco).replace('.', ',')}`);
    }
  });
  // conferências pelo padrão da própria nota
  // tamanho do código só é conferido quando a nota tem um padrão claro (80% dos códigos com o mesmo tamanho)
  const tams = saida.map(i => i.codigo.length).filter(Boolean), tamModa = maisComum(tams).valor;
  const tamCod = tams.length >= 4 && tams.filter(t => t === tamModa).length / tams.length >= 0.8 ? tamModa : null;
  const casas = maisComum(saida.filter(i => i.preco >= 0).map(i => i.casas)).valor;
  saida.forEach(i => {
    if (casas && i.preco >= 0 && i.casas !== casas) i.motivos.push('preço em formato diferente das outras linhas');
    i.revisar = i.motivos.length > 0;
    i.motivo = i.motivos.join(' · ');
    delete i.motivos; delete i.casas; delete i.corrigido;
  });
  return saida;
}
// Dicionário do leitor: palavras comuns + nomes dos itens já gravados nos pedidos (o leitor "aprende"
// com as notas anteriores, inclusive com as correções que a pessoa fez antes de gravar).
let dicionarioCache = null;
async function carregarDicionario() {
  if (dicionarioCache) return dicionarioCache;
  const dic = new Set(VOCAB_NOTAS);
  try {
    const itens = await q(sb.from('notas_itens').select('descricao').order('id', { ascending: false }).limit(3000));
    itens.forEach(i => String(i.descricao || '').toUpperCase().split(/[ /+]+/)
      .filter(t => t.length >= 3 && /[A-Z]/.test(t)).forEach(t => dic.add(t)));
  } catch (e) { console.warn('Dicionário: só as palavras comuns', e); }
  return (dicionarioCache = dic);
}
// Lista colada no formato "produto; quantidade; preço" (uma linha por item; tab também separa).
// Lida exatamente como veio: sem corrigir nomes nem juntar linhas. Devolve null se o texto não está nesse formato.
function lerListaColada(texto) {
  const linhas = String(texto).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const comSep = linhas.filter(l => /[;\t]/.test(l));
  if (!comSep.length || comSep.length < linhas.length / 2) return null;
  const itens = [];
  for (const l of comSep) {
    const c = l.split(/\s*[;\t]\s*/).map(x => x.trim().replace(/^["“”']+|["“”']+$/g, ''));
    while (c.length && !c[c.length - 1]) c.pop();
    if (c.length < 2) continue;
    if (/^(produto|descri|item|nome)/i.test(c[0]) && !/\d/.test(c[1] || '')) continue;   // cabeçalho
    const descricao = c[0].replace(/\s+/g, ' ');
    const qtd = /^\d+([.,]0+)?$/.test(c[1]) ? parseInt(c[1], 10) : NaN;
    const preco = c[2] && /\d/.test(c[2]) ? lerPrecoNota(c[2]) : NaN;
    const motivos = [];
    if (!(qtd > 0)) motivos.push('quantidade não entendida: ' + (c[1] || 'vazia'));
    if (!(preco >= 0)) motivos.push('preço não entendido: ' + (c[2] || 'vazio'));
    if (c.length > 3) motivos.push('linha com mais de 3 campos: confira');
    itens.push({ codigo: '', descricao, qtd, preco, ok: true, revisar: motivos.length > 0, motivo: motivos.join(' · ') });
  }
  return itens;
}
// Mesma linha lida duas vezes (duas leituras que não se juntaram, prints com trecho repetido, imagem lida de novo):
// mesmo código, ou nome igual/quase igual com a mesma quantidade e o mesmo preço. Fica a primeira.
function tirarRepetidos(novos, jaNaLista) {
  const chave = d => String(d).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).map(chaveConf).join(' ');
  const iguais = (a, b) => {
    if (a.codigo && b.codigo) return a.codigo === b.codigo;
    if (!(a.qtd === b.qtd && centavos(a.preco) === centavos(b.preco))) return false;
    return chave(a.descricao) === chave(b.descricao) || parecido(a.descricao, b.descricao) >= 0.85;
  };
  const ficam = [];
  let removidos = 0;
  for (const it of novos) {
    const dono = [...jaNaLista, ...ficam].find(o => iguais(o, it));
    if (!dono) { ficam.push(it); continue; }
    removidos++;
    // a repetida tinha a leitura certa e a que ficou estava em dúvida: fica a melhor
    if (dono.revisar && !it.revisar && ficam.includes(dono)) ficam[ficam.indexOf(dono)] = it;
  }
  return { itens: ficam, removidos };
}
function statusImp(t) { $('impStatus').hidden = !t; $('impStatus').textContent = t || ''; }
function limparImp() { impItens = []; statusImp(''); $('impErro').textContent = ''; $('impTexto').value = ''; $('impTotal').value = ''; delete $('impTotal').dataset.lido; $('impTextoBox').hidden = true; renderImp(); }
function renderImp() {
  $('impRevisao').hidden = !impItens.length;
  $('impTodos').checked = impItens.every(x => x.ok);
  $('impLinhas').innerHTML = impItens.map((x, k) => `<tr data-k="${k}" class="${x.ok ? '' : 'desligado'} ${emDuvida(x) ? 'revisar' : ''}">
      <td><input type="checkbox" data-f="ok" ${x.ok ? 'checked' : ''} aria-label="Incluir"></td>
      <td><input class="imp-in" data-f="descricao" value="${esc(x.descricao)}" style="width:100%;min-width:260px" aria-label="Item">${x.motivo ? `<small class="motivo">${esc(x.motivo)}</small>` : ''}</td>
      <td class="v"><input class="imp-in num" data-f="qtd" value="${x.qtd > 0 ? x.qtd : ''}" placeholder="?" inputmode="numeric" style="width:58px;text-align:right" aria-label="Quantidade"></td>
      <td class="v"><input class="imp-in num" data-f="preco" value="${x.preco >= 0 ? esc(paraCampo(x.preco)) : ''}" placeholder="?" inputmode="decimal" style="width:92px;text-align:right" aria-label="Preço unitário"></td>
      <td class="v" data-total>${x.qtd > 0 && x.preco >= 0 ? vNota(x.qtd * x.preco) : '—'}</td></tr>`).join('');
  totalImp();
}
// amarelo: o leitor ficou em dúvida e ninguém mexeu na linha ainda, ou falta quantidade/preço
const emDuvida = x => x.revisar || !(x.qtd > 0) || !(x.preco >= 0);
function totalImp() {
  const sel = impItens.filter(x => x.ok);
  const total = sel.reduce((t, x) => t + (x.qtd > 0 && x.preco >= 0 ? x.qtd * x.preco : 0), 0);
  const pecas = sel.reduce((t, x) => t + (x.qtd > 0 ? x.qtd : 0), 0);
  $('impAdicionar').textContent = `Adicionar ${sel.length} item(ns) · ${pecas} peça(s) · ${vNota(total)}`;
  // conferência com o total da nota (se a pessoa digitou)
  const nota = parseValor($('impTotal').value);
  $('impTotalMsg').className = 'ajuda';
  if (!(nota > 0)) { $('impTotalMsg').textContent = 'Digite o total da nota para conferir a soma.'; return; }
  const dif = centavos(total) - centavos(nota);
  const origem = $('impTotal').dataset.lido ? ' (total lido do rodapé da nota)' : '';
  if (!dif) { $('impTotalMsg').textContent = `✓ Soma bate com o total da nota${origem}.`; $('impTotalMsg').className = 'ajuda certo'; }
  else { $('impTotalMsg').textContent = `Soma ${vNota(total)}: ${dif > 0 ? 'sobra' : 'falta'} ${vNota(Math.abs(dif) / 100)} para bater com a nota.`; $('impTotalMsg').className = 'ajuda erro'; }
}
$('impTotal').addEventListener('input', () => { delete $('impTotal').dataset.lido; totalImp(); });
function mostrarLidos(lidos, origem, { exato = false } = {}) {
  const { itens: novos, removidos } = exato ? { itens: lidos, removidos: 0 } : tirarRepetidos(lidos, impItens);
  impItens.push(...novos); renderImp();
  const rep = removidos ? ` ${removidos} linha(s) repetida(s) tirada(s).` : '';
  const duvida = novos.filter(emDuvida).length;
  statusImp(novos.length
    ? `${novos.length} linha(s) lida(s) ${origem}.${rep} ${duvida ? `${duvida} em amarelo: o leitor ficou em dúvida (o motivo está embaixo do nome); confira essas com a nota.` : 'Nenhuma dúvida do leitor.'} Para garantir, digite o total da nota e veja se a soma bate.`
    : removidos ? `Nada novo ${origem}: ${removidos} linha(s) já estavam na lista.` : `Não encontrei itens ${origem}. Tente uma imagem mais nítida (print da tela é melhor que foto) ou cole a lista no formato produto; quantidade; preço.`);
}
// lê as imagens (arquivo ou canvas) e devolve { itens, total }; usado no pedido e nas cotações
async function ocrFotos(arquivos, status, limpar = t => t) {
    status('Preparando o leitor de imagem (a primeira vez demora um pouco)...');
    await carregarTesseract();
    let etapa = '';
    const worker = await Tesseract.createWorker('eng', 1, {
      logger: m => { if (m.status === 'recognizing text') status(`${etapa}... ${Math.round(m.progress * 100)}%`); },
    });
    // 6 = um bloco de texto uniforme (tabela): leu bem melhor que o automático nos testes
    await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '6' });
    const dic = await carregarDicionario();
    const novos = [];
    let totalNota = null;
    for (const [k, arq] of arquivos.entries()) {
      const bmp = await createImageBitmap(arq), leituras = [];
      for (const [j, l] of LEITURAS_OCR.entries()) {
        etapa = `Imagem ${k + 1} de ${arquivos.length} · leitura ${j + 1} de ${LEITURAS_OCR.length}`;
        status(etapa + '...');
        const { data } = await worker.recognize(await prepararImagem(bmp, l.modo, l.largura));
        leituras.push(lerLinhasNota(limpar(data.text)));
        totalNota = lerTotalNota(limpar(data.text)) || totalNota;
      }
      const saida = combinarLeituras(leituras, dic);
      // linha selecionada na tela do fornecedor: acha a faixa colorida e lê à parte, célula por célula
      const base = await prepararImagem(bmp, 'cru', bmp.width);
      const px = base.getContext('2d').getImageData(0, 0, base.width, base.height);
      const faixas = acharSelecao(px.data, px.width, px.height);
      if (faixas.length && (faixas.length <= 3 || saida.some(i => i.revisar))) {
        await worker.setParameters({ tessedit_pageseg_mode: '7' });   // 7 = uma linha só
        const lidas = [];
        for (const [fi, fx] of faixas.slice(0, 6).entries()) {
          etapa = `Imagem ${k + 1} · linha destacada ${fi + 1} de ${Math.min(6, faixas.length)}`;
          status(etapa + '...');
          const tentativas = [];
          for (const fator of [1, 0.7, 1.4]) {
            const im = lerFaixaPixels(px.data, px.width, px.height, fx, fator), partes = [];
            for (const c of im.celulas) partes.push((await worker.recognize(pixelsParaCanvas(recortarCelula(im, c)))).data.text.trim());
            tentativas.push(partes);
            if (itemDaFaixa(tentativas)?.confere) break;
          }
          const it = itemDaFaixa(tentativas);
          if (it) lidas.push({ item: it, yRel: fx.yRel });
        }
        await worker.setParameters({ tessedit_pageseg_mode: '6' });
        encaixarSelecao(saida, lidas, dic);
      }
      novos.push(...saida);
    }
    await worker.terminate();
    return { itens: novos, total: totalNota };
}
async function lerFotos(arquivos) {
  $('impErro').textContent = '';
  $('impFotoBtn').disabled = true;
  try {
    const { itens: novos, total: totalNota } = await ocrFotos(arquivos, statusImp);
    // total do rodapé da nota (última imagem que tiver): preenche para conferir a soma
    if (totalNota && !$('impTotal').value.trim()) { $('impTotal').value = paraCampo(totalNota.total.toFixed(2)); $('impTotal').dataset.lido = '1'; }
    mostrarLidos(novos, 'da imagem');
  } catch (err) { statusImp(''); $('impErro').textContent = msgErro(err); toast(msgErro(err)); }
  $('impFotoBtn').disabled = false;
}

$('impFotoBtn').addEventListener('click', () => $('impFoto').click());
$('impFoto').addEventListener('change', e => { const arqs = [...e.target.files]; e.target.value = ''; if (arqs.length) lerFotos(arqs); });
document.addEventListener('paste', e => {
  if (st.view !== 'pedidos' || st.nota?.status !== 'aberta') return;
  const imgs = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
  if (imgs.length) { e.preventDefault(); lerFotos(imgs); return; }
  // lista "produto; quantidade; preço" colada fora de um campo de texto
  if (e.target.closest?.('input, textarea, [contenteditable]')) return;
  const lista = lerListaColada(e.clipboardData?.getData('text') || '');
  if (lista?.length) { e.preventDefault(); mostrarLidos(lista, 'da lista colada', { exato: true }); }
});
$('impTextoBtn').addEventListener('click', () => { $('impTextoBox').hidden = !$('impTextoBox').hidden; if (!$('impTextoBox').hidden) $('impTexto').focus(); });
$('impTextoLer').addEventListener('click', async () => {
  const txt = $('impTexto').value, tot = lerTotalNota(txt);
  if (tot && !$('impTotal').value.trim()) { $('impTotal').value = paraCampo(tot.total.toFixed(2)); $('impTotal').dataset.lido = '1'; }
  const lista = lerListaColada(txt);
  if (lista) mostrarLidos(lista, 'da lista colada', { exato: true });
  else mostrarLidos(combinarLeituras([lerLinhasNota(txt)], await carregarDicionario()), 'do texto');
  $('impTexto').value = ''; $('impTextoBox').hidden = true; });
$('impTodos').addEventListener('change', e => { impItens.forEach(x => x.ok = e.target.checked); renderImp(); });
$('impLinhas').addEventListener('input', e => {
  const tr = e.target.closest('tr'); if (!tr) return;
  const x = impItens[+tr.dataset.k], f = e.target.dataset.f;
  if (f === 'ok') { x.ok = e.target.checked; tr.classList.toggle('desligado', !x.ok); $('impTodos').checked = impItens.every(y => y.ok); }
  else {
    if (f === 'qtd') x.qtd = parseInt(e.target.value, 10);
    else if (f === 'preco') x.preco = parseValor(e.target.value);
    else x[f] = e.target.value;
    x.revisar = false;   // mexeu na linha = conferiu
  }
  tr.classList.toggle('revisar', emDuvida(x));
  tr.querySelector('[data-total]').textContent = x.qtd > 0 && x.preco >= 0 ? vNota(x.qtd * x.preco) : '—';
  totalImp();
});
$('impDescartar').addEventListener('click', limparImp);
$('impAdicionar').addEventListener('click', async () => {
  const erro = m => { $('impErro').textContent = m; };
  erro('');
  const sel = impItens.filter(x => x.ok);
  if (!sel.length) return erro('Marque ao menos um item.');
  const ruim = sel.find(x => !String(x.descricao).trim() || !(x.qtd > 0) || !(x.preco >= 0));
  if (ruim) return erro(`Confira "${ruim.descricao || 'item sem nome'}": nome, quantidade e preço.`);
  const duvidas = sel.filter(x => x.revisar).length;
  if (duvidas && !confirm(`${duvidas} linha(s) em amarelo ainda não foram conferidas. Adicionar mesmo assim?`)) return;
  const nota = parseValor($('impTotal').value), soma = sel.reduce((t, x) => t + x.qtd * x.preco, 0);
  if (nota > 0 && centavos(nota) !== centavos(soma) && !confirm(`A soma (${vNota(soma)}) não bate com o total da nota (${vNota(nota)}). Adicionar mesmo assim?`)) return;
  $('impAdicionar').disabled = true;
  try {
    await q(sb.from('notas_itens').insert(sel.map(x => ({
      nota_id: st.nota.id, descricao: String(x.descricao).trim(), preco_unit_usd: x.preco, qtd_nota: x.qtd, categoria: $('impCat').value,
    }))));
    toast(`${sel.length} item(ns) adicionado(s).`);
    dicionarioCache = null;   // próximos nomes já contam com estes
    limparImp(); await mostrar();
  } catch (err) { erro(msgErro(err)); }
  $('impAdicionar').disabled = false;
});

// confirmar / cancelar / receber / encerrar
$('notaFluxo').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const n = st.nota, r = st.notas.find(x => x.nota_id === n.id) || {};
  if (b.dataset.mkCad) return irCadastrarFaixa(+b.dataset.mkCad);
  if (b.id === 'notaMarkup') return abrirMkPrevia(b);
  if (b.id === 'notaRecalc') {
    b.disabled = true;
    try { const qtd = await recalcularMarkup(n.id); toast(`Markup recalculado em ${qtd} item(ns).`); await mostrar(); }
    catch (err) { toast(msgErro(err)); b.disabled = false; }
    return;
  }
  const acoes = {
    notaConfirmar: [`Confirmar o pedido ${n.descricao}?\n\n${vNota(r.total_nota_usd, n)} saem do crédito em ${n.freteiro_id ? 'dólar' : 'reais'} com ${cpPor(n.fornecedor_id)?.nome}. Itens e preços ficam travados.`,
      () => sb.rpc('confirmar_nota', { p_nota: n.id }), 'Pedido confirmado: em trânsito.'],
    notaCancelar: [`Cancelar o pedido ${n.descricao}? Ele continua na lista como cancelado.`,
      () => sb.from('notas_entrada').update({ status: 'cancelada' }).eq('id', n.id), 'Pedido cancelado.'],
    notaReceber: [`Finalizar a conferência de ${n.descricao}?\n\n${num(r.pecas_faltando) ? (freteiroPagou(n) ? `${num(r.pecas_faltando)} peça(s) não vieram: ${vNota(r.falta_usd, n)} são descontados do que ${cpPor(n.freteiro_id)?.nome} pagou (não vira dívida).` : n.freteiro_id ? `${num(r.pecas_faltando)} peça(s) que faltaram viram dívida de ${cpPor(n.freteiro_id)?.nome} (${brl(arred(num(r.falta_usd) * num(n.cambio)))}).` : `${num(r.pecas_faltando)} peça(s) faltaram (pedido sem freteiro: não vira dívida).`) : 'Não falta nenhuma peça.'}`,
      () => sb.rpc('receber_nota', { p_nota: n.id }), 'Conferência finalizada.'],
    notaEncerrar: [`Encerrar o pedido ${n.descricao}? Depois disso ele não recebe mais chegadas (dá para reabrir).`,
      () => sb.rpc('encerrar_nota', { p_nota: n.id }), 'Pedido encerrado.'],
    // reabrir_nota volta um passo: encerrada → recebida → em_transito (migração 026)
    notaReabrir: [`Reabrir o pedido ${n.descricao}? Ele volta para "Recebido" e aceita chegadas de novo.`,
      () => sb.rpc('reabrir_nota', { p_nota: n.id }), 'Pedido reaberto.'],
    notaDesfazer: [`Desfazer a conferência de ${n.descricao}? Ele volta para "Em trânsito".${freteiroPagou(n) && num(r.pecas_faltando) ? '\n\nO desconto das peças que não vieram é cancelado e refeito quando você finalizar de novo.' : n.freteiro_id && num(r.pecas_faltando) ? `\n\nA dívida de ${cpPor(n.freteiro_id)?.nome} pelas peças que faltaram (${brl(arred(num(r.falta_usd) * num(n.cambio)))}) é cancelada e só volta se você finalizar a conferência com falta.` : ''}`,
      () => sb.rpc('reabrir_nota', { p_nota: n.id }), 'Conferência desfeita: pedido em trânsito.'],
  };
  const a = acoes[b.id]; if (!a) return;
  if (!confirm(a[0])) return;
  b.disabled = true;
  try { await q(a[1]()); toast(a[2]); await mostrar(); }
  catch (err) { toast(msgErro(err)); b.disabled = false; }
});

// faixas de markup do freteiro
$('faixaForm').addEventListener('submit', async e => {
  e.preventDefault();
  const min = parseValor($('faixaMin').value), pct = parseValor($('faixaPct').value);
  $('faixaErro').textContent = '';
  if (!(min >= 0)) { $('faixaErro').textContent = 'Informe o preço inicial da faixa (0 para "qualquer preço").'; return; }
  if (!(pct >= 0)) { $('faixaErro').textContent = 'Informe o markup em %.'; return; }
  try {
    if (!st.faixaFret) { $('faixaErro').textContent = 'Escolha o freteiro (ou crie um em "Novo freteiro").'; return; }
    await q(sb.from('faixas_markup').insert({ freteiro_id: st.faixaFret, categoria: st.faixaCat, valor_minimo: min, inclusivo: $('faixaIncl').checked, percentual: pct }));
    $('faixaMin').value = ''; $('faixaPct').value = ''; $('faixaIncl').checked = true;
    st.mkPrevia = null;   // prévia aberta foi feita com as faixas antigas
    toast('Faixa adicionada.'); await mostrar(); renderFretAviso();
    await oferecerRecalculo(st.faixaFret);
  } catch (err) { $('faixaErro').textContent = /duplicate|unique/i.test(msgErro(err)) ? 'Já existe uma faixa começando nesse preço.' : msgErro(err); }
});
// faixa nova: pedidos desta loja que ficaram em 0% com esse freteiro
async function oferecerRecalculo(fret) {
  const notas = st.notas.filter(n => n.freteiro_id === fret && ['aberta', 'em_transito', 'recebida'].includes(n.status));
  if (!notas.length) return;
  const itens = await q(sb.from('notas_itens').select('nota_id,preco_unit_usd,categoria,markup_pct,markup_manual')
    .in('nota_id', notas.map(n => n.nota_id)).eq('markup_manual', false).eq('markup_pct', 0));
  const com = notas.filter(n => semMarkup(n, itens.filter(i => i.nota_id === n.nota_id)).some(i => faixaItem(fret, i)));
  const abertos = com.filter(n => n.status === 'aberta'), conf = com.filter(n => n.status !== 'aberta');
  if (abertos.length && confirm(`Pedido(s) em aberto com itens em 0%: ${abertos.map(n => n.descricao).join(', ')}.\n\nRecalcular o markup agora?`)) {
    for (const n of abertos) await recalcularMarkup(n.nota_id);
    toast('Markup recalculado.'); await mostrar();
  }
  if (conf.length) toast(`Já confirmado(s) com 0%: ${conf.map(n => n.descricao).join(', ')}. Abra o pedido e use "Corrigir markup".`);
}
$('faixaFret').addEventListener('change', () => { st.faixaFret = +$('faixaFret').value || null; renderFaixas(); });
$('faixaCat').addEventListener('change', () => { st.faixaCat = $('faixaCat').value; renderFaixas(); });
$('faixaNovoFret').addEventListener('click', async () => {
  const nome = (prompt('Nome do novo freteiro:') || '').trim(); if (!nome) return;
  const existe = cpPorNome(nome);
  if (existe && existe.tipo !== 'freteiro') { toast(`"${existe.nome}" já existe como ${existe.tipo}.`); return; }
  try {
    st.faixaFret = await garantirCp(nome, 'freteiro'); st.faixaCat = catPadrao();
    renderFaixas(); renderPedForm(); $('faixaMin').focus();
    toast('Agora cadastre as faixas de markup dele (por categoria).');
  } catch (err) { toast(msgErro(err)); }
});

// painel "Freteiros e markup": faixas do freteiro escolhido, por categoria
function renderFaixas() {
  const fretes = st.contrapartes.filter(c => c.tipo === 'freteiro');
  if (st.nota?.freteiro_id && st.faixaNota !== st.nota.id) { st.faixaFret = st.nota.freteiro_id; st.faixaNota = st.nota.id; }
  if (!fretes.some(c => c.id === st.faixaFret)) st.faixaFret = fretes[0]?.id || null;
  if (!catsDaLoja().includes(st.faixaCat)) st.faixaCat = catPadrao();
  $('faixasPainel').hidden = false;
  $('faixaFret').innerHTML = fretes.length ? fretes.map(c => `<option value="${c.id}"${c.id === st.faixaFret ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')
    : '<option value="">nenhum freteiro</option>';
  $('faixaCat').innerHTML = opcoesCat(st.faixaCat);
  $('faixaForm').hidden = !st.faixaFret;
  const fx = faixasDo(st.faixaFret).filter(f => (f.categoria || 'perfume') === st.faixaCat).sort((a, b) => num(b.valor_minimo) - num(a.valor_minimo));
  const nome = cpPor(st.faixaFret)?.nome || '';
  const vazio = !st.faixaFret ? 'Crie um freteiro para cadastrar o markup.'
    : st.faixaCat !== 'perfume' && faixasCat(st.faixaFret, 'perfume').length ? `${esc(nome)} não tem faixas de ${CATEGORIAS[st.faixaCat]}: usa as de Perfume.`
    : `${esc(nome)} não tem faixas de ${CATEGORIAS[st.faixaCat]}: itens ficam com markup 0%.`;
  const aberta = st.nota?.status === 'aberta' && st.nota.freteiro_id === st.faixaFret;
  $('faixasLista').innerHTML = (fx.length ? fx.map(x => `<div class="tl"><span>preço ${x.inclusivo ? '≥' : '>'} ${usd(x.valor_minimo)}</span>
      <span class="num">${pctFmt(x.percentual)} <button type="button" class="linkcp" data-faixa-del="${x.id}" aria-label="Remover faixa">remover</button></span></div>`).join('')
    : `<div class="tl sub"><span>${vazio}</span></div>`)
    + (aberta && st.itens.length ? `<div class="tl"><button type="button" class="linkcp" id="faixaRecalc">Recalcular markup dos itens deste pedido</button></div>` : '');
}
$('faixasLista').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  try {
    if (b.dataset.faixaDel) {
      if (!confirm('Remover essa faixa de markup?')) return;
      await q(sb.from('faixas_markup').delete().eq('id', +b.dataset.faixaDel)); st.mkPrevia = null; toast('Faixa removida.'); await mostrar();
    }
    if (b.id === 'faixaRecalc') {
      const qtd = await recalcularMarkup(st.nota.id); toast(`Markup recalculado em ${qtd} item(ns).`); await mostrar();
    }
  } catch (err) { toast(msgErro(err)); }
});

// =====================================================================
// FORMAS DE PAGAMENTO (tabela contas — só admin)
// =====================================================================
// Nada é apagado: forma que não se usa mais é desativada (some do caixa, fica no histórico e nos saldos).
// O tipo não muda depois de criado (mudaria o sentido dos lançamentos que já usam a forma).
const TIPOS_FORMA = {
  dinheiro:   ['Dinheiro', 'Dinheiro que entra no caixa da loja.'],
  banco:      ['Banco / Pix', 'Dinheiro que entra na conta da loja.'],
  maquininha: ['Maquininha', 'Cartão de crédito/débito: dinheiro da loja.'],
  a_prazo:    ['Fiado', 'Venda fiada: o cliente passa a dever. Sem cliente fixo, o caixa pede o nome do cliente (como "Aberto"); com cliente fixo, a venda vai direto para ele (como "Guga").'],
  terceiro:   ['Conta de fornecedor', 'O cliente pagou direto na conta de um fornecedor: vira crédito seu com ele e não entra no caixa. O caixa exige o nome do cliente.'],
};
const NOMES_FIXOS = ['UniTv'];   // nomes que o app usa por dentro: não renomear

function renderFormas() {
  $('fpThErp').textContent = ehStorys() ? 'No Bling' : 'No GestãoClick';
  $('fpBlingLabel').textContent = ehStorys() ? 'Nome no Bling (se for diferente)' : 'Formas no GestãoClick (separe por vírgula)';
  const lista = st.formas;
  $('fpLinhas').innerHTML = lista.length ? lista.map((c, k) => {
    const vinc = c.contraparte_id ? esc(cpPor(c.contraparte_id)?.nome || '#' + c.contraparte_id) : '<span style="color:var(--muted)">—</span>';
    return `<tr class="${st.fpEditando === c.id ? 'sel' : ''} ${c.ativo ? '' : 'desligado'}">
      <td><span class="chip" style="pointer-events:none"><i style="background:${esc(c.cor || '#888')}"></i>${esc(c.nome)}</span></td>
      <td>${esc(TIPOS_FORMA[c.tipo]?.[0] || c.tipo)}</td>
      <td>${vinc}</td>
      <td>${ehStorys() ? (c.bling_nome ? esc(c.bling_nome) : `<span style="color:var(--muted)">${esc(c.nome)}</span>`)
        : ((c.gc_formas || []).length ? esc(c.gc_formas.join(', ')) : `<span style="color:var(--muted)">${c.tipo === 'banco' || c.tipo === 'terceiro' ? 'escolhida na hora' : esc(c.nome)}</span>`)}</td>
      <td>${c.ativo ? '<span class="pill ok">ativa</span>' : '<span class="pill semcom">desativada</span>'}</td>
      <td class="acts">
        <button type="button" data-fp-sobe="${c.id}" ${k === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button type="button" data-fp-desce="${c.id}" ${k === lista.length - 1 ? 'disabled' : ''} aria-label="Descer">↓</button>
        <button type="button" data-fp-edit="${c.id}">Editar</button>
        <button type="button" data-fp-ativo="${c.id}">${c.ativo ? 'Desativar' : 'Ativar'}</button>
      </td></tr>`;
  }).join('') : `<tr><td colspan="6" class="vazio">Nenhuma forma de pagamento cadastrada.</td></tr>`;
  renderFpForm();
  renderBlingStatus();
}
function renderFpForm() {
  const ed = st.formas.find(c => c.id === st.fpEditando), tipo = ed ? ed.tipo : $('fpTipo').value;
  $('fpTitulo').textContent = ed ? `Editando ${ed.nome}` : 'Nova forma de pagamento';
  $('fpSalvar').textContent = ed ? 'Salvar' : 'Adicionar';
  $('fpDescartar').hidden = !ed;
  $('fpTipo').disabled = !!ed;
  $('fpNome').disabled = !!ed && NOMES_FIXOS.includes(ed.nome);
  $('fpAjuda').textContent = (TIPOS_FORMA[tipo]?.[1] || '') + (ed ? ' O tipo não muda depois de criado.' : '');
  const pede = tipo === 'a_prazo' || tipo === 'terceiro';
  $('fpCpCampo').hidden = !pede;
  $('fpCpLabel').textContent = tipo === 'terceiro' ? 'Fornecedor (obrigatório)' : 'Cliente fixo (opcional)';
  $('fpListaCp').innerHTML = st.contrapartes.filter(c => c.tipo === (tipo === 'terceiro' ? 'fornecedor' : 'cliente')).map(c => `<option value="${esc(c.nome)}">`).join('');
}
function limparFp() {
  st.fpEditando = null; $('fpNome').value = ''; $('fpCp').value = ''; $('fpBling').value = ''; $('fpCor').value = '#3cb94f';
  $('fpTipo').value = 'banco'; $('fpErro').textContent = ''; $('fpNome').disabled = false; $('fpTipo').disabled = false;
}
async function recarregarFormas() { await carregarCadastros(); await mostrar(); }

$('fpTipo').addEventListener('change', renderFpForm);
$('fpDescartar').addEventListener('click', () => { limparFp(); renderFormas(); });
$('fpForm').addEventListener('submit', async e => {
  e.preventDefault();
  const erro = m => { $('fpErro').textContent = m; };
  erro('');
  const ed = st.formas.find(c => c.id === st.fpEditando), tipo = ed ? ed.tipo : $('fpTipo').value;
  const nome = $('fpNome').value.trim(), nomeCp = $('fpCp').value.trim();
  if (!nome) return erro('Dê um nome para a forma de pagamento.');
  if (st.formas.some(c => c.id !== st.fpEditando && c.nome.toLowerCase() === nome.toLowerCase())) return erro(`Já existe uma forma chamada "${nome}".`);
  if (tipo === 'terceiro' && !nomeCp) return erro('Conta de fornecedor precisa do fornecedor.');
  $('fpSalvar').disabled = true;
  try {
    let contraparte_id = null;
    if ((tipo === 'terceiro' || tipo === 'a_prazo') && nomeCp) contraparte_id = await garantirCp(nomeCp, tipo === 'terceiro' ? 'fornecedor' : 'cliente');
    const nomesErp = $('fpBling').value.trim();
    const dados = { nome, cor: $('fpCor').value, contraparte_id,
      ...(ehStorys() ? { bling_nome: nomesErp || null } : { gc_formas: nomesErp ? nomesErp.split(',').map(s => s.trim()).filter(Boolean) : null }) };
    if (ed) {
      await q(sb.from('contas').update(dados).eq('id', ed.id));
      toast(`${nome} atualizada.`);
    } else {
      const ordem = Math.max(0, ...st.formas.map(c => c.ordem || 0)) + 10;
      await q(sb.from('contas').insert({ ...dados, empresa_id: EMPRESA, tipo, ordem, ativo: true,
        efeito_venda_saldo: tipo === 'a_prazo' || tipo === 'terceiro' ? 1 : 0 }));
      toast(`${nome} adicionada. Já aparece no caixa.`);
    }
    limparFp(); await recarregarFormas();
  } catch (err) { erro(/duplicate|unique/i.test(msgErro(err)) ? `Já existe uma forma chamada "${nome}".` : msgErro(err)); }
  $('fpSalvar').disabled = false;
});
$('fpLinhas').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const id = +(b.dataset.fpEdit || b.dataset.fpAtivo || b.dataset.fpSobe || b.dataset.fpDesce);
  const c = st.formas.find(x => x.id === id); if (!c) return;
  try {
    if (b.dataset.fpEdit) {
      st.fpEditando = c.id; $('fpNome').value = c.nome; $('fpCor').value = /^#[0-9a-f]{6}$/i.test(c.cor || '') ? c.cor : '#888888';
      $('fpTipo').value = c.tipo; $('fpCp').value = c.contraparte_id ? (cpPor(c.contraparte_id)?.nome || '') : ''; $('fpErro').textContent = '';
      $('fpBling').value = ehStorys() ? (c.bling_nome || '') : (c.gc_formas || []).join(', ');
      renderFormas(); $('fpNome').focus();
    }
    if (b.dataset.fpAtivo) {
      if (c.ativo && !confirm(`Desativar "${c.nome}"? Ela some do caixa, mas o histórico continua.`)) return;
      await q(sb.from('contas').update({ ativo: !c.ativo }).eq('id', c.id));
      toast(c.ativo ? `${c.nome} desativada.` : `${c.nome} ativada.`); await recarregarFormas();
    }
    if (b.dataset.fpSobe || b.dataset.fpDesce) {
      // reordena a lista inteira de 10 em 10 (resolve ordens repetidas) e grava só o que mudou
      const lista = st.formas.slice(), i = lista.indexOf(c), j = b.dataset.fpSobe ? i - 1 : i + 1;
      [lista[i], lista[j]] = [lista[j], lista[i]];
      for (const [k, x] of lista.entries()) if (x.ordem !== (k + 1) * 10) await q(sb.from('contas').update({ ordem: (k + 1) * 10 }).eq('id', x.id));
      await recarregarFormas();
    }
  } catch (err) { toast(msgErro(err)); }
});

// =====================================================================
// BLING — fase 1: conectar e comparar as vendas do dia com o caixa (só leitura)
// =====================================================================
// A conversa com o Bling é feita pela função do servidor (supabase/functions/bling):
// a chave secreta do Bling nunca passa pelo navegador.
async function chamarBling(corpo) {
  const { data, error } = await sb.functions.invoke(ERP().fn, { body: ehStorys() ? corpo : { empresa: EMPRESA, ...corpo } });
  if (error) {
    let msg = error.message;
    try { const d = await error.context.json(); if (d?.erro) msg = d.erro; } catch { /* resposta sem corpo */ }
    if (/Failed to send|fetch/i.test(msg)) msg = `A função "${ERP().fn}" ainda não foi publicada no Supabase (veja o LEIA-ME).`;
    throw new Error(msg);
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}
function renderBlingStatus() {
  const s = st.blingStatus;
  if (!s) { $('blingStatus').textContent = 'Verificando…'; return; }
  if (s.erro) { $('blingStatus').textContent = 'Rode a migração 004_bling.sql no Supabase para usar o Bling.'; $('blingConectar').disabled = true; return; }
  $('blingConectar').disabled = false;
  $('blingConectar').textContent = s.conectado ? 'Reconectar' : 'Conectar ao Bling';
  $('blingStatus').innerHTML = s.conectado
    ? `<span class="pill ok">conectado</span> desde ${new Date(s.atualizado_em).toLocaleDateString('pt-BR')}. O acesso se renova sozinho.`
    : 'Ainda não conectado. Ao clicar, você entra no Bling e autoriza o app a <b>ler</b> as vendas.';
}
$('blingConectar').addEventListener('click', async () => {
  $('blingConectar').disabled = true;
  try { const { url } = await chamarBling({ acao: 'autorizar' }); window.location.href = url; }
  catch (err) { toast(msgErro(err)); $('blingConectar').disabled = false; }
});
// volta do Bling depois de autorizar
{
  const q = new URLSearchParams(location.search);
  if (q.get('bling') === 'conectado') {
    history.replaceState(null, '', location.pathname);
    setTimeout(() => toast('Bling conectado.'), 800);
  } else if (q.get('code') && q.get('state')) {
    // o Bling voltou direto para o app (link de retorno apontando para o app): entrega o código à função
    const code = q.get('code'), state = q.get('state');
    history.replaceState(null, '', location.pathname);
    setTimeout(async () => {
      try {
        await chamarBling({ acao: 'retorno', code, state });
        toast('Bling conectado.');
        st.blingStatus = null;
        try { const { data } = await sb.rpc('bling_status'); st.blingStatus = data?.[0] || { conectado: false }; } catch { /* ignora */ }
        if ($('blingStatus')) renderBlingStatus();
      } catch (err) { toast('Não deu para conectar ao Bling: ' + msgErro(err)); }
    }, 800);
  }
}

const normalizaNome = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// forma do Bling → forma do app: pelo "Nome no Bling" e, se não tiver, pelo próprio nome
function contaDoBling(nome) {
  const n = normalizaNome(nome);
  return st.contas.find(c => c.bling_nome && normalizaNome(c.bling_nome) === n)
    || st.contas.find(c => (c.gc_formas || []).some(f => normalizaNome(f) === n))
    || st.contas.find(c => normalizaNome(c.nome) === n) || null;
}
const ehCanceladaBling = v => /cancel|devolu/i.test(v.situacao || '');

$('blingComparar').addEventListener('click', async () => {
  const b = $('blingComparar'); b.disabled = true; b.textContent = 'Buscando no Bling…';
  try {
    const res = await chamarBling({ acao: 'vendas', data: st.dia });
    st.blingComp = { dia: st.dia, res };
    renderBling();
    $('blingPainel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) { toast(msgErro(err)); }
  b.disabled = false; b.textContent = 'Comparar com o Bling';
});
$('blingFechar').addEventListener('click', () => { st.blingComp = null; renderBling(); });

// ---------- fase 2: importar as vendas do Bling para o caixa ----------
// Cada parcela (forma de pagamento) de uma venda vira um lançamento "venda" com origem 'bling'.
// O que já foi importado (mesmo cancelado depois) não volta. Venda que precisa de nome (Liz/BEBE/MAX/
// Elenilda e Aberto) ou com forma sem par fica na lista para completar antes de lançar.
const clienteBling = v => /^consumidor/i.test(v.cliente || '') ? '' : String(v.cliente || '').trim();
function blingPendencia(it) {
  // UniTv (itens com código UniTv no Bling): entra como venda UniTv (produto UNITV + quantidade de códigos)
  if (it.venda.unitv) {
    if (it.venda.misturada) return 'venda com UniTv e outros produtos juntos — lance à mão (UniTv na pasta UniTv, o resto no caixa)';
    if (it.venda.pagamentos.length > 1) return 'venda UniTv paga em mais de uma forma — lance à mão na pasta UniTv';
    if (!st.produtoUnitv || !(it.venda.quantidade > 0)) return 'produto UniTv não encontrado';
  }
  const c = contaPor(it.conta_id);
  if (!c) return 'escolha a forma';
  if (c.nome === 'UniTv') return 'UniTv é lançada na pasta Vendas UniTv';
  if (c.tipo === 'terceiro' && !it.nome.trim()) return `nome do cliente (pagou na conta de ${c.nome})`;
  if (c.tipo === 'a_prazo' && !c.contraparte_id && !it.nome.trim()) return 'nome do cliente (fiado)';
  return '';
}
function prepararImportacao(vendas) {
  const jaTem = new Set(st.lanc.filter(l => l.bling_pedido_id).map(l => `${l.bling_pedido_id}:${l.bling_parcela ?? 0}`));
  const manuais = st.lanc.filter(l => !l.cancelado && l.origem === 'manual' && l.tipo === 'venda' && l.numero_pedido);
  const itens = [];
  for (const v of vendas) {
    if (ehCanceladaBling(v)) continue;
    const pags = v.pagamentos.length ? v.pagamentos : [{ forma: '', valor: v.total }];
    pags.forEach((p, i) => {
      if (!(Number(p.valor) > 0) || jaTem.has(`${v.id}:${i}`)) return;
      const conta = contaDoBling(p.forma);
      // já lançada à mão no caixa (mesmo nº de pedido e mesma forma)? não marca, para não contar duas vezes
      const manual = manuais.find(l => String(l.numero_pedido).trim() === String(v.numero) && (!conta || l.conta_id === conta.id))
        // UniTv lançada à mão na pasta UniTv (sem nº de pedido): mesmo valor e mesma quantidade
        || (v.unitv && st.produtoUnitv ? st.lanc.find(l => !l.cancelado && l.origem === 'manual' && l.produto_id === st.produtoUnitv.id
          && Math.round(l.valor * 100) === Math.round(Number(p.valor) * 100) && Number(l.quantidade) === v.quantidade) : null);
      itens.push({ chave: `${v.id}:${i}`, venda: v, parcela: i, forma: p.forma, valor: Number(p.valor),
        conta_id: conta?.id ?? null, nome: clienteBling(v), manual: manual?.id ?? null, marcado: !manual });
    });
  }
  return itens;
}
$('blingImportar').addEventListener('click', async () => {
  if (!podeLancar()) return toast('O caixa deste dia está fechado.');
  const b = $('blingImportar'); b.disabled = true; b.textContent = 'Buscando no Bling…';
  try {
    // o servidor lança as prontas, cancela as excluídas no Bling e devolve as que precisam de complemento
    const res = await chamarBling({ acao: 'sincronizar', data: st.dia });
    await carregar();   // lista do caixa atualizada, para não importar duas vezes
    st.blingImp = { dia: st.dia, itens: prepararImportacao(res.pendentes || []), total: 1 };
    render();
    const partes = [`${res.importadas} lançada(s)`];
    if (res.canceladas) partes.push(`${res.canceladas} cancelada(s) (excluídas no Bling)`);
    if (res.corrigidas) partes.push(`${res.corrigidas} valor(es) corrigido(s)`);
    if (res.avisos) partes.push(`${res.avisos} aviso(s)`);
    toast(`Bling: ${partes.join(', ')}.${res.erros?.length ? ' Erros: ' + res.erros.join(' · ') : ''}`);
    if (st.blingImp.itens.length) $('blingImpPainel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) { toast(msgErro(err)); }
  b.disabled = false; b.textContent = 'Importar vendas do Bling';
});

function renderBlingSync() {
  const s = st.blingSync;
  $('blingSync').textContent = s?.ultima_sync
    ? `Última busca automática: ${new Date(s.ultima_sync).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} — ${s.sync_resumo || ''}`
    : (s && !s.conectado ? 'Bling não conectado.' : '');
  const av = st.blingAvisos || [];
  $('blingAvisos').innerHTML = av.length ? `<p style="margin:8px 0 4px"><b class="alerta">Avisos do Bling (${av.length})</b></p>` + av.map(a =>
    `<div class="tl sub" style="align-items:flex-start;gap:8px"><span>${dataBR(a.data)} · ped. ${esc(a.numero || a.bling_pedido_id)} — ${esc(a.mensagem)}</span>
      <button type="button" class="btn" data-aviso="${a.id}">Resolvido</button></div>`).join('') : '';
}
$('blingAvisos').addEventListener('click', async e => {
  const b = e.target.closest('[data-aviso]'); if (!b) return;
  b.disabled = true;
  try { await q(sb.from('bling_avisos').update({ resolvido: true }).eq('id', +b.dataset.aviso)); await mostrar(); }
  catch (err) { toast(msgErro(err)); b.disabled = false; }
});
$('blingImpFechar').addEventListener('click', () => { st.blingImp = null; renderBlingImp(); });

function renderBlingImp() {
  const imp = st.blingImp;
  $('blingImpPainel').hidden = !imp || imp.dia !== st.dia || st.view !== 'caixa';
  if ($('blingImpPainel').hidden) return;
  $('blingImpTitulo').textContent = `Vendas do Bling para lançar · ${dataBR(imp.dia)}`;
  const opcoes = st.contas.filter(c => c.ativo && c.nome !== 'UniTv');
  const prontas = imp.itens.filter(it => it.marcado && !blingPendencia(it));
  const faltam = imp.itens.filter(it => it.marcado && blingPendencia(it));
  $('blingImpAviso').innerHTML = !imp.itens.length
    ? (imp.total ? 'Todas as vendas deste dia no Bling já estão no caixa.' : 'O Bling não tem vendas neste dia.')
    : `${imp.itens.length} venda(s) do Bling ainda não estão no caixa. ` +
      (faltam.length ? `<b>${faltam.length} precisa(m) de complemento</b> (em amarelo) — preencha e lance; o que não for completado agora aparece de novo na próxima importação. ` : '') +
      'Venda com entrega: depois de lançar, clique em <b>Frete</b> na lista do dia.';
  $('blingImpLinhas').innerHTML = imp.itens.map((it, k) => {
    const c = contaPor(it.conta_id), pend = blingPendencia(it);
    const forma = c ? `<span class="chip" style="pointer-events:none"><i style="background:${esc(c.cor || '#888')}"></i>${esc(c.nome)}</span>`
      : `<select data-k="${k}" data-campo="conta"><option value="">${esc(it.forma || '(sem forma)')} → escolha…</option>${opcoes.map(o => `<option value="${o.id}">${esc(o.nome)}</option>`).join('')}</select>`;
    const pedeNome = c && (c.tipo === 'terceiro' || (c.tipo === 'a_prazo' && !c.contraparte_id));
    const nome = `<input data-k="${k}" data-campo="nome" value="${esc(it.nome)}" placeholder="${pedeNome ? 'Nome do cliente (obrigatório)' : 'Cliente / observação'}" ${c?.tipo === 'a_prazo' && !c.contraparte_id ? 'list="listaClientes"' : ''} autocomplete="off">`;
    const obs = it.manual ? `<small style="color:var(--muted)">parece já lançada à mão (#${it.manual}) — marque só se não for</small>`
      : pend && it.marcado ? `<small class="erro">falta: ${esc(pend)}</small>` : '';
    return `<tr class="${pend && it.marcado ? 'revisar' : ''}">
      <td><input type="checkbox" data-k="${k}" data-campo="marcado" ${it.marcado ? 'checked' : ''} aria-label="Lançar esta venda"></td>
      <td>${esc(it.venda.numero ?? it.venda.id)}${it.venda.pagamentos.length > 1 ? `<small style="display:block;color:var(--muted)">parte ${it.parcela + 1} de ${it.venda.pagamentos.length}</small>` : ''}</td>
      <td>${forma}</td><td class="desc">${nome}${obs}</td><td class="v">${brl(it.valor)}</td></tr>`;
  }).join('');
  $('blingImpLancar').hidden = !imp.itens.length;
  $('blingImpLancar').disabled = !prontas.length || !podeLancar();
  $('blingImpLancar').textContent = prontas.length ? `Lançar ${prontas.length} venda(s) · ${brl(prontas.reduce((s, it) => s + it.valor, 0))}` : 'Lançar';
}
function campoImp(e) {
  const el = e.target, it = st.blingImp?.itens[+el.dataset.k]; if (!it) return;
  if (el.dataset.campo === 'nome') { it.nome = el.value; if (e.type === 'change') renderBlingImp(); else atualizaBotaoImp(); }
  if (el.dataset.campo === 'conta') { it.conta_id = +el.value || null; renderBlingImp(); }
  if (el.dataset.campo === 'marcado') { it.marcado = el.checked; renderBlingImp(); }
}
function atualizaBotaoImp() {   // enquanto digita o nome: só o botão muda (não redesenha a tabela e não perde o foco)
  const prontas = st.blingImp.itens.filter(it => it.marcado && !blingPendencia(it));
  $('blingImpLancar').disabled = !prontas.length || !podeLancar();
  $('blingImpLancar').textContent = prontas.length ? `Lançar ${prontas.length} venda(s) · ${brl(prontas.reduce((s, it) => s + it.valor, 0))}` : 'Lançar';
}
$('blingImpLinhas').addEventListener('input', campoImp);
$('blingImpLinhas').addEventListener('change', campoImp);

$('blingImpLancar').addEventListener('click', async () => {
  const imp = st.blingImp; if (!imp) return;
  const prontas = imp.itens.filter(it => it.marcado && !blingPendencia(it));
  if (!prontas.length) return;
  const b = $('blingImpLancar'); b.disabled = true; $('blingImpErro').textContent = '';
  const erros = []; let ok = 0;
  for (const it of prontas) {
    b.textContent = `Lançando ${ok + erros.length + 1} de ${prontas.length}…`;
    const c = contaPor(it.conta_id), nome = it.nome.trim();
    try {
      const fiadoSemDono = c.tipo === 'a_prazo' && !c.contraparte_id;
      await q(sb.from('lancamentos').insert({
        empresa_id: EMPRESA, data: imp.dia, tipo: 'venda', conta_id: c.id, valor: it.valor,
        descricao: fiadoSemDono ? null : (nome || null),
        contraparte_id: fiadoSemDono ? await garantirCliente(nome) : null,
        numero_pedido: String(it.venda.numero ?? ''), origem: ERP().origem,
        bling_pedido_id: it.venda.id, bling_parcela: it.parcela,
        ...(it.venda.unitv ? { produto_id: st.produtoUnitv.id, quantidade: it.venda.quantidade } : {}),
      }));
      it.feito = true; ok++;
    } catch (err) {
      const m = msgErro(err);
      if (/duplicate|unique|lancamentos_bling_parcela_key/i.test(m)) { it.feito = true; continue; }   // outra pessoa já importou
      erros.push(`${it.venda.numero}: ${m}`);
    }
  }
  imp.itens = imp.itens.filter(it => !it.feito);
  $('blingImpErro').textContent = erros.join(' · ');
  toast(`${ok} venda(s) do Bling lançada(s) no caixa.${erros.length ? ` ${erros.length} com erro.` : ''}`);
  await mostrar();
});

function renderBling() {
  const comp = st.blingComp;
  $('blingPainel').hidden = !comp || comp.dia !== st.dia || st.view !== 'caixa';
  if ($('blingPainel').hidden) return;
  const { vendas, exemplo } = comp.res;
  $('blingTitulo').textContent = `Bling × caixa · ${dataBR(comp.dia)}`;
  // soma por forma de pagamento — Bling (vendas não canceladas, pelas parcelas)
  const linhas = new Map();   // chave: id da conta no app, ou "bling:<nome>" quando não tem par
  const pega = k => { if (!linhas.has(k)) linhas.set(k, { bling: 0, nB: 0, caixa: 0, nC: 0 }); return linhas.get(k); };
  const semPar = new Set();
  for (const v of vendas) {
    if (ehCanceladaBling(v)) continue;
    const pags = v.pagamentos.length ? v.pagamentos : [{ forma: '(sem forma de pagamento)', valor: v.total }];
    for (const p of pags) {
      const c = contaDoBling(p.forma);
      if (!c) semPar.add(p.forma);
      const r = pega(c ? c.id : 'bling:' + p.forma); r.bling += p.valor; r.nB++;
    }
  }
  // caixa: só VENDAS do dia (UniTv incluída: itens com código UniTv no Bling), já sem o frete — o Bling não tem frete
  for (const l of st.lanc) {
    if (l.cancelado || l.tipo !== 'venda') continue;
    const r = pega(l.conta_id); r.caixa += Number(l.valor) - freteDo(l); r.nC++;
  }
  const ordem = [...linhas.entries()].sort(([a], [b]) => {
    const ca = typeof a === 'number' ? contaPor(a) : null, cb = typeof b === 'number' ? contaPor(b) : null;
    return (ca?.ordem ?? 9999) - (cb?.ordem ?? 9999);
  });
  let tB = 0, tC = 0;
  $('blingResumo').innerHTML = ordem.map(([k, r]) => {
    const c = typeof k === 'number' ? contaPor(k) : null, dif = centavos(r.bling) - centavos(r.caixa);
    tB += r.bling; tC += r.caixa;
    const nome = c ? `<span class="chip" style="pointer-events:none"><i style="background:${esc(c.cor || '#888')}"></i>${esc(c.nome)}</span>`
      : `<span class="pill pend">${esc(String(k).slice(6))}</span> <small style="color:var(--muted)">sem par no app</small>`;
    return `<tr class="${dif ? 'revisar' : ''}"><td>${nome}</td>
      <td class="v">${brl(r.bling)}<small style="display:block;color:var(--muted);font-weight:400">${r.nB} venda(s)</small></td>
      <td class="v">${brl(r.caixa)}<small style="display:block;color:var(--muted);font-weight:400">${r.nC} lanç.</small></td>
      <td class="v ${dif ? 'neg' : ''}">${dif ? brl(dif / 100) : '✓'}</td></tr>`;
  }).join('') + `<tr><td><b>Total</b></td><td class="v"><b>${brl(tB)}</b></td><td class="v"><b>${brl(tC)}</b></td>
      <td class="v ${centavos(tB) !== centavos(tC) ? 'neg' : ''}"><b>${centavos(tB) !== centavos(tC) ? brl(tB - tC) : '✓'}</b></td></tr>`;
  if (!vendas.length) $('blingResumo').innerHTML = `<tr><td colspan="4" class="vazio">O Bling não devolveu nenhuma venda neste dia. Se houve vendas no PDV, elas podem não aparecer como "pedido de venda" na API — me avise que eu procuro o caminho certo.</td></tr>`;
  const canc = vendas.filter(ehCanceladaBling).length;
  $('blingAviso').innerHTML = [
    'Diferença positiva = tem mais no Bling que no caixa; negativa = tem mais no caixa.',
    'O caixa conta só as vendas do dia (UniTv incluída), sem o frete.',
    canc ? `${canc} venda(s) cancelada(s) no Bling ficaram de fora.` : '',
    semPar.size ? `<b>Formas do Bling sem par no app:</b> ${[...semPar].map(esc).join(', ')} — ajuste o "Nome no Bling" em Formas de pagamento.` : '',
  ].filter(Boolean).join(' ');
  $('blingVendas').innerHTML = vendas.length ? vendas.map(v => `<tr class="${ehCanceladaBling(v) ? 'cancelado' : ''}">
      <td>${esc(v.numero ?? v.id)}</td><td>${esc(v.cliente || '—')}</td>
      <td>${v.pagamentos.map(p => `${esc(p.forma)} ${brl(p.valor)}`).join('<br>') || '—'}</td>
      <td class="v">${brl(v.total)}</td><td>${esc(v.situacao || '—')}</td></tr>`).join('')
    : `<tr><td colspan="5" class="vazio">Nenhuma venda.</td></tr>`;
  $('blingBruto').textContent = exemplo ? JSON.stringify(exemplo, null, 2) : '(sem vendas)';
}

// =====================================================================
// HISTÓRICO
// =====================================================================
const CAMPOS_HIST = { valor: 'valor', descricao: 'descrição', conta_id: 'forma', conferido: 'conferido', cancelado: 'cancelado',
  motivo_cancelamento: 'motivo', quantidade: 'qtd', numero_pedido: 'pedido', tipo: 'tipo', data: 'data', contraparte_id: 'cliente', valor_frete: 'frete',
  moeda: 'moeda', cotacao: 'cotação', contraparte_destino_id: 'destino',
  status: 'situação', cambio: 'dólar', previsao_chegada: 'previsão', preco_unit_usd: 'preço US$', qtd_nota: 'qtd', markup_pct: 'markup %',
  percentual: '%', valor_minimo: 'a partir de' };
function fmtCampo(k, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (k === 'conta_id') return contaPor(v)?.nome || v;
  if (k === 'contraparte_id' || k === 'contraparte_destino_id') return cpPor(v)?.nome || v;
  if (k === 'valor' || k === 'valor_frete') return brl(v);
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  return v;
}
function renderHist() {
  const nomesTab = { lancamentos: 'Lançamento', caixa_fechamentos: 'Fechamento de caixa', contrapartes: 'Cadastro', contas: 'Conta', comissao_faixas: 'Comissão UniTv', movimentos_estoque: 'Estoque',
    notas_entrada: 'Pedido', notas_itens: 'Item de pedido', notas_chegadas: 'Chegada', faixas_markup: 'Markup do freteiro' };
  const acoes = { INSERT: 'criou', UPDATE: 'alterou', DELETE: 'apagou' };
  $('hist').innerHTML = st.audit.length ? st.audit.map(a => {
    let det = '';
    if (a.acao === 'UPDATE' && a.dados_antes && a.dados_depois) {
      det = Object.keys(CAMPOS_HIST).filter(k => JSON.stringify(a.dados_antes[k]) !== JSON.stringify(a.dados_depois[k]))
        .map(k => `${CAMPOS_HIST[k]}: <s>${esc(fmtCampo(k, a.dados_antes[k]))}</s> → <ins>${esc(fmtCampo(k, a.dados_depois[k]))}</ins>`).join(' · ');
    } else {
      const d = a.dados_depois || a.dados_antes || {};
      det = ['valor', 'descricao', 'data'].filter(k => d[k] !== undefined && d[k] !== null).map(k => `${CAMPOS_HIST[k]}: ${esc(fmtCampo(k, d[k]))}`).join(' · ');
    }
    const quando = new Date(a.em);
    return `<li><time>${quando.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hora(a.em)}</time>
      <span><span class="acao">${esc(nomeUsuario(a.usuario))}</span> ${acoes[a.acao] || a.acao} · ${esc(nomesTab[a.tabela] || a.tabela)} #${esc(a.registro_id)}</span>
      <span class="det">${det || '—'}</span></li>`;
  }).join('') : `<li><span class="det">Nenhuma alteração registrada ainda.</span></li>`;
}

// =====================================================================
// INÍCIO
// =====================================================================
(async function iniciar() {
  if (!window.supabase || !configurado()) { $('v-config').hidden = false; return; }
  try {
    sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    const { data: { session } } = await sb.auth.getSession();
    if (session?.user) await entrar(session.user); else $('v-login').hidden = false;
  } catch (err) {
    console.error('Início:', err);
    $('v-login').hidden = false;
    $('loginErro').textContent = 'Não foi possível conectar ao Supabase: ' + msgErro(err);
  }
  // Importante: não chamar o Supabase direto dentro deste callback (trava o login).
  // O setTimeout solta o callback primeiro e só depois carrega os dados.
  sb.auth.onAuthStateChange((evento, sessao) => {
    setTimeout(() => {
      if (evento === 'SIGNED_IN' && sessao?.user && sessao.user.id !== st.user?.id) entrar(sessao.user);
      if (evento === 'SIGNED_OUT') { st.user = null; st.perfil = null; $('v-app').hidden = true; $('v-login').hidden = false; }
    }, 0);
  });
})();

// categorias nos formulários de item e de importação
$('itemCat').innerHTML = opcoesCat(catPadrao());
$('impCat').innerHTML = opcoesCat(catPadrao());
$('itemCat').addEventListener('change', atualizarItemPrev);
$('itemMk').addEventListener('input', atualizarItemPrev);
