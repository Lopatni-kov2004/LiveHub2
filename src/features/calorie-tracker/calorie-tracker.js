/* LifeHub · Nutrition Diary module
 * Isolated: own storage key, own state, prefix ct- in CSS
 */
(function(){
'use strict';

const STORAGE_KEY='calorie_tracker_data_v1';
const VERSION=1;

const MEALS=[
  {key:'breakfast',label:'Завтрак'},
  {key:'lunch',label:'Обед'},
  {key:'dinner',label:'Ужин'},
  {key:'snack',label:'Перекус'},
];

const ACTIVITY=[
  {value:1.2,label:'Сидячий'},
  {value:1.375,label:'Лёгкий'},
  {value:1.55,label:'Средний'},
  {value:1.725,label:'Высокий'},
];

/* ---------- helpers ---------- */
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function localISO(d=new Date()){const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function num(v){const n=Number(v);return isFinite(n)?n:0}
function round(n){return Math.round(n*10)/10}

/* ---------- state ---------- */
let data=load();
let container=null;

function load(){
  try{
    const raw=localStorage.getItem(STORAGE_KEY);
    if(raw){const d=JSON.parse(raw);if(d&&typeof d==='object')return normalize(d)}
  }catch(e){}
  return defaultData();
}
function save(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(data))}catch(e){}}
function defaultData(){
  return {
    version:VERSION,
    profile:{sex:'m',age:30,weight:75,height:178,activity:1.55,mode:'maintain'},
    foods:[
      {id:'f1',name:'Куриная грудка',kcal:165,protein:31,fat:3.6,carbs:0},
      {id:'f2',name:'Рис отварной',kcal:130,protein:2.7,fat:0.3,carbs:28},
      {id:'f3',name:'Яйцо куриное',kcal:155,protein:13,fat:11,carbs:1.1},
      {id:'f4',name:'Овсянка (сухая)',kcal:370,protein:13,fat:7,carbs:60},
      {id:'f5',name:'Банан',kcal:89,protein:1.1,fat:0.3,carbs:23},
      {id:'f6',name:'Творог 5%',kcal:121,protein:17,fat:5,carbs:1},
      {id:'f7',name:'Хлеб цельнозерновой',kcal:250,protein:13,fat:3.4,carbs:41},
    ],
    meals:[],
    diary:{},
  };
}
function normalize(d){
  const base=defaultData();
  return {
    version:d.version||VERSION,
    profile:Object.assign({},base.profile,d.profile||{}),
    foods:Array.isArray(d.foods)?d.foods:base.foods,
    meals:Array.isArray(d.meals)?d.meals:[],
    diary:(d.diary&&typeof d.diary==='object')?d.diary:{},
  };
}

/* ---------- calculator ---------- */
function calcBMR(p){
  const w=num(p.weight),h=num(p.height),a=num(p.age);
  if(!w||!h||!a)return 0;
  // Mifflin-St Jeor
  const base=10*w+6.25*h-5*a;
  return p.sex==='f'?base-161:base+5;
}
function calcTDEE(p){
  const bmr=calcBMR(p);
  return bmr*num(p.activity||1.55);
}
function calcGoals(p){
  const tdee=calcTDEE(p);
  if(!tdee)return {kcal:0,protein:0,fat:0,carbs:0};
  let target=tdee;
  let proteinPerKg=1.6;
  let fatPerKg=0.9;
  if(p.mode==='gain'){target=tdee*1.15;proteinPerKg=2.0;fatPerKg=0.9}
  else if(p.mode==='lose'){target=tdee*0.85;proteinPerKg=1.8;fatPerKg=0.7}
  const protein=Math.round(num(p.weight)*proteinPerKg);
  const fat=Math.round(num(p.weight)*fatPerKg);
  const restKcal=target-protein*4-fat*9;
  const carbs=Math.max(0,Math.round(restKcal/4));
  return {kcal:Math.round(target),protein,fat,carbs};
}

/* ---------- food math ---------- */
function foodById(id){return data.foods.find(f=>f.id===id)}
function mealById(id){return data.meals.find(m=>m.id===id)}
function entryMacros(entry){
  const g=num(entry.grams)||100;
  if(entry.kind==='food'){
    const f=foodById(entry.refId);
    if(!f)return {kcal:0,protein:0,fat:0,carbs:0};
    const k=g/100;
    return {kcal:round(f.kcal*k),protein:round(f.protein*k),fat:round(f.fat*k),carbs:round(f.carbs*k)};
  }
  if(entry.kind==='meal'){
    const m=mealById(entry.refId);
    if(!m)return {kcal:0,protein:0,fat:0,carbs:0};
    const totalMealGrams=(m.items||[]).reduce((s,it)=>s+num(it.grams),0)||100;
    const k=g/totalMealGrams;
    const base=mealTotals(m);
    return {kcal:round(base.kcal*k),protein:round(base.protein*k),fat:round(base.fat*k),carbs:round(base.carbs*k)};
  }
  if(entry.kind==='custom'){
    return {kcal:round(entry.kcal||0),protein:round(entry.protein||0),fat:round(entry.fat||0),carbs:round(entry.carbs||0)};
  }
  return {kcal:0,protein:0,fat:0,carbs:0};
}
function entryLabel(entry){
  if(entry.kind==='food'){const f=foodById(entry.refId);return f?f.name:'—'}
  if(entry.kind==='meal'){const m=mealById(entry.refId);return m?m.name:'—'}
  if(entry.kind==='custom')return entry.name||'Вручную';
  return '—';
}
function mealTotals(meal){
  const t={kcal:0,protein:0,fat:0,carbs:0};
  (meal.items||[]).forEach(it=>{
    const f=foodById(it.foodId);
    if(!f)return;
    const k=num(it.grams)/100;
    t.kcal+=f.kcal*k;t.protein+=f.protein*k;t.fat+=f.fat*k;t.carbs+=f.carbs*k;
  });
  return {kcal:round(t.kcal),protein:round(t.protein),fat:round(t.fat),carbs:round(t.carbs)};
}
function getDayDiary(dateKey){
  if(!data.diary[dateKey])data.diary[dateKey]={breakfast:[],lunch:[],dinner:[],snack:[]};
  const d=data.diary[dateKey];
  MEALS.forEach(m=>{if(!Array.isArray(d[m.key]))d[m.key]=[]});
  return d;
}
function dayTotals(dateKey){
  const d=getDayDiary(dateKey);
  const t={kcal:0,protein:0,fat:0,carbs:0};
  MEALS.forEach(m=>d[m.key].forEach(e=>{
    const x=entryMacros(e);
    t.kcal+=x.kcal;t.protein+=x.protein;t.fat+=x.fat;t.carbs+=x.carbs;
  }));
  return {kcal:round(t.kcal),protein:round(t.protein),fat:round(t.fat),carbs:round(t.carbs)};
}

/* ---------- UI ---------- */
const state={profileOpen:false,tab:'diary',search:''};

function render(){
  if(!container)return;
  const p=data.profile;
  const goals=calcGoals(p);
  const today=localISO();
  const totals=dayTotals(today);

  const modeLabels={gain:'Набор массы',lose:'Похудение',maintain:'Поддержание'};

  const goalBars=[
    {lbl:'Ккал',val:totals.kcal,goal:goals.kcal,unit:''},
    {lbl:'Белки',val:totals.protein,goal:goals.protein,unit:'г'},
    {lbl:'Жиры',val:totals.fat,goal:goals.fat,unit:'г'},
    {lbl:'Углеводы',val:totals.carbs,goal:goals.carbs,unit:'г'},
  ];

  container.innerHTML=`
    <div class="ct-mode">
      ${['gain','maintain','lose'].map(m=>`<button class="${p.mode===m?'ct-active':''}" data-ct-action="set-mode" data-value="${m}">${modeLabels[m]}</button>`).join('')}
    </div>

    <div class="card">
      <div class="ct-profile-collapse" data-ct-action="toggle-profile">
        <div class="card-title" style="margin:0">Профиль · ${p.sex==='m'?'М':p.sex==='f'?'Ж':''} ${p.age} лет · ${p.weight}кг · ${p.height}см</div>
        <span style="color:var(--text-3);font-size:12px">${state.profileOpen?'▲':'▼'}</span>
      </div>
      ${state.profileOpen?`
        <div style="margin-top:12px">
          <div class="grid-2" style="margin-bottom:8px">
            <label style="display:block;font-size:11.5px;color:var(--text-2);font-weight:600;text-transform:uppercase;letter-spacing:.05em">Пол
              <select data-ct-action="profile" data-field="sex" style="width:100%;margin-top:4px;padding:10px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:16px">
                <option value="m" ${p.sex==='m'?'selected':''}>Мужской</option>
                <option value="f" ${p.sex==='f'?'selected':''}>Женский</option>
              </select>
            </label>
            <label style="display:block;font-size:11.5px;color:var(--text-2);font-weight:600;text-transform:uppercase;letter-spacing:.05em">Возраст
              <input type="number" data-ct-action="profile" data-field="age" value="${p.age}" style="width:100%;margin-top:4px;padding:10px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:16px">
            </label>
            <label style="display:block;font-size:11.5px;color:var(--text-2);font-weight:600;text-transform:uppercase;letter-spacing:.05em">Вес, кг
              <input type="number" step="0.1" data-ct-action="profile" data-field="weight" value="${p.weight}" style="width:100%;margin-top:4px;padding:10px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:16px">
            </label>
            <label style="display:block;font-size:11.5px;color:var(--text-2);font-weight:600;text-transform:uppercase;letter-spacing:.05em">Рост, см
              <input type="number" data-ct-action="profile" data-field="height" value="${p.height}" style="width:100%;margin-top:4px;padding:10px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:16px">
            </label>
          </div>
          <label style="display:block;font-size:11.5px;color:var(--text-2);font-weight:600;text-transform:uppercase;letter-spacing:.05em">Активность
            <select data-ct-action="profile" data-field="activity" style="width:100%;margin-top:4px;padding:10px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:16px">
              ${ACTIVITY.map(a=>`<option value="${a.value}" ${Math.abs(p.activity-a.value)<0.01?'selected':''}>${a.label}</option>`).join('')}
            </select>
          </label>
        </div>
      `:''}
    </div>

    <div class="card">
      <div class="card-title">Цели на день</div>
      <div class="ct-goals">
        <div class="ct-goal"><div class="ct-goal-val">${goals.kcal}</div><div class="ct-goal-lbl">Ккал</div></div>
        <div class="ct-goal"><div class="ct-goal-val">${goals.protein}</div><div class="ct-goal-lbl">Белки</div></div>
        <div class="ct-goal"><div class="ct-goal-val">${goals.fat}</div><div class="ct-goal-lbl">Жиры</div></div>
        <div class="ct-goal"><div class="ct-goal-val">${goals.carbs}</div><div class="ct-goal-lbl">Углев.</div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Съедено сегодня</div>
      <div class="ct-macro-bars">
        ${goalBars.map(b=>{
          const pct=b.goal>0?Math.min(100,(b.val/b.goal)*100):0;
          const over=b.goal>0&&b.val>b.goal;
          const left=b.goal>0?Math.max(0,b.goal-b.val):0;
          return `<div class="ct-macro">
            <div class="ct-macro-head"><span>${b.lbl}</span><span><b>${b.val}</b> / ${b.goal}${b.unit}${over?' · перебор':` · осталось ${left}`}</span></div>
            <div class="progress-bar"><div class="progress-fill ${over?'':''}" style="width:${pct}%;${over?'background:var(--danger)':''}"></div></div>
          </div>`;
        }).join('')}
      </div>
    </div>

    <div class="card">
      <div class="ct-tabs">
        <button class="${state.tab==='diary'?'ct-active':''}" data-ct-action="set-tab" data-value="diary">Дневник</button>
        <button class="${state.tab==='foods'?'ct-active':''}" data-ct-action="set-tab" data-value="foods">Продукты</button>
        <button class="${state.tab==='meals'?'ct-active':''}" data-ct-action="set-tab" data-value="meals">Блюда</button>
      </div>
      ${state.tab==='diary'?renderDiary(today):''}
      ${state.tab==='foods'?renderFoods():''}
      ${state.tab==='meals'?renderMeals():''}
    </div>
  `;
}

function renderDiary(today){
  const d=getDayDiary(today);
  return MEALS.map(m=>{
    const items=d[m.key];
    const total=items.reduce((s,e)=>{const x=entryMacros(e);return s+x.kcal},0);
    return `<div class="ct-meal">
      <div class="ct-meal-head">
        <div class="ct-meal-title">${m.label}</div>
        <div class="row" style="gap:8px">
          <span class="ct-meal-kcal">${Math.round(total)} ккал</span>
          <button class="ct-meal-add" data-ct-action="add-entry" data-meal="${m.key}">+</button>
        </div>
      </div>
      ${items.length?`<div class="ct-meal-items">${items.map((e,i)=>{
        const x=entryMacros(e);
        return `<div class="ct-food-item">
          <div class="ct-food-name">${esc(entryLabel(e))} <span class="muted">${e.grams||100}г</span></div>
          <div class="ct-food-kcal">${Math.round(x.kcal)} ккал</div>
          <button class="ct-food-del" data-ct-action="del-entry" data-meal="${m.key}" data-idx="${i}">✕</button>
        </div>`;
      }).join('')}</div>`:''}
    </div>`;
  }).join('');
}
function renderFoods(){
  const q=(state.search||'').toLowerCase();
  const list=data.foods.filter(f=>!q||f.name.toLowerCase().includes(q));
  return `
    <input class="ct-search" placeholder="Поиск продукта..." value="${esc(state.search)}" data-ct-action="search">
    <button class="btn primary" style="width:100%;margin-bottom:10px" data-ct-action="add-food">+ Новый продукт</button>
    <div class="ct-list">
      ${list.length?list.map(f=>`
        <div class="ct-list-item" data-ct-action="edit-food" data-id="${f.id}">
          <div>
            <div class="ct-list-item-name">${esc(f.name)}</div>
            <div class="ct-list-item-sub">${Math.round(f.kcal)} ккал · Б${f.protein} Ж${f.fat} У${f.carbs} / 100г</div>
          </div>
          <button class="ct-food-del" data-ct-action="del-food" data-id="${f.id}">✕</button>
        </div>
      `).join(''):'<div class="empty">Ничего не найдено</div>'}
    </div>
  `;
}
function renderMeals(){
  return `
    <button class="btn primary" style="width:100%;margin-bottom:10px" data-ct-action="add-meal">+ Новое блюдо</button>
    <div class="ct-list">
      ${data.meals.length?data.meals.map(m=>{
        const t=mealTotals(m);
        return `<div class="ct-list-item" data-ct-action="edit-meal" data-id="${m.id}">
          <div>
            <div class="ct-list-item-name">${esc(m.name)}</div>
            <div class="ct-list-item-sub">${Math.round(t.kcal)} ккал · Б${t.protein} Ж${t.fat} У${t.carbs}</div>
          </div>
          <button class="ct-food-del" data-ct-action="del-meal" data-id="${m.id}">✕</button>
        </div>`;
      }).join(''):'<div class="empty">Блюд нет</div>'}
    </div>
  `;
}

/* ---------- modals ---------- */
function openModal(title,body,onSave){
  const root=document.getElementById('modal');
  root.innerHTML=`
    <div class="modal-bg" data-action="close-modal"></div>
    <div class="modal-card">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="icon-btn" data-action="close-modal" style="width:38px;height:38px;border-radius:var(--r);background:var(--surface-2);display:inline-flex;align-items:center;justify-content:center">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="width:18px;height:18px"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <form id="ct-form">
        <div class="modal-body">${body}</div>
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-action="close-modal">Отмена</button>
          <button type="submit" class="btn primary">Сохранить</button>
        </div>
      </form>
    </div>
  `;
  root.classList.add('open');
  root.querySelector('#ct-form').addEventListener('submit',e=>{
    e.preventDefault();
    const fd=new FormData(e.target);
    if(onSave(fd)!==false)closeModal();
  });
}
function closeModal(){const r=document.getElementById('modal');r.classList.remove('open');r.innerHTML=''}

function openAddEntry(mealKey){
  const foodOpts=data.foods.map(f=>`<option value="food:${f.id}">${esc(f.name)} — ${Math.round(f.kcal)} ккал/100г</option>`).join('');
  const mealOpts=data.meals.map(m=>`<option value="meal:${m.id}">${esc(m.name)} (блюдо)</option>`).join('');
  openModal('Добавить в '+MEALS.find(m=>m.key===mealKey).label,`
    <label>Источник
      <select name="src" id="ct-src" required>
        <optgroup label="Продукты">${foodOpts}</optgroup>
        ${mealOpts?`<optgroup label="Блюда">${mealOpts}</optgroup>`:''}
        <optgroup label="Вручную"><option value="custom">Ввести КБЖУ вручную</option></optgroup>
      </select>
    </label>
    <div id="ct-custom" style="display:none">
      <label>Название<input name="customName" placeholder="Например, бутерброд"></label>
      <div class="grid-2">
        <label>Ккал<input type="number" step="1" name="customKcal"></label>
        <label>Белки<input type="number" step="0.1" name="customProtein"></label>
        <label>Жиры<input type="number" step="0.1" name="customFat"></label>
        <label>Углеводы<input type="number" step="0.1" name="customCarbs"></label>
      </div>
    </div>
    <label>Порция (г)<input type="number" name="grams" value="100" required></label>
  `,(fd)=>{
    const d=Object.fromEntries(fd);
    const grams=num(d.grams)||100;
    const today=localISO();
    const day=getDayDiary(today);
    if(d.src==='custom'){
      day[mealKey].push({kind:'custom',name:d.customName||'Вручную',kcal:num(d.customKcal),protein:num(d.customProtein),fat:num(d.customFat),carbs:num(d.customCarbs),grams});
    }else{
      const[kind,refId]=d.src.split(':');
      day[mealKey].push({kind,refId,grams});
    }
    save();render();
  });
  const srcSel=document.getElementById('ct-src');
  const customDiv=document.getElementById('ct-custom');
  srcSel.addEventListener('change',()=>{
    customDiv.style.display=srcSel.value==='custom'?'block':'none';
  });
}

function openFoodForm(food=null){
  openModal(food?'Редактировать продукт':'Новый продукт',`
    <label>Название<input name="name" required value="${esc(food?.name||'')}"></label>
    <div class="grid-2">
      <label>Ккал / 100г<input type="number" step="1" name="kcal" required value="${food?food.kcal:''}"></label>
      <label>Белки / 100г<input type="number" step="0.1" name="protein" value="${food?food.protein:''}"></label>
      <label>Жиры / 100г<input type="number" step="0.1" name="fat" value="${food?food.fat:''}"></label>
      <label>Углеводы / 100г<input type="number" step="0.1" name="carbs" value="${food?food.carbs:''}"></label>
    </div>
  `,(fd)=>{
    const d=Object.fromEntries(fd);
    const obj={name:d.name.trim(),kcal:num(d.kcal),protein:num(d.protein),fat:num(d.fat),carbs:num(d.carbs)};
    if(food){Object.assign(food,obj)}
    else{data.foods.push({id:uid(),...obj})}
    save();render();
  });
}

function openMealForm(meal=null){
  // build items editor
  const items=meal?.items||[];
  const foodOpts=data.foods.map(f=>`<option value="${f.id}">${esc(f.name)}</option>`).join('');
  const itemsHtml=items.map((it,i)=>{
    const f=foodById(it.foodId);
    return `<div class="row" style="margin-bottom:6px" data-meal-item="${i}">
      <select name="itemFood_${i}" style="flex:1;padding:8px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:14px">
        ${data.foods.map(ff=>`<option value="${ff.id}" ${ff.id===it.foodId?'selected':''}>${esc(ff.name)}</option>`).join('')}
      </select>
      <input type="number" name="itemGrams_${i}" value="${it.grams}" style="width:80px;padding:8px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:14px" placeholder="г">
      <button type="button" class="icon-btn" data-ct-action="rm-meal-item" data-idx="${i}" style="width:32px;height:32px">✕</button>
    </div>`;
  }).join('');

  openModal(meal?'Редактировать блюдо':'Новое блюдо',`
    <label>Название<input name="name" required value="${esc(meal?.name||'')}"></label>
    <label>Состав</label>
    <div id="ct-meal-items">${itemsHtml}</div>
    <button type="button" class="btn ghost" style="margin-bottom:10px;width:100%" data-ct-action="add-meal-item" data-count="${items.length}">+ Добавить продукт</button>
    <input type="hidden" name="itemCount" value="${items.length}">
  `,(fd)=>{
    const d=Object.fromEntries(fd);
    const count=num(d.itemCount);
    const newItems=[];
    for(let i=0;i<count;i++){
      const fid=d['itemFood_'+i];
      const g=num(d['itemGrams_'+i]);
      if(fid&&g>0)newItems.push({foodId:fid,grams:g});
    }
    if(meal){meal.name=d.name.trim();meal.items=newItems}
    else{data.meals.push({id:uid(),name:d.name.trim(),items:newItems})}
    save();render();
  });
}

/* ---------- click handling ---------- */
container && container.addEventListener; // placeholder

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-ct-action]');
  if(!el)return;
  const a=el.dataset.ctAction;

  switch(a){
    case 'set-mode':data.profile.mode=el.dataset.value;save();render();return;
    case 'toggle-profile':state.profileOpen=!state.profileOpen;render();return;
    case 'set-tab':state.tab=el.dataset.value;render();return;
    case 'add-entry':openAddEntry(el.dataset.meal);return;
    case 'del-entry':{
      const d=getDayDiary(localISO());
      const meal=el.dataset.meal;
      const idx=Number(el.dataset.idx);
      if(d[meal]&&d[meal][idx]){d[meal].splice(idx,1);save();render()}
      return;
    }
    case 'add-food':openFoodForm();return;
    case 'edit-food':{
      const f=foodById(el.dataset.id);if(f)openFoodForm(f);
      return;
    }
    case 'del-food':{
      if(!confirm('Удалить продукт?'))return;
      data.foods=data.foods.filter(f=>f.id!==el.dataset.id);
      save();render();
      return;
    }
    case 'add-meal':openMealForm();return;
    case 'edit-meal':{
      const m=mealById(el.dataset.id);if(m)openMealForm(m);
      return;
    }
    case 'del-meal':{
      if(!confirm('Удалить блюдо?'))return;
      data.meals=data.meals.filter(m=>m.id!==el.dataset.id);
      save();render();
      return;
    }
    case 'add-meal-item':{
      const count=num(el.dataset.count);
      const itemsDiv=document.getElementById('ct-meal-items');
      const itemCountInput=document.querySelector('input[name="itemCount"]');
      if(!itemsDiv||!data.foods.length){alert('Сначала добавьте хотя бы один продукт');return}
      const f=data.foods[0];
      const div=document.createElement('div');
      div.className='row';
      div.style.marginBottom='6px';
      div.setAttribute('data-meal-item',count);
      div.innerHTML=`
        <select name="itemFood_${count}" style="flex:1;padding:8px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:14px">
          ${data.foods.map(ff=>`<option value="${ff.id}">${esc(ff.name)}</option>`).join('')}
        </select>
        <input type="number" name="itemGrams_${count}" value="100" style="width:80px;padding:8px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r);font-size:14px" placeholder="г">
        <button type="button" class="icon-btn" data-ct-action="rm-meal-item" data-idx="${count}" style="width:32px;height:32px">✕</button>
      `;
      itemsDiv.appendChild(div);
      itemCountInput.value=String(count+1);
      el.dataset.count=String(count+1);
      return;
    }
    case 'rm-meal-item':{
      const itemDiv=el.closest('[data-meal-item]');
      if(itemDiv){
        itemDiv.remove();
        const itemCountInput=document.querySelector('input[name="itemCount"]');
        // re-index not required for save since we iterate by name pattern
        if(itemCountInput)itemCountInput.value=String(document.querySelectorAll('[data-meal-item]').length);
      }
      return;
    }
  }
});

document.addEventListener('change',e=>{
  const el=e.target;
  if(el.dataset.ctAction==='profile'){
    const f=el.dataset.field;
    data.profile[f]=(f==='sex')?el.value:num(el.value);
    save();render();
    return;
  }
});

document.addEventListener('input',e=>{
  const el=e.target;
  if(el.dataset.ctAction==='search'){
    state.search=el.value;
    // re-render without losing focus
    const active=document.activeElement;
    render();
    const inp=container.querySelector('[data-ct-action="search"]');
    if(inp){inp.focus();inp.setSelectionRange(inp.value.length,inp.value.length)}
  }
});

/* ---------- public API ---------- */
window.CalorieTracker={
  mount(el){
    container=el;
    if(!container)return;
    render();
  },
  unmount(){container=null},
};

})();
