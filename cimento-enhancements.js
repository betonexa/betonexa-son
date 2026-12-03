(function(){
  'use strict';
  const CEMENT='cimento_sevkiyatlar', CONCRETE='sevkiyatlar';
  const $=id=>document.getElementById(id);
  const db=()=>typeof window.ensureDb==='function'?window.ensureDb():null;
  const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
  const norm=s=>String(s||'').trim().toLocaleLowerCase('tr-TR').replace(/\s+/g,' ');
  const title=s=>window.BetonexaNames.label(s);
  const canonical=s=>window.BetonexaNames.key(s);
  const prettier=(oldV,newV)=>{if(!oldV)return newV;if(!newV)return oldV;const score=v=>String(v).replace(/[.]/g,'').length+(String(v).toLocaleLowerCase('tr-TR').includes('inşaat')?20:0);return score(newV)>score(oldV)?newV:oldV};
  const fmt=n=>Number(n||0).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2});
  let suggestions={firma:[],yer:[]};
  let concreteSuggestions={firma:[],santiye:[],sorumlu:[]};
  let nullTonnageIds=new Set();
  function uniqueSuggestionValues(values){
    const unique=new Map();
    (values||[]).forEach(value=>{const name=title(value),key=canonical(name);if(key)unique.set(key,prettier(unique.get(key),name))});
    return [...unique.values()].sort((a,b)=>a.localeCompare(b,'tr'));
  }
  function dedupeRenderedMenus(root=document){
    root.querySelectorAll?.('.betonexa-auto-menu,.cement-pair-menu').forEach(menu=>{
      const kept=new Map();
      [...menu.querySelectorAll('.betonexa-auto-option,.cement-pair-option')].forEach(button=>{
        const name=title(button.textContent),key=canonical(name);
        if(!key)return;
        if(!kept.has(key)){kept.set(key,button);if(button.textContent!==name)button.textContent=name;return}
        const first=kept.get(key),preferred=prettier(first.textContent,name);
        if(first.textContent!==preferred)first.textContent=preferred;button.remove();
      });
    });
  }

  function addStyles(){
    if($('cementEnhStyles'))return;
    const s=document.createElement('style');s.id='cementEnhStyles';s.textContent=`
      #cementAnalysisAddon{margin-top:20px;padding-top:18px;border-top:2px solid rgba(23,53,46,.18)}
      #cementAnalysisAddon h3{margin:0 0 12px}.cement-analysis-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}.cement-analysis-card{background:rgba(255,255,255,.55);border:1px solid rgba(23,53,46,.12);border-radius:14px;padding:14px}.cement-analysis-card small{display:block;color:var(--muted);font-weight:700;margin-bottom:6px}.cement-analysis-card strong{font-size:21px}.cement-analysis-table{overflow:auto;border-radius:14px}.cement-analysis-table table{width:100%;border-collapse:collapse;min-width:620px}.cement-analysis-table th,.cement-analysis-table td{padding:9px;border-bottom:1px solid rgba(23,53,46,.1);text-align:left}.cement-analysis-table th{background:#17352e;color:#fff!important}.cement-tonnage-pending{font-weight:800;color:var(--purple-dark)}
      #recordsPage .field,#cementPage .cement-field{overflow:visible!important}
      .cement-pair-menu,.betonexa-auto-menu{position:absolute;left:0;right:0;top:100%;z-index:99999;background:#fff;border:1px solid rgba(23,53,46,.22);border-radius:12px;box-shadow:0 10px 24px rgba(17,43,42,.16);max-height:220px;overflow:auto;margin-top:4px;padding:0}
      .cement-pair-menu,.betonexa-auto-menu{overflow-y:auto;overscroll-behavior-y:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch}
      .cement-pair-menu.hidden,.betonexa-auto-menu.hidden{display:none}
      .cement-pair-option,.betonexa-auto-option{display:block;width:100%;border:0;background:#fff;text-align:left;padding:10px 12px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.25;font-weight:700;cursor:pointer;color:#112b2a}
      .cement-pair-option:hover,.cement-pair-option:focus,.betonexa-auto-option:hover,.betonexa-auto-option:focus{background:rgba(23,53,46,.09);outline:none}
      .cement-pair-option strong{color:#112b2a;font-weight:700}
      @media(max-width:700px){.cement-analysis-cards{grid-template-columns:1fr 1fr}.cement-pair-option,.betonexa-auto-option{font-size:16px;padding:11px 12px}}
    `;document.head.appendChild(s);
  }

  async function loadSuggestions(){
    const c=db();if(!c)return;
    const [a,b]=await Promise.all([
      c.from(CEMENT).select('id,firma,teslim_yeri,toplam_tonaj'),
      c.from(CONCRETE).select('firma,santiye,sorumlu_kisi')
    ]);
    nullTonnageIds=new Set((a.data||[]).filter(x=>x.toplam_tonaj==null).map(x=>String(x.id)));
    const allFirma=new Map(),betonFirma=new Map(),betonSite=new Map(),betonResponsible=new Map();
    const addFirma=(map,v)=>{if(v){const V=title(v),key=canonical(V);map.set(key,prettier(map.get(key),V))}};
    (a.data||[]).forEach(x=>addFirma(allFirma,x.firma));
    (b.data||[]).forEach(x=>{addFirma(allFirma,x.firma);addFirma(betonFirma,x.firma);addFirma(betonSite,x.santiye);addFirma(betonResponsible,x.sorumlu_kisi)});
    // "Ev" eski sevkiyatlarda kalır, firma önerilerinde gösterilmez.
    allFirma.delete(canonical('Ev'));
    betonFirma.delete(canonical('Ev'));
    suggestions={firma:[...allFirma.values()].sort((a,b)=>a.localeCompare(b,'tr')),yer:uniqueSuggestionValues((a.data||[]).map(x=>x.teslim_yeri))};
    concreteSuggestions={firma:uniqueSuggestionValues([...betonFirma.values()]),santiye:uniqueSuggestionValues([...betonSite.values()]),sorumlu:uniqueSuggestionValues([...betonResponsible.values()])};
    fillLists();bindConcreteAutocomplete();patchAllDisplays();
  }

  // Beton sevkiyatı kaydedildikten sonra yeni firma, şantiye ve sorumlu
  // adlarını sayfa yenilemeden öneri menülerine alır.
  window.BetonexaRefreshSuggestions=loadSuggestions;

  function createMenuForInput(input,id,values,onSelect){
    if(!input)return;
    let menu=$(id);
    const host=input.parentElement;if(!host)return;
    host.style.position='relative';host.style.overflow='visible';
    if(!menu){menu=document.createElement('div');menu.id=id;menu.className='betonexa-auto-menu hidden';host.appendChild(menu)}
    if(input.dataset.betonexaAutoBound)return;
    input.dataset.betonexaAutoBound='1';input.removeAttribute('list');input.setAttribute('autocomplete','off');
    const render=async()=>{
      if((values()||[]).length===0)await loadSuggestions();
      const q=canonical(input.value);
      const matches=uniqueSuggestionValues(values()).filter(v=>canonical(v).startsWith(q));
      if(!matches.length){menu.classList.add('hidden');return}
      menu.innerHTML=matches.map(v=>`<button type="button" class="betonexa-auto-option">${v}</button>`).join('');dedupeRenderedMenus(menu);menu.classList.remove('hidden');
      [...menu.querySelectorAll('.betonexa-auto-option')].forEach((btn,i)=>{
        btn.addEventListener('mousedown',e=>e.preventDefault());
        btn.addEventListener('click',()=>{input.value=matches[i];onSelect?.(matches[i]);menu.classList.add('hidden')});
      });
    };
    input.addEventListener('input',render);input.addEventListener('focus',render);
    input.addEventListener('click',()=>{if(menu.classList.contains('hidden'))render()});
    document.addEventListener('click',e=>{if(!host.contains(e.target))menu.classList.add('hidden')});
  }

  function fillLists(){
    const ci=$('cementCompany'),di=$('cementDelivery');
    if(ci&&!ci.dataset.suggestBound){
      ci.dataset.suggestBound='1';ci.removeAttribute('list');ci.setAttribute('autocomplete','off');
      const field=ci.closest('.cement-field');
      if(field){
        field.style.position='relative';field.style.overflow='visible';
        let menu=$('cementPairMenu');if(!menu){menu=document.createElement('div');menu.id='cementPairMenu';menu.className='cement-pair-menu hidden';field.appendChild(menu)}
        ci.addEventListener('input',async()=>{if(!suggestions.firma.length)await loadSuggestions();renderCompanyMenu(ci.value)});
        const openCompanyMenu=async()=>{if(!suggestions.firma.length)await loadSuggestions();renderCompanyMenu(ci.value)};
        ci.addEventListener('focus',openCompanyMenu);
        ci.addEventListener('click',()=>{if(menu.classList.contains('hidden'))openCompanyMenu()});
        document.addEventListener('click',e=>{if(!field.contains(e.target))menu.classList.add('hidden')});
      }
      ci.addEventListener('blur',()=>setTimeout(()=>{const exact=suggestions.firma.find(v=>canonical(v)===canonical(ci.value));if(exact)ci.value=exact;else if(ci.value.trim())ci.value=title(ci.value)},120));
    }
    createMenuForInput(di,'cementDeliveryMenu',()=>suggestions.yer);
  }

  function renderCompanyMenu(query){
    const menu=$('cementPairMenu');if(!menu)return;
    const q=canonical(query);
    const matches=suggestions.firma.filter(v=>canonical(v).startsWith(q));
    if(!matches.length){menu.classList.add('hidden');return}
    menu.innerHTML=matches.map(firma=>`<button type="button" class="cement-pair-option"><strong>${firma}</strong></button>`).join('');menu.classList.remove('hidden');
    [...menu.querySelectorAll('.cement-pair-option')].forEach((btn,i)=>{
      btn.addEventListener('mousedown',e=>e.preventDefault());
      btn.addEventListener('click',()=>{$('cementCompany').value=matches[i];menu.classList.add('hidden')});
    });
  }

  function bindConcreteAutocomplete(){
    createMenuForInput($('firma'),'concreteFirmaMenu',()=>concreteSuggestions.firma);
    createMenuForInput($('santiye'),'concreteSantiyeMenu',()=>concreteSuggestions.santiye);
    createMenuForInput($('sorumluKisi'),'concreteResponsibleMenu',()=>concreteSuggestions.sorumlu);
  }

  function guardRenderedSuggestionMenus(){
    if(document.documentElement.dataset.betonexaSuggestionGuard==='1')return;
    document.documentElement.dataset.betonexaSuggestionGuard='1';
    let queued=false;
    new MutationObserver(mutations=>{
      if(queued||!mutations.some(item=>item.addedNodes.length))return;
      queued=true;requestAnimationFrame(()=>{queued=false;dedupeRenderedMenus(document)});
    }).observe(document.documentElement,{childList:true,subtree:true});
    dedupeRenderedMenus(document);
  }

  function resetCementDraft(){
    const page=$('cementPage');if(!page)return;
    window.__cementPendingEditId=null;
    if($('cementDate'))$('cementDate').value=today();
    ['cementCompany','cementType','cementDelivery','cementVehicleCount','cementPalletCount','cementPieceCount','cementTonnage','cementPlate'].forEach(id=>{if($(id))$(id).value=''});
    if($('cementSaveBtn'))$('cementSaveBtn').textContent='Sevkiyatı Kaydet';
    $('cementCancelBtn')?.classList.add('hidden');
    if($('cementStatus'))$('cementStatus').textContent='';
    $('cementPairMenu')?.classList.add('hidden');$('cementDeliveryMenu')?.classList.add('hidden');
  }

  function resetConcreteDraft(){
    if(typeof window.clearForm==='function')window.clearForm();
    else{
      $('shipmentForm')?.reset();
      if($('editId'))$('editId').value='';
      if($('tarih'))$('tarih').value=today();
      if($('saveBtn'))$('saveBtn').textContent='Sevkiyatı Kaydet';
      $('cancelEdit')?.classList.add('hidden');
    }
    if($('status'))$('status').textContent='';
    $('concreteFirmaMenu')?.classList.add('hidden');$('concreteSantiyeMenu')?.classList.add('hidden');$('concreteResponsibleMenu')?.classList.add('hidden');
  }

  function bindPageCleanup(){
    const nav=document.querySelector('.tabs');if(!nav||nav.dataset.formCleanupBound)return;
    nav.dataset.formCleanupBound='1';
    nav.addEventListener('click',e=>{
      const btn=e.target.closest('button[data-page]');if(!btn)return;
      const target=btn.dataset.page;
      const recordsVisible=$('recordsPage')&&!$('recordsPage').classList.contains('hidden');
      const cementVisible=$('cementPage')&&!$('cementPage').classList.contains('hidden');
      if(recordsVisible&&target!=='records')resetConcreteDraft();
      if(cementVisible&&target!=='cement')resetCementDraft();
      if(target==='records')setTimeout(resetConcreteDraft,0);
      if(target==='cement')setTimeout(resetCementDraft,0);
    },true);
  }

  function trackEditIds(){document.addEventListener('click',e=>{const btn=e.target.closest?.('button.edit');if(btn&&btn.closest?.('#cementPage')){const oc=btn.getAttribute('onclick')||'';const m=oc.match(/'([^']+)'/);if(m)window.__cementPendingEditId=m[1];}if(e.target.closest?.('#cementCancelBtn'))window.__cementPendingEditId=null;},true)}

  function enablePendingTonnage(){
    const input=$('cementTonnage'),save=$('cementSaveBtn');if(!input||!save||save.dataset.pendingBound)return;
    input.type='text';input.inputMode='decimal';input.placeholder='0,00 veya -';save.dataset.pendingBound='1';
    save.addEventListener('click',async e=>{
      const raw=String(input.value||'').trim();
      if(raw!=='-'){setTimeout(()=>{window.__cementPendingEditId=null;loadSuggestions()},800);return}
      e.preventDefault();e.stopImmediatePropagation();
      const tarih=$('cementDate')?.value,firma=title($('cementCompany')?.value),yer=title($('cementDelivery')?.value),arac=Number($('cementVehicleCount')?.value);
      if(!tarih||!firma||!yer||!Number.isInteger(arac)||arac<1){const st=$('cementStatus');if(st){st.textContent='Tarih, firma, teslim yeri ve araç sayısını eksiksiz doldur.';st.style.color='var(--danger)'}return}
      const c=db();if(!c)return;save.disabled=true;const editId=window.__cementPendingEditId||null;
      const payload={tarih,firma,teslim_yeri:yer,cimento_ozelligi:$('cementType')?.value.trim().replace(/\s+/g,' ')||null,arac_sayisi:arac,toplam_tonaj:null,plaka:$('cementPlate')?.value.trim()||null,tamamlandi:false};
      const q=editId?c.from(CEMENT).update(payload).eq('id',editId):c.from(CEMENT).insert(payload);const {error}=await q;save.disabled=false;const st=$('cementStatus');
      if(error){if(st){st.textContent='Çimento sevkiyatı kaydedilemedi: '+error.message;st.style.color='var(--danger)'}return}
      window.__cementPendingEditId=null;if(typeof window.loadCementShipments==='function')await window.loadCementShipments();resetCementDraft();
      if(st){st.textContent=editId?'Çimento sevkiyatı güncellendi. Tonaj bekliyor.':'Çimento sevkiyatı kaydedildi. Tonaj bekliyor.';st.style.color='var(--success)'}
      await loadSuggestions();
    },true);
  }

  function rowId(row){const b=row.querySelector('button.edit');if(!b)return null;const m=(b.getAttribute('onclick')||'').match(/'([^']+)'/);return m?m[1]:null}
  function patchTable(tbodyId){const tbody=$(tbodyId);if(!tbody)return;[...tbody.querySelectorAll('tr')].forEach(r=>{const c=r.querySelectorAll('td');const id=rowId(r);const ton=c[c.length-2];if(id&&ton&&nullTonnageIds.has(String(id)))ton.textContent='-';})}
  function patchTomorrow(){const tbody=document.querySelector('#tomorrowCementTable tbody');if(!tbody)return;[...tbody.querySelectorAll('tr')].forEach(r=>{const ton=r.querySelector('td:last-child');if(ton&&/^(0([,.]00)?\s*ton)$/i.test(ton.textContent.trim()))ton.textContent='-';})}
  function patchAllDisplays(){patchTable('cementRows');patchTable('cementHistoryRows');patchTomorrow()}
  function observeDisplays(){['cementRows','cementHistoryRows'].forEach(id=>{const el=$(id);if(el&&!el.dataset.enhObserve){el.dataset.enhObserve='1';new MutationObserver(()=>setTimeout(patchAllDisplays,0)).observe(el,{childList:true,subtree:true})}});const report=$('tomorrowReport');if(report&&!report.dataset.cementEnhObserve){report.dataset.cementEnhObserve='1';new MutationObserver(()=>setTimeout(patchTomorrow,0)).observe(report,{childList:true,subtree:true})}}

  async function renderAnalysis(){
    const page=$('analysisPage');if(!page)return;let box=$('cementAnalysisAddon');if(!box){box=document.createElement('section');box.id='cementAnalysisAddon';page.appendChild(box)}
    const c=db();if(!c)return;box.innerHTML='<h3>🏗️ Çimento Analizi</h3><div>Yükleniyor…</div>';
    let q=c.from(CEMENT).select('*');const start=$('analysisStart')?.value,end=$('analysisEnd')?.value;if(start)q=q.gte('tarih',start);if(end)q=q.lte('tarih',end);
    const {data,error}=await q.order('tarih',{ascending:true});if(error){box.innerHTML='<h3>🏗️ Çimento Analizi</h3><div>Veriler alınamadı.</div>';return}
    const rows=data||[],pending=rows.filter(r=>r.toplam_tonaj==null).length,vehicles=rows.reduce((s,r)=>s+Number(r.arac_sayisi||0),0),tons=rows.reduce((s,r)=>s+Number(r.toplam_tonaj||0),0),groups=new Map();
    rows.forEach(r=>{const key=canonical(r.firma),g=groups.get(key)||{name:title(r.firma),sev:0,arac:0,ton:0,bek:0};g.name=prettier(g.name,title(r.firma));g.sev++;g.arac+=Number(r.arac_sayisi||0);if(r.toplam_tonaj==null)g.bek++;else g.ton+=Number(r.toplam_tonaj||0);groups.set(key,g)});
    box.innerHTML=`<h3>🏗️ Çimento Analizi</h3><div class="cement-analysis-cards"><div class="cement-analysis-card"><small>SEVKİYAT</small><strong>${rows.length}</strong></div><div class="cement-analysis-card"><small>TOPLAM ARAÇ</small><strong>${vehicles}</strong></div><div class="cement-analysis-card"><small>TOPLAM TONAJ</small><strong>${fmt(tons)} ton</strong></div><div class="cement-analysis-card"><small>TONAJ BEKLEYEN</small><strong class="cement-tonnage-pending">${pending}</strong></div></div><div class="cement-analysis-table"><table><thead><tr><th>Firma</th><th>Sevkiyat</th><th>Araç</th><th>Tonaj</th><th>Tonaj Bekleyen</th></tr></thead><tbody>${[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'tr')).map(g=>`<tr><td>${g.name}</td><td>${g.sev}</td><td>${g.arac}</td><td>${fmt(g.ton)} ton</td><td>${g.bek||'-'}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function bindAnalysis(){document.addEventListener('click',e=>{const b=e.target.closest?.('[data-page="analysis"]');if(b)setTimeout(renderAnalysis,180)});['analysisStart','analysisEnd'].forEach(id=>$(id)?.addEventListener('change',()=>setTimeout(renderAnalysis,50)))}
  function init(){addStyles();guardRenderedSuggestionMenus();trackEditIds();bindPageCleanup();let n=0;const t=setInterval(()=>{n++;if($('cementPage')){clearInterval(t);loadSuggestions();fillLists();bindConcreteAutocomplete();enablePendingTonnage();observeDisplays();patchAllDisplays()}else if(n>80)clearInterval(t)},100);bindAnalysis();if($('analysisPage')&&!$('analysisPage').classList.contains('hidden'))renderAnalysis()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

