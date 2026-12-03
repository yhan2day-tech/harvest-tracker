const DAY = 86400000;
const ORDER_KEY = "harvest-tracker-orders-v1";
const statuses = {reserved:"Reserved",fulfilled:"Fulfilled",cancelled:"Cancelled"};
const dateString = n => new Date(n).toISOString().slice(0,10);
const qty = n => n === "" || n == null ? undefined : Number(n);
function dateNumber(date) {
  if (typeof date !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(date)) return NaN;
  const n=Date.parse(date+"T00:00:00Z");
  return Number.isFinite(n)&&dateString(n)===date ? n : NaN;
}
export function weekFor(date){
  const n=dateNumber(date);
  if(!Number.isFinite(n))return null;
  const monday=n-((new Date(n).getUTCDay()+6)%7)*DAY;
  return {start:dateString(monday),end:dateString(monday+6*DAY)};
}
export function cropName(value){
  return typeof value==="string" ? value.trim().replace(/\s+/g," ").slice(0,40) : "";
}
function checkedHeads(value, max=100000, minimum=0){
  const n=qty(value);
  if(n===undefined)return undefined;
  if(!Number.isSafeInteger(n)||n<minimum||n>max) throw Error("Enter a whole quantity between "+minimum+" and "+max+".");
  return n;
}
export function makePlan(values){
  const crop=cropName(values.crop);
  if(!crop)throw Error("Enter the crop name.");
  const expected=checkedHeads(values.expected),actual=checkedHeads(values.actual);
  const actualDate=values.actualDate||"";
  if(expected===undefined&&actual===undefined)throw Error("Enter expected or actual sellable heads. Use 0 if none.");
  if(actualDate && (actual===undefined || !Number.isFinite(dateNumber(actualDate))))throw Error("Enter actual heads and a valid date, or leave the actual date blank.");
  return {crop,...(expected===undefined?{}:{expected}),...(actual===undefined?{}:{actual}),...(actualDate?{actualDate}:{})};
}
export function makeOrder(values, id){
  const code=String(values.code||"").trim().toUpperCase(),crop=cropName(values.crop);
  if(!/^[A-Z0-9][A-Z0-9 -]{0,29}$/.test(code))throw Error("Use an anonymous order code (letters, numbers, spaces or hyphens).");
  if(!crop)throw Error("Enter the crop name.");
  if(!Number.isFinite(dateNumber(values.due)))throw Error("Enter a valid order due date.");
  const quantity=checkedHeads(values.quantity,100000,1);
  if(quantity===undefined)throw Error("Enter a quantity.");
  const unit=values.unit;
  if(unit!=="heads"&&unit!=="packs")throw Error("Choose heads or packs.");
  const headsPerPack=unit==="packs"?checkedHeads(values.headsPerPack,1000,1):1;
  if(!headsPerPack)throw Error("Enter heads per pack.");
  if(!Object.hasOwn(statuses,values.status))throw Error("Choose a valid status.");
  return {id,code,crop,due:values.due,quantity,unit,headsPerPack,status:values.status};
}
export function reconcile(entries, orders, when){
  const week=weekFor(when);
  if(!week)return null;
  const inWeek=d=>Number.isFinite(dateNumber(d))&&d>=week.start&&d<=week.end;
  const rows=new Map(),unplanned=[],batches=[];
  const get=(crop)=>{
    const key=cropName(crop).toLocaleLowerCase("en-PH");
    if(!rows.has(key)) rows.set(key,{crop:cropName(crop),expected:0,actual:0,reserved:0,fulfilled:0,byDay:{},packSizes:new Set()});
    return rows.get(key);
  };
  const day=(row,d)=>row.byDay[d]??=( { supply:0,demand:0 } );
  for(const entry of entries){
    const p=entry.orderPlan||{};
    const date=p.actual!==undefined&&Number.isFinite(dateNumber(p.actualDate))?p.actualDate:entry.harvestDate;
    if(!inWeek(date))continue;
    batches.push({...entry,coverageDate:date});
    const actual=Number.isSafeInteger(p.actual)&&p.actual>=0;
    const heads=actual?p.actual:p.expected;
    if(!cropName(p.crop)||!Number.isSafeInteger(heads)||heads<0){unplanned.push(entry);continue;}
    const row=get(p.crop);
    row[actual?"actual":"expected"]+=heads;
    day(row,date).supply+=heads;
  }
  const weekOrders=orders.filter(o=>inWeek(o.due)).sort((a,b)=>a.due.localeCompare(b.due)||a.code.localeCompare(b.code));
  for(const o of weekOrders){
    if(o.status==="cancelled")continue;
    const row=get(o.crop),heads=o.quantity*o.headsPerPack;
    if(o.unit==="packs")row.packSizes.add(o.headsPerPack);
    row[o.status==="fulfilled"?"fulfilled":"reserved"]+=heads;
    day(row,o.due).demand+=heads;
  }
  const crops=[...rows.values()].sort((a,b)=>a.crop.localeCompare(b.crop)).map(row=>{
    let balance=0, peakShort=0;
    for(const [,d] of Object.entries(row.byDay).sort(([a],[b])=>a.localeCompare(b))){
      balance+=d.supply-d.demand;
      peakShort=Math.max(peakShort,-balance);
    }
    const supply=row.expected+row.actual,demand=row.reserved+row.fulfilled;
    const status=balance<0?"Short":peakShort>0?"Timing gap":balance>0?"Surplus":"Enough";
    const headsPerPack=row.packSizes.size===1?[...row.packSizes][0]:null;
    return {...row,balance,peakShort,supply,demand,status,headsPerPack};
  });
  return {week,crops,batches: batches.sort((a,b)=>a.coverageDate.localeCompare(b.coverageDate)),unplanned,weekOrders,
    supply:crops.reduce((s,r)=>s+r.supply,0),demand:crops.reduce((s,r)=>s+r.demand,0),
    shortages:crops.filter(c=>c.status==="Short"||c.status==="Timing gap").length};
}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nfmt=n=>new Intl.NumberFormat("en-PH").format(n);
const today=()=>{const d=new Date(),shift=new Date(+d-d.getTimezoneOffset()*60000);return shift.toISOString().slice(0,10)};
const labelDate=d=>Number.isFinite(dateNumber(d))?new Intl.DateTimeFormat("en-PH",{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(dateNumber(d))):"—";
const ident=()=>globalThis.crypto?.randomUUID?.() || "order-"+Date.now()+"-"+Math.random().toString(36).slice(2);
function getOrders(){
  const data=JSON.parse(localStorage.getItem(ORDER_KEY)||"[]");
  if(!Array.isArray(data))throw Error("Orders cannot be read. The saved data was not changed.");
  return data.map(o=>makeOrder(o,o.id));
}
export function setupOrders({getEntries,setBatchPlan}){
  const $=id=>document.getElementById(id);
  const calendar=$("schedule-view"),panel=$("orders-view"),week=$("order-week"),board=$("order-reconciliation");
  const form=$("farm-order-form"),messages=$("order-form-result"),cancel=$("cancel-order-edit");
  const fields=form.elements;
  let editing=null;
  week.value=today();
  fields.namedItem("due").value=today();
  function select(show){
    calendar.hidden=show; panel.hidden=!show;
    $("schedule-tab").setAttribute("aria-pressed",String(!show));$("orders-tab").setAttribute("aria-pressed",String(show));
    refresh();
  }
  $("schedule-tab").addEventListener("click",()=>select(false));
  $("orders-tab").addEventListener("click",()=>select(true));
  if(location.hash==="#harvest-orders")select(true);
  week.addEventListener("change",()=>{if(!editing&&week.value)fields.namedItem("due").value=week.value;refresh();});
  fields.namedItem("unit").addEventListener("change",showPack);
  cancel.addEventListener("click",resetOrder);
  function showPack(){ $("pack-field").hidden=fields.namedItem("unit").value!=="packs"; }
  function resetOrder(){
    editing=null;
    form.reset();
    fields.namedItem("due").value=week.value||today();
    messages.textContent="";
    cancel.hidden=true;
    $("farm-order-heading").textContent="Add a reservation";
    showPack();
  }
  form.addEventListener("submit",event=>{
    event.preventDefault();
    try{
      const data=makeOrder(Object.fromEntries(new FormData(form)),editing||ident());
      const all=getOrders();
      if(all.some(o=>o.id!==editing&&o.code===data.code))throw Error("That order code already exists. Edit the existing order instead.");
      if(editing&&!all.some(o=>o.id===editing))throw Error("That order no longer exists.");
      localStorage.setItem(ORDER_KEY,JSON.stringify(editing?all.map(o=>o.id===editing?data:o):[...all,data]));
      week.value=data.due;
      resetOrder();
      refresh();
      messages.textContent="Order saved.";
    }catch(e){messages.textContent=e.message;}
  });
  $("order-list").addEventListener("click",event=>{
    const id=event.target.closest("button[data-order]")?.dataset.order;
    if(!id)return;
    try{
      const item=getOrders().find(o=>o.id===id);
      if(!item)return;
      editing=id;
      for(const [key,v] of Object.entries(item))if(fields.namedItem(key)) fields.namedItem(key).value=v;
      cancel.hidden=false;
      $("farm-order-heading").textContent="Edit "+item.code;
      showPack(); fields.namedItem("code").focus();
    }catch(e){messages.textContent=e.message;}
  });
  $("order-batches").addEventListener("submit",event=>{
    const f=event.target;
    if(!f.matches("form[data-batch]"))return;
    event.preventDefault();
    const result=f.querySelector("[role=status]");
    try{
      const plan=makePlan(Object.fromEntries(new FormData(f)));
      setBatchPlan(f.dataset.batch,plan);
      const saved=[...$("order-batches").querySelectorAll("form")].find(x=>x.dataset.batch===f.dataset.batch);
      if (saved) saved.querySelector("[role=status]").textContent="Batch saved.";
      else messages.textContent="Batch saved and moved to the week of its actual harvest date.";
    }catch(e){result.textContent=e.message;}
  });
  function refresh(){
    if(panel.hidden)return;
    try{
      const entries=getEntries(),orders=getOrders(),r=reconcile(entries,orders,week.value);
      if(!r){board.innerHTML="<p>Choose a valid week.</p>";return;}
      const cropOptions=[...new Set([...entries.map(e=>cropName(e.orderPlan?.crop)),...orders.map(o=>o.crop)].filter(Boolean))].sort();
      $("order-crops").innerHTML=cropOptions.map(c=>`<option value="${esc(c)}"></option>`).join("");
      const status=r.shortages?`${r.shortages} crop${r.shortages===1?"":"s"} need attention`:r.unplanned.length?"Incomplete harvest counts":r.crops.length?"No shortages in recorded crops":"No supply or orders recorded";
      board.innerHTML=`<div class="order-summary"><div><span>Week</span><strong>${labelDate(r.week.start)} to ${labelDate(r.week.end)}</strong></div>
        <div><span>Sellable supply</span><strong>${nfmt(r.supply)} heads</strong></div><div><span>Ordered</span><strong>${nfmt(r.demand)} heads</strong></div>
        <div><span>Coverage</span><strong>${status}</strong></div></div>
        ${r.unplanned.length?`<p class="order-warning">${r.unplanned.length} scheduled batch${r.unplanned.length===1?" is":"es are"} missing a crop or sellable count. It isn’t included in supply. Shortages may change after you add counts.</p>`:""}
        ${r.crops.length?`<div class="table-wrap reconcile-table"><table aria-label="Harvest coverage by crop"><thead><tr><th>Crop</th><th>Supply</th><th>Ordered</th><th>Difference</th><th>Result</th></tr></thead><tbody>${r.crops.map(c=>`<tr><td><strong>${esc(c.crop)}</strong></td><td>${nfmt(c.supply)}<small>${nfmt(c.actual)} actual · ${nfmt(c.expected)} expected</small></td><td>${nfmt(c.demand)}<small>${nfmt(c.reserved)} reserved · ${nfmt(c.fulfilled)} fulfilled</small></td><td>${c.balance>0?"+":""}${nfmt(c.balance)} heads${c.balance>0&&c.headsPerPack?`<small>${nfmt(Math.floor(c.balance/c.headsPerPack))} whole packs left at ${c.headsPerPack} heads/pack</small>`:""}</td><td><span class="coverage ${esc(c.status.toLowerCase().replace(" ","-"))}">${c.status}</span>${c.peakShort>Math.max(0,-c.balance)?`<small>Up to ${nfmt(c.peakShort)} heads short on an order date</small>`:""}</td></tr>`).join("")}</tbody></table></div>`:""}
        <p class="order-hint">Packs are converted using each order’s heads per pack. Crops are matched separately. Fulfilled orders still use this week’s supply; cancelled orders don’t. Earlier stock isn’t carried over automatically.</p>`;
      $("order-batches").innerHTML=r.batches.length?r.batches.map(b=>{
        const p=b.orderPlan||{};
        return `<form data-batch="${esc(b.id)}" class="batch-form"><strong>${esc(b.greenhouseName)} · ${esc(b.row)}</strong><small>Scheduled ${labelDate(b.harvestDate)}${p.actualDate?" · Counted "+labelDate(p.actualDate):""}</small>
          <div class="order-fields"><label>Crop<input name="crop" list="order-crops" value="${esc(p.crop)}" maxlength="40" required></label>
          <label>Expected heads<input name="expected" type="number" min="0" max="100000" value="${esc(p.expected)}"></label>
          <label>Actual heads<input name="actual" type="number" min="0" max="100000" value="${esc(p.actual)}"></label>
          <label>Actual harvest date<input name="actualDate" type="date" value="${esc(p.actualDate)}"></label></div>
          <button class="secondary-button" type="submit">Save batch count</button><p role="status" class="order-warning"></p></form>`;
      }).join(""):"<p>No harvest batches for this week. Add transplants in Harvest Schedule.</p>";
      $("order-list").innerHTML=`<h3>Orders this week</h3>${r.weekOrders.length?r.weekOrders.map(o=>`<div class="farm-order"><div><strong>${esc(o.code)} · ${esc(o.crop)}</strong><small>${labelDate(o.due)} · ${nfmt(o.quantity)} ${o.unit}${o.unit==="packs"?" ("+nfmt(o.quantity*o.headsPerPack)+" heads)":""} · ${statuses[o.status]}</small></div><button class="secondary-button" type="button" data-order="${esc(o.id)}">Edit</button></div>`).join(""):"<p>No orders for this week.</p>"}`;
    }catch(e){board.textContent=e.message||"Order data could not be loaded.";}
  }
  return {refresh};
}
