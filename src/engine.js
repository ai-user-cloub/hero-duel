/* Original shared-deck duel prototype engine. No network or DOM dependencies. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.DuelEngine=factory();})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
function seeded(seed){let a=seed>>>0;return function(){a+=0x6D2B79F5;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function heroAvailable(hero,challengeCleared){
 return Boolean(hero&&(!hero.unlock||(hero.unlock==="challenge"&&challengeCleared)));
}
class Game{
 constructor(data,opts={}){
  this.data=data;this.defs=Object.fromEntries(data.shared_deck.map(c=>[c.slug,c]));this.gearDefs=Object.fromEntries(data.equipment.map(c=>[c.slug,c]));this.heroDefs=Object.fromEntries(data.heroes.map(c=>[c.slug,c]));
  this.challengeCleared=opts.challengeCleared===true;
  this.rng=opts.rng||Math.random;this.decide=opts.decide||null;this.onChange=opts.onChange||(()=>{});this.aiDelay=opts.aiDelay||0;
  this.players=[];this.items=[];this.deck=[];this.discard=[];this.limbo=[];this.log=[];this.turn=0;this.turnNo=0;this.over=false;this.winner=null;this.aborted=false;this.cardSeq=0;this.moves=0;this.lastPlay=null;this.challenge=null;
 }
 shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(this.rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
 emit(kind="state",extra={}){this.onChange({kind,...extra},this);}
 note(text,meta={}){
  this.log.push({text,turn:this.turnNo,side:this.turn,...meta});this.emit("log",{text});
 }
 actionNote(i,title,art,text,showLead=true,summary=null){
  this.note(text,{action:{actor:i,title,art,showLead,summary}});
 }
 cardPlay(i,card,mode,title,text,{reaction=false,showLead=true,summary=null,art="shared_"+card.type,...details}={}){
  this.lastPlay={actor:i,type:card.type,mode,title,art,...details};
  if(reaction)this.note(text);
  else this.actionNote(i,title,art,text,showLead,summary);
 }
 name(i){return this.players[i].name;}
 other(i){return 1-i;}
 alive(){if(this.aborted)throw new Error("ABORTED");return !this.over;}
 held(i,slug){return this.items.filter(e=>e.equippedTo===i&&(!slug||e.slug===slug));}
 has(i,slug){return this.held(i,slug).length>0;}
 reserves(i){return this.items.filter(e=>e.owner===i&&e.equippedTo===null&&!e.discarded);}
 used(e,key){return e.flags[key]===this.turnNo;}
 mark(e,key){e.flags[key]=this.turnNo;}
 seal(i,key){return !!this.players[i].seals[key];}
 value(i,c){
  const p=this.players[i];const need=this.reserves(i).length>0;
  let v={dodge:6,powerful_dodge:9,heal:p.hp<=3?11:5,whisky:p.hp<=2?8:5,powerful_attack:7,purchase:need?9:1,resupply:6,disrupt:3,disarm:4,counter:this.has(i,"counter_charm")?11:7,blood_curse:5,attack_seal:5,heal_seal:4,borrow:4,purchase_seal:4}[c.type]||3;
  if(p.hero==="alchemist"&&(c.type==="heal"||c.type==="whisky"))v+=2;
  return v;
 }
 gearValue(i,e){
  let v={blood_coin:9,blood_axe:7,twin_blades:8,ninja_star:7,piercing_spear:7,buckler:8,padded_armour:6,mirror_shield:7,scouts_lens:10,scholars_tome:7,merchants_seal:7,whisky_flask:6,healing_charm:6,counter_charm:10,shield:5}[e.slug]||5;
  if(e.slug==="merchants_seal")v+=Math.max(0,this.reserves(i).length-1);
  if(this.players[i].hero==="alchemist"&&["whisky_flask","healing_charm"].includes(e.slug))v+=3;
  return v;
 }
 async choose(i,key,options,meta={}){
  if(!this.alive()||!options.length)return null;
  this.emit("decision",{player:i,key});
  let result;
  if(this.decide)result=await this.decide(i,key,options,meta,this);
  else if(this.players[i].ai)result=this.aiChoose(i,key,options,meta);
  else result=await this.humanChoose(i,key,options,meta);
  if(this.aborted)throw new Error("ABORTED");
  if(meta.multiple){
   if(!Array.isArray(result))throw new Error("Choose a list of cards to exchange");
   const chosen=new Set(result);
   if(chosen.size!==result.length||result.some(id=>!options.some(o=>o.id===id)))throw new Error("Invalid exchange selection");
   return options.filter(o=>chosen.has(o.id));
  }
  const id=typeof result==="object"&&result?result.id:result;
  return options.find(o=>o.id===id)||options[0];
 }
 async humanChoose(){throw new Error("No human decision handler configured");}
 aiChoose(i,key,options,meta){
  const p=this.players[i],opp=this.players[1-i];
  const pick=(id)=>options.find(o=>o.id===id)||options[0];
  if(key==="counter"){
   const use=options.find(o=>o.counter);if(!use)return pick("pass");
   let yes=meta.type==="counter"||this.has(i,"counter_charm")||["blood_curse","attack_seal","disarm","borrow"].includes(meta.type)||p.hp<=2;
   if(meta.type==="purchase"&&opp.hand.length>4&&p.hand.filter(c=>c.type==="counter").length===1&&!this.has(i,"counter_charm"))yes=false;
   return yes?use:pick("pass");
  }
  if(key==="dodge"){
   if(meta.attack&&p.hero==="sentinel"&&p.hp>=5&&meta.damage===1&&meta.needed===1&&!this.has(i,"mirror_shield"))return pick("hit");
   return options.find(o=>o.powerful)||options.find(o=>o.dodge)||options.find(o=>o.buckler)||pick("hit");
  }
  if(key==="shield")return pick("yes");
  if(key==="sentinel")return opp.hand.length?pick("steal"):pick("draw");
  if(key==="resupply"||key==="disarm_defend"){
   const payment=options.filter(o=>o.card).sort((a,b)=>this.value(i,a.card)-this.value(i,b.card))[0];
   if(key==="resupply")return payment&&p.hand.length<8?payment:pick("no");
   return payment&&this.gearValue(i,meta.item)>=this.value(i,payment.card)?payment:pick("remove");
  }
  if(key==="curse")return options.find(o=>o.heal)||pick("damage");
  if(key==="rescue")return [...options].filter(o=>o.healMode).sort((a,b)=>(b.converted?2:0)-(a.converted?2:0))[0]||pick("die");
  if(key==="lens")return pick("yes");
  if(key==="seer_predict")return pick(this.predictBlock(i,meta.needed)?"blocked":"through");
  if(key==="berserker"){
   const harderBlock=meta.needed===1&&opp.hand.length>0&&(opp.hp<=meta.damage||meta.damage>=2||opp.hand.length>=4||this.has(1-i,"buckler"));
   return pick(harderBlock?"two_dodges":"extra_damage");
  }
  if(key==="exchange")return this.exchangePlan(i,options);
  if(key==="equip")return [...options].sort((a,b)=>this.gearValue(i,b.item)-this.gearValue(i,a.item))[0];
  if(key==="target_equipment")return [...options].sort((a,b)=>this.gearValue(1-i,b.item)-this.gearValue(1-i,a.item))[0];
  if(key==="return_equipment")return [...options].sort((a,b)=>this.gearValue(i,a.item)-this.gearValue(i,b.item))[0];
  if(key==="spear"){
   const use=options.find(o=>o.card);return use&&p.hand.length>=2&&opp.hand.length>=1?use:pick("skip");
  }
  if(key==="recover")return [...options].sort((a,b)=>this.value(i,b.card)-this.value(i,a.card))[0];
  if(key==="cards")return [...options].sort((a,b)=>this.value(i,a.card)-this.value(i,b.card))[0];
  return options[0];
 }
 async pickCards(i,count,reason){
  if(this.players[i].hand.length<count)throw new Error("Not enough hand cards");
  const selected=[];
  for(let n=0;n<count;n++){
   const options=this.players[i].hand.filter(c=>!selected.includes(c.uid)).map(c=>({id:c.uid,label:this.defs[c.type].name,card:c}));
   const o=await this.choose(i,"cards",options,{title:reason,subtitle:"Choose "+(n+1)+" of "+count,selected:[...selected]});
   selected.push(o.id);
  }
  return selected;
 }
 refill(){if(!this.deck.length&&this.discard.length){this.deck=this.shuffle(this.discard.splice(0));this.note("The discard pile is shuffled into the shared deck.");}}
 draw(i,n){
  let got=0;
  for(let k=0;k<n;k++){this.refill();if(!this.deck.length)break;this.players[i].hand.push(this.deck.shift());got++;}
  if(got)this.note(this.name(i)+" drew "+got+(got===1?" card.":" cards."));
  this.emit("draw",{player:i,count:got});return got;
 }
 take(i,uids){
  return uids.map(uid=>{
   const idx=this.players[i].hand.findIndex(c=>c.uid===uid);if(idx<0)throw new Error("Card not in hand: "+uid);
   const c=this.players[i].hand.splice(idx,1)[0];this.limbo.push(c);return c;
  });
 }
 finish(cards){for(const c of cards){const k=this.limbo.findIndex(x=>x.uid===c.uid);if(k>=0){this.limbo.splice(k,1);this.discard.push(c);}}this.emit();}
 discardHand(i,uids){const c=this.take(i,uids);this.finish(c);return c;}
 randomSteal(to,from){
  const hand=this.players[from].hand;if(!hand.length)return null;
  const c=hand.splice(Math.floor(this.rng()*hand.length),1)[0];this.players[to].hand.push(c);
  this.note(this.name(to)+" took one random card from "+(from===0?"your hand.":"the opponent’s hand."));this.emit("steal",{player:to});return c;
 }
 recover(i,c){
  const k=this.discard.findIndex(x=>x.uid===c.uid);if(k<0)return;
  this.players[i].hand.push(this.discard.splice(k,1)[0]);this.note(this.name(i)+" recovered "+this.defs[c.type].name+".");
 }
 unequip(item,reason="disarmed"){
  const controller=item.equippedTo;item.equippedTo=null;item.returnTurn=null;item.known=true;
  this.note(this.gearDefs[item.slug].name+" returned to "+(item.owner===0?"your":"the opponent’s")+" reserve ("+reason+").");this.emit("unequip",{player:controller});
 }
 async setup(hero0,gear0,hero1,gear1,ai=[false,true]){
  if(gear0.length!==4||gear1.length!==4||new Set(gear0).size!==4||new Set(gear1).size!==4)throw new Error("Choose four different equipment cards");
  for(const h of [hero0,hero1]){
   if(!this.heroDefs[h])throw new Error("Unknown hero");
   if(!heroAvailable(this.heroDefs[h],this.challengeCleared))throw new Error("Win Challenge mode to unlock "+this.heroDefs[h].name);
  }
  this.players=[hero0,hero1].map((hero,i)=>({hero,name:i===0?"You":"Opponent",ai:ai[i],hp:6,maxHp:6,hand:[],seals:{},turnsTaken:0,attacks:0,whisky:0,axeBonus:0,heroUsed:0}));
  [gear0,gear1].forEach((list,i)=>list.forEach((slug,k)=>{
   if(!this.gearDefs[slug])throw new Error("Unknown equipment");
   this.items.push({uid:"e"+i+"_"+k,slug,owner:i,equippedTo:null,returnTurn:null,known:false,flags:{},tomeTurn:0,tomeCount:0});
  }));
  for(const d of this.data.shared_deck)for(let k=0;k<d.copies;k++)this.deck.push({uid:"c"+(++this.cardSeq),type:d.slug});
  this.shuffle(this.deck);this.draw(0,4);this.draw(1,4);this.note("The duel begins. Both heroes have 6 HP.");
  await this.startTurn(0);this.assertIntegrity();return this;
 }
 async setupChallenge(hero,gear,order,loadouts,ai=[false,true]){
  const heroes=this.data.challenge_opponents;
  if(!Array.isArray(order)||order.length!==heroes.length||new Set(order).size!==heroes.length||!heroes.every(h=>order.includes(h)))throw new Error("Challenge requires all six different heroes");
  for(const h of order){const list=loadouts[h];if(!Array.isArray(list)||list.length!==4||new Set(list).size!==4||list.some(s=>!this.gearDefs[s]))throw new Error("Each challenge opponent needs four valid equipment cards");}
  this.challenge={order:[...order],loadouts:Object.fromEntries(order.map(h=>[h,[...loadouts[h]]])),index:0,wins:0,completed:false,failed:false,rewardPending:false,history:[]};
  await this.setup(hero,gear,order[0],loadouts[order[0]],ai);
  this.note("Challenge begins: defeat all six heroes with this build.");return this;
 }
 async advanceChallenge(reward){
  const run=this.challenge;
  if(!run||!this.over||this.winner!==0||!run.rewardPending||run.completed||run.failed)throw new Error("No between-duel reward is available");
  if(!["heal","draw"].includes(reward))throw new Error("Choose heal 1 HP or draw 2 cards");
  if(this.limbo.length)throw new Error("Finish resolving the duel before continuing");
  if(this.aborted)throw new Error("ABORTED");run.rewardPending=false;
  for(const item of this.items){if(item.equippedTo!==null&&item.equippedTo!==item.owner)item.equippedTo=item.owner;item.returnTurn=null;}
  const oldEnemy=this.players[1];this.discardHand(1,oldEnemy.hand.map(c=>c.uid));
  this.items=this.items.filter(item=>item.owner===0);
  run.index++;const hero=run.order[run.index];
  this.players[1]={hero,name:"Opponent",ai:oldEnemy.ai,hp:6,maxHp:6,hand:[],seals:{},turnsTaken:0,attacks:0,whisky:0,axeBonus:0,heroUsed:0};
  run.loadouts[hero].forEach((slug,k)=>this.items.push({uid:"e1_r"+run.index+"_"+k,slug,owner:1,equippedTo:null,returnTurn:null,known:false,flags:{},tomeTurn:0,tomeCount:0}));
  const p=this.players[0];p.seals={};p.whisky=0;p.axeBonus=0;this.lastPlay=null;this.over=false;this.winner=null;
  run.history[run.history.length-1].reward=reward;
  this.note("The next challenge encounter begins.",{phase:"encounter"});
  if(reward==="heal"){const amount=Math.min(1,p.maxHp-p.hp);p.hp+=amount;this.note("Between duels: you recover "+amount+" HP.");this.emit("hp",{player:0,amount});}
  else {this.note("Between duels: draw two bonus cards.");this.draw(0,2);}
  this.draw(1,4);this.note("Challenge "+(run.index+1)+" of 6: "+this.heroDefs[hero].name+".");
  await this.startTurn(0);this.assertIntegrity();return this;
 }
 async startTurn(i){
  if(!this.alive())return;this.turn=i;this.turnNo++;const p=this.players[i];p.turnsTaken++;p.attacks=0;p.whisky=0;p.axeBonus=0;
  this.note(i===0?"You started your turn.":"Opponent started their turn.",{phase:"turn"});this.emit("turn",{player:i});
  for(const e of this.held(i,"scouts_lens")){
   const o=await this.choose(i,"lens",[{id:"yes",label:"Draw one card"},{id:"no",label:"Skip"}],{title:"Scout's Lens",subtitle:"Draw one extra card before your normal draw?"});
   if(o.id==="yes"){this.note("Scout’s Lens granted an extra draw.");this.draw(i,1);}
  }
  this.draw(i,2);this.emit();
 }
 async endTurn(i){
  if(!this.alive()||this.turn!==i)return;
  const p=this.players[i];const excess=p.hand.length-5;
  const latestAction=this.log.findLast(entry=>entry.action);
  if(!latestAction||latestAction.turn!==this.turnNo){
   this.actionNote(i,"Passed",this.heroDefs[p.hero].id,this.name(i)+" ended the turn without making a play.");
  }
  const returns=this.items.filter(e=>e.returnTurn===this.turnNo&&e.equippedTo!==null);
  const expires=Object.keys(p.seals).filter(key=>p.seals[key]<=p.turnsTaken);
  if(excess>0||returns.length||expires.length)this.note("End of turn.",{phase:"end"});
  if(excess>0){const ids=await this.pickCards(i,excess,"Discard down to five cards");this.discardHand(i,ids);this.note(this.name(i)+" discarded "+excess+" for the hand limit.");}
  for(const e of returns){
   e.equippedTo=e.owner;e.returnTurn=null;this.note(this.gearDefs[e.slug].name+" returned to "+(e.owner===0?"you.":"the opponent."));
  }
  for(const key of expires){delete p.seals[key];this.note(this.defs[key+"_seal"].name+" expired.");}
  p.whisky=0;p.axeBonus=0;await this.startTurn(1-i);this.assertIntegrity();
 }
 async payHp(i,n,shieldFollowUp){
  const p=this.players[i];
  if(p.hp<=n)throw new Error("HP cost requires enough HP");
  if(n===1&&await this.offerShield(i,shieldFollowUp))return;
  p.hp-=n;
  this.note(this.name(i)+" paid "+n+" HP ("+p.hp+"/"+p.maxHp+" HP).",{tone:"loss"});
  this.emit("hp",{player:i,amount:-n});
 }
 async offerShield(i,followUp=""){
  const shield=this.held(i,"shield")[0];
  if(!shield)return false;
  const subtitle="Shield returns to its owner's reserve."+(followUp?" "+followUp:"");
  const choice=await this.choose(i,"shield",[
   {id:"yes",label:"Disarm Shield to prevent 1 HP loss",item:shield},
   {id:"no",label:"Keep Shield and lose 1 HP"}
  ],{title:"Use Shield?",subtitle});
  if(choice?.id!=="yes")return false;
  this.unequip(shield,"Shield used");
  this.note("Shield prevented the HP loss.");
  return true;
 }
 async damage(i,n,{attack=false,loss=false,source=null,shieldFollowUp}={}){
  if(!this.alive())return {amount:0};
  if(attack&&this.turn!==i)for(const e of this.held(i,"padded_armour")){
   if(n>=2&&!this.used(e,"armour")){this.mark(e,"armour");n--;this.note("Padded Armour reduces the Attack damage by 1.");}
  }
  if(!loss&&n===1&&await this.offerShield(i,shieldFollowUp))return {amount:0};
  this.players[i].hp-=n;this.note(this.name(i)+" lost "+n+" HP ("+this.players[i].hp+"/"+this.players[i].maxHp+" HP).",{tone:"loss"});this.emit("hp",{player:i,amount:-n});
  if(!loss&&n>0&&this.players[i].hero==="sentinel"){
   const options=[{id:"draw",label:"Draw one card from the deck"}];
   if(this.players[1-i].hand.length)options.push({id:"steal",label:"Take one random opponent hand card"});
   const o=await this.choose(i,"sentinel",options,{title:"Sentinel",subtitle:"Resolve your ability before emergency healing."});
   this.note("Sentinel triggered after damage.");if(o.id==="steal")this.randomSteal(i,1-i);else this.draw(i,1);
  }
  if(this.players[i].hp<=0)await this.rescue(i);
  return {amount:n};
 }
 healOptions(i,emergency=false){
  const p=this.players[i],out=[];
  for(const c of p.hand){
   if(c.type==="heal"&&!this.seal(i,"heal"))out.push({id:c.uid+":heal",label:"Heal",card:c,healMode:"heal",converted:false});
   if(c.type==="whisky"&&emergency)out.push({id:c.uid+":whisky",label:"Whisky: emergency healing",card:c,healMode:"whisky",converted:false});
   if(p.hero==="alchemist"){
    if(c.type==="heal"&&emergency)out.push({id:c.uid+":as_whisky",label:"Heal as Whisky: heal and draw one",card:c,healMode:"whisky",converted:true});
    if(c.type==="whisky"&&!this.seal(i,"heal"))out.push({id:c.uid+":as_heal",label:"Whisky as Heal: heal and draw one",card:c,healMode:"heal",converted:true});
   }
  }
  return out;
 }
 async resolveHealing(i,opt,emergency=false){
  const cards=this.take(i,[opt.card.uid]);let n=1;
  if(opt.healMode==="heal"&&this.turn===i)for(const e of this.held(i,"healing_charm")){
   if(!this.used(e,"healing")&&this.players[i].hp+n<this.players[i].maxHp){n++;this.mark(e,"healing");}
  }
  const p=this.players[i],old=p.hp;p.hp=Math.min(p.maxHp,p.hp+n);
  const declared=opt.healMode==="heal"?"Heal":"Whisky";
  const label=(opt.converted?this.defs[opt.card.type].name+" as ":"")+declared;
  this.cardPlay(i,opt.card,opt.healMode,label,this.name(i)+" used "+label+(emergency?" for emergency healing.":"."),{reaction:emergency,showLead:false});
  this.note(this.name(i)+" recovered "+(p.hp-old)+" HP ("+p.hp+"/"+p.maxHp+" HP).",{tone:"gain"});
  this.finish(cards);if(opt.converted)this.draw(i,1);this.emit("hp",{player:i,amount:p.hp-old});
 }
 async rescue(i){
  while(this.players[i].hp<=0&&!this.over){
   const options=this.healOptions(i,true);
   if(!options.length){this.defeat(i);break;}
   options.push({id:"die",label:"Concede the duel"});
   const o=await this.choose(i,"rescue",options,{title:"Emergency healing",subtitle:"You need "+(1-this.players[i].hp)+" HP to survive. Heal and Whisky can be used now, even on the opponent's turn."});
   if(o.id==="die"){this.defeat(i);break;}await this.resolveHealing(i,o,true);
  }
 }
 defeat(i){
  if(this.over)return;this.over=true;this.winner=1-i;
  if(this.challenge){const run=this.challenge;if(i===1){run.wins++;run.completed=run.wins===run.order.length;if(run.completed)this.challengeCleared=true;run.rewardPending=!run.completed;run.history.push({hero:this.players[1].hero,hp:this.players[0].hp,reward:null});}else{run.failed=true;run.rewardPending=false;}}
  this.note((i===0?"You were":"Opponent was")+" defeated.");this.emit("over",{winner:1-i});
 }
 async tacticResolved(i,snapshot){
  if(this.turn!==i)return;
  for(const id of snapshot){
   const e=this.items.find(x=>x.uid===id&&x.equippedTo===i);if(!e||this.used(e,"tome"))continue;
   if(e.tomeTurn!==this.turnNo){e.tomeTurn=this.turnNo;e.tomeCount=0;}e.tomeCount++;
   if(e.tomeCount>=2){this.mark(e,"tome");this.note("Scholar's Tome draws one card.");this.draw(i,1);}
  }
 }
 async cancelled(actor,type,context={},depth=0){
  if(!this.alive())return false;
  const defender=1-actor,options=this.players[defender].hand.filter(c=>c.type==="counter").map(c=>({id:c.uid,label:"Play Counter",card:c,counter:true}));
  if(!options.length)return false;
  options.push({id:"pass",label:"Let it resolve"});
  const o=await this.choose(defender,"counter",options,{title:"Counter "+this.defs[type].name+"?",subtitle:this.name(actor)+" played "+this.defs[type].name+".",type,actor,sourceCard:context.sourceCard,depth});
  if(o.id==="pass")return false;
  const tome=this.held(defender,"scholars_tome").map(e=>e.uid);const spent=this.take(defender,[o.card.uid]);
  this.cardPlay(defender,o.card,"tactic","Counter",this.name(defender)+" played Counter against "+this.defs[type].name+".",{reaction:true});this.emit("counter",{player:defender});
  const countered=await this.cancelled(defender,"counter",{sourceCard:spent[0]},depth+1);
  this.finish(spent);
  if(countered)return false;
  this.note(this.name(defender)+" cancelled "+(actor===0?"your ":"the opponent’s ")+this.defs[type].name+".");
  await this.tacticResolved(defender,tome);
  for(const e of this.held(defender,"counter_charm"))if(!this.used(e,"counter")){
   this.mark(e,"counter");this.note("Counter Charm draws three cards.");this.draw(defender,3);
  }
  return true;
 }
 dodgeCards(i){
  return this.players[i].hand.filter(card=>card.type==="dodge"||card.type==="powerful_dodge");
 }
 async discardDodge(i,key,{title,benefit,decline,item}){
  const options=this.dodgeCards(i).map(card=>({
   id:card.uid,label:"Discard "+this.defs[card.type].name+" · "+benefit,card
  }));
  if(!options.length)return null;
  options.push(decline);
  const choice=await this.choose(i,key,options,{title,item});
  if(!choice.card)return null;
  this.discardHand(i,[choice.card.uid]);
  return choice.card;
 }
 async dodge(i,needed,meta){
  let count=0;const all=[];
  while(count<needed&&this.alive()){
   const options=this.dodgeCards(i).map(c=>({id:c.uid,label:this.defs[c.type].name,card:c,dodge:true,powerful:c.type==="powerful_dodge"}));
   if(this.has(i,"buckler")&&this.players[i].hand.length>=2)options.push({id:"buckler",label:"Buckler: discard two cards as one Dodge",buckler:true});
   if(!options.length){
    if(i===0&&meta.attack)this.note("You had no Dodge available.");
    break;
   }
   options.push({id:"hit",label:"Take "+meta.damage+" damage"});
   const o=await this.choose(i,"dodge",options,{title:"Defend the Attack",subtitle:(needed-count)+" more Dodge"+(needed-count===1?"":"s")+" needed. Partial defence does not reduce damage.",...meta,needed:needed-count});
   if(o.id==="hit")break;
   let ids;
   if(o.buckler)ids=await this.pickCards(i,2,"Buckler: choose two cards");
   else ids=[o.card.uid];
   const spent=this.take(i,ids);all.push(...spent);count++;
   if(o.buckler)this.note(this.name(i)+" used Buckler as a Dodge.");
   else this.cardPlay(i,o.card,"dodge",this.defs[o.card.type].name,this.name(i)+" played "+this.defs[o.card.type].name+".",{reaction:true});
   this.emit("dodge",{player:i});
   if(o.powerful&&meta.attack)this.randomSteal(i,1-i);
  }
  return {blocked:count>=needed,cards:all};
 }
 async attack(i,ids,{twin=false,powerful=false,twinItemId=null,ninjaStarItemId=null}={}){
  if(!this.alive()||this.turn!==i||this.seal(i,"attack"))throw new Error("Attack unavailable");
  const p=this.players[i];
  let equipment=null;
  if(twin){
   equipment=this.held(i,"twin_blades").find(e=>!this.used(e,"twin")&&(!twinItemId||e.uid===twinItemId));
   if(!equipment||ids.length!==2)throw new Error("Twin Blades unavailable");
  }else if(ninjaStarItemId){
   equipment=this.held(i,"ninja_star").find(e=>e.uid===ninjaStarItemId);
   if(!equipment||ids.length!==1||powerful)throw new Error("Ninja Star unavailable");
  }else if(p.attacks>=1||ids.length!==1)throw new Error("Normal Attack already used");
  const spent=this.take(i,ids);
  if(twin)this.mark(equipment,"twin");
  else if(equipment){
   equipment.equippedTo=null;
   equipment.returnTurn=null;
   equipment.known=true;
   equipment.discarded=true;
  }else p.attacks++;
  this.moves++;
  await this.resolveAttack(i,spent,{powerful,equipment});
 }
 async resolveAttack(i,spent,{powerful=false,equipment=null}={}){
  const p=this.players[i];
  let need=powerful?2:1,damage=1+p.whisky+p.axeBonus,stance="";
  if(p.hero==="berserker"){
   const choices=[
    {id:"extra_damage",label:"+1 damage",detail:(damage+1)+" damage · "+need+" Dodge"+(need===1?"":"s")+" to block"},
    {id:"two_dodges",label:"Require two Dodges",detail:damage+" damage · 2 Dodges to block"}
   ];
   const selected=await this.choose(i,"berserker",choices,{title:"Choose your Attack bonus",subtitle:powerful?"Powerful Attack already requires two Dodges.":"Choose before the opponent defends.",damage,needed:need});
   if(selected.id==="extra_damage"){damage++;stance="+1 damage";}
   else{need=2;stance="two Dodges";}
  }
  if(need<2&&this.has(i,"piercing_spear")&&p.hand.length){
   const options=p.hand.map(c=>({id:c.uid,label:"Discard "+this.defs[c.type].name,card:c}));options.push({id:"skip",label:"Keep the current Attack"});
   const o=await this.choose(i,"spear",options,{title:"Piercing Spear",subtitle:"Discard one extra card to require two Dodges."});
   if(o.id!=="skip"){this.discardHand(i,[o.card.uid]);need=2;}
  }
  p.axeBonus=0;
  const gear=this.gearDefs[equipment?.slug];
  const title=gear?gear.name+" attack":powerful?"Powerful Attack":this.defs[spent[0].type].name+" as an Attack";
  const stanceText=stance?"Berserker chose "+stance+". ":"";
  const defenseText=need===2?" · two Dodges required.":".";
  this.cardPlay(i,spent[0],"attack",title,stanceText+this.name(i)+" used "+title+" for "+damage+" damage"+defenseText,{
   damage,needed:need,summary:stanceText+"Attacked for "+damage+" damage"+defenseText,art:gear?.id??"shared_"+spent[0].type
  });
  if(equipment?.discarded){this.note("Ninja Star was discarded.");this.emit("unequip",{player:i});}
  this.emit("attack",{player:i});
  let prediction=null;
  if(p.hero==="seer"){
   prediction=await this.choose(i,"seer_predict",[
    {id:"blocked",label:"Blocked"},
    {id:"through",label:"Gets through"}
   ],{title:"Will the Attack be blocked?",subtitle:need+" Dodge"+(need===1?"":"s")+" needed. A correct prediction draws 2 cards.",needed:need});
  }
  const defence=await this.dodge(1-i,need,{attack:true,damage,attacker:i});
  this.finish(spent);this.finish(defence.cards);
  if(defence.blocked){
   this.note("The Attack is completely blocked.");
   if(this.players[1-i].hero==="duelist"){
    const available=spent.filter(c=>this.discard.some(x=>x.uid===c.uid));
    if(available.length){const o=await this.choose(1-i,"recover",available.map(c=>({id:c.uid,label:this.defs[c.type].name,card:c})),{title:"Duelist: recover the Attack card"});this.recover(1-i,o.card);}
   }
   if(p.hero==="duelist"){
    const available=defence.cards.filter(c=>this.discard.some(x=>x.uid===c.uid));
    if(available.length){const o=await this.choose(i,"recover",available.map(c=>({id:c.uid,label:this.defs[c.type].name,card:c})),{title:"Duelist: recover a Dodge card"});this.recover(i,o.card);}
   }
   if(this.turn===i)for(const e of this.held(1-i,"mirror_shield"))if(!this.used(e,"mirror")&&p.hand.length){
    this.mark(e,"mirror");const chosen=await this.pickCards(i,1,"Mirror Shield: discard one card");this.discardHand(i,chosen);this.note("Mirror Shield forces a discard.");
   }
  }else await this.damage(1-i,damage,{attack:true,source:i});
  if(prediction){
   const correct=(prediction.id==="blocked")===defence.blocked;
   this.note(correct?"Seer’s prediction was correct.":"Seer’s prediction missed.");
   if(correct)this.draw(i,2);
  }
  this.assertIntegrity();this.emit();
 }
 async playTactic(i,uid){
  const c=this.players[i].hand.find(x=>x.uid===uid);if(!c||this.defs[c.type].category!=="tactic"||c.type==="counter")throw new Error("Not a playable tactic");
  const type=c.type,opp=1-i;
  let targetItem=null;
  if(type==="borrow"&&this.seal(i,"attack"))throw new Error("Attack unavailable");
  if(type==="borrow"||type==="disarm"){
   const returning=type==="borrow";
   const items=this.held(returning?i:opp);
   if(!items.length)throw new Error("No equipped item available");
   const options=items.map(item=>({id:item.uid,label:this.gearDefs[item.slug].name,item}));
   const key=returning?"return_equipment":"target_equipment";
   const title=returning?"Return an equipped item":"Choose equipment to disarm";
   targetItem=(await this.choose(i,key,options,{title})).item;
  }
  if(type==="purchase"&&this.seal(i,"purchase"))throw new Error("Equipping is sealed");
  if(type==="purchase"&&!this.reserves(i).length)throw new Error("No equipment in reserve");
  const tome=this.held(i,"scholars_tome").map(e=>e.uid);const spent=this.take(i,[uid]);this.moves++;
  this.cardPlay(i,c,"tactic",this.defs[type].name,this.name(i)+" played "+this.defs[type].name+".",{showLead:false});this.emit("play",{player:i});
  const stopped=await this.cancelled(i,type,{sourceCard:c});
  if(!stopped&&this.alive()){
   if(type==="purchase"){
    const opts=this.reserves(i).map(item=>({id:item.uid,label:this.gearDefs[item.slug].name,item}));
    if(opts.length){const o=await this.choose(i,"equip",opts,{title:"Choose one prepared equipment card"});const item=o.item;item.equippedTo=i;item.known=true;
     this.note(this.name(i)+" equipped "+this.gearDefs[item.slug].name+".");this.emit("equip",{player:i});
     for(const seal of this.held(i,"merchants_seal"))if(seal.uid!==item.uid){this.note("Merchant's Seal draws two cards.");this.draw(i,2);}
    }
   }else if(type==="resupply"){
    this.draw(i,2);
    const payment=await this.discardDodge(opp,"resupply",{
     title:"Join the Resupply draw?",benefit:"draw 2 cards",decline:{id:"no",label:"Decline"}
    });
    if(payment){
     this.note(this.name(opp)+" discarded "+this.defs[payment.type].name+" for Resupply.");
     this.draw(opp,2);
    }
   }else if(type==="disrupt"){
    if(this.players[opp].hand.length){const ids=await this.pickCards(opp,1,"Disrupt: choose a card to discard");this.discardHand(opp,ids);this.note(this.name(opp)+" discarded one card.");}
   }else if(type==="disarm"&&targetItem.equippedTo===opp){
    const name=this.gearDefs[targetItem.slug].name;
    const payment=await this.discardDodge(opp,"disarm_defend",{
     title:"Protect "+name+"?",benefit:"keep "+name,
     decline:{id:"remove",label:"Return equipment to reserve"},item:targetItem
    });
    if(payment)this.note(this.name(opp)+" discarded "+this.defs[payment.type].name+" to keep "+name+".");
    else this.unequip(targetItem,"Disarm");
   }else if(type==="borrow"&&targetItem.equippedTo===i){
    this.unequip(targetItem,"Borrow");
    await this.resolveAttack(i,spent);
   }else if(type==="blood_curse"){
    const opts=this.players[opp].hand.filter(x=>x.type==="heal").map(card=>({id:card.uid,label:"Discard Heal · caster loses 1 HP",card,heal:true}));opts.push({id:"damage",label:"Take 1 damage"});
    const o=opts.length===1?opts[0]:await this.choose(opp,"curse",opts,{title:"Blood Curse",subtitle:"Discarding Heal is allowed even while Heal is sealed."});
    if(o.id==="damage")await this.damage(opp,1,{source:i});else {this.discardHand(opp,[o.card.uid]);this.note(this.name(opp)+" discarded Heal to reverse Blood Curse.");await this.damage(i,1,{loss:true,source:opp});}
   }else if(["attack_seal","heal_seal","purchase_seal"].includes(type)){
    const key=type.replace("_seal","");this.players[opp].seals[key]=this.players[opp].turnsTaken+1;this.note((opp===0?"You cannot ":"Opponent cannot ")+({attack:"attack on the next turn.",heal:"play Heal through the next turn.",purchase:"equip through the next turn."})[key]);
   }
   if(this.alive())await this.tacticResolved(i,tome);
  }
  this.finish(spent);this.assertIntegrity();this.emit();
 }
 async drink(i,c,converted=false){
  const spent=this.take(i,[c.uid]);this.players[i].whisky++;const title=converted?"Heal as Whisky":"Whisky";
  this.cardPlay(i,c,"whisky",title,this.name(i)+" used "+title+" for +1 Attack damage this turn.");
  this.finish(spent);
  for(const e of this.held(i,"whisky_flask"))if(!this.used(e,"flask")){this.mark(e,"flask");this.note("Whisky Flask granted an extra draw.");this.draw(i,1);}
  if(converted)this.draw(i,1);this.emit();
 }
 predictBlock(i,needed){
  const opponent=1-i,handSize=this.players[opponent].hand.length;
  // Each Dodge made with Buckler costs one extra card.
  const required=this.has(opponent,"buckler")?Math.max(0,2*needed-handSize):needed;
  if(handSize<needed)return false;
  if(required===0)return true;

  // Estimate how many Dodge cards are in hand using only visible cards and pile sizes.
  const visible=[...this.players[i].hand,...this.discard,...this.limbo];
  const dodges=this.defs.dodge.copies+this.defs.powerful_dodge.copies-visible.filter(c=>c.type==="dodge"||c.type==="powerful_dodge").length;
  const unseen=this.deck.length+handSize;
  let zeroDodges=1,oneDodge=0;
  for(let n=0;n<handSize;n++){
   const remaining=unseen-n;
   oneDodge=(oneDodge*Math.max(0,remaining-dodges+1)+zeroDodges*dodges)/remaining;
   zeroDodges*=Math.max(0,remaining-dodges)/remaining;
  }
  const insufficient=zeroDodges+(required===2?oneDodge:0);
  return insufficient<=0.5;
 }
 exchangeOptions(i){
  const cards=this.players[i].hand.map(card=>({id:card.uid,label:this.defs[card.type].name,card}));
  const gear=this.held(i).filter(item=>item.owner===i).map(item=>({id:item.uid,label:this.gearDefs[item.slug].name,item}));
  return [...cards,...gear];
 }
 exchangePlan(i,options){
  const p=this.players[i],opp=1-i,hasTarget=this.held(opp).length>0;
  const hasEquipment=this.held(i).length>0;
  let purchasesNeeded=this.reserves(i).length;
  const ids=[];
  for(const option of options){
   const card=option.card;if(!card)continue;
   if(card.type==="purchase"){
    if(purchasesNeeded>0)purchasesNeeded--;
    else ids.push(option.id);
   }else if((card.type==="disarm"&&!hasTarget)||(card.type==="borrow"&&!hasEquipment)||
     (card.type.endsWith("_seal")&&this.seal(opp,card.type.replace("_seal","")))||
     this.value(i,card)<=3)ids.push(option.id);
  }
  if(p.hand.length===0||(p.hp<=2&&!this.healOptions(i,true).length&&p.hand.length<=2)){
   const gear=options.filter(o=>o.item).sort((a,b)=>this.gearValue(i,a.item)-this.gearValue(i,b.item));
   if(gear.length)ids.push(gear[0].id);
  }
  return ids;
 }
 async exchangeCards(i){
  const choices=await this.choose(i,"exchange",this.exchangeOptions(i),{multiple:true,title:"Exchange hand cards and equipment",subtitle:"Choose any mix. Traded gear returns to your reserve. Draw one card per choice."});
  if(!choices.length)return false;
  this.players[i].heroUsed=this.turnNo;
  this.actionNote(i,"Quartermaster · Exchange",this.heroDefs.quartermaster.id,this.name(i)+" exchanged "+choices.length+(choices.length===1?" card.":" cards."),false);
  const cards=choices.filter(o=>o.card);
  if(cards.length){
   this.discardHand(i,cards.map(o=>o.id));
   this.note(this.name(i)+" discarded "+cards.map(o=>o.label).join(", ")+".");
  }
  for(const option of choices)if(option.item)this.unequip(option.item,"Quartermaster");
  this.draw(i,choices.length);
  return true;
 }
 actions(i){
  if(this.over||this.aborted||this.turn!==i)return [];
  const p=this.players[i],opp=this.players[1-i],out=[],attackOK=!this.seal(i,"attack")&&p.attacks<1;
  for(const c of p.hand){
   if(attackOK)out.push({kind:"attack",uid:c.uid,label:"Attack",damage:1+p.whisky+p.axeBonus});
   if(c.type==="powerful_attack"&&attackOK)out.push({kind:"powerful",uid:c.uid,label:"Powerful Attack"});
   if(c.type==="heal"&&p.hp<p.maxHp&&!this.seal(i,"heal"))out.push({kind:"heal",uid:c.uid,label:"Heal"});
   if(c.type==="whisky")out.push({kind:"whisky",uid:c.uid,label:"Drink Whisky"});
   if(p.hero==="alchemist"&&c.type==="heal")out.push({kind:"convert_whisky",uid:c.uid,label:"Heal as Whisky"});
   if(p.hero==="alchemist"&&c.type==="whisky"&&p.hp<p.maxHp&&!this.seal(i,"heal"))out.push({kind:"convert_heal",uid:c.uid,label:"Whisky as Heal"});
   if(this.defs[c.type].category==="tactic"&&c.type!=="counter"){
    let ok=true;
    if(c.type==="purchase")ok=!this.seal(i,"purchase")&&this.reserves(i).length>0;
    if(c.type==="borrow")ok=!this.seal(i,"attack")&&this.held(i).length>0;
    if(c.type==="disarm")ok=this.held(1-i).length>0;
    if(c.type==="disrupt")ok=opp.hand.length>0;
    if(ok)out.push({kind:"tactic",uid:c.uid,label:"Use "+this.defs[c.type].name});
   }
  }
  for(const e of this.held(i)){
   if(e.slug==="blood_coin"&&!this.used(e,"coin")&&p.hp>=2)out.push({kind:"coin",item:e.uid,label:"Blood Coin"});
   if(e.slug==="blood_axe"&&!this.used(e,"axe")&&p.hp>=2)out.push({kind:"axe",item:e.uid,label:"Blood Axe"});
   if(e.slug==="twin_blades"&&!this.used(e,"twin")&&!this.seal(i,"attack")&&p.hand.length>=2)out.push({kind:"twin",item:e.uid,label:"Twin Blades"});
   if(e.slug==="ninja_star"&&!this.seal(i,"attack")&&p.hand.length)out.push({kind:"star",item:e.uid,label:"Ninja Star"});
  }
  if(p.heroUsed!==this.turnNo){
   if(p.hero==="trickster")out.push({kind:"trickster",label:"Swap hands"});
   if(p.hero==="quartermaster"&&this.exchangeOptions(i).length)out.push({kind:"exchange",label:"Exchange cards"});
  }
  return out;
 }
 async act(i,a){
  if(!this.alive()||this.turn!==i)throw new Error("Not your turn");
  if(!this.actions(i).some(x=>x.kind===a.kind&&x.uid===a.uid&&x.item===a.item))throw new Error("Action unavailable");
  const p=this.players[i],c=a.uid?p.hand.find(x=>x.uid===a.uid):null,beforeMoves=this.moves;
  if(a.kind==="attack"||a.kind==="powerful")await this.attack(i,[a.uid],{powerful:a.kind==="powerful"});
  else if(a.kind==="tactic")await this.playTactic(i,a.uid);
  else if(["heal","convert_heal"].includes(a.kind))await this.resolveHealing(i,{card:c,healMode:"heal",converted:a.kind==="convert_heal"});
  else if(["whisky","convert_whisky"].includes(a.kind))await this.drink(i,c,a.kind==="convert_whisky");
  else if(a.kind==="coin"){
   const coin=this.items.find(e=>e.uid===a.item);
   this.mark(coin,"coin");
   this.actionNote(i,"Blood Coin",this.gearDefs.blood_coin.id,this.name(i)+" used Blood Coin.",false);
   await this.payHp(i,1,"Blood Coin still draws 2 cards.");
   this.draw(i,2);
  }
  else if(a.kind==="axe"){
   const axe=this.items.find(e=>e.uid===a.item);
   this.mark(axe,"axe");
   this.actionNote(i,"Blood Axe",this.gearDefs.blood_axe.id,this.name(i)+" used Blood Axe.",false);
   await this.payHp(i,1,"Your next Attack still gains +1 damage.");
   p.axeBonus++;
   this.note("The next Attack gains +1 damage.");
  }
  else if(a.kind==="twin"){const ids=await this.pickCards(i,2,"Twin Blades: choose two cards for an extra Attack");await this.attack(i,ids,{twin:true,twinItemId:a.item});}
  else if(a.kind==="star"){
   const ids=await this.pickCards(i,1,"Ninja Star: choose one card for an extra Attack");
   await this.attack(i,ids,{ninjaStarItemId:a.item});
  }
  else if(a.kind==="exchange"){if(!await this.exchangeCards(i))return;}
  else if(a.kind==="trickster"){
   p.heroUsed=this.turnNo;
   this.actionNote(i,"Trickster",this.heroDefs.trickster.id,this.name(i)+" used the Trickster ability.",false);
   await this.damage(i,1,{source:i,shieldFollowUp:"Trickster still swaps hands."});
   if(this.alive()){
    const opponent=this.players[1-i];
    [p.hand,opponent.hand]=[opponent.hand,p.hand];
    this.note("The two heroes exchanged hands.");
   }
  }
  if(this.moves===beforeMoves)this.moves++;
  this.assertIntegrity();this.emit();
 }
 aiScore(i,a){
  const p=this.players[i],opp=this.players[1-i],c=a.uid?p.hand.find(x=>x.uid===a.uid):null;
  const canBorrow=this.held(i).length>0&&p.hand.some(card=>card.type==="borrow");
  const attackOK=!this.seal(i,"attack")&&(p.attacks<1||canBorrow||this.has(i,"ninja_star")||this.held(i,"twin_blades").some(e=>!this.used(e,"twin")));
  const damage=1+(p.hero==="berserker"?1:0)+p.whisky+p.axeBonus;
  if(a.kind==="attack")return 13+damage*1.5-this.value(i,c)*.45+(damage>=opp.hp?12:0);
  if(a.kind==="powerful")return 17+damage*1.5+(damage>=opp.hp?15:0);
  if(a.kind==="heal"||a.kind==="convert_heal")return(p.hp<=2?38:p.hp<=4?19:8)+(a.kind==="convert_heal"?3:0);
  if(a.kind==="whisky"||a.kind==="convert_whisky")return attackOK&&p.hand.length>=2?21+(a.kind==="convert_whisky"?2:0):0;
  if(a.kind==="coin"){
   if((p.hp>=3||this.has(i,"shield"))&&p.hand.length<9)return 27;
   return p.hp===2&&p.hand.some(x=>x.type==="heal")&&!this.seal(i,"heal")?16:0;
  }
  if(a.kind==="axe")return attackOK&&p.hand.length&&(p.hp>=3||this.has(i,"shield"))?22:0;
  if(a.kind==="twin")return 12+damage*1.5+(damage>=opp.hp?12:0);
  if(a.kind==="star")return p.attacks&&(damage>=opp.hp||opp.hand.length<=1||damage>=2)?10+damage*2:0;
  if(a.kind==="exchange")return this.exchangePlan(i,this.exchangeOptions(i)).length?18:0;
  if(a.kind==="trickster")return (p.hp>=2||this.has(i,"shield"))&&opp.hand.length>=p.hand.length+2?34:0;
  if(a.kind==="tactic"){
   if(c.type==="purchase")return 30;
   if(c.type==="resupply")return p.hand.length<7?24:0;
   if(c.type==="disrupt")return opp.hand.length?14:0;
   if(c.type==="blood_curse")return p.hp>=2?opp.hp<=2?29:17:0;
   if(c.type==="attack_seal")return !this.seal(1-i,"attack")?23:0;
   if(c.type==="heal_seal")return !this.seal(1-i,"heal")?(opp.hp<=3?26:11):0;
   if(c.type==="purchase_seal")return !this.seal(1-i,"purchase")?(this.held(1-i).length<4?21:5):0;
   if(c.type==="disarm")return this.held(1-i).length?19:0;
   if(c.type==="borrow")return canBorrow&&p.attacks&&(damage>=opp.hp||opp.hand.length<=1||damage>=2)?12+damage*2:0;
  }
  return 0;
 }
 async runAI(){
  const i=this.turn;if(!this.players[i].ai||this.over)return;
  let guard=0;
  while(this.turn===i&&!this.over&&guard++<70){
   this.alive();const choices=this.actions(i).map(a=>({a,score:this.aiScore(i,a)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
   if(!choices.length)break;
   if(this.aiDelay)await new Promise(r=>setTimeout(r,this.aiDelay));
   await this.act(i,choices[0].a);
  }
  if(!this.over)await this.endTurn(i);
 }
 assertIntegrity(){
  if(!this.players.length)return true;
  const cards=[...this.deck,...this.discard,...this.limbo,...this.players.flatMap(p=>p.hand)];
  if(cards.length!==60||new Set(cards.map(c=>c.uid)).size!==60)throw new Error("Shared deck integrity failure: "+cards.length+" cards");
  if(this.items.length!==8||this.items.some(e=>![null,0,1].includes(e.equippedTo)||(e.discarded&&(e.equippedTo!==null||e.returnTurn!==null))))throw new Error("Equipment integrity failure");
  return true;
 }
}
return {Game,seeded,heroAvailable};
});

