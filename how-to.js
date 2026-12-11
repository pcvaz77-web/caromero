// Ajuda contextual: o menu reproduz somente as opções visíveis ao usuário.
(() => {
  const help = {
    classPanelButton: ['Painel da turma', 'Escolha uma turma no menu lateral e abra o Painel da turma. Selecione uma das ferramentas ao lado para ler a explicação e assistir ao tutorial. Alguns botões do painel são exclusivos de perfis autorizados.'],
    classroomMapAction: ['Editar mapeamento', 'Abra Editar mapeamento no Painel da turma. Organize os alunos nas carteiras, ajuste as fileiras se necessário e salve um rascunho. Quando estiver pronto, publique o mapeamento para os professores.'],
    viewPublishedClassroomMap: ['Ver mapeamento', 'Escolha uma turma e abra Ver mapeamento no Painel da turma para consultar as posições publicadas. Se não houver mapeamento publicado, peça a quem gerencia a turma que o prepare.'],
    openSiapGrades: ['Extrair notas do SIAP', 'No Painel da turma, abra Extrair notas do SIAP. Na página autenticada do SIAP, selecione a turma, a disciplina e o bimestre. Capture os dados, confira a prévia e confirme a importação para os cards dos alunos. Disponível para professores com vínculo ativo na escola.'],
    openSiapAbsences: ['Extrair faltas do SIAP', 'No Painel da turma, abra Extrair faltas do SIAP. Capture a tela de notas da turma no SIAP, confira os nomes e as faltas na prévia e marque somente os alunos corretos antes de importar. Disponível para professores com vínculo ativo na escola.'],
    classExamAction: ['Provas da turma', 'Abra Provas da turma para criar provas mensais ou bimestrais. Escolha o tipo, a disciplina e as questões; revise antes de finalizar. Depois, você pode imprimir a prova e o gabarito.'],
    classAdaptedExam: ['Provas adaptadas', 'Para preparar uma prova adaptada para um aluno desta turma, abra Meu CEPI > Provas. Na prova principal, use Configurar adaptação para escolher os alunos e os responsáveis. É possível selecionar qualquer aluno ativo das turmas da prova, mesmo sem laudo ou marcador. Depois, abra Prova adaptada escrita para lançar as questões e finalizar a versão para impressão.'],
    openAttendanceSettings: ['Configurar frequência', 'Defina os limites percentuais usados para classificar os alunos como frequentes, faltosos ou em busca ativa. Confira os valores antes de salvar para a escola.'],
    openSiapImportManager: ['Gerenciar capturas do SIAP', 'Consulte as importações da turma por disciplina e bimestre. Ao limpar uma captura, os dados importados saem dos cards e das etiquetas; confira a seleção antes de confirmar.'],
    classroomInstallAction: ['Instalar extensão de frequência', 'Use o link no Painel da turma para instalar ou atualizar a extensão de leitura de frequência. Depois, abra o SIAP e siga o fluxo de captura da turma.'],
    regularExamNav: ['Correção de provas', 'Abra a avaliação no SIAP e escolha a turma e a disciplina. Na extensão, conecte o celular pelo QR Code, leia o gabarito e fotografe os cartões. Confira nomes e respostas antes de enviar os resultados e salvar no SIAP. As provas de bloco do CEPI ficam em Meu CEPI.'],
    cepiNav: ['Meu CEPI', 'Acesse os recursos do CEPI disponíveis para sua escola, como provas, acompanhamento e registros pedagógicos. As opções exibidas dependem das suas permissões.'],
    cepiTutoring: ['Tutoria', 'Abra Tutoria no Meu CEPI para consultar os tutores e seus alunos tutorandos. Se o seu perfil permite gerenciar, use as ações disponíveis para cadastrar tutores e distribuir alunos.'],
    cepiTutoringReport: ['Relatório', 'Abra Relatório no Meu CEPI, selecione os dados do atendimento e gere a ficha individual em PDF. Confira as informações antes de imprimir ou compartilhar.'],
    cepiProvas: ['Provas', 'Abra Provas no Meu CEPI para consultar ou preparar Provas de Bloco, Provas Bimestrais e Simulados. Escolha o tipo, a turma, a disciplina e o bimestre; revise os dados antes de salvar ou imprimir.'],
    cepiAdaptedExam: ['Provas adaptadas', 'Em Meu CEPI > Provas, cadastre ou abra a prova principal e clique em Configurar adaptação. Selecione os alunos ativos das turmas escolhidas que precisam da adaptação, com ou sem laudo ou marcador, e os responsáveis pelas questões. Em Prova adaptada escrita, escolha o aluno da versão ou deixe o nome para preencher à mão na impressão. Lance uma questão por vez, escolha as linhas de resposta, mude de disciplina quando necessário e finalize para avisar que a prova está pronta para impressão. A versão impressa é nominal quando um aluno foi escolhido, traz ADAPTADA no cabeçalho e usa uma coluna.'],
    cepiCorrecao: ['Correção de provas', 'Abra Correção de provas no Meu CEPI, escolha a prova e confira a turma, os cartões e os resultados antes de confirmar a correção.'],
    cepiRanking: ['Ranking de médias', 'Abra Ranking de médias para comparar os resultados das provas por disciplina, turma e bimestre. Ajuste os filtros para consultar o recorte desejado.'],
    cepiBanco: ['Banco de questões', 'Abra Banco de questões para consultar as questões compartilhadas. Use os filtros para encontrar questões e, se autorizado, cadastre ou edite as questões usadas nas provas.'],
    cepiCabecalho: ['Cabeçalho das provas', 'Abra Cabeçalho das provas para conferir a identificação da escola e do estado usada na impressão. Se tiver permissão, ajuste os dados e salve antes de gerar novas provas.'],
    cepiEletiva: ['Eletivas', 'Abra Eletivas para consultar propostas, turmas, vagas e participantes. Se tiver permissão, cadastre ou atualize as informações da eletiva.'],
    cepiClube: ['Clubes', 'Abra Clubes para consultar os clubes, seus líderes e estudantes participantes. Se tiver permissão, cadastre ou atualize os registros.'],
    cepiOficina: ['Oficinas', 'Abra Oficinas para consultar as atividades e seus participantes. Se tiver permissão, cadastre ou atualize os registros.'],
    cepiListas: ['Imprimir listas', 'Abra Imprimir listas para gerar a relação de alunos por turma, com as informações de eletiva, clube e tutor. Confira a turma antes de imprimir.'],
    cepiLideres: ['Líderes', 'Abra Líderes para consultar ou gerenciar a identificação dos estudantes líderes, conforme as permissões do seu perfil. Confira os alunos selecionados antes de salvar.'],
    schoolCalendar2027Nav: ['Calendário Escolar', 'Consulte os meses do calendário escolar e passe o mouse ou toque em uma data para ver a indicação daquele dia.'],
    schoolDailyAttendanceNav: ['Frequência da Secretaria', 'Consulte os registros de frequência disponíveis para a secretaria. Selecione o período e a turma para acompanhar as informações.'],
    reportsNav: ['Relatórios', 'Abra os relatórios disponíveis, escolha os filtros necessários e confira os dados antes de imprimir ou exportar.'],
    occurrenceNav: ['Ocorrências', 'Para registrar, selecione a turma e o aluno, informe a data e descreva o fato. Você pode anexar foto ou PDF. Para consultar registros, use Buscar Ocorrência e filtre por período, turma ou nome.'],
    uniformNav: ['Controle de Itens', 'Acompanhe os itens registrados para os estudantes e use as opções disponíveis para registrar entregas ou consultar o histórico.'],
    counselorNav: ['Gerenciar Conselheiros', 'Consulte e organize os conselheiros das turmas. Verifique a turma selecionada antes de alterar uma atribuição.'],
    observationsNav: ['Gerenciar observações', 'Organize as observações usadas nos perfis dos estudantes e confira o efeito das alterações antes de salvar.'],
    permissionsNav: ['Permissões', 'Consulte os usuários da escola e defina os acessos de cada perfil. Revise as permissões antes de salvar, pois elas controlam as funções disponíveis.'],
    schoolInvitationsNav: ['Convites', 'Gere e acompanhe convites para usuários da escola. Confira o destinatário e o perfil antes de compartilhar o convite.'],
    homeCommunicationButton: ['Comunicação', 'Publique lembretes para a escola e escolha quais informações automáticas aparecem no painel da página inicial.'],
    schoolYearNav: ['Preparar novo ano letivo', 'Use as etapas de preparação do novo ano letivo para revisar turmas e estudantes antes de concluir a transição.'],
    profileNav: ['Meu Perfil', 'Atualize seus dados pessoais e sua senha. Para trocar a senha, informe a senha atual.'],
    familySchoolNav: ['Portal da Família', 'Consulte as opções do Portal da Família disponíveis para sua escola, como convites e registros de entrada.']
  };
  const panelTopics = [
    'classroomMapAction', 'viewPublishedClassroomMap', 'openSiapAbsences',
    'openSiapGrades', 'openSiapImportManager', 'classExamAction', 'classAdaptedExam',
    'openAttendanceSettings', 'classroomInstallAction'
  ];
  const cepiTopics = [
    ['cepiTutoring', '#openTutoring'], ['cepiTutoringReport', '#openTutoringReport'],
    ['cepiProvas', '[data-cepi-workspace="provas"]'],
    ['cepiAdaptedExam', '[data-cepi-workspace="provas"]'],
    ['cepiCorrecao', '[data-cepi-workspace="correcao"]'],
    ['cepiRanking', '[data-cepi-workspace="ranking"]'],
    ['cepiBanco', '[data-cepi-workspace="banco"]'],
    ['cepiCabecalho', '[data-cepi-workspace="cabecalho"]'],
    ['cepiEletiva', '[data-cepi-workspace="eletiva"]'],
    ['cepiClube', '[data-cepi-workspace="clube"]'],
    ['cepiOficina', '[data-cepi-workspace="oficina"]'],
    ['cepiListas', '[data-cepi-workspace="listas"]'],
    ['cepiLideres', '[data-cepi-workspace="lideres"]']
  ];
  window.carometroHowToCatalog = help;
  const validUrl = url => /^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(url || '');
  let tutorials = {};
  let lastFocus = null;

  async function loadTutorials() {
    const result = await db.from('platform_tutorials').select('function_key,youtube_url');
    if (result.error) return result.error;
    tutorials = Object.fromEntries((result.data || []).map(row => [row.function_key, row]));
    return null;
  }

  function visibleEntries() {
    const entries = [...document.querySelectorAll('#app .side .nav > button')]
      .filter(button => button.id !== 'howToNav' && help[button.id] && !button.hidden && !button.classList.contains('hidden') && button.getAttribute('aria-hidden') !== 'true' && getComputedStyle(button).display !== 'none')
      .map(button => [button.id, help[button.id]]);
    const panelButton = document.getElementById('classPanelButton');
    const role = window.getActiveSchoolRole?.();
    const canSeePanel = panelButton && (!panelButton.classList.contains('hidden') || permission?.role === 'admin' || permission?.is_coordinator || permission?.can_view_class_summary || role === 'teacher' || role === 'school_admin');
    if (canSeePanel) entries.unshift(['classPanelButton', help.classPanelButton]);
    return entries;
  }

  function showTopic(key) {
    const modal = document.getElementById('howToModal');
    const entry = help[key];
    if (!modal || !entry) return;
    modal.querySelector('#howToTitle').textContent = entry[0];
    modal.querySelector('#howToText').textContent = entry[1];
    const link = modal.querySelector('#howToVideo');
    const configured = tutorials[key];
    if (validUrl(configured?.youtube_url)) {
      link.href = configured.youtube_url;
      link.textContent = 'Ver tutorial';
      link.hidden = false;
    } else {
      link.removeAttribute('href');
      link.hidden = true;
    }
    modal.querySelector('#howToVideoPending').hidden = !link.hidden;
  }

  function availablePanelTopics() {
    return panelTopics;
  }

  function availableCepiTopics() {
    return cepiTopics.filter(([, selector]) => {
      const button = document.querySelector(`#cepiHome ${selector}`);
      return button && !button.hidden && !button.classList.contains('hidden') && button.getAttribute('aria-hidden') !== 'true' && getComputedStyle(button).display !== 'none';
    }).map(([key]) => key);
  }

  function choosePanelTopic(key) {
    const modal = document.getElementById('howToModal');
    modal.querySelectorAll('[data-how-to-topic]').forEach(button => {
      const selected = button.dataset.howToTopic === key;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-current', selected ? 'page' : 'false');
    });
    showTopic(key);
  }

  function choose(key) {
    const modal = document.getElementById('howToModal');
    if (!modal || !help[key]) return;
    modal.querySelectorAll('[data-how-to-key]').forEach(button => {
      const selected = button.dataset.howToKey === key;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-current', selected ? 'page' : 'false');
    });
    const panel = modal.querySelector('#howToPanelTopics');
    const panelMode = key === 'classPanelButton' || key === 'cepiNav';
    modal.querySelector('.how-to-content').classList.toggle('panel-mode', panelMode);
    panel.hidden = !panelMode;
    panel.replaceChildren();
    if (panelMode) {
      panel.setAttribute('aria-label', key === 'cepiNav' ? 'Funções do Meu CEPI' : 'Ferramentas do Painel da turma');
      (key === 'cepiNav' ? availableCepiTopics() : availablePanelTopics()).forEach(topic => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.howToTopic = topic;
        button.textContent = help[topic][0];
        button.onclick = () => choosePanelTopic(topic);
        panel.append(button);
      });
    }
    showTopic(key);
  }

  function close() {
    document.getElementById('howToModal')?.classList.add('hidden');
    lastFocus?.focus();
  }

  async function open() {
    const modal = document.getElementById('howToModal');
    if (!modal) return;
    lastFocus = document.activeElement;
    const entries = visibleEntries();
    const list = modal.querySelector('#howToList');
    list.replaceChildren();
    entries.forEach(([key, [label]]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.howToKey = key;
      button.textContent = label;
      button.onclick = () => choose(key);
      list.append(button);
    });
    modal.classList.remove('hidden');
    choose(entries[0]?.[0] || 'profileNav');
    list.querySelector('button')?.focus();
    await loadTutorials();
    const selected = list.querySelector('.active')?.dataset.howToKey;
    const selectedTopic = modal.querySelector('#howToPanelTopics .active')?.dataset.howToTopic;
    if (!modal.classList.contains('hidden') && selected) {
      choose(selected);
      if (selectedTopic) choosePanelTopic(selectedTopic);
    }
  }

  async function openOwner() {
    const root = document.getElementById('platformTutorialsRoot');
    if (!root) return;
    root.textContent = 'Carregando tutoriais…';
    const error = await loadTutorials();
    if (error) { root.textContent = `Não foi possível carregar os tutoriais: ${error.message}`; return; }
    root.replaceChildren();
    const intro = document.createElement('p');
    intro.textContent = 'Cadastre o vídeo de cada função. Sem link, a explicação escrita continua disponível e o botão de vídeo fica oculto.';
    root.append(intro);
    const makeGroup = (title, count) => {
      const group = document.createElement('details');
      group.className = 'how-to-owner-group';
      const summary = document.createElement('summary');
      summary.textContent = `${title} · ${count} funções`;
      group.append(summary);
      return group;
    };
    const panelGroup = makeGroup('Painel da turma', panelTopics.length);
    const cepiGroup = makeGroup('Meu CEPI', cepiTopics.length);
    const panelKeys = new Set(['classPanelButton', ...panelTopics]);
    Object.entries(help).forEach(([key, [title]]) => {
      const row = tutorials[key] || {};
      const card = document.createElement('form');
      card.className = 'how-to-owner-card';
      const heading = document.createElement('h4');
      heading.textContent = title;
      const description = document.createElement('p');
      description.textContent = help[key][1];
      const fields = document.createElement('div');
      fields.className = 'how-to-owner-fields';
      const makeField = (label, type, value) => {
        const wrapper = document.createElement('label');
        wrapper.textContent = label;
        const input = document.createElement('input');
        input.type = type;
        input.value = value;
        wrapper.append(input);
        fields.append(wrapper);
        return input;
      };
      const url = makeField('Link do YouTube', 'url', row.youtube_url || '');
      url.placeholder = 'https://www.youtube.com/watch?v=...';
      const save = document.createElement('button');
      save.type = 'submit';
      save.className = 'btn primary';
      save.textContent = 'Salvar tutorial';
      const status = document.createElement('span');
      status.setAttribute('role', 'status');
      card.append(heading);
      if (key === 'classAdaptedExam' || key === 'cepiAdaptedExam') card.append(description);
      card.append(fields, save, status);
      card.onsubmit = async event => {
        event.preventDefault();
        const youtubeUrl = url.value.trim();
        if (youtubeUrl && !validUrl(youtubeUrl)) { status.textContent = 'Use um link do YouTube.'; return; }
        save.disabled = true;
        const result = await db.from('platform_tutorials').upsert({function_key:key, youtube_url:youtubeUrl || null, button_label:'Ver tutorial', button_color:'#356ae6', updated_at:new Date().toISOString()});
        status.textContent = result.error ? result.error.message : 'Tutorial salvo.';
        save.disabled = false;
        if (!result.error) tutorials[key] = {youtube_url:youtubeUrl || null};
      };
      if (key === 'classPanelButton') root.append(panelGroup);
      if (key === 'cepiNav') root.append(cepiGroup);
      (panelKeys.has(key) ? panelGroup : key === 'cepiNav' || key.startsWith('cepi') ? cepiGroup : root).append(card);
    });
  }
  window.openPlatformTutorials = openOwner;

  document.addEventListener('DOMContentLoaded', () => {
    const nav = document.querySelector('#app .side .nav');
    if (!nav) return;
    const opener = document.createElement('button');
    opener.id = 'howToNav';
    opener.type = 'button';
    opener.innerHTML = '<span class="navigation-vector navigation-vector-laptop-user" aria-hidden="true"></span><span class="navigation-label">Como Usar</span>';
    opener.setAttribute('aria-label', 'Como Usar');
    nav.insertBefore(opener, document.getElementById('profileNav') || null);
    opener.onclick = open;
    const modal = document.createElement('div');
    modal.id = 'howToModal';
    modal.className = 'modal-bg hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'howToHeading');
    modal.innerHTML = '<div class="how-to-dialog"><header class="how-to-head"><div><h2 id="howToHeading">Como Usar</h2><p>Escolha uma função para ler as orientações.</p></div><button id="howToClose" type="button" aria-label="Fechar">×</button></header><div class="how-to-body"><nav id="howToList" aria-label="Funções disponíveis"></nav><article class="how-to-content"><nav id="howToPanelTopics" aria-label="Ferramentas do Painel da turma" hidden></nav><div class="how-to-detail"><h3 id="howToTitle"></h3><p id="howToText"></p><a id="howToVideo" target="_blank" rel="noopener noreferrer" hidden>Ver tutorial</a><p id="howToVideoPending" class="how-to-pending">O vídeo desta função ainda não foi cadastrado.</p></div></article></div></div>';
    document.body.append(modal);
    modal.querySelector('#howToClose').onclick = close;
    modal.onclick = event => { if (event.target === modal) close(); };
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !modal.classList.contains('hidden')) close(); });
  });
})();
