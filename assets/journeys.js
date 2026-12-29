/* The moments: the only collection of the app, its list, the page of each one and the form. */
const Journeys = (() => {
  let periodPicker;
  const M=TravelHubModel, labels={planejada:'Planejado',concluida:'Concluído',cancelada:'Cancelado'};
  let records=[], facetRecords=null, filter='', query='', year='', country='', tagFilter='', place=null, order='recent', tripId='', editor=null, editorReturnView='dashboard', busy=false, error='', loaded=false, loading=false, deferredProject=false, revision=0;
  const $=id=>document.getElementById(id), esc=value=>escapeHtml(value);
  const uuid=()=>crypto.randomUUID();
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const find=id=>records.find(j=>j.id===id || j.locations.some(l=>l.id===id));
  const button=(text,action,id='',kind='button outlined')=>`<button type="button" class="${kind}" data-journey-action="${action}" data-id="${esc(id)}">${text}</button>`;
  const notice=j=>M.situation(j,today());
  const owns=j=>Social.owns(j);
  // A trip that has not started yet has nothing to conclude, and only who made it concludes it.
  const canFinish=j=>j.status==='planejada' && (!j.startDate || j.startDate<=today());
  function project(persist=true) {
    const done=records.filter(j=>j.status==='concluida'),names=(list,field)=>list.flatMap(j=>M.parts(j).flatMap(part=>part[field] || []));
    addToList('tags',...names(done,'tags').filter(tag=>!M.isMark(tag)));addToList('artists',...names(done,'artists'));
    // The names of a friend's moment are theirs, not mine.
    addToList('companions',...names(done.filter(owns),'travelers'));
    renderHome();renderMapLayer();render();if(state.activeView==='trip')renderTrip();if(state.activeView==='calendar')Calendar.render();Pages.loaded();
    if(persist)Cache.write('moments',records);Social.renderImport();Social.renderPending();Social.redraw();Retro.redraw();
  }
  const cityNames=createCityNames(CITIES_PT);
  /* A stop saved without its position takes the one of the city list, never a guess inside the state. */
  const cityPlaces=new Map(CITIES_PT.map(row=>[`${row[0]}|${cityKey(row[1])}|${row[0]==='BR'?row[2]:''}`,row]));
  function localize(j) { return {...j,locations:j.locations.map(stop=>{
    const iso=countryIso(stop.country),local=cityNames.localize(iso,stop),known=local.lat===null && cityPlaces.get(`${iso}|${cityKey(local.city)}|${iso==='BR'?local.region:''}`);
    return {...local,...(known?{lat:known[3],lng:known[4]}:{})};
  })}; }
  const received=({share,...value})=>({...localize(M.normalize(value)),share});
  function acceptData(list,cached=false) {
    // A moment that cannot be read never hides the others.
    const next=list.flatMap(raw=>{try{return [received(raw)];}catch(e){console.warn('Momento ignorado',raw?.id,e.message);return [];}});
    const changed=!loaded || JSON.stringify(next)!==JSON.stringify(records);
    records=next;loaded=true;error='';
    document.body.classList.remove('journeys-loading');
    if(changed){if(editor || busy){deferredProject=true;}else project(!cached);}
    if(!cached)sync('ok','Atualizado');
  }
  /* While it asks, only the arrow turns. Words appear only when there is something to know. */
  let turning=0;
  function sync(tone,text) {
    // The arrow always finishes its turn.
    clearTimeout(sync.timer);
    if(tone==='loading')turning=Date.now();else if(Date.now()-turning<900){sync.timer=setTimeout(()=>sync(tone,text),900-(Date.now()-turning));return;}
    $('sync-pill').className=`sync ${tone}`;$('sync-text').textContent=text;$('sync-pill').title=tone==='ok'?'Atualizado. Toque para buscar novidades.':text;
  }
  /* A save done while a load was on its way makes that load old: it is asked again. */
  async function load(fresh=false) {
    if(loading && !fresh)return;
    loading=true;const current=++revision;
    if(!loaded){const kept=Cache.read('moments');if(Array.isArray(kept))acceptData(kept,true);}
    error='';sync('loading',loaded?'Atualizando':'Carregando');
    render();
    if(!loaded)document.body.classList.add('journeys-loading');
    try {
      const list=await loadJourneyData();
      if(current===revision){acceptData(list);Social.tidy();Plan.gather();}
    } catch(e) {
      if(current!==revision)return;
      const away=Account.offline(e);
      error=loaded?(away?'Sem conexão. Você está vendo a última cópia deste aparelho.':Account.explain(e)):Account.explain(e);
      sync('warning',away?'Sem conexão':'Não atualizou');render();if(!loaded)renderHomeSign();
      if(!loaded)showToast(error,'error');
    }finally{if(current===revision){loading=false;document.body.classList.remove('journeys-loading');render();}}
  }
  const keep=saved=>{revision++;loading=false;sync('ok','Atualizado');const kept=received(saved);records=[...records.filter(r=>r.id!==kept.id),kept];return kept;};
  /* Mine, over and still waiting for me to say so. */
  const late=()=>records.filter(j=>owns(j) && j.status==='planejada' && j.startDate && (j.endDate || j.startDate)<today());
  const statusNames = {"":"Todos","planejada":"Planejados","concluida":"Concluídos","cancelada":"Cancelados"};
  /* Yellow always means something still ahead or still to do. */
  function tag(j) {
    const now=today();
    if(j.status==='cancelada')return {tag:'cancelado',tone:'quiet'};
    if(j.status!=='planejada')return {};
    if(!j.startDate)return {tag:'sem data'};
    if(j.startDate>now){const n=JourneyRoute.span(now,j.startDate)-1;return {tag:n===1?'amanhã':`em ${n} dias`};}
    return {tag:(j.endDate || j.startDate)<now?(owns(j)?'falta concluir':'já passou'):'agora'};
  }
  function show(filters={}) {
    filter=filters.status || '';year=filters.year || '';country='';tagFilter=filters.tag || '';query=filters.query || '';place=filters.place || null;order=filters.order || 'recent';
    $('j-search').value=query;$('j-sort').value=order;facetRecords=null;
    render();switchView('journeys');
  }
  function tripWords(value) {
    return String(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  }
  function findVisibleJourneys(items, filters) {
    const { status, query, year, country, tag, place, order } = filters;
    const terms = tripWords(query);
    return items.filter(journey => {
      if (status && journey.status !== status) return false;
      if (year && journey.startDate.slice(0, 4) !== year) return false;
      if (country && !journey.locations.some(stop => stop.country === country)) return false;
      if (tag && !journey.tags.includes(tag)) return false;
      // A UF: comes from a click on the retrospective.
      if (place && !journey.locations.some(stop => isBrazilCountry(stop.country) && stop.region === place.uf)) return false;
      if (!terms.length) return true;
      const words = tripWords([journey.name, ...journey.locations.flatMap(stop => [stop.city, stop.region, stop.country]), ...journey.tags, ...journey.artists, ...journey.travelers, ...Social.names(journey)].join(' '));
      return terms.every(term => words.some(word => word.includes(term)));
    }).sort((a, b) => {
      if (order === 'name') return byName(a, b);
      if (order === 'longest') return (b.startDate && M.travelDays(b)) - (a.startDate && M.travelDays(a)) || byName(a, b);
      if (!a.startDate || !b.startDate) return Number(!a.startDate) - Number(!b.startDate) || byName(a, b);
      const dateOrder = order === 'oldest' ? a.startDate.localeCompare(b.startDate) : b.startDate.localeCompare(a.startDate);
      return dateOrder || byName(a, b);
    });
  }
  function updateJourneyFacets() {
    if (facetRecords === records) return;
    facetRecords = records;
    $('journeys-status').querySelectorAll('button').forEach(button => {
      const status = button.dataset.status;
      button.querySelector('small').textContent = status ? records.filter(journey => journey.status === status).length : records.length;
      if (status === 'cancelada') button.hidden = filter !== status && !records.some(journey => journey.status === status);
    });
    const unique = values => [...new Set(values.filter(Boolean))];
    const options = [
      ['j-year', 'Ano', unique(records.map(journey => journey.startDate.slice(0, 4))).sort().reverse(), year],
      ['j-country', 'País', unique(records.flatMap(journey => journey.locations.map(stop => stop.country))), country],
      ['j-tag', 'Tag', unique(records.flatMap(journey => journey.tags)), tagFilter]
    ];
    for (const [id, label, values, selected] of options) {
      if (id !== 'j-year') values.sort((a, b) => a.localeCompare(b, 'pt-BR'));
      const select = $(id);
      select.replaceChildren(new Option(label, ''), ...values.map(value => new Option(value, value)));
      if (id === 'j-tag') select.append(document.createElement('hr'), new Option('Organizar tags…', '*'));
      select.value = values.includes(selected) ? selected : '';
    }
    year = $('j-year').value;
    country = $('j-country').value;
    tagFilter = $('j-tag').value;
  }
  function render() {
    if (!$('journeys-list')) return;
    updateJourneyFacets();
    $('journeys-status').querySelectorAll('button').forEach(button => {
      const selected = button.dataset.status === filter;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', selected);
    });
    const advancedCount = [year, country, tagFilter].filter(Boolean).length;
    $('j-filter-count').textContent = advancedCount || '';
    const visible = findVisibleJourneys(records, { status: filter, query, year, country, tag: tagFilter, place, order });
    const narrowed = Boolean(query.trim() || advancedCount || place);
    $('j-count').textContent = narrowed && visible.length ? plural(visible.length, 'encontrado', 'encontrados') : '';
    $('j-clear').hidden = !narrowed || !visible.length;
    $('j-place').innerHTML = [place && ['place', place.name, ''], year && ['year', year, 'on-phone']].filter(Boolean).map(([value, text, where]) => `<button type="button" class="picked ${where}" data-journey-action="unpick" data-value="${value}" aria-label="Tirar o filtro ${esc(text)}">${esc(text)}${icon('x')}</button>`).join('');
    $('j-error').hidden = !error;
    $('j-error').textContent = error;
    // What is ahead comes first, the nearest on top; what has been lived follows, year by year.
    const ahead = order === 'recent' ? visible.filter(journey => journey.status === 'planejada').sort((a, b) => (a.startDate || '9').localeCompare(b.startDate || '9')) : [];
    const byYear = new Map();
    visible.filter(journey => !ahead.includes(journey)).forEach(journey => { const key = ['name', 'longest'].includes(order) ? '' : journey.startDate.slice(0, 4) || 'Sem data'; if (!byYear.has(key)) byYear.set(key, []); byYear.get(key).push(journey); });
    const note = items => { const days = items.reduce((sum, journey) => sum + (journey.startDate ? M.travelDays(journey) : 0), 0); return `<span class="note">${plural(items.length, 'momento', 'momentos')}${days ? `, ${daysText(days)}` : ''}</span>`; };
    const group = (title, items, full) => `<section class="shelf">${title ? heading(title, note(items)) : ''}<div class="tickets">${items.map(journey => momentCard(journey, { year: full === 'ahead' ? farAhead(journey) : full })).join('')}</div></section>`;
    const nothing = !loaded ? '<p>Carregando momentos…</p>' : narrowed ? `<p>Nada encontrado.</p>${button('Limpar busca e filtros', 'clear')}`
      : `<p>${filter ? `Nenhum momento ${labels[filter].toLowerCase()}.` : 'Nenhum momento ainda.'}</p>${filter === 'cancelada' ? '' : `<button type="button" class="button outlined" data-go="editor">${icon('plus')}Novo momento</button>`}`;
    $('journeys-list').innerHTML = (ahead.length ? group('Vem aí', ahead, 'ahead') : '') + [...byYear].map(([title, items]) => group(title, items, !title)).join('') || (!loaded && error ? '' : `<div class="empty-panel">${icon(narrowed ? 'search' : 'tickets')}${nothing}</div>`);
    const now = [filter, query, year, country, tagFilter, place?.uf || '', order].join('|');
    if (now !== asked) { asked = now; leaf = 0; }
    paginate();
    refreshIcons();
  }
  /* On the computer the list turns pages, as many as the window needs, so there is nothing to scroll. The phone keeps the whole list. */
  let leaf=0,leaves=[],measured='',asked='';
  function paginate() {
    const list=$('journeys-list'),foot=$('journeys-pages'),room=document.querySelector('.content');if(!list || !foot)return;
    const rows=[...list.querySelectorAll('.ticket')],shelves=[...list.querySelectorAll('.shelf')];
    foot.innerHTML='';[...rows,...shelves].forEach(node=>{node.hidden=false;});leaves=[];
    if(!list.offsetWidth || !matchMedia('(min-width: 1001px)').matches)return;
    const limit=room.getBoundingClientRect().bottom-list.getBoundingClientRect().top-room.scrollTop-24;
    if(list.offsetHeight<=limit)return;
    // Rows of cards side by side stay together; a year that does not fit goes on in the next page, with its name again.
    for(let space=limit-52,tries=0;tries<12;space-=20,tries++){leaves=[];let open=null,used=0;
    shelves.forEach(shelf=>{
      const lines=new Map();shelf.querySelectorAll('.ticket').forEach(node=>{const top=node.offsetTop;if(!lines.has(top))lines.set(top,[]);lines.get(top).push(node);});
      const title=shelf.querySelector('h2')?.textContent || '';let first=true;
      lines.forEach(nodes=>{const high=nodes[0].offsetHeight+(first?28:0);if(!open || used+high>space){open={nodes:[],shelves:new Set(),titles:new Set()};leaves.push(open);used=high+(first?0:28);}else used+=high;first=false;open.nodes.push(...nodes);open.shelves.add(shelf);if(title)open.titles.add(title);});
    });
    // What was counted is checked on the screen.
    if(!leaves.some(one=>{[...rows,...shelves].forEach(node=>{node.hidden=!(one.nodes.includes(node) || one.shelves.has(node));});const over=list.offsetHeight>limit-52;[...rows,...shelves].forEach(node=>{node.hidden=false;});return over;}))break;}
    leaf=Math.min(leaf,leaves.length-1);
    foot.innerHTML=leaves.map((one,i)=>{const names=[...one.titles],text=!names.length?String(i+1):names.length===1?names[0]:/^\d+$/.test(names[0])?`${names.at(-1)} a ${names[0]}`:names.length===2?names.join(' e '):`${names[0]} a ${names.at(-1)}`;return `<button type="button" data-journey-action="leaf" data-id="${i}">${esc(text)}</button>`;}).join('');
    turn();
  }
  function turn() {
    const {nodes,shelves}=leaves[leaf],list=$('journeys-list');
    list.querySelectorAll('.ticket').forEach(node=>{node.hidden=!nodes.includes(node);});list.querySelectorAll('.shelf').forEach(node=>{node.hidden=!shelves.has(node);});
    $('journeys-pages').querySelectorAll('button').forEach((item,i)=>{const on=i===leaf;item.classList.toggle('active',on);item.setAttribute('aria-pressed',on);});
  }
  function journeyListMarkup() {
    return `<div class="trips-page"><button type="button" id="j-return" class="link" data-go="back">${icon('arrow-left')}Voltar para a Retrospectiva</button><div class="finder">
      <label class="finder-search"><i data-lucide="search" aria-hidden="true"></i><span class="label">Buscar</span><input id="j-search" type="search" placeholder="Nome, cidade ou pessoa" aria-label="Buscar momentos"></label>
      <button id="j-filter-toggle" type="button" class="icon-button" aria-expanded="false" aria-controls="j-filter-fields" aria-label="Filtros"><i data-lucide="sliders-horizontal" aria-hidden="true"></i><span id="j-filter-count"></span></button>
      <div id="j-filter-fields" class="filter-fields">
        <label><span class="label">Ano</span><select id="j-year"></select></label><label><span class="label">País</span><select id="j-country"></select></label><label><span class="label">Tag</span><select id="j-tag"></select></label>
        <label><span class="label">Ordem</span><select id="j-sort"><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option><option value="longest">Mais longos</option><option value="name">Nome de A a Z</option></select></label>
      </div></div>
      <div class="list-tools"><div id="journeys-status" class="chips" role="group" aria-label="Situação do momento">${Object.entries(statusNames).map(([value, label]) => `<button type="button" data-status="${value}" aria-pressed="false"><span>${label}</span><small></small></button>`).join('')}</div>
      <div class="list-count"><p id="j-count" role="status"></p><span id="j-place"></span><button id="j-clear" type="button" class="link" data-journey-action="clear" hidden>Limpar filtros</button></div></div>
    <p id="j-error" class="error" role="alert" hidden></p><div id="journeys-list"></div><div id="journeys-pages" class="chips list-pages" role="group" aria-label="Páginas da lista"></div></div>`;
  }
  const fact=(items,name,label)=>items.length?`<div class="row">${tile(icon(name))}<span class="row-text"><small>${label}</small><strong>${esc(items.join(', '))}</strong></span></div>`:'';
  /* A trip is a page of its own. */
  function detail(id,part='') {
    const j=find(id);if(!j)return;
    if(tripId!==j.id){Plan.shut();ordering=null;}
    if(part in PARTS)parts.set(j.id,part);
    tripId=j.id;renderTrip();switchView('trip');Plan.settle(j.id);Plan.load(j.id);
  }
  /* The moment in four parts, one at a time. During the trip it opens in the plan. */
  const PARTS={resumo:'Resumo',roteiro:'Roteiro',pessoas:'Pessoas',custos:'Custos'},parts=new Map();
  const live=j=>j.status==='planejada' && j.startDate && j.startDate<=today() && (j.endDate || j.startDate)>=today();
  const partOf=j=>parts.get(j.id) || (live(j)?'roteiro':'resumo');
  function tab(name) {
    const j=find(tripId);if(!j || !(name in PARTS))return;
    const moved=partOf(j)!==name;parts.set(j.id,name);showPart(j);
    if(moved){$('trip-plan').style.minHeight='';document.querySelector('.content').scrollTop=0;Pages.part();}
    if(name==='roteiro')Plan.settle(j.id);
  }
  function showPart(j) {
    const trip=document.querySelector('#view-trip .trip'),name=partOf(j);if(!trip)return;
    trip.dataset.part=name;
    trip.querySelectorAll('[data-pane]').forEach(pane=>{pane.hidden=pane.dataset.pane!==name;});
    trip.querySelectorAll('[data-tab]').forEach(item=>{const on=item.dataset.tab===name;item.classList.toggle('active',on);if(on)item.setAttribute('aria-current','true');else item.removeAttribute('aria-current');});
  }
  function renderTrip() {
    const j=find(tripId);if(!j || Plan.busy(j.id))return;
    const mine=owns(j),planned=j.status==='planejada',finish=canFinish(j),mark=tag(j),several=j.locations.length>1,stays=M.stays(j);
    const missing=several && j.locations.some(l=>M.destinationDays(j,l)==null);
    const first=stays[0],people=`${fact(j.artists,'mic-vocal','Artistas')}${fact(j.tags,'hash','Tags')}${j.itinerary?.notes?fact([j.itinerary.notes],'sticky-note','Anotações'):''}`;
    const act=(text,action,name,kind)=>button(`${icon(name)}${text}`,action,j.id,kind),only=!several && first;
    // Where it happens: the city, or the countries (the UFs when it is all in Brazil).
    const abroad=stays.some(l=>!isBrazilCountry(l.country)),places=[...new Set(stays.map(l=>abroad?l.country:stateName(l.region)).filter(Boolean))];
    const where=only?[first.city,isBrazilCountry(first.country)?stateName(first.region):first.country].filter((name,i,all)=>name && all.indexOf(name)===i).join(', '):places.join(', ');
    const count=countOf(j),cities=new Set(j.locations.map(l=>l.city)).size,amount=(value,many)=>value>1?`${value} ${many}`:'';
    const facts=[amount(j.startDate?M.travelDays(j):0,'dias'),amount(cities,'cidades'),amount(places.length,abroad?'países':'UFs')].filter(Boolean).join(', ');
    const late=(j.endDate || j.startDate)<today(),closing=finish && j.startDate,when=[j.startDate?formatDateRange(j.startDate,j.endDate):'Sem data',planned && count && !closing?count.join(' '):!planned && mark.tag?mark.tag:''].filter(Boolean).join(', ');
    $('view-trip').innerHTML=`<div class="trip ${j.status}">
      <button type="button" class="round trip-back" data-go="back" aria-label="Voltar">${icon('arrow-left')}</button><button type="button" class="round trip-edit" data-journey-action="edit" data-id="${esc(j.id)}" aria-label="Editar momento">${icon('pencil')}</button>
      <header class="trip-head"><span class="moment-icon">${icon(tripIcon(j))}</span><h2>${j.secret?`<span class="lock" role="img" aria-label="Em sigilo" title="Em sigilo">${icon('lock')}</span>`:''}${esc(j.name)}</h2><p class="trip-when">${esc(when)}${facts?`<span class="on-computer trip-count">${facts}</span>`:''}</p>${where?`<p class="trip-where${only?'':' wide'}">${esc(where)}</p>`:''}<details class="more-box trip-more"><summary aria-label="Mais opções" title="Mais opções">${icon('ellipsis')}</summary><div class="more-actions">${!mine?`${j.status==='concluida'?act('Reabrir planejamento','reopen','rotate-ccw','link'):''}<button type="button" class="link danger" data-social="exit" data-id="${esc(j.id)}">${icon('log-out')}Sair deste momento</button>`:`${planned?act(j.unlisted?'Mostrar na retrospectiva':'Não mostrar na retrospectiva','unlist',j.unlisted?'eye':'eye-off','link'):''}${planned?act('Cancelar momento','cancel','circle-x','link danger'):''}${j.status==='concluida'?act('Reabrir planejamento','reopen','rotate-ccw','link'):''}${j.status==='cancelada'?act('Retomar planejamento','reopen','rotate-ccw','link'):''}<button type="button" class="link danger" data-social="erase" data-id="${esc(j.id)}">${icon('trash')}Apagar momento</button>`}</div></details><button type="button" class="button outlined trip-change" data-journey-action="edit" data-id="${esc(j.id)}">${icon('pencil')}Editar</button></header>
      <nav class="segmented trip-tabs" aria-label="Partes do momento">${Object.entries(PARTS).map(([key,text])=>`<button type="button" data-tab="${key}">${text}</button>`).join('')}</nav>
      <div class="trip-body"><div data-pane="resumo">${closing?`<div class="notice trip-ask"><span>${late?'Já aconteceu?':'Já terminou?'}</span>${button('Concluir momento','complete',j.id,'button')}</div>`:''}<div id="trip-needs"></div>
      <section class="part route-part">${j.locations.length?`<div id="trip-route">${routeMarkup(j,facts)}</div>`:`${heading('Rota')}<p class="empty">Nenhuma cidade ainda.</p>${button(`${icon('map-pin-plus')}Escolher cidades`,'edit',j.id)}`}
        ${missing?`<div class="notice"><span>Falta dizer os dias de cada cidade</span>${button('Definir','edit',j.id,'link')}</div>`:''}</section>
      ${people?`<section class="part">${heading('Detalhes')}<div class="rows">${people}</div></section>`:''}${historyMarkup(j)}</div>
      <div data-pane="roteiro"><div id="trip-plan"></div>${itineraryMarkup(j)}</div><div data-pane="pessoas">${Social.participantsMarkup(j)}</div><div data-pane="custos" id="trip-costs"></div></div></div>`;
    showPart(j);refreshIcons();Plan.draw(j.id,true);
  }
  /* The route, and the same route while its order is being changed: { id, order, carry }. */
  let ordering=null;
  const reordered=j=>({...j,locations:JourneyRoute.reorder(j.locations,ordering.order)});
  function routeMarkup(j,facts='') {
    // Somebody else changed the cities meanwhile: the order being written no longer fits.
    if(ordering && [...ordering.order].sort().join()!==j.locations.map(l=>l.id).sort().join())ordering=null;
    const on=ordering?.id===j.id,shown=on?reordered(j):j,several=j.locations.length>1,last=j.locations.length-1;
    // With the way said, the vehicles and the way from home and back are part of the same road.
    const way=on?null:Ways.road(j),boss=Social.owns(j)?'':j.share?.members.find(member=>member.role==='dono')?.name || '';
    // Each place is a station. The name of the vehicle stands beside the line, between the two.
    const rows=[],row=(kind,vehicle,text,side,more='')=>rows.push({kind,vehicle,text,side,more});
    const drawn=()=>rows.map(({kind,vehicle,text,side,more})=>`<li class="stop ${kind}"${more}>${vehicle?`<span class="by">${Ways.KINDS[vehicle]}</span>`:''}<span class="row-text">${text}</span>${side}</li>`).join('');
    const pass=(kind,name,text,vehicle)=>row(`via ${kind}`,vehicle,`<strong>${esc(name)}</strong>`,`<span class="row-side">${text}</span>`),via=list=>(list || []).forEach(one=>pass('',one.city,'parada',one.way));
    const stop=(l,i)=>{
      const n=M.destinationDays(shown,l),region=isBrazilCountry(l.country)?stateName(l.region):l.region,place=[M.key(region)===M.key(l.city)?'':region,isBrazilCountry(l.country)?'':l.country].filter(Boolean),days=l.connection?'conexão':n==null?'':daysText(n);
      const arrow=(way,picture,text,off)=>`<button type="button" class="icon-button" data-journey-action="${way}" data-id="${esc(l.id)}" aria-label="${text} ${esc(l.city)}" title="${text}"${off?' disabled':''}>${icon(picture)}</button>`;
      if(way)via(way.before[l.id]);
      const day=on || l.connection?'':Plan.firstDay(j,l),name=`<span class="stop-name"><strong>${esc(l.city)}</strong><small>${esc([place.at(-1),several && l.startDate?RouteEditor.range(l.startDate,l.endDate):'',on?days:''].filter(Boolean).join(', '))}</small></span>`;
      // A city with its days said opens the plan on the first of them.
      if(day){row('',way?.way[l.id],`<button type="button" class="stop-open" data-journey-action="open-day" data-day="${day}" title="Abrir o roteiro">${name}<span class="row-side">${days}</span>${icon('chevron-right')}</button>${Social.hereMarkup(j,l)}`,'',` data-stop="${esc(l.id)}"`);return;}
      row(l.connection?'via':'',way?.way[l.id],`${name}${Social.hereMarkup(j,l)}`,on?`<span class="stop-move">${arrow('stop-up','arrow-up','Subir',!i)}${arrow('stop-down','arrow-down','Descer',i===last)}</span>`:`<span class="row-side">${days}</span>`,` data-stop="${esc(l.id)}"`);
    };
    const amount=on?Plan.following(j,shown).length:0;
    const links=on?'':`${several?`<button type="button" class="link" data-journey-action="order" data-id="${esc(j.id)}" aria-label="Mudar a ordem das cidades">${icon('arrow-up-down')}Ordem</button>`:''}${!boss && Ways.stopsOf(j).length && j.status!=='cancelada'?`<button type="button" class="link" data-ways="${esc(j.id)}"${way?' aria-label="Mudar o transporte"':''}>${icon('signpost')}${way?'Transporte':j.status==='planejada'?'Dizer como vou':'Dizer como fui'}</button>`:''}${several && j.travelers.length && !j.locations.some(l=>l.onlySome)?`<button type="button" class="link" data-journey-action="edit" data-id="${esc(j.id)}" aria-label="Dizer quem vai em cada cidade">${icon('users')}Quem vai</button>`:''}`;
    if(way?.start)pass('house',way.start,`Saída${boss?` de ${esc(boss)}`:''}`);
    shown.locations.forEach(stop);
    if(way){via(way.back);if(way.end)pass('house',way.end.city,'Volta',way.end.way);}
    return `${heading('Rota',facts?`<span class="note on-phone">${facts}</span>`:'')}<ol class="road${way?' with-ways':''}" style="--n:${rows.length}">${drawn()}</ol>${links?`<div class="road-links">${links}</div>`:''}${on?`<div class="order-foot">${amount?`<label class="check-line"><input type="checkbox" id="order-carry"${ordering.carry?' checked':''}><span class="knob" aria-hidden="true"></span><span class="row-text">Levar junto ${amount===1?'1 item do roteiro':`${amount} itens do roteiro`}${Plan.fixed(j.id)?'<small>Voos e trajetos ficam na data em que estão.</small>':''}</span></label>`:''}<div>${button('Cancelar','order-cancel',j.id,'link quiet')}<button type="button" class="button" data-journey-action="order-save" data-id="${esc(j.id)}">Salvar ordem</button></div></div>`:''}`;
  }
  function moveStop(id,by) {
    const order=ordering?.order,i=order?.indexOf(id),j=find(tripId),root=$('trip-route');if(!root || i<0 || !order[i+by])return;
    const tops=new Map([...root.querySelectorAll('[data-stop]')].map(row=>[row.dataset.stop,row.getBoundingClientRect().top]));
    [order[i],order[i+by]]=[order[i+by],order[i]];
    root.innerHTML=routeMarkup(j);refreshIcons();
    // The two cities slide to their new places, and the finger stays on the same one.
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)root.querySelectorAll('[data-stop]').forEach(row=>{const by=tops.get(row.dataset.stop)-row.getBoundingClientRect().top;if(by)row.animate([{transform:`translateY(${by}px)`},{transform:'none'}],{duration:180,easing:'ease-out'});});
    const row=[...root.querySelectorAll('[data-stop]')].find(row=>row.dataset.stop===id),arrows=row.querySelectorAll('button');(arrows[by<0?0:1].disabled?arrows[by<0?1:0]:arrows[by<0?0:1]).focus({preventScroll:true});
  }
  async function saveOrder(j,locations,changes,undo) {
    if(busy)return;
    busy=true;
    try {
      const saved=keep(await saveJourney(j,{...j,locations},uuid()));
      ordering=null;
      if(changes.length)await Plan.carry(j.id,changes);
      project();if(tripId===j.id)renderTrip();
      showToast(undo?'Ordem salva.':'Voltou como estava.','success','',undo?{label:'Desfazer',run:()=>saveOrder(find(saved.id),j.locations,changes.map(({id,from,to})=>({id,from:to,to:from})),false)}:undefined);
    }catch(e){showToast(Account.explain(e),'error');if(e?.message==='stale_version')load(true);}finally{busy=false;}
  }
  /* Morning, afternoon and night of each day, as TravelHub kept them. */
  function itineraryMarkup(j) {
    const slots=j.itinerary?.slots || {},lines=day=>[['manha','Manhã'],['tarde','Tarde'],['noite','Noite']].filter(([key])=>String(slots[day][key] || '').trim());
    const days=Object.keys(slots).filter(day=>lines(day).length).sort();
    return days.length?`<section class="part">${heading('Por turno')}${days.map(day=>`<h3 class="plan-day">${longDay(day)}</h3><div class="rows">${lines(day).map(([key,label])=>`<div class="row"><span class="row-text"><small>${label}</small><strong>${esc(slots[day][key])}</strong></span></div>`).join('')}</div>`).join('')}</section>`:'';
  }
  function historyMarkup(j) {
    const events=(j.history || []).slice().reverse().map(event=>`<li><strong>${labels[event.to] || 'Cadastro atualizado'}</strong>${event.at?`<time>${esc(formatDateShort(event.at.slice(0,10)))}</time>`:''}${event.reason?`<p>${esc(event.reason)}</p>`:''}</li>`).join('');
    const original=j.plannedSnapshot,plan=original?`<li><strong>Como estava planejado</strong><p>${esc([formatDateRange(original.startDate,original.endDate),original.locations.map(l=>l.city).join(', '),original.travelers?.length?`com ${original.travelers.join(', ')}`:''].filter(Boolean).join('. '))}</p></li>`:'';
    return events || plan?`<details class="part history"><summary><h2>Histórico</h2>${icon('chevron-down')}</summary><ol>${events}${plan}</ol></details>`:'';
  }
  /* With a person ({ id, name }), the moment is prepared for them and never enters my account. */
  function open(id, status, person = null) {
    if(busy)return;
    if(editor && !closeEditor())return;
    if(!loaded) {showToast('Aguarde os momentos carregarem antes de editar.','error');return;}
    const existing=find(id);
    const j=existing?M.clone(existing):{id:uuid(),name:'',status:status||'planejada',startDate:'',endDate:'',locations:[],tags:[],travelers:[],artists:[],itinerary:{days:[],slots:{},notes:''},version:0};
    if(status)j.status=status;
    const kept=readDraft(existing?.id,person?.id),keptName=kept?.journey.name || kept?.journey.locations.map(l=>l.city).join(' · ') || 'sem nome';
    const resume=Boolean(kept) && confirm(`Continuar o rascunho “${keptName}”?`);
    if(kept && !resume)clearDraft();
    const form=resume ? {...j,...kept.journey,status:status || kept.journey.status} : j;
    // A new trip keeps its identifier, so sending it again never duplicates it.
    if(resume)j.id=form.id;
    Pages.leave();
    editorReturnView=state.activeView==='journey-editor'?'journeys':state.activeView || 'dashboard';
    message('');
    editor={journey:j,original:existing?M.clone(existing):null,requestId:resume && kept.requestId || uuid(),payload:resume ? kept.payload : null,person};
    $('plan-name').value=form.name;$('plan-start').value=form.startDate;$('plan-end').value=form.endDate;
    state.formPlanTags=[...form.tags];state.formPlanArtists=[...form.artists];state.formPlanCompanions=[...form.travelers];
    state.currentPlanDraftItinerary=M.clone(form.itinerary);
    const stays=form.locations.filter(l=>!l.connection),lone=stays.length===1 ? stays[0] : null;
    RouteEditor.load(form.locations.map(location=>({...location,stopId:location.id || uuid(),stopStart:location.startDate || '',stopEnd:location.endDate || '',
      stopDateOverride:location===lone && Boolean(lone.startDate) && !(lone.startDate===form.startDate && (lone.endDate || lone.startDate)===(form.endDate || form.startDate)),
      stopMetadata:{tags:location.tags,artists:location.artists,travelers:location.travelers,onlySome:location.onlySome}})),form.startDate);
    $('j-secret').closest('label').hidden=Boolean(person) || Boolean(existing && !owns(existing));
    $('j-editor-title').textContent=person?`Momento para ${person.name}`:status==='concluida' && existing?.status==='planejada'?'Concluir momento':existing?'Editar momento':'Novo momento';
    $('j-editor-mode').innerHTML=existing?'':`<input type="hidden" id="j-create-status"><div class="segmented" role="group" aria-label="Situação"><button type="button" data-journey-action="set-status" data-id="planejada">${icon('plane-takeoff')}Vai acontecer</button><button type="button" data-journey-action="set-status" data-id="concluida">${icon('circle-check')}Já aconteceu</button></div>`;
    if(!existing)setStatus(form.status);
    $('save-plan-btn').innerHTML=`${icon('check')}${status==='concluida' && existing?.status==='planejada'?'Concluir momento':'Salvar momento'}`;
    $('j-editor-notes').value=form.itinerary.notes || '';$('j-secret').checked=form.secret===true;
    updatePeriodSummary();renderPeople();
    // What the form says before any change, to know later what was changed here.
    try{editor.base=resume || !existing?editor.original:M.normalize(draft(true));}catch{editor.base=editor.original;}
    refreshIcons();
    switchView('journey-editor');
    $('j-editor-body').scrollTop=0;
    const desktopPointer=window.matchMedia('(min-width: 769px) and (pointer: fine)').matches;
    (desktopPointer ? $('plan-name') : $('j-editor-title')).focus({preventScroll:true});
  }
  function setStatus(status) {
    const field=$('j-create-status');if(!field)return;
    field.value=status;
    document.querySelectorAll('[data-journey-action="set-status"]').forEach(button=>{const active=button.dataset.id===status;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  }
  function closeEditor() {
    if(busy)return false;
    if(editor && editorDirty() && !confirm('Sair sem salvar este momento?'))return false;
    clearDraft();
    editor=null;
    if(deferredProject){deferredProject=false;project();}
    switchView(editorReturnView || 'dashboard');
    return true;
  }
  function showTripPeriod(trigger) {
    periodPicker.open({trigger,title:'Período',startLabel:'Ida',endLabel:'Volta',
      startHint:'Escolha o dia da ida.',endHint:'Escolha o dia da volta. Se for um dia só, escolha a mesma data.',
      start:$('plan-start').value,end:$('plan-end').value,
      apply:({start,end})=>{
        $('plan-start').value=start;$('plan-end').value=end;
        message('');updatePeriodSummary();RouteEditor.periodChanged();
        if(start)setStatus((end || start)<today()?'concluida':'planejada');
      }});
  }
  function editStopPeriod(stop,trigger) {
    if(!editor || !stop)return;
    periodPicker.open({trigger,title:`Datas em ${stop.city}`,startLabel:'Chegada',endLabel:'Saída',
      startHint:'Escolha o dia da chegada.',endHint:'Escolha o último dia na cidade.',
      start:stop.stopStart,end:stop.stopEnd,min:$('plan-start').value,max:$('plan-end').value,
      apply:({start,end})=>{message('');RouteEditor.setDates(stop,start,end);}});
  }
  function updatePeriodSummary() {
    const start=$('plan-start').value,end=$('plan-end').value,display=$('j-period-value');
    if(display)display.textContent=start ? `${formatDateRange(start,end)}, ${daysText(JourneyRoute.span(start,end))}` : 'Escolher datas';
  }
  /* What is missing is said on the field itself. */
  function unmark() { document.querySelectorAll('.field-error').forEach(node=>node.remove());document.querySelectorAll('#view-journey-editor [aria-invalid]').forEach(node=>{node.removeAttribute('aria-invalid');node.removeAttribute('aria-describedby');}); }
  function check() {
    unmark();
    const done=($('j-create-status')?.value || editor.journey.status)==='concluida',missing=[];
    if(!$('plan-name').value.trim())missing.push([$('plan-name'),'Dê um nome ao momento.']);
    if(done && !$('plan-start').value)missing.push([$('j-period-value').closest('button'),'Escolha as datas.']);
    if(done && !state.formPlanCities.some(l=>l.city))missing.push([$('plan-add-city-btn'),'Adicione pelo menos uma cidade.']);
    missing.forEach(([node,text],i)=>{node.setAttribute('aria-invalid','true');node.setAttribute('aria-describedby',`j-missing-${i}`);node.insertAdjacentHTML('afterend',`<small class="field-error" id="j-missing-${i}">${text}</small>`);});
    if(!missing.length)return true;
    missing[0][0].focus({preventScroll:true});missing[0][0].scrollIntoView({block:'center'});
    return false;
  }
  function message(text,tone='error') { if(!text)unmark();if(text)$('app-toast').classList.remove('show');const node=$('plan-message');node.textContent=text;node.dataset.tone=tone; }
  const peopleFields={
    companions:{field:'travelers',state:'formPlanCompanions',label:'Acompanhantes',title:'Quem vai',one:'uma pessoa',empty:'Adicionar pessoas',icon:'users'},
    tags:{field:'tags',state:'formPlanTags',label:'Tags',title:'Tags',one:'uma tag',empty:'Adicionar tags',icon:'hash'},
    artists:{field:'artists',state:'formPlanArtists',label:'Artistas',title:'Artistas',one:'um artista',empty:'Adicionar artistas',icon:'mic-vocal'}
  };
  function renderPeople() {
    const root=$('j-people');if(!root)return;
    root.innerHTML=Object.entries(peopleFields).map(([key,meta])=>{
      const values=state[meta.state];
      return `<button type="button" class="row pick" data-journey-action="pick-names" data-id="${key}" aria-haspopup="dialog">${tile(icon(meta.icon))}<span class="row-text"><small>${meta.label}</small>${key==='companions' && values.length?`<span class="names">${values.map(name=>`<span class="name${Social.userOf(name,editor?.original)?' on':''}">${esc(name)}</span>`).join('')}</span>`:`<strong class="${values.length?'':'is-empty'}">${values.length?esc(values.join(', ')):meta.empty}</strong>`}</span><i data-lucide="chevron-right" aria-hidden="true"></i></button>`;
    }).join('');
    refreshIcons();
  }
  function pickNames(key) {
    const meta=peopleFields[key];
    NamePicker.open({title:meta.title,one:meta.one,listKey:key,field:meta.field,journey:editor.original,selected:state[meta.state],
      onChange:values=>{
        // Who comes in or leaves here does it in every city.
        if(key==='companions'){const old=state[meta.state],inside=(list,name)=>list.some(other=>M.key(other)===M.key(name)),added=values.filter(name=>!inside(old,name));
          state.formPlanCities.forEach(stop=>{if(stop.stopMetadata?.onlySome)stop.stopMetadata={...stop.stopMetadata,travelers:M.list([...stop.stopMetadata.travelers.filter(name=>inside(values,name)),...added])};});}
        state[meta.state]=values;renderPeople();RouteEditor.render();},
      closed:()=>document.querySelector(`[data-journey-action="pick-names"][data-id="${key}"]`)?.focus({preventScroll:true})});
  }
  /* Who goes to one city of the route. Somebody new there is also in the moment, but only in that city. */
  function pickStopPeople(stop) {
    const had=[...state.formPlanCompanions],same=(a,b)=>M.key(a)===M.key(b),meta=stop.stopMetadata={...stop.stopMetadata};
    const before=JourneyRoute.stays(state.formPlanCities).filter(other=>other!==stop).map(other=>({other,meta:{...other.stopMetadata}}));
    NamePicker.open({title:`Quem vai em ${stop.city}`,one:'uma pessoa',listKey:'companions',field:'travelers',journey:editor.original,first:had,selected:meta.onlySome?meta.travelers:had,
      onChange:values=>{
        const fresh=values.some(value=>!had.some(name=>same(name,value)));
        before.forEach(({other,meta:old})=>{other.stopMetadata=old.onlySome || !fresh?{...old}:{...old,onlySome:true,travelers:[...had]};});
        state.formPlanCompanions=M.list([...had,...values]);
        meta.onlySome=state.formPlanCompanions.some(name=>!values.some(value=>same(value,name)));meta.travelers=[...values];
        renderPeople();RouteEditor.render();
      },
      closed:()=>document.querySelector(`[data-route="who"][data-id="${stop.id}"]`)?.focus({preventScroll:true})});
  }
  function draft(applyInheritedDates=false) {
    const j=M.clone(editor.journey);
    j.name=$('plan-name').value;j.startDate=$('plan-start').value;j.endDate=$('plan-end').value;
    j.status=$('j-create-status')?.value || j.status;
    j.tags=[...state.formPlanTags];j.artists=[...state.formPlanArtists];j.travelers=[...state.formPlanCompanions];
    j.locations=state.formPlanCities.filter(l=>l.city || l.region || l.stopStart || l.stopEnd).map(l=>{
      const inherited=applyInheritedDates && !l.connection && JourneyRoute.stays(state.formPlanCities).length===1 && !l.stopDateOverride;
      const result={...l.stopMetadata,country:l.country,region:l.region,city:l.city,lat:l.lat,lng:l.lng,destinationDays:l.destinationDays,connection:l.connection,id:l.stopId,
        startDate:inherited ? j.startDate : l.stopStart || '',
        endDate:inherited ? j.endDate || j.startDate : l.stopEnd || ''};
      // Who left the moment leaves its cities too.
      if(result.onlySome)result.travelers=result.travelers.filter(name=>j.travelers.some(other=>M.key(other)===M.key(name)));else{delete result.travelers;delete result.onlySome;}
      ['tags','artists'].forEach(field=>{if(JSON.stringify(j[field])!==JSON.stringify(editor.journey[field]))result[field]=[...j[field]];});
      return result;
    });
    j.itinerary=M.clone(state.currentPlanDraftItinerary || j.itinerary);j.itinerary.notes=$('j-editor-notes').value;
    if($('j-secret').checked)j.secret=true;else delete j.secret;
    return j;
  }
  function editorDirty() {
    if(!editor)return false;
    const view=j=>({...M.snapshot(j),locations:j.locations.map(l=>[l.connection===true,...['id','country','region','city','destinationDays','lat','lng','startDate','endDate'].map(k=>l[k] ?? '')])});
    return JSON.stringify(view(draft()))!==JSON.stringify(view(editor.journey));
  }
  function lock(on) {
    busy=on;const button=$('save-plan-btn');
    button.disabled=on;button.setAttribute('aria-busy',String(on));$('j-editor-back').disabled=on;
    ['j-editor-body','j-editor-mode'].forEach(id=>{$(id).inert=on;});
    if(on){button.dataset.label=button.innerHTML;button.textContent='Salvando…';}
    else if(button.dataset.label){button.innerHTML=button.dataset.label;delete button.dataset.label;}
  }
  async function save() {
    if(!editor || busy)return;
    message('');
    if(!check())return;
    let slow;
    try {
      const j=M.normalize(draft(true)),serial=JSON.stringify(j);
      // Reuse exactly the same request after an uncertain response, but not after editing it.
      if(editor.payload && editor.payload!==serial)editor.requestId=uuid();
      editor.payload=serial;
      message('');keepDraft();lock(true);
      slow=setTimeout(()=>message('Está demorando. Seus dados estão guardados neste aparelho.','info'),7000);
      if(editor.person){const {person}=editor;if(!Social.together(person.id,j)){lock(false);return;}await Social.prepare(person.id,[j]);lock(false);message('');clearDraft();editor=null;if(deferredProject){deferredProject=false;project();}Social.openPerson(person.id);showToast(Social.personNamed(person.name)?.direct?`Já está na conta de ${person.name}.`:`Pronto para ${person.name}.`,'success');return;}
      const editorWas=editor.original;let answer;
      try{answer=await saveJourney(editorWas,j,editor.requestId);}
      catch(e){if(e?.message!=='stale_version' || !editorWas)throw e;answer=await saveOver(j);if(!answer)return;}
      const kept=keep(answer);
      lock(false);message('');clearDraft();editor=null;deferredProject=false;project();detail(kept.id);showToast(Social.calledIn(kept,editorWas),'success');Social.company();
    } catch(e) {message(Account.offline(e)?'Sem confirmação de que salvou. Seus dados continuam aqui: tente de novo.':Account.explain(e));}
    finally {clearTimeout(slow);if(busy)lock(false);}
  }
  /* Somebody saved this moment while I was writing: what each one changed stays. Only the same thing changed twice is asked. */
  const FIELDS={name:'o nome',status:'a situação',startDate:'as datas',endDate:'as datas',locations:'as cidades',tags:'as tags',travelers:'quem foi',artists:'os artistas',itinerary:'as anotações',secret:'o sigilo'};
  async function saveOver(j) {
    const [fresh]=await loadJourneyData(editor.original.id);
    if(!fresh)throw new Error('not_allowed');
    const theirs=received(fresh),{moment,clash}=M.merge(editor.base,j,theirs);
    if(clash.length && !confirm(`Enquanto você editava, outra pessoa também mudou ${andList([...new Set(clash.map(field=>FIELDS[field]))])}. Salvar do seu jeito?`)){message('Nada foi salvo. Suas mudanças continuam aqui.');return null;}
    return saveJourney(theirs,M.normalize(moment),uuid());
  }
  /* The form survives a closed tab, a call or a lost connection. */
  function keepDraft() {
    try{if(editor && editorDirty())Cache.write('draft',{savedAt:Date.now(),isNew:!editor.original,requestId:editor.requestId,payload:editor.payload,version:editor.journey.version || 0,person:editor.person?.id || '',journey:draft()});}catch{}
  }
  function clearDraft() { Cache.write('draft',null); }
  function readDraft(id,person='') {
    try{
      const saved=Cache.read('draft');
      if(!saved || (saved.person || '')!==person || Date.now()-saved.savedAt>14*86400000)return null;
      const current=find(saved.journey.id);
      if(id ? saved.journey.id!==id || current?.version!==saved.version : !saved.isNew || current)return null;
      return saved;
    }catch{return null;}
  }
  async function change(id,status) {
    const j=find(id);if(!j || busy)return;
    const text=status==='cancelada'?'Cancelar este momento? O cadastro será preservado.':'Reabrir o planejamento deste momento? O histórico será preservado.';
    if(!confirm(text))return;
    busy=true;
    try {
      const saved=keep(await saveJourney(j,{...j,status},uuid()));
      project();detail(saved.id);showToast('Situação atualizada.','success');
    }catch(e){showToast(Account.explain(e),'error');}finally{busy=false;}
  }
  /* Small changes, saved without opening the form. */
  async function patch(id,part,text,anyone=false) {
    const j=find(id);if(!j || busy || !anyone && !owns(j))return false;
    busy=true;
    try{keep(await saveJourney(j,{...j,...part},uuid()));project();if(tripId===id)renderTrip();showToast(text,'success');return true;}
    catch(e){showToast(Account.explain(e),'error');return false;}finally{busy=false;}
  }
  const setWays=(id,ways)=>patch(id,{ways},'Transporte salvo.');
  const setRates=(id,rates)=>patch(id,{rates},'Cotação salva.',true);
  const unlist=id=>{const off=!find(id)?.unlisted;return patch(id,{unlisted:off},off?'Fica fora da retrospectiva até acontecer.':'Voltou para a retrospectiva.');};
  function editorMarkup() {
    return `<div class="j-editor-page-head"><button class="icon-button" id="j-editor-back" type="button" data-journey-action="back" aria-label="Voltar"><i data-lucide="arrow-left"></i></button><h1 id="j-editor-title" tabindex="-1">Novo momento</h1></div>
    <div id="j-editor-mode"></div>
    <div id="j-editor-body"><section class="panel plan-panel" id="plan-editor-panel">
      <div class="plan-form-grid">
        <div id="journey-editor-basics" class="panel">
          <div class="field journey-field-name"><label for="plan-name">Nome</label><input type="text" class="form-input" id="plan-name" placeholder="Ex: Fim de semana em Ouro Preto"></div>
          <div class="j-journey-period"><span class="label" id="j-period-label">Período</span><button type="button" class="field-box" data-journey-action="trip-period" aria-haspopup="dialog" aria-labelledby="j-period-label j-period-value"><i data-lucide="calendar-days" aria-hidden="true"></i><span id="j-period-value"></span></button></div>
          <input type="hidden" id="plan-start"><input type="hidden" id="plan-end">
        </div>
        <div class="field panel journey-field-destinations">
          <div class="panel-head"><h2>Rota</h2><span id="route-total"></span></div>
          <div class="city-blocks" id="plan-city-blocks"></div>
          <button type="button" class="add-city-btn" id="plan-add-city-btn"><i data-lucide="map-pin-plus"></i>Adicionar cidades</button>
        </div>
        <div id="journey-editor-side" class="panel">${heading('Detalhes')}<div id="j-people" class="rows"></div><label class="j-notes journey-field-notes">Anotações<textarea id="j-editor-notes" class="control" rows="3"></textarea></label><label class="check-line"><input type="checkbox" id="j-secret"><span class="knob" aria-hidden="true"></span><span class="row-text"><strong>Em sigilo</strong><small>Some do seu perfil, e ninguém é chamado sozinho</small></span></label></div>
      </div>
      <div id="journey-editor-footer" class="journey-editor-footer">
        <div id="plan-message"></div>
        <div class="form-actions-row"><button type="button" class="primary-action" id="save-plan-btn"></button></div>
      </div>
    </section></div>`;
  }
  function install() {
    const container=document.createElement('section');container.id='view-journeys';container.className='view';
    container.innerHTML=journeyListMarkup();
    document.querySelector('.content').appendChild(container);
    const editorPage=document.createElement('section');editorPage.id='view-journey-editor';editorPage.className='view j-editor-page';
    editorPage.innerHTML=editorMarkup();
    document.querySelector('.content').appendChild(editorPage);
    periodPicker=createJourneyPeriodPicker();
    $('plan-name').addEventListener('input',unmark);
    RouteEditor.install({onChange:()=>{if(editor)message('');},pickPeriod:editStopPeriod,pickPeople:pickStopPeople});
    $('plan-add-city-btn').addEventListener('click',RouteEditor.add);
    $('save-plan-btn').addEventListener('click',save);
    $('j-search').addEventListener('input',e=>{query=e.target.value;render();});
    $('view-trip').addEventListener('change',e=>{if(e.target.id==='order-carry' && ordering)ordering.carry=e.target.checked;});
    $('j-sort').addEventListener('change',e=>{order=e.target.value;render();});
    $('j-filter-toggle').addEventListener('click',e=>{
      const toggle=e.currentTarget;
      const open=toggle.getAttribute('aria-expanded')!=='true';
      toggle.setAttribute('aria-expanded',open);
    });
    $('j-year').addEventListener('change',e=>{year=e.target.value;render();});$('j-country').addEventListener('change',e=>{country=e.target.value;render();});$('j-tag').addEventListener('change',e=>{if(e.target.value==='*'){e.target.value=tagFilter;Social.open('profile','tags');return;}tagFilter=e.target.value;render();});
    document.addEventListener('click',e=>{
      const status=e.target.closest('#journeys-status [data-status]');if(status){filter=status.dataset.status;render();return;}
      const target=e.target.closest('[data-journey-action]');if(!target)return;
      const {journeyAction:action,id}=target.dataset;
      if(action==='back'){closeEditor();return;}
      if(action==='trip-period' && editor){showTripPeriod(target);return;}
      if(action==='set-status'){setStatus(id);return;}
      if(action==='order' || action==='order-cancel'){const j=find(tripId);ordering=action==='order'?{id:j.id,order:j.locations.map(l=>l.id),carry:true}:null;renderTrip();return;}
      if(action==='stop-up' || action==='stop-down'){moveStop(id,action==='stop-up'?-1:1);return;}
      if(action==='order-save' && ordering){const j=find(tripId),next=reordered(j);if(next.locations.every((l,i)=>l===j.locations[i] || l.id===j.locations[i].id)){ordering=null;renderTrip();}else saveOrder(j,next.locations,ordering.carry?Plan.following(j,next):[],true);return;}
      if(action==='leaf'){leaf=Number(id);turn();document.querySelector('.content').scrollTop=0;return;}
      if(action==='open-day'){const j=find(tripId);if(Plan.show(j,target.dataset.day))tab('roteiro');return;}
      if(action==='pick-names' && editor){pickNames(id);return;}
      if(action==='detail')detail(id);if(action==='edit')open(id);if(action==='complete')open(id,'concluida');if(action==='cancel')change(id,'cancelada');if(action==='unlist')unlist(id);if(action==='reopen')change(id,'planejada');if(action==='refresh'){load();Social.company();}
      if(action==='unpick'){if(target.dataset.value==='year'){year='';$('j-year').value='';}else place=null;render();}
      if(action==='clear'){
        query='';year='';country='';tagFilter='';place=null;
        ['j-search','j-year','j-country','j-tag'].forEach(id=>{$(id).value='';});
        $('j-search').focus();render();
      }
    });
    document.addEventListener('visibilitychange',()=>{if(document.hidden)keepDraft();});window.addEventListener('pagehide',keepDraft);
    window.addEventListener('beforeunload',e=>{if(editorDirty() || busy){e.preventDefault();e.returnValue='';}});
    // The page of the list gets its size only when it is on the screen, and another one with the window.
    new ResizeObserver(()=>{const room=document.querySelector('.content'),size=`${$('journeys-list').offsetWidth}x${room.clientHeight}`;if(size!==measured){measured=size;paginate();}}).observe($('journeys-list'));
    window.addEventListener('resize',()=>{if(state.activeView==='journeys')paginate();});
    document.addEventListener('click',e=>{const box=document.querySelector('.trip-more[open]');if(box && (!box.contains(e.target) || e.target.closest('.more-actions button')))box.open=false;});
    document.addEventListener('keydown',e=>{const box=e.key==='Escape' && document.querySelector('.trip-more[open]');if(box){box.open=false;box.querySelector('summary').focus();}});
    render();refreshIcons();
  }
  return {install,load,current:()=>tripId,failed:()=>!loaded && Boolean(error),ready:()=>loaded,render,renderTrip,setWays,setRates,open,detail,tab,part:id=>{const j=find(id);return j?partOf(j):'';},find,late,show,tag,today,records:()=>records,isEditing:()=>!!editor,closeEditor};
})();

Account.start();
