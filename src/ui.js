/* DOM controller for the fully local single-file prototype. */
(function(){
"use strict";
const app=document.getElementById("app"),dialog=document.getElementById("dialog"),toastEl=document.getElementById("toast");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const BLURBS={berserker:"Choose +1 damage or two Dodges for each Attack.",sentinel:"Draw or steal after taking damage.",duelist:"Recover cards from blocked Attacks.",trickster:"Take 1 damage, then swap hands. Shield can absorb the damage.",alchemist:"Exchange Heal and Whisky uses, then draw.",seer:"Predict whether your Attack will be blocked. Draw 2 cards if you’re right.",quartermaster:"Exchange hand cards and equipped gear for fresh draws."};
const heroBy=Object.fromEntries(DATA.heroes.map(c=>[c.slug,c])),gearBy=Object.fromEntries(DATA.equipment.map(c=>[c.slug,c]));
let setup={step:1,mode:"duel",hero:"berserker",gear:[...PRESETS.berserker],opponent:"random",focus:"blood_coin"},game=null,busy=false,selected=null,pending=null,epoch=0,muted=true,toastTimer=null;
try{muted=localStorage.getItem("heroDuelMuted")!=="false";}catch(e){}
const unlockKey="heroDuel.challengeVictory.v1";
let challengeCleared=false,unlockSaved=false;
try{challengeCleared=localStorage.getItem(unlockKey)==="1";unlockSaved=challengeCleared;}catch(e){}
function availableHeroes(){return DATA.heroes.filter(h=>DuelEngine.heroAvailable(h,challengeCleared));}
function recordChallengeVictory(g){
 if(!g.over||g.winner!==0||!g.challenge?.completed)return;
 challengeCleared=true;
 if(!unlockSaved){try{localStorage.setItem(unlockKey,"1");unlockSaved=true;}catch(e){}}
}
window.addEventListener("storage",event=>{
 if(event.key===unlockKey&&event.newValue==="1"){challengeCleared=true;unlockSaved=true;if(!game)renderSetup();}
});


function toast(text){toastEl.textContent=text;toastEl.classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove("visible"),2600);}
function sound(name){if(muted||!SOUNDS[name])return;const a=new Audio(SOUNDS[name]);a.volume=.22;a.play().catch(()=>{});}
let mountedGame=null, historyOpen=false, fieldObserver=null;
const rendered=new Map();
for(const [id,url] of Object.entries(ASSETS)){
 document.documentElement.style.setProperty("--art-"+id,'url("'+url+'")');
}
function illustration(id,classes=""){
 return '<span aria-hidden="true" class="illustration '+classes+'" style="--image:var(--art-'+esc(id)+')"></span>';
}
function header(inGame=false){
 return '<header class="site-head"><div class="topline"><div class="brand"><span class="crest" aria-hidden="true"></span>Hero Duel</div>'+
  (inGame?'<div id="runBadge" class="run-badge"></div><div id="turnBadge" class="turn-badge"></div>':'<div class="head-spacer"></div>')+
  '<nav class="table-tools" aria-label="Game options"><button class="tool" id="rulesBtn">Rules</button><details class="table-menu"><summary class="tool">Menu <span aria-hidden="true">⌄</span></summary><div class="menu-items">'+(inGame?'<button id="menuRulesBtn">Rules</button>':'')+'<button id="soundBtn">'+(muted?"Turn sound on":"Mute sound")+'</button><button id="htmlBtn">Download HTML</button><button id="newBtn">New game</button></div></details></nav></div></header>';
}
function wireHeader(){
 const menu=app.querySelector(".table-menu");
 const close=()=>{menu.open=false;};
 document.getElementById("rulesBtn").onclick=()=>{close();showRules();};
 const menuRules=document.getElementById("menuRulesBtn");if(menuRules)menuRules.onclick=()=>{close();showRules();};
 document.getElementById("soundBtn").onclick=()=>{
  muted=!muted;try{localStorage.setItem("heroDuelMuted",String(muted));}catch(e){}
  sound("card_draw");document.getElementById("soundBtn").textContent=muted?"Turn sound on":"Mute sound";close();
 };
 document.getElementById("newBtn").onclick=()=>{
  close();if(game&&(!game.over||game.challenge?.rewardPending)&&!confirm("Leave this duel or challenge run and build a new hero?"))return;resetToSetup();
 };
 document.getElementById("htmlBtn").onclick=()=>{close();downloadHTML();};
}
document.addEventListener("click",event=>{
 const menu=app.querySelector(".table-menu[open]");if(menu&&!menu.contains(event.target))menu.open=false;
});
document.addEventListener("keydown",event=>{
 if(event.key==="Escape"){const menu=app.querySelector(".table-menu[open]");if(menu){menu.open=false;menu.querySelector("summary").focus();}}
});
function resetToSetup(){
 epoch++;if(game)game.aborted=true;if(pending){const p=pending;pending=null;p.resolve(null);}
 if(dialog.open)dialog.close();if(fieldObserver)fieldObserver.disconnect();mountedGame=null;game=null;busy=false;selected=null;document.body.classList.remove("playing");renderSetup();
}
function heroChoice(hero){
 const locked=!DuelEngine.heroAvailable(hero,challengeCleared);
 const active=hero.slug===setup.hero;
 const classes=["hero-choice",active?"selected":"",locked?"locked":"",hero.unlock?"prize-hero":""];
 const control=locked?'disabled aria-label="'+esc(hero.name)+', locked. Win Challenge mode to unlock."':
  'data-hero="'+hero.slug+'" aria-pressed="'+active+'"';
 const description=locked?"Win the six-hero Challenge to unlock.":BLURBS[hero.slug];
 const mark=locked?'<span class="lock" aria-hidden="true"></span>':
  active?'<span class="tick" aria-hidden="true">✓</span>':'';
 return '<button class="'+classes.join(" ")+'" '+control+'>'+illustration(hero.id,'hero-art')+
  '<span class="copy"><strong>'+esc(hero.name)+'</strong><span class="blurb">'+esc(description)+'</span></span>'+mark+'</button>';
}
function modeSelector(){
 const challenge=setup.mode==="challenge";
 const duelButton='<button class="mode-btn" data-mode="duel" aria-pressed="'+!challenge+'">Single duel</button>';
 const challengeButton='<button class="mode-btn" data-mode="challenge" aria-pressed="'+challenge+'">Challenge <span>· 6 heroes</span></button>';
 const rules=challenge&&setup.step===1?'<p class="challenge-description">Keep HP, hand and gear. Between wins, heal 1 HP or draw 2 cards.</p>':'';
 return '<div class="mode-switch" role="group" aria-label="Game mode">'+duelButton+challengeButton+'</div>'+rules;
}
function heroPicker(h){
 return '<div class="setup-intro"><h1>Choose your hero</h1></div>'+modeSelector()+
  '<div class="hero-grid">'+DATA.heroes.map(heroChoice).join("")+'</div>'+
  '<section class="note-card" aria-live="polite"><div class="detail-title"><h2>'+esc(h.name)+'</h2>'+
  '<span class="start-health"><span class="heart" aria-hidden="true">♥</span> '+h.max_hp+' HP</span></div><p>'+esc(h.rules)+'</p></section>';
}
function gearChoice(item){
 const selected=setup.gear.includes(item.slug);
 const tick=selected?'<span class="tick" aria-hidden="true">✓</span>':'';
 return '<button class="gear-choice'+(selected?' selected':'')+'" data-choice="'+item.slug+'" aria-pressed="'+selected+'">'+
  illustration(item.id,'gear-art')+'<strong>'+esc(item.name)+'</strong>'+tick+'</button>';
}
function equipmentPicker(h){
 const focus=gearBy[setup.focus];
 const opponents=availableHeroes().map(hero=>'<option value="'+hero.slug+'" '+(setup.opponent===hero.slug?"selected":"")+'>'+esc(hero.name)+'</option>');
 const selector=setup.mode==="challenge"?'<span class="route-label">Six challengers</span>':
  '<label class="opponent-label">Opponent <select class="ai-select" id="opponentSelect"><option value="random">Random</option>'+opponents.join("")+'</select></label>';
 const suggested='<button class="smallbtn" id="suggestBtn"><span class="build-star" aria-hidden="true">✧</span>Suggested build</button>';
 const clear='<button class="smallbtn" id="clearBtn"><span class="build-clear" aria-hidden="true">↺</span>Clear choices</button>';
 return '<div class="gear-toolbar"><h1>Secret equipment</h1><strong>'+setup.gear.length+' / 4 selected</strong></div>'+modeSelector()+
  '<div class="hero-mini"><button class="selected-hero" id="buildHero" aria-label="'+esc(h.name)+' ability">'+illustration(h.id)+
  '<span>'+esc(h.name)+'</span></button>'+selector+'</div>'+
  '<div class="gear-grid">'+DATA.equipment.map(gearChoice).join("")+'<div class="build-tools">'+suggested+clear+'</div></div>'+
  '<div class="detail-strip" aria-live="polite">'+illustration(focus.id)+'<div><strong>'+esc(focus.name)+'</strong><p>'+esc(focus.rules)+'</p></div></div>';
}
function renderSetup(){
 const hero=heroBy[setup.hero],choosingHero=setup.step===1;
 document.body.classList.remove("playing");
 const content=choosingHero?heroPicker(hero):equipmentPicker(hero);
 const start=setup.mode==="challenge"?"Start challenge":"Start duel";
 const buttons=choosingHero?
  '<button class="btn secondary" id="quickBtn">Quick start</button><button class="btn" id="nextBtn">Choose equipment</button>':
  '<button class="btn secondary" id="backBtn">Back</button><button class="btn" id="startBtn" '+(setup.gear.length!==4?"disabled":"")+'>'+start+'</button>';
 const classes=(choosingHero?'roster':'loadout')+(setup.mode==="challenge"?' challenge':'');
 app.innerHTML=header()+'<main class="setup '+classes+'">'+content+'</main><div class="setup-footer">'+buttons+'</div>';
 wireHeader();
 app.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{setup.mode=b.dataset.mode;renderSetup();});
 if(choosingHero){
  app.querySelectorAll("[data-hero]").forEach(b=>b.onclick=()=>{
   setup.hero=b.dataset.hero;
   setup.gear=[...PRESETS[setup.hero]];
   setup.focus=setup.gear[0];
   renderSetup();
  });
  document.getElementById("nextBtn").onclick=()=>{
   setup.step=2;
   if(!setup.gear.includes(setup.focus)&&setup.gear.length)setup.focus=setup.gear[0];
   renderSetup();
   window.scrollTo(0,0);
  };
  document.getElementById("quickBtn").onclick=()=>{setup.gear=[...PRESETS[setup.hero]];startMatch();};
  return;
 }
 document.getElementById("buildHero").onclick=()=>info(hero.name,hero.rules,ASSETS[hero.id]);
 app.querySelectorAll("[data-choice]").forEach(b=>b.onclick=()=>{
  const id=b.dataset.choice;
  setup.focus=id;
  if(setup.gear.includes(id))setup.gear=setup.gear.filter(x=>x!==id);
  else if(setup.gear.length<4)setup.gear.push(id);
  else toast("Deselect one of your four items to add another.");
  renderSetup();
 });
 document.getElementById("suggestBtn").onclick=()=>{setup.gear=[...PRESETS[setup.hero]];setup.focus=setup.gear[0];renderSetup();};
 document.getElementById("clearBtn").onclick=()=>{setup.gear=[];renderSetup();};
 const select=document.getElementById("opponentSelect");
 if(select)select.onchange=e=>{setup.opponent=e.target.value;};
 document.getElementById("backBtn").onclick=()=>{setup.step=1;renderSetup();window.scrollTo(0,0);};
 document.getElementById("startBtn").onclick=startMatch;
}
function gearState(i,item){
 if(item.discarded)return "Discarded";
 if(item.equippedTo===i)return item.owner===i?"Equipped":"Borrowed";
 return item.equippedTo===null?"Reserve":"Borrowed away";
}
function equipmentFor(i){return game.items.filter(e=>e.owner===i||(e.equippedTo===i&&e.owner!==i));}
function gearSlot(i,item,available){
 if(i===1&&!item.known)return '<span class="gear-token concealed" title="Hidden equipment" aria-label="Hidden equipment"></span>';
 const def=gearBy[item.slug],state=gearState(i,item);
 const ready=available.some(a=>a.item===item.uid);
 const exchangeable=pending?.meta.multiple&&pending.options.some(o=>o.item?.uid===item.uid);
 const marked=exchangeable&&pending.marked.has(item.uid);
 const style=item.discarded?'spent':item.equippedTo===i?'worn':'reserve';
 return '<button class="gear-token '+style+(ready||exchangeable?' ready':'')+(marked?' marked':'')+'" '+(exchangeable?'aria-pressed="'+marked+'" ':'')+'data-item="'+item.uid+'" title="'+esc(def.name+' · '+state)+'" aria-label="'+esc(def.name+', '+state)+(ready?', ability available':'')+'">'+illustration(def.id)+'</button>';
}
function seat(i,actions){
 const p=game.players[i],hero=heroBy[p.hero],gear=equipmentFor(i);
 const active=game.held(i).length,ready=i===0&&actions.some(a=>a.item);
 const tags=Object.keys(p.seals).map(k=>({attack:"Attack sealed",heal:"Heal sealed",purchase:"Equip sealed"})[k]);
 if(p.whisky)tags.push("Whisky +"+p.whisky);
 if(p.axeBonus)tags.push("Axe +"+p.axeBonus);
 const hp=Math.max(0,p.hp);
 const health='<div class="vitality '+(hp<=2?'low':'')+'" aria-label="'+(i===0?'Your':'Opponent')+' health '+p.hp+' of '+p.maxHp+'"><div class="hp-number"><span class="heart" aria-hidden="true">♥</span> <strong>'+p.hp+'</strong><span>/ '+p.maxHp+' HP</span></div><div class="hp-track" aria-hidden="true">'+Array.from({length:p.maxHp},(_,k)=>'<i class="'+(k<hp?'filled':'')+'"></i>').join("")+'</div></div>';
 const armory='<div class="armory"><button class="armory-link '+(ready?'ready':'')+'" data-armory="'+i+'" aria-label="'+(i===0?'Your':'Opponent')+' armory, '+active+' equipped">Armory <small>'+active+' equipped</small></button><div class="gear-tokens">'+gear.map(e=>gearSlot(i,e,actions)).join("")+'</div></div>';
 const statuses=tags.length?'<div class="conditions" aria-label="Active effects">'+tags.map(t=>'<span>'+esc(t)+'</span>').join("")+'</div>':'';
 const count=i===1?'<span class="enemy-hand" aria-label="'+p.hand.length+' cards in hand"><i class="card-icon" aria-hidden="true"></i>'+p.hand.length+'<span class="hand-phrase"> in hand</span></span>':'';
 const heading='<div class="seat-heading"><span class="seat-label">'+(i===0?'Your hero':'Opponent')+'</span>'+count+'</div>';
 return '<button class="portrait" data-hero-info="'+p.hero+'" aria-label="'+esc(hero.name)+' ability">'+illustration(hero.id)+'</button>'+
  '<div class="identity">'+heading+'<h2>'+esc(hero.name)+'</h2></div>'+health+armory+statuses;
}
function effectLabel(a){
 const labels={powerful:"Powerful Attack",heal:"Play Heal",whisky:"Drink Whisky",convert_heal:"As Heal + draw",convert_whisky:"As Whisky + draw"};
 if(a.kind==="attack")return game.players[0].hero==="berserker"?"Attack…":"Attack · "+a.damage;
 return labels[a.kind]||a.label;
}
function challengeStrip(){
 const run=game.challenge;if(!run)return "";
 return '<span class="challenge-caption">Challenge <b>'+run.wins+' / 6</b></span><span class="challenge-route" aria-hidden="true">'+run.order.map((id,n)=>'<i class="'+(n<run.wins?'cleared':n===run.index?'current':'')+'" title="'+esc(heroBy[id].name)+'"></i>').join("")+'</span>';
}
function turnLabel(){
 if(game.over)return game.challenge?.rewardPending?"Hero defeated":game.winner===0?"Victory":"Defeat";
 return game.turn===0?"Your turn":"Opponent’s turn";
}
function mountTable(){
 mountedGame=game;historyOpen=false;rendered.clear();if(fieldObserver)fieldObserver.disconnect();
 app.innerHTML=header(true)+'<main class="duel-table"><div class="arena-field"><section class="seat enemy-seat" id="enemySeat" aria-label="Opponent hero"></section>'+
  '<div class="table-strip" id="tableStrip" aria-label="Shared deck and last play"></div>'+
  '<section class="chronicle" aria-label="Battle chronicle"><div class="record-head"><h2 id="recordTitle">Battle chronicle</h2><button class="text-button" id="historyBtn">History</button></div>'+
  '<div id="recordList" class="record-scroll" tabindex="0" aria-label="Recent plays"></div>'+
  '<div id="responseArea" class="response-scroll" aria-labelledby="responseTitle" hidden></div></section></div>'+
  '<section class="command-deck" aria-label="Your hero and hand"><div class="seat own-seat" id="ownSeat"></div><div class="hand-zone"><div class="hand-heading"><h2>Your hand <span id="handCount"></span></h2><span id="handHint"></span><span id="heroAction"></span></div>'+
  '<div class="hand" id="hand" tabindex="0" aria-label="Cards in your hand"></div></div>'+
  '<div class="action-panel"><div class="selected-copy" id="selectedCopy"></div><div class="action-buttons" id="actionButtons"></div></div></section></main>'+
  '<div class="sr-only" id="narration" role="log" aria-live="polite" aria-relevant="additions" aria-label="Battle events"></div>';
 wireHeader();
 const field=app.querySelector(".arena-field");
 const sizeSheet=()=>{
  const rect=field.getBoundingClientRect();document.body.style.setProperty("--sheet-top",rect.top+"px");document.body.style.setProperty("--sheet-room",Math.max(0,rect.height)+"px");
 };
 sizeSheet();
 if(typeof ResizeObserver!=="undefined"){fieldObserver=new ResizeObserver(()=>{sizeSheet();updateHandHint();});fieldObserver.observe(field);}
}
function part(id,markup){
 if(rendered.get(id)===markup)return;
 const el=document.getElementById(id),focus=el.contains(document.activeElement)?document.activeElement:null;
 const key=focus?.id||Object.entries(focus?.dataset||{})[0];
 rendered.set(id,markup);el.innerHTML=markup;
 if(key){
  const next=typeof key==="string"?document.getElementById(key):[...el.querySelectorAll("button")].find(b=>b.dataset[key[0]]===key[1]);
  if(next&&el.contains(next)&&!next.disabled)next.focus({preventScroll:true});
 }
}
function stripMarkup(){
 const last=game.lastPlay;
 const lastCard=last?'<button class="last-play" data-last="1" title="Inspect last play">'+illustration(last.art,'last-art')+'<span><small>Last played · '+(last.actor===0?'you':'opponent')+'</small><strong>'+esc(last.title)+'</strong></span></button>':
  '<div class="last-play waiting"><span class="back-mini" aria-hidden="true"></span><span><small>Last played</small><strong>Opening draw</strong></span></div>';
 return '<div class="pile-count"><i class="card-icon" aria-hidden="true"></i><span>Deck <b>'+game.deck.length+'</b></span></div><div class="pile-count"><span>Discard <b>'+game.discard.length+'</b></span></div>'+lastCard;
}
function chronicleGroups(log){
 const groups=[];let group;
 for(const entry of log){
  if(!group||entry.action||entry.phase||entry.turn!==group.turn){
   const a=entry.action;
   group={turn:entry.turn,side:entry.side,actor:a?.actor,title:a?.title||(entry.phase==="encounter"?"Between duels":entry.phase==="end"?"End of turn":entry.turn===0?"Opening hands":entry.side===0?"Your turn":"Opponent’s turn"),art:a?.art,play:!!a,phase:entry.phase,lines:[],all:[]};
   groups.push(group);
  }
  group.all.push(entry.text);
  if((!entry.action||entry.action.showLead)&&entry.phase!=="turn")group.lines.push({text:entry.action?.summary||entry.text,tone:entry.tone});
 }
 return groups;
}
function entryMarkup(group){
 const actor=group.play?(group.actor===0?"You":"Opponent"):"";
 const source=group.art||(group.turn===0?"griffin":heroBy[game.players[group.side].hero].id);
 const body=group.lines.length?group.lines.map(l=>'<span class="'+(l.tone||'')+'">'+esc(l.text)+'</span>').join(" ") :'<span>'+esc(group.all[0]||'')+'</span>';
 return '<article class="record-entry '+(group.actor===1?'enemy-entry':'')+'">'+illustration(source,'entry-art')+'<div class="entry-copy"><div class="entry-title"><strong>'+esc(group.title)+'</strong>'+(actor?'<small>'+actor+'</small>':'')+'</div><p>'+body+'</p></div></article>';
}
function selectedCard(){
 if(!selected||busy||pending||game.over||game.turn!==0||historyOpen)return null;
 const card=game.players[0].hand.find(c=>c.uid===selected);
 return card?game.defs[card.type]:null;
}
function previewCard(def){
 return '<article class="preview-card">'+illustration(def.id,'preview-art')+
  '<div><div class="preview-kind">'+esc(def.category)+'</div><h3>'+esc(def.name)+'</h3><p>'+esc(def.rules)+'</p></div></article>';
}
function openingArt(){
 const run=game.challenge;
 const title=run?"Duel "+(run.index+1)+" of "+run.order.length:"Single duel";
 const hero=i=>esc(heroBy[game.players[i].hero].name);
 return '<div class="matchup"><div class="matchup-title"><small>'+title+'</small><strong>'+hero(0)+
  '<em>vs</em>'+hero(1)+'</strong></div></div>';
}
function historyMarkup(){
 const turns=[];for(const entry of game.log){
  let group=turns[turns.length-1];if(!group||group.turn!==entry.turn){group={turn:entry.turn,side:entry.side,lines:[]};turns.push(group);}
  group.lines.push(entry);
 }
 return turns.reverse().map(g=>'<section class="history-turn"><h3>'+(g.turn?'Turn '+g.turn+' · '+(g.side===0?'You':'Opponent'):'Opening hands')+'</h3><ul>'+g.lines.map(l=>'<li class="'+(l.tone||'')+'">'+esc(l.text)+'</li>').join("")+'</ul></section>').join("");
}
function gearPrompt(key){
 if(key==="equip")return "Equip one item";
 if(key==="target_equipment")return "Disarm one item";
 if(key==="return_equipment")return "Return an equipped item";
 return "";
}
function gearOptions(options){
 return '<div class="gear-picks">'+options.map(({item},n)=>{
  const def=gearBy[item.slug];
  return '<div class="choice-pair"><button class="response-option" data-option="'+n+'" aria-label="'+esc(def.name+' '+def.rules)+'">'+
    illustration(def.id)+'<span>'+esc(def.name)+'</span></button>'+
    '<button class="inspect-item" data-inspect="'+n+'" aria-label="Inspect '+esc(def.name)+'">ⓘ</button></div>';
 }).join("")+'</div>';
}
function responseMarkup(){
 const {meta,options,key}=pending;
 if(gearPrompt(key))return gearOptions(options);
 const subtitle=key==="counter"?"":key==="dodge"&&meta.attack?meta.damage+" damage · "+meta.needed+" Dodge"+(meta.needed===1?"":"s")+" needed.":meta.subtitle;
 const current=game.log.findLast(l=>l.action&&l.turn===game.turnNo);
 const context=meta.context||((!["exchange","berserker"].includes(key)&&current)?(current.action.actor===0?'Your play':'Opponent’s play')+' · '+current.action.title:'Turn '+game.turnNo);
 return '<div class="response-lead"><small>'+esc(context)+'</small><h3 id="responseTitle">'+esc(meta.title||"Choose a response")+'</h3>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'</div>'+
  '<div class="response-options '+(meta.multiple?"card-picks":key==="berserker"?"attack-options":"")+'">'+options.map((o,n)=>{
   const art=o.art||(o.card?'shared_'+o.card.type:o.item?gearBy[o.item.slug].id:null);
   const desc=meta.multiple?(o.item?"Equipped":"Hand"):o.detail||(o.item?gearBy[o.item.slug].rules:"");
   const chosen=meta.multiple&&pending.marked.has(o.id);
   const pressed=meta.multiple?' aria-pressed="'+chosen+'"':"";
   return '<button class="response-option'+(chosen?' marked':'')+'" '+pressed+' data-option="'+n+'">' +(art?illustration(art):'')+'<span>'+esc(o.label)+(desc?'<small>'+esc(desc)+'</small>':'')+'</span></button>';
  }).join("")+'</div>';
}
let recordVersion="";
function renderRecord(){
 const showingChoice=!!pending&&!historyOpen;
 const preview=selectedCard();
 const gearTitle=showingChoice?gearPrompt(pending.key):"";
 const record=document.getElementById("recordList");
 const panel=record.closest(".chronicle");
 panel.classList.toggle("has-choice",showingChoice);
 panel.classList.toggle("card-selection",showingChoice&&(Boolean(gearTitle)||pending.meta.multiple||pending.key==="berserker"));
 record.setAttribute("aria-label",historyOpen?"Turn-by-turn battle history":preview?"Card details and recent plays":"Recent plays");
 document.getElementById("responseArea").hidden=!showingChoice;
 document.getElementById("responseArea").setAttribute("aria-labelledby",gearTitle?"recordTitle":"responseTitle");
 part("recordTitle",historyOpen?"Battle history":showingChoice?gearTitle||"Your decision":preview?"Card preview":"Battle chronicle");
 part("historyBtn",historyOpen?(pending?"Back to choice":selected?"Back to card":"Recent plays"):"History");
 if(showingChoice)part("responseArea",responseMarkup());
 const version=game.log.length+"/"+historyOpen+"/"+(preview?.slug||"");
 if(recordVersion===version)return;
 recordVersion=version;
 record.scrollTop=0;
 record.classList.toggle("previewing",!!preview);
 record.classList.remove("opening");
 if(historyOpen){part("recordList",historyMarkup());return;}
 const groups=chronicleGroups(game.log);
 const plays=groups.filter(g=>g.play||g.phase==="encounter");
 // Routine turn draws remain in History. The last opposing play stays in view when control returns.
 const visible=(plays.length?plays:groups.slice(-1)).slice(-18).reverse();
 const opening=!preview&&(!plays.length||plays.at(-1).phase==="encounter");
 record.classList.toggle("opening",opening);
 const lead=preview?previewCard(preview):opening?openingArt():"";
 part("recordList",lead+visible.map(entryMarkup).join(""));
}
function handMarkup(mine){
 if(!mine.hand.length)return '<div class="empty-hand"><span class="empty-card" aria-hidden="true"></span><div><strong>Your hand is empty</strong><small>'+(game.over?'Duel complete.':'Draw two at the start of your next turn.')+'</small></div></div>';
 return mine.hand.map(card=>{
  const def=game.defs[card.type],eligible=pending?.options.some(o=>o.card?.uid===card.uid);
  const marked=pending?.meta.multiple?pending.marked.has(card.uid):selected===card.uid;
  return '<button class="hand-card '+def.category+(marked?' selected':'')+(eligible?' eligible':'')+'" data-card="'+card.uid+'" aria-pressed="'+marked+'" aria-label="'+esc(def.name+(eligible?', response available':''))+'">'+illustration("shared_"+card.type,'hand-art')+
   '<span class="card-caption"><small>'+esc(def.category)+'</small><strong>'+esc(def.name)+'</strong></span></button>';
 }).join("");
}
function cardInfoButton(def){
 return '<button class="card-details" data-info-card="'+esc(def.slug)+'" aria-label="Read '+esc(def.name)+' rules">'+esc(def.name)+' <span aria-hidden="true">ⓘ</span></button>';
}
function updateHandHint(){
 const hand=document.getElementById("hand");if(!game||!hand)return;
 const p=game.players[0];let hint="";
 if(pending?.meta.multiple)hint=pending.marked.size+" selected";
 else if(pending&&pending.options.some(o=>o.card&&p.hand.some(c=>c.uid===o.card.uid)))hint="Outlined cards can respond";
 else if(hand.scrollWidth>hand.clientWidth+2)hint="Swipe for more cards";
 else if(!pending&&!game.over&&game.turn===0&&!game.seal(0,"attack"))hint=p.attacks?"Normal Attack used":"Attack available";
 const card=p.hand.find(c=>c.uid===selected);
 const showDetails=card&&!pending&&!busy&&game.turn===0&&!game.over;
 part("handHint",showDetails?cardInfoButton(game.defs[card.type]):hint);
}
function renderGame(){
 if(!game||game.players.length<2)return;
 document.body.classList.add("playing");
 if(mountedGame!==game){recordVersion="";mountTable();}
 const mine=game.players[0],actions=game.actions(0);
 const c=mine.hand.find(card=>card.uid===selected);if(!c)selected=null;
 const available=busy||pending?[]:actions;
 part("runBadge",game.challenge?challengeStrip():'<span class="duel-caption">Single duel</span>');
 const badge=document.getElementById("turnBadge");badge.classList.toggle("hostile",game.turn===1);
 part("turnBadge",'<i aria-hidden="true"></i><strong>'+turnLabel()+'</strong><small>Turn '+game.turnNo+'</small>');
 part("enemySeat",seat(1,[]));part("ownSeat",seat(0,available));part("tableStrip",stripMarkup());renderRecord();
 part("handCount",String(mine.hand.length));part("hand",handMarkup(mine));
 const hand=document.getElementById("hand");hand.classList.toggle("empty",!mine.hand.length);hand.classList.toggle("short-hand",mine.hand.length>0&&mine.hand.length<=3);
 updateHandHint();
 const allowed=!busy&&!pending&&!game.over&&game.turn===0;
 const printed=c?game.defs[c.type]:null;
 let hint="";
 if(pending)hint=pending.meta.title||"Choose a response.";
 else if(game.over)hint=game.challenge?.rewardPending?"Choose a recovery for the next duel.":"The duel has ended.";
 else if(game.turn===1)hint="Waiting for the opponent.";
 else if(allowed){
  if(!actions.length)hint="End your turn when you’re ready.";
  else if(!mine.hand.length)hint="Use an ability or end your turn.";
  else if(mine.attacks||game.seal(0,"attack"))hint="Choose a tactic or an ability.";
  else hint="Select a card to play it or attack.";
 }
 const copy=printed&&allowed?cardInfoButton(printed)+'<p>'+esc(printed.rules)+'</p>':'<p class="action-hint">'+hint+'</p>';
 part("selectedCopy",copy);
 const buttons=[];
 if(pending?.meta.multiple){
  const n=pending.marked.size;
  buttons.push('<button class="btn secondary" data-exchange="cancel">Cancel</button>',
   '<button class="btn teal" data-exchange="confirm" '+(n?'':'disabled')+'>Discard '+n+' · Draw '+n+'</button>');
 }else if(game.over){
  if(game.challenge?.rewardPending){buttons.push('<button class="btn secondary" data-table="leave">Leave run</button>','<button class="btn" data-table="result">Choose recovery</button>');}
  else buttons.push('<button class="btn secondary" data-table="leave">Change build</button>','<button class="btn" data-table="rematch">'+(game.challenge?'Retry challenge':'Rematch')+'</button>');
 }else{
  if(c&&allowed){
   const plays=actions.filter(a=>a.uid===c.uid).sort((a,b)=>Number(a.kind==="attack")-Number(b.kind==="attack"));
   for(const a of plays)buttons.push('<button class="btn '+(a.kind==="attack"?'attack-btn':'teal')+'" data-action="'+esc(a.kind)+'" data-uid="'+a.uid+'">'+esc(effectLabel(a))+'</button>');
  }
  buttons.push('<button class="btn end-btn" id="endTurnBtn" data-table="end" '+(allowed?'':'disabled')+'>End turn</button>');
 }
 const ability=allowed&&actions.find(a=>["exchange","trickster"].includes(a.kind));
 let heroAction="";
 if(ability){
  const trigger=ability.kind==="trickster"?'data-table="swap"':'data-ability="'+ability.kind+'"';
  heroAction='<button class="text-button" '+trigger+'>'+esc(ability.label)+'</button>';
 }
 part("heroAction",heroAction);
 part("actionButtons",buttons.join(""));
 const panel=document.getElementById("actionButtons").closest(".action-panel");
 panel.classList.toggle("has-card",Boolean(c&&allowed));
 panel.classList.toggle("responding",Boolean(pending&&!pending.meta.multiple));
}
function resolveOption(n){
 const choice=pending?.options[n];if(!choice)return;
 if(pending.meta.multiple){
  historyOpen=false;
  if(pending.marked.has(choice.id))pending.marked.delete(choice.id);else pending.marked.add(choice.id);
  renderGame();return;
 }
 finishChoice(choice.id);
}
function finishChoice(value){
 const {resolve}=pending;pending=null;historyOpen=false;renderGame();resolve(value);
}
function showArmory(i){
 const gear=equipmentFor(i),title=i===0?'Your armory':'Opponent’s armory';
 openInfo('<h2>'+title+'</h2><div class="armory-list">'+gear.map(item=>{
  if(i===1&&!item.known)return '<div class="armory-row hidden-row"><span class="gear-token concealed"></span><span>Hidden equipment</span></div>';
  const d=gearBy[item.slug];return '<button class="armory-row" data-item="'+item.uid+'">'+illustration(d.id)+'<span><strong>'+esc(d.name)+'</strong><small>'+gearState(i,item)+'</small></span></button>';
 }).join("")+'</div>');
 dialog.querySelectorAll('[data-item]').forEach(b=>b.onclick=()=>showEquipment(b.dataset.item,i));
}
app.addEventListener("click",event=>{
 const b=event.target.closest("button");if(!game||!b||!app.contains(b)||b.disabled)return;
 const d=b.dataset;
 if(b.id==="historyBtn"){
  historyOpen=!historyOpen;renderRecord();document.getElementById("recordList").scrollTop=0;return;
 }
 if(d.exchange&&pending?.meta.multiple){
  if(d.exchange==="cancel"||pending.marked.size)finishChoice(d.exchange==="cancel"?[]:[...pending.marked]);
  return;
 }
 if(d.ability){perform({kind:d.ability});return;}
 if(d.inspect!==undefined){
  const item=pending?.options[Number(d.inspect)]?.item;
  if(item)showEquipment(item.uid,pending.key==="target_equipment"?1:0);
  return;
 }
 if(d.option!==undefined){resolveOption(Number(d.option));return;}
 if(d.card){
  const matches=pending?.options.filter(o=>o.card?.uid===d.card)||[];
  if(matches.length===1){resolveOption(pending.options.indexOf(matches[0]));return;}
  if(matches.length>1){historyOpen=false;renderRecord();app.querySelector('[data-option="'+pending.options.indexOf(matches[0])+'"]')?.focus();return;}
  if(pending||busy||game.over||game.turn!==0)return;
  historyOpen=false;
  selected=selected===d.card?null:d.card;renderGame();return;
 }
 if(d.action){perform({kind:d.action,uid:d.uid});return;}
 if(d.heroInfo){const h=heroBy[d.heroInfo];info(h.name,h.rules,ASSETS[h.id]);return;}
 if(d.armory!==undefined){showArmory(Number(d.armory));return;}
 if(d.item){
  const index=pending?.meta.multiple?pending.options.findIndex(o=>o.item?.uid===d.item):-1;
  if(index>=0)resolveOption(index);else showEquipment(d.item,b.closest(".enemy-seat")?1:0);
  return;
 }
 if(d.infoCard){const c=game.defs[d.infoCard];info(c.name,c.rules,ASSETS["shared_"+d.infoCard]);return;}
 if(d.last){
  const last=game.lastPlay;if(!last)return;
  const def=DATA.equipment.find(item=>item.id===last.art)??game.defs[last.type];
  const actual=last.mode==="attack"?'This play attacked for '+last.damage+' damage and required '+last.needed+' Dodge'+(last.needed===1?'':'s')+'. ': '';
  info(last.title,actual+def.rules,ASSETS[last.art]);return;
 }
 if(d.table==="end"){selected=null;historyOpen=false;withBusy(g=>g.endTurn(0));return;}
 if(d.table==="swap"){
  if(game.players[0].hp===1&&!game.has(0,"shield")&&!confirm("Take 1 damage? You need emergency healing to survive before swapping hands."))return;
  perform({kind:"trickster"});return;
 }
 if(d.table==="leave"){if(game.challenge?.rewardPending&&!confirm("Leave this challenge run?"))return;resetToSetup();return;}
 if(d.table==="result"){resultDialog();return;}
 if(d.table==="rematch")startMatch();
});
async function withBusy(fn){
 if(busy||pending||!game)return;
 const g=game,myEpoch=epoch;busy=true;renderGame();
 try{await fn(g);if(g!==game||myEpoch!==epoch)return;if(!g.over&&g.players[g.turn].ai)await g.runAI();}
 catch(e){if(e.message!=="ABORTED"){console.error(e);toast("That move could not finish: "+e.message);}}
 finally{if(g===game&&myEpoch===epoch){busy=false;renderGame();if(g.over)resultDialog();}}
}
function perform(a){return withBusy(g=>g.act(0,a));}
function promptHuman(i,key,options,meta){
 return new Promise(resolve=>{
  if(game?.aborted){resolve(null);return;}
  if(dialog.open)dialog.close();
  historyOpen=false;pending={key,options,meta,resolve,marked:meta.multiple?new Set():null};renderGame();
  const response=document.getElementById("responseArea");response.scrollTop=0;
  response.querySelector("button")?.focus({preventScroll:true});
 });
}
function openInfo(content){
 dialog.innerHTML=content;
 // Keep the first focus target next to the title so phones open on the recap.
 const title=dialog.querySelector("h2"),bar=document.createElement("header");
 title.id="infoTitle";dialog.setAttribute("aria-labelledby",title.id);
 bar.className="sheet-heading";
 title.before(bar);bar.append(title);
 const close=document.createElement("button");
 close.className="btn secondary modal-close";close.id="closeInfo";close.textContent="Close";
 close.onclick=()=>dialog.close();bar.append(close);
 if(!dialog.open)dialog.showModal();
 else close.focus({preventScroll:true});
 dialog.scrollTop=0;
}
function info(name,rules,src){openInfo('<h2>'+esc(name)+'</h2>'+(src?'<img class="modal-art" src="'+src+'" alt="'+esc(name)+'">':"")+'<p>'+esc(rules)+'</p>');}
function showEquipment(uid,viewer=0){
 const e=game.items.find(x=>x.uid===uid);if(!e||(e.owner===1&&!e.known))return;const d=gearBy[e.slug];
 const available=!busy&&game.turn===0&&e.equippedTo===0?game.actions(0).filter(a=>a.item===uid):[];
 const canUseShield=game.has(0,"shield");
 const labels={coin:canUseShield?"Draw 2 cards / Shield or 1 HP":"Pay 1 HP / draw 2",axe:canUseShield?"Boost next Attack / Shield or 1 HP":"Pay 1 HP / boost next Attack",twin:"Make an extra Attack / 2 cards",star:"Throw Ninja Star / 1 card"};
 const buttons=available.map((a,n)=>'<button class="btn" data-gear-action="'+n+'">'+esc(labels[a.kind])+'</button>').join(" ");
 openInfo('<h2>'+esc(d.name)+'</h2><img class="modal-art" src="'+ASSETS[d.id]+'" alt=""><p>'+esc(d.rules)+'</p><p class="muted">'+esc(gearState(viewer,e))+'</p>'+buttons);
 dialog.querySelectorAll("[data-gear-action]").forEach(b=>b.onclick=()=>{dialog.close();perform(available[Number(b.dataset.gearAction)]);});
}
function showRules(){
 const refs=(items)=>items.map(c=>'<div class="reference"><strong>'+esc(c.name)+'</strong><p>'+esc(c.rules)+'</p></div>').join("");
 openInfo('<div class="rules"><h2>How to play</h2><p><strong>Win by reducing the opponent to 0 HP</strong> when they cannot rescue themselves.</p><h3>Challenge mode</h3><p>Beat all six challengers to unlock the Quartermaster for future games in this browser. Your hero, current HP, hand and equipment carry between duels. After each of the first five wins, choose to heal 1 HP or draw 2 cards. Each new opponent starts fresh. Temporary seals and attack bonuses clear between duels. The player starts each new duel and receives the normal turn draw. A defeat ends the run.</p><h3>Build your hero</h3><p>Choose one hero and four different equipment cards. Your hero is revealed immediately. Equipment stays hidden until a Purchase equips it.</p><h3>Your turn</h3><p>Draw two cards. Use any number of tactics and available abilities. Make one normal Attack: any hand card can become a basic 1-damage Attack. End your turn and discard down to five cards.</p><h3>Responding</h3><p>Dodge stops an Attack. Powerful Attack requires two Dodges; a partial defence does not reduce damage. Counter cancels a tactic, including another Counter. Hero and equipment abilities cannot be Countered.</p><h3>Healing and Whisky</h3><p>Heal restores HP during your turn, or at 0 HP and below on either turn. Whisky boosts all your Attacks for the current turn, or rescues you in an emergency. Multiple Whisky bonuses stack. Heal Seal blocks Heal use, while Whisky can still rescue you.</p><h3>Equipment</h3><p>Each Purchase equips one of your remaining prepared items. There is no Purchase play limit. Disarm returns an equipped item to its owner&#39;s reserve unless the opponent discards a Dodge or Powerful Dodge. Borrow returns one of your equipped items to its owner&#39;s reserve and makes an extra basic Attack. A thrown Ninja Star is spent for the duel or Challenge run.</p><h3>Timing</h3><p>Seals expire at the end of the affected player&#39;s next turn. Shield can prevent an event dealing exactly 1 damage. Blood Coin and Blood Axe resolve their benefits when Shield covers the payment. The direct HP loss from reversing Blood Curse bypasses Shield. Sentinel reacts to damage actually dealt, before emergency healing. Trickster swaps hands after resolving damage and emergency healing if they survive, including when Shield prevents the damage.</p><details><summary>Hero abilities</summary>'+refs(DATA.heroes)+'</details><details><summary>'+DATA.equipment.length+' equipment cards</summary>'+refs(DATA.equipment)+'</details><details><summary>Shared deck / 60 cards</summary>'+refs(DATA.shared_deck)+'</details><p class="tiny-note">Prototype v1 / local AI opponent / no accounts or network required in the downloaded HTML.</p></div>');
}
async function startMatch(){
 if(setup.gear.length!==4||!DuelEngine.heroAvailable(heroBy[setup.hero],challengeCleared))return;
 epoch++;const myEpoch=epoch;if(game)game.aborted=true;
 if(pending){pending.resolve(null);pending=null;}if(dialog.open)dialog.close();
 busy=true;selected=null;
 const pool=availableHeroes();
 const opponent=pool.some(h=>h.slug===setup.opponent)?setup.opponent:pool[Math.floor(Math.random()*pool.length)].slug;
 const aiGear=[...PRESETS[opponent]];
 const g=new DuelEngine.Game(DATA,{aiDelay:1150,challengeCleared,onChange:event=>{
  if(game!==g)return;
  if(event.kind==="over")recordChallengeVictory(g);
  const cue={attack:"attack",dodge:"dodge",counter:"counter",equip:"equip",draw:"card_draw",unequip:"disarm",over:"victory"}[event.kind];
  if(cue)sound(cue);renderGame();
  if(event.kind==="log"){
   const live=document.getElementById("narration");
   if(live){const line=document.createElement("span");line.textContent=event.text;live.append(line);if(live.children.length>24)live.firstElementChild.remove();}
  }
 }});
 game=g;g.humanChoose=promptHuman;
 try{if(setup.mode==="challenge")await g.setupChallenge(setup.hero,[...setup.gear],DATA.challenge_opponents,PRESETS,[false,true]);else await g.setup(setup.hero,[...setup.gear],opponent,aiGear,[false,true]);}
 catch(e){if(e.message!=="ABORTED"){console.error(e);toast("Could not start: "+e.message);}}
 finally{if(game===g&&myEpoch===epoch){busy=false;renderGame();}}
}
function resultDialog(){
 if(pending||!game?.over)return;
 const run=game.challenge;
 const finalPlay=chronicleGroups(game.log).filter(group=>group.play).at(-1);
 const recap=finalPlay?'<div class="result-recap">'+entryMarkup(finalPlay)+'</div>':'';
 if(run?.rewardPending){
  const p=game.players[0],next=heroBy[run.order[run.index+1]];
  const heal=p.hp>=p.maxHp?"Already at full HP":Math.min(p.maxHp,p.hp+1)+" / "+p.maxHp+" HP";
  const reward=(id,art,label,outcome)=>'<button class="recovery-choice" id="'+id+'">'+illustration(art)+
   '<strong>'+label+'</strong><small>'+esc(outcome)+'</small></button>';
  openInfo('<div class="result recovery"><h2>'+esc(heroBy[game.players[1].hero].name)+' defeated</h2>'+
   '<div class="next-foe">'+illustration(next.id)+'<div><small>Next opponent · Duel '+(run.index+2)+' of 6</small><strong>'+esc(next.name)+'</strong></div></div>'+
   '<div class="recovery-options" role="group" aria-label="Choose one recovery">'+
    reward("healReward","shared_heal","Heal 1 HP",heal)+reward("drawReward","shared_resupply","Draw 2 cards",(p.hand.length+2)+" cards in hand")+
   '</div><p class="tiny-note">Keep your hand, HP and gear. Your normal draw of two cards follows this bonus.</p>'+recap+'</div>');
  document.getElementById("healReward").onclick=()=>{dialog.close();withBusy(g=>g.advanceChallenge("heal"));};
  document.getElementById("drawReward").onclick=()=>{dialog.close();withBusy(g=>g.advanceChallenge("draw"));};
  return;
 }
 if(run){
  const prize=run.completed?'<div class="unlock-prize">'+illustration(heroBy.quartermaster.id)+'<div><strong>Quartermaster unlocked</strong><p>'+(unlockSaved?'Available in Single duel and Challenge.':'Available for this session. This browser could not save the unlock.')+'</p></div></div>':'';
  const buildReward=run.completed?'<button class="btn" id="buildReward">Build Quartermaster</button>':'';
  openInfo('<div class="result"><div class="eyebrow">'+(run.completed?'Challenge victory':'Challenge ended')+'</div><h2>'+(run.completed?'All six defeated':'Run ended')+'</h2>'+recap+'<p>'+run.wins+' of 6 heroes defeated.</p>'+prize+'<div class="challenge-finish-route">'+challengeStrip()+'</div><p class="muted">'+game.turnNo+' turns / '+game.moves+' actions / '+Math.max(0,game.players[0].hp)+' HP remaining</p><div class="result-buttons"><button class="btn secondary" id="changeResult">Change build</button><button class="btn secondary" id="againResult">New challenge</button>'+buildReward+'</div></div>');
  document.getElementById("changeResult").onclick=()=>{dialog.close();resetToSetup();};
  document.getElementById("againResult").onclick=()=>{dialog.close();startMatch();};
  if(run.completed)document.getElementById("buildReward").onclick=()=>{
   setup.hero="quartermaster";setup.gear=[...PRESETS.quartermaster];setup.step=2;setup.focus=setup.gear[0];resetToSetup();
  };
  return;
 }
 openInfo('<div class="result"><div class="eyebrow">Duel complete</div><h2>'+(game.winner===0?"Victory":"Defeat")+'</h2>'+recap+'<p>'+esc(heroBy[game.players[game.winner].hero].name)+' wins the duel.</p><p class="muted">'+game.turnNo+' turns / '+game.moves+' actions</p><div class="result-buttons"><button class="btn secondary" id="changeResult">Change build</button><button class="btn" id="againResult">Rematch</button></div></div>');
 document.getElementById("changeResult").onclick=()=>{dialog.close();resetToSetup();};
 document.getElementById("againResult").onclick=()=>{dialog.close();startMatch();};
}
function downloadHTML(){
 const style=document.getElementById("game-style").textContent;
 const scripts=["game-data","game-engine","game-ui"].map(id=>'<scr'+'ipt id="'+id+'">'+document.getElementById(id).textContent+'</scr'+'ipt>').join("");
 const source='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0c191f"><title>Hero Duel - Playable Demo</title><style id="game-style">'+style+'</style></head><body><div id="app"></div><dialog id="dialog"></dialog><div id="toast" class="toast" role="status"></div>'+scripts+'</body></html>';
 const url=URL.createObjectURL(new Blob([source],{type:"text/html;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="hero_duel_demo.html";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast("Standalone HTML downloaded.");
}
renderSetup();
})();

