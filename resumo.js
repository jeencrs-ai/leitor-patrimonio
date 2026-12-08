(() => {
  const DB_NAME = 'coleta_patrimonio_independente';
  const DB_VERSION = 1;
  const STORE = 'itens';
  let banco;
  let itens = [];
  let setores = [];

  const $ = id => document.getElementById(id);
  const normalizar = valor => String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleUpperCase('pt-BR');

  function abrirBanco() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('Este navegador não oferece armazenamento local.'));
        return;
      }
      const pedido = indexedDB.open(DB_NAME, DB_VERSION);
      pedido.onupgradeneeded = () => {
        if (!pedido.result.objectStoreNames.contains(STORE)) {
          pedido.result.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error || new Error('Não foi possível abrir a base da coleta.'));
      pedido.onblocked = () => reject(new Error('Feche as outras abas da coleta e tente novamente.'));
    });
  }

  function carregarItens() {
    return new Promise((resolve, reject) => {
      const pedido = banco.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      pedido.onsuccess = () => resolve(pedido.result || []);
      pedido.onerror = () => reject(pedido.error || new Error('Não foi possível carregar os patrimônios.'));
    });
  }

  function agruparPorSetor() {
    const mapa = new Map();
    itens.forEach(item => {
      const nome = String(item.setor || '').trim() || 'Setor não informado';
      const chave = normalizar(nome);
      if (!mapa.has(chave)) mapa.set(chave, { chave, nome, total: 0, grupos: new Map() });
      const setor = mapa.get(chave);
      const descricao = String(item.descricao || 'Sem descrição').trim() || 'Sem descrição';
      const chaveDescricao = normalizar(descricao);
      if (!setor.grupos.has(chaveDescricao)) {
        setor.grupos.set(chaveDescricao, { descricao, patrimonios: [] });
      }
      setor.grupos.get(chaveDescricao).patrimonios.push(String(item.patrimonio || ''));
      setor.total++;
    });
    return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  function montarResumo(lista) {
    const total = lista.reduce((soma, setor) => soma + setor.total, 0);
    const nomeFiltro = $('setorResumo').selectedOptions[0]?.textContent || 'Todos os setores';
    const linhas = [
      'RESUMO DA COLETA DE PATRIMÔNIO',
      `Setor: ${nomeFiltro}`,
      `Data: ${new Date().toLocaleString('pt-BR')}`,
      `Total: ${total} patrimônio(s)`
    ];

    lista.forEach(setor => {
      linhas.push('', `SETOR: ${setor.nome} (${setor.total})`);
      [...setor.grupos.values()]
        .sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'))
        .forEach(grupo => {
          linhas.push(`${grupo.descricao} (${grupo.patrimonios.length}): ${grupo.patrimonios.join(', ')}`);
        });
    });
    return linhas.join('\n');
  }

  function atualizarResumo() {
    const selecionado = $('setorResumo').value;
    const lista = selecionado ? setores.filter(setor => setor.chave === selecionado) : setores;
    const total = lista.reduce((soma, setor) => soma + setor.total, 0);
    $('contagemResumo').textContent = total
      ? `${total} patrimônio(s) em ${lista.length} setor(es).`
      : 'Nenhum patrimônio salvo neste setor.';
    $('textoResumo').value = total ? montarResumo(lista) : '';
    $('copiarResumo').disabled = total === 0;
    $('statusResumo').textContent = '';
  }

  async function copiarResumo() {
    const texto = $('textoResumo').value;
    if (!texto) return;
    try {
      await navigator.clipboard.writeText(texto);
      $('statusResumo').textContent = 'Resumo copiado. Agora cole onde precisar, como no WhatsApp.';
    } catch {
      $('textoResumo').focus();
      $('textoResumo').select();
      $('statusResumo').textContent = 'Não foi possível copiar automaticamente. O texto foi selecionado; copie e cole onde precisar.';
    }
  }

  async function iniciar() {
    try {
      banco = await abrirBanco();
      banco.onversionchange = () => banco.close();
      itens = await carregarItens();
      setores = agruparPorSetor();
      setores.forEach(setor => $('setorResumo').append(new Option(setor.nome, setor.chave)));
      $('setorResumo').addEventListener('change', atualizarResumo);
      $('copiarResumo').addEventListener('click', copiarResumo);
      atualizarResumo();
    } catch (erro) {
      $('contagemResumo').textContent = erro.message;
      $('copiarResumo').disabled = true;
    }
  }

  iniciar();
})();
