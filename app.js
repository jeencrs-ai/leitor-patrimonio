(() => {
  const DB_NAME = 'coleta_patrimonio_independente';
  const DB_VERSION = 1;
  const STORE = 'itens';

  let banco;
  let itens = [];
  let existentes = new Set();
  let scanner;
  let confirmacaoDuplicidade = '';
  let ultimoCodigoEscaneado = '';
  let salvando = false;
  let editandoId = null;
  let mostrarTodosSetores = false;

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
        const db = pedido.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
      pedido.onblocked = () => reject(new Error('Feche as outras abas do sistema e tente novamente.'));
    });
  }

  function getAll(loja) {
    return new Promise((resolve, reject) => {
      if (!banco.objectStoreNames.contains(loja)) {
        resolve([]);
        return;
      }
      const pedido = banco.transaction(loja, 'readonly').objectStore(loja).getAll();
      pedido.onsuccess = () => resolve(pedido.result || []);
      pedido.onerror = () => reject(pedido.error);
    });
  }

  async function carregarDados() {
    itens = await getAll(STORE);

    atualizarPatrimoniosExistentes();
    atualizarSugestoesSetor();
  }

  function atualizarSugestoesSetor() {
    const setores = [...new Set(itens.map(item => String(item.setor || '').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    $('setores').replaceChildren(...setores.map(setor => new Option(setor, setor)));

    const descricoes = [...new Set(itens.map(item => String(item.descricao || '').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    $('descricoes').replaceChildren(...descricoes.map(descricao => new Option(descricao, descricao)));
  }

  function atualizarPatrimoniosExistentes() {
    existentes = new Set();
    itens.forEach(item => {
      if (item.patrimonio) existentes.add(normalizar(item.patrimonio));
    });
  }

  function codigoAtual() {
    return normalizar($('patrimonio').value);
  }

  function validarPatrimonio() {
    const campo = $('patrimonio');
    const codigo = codigoAtual();
    if (!codigo) {
      $('validacaoPatrimonio').textContent = '';
      campo.removeAttribute('aria-invalid');
      return false;
    }
    if (existentes.has(codigo)) {
      $('validacaoPatrimonio').textContent = `Patrimônio já existe: ${campo.value.trim()}`;
      campo.setAttribute('aria-invalid', 'true');
      return true;
    }
    $('validacaoPatrimonio').textContent = 'Patrimônio disponível.';
    campo.removeAttribute('aria-invalid');
    return false;
  }

  function gravar(item) {
    return new Promise((resolve, reject) => {
      const transacao = banco.transaction(STORE, 'readwrite');
      transacao.objectStore(STORE).put(item);
      transacao.oncomplete = () => resolve();
      transacao.onerror = () => reject(transacao.error);
      transacao.onabort = () => reject(transacao.error);
    });
  }

  function excluirDoBanco(id) {
    return new Promise((resolve, reject) => {
      const transacao = banco.transaction(STORE, 'readwrite');
      transacao.objectStore(STORE).delete(id);
      transacao.oncomplete = () => resolve();
      transacao.onerror = () => reject(transacao.error);
      transacao.onabort = () => reject(transacao.error);
    });
  }

  async function salvar() {
    if (salvando) return;
    const setor = $('setor').value.trim();
    const descricao = $('descricao').value.trim();
    const codigoDigitado = $('patrimonio').value.trim();

    if (!setor) {
      $('status').textContent = 'Informe o setor antes de iniciar a leitura.';
      $('setor').focus();
      return;
    }
    if (!descricao) {
      $('status').textContent = 'Informe a descrição antes de bipar.';
      $('descricao').focus();
      return;
    }
    if (!codigoDigitado) {
      $('status').textContent = 'Aponte a câmera ou digite o patrimônio.';
      $('patrimonio').focus();
      return;
    }

    const codigo = normalizar(codigoDigitado);
    if (existentes.has(codigo) && confirmacaoDuplicidade !== codigo) {
      $('duplicidadeMensagem').textContent =
        `O patrimônio ${codigoDigitado} já está registrado nesta nova coleta.`;
      $('duplicidadeDialog').showModal();
      return;
    }

    const item = {
      id: crypto.randomUUID(),
      setor,
      patrimonio: codigoDigitado,
      descricao,
      coletadoEm: new Date().toISOString()
    };

    salvando = true;
    try {
      await gravar(item);
      existentes.add(codigo);
      confirmacaoDuplicidade = '';
      itens.push(item);
      $('patrimonio').value = '';
      $('validacaoPatrimonio').textContent = '';
      $('patrimonio').removeAttribute('aria-invalid');
      renderLista();
      $('status').textContent = `Salvo: ${codigoDigitado} · ${descricao}`;
      $('patrimonio').focus();
      atualizarSugestoesSetor();
    } catch (erro) {
      $('status').textContent = `Não foi possível salvar: ${erro.message}`;
      ultimoCodigoEscaneado = '';
    } finally {
      salvando = false;
    }
  }

  async function receberCodigo(codigo) {
    const limpo = String(codigo || '').trim();
    if (!limpo || limpo === ultimoCodigoEscaneado) return;

    ultimoCodigoEscaneado = limpo;
    $('patrimonio').value = limpo;
    $('cameraStatus').textContent = `✓ Leitura realizada: ${limpo}. Salvando patrimônio…`;
    $('cameraStatus').classList.add('leitura-ok');
    validarPatrimonio();
    await salvar();
    if (existentes.has(normalizar(limpo))) {
      $('cameraStatus').textContent = `✓ Código lido: ${limpo}. Confira o registro na lista de itens coletados.`;
    }
  }

  function renderLista() {
    const termo = normalizar($('busca').value);
    const setores = new Map();
    itens.slice().sort((a, b) => (b.coletadoEm || '').localeCompare(a.coletadoEm || '')).forEach(item => {
      const nomeSetor = String(item.setor || '').trim() || 'Setor não informado';
      const chaveSetor = normalizar(nomeSetor);
      if (!setores.has(chaveSetor)) setores.set(chaveSetor, { nome: nomeSetor, grupos: new Map() });
      const setor = setores.get(chaveSetor);
      const chaveDescricao = normalizar(item.descricao);
      if (!setor.grupos.has(chaveDescricao)) {
        setor.grupos.set(chaveDescricao, { descricao: item.descricao, itens: [] });
      }
      setor.grupos.get(chaveDescricao).itens.push(item);
    });

    // Os itens estão ordenados do mais recente para o mais antigo; o primeiro
    // setor encontrado é o último que recebeu uma coleta.
    const setorMaisRecente = setores.size ? setores.values().next().value.nome : null;
    $('mostrarTodos').textContent = mostrarTodosSetores ? 'Mostrar só o último' : 'Ver outros setores';
    $('mostrarTodos').hidden = setores.size < 2;

    $('lista').replaceChildren();
    let totalEncontrado = 0;
    [...setores.values()].forEach(setor => {
      if (!mostrarTodosSetores && !termo && normalizar(setor.nome) !== normalizar(setorMaisRecente)) return;
      const setorEncontrado = !termo || normalizar(setor.nome).includes(termo);
      const gruposVisiveis = [];
      let totalSetor = 0;

      setor.grupos.forEach(grupo => {
        const descricaoEncontrada = !termo || normalizar(grupo.descricao).includes(termo);
        const correspondentes = grupo.itens.filter(item =>
          setorEncontrado || descricaoEncontrada || !termo || normalizar(item.patrimonio).includes(termo)
        );
        if (!correspondentes.length) return;
        totalSetor += correspondentes.length;
        gruposVisiveis.push({ ...grupo, itens: correspondentes });
      });

      if (!totalSetor) return;
      totalEncontrado += totalSetor;

      const secaoSetor = document.createElement('section');
      secaoSetor.className = 'setor-secao';
      const tituloSetor = document.createElement('h3');
      tituloSetor.textContent = setor.nome;
      const total = document.createElement('small');
      total.textContent = `${totalSetor} patrimônio(s)`;
      secaoSetor.append(tituloSetor, total);

      gruposVisiveis.forEach(grupo => {
        const bloco = document.createElement('div');
        bloco.className = 'grupo-bloco';
        const titulo = document.createElement('strong');
        titulo.textContent = grupo.descricao;
        const detalhe = document.createElement('small');
        detalhe.textContent = `${grupo.itens.length} item(ns)`;
        const listaItens = document.createElement('div');
        listaItens.className = 'itens-do-grupo';

        grupo.itens.forEach(item => {
          if (item.id === editandoId) {
            listaItens.append(criarFormularioEdicao(item));
            return;
          }
          const linha = document.createElement('div');
          linha.className = 'item-linha';
          const patrimonio = document.createElement('span');
          patrimonio.className = 'item-patrimonio';
          patrimonio.textContent = item.patrimonio;
          const data = document.createElement('small');
          data.textContent = new Date(item.coletadoEm).toLocaleString('pt-BR');
          const acoes = document.createElement('div');
          acoes.className = 'item-acoes';
          const editar = document.createElement('button');
          editar.className = 'acao-item';
          editar.type = 'button';
          editar.textContent = 'Editar';
          editar.setAttribute('aria-label', `Editar ${item.patrimonio}`);
          editar.addEventListener('click', () => iniciarEdicao(item.id));
          const excluir = document.createElement('button');
          excluir.className = 'acao-item excluir';
          excluir.type = 'button';
          excluir.textContent = 'Excluir';
          excluir.setAttribute('aria-label', `Excluir ${item.patrimonio}`);
          excluir.addEventListener('click', () => removerItem(item.id));
          acoes.append(editar, excluir);
          linha.append(patrimonio, data, acoes);
          listaItens.append(linha);
        });

        bloco.append(titulo, detalhe, listaItens);
        secaoSetor.append(bloco);
      });

      $('lista').append(secaoSetor);
    });

    $('resumo').textContent = totalEncontrado
      ? `${totalEncontrado} patrimônio(s) em ${$('lista').children.length} setor(es).`
      : 'Nenhum patrimônio coletado.';
    atualizarBotaoResumo();
  }

  function criarFormularioEdicao(item) {
    const form = document.createElement('form');
    form.className = 'edicao-item';
    const setor = document.createElement('input');
    setor.value = item.setor || '';
    setor.required = true;
    setor.setAttribute('list', 'setores');
    setor.setAttribute('aria-label', 'Setor do patrimônio');
    const descricao = document.createElement('input');
    descricao.value = item.descricao;
    descricao.required = true;
    descricao.setAttribute('aria-label', 'Descrição do patrimônio');
    const patrimonio = document.createElement('input');
    patrimonio.value = item.patrimonio;
    patrimonio.required = true;
    patrimonio.setAttribute('aria-label', 'Número do patrimônio');
    const acoes = document.createElement('div');
    acoes.className = 'item-acoes';
    const salvarEdicao = document.createElement('button');
    salvarEdicao.type = 'submit';
    salvarEdicao.className = 'acao-item';
    salvarEdicao.textContent = 'Salvar';
    const cancelar = document.createElement('button');
    cancelar.type = 'button';
    cancelar.className = 'acao-item';
    cancelar.textContent = 'Cancelar';
    cancelar.addEventListener('click', () => {
      editandoId = null;
      renderLista();
    });
    form.addEventListener('submit', evento => {
      evento.preventDefault();
      atualizarItem(item.id, setor.value, descricao.value, patrimonio.value);
    });
    acoes.append(salvarEdicao, cancelar);
    form.append(setor, descricao, patrimonio, acoes);
    return form;
  }

  function iniciarEdicao(id) {
    editandoId = id;
    renderLista();
    $('lista').querySelector('.edicao-item input')?.focus();
  }

  async function atualizarItem(id, setor, descricao, patrimonio) {
    if (salvando) return;
    const original = itens.find(item => item.id === id);
    if (!original) return;
    const novoSetor = setor.trim();
    const novaDescricao = descricao.trim();
    const novoPatrimonio = patrimonio.trim();
    if (!novoSetor || !novaDescricao || !novoPatrimonio) return;

    const duplicado = itens.find(item =>
      item.id !== id && normalizar(item.patrimonio) === normalizar(novoPatrimonio)
    );
    if (duplicado && !window.confirm(`O patrimônio ${novoPatrimonio} já existe nesta coleta. Deseja manter os dois registros?`)) return;

    salvando = true;
    try {
      const atualizado = {
        ...original,
        setor: novoSetor,
        descricao: novaDescricao,
        patrimonio: novoPatrimonio,
        atualizadoEm: new Date().toISOString()
      };
      await gravar(atualizado);
      itens = itens.map(item => item.id === id ? atualizado : item);
      editandoId = null;
      atualizarPatrimoniosExistentes();
      atualizarSugestoesSetor();
      renderLista();
      $('status').textContent = `Registro ${novoPatrimonio} atualizado.`;
    } catch (erro) {
      $('status').textContent = `Não foi possível editar o registro: ${erro.message}`;
    } finally {
      salvando = false;
    }
  }

  async function removerItem(id) {
    const item = itens.find(registro => registro.id === id);
    if (!item || !window.confirm(`Excluir o patrimônio ${item.patrimonio} — ${item.descricao}?`)) return;

    try {
      await excluirDoBanco(id);
      itens = itens.filter(registro => registro.id !== id);
      if (editandoId === id) editandoId = null;
      atualizarPatrimoniosExistentes();
      atualizarSugestoesSetor();
      renderLista();
      $('status').textContent = `Patrimônio ${item.patrimonio} excluído.`;
    } catch (erro) {
      $('status').textContent = `Não foi possível excluir o patrimônio: ${erro.message}`;
    }
  }

  function atualizarBotaoResumo() {
    $('totalResumo').textContent = `${itens.length} patrimônio(s) salvo(s)`;
    $('abrirResumo').setAttribute('aria-disabled', String(itens.length === 0));
  }

  function exportarExcel() {
    if (!itens.length) {
      $('status').textContent = 'Ainda não há patrimônios para exportar.';
      return;
    }

    const escapar = valor => `"${String(valor ?? '').replace(/"/g, '""')}"`;
    const linhas = [
      ['Setor', 'Categoria', 'Patrimônio', 'Data do lançamento'],
      ...itens
        .slice()
        .sort((a, b) => (a.setor || '').localeCompare(b.setor || '', 'pt-BR') ||
          (a.descricao || '').localeCompare(b.descricao || '', 'pt-BR') ||
          (a.patrimonio || '').localeCompare(b.patrimonio || '', 'pt-BR'))
        .map(item => [
          item.setor,
          item.descricao,
          item.patrimonio,
          item.coletadoEm ? new Date(item.coletadoEm).toLocaleString('pt-BR') : ''
        ])
    ];
    const csv = '\uFEFF' + linhas.map(linha => linha.map(escapar).join(';')).join('\r\n');
    const arquivo = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lista-patrimonios-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    $('status').textContent = `Lista exportada com ${itens.length} patrimônio(s). Abra o arquivo no Excel.`;
  }

  async function abrirCamera() {
    const dialog = $('cameraDialog');
    $('codigoManual').value = $('patrimonio').value;
    ultimoCodigoEscaneado = '';
    dialog.showModal();
    $('cameraStatus').textContent = 'Aponte a câmera para a etiqueta do patrimônio.';
    $('cameraStatus').classList.remove('leitura-ok');

    if (!window.Html5Qrcode) {
      $('cameraStatus').textContent = 'Câmera indisponível. Use o campo de patrimônio.';
      $('codigoManual').focus();
      return;
    }

    scanner = new Html5Qrcode('reader');
    try {
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 280, height: 180 } },
        codigo => receberCodigo(codigo)
      );
    } catch (erro) {
      $('cameraStatus').textContent = `Não foi possível abrir a câmera: ${erro.message}. Use o campo de patrimônio.`;
    }
  }

  async function fecharCamera() {
    if (scanner?.isScanning) await scanner.stop().catch(() => {});
    scanner = null;
    if ($('cameraDialog').open) $('cameraDialog').close();
  }

  async function usarCodigoManual() {
    const codigo = $('codigoManual').value.trim();
    if (!codigo) {
      $('cameraStatus').textContent = 'Digite o patrimônio.';
      return;
    }
    await fecharCamera();
    $('patrimonio').value = codigo;
    validarPatrimonio();
    await salvar();
  }

  async function iniciar() {
    try {
      banco = await abrirBanco();
      banco.onversionchange = () => banco.close();
      await carregarDados();
      renderLista();

      $('formColeta').addEventListener('submit', evento => {
        evento.preventDefault();
        salvar();
      });
      $('patrimonio').addEventListener('input', validarPatrimonio);
      $('patrimonio').addEventListener('keydown', evento => {
        if (evento.key === 'Enter') {
          evento.preventDefault();
          salvar();
        }
      });
      $('setor').addEventListener('keydown', evento => {
        if (evento.key === 'Enter') {
          evento.preventDefault();
          $('descricao').focus();
        }
      });
      $('descricao').addEventListener('keydown', evento => {
        if (evento.key === 'Enter') {
          evento.preventDefault();
          $('patrimonio').focus();
        }
      });
      $('busca').addEventListener('input', renderLista);
      $('mostrarTodos').addEventListener('click', () => {
        mostrarTodosSetores = !mostrarTodosSetores;
        renderLista();
      });
      $('exportarExcel').addEventListener('click', exportarExcel);
      $('abrirCamera').addEventListener('click', abrirCamera);
      $('fecharCamera').addEventListener('click', fecharCamera);
      $('usarCodigoManual').addEventListener('click', usarCodigoManual);
      $('abrirResumo').addEventListener('click', evento => {
        if (itens.length) return;
        evento.preventDefault();
        $('status').textContent = 'Ainda não há patrimônios para resumir.';
      });
      $('cameraDialog').addEventListener('cancel', evento => {
        evento.preventDefault();
        fecharCamera();
      });
      $('cancelarDuplicidade').addEventListener('click', () => {
        confirmacaoDuplicidade = '';
        $('duplicidadeDialog').close();
        $('patrimonio').value = '';
        $('setor').focus();
      });
      $('confirmarDuplicidade').addEventListener('click', () => {
        confirmacaoDuplicidade = codigoAtual();
        $('duplicidadeDialog').close();
        salvar();
      });

      $('patrimonio').focus();
    } catch (erro) {
      $('status').textContent = erro.message;
    }
  }

  iniciar();
})();
