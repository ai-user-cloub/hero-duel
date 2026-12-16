const test=require("node:test");const assert=require("node:assert/strict");
const {Game,seeded}=require("../src/engine.js");const DATA=require("../src/cards.json");const PRESETS=require("../src/presets.json");
function base(i,key,opts){
 const ids={counter:"pass",dodge:"hit",shield:"no",curse:"damage",resupply:"no",disarm_defend:"remove",spear:"skip",lens:"no",berserker:"extra_damage"};
 if(key==="rescue")return opts.find(o=>o.healMode)||opts.find(o=>o.id==="die");
 return opts.find(o=>o.id===ids[key])||opts[0];
}
async function fixture({h0="trickster",h1="trickster",decide=base}={}){
 const g=new Game(DATA,{rng:seeded(819),decide,challengeCleared:true});
 await g.setup(h0,["blood_coin","blood_axe","twin_blades","buckler"],h1,["padded_armour","shield","mirror_shield","counter_charm"],[true,true]);return g;
}
function hands(g,a,b){
 const pool=[...g.deck,...g.discard,...g.limbo,...g.players.flatMap(p=>p.hand)];g.deck=[];g.discard=[];g.limbo=[];g.players.forEach(p=>p.hand=[]);
 [a,b].forEach((types,i)=>types.forEach(type=>{const j=pool.findIndex(c=>c.type===type);assert.ok(j>=0,"Fixture card available: "+type);g.players[i].hand.push(pool.splice(j,1)[0]);}));g.deck=pool;g.assertIntegrity();
}
function equip(g,i,slug){
 let item=g.items.find(e=>e.owner===i&&e.slug===slug);if(!item)item=g.items.find(e=>e.owner===i&&e.equippedTo===null);
 assert.ok(item);item.slug=slug;item.equippedTo=i;item.known=true;return item;
}
const uid=(g,i,type)=>g.players[i].hand.find(c=>c.type===type).uid;
test("exact 60-card deck and eight prepared items",async()=>{const g=await fixture();assert.equal(g.cardSeq,60);assert.equal(g.items.length,8);assert.equal(g.players[0].hand.length,6);assert.ok(g.assertIntegrity());});
test("any shared card can attack with Berserker’s chosen +1 damage",async()=>{const g=await fixture({h0:"berserker"});hands(g,["counter"],[]);await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});assert.equal(g.players[1].hp,4);assert.equal(g.players[0].attacks,1);assert.equal(g.discard.at(-1).type,"counter");});
test("Twin Blades adds an Attack using exactly two cards",async()=>{const g=await fixture({h0:"berserker"});const twin=equip(g,0,"twin_blades");hands(g,["counter","resupply","whisky"],[]);await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});await g.act(0,{kind:"twin",item:twin.uid});assert.equal(g.players[1].hp,2);assert.equal(g.players[0].hand.length,0);assert.equal(g.discard.length,3);});
test("Ninja Star uses one card and adds an Attack alongside the normal Attack and Twin Blades",async()=>{
 const g=await fixture(),twin=equip(g,0,"twin_blades"),star=equip(g,0,"ninja_star");
 hands(g,[],[]);
 assert.ok(!g.actions(0).some(a=>a.kind==="star"));
 hands(g,["counter","purchase","resupply","whisky"],[]);
 g.players[0].seals.attack=1;
 await assert.rejects(()=>g.act(0,{kind:"star",item:star.uid}),/unavailable/);
 assert.equal(star.equippedTo,0);
 delete g.players[0].seals.attack;
 const card=uid(g,0,"counter");
 await g.act(0,{kind:"star",item:star.uid});
 assert.equal(g.players[0].attacks,0);
 assert.equal(g.players[0].hand.length,3);
 assert.equal(g.discard[0].uid,card);
 assert.equal(g.lastPlay.art,"equipment_ninja_star");
 assert.equal(star.discarded,true);
 assert.ok(!g.reserves(0).includes(star));
 await assert.rejects(()=>g.act(0,{kind:"star",item:star.uid}),/unavailable/);
 await g.act(0,{kind:"attack",uid:uid(g,0,"purchase")});
 await g.act(0,{kind:"twin",item:twin.uid});
 assert.equal(g.players[1].hp,3);
 assert.equal(g.players[0].hand.length,0);
 assert.ok(g.assertIntegrity());
});
test("A blocked borrowed Ninja Star is spent and stays out of its owner's reserve",async()=>{
 const decide=(i,k,options,meta)=>k==="dodge"&&meta.attack?options.find(o=>o.dodge):base(i,k,options);
 const g=await fixture({decide}),star=equip(g,1,"ninja_star");
 star.equippedTo=0;star.returnTurn=g.turnNo;
 hands(g,["purchase"],["dodge"]);
 await g.act(0,{kind:"star",item:star.uid});
 assert.equal(g.players[1].hp,6);
 assert.equal(star.discarded,true);
 await g.endTurn(0);
 assert.equal(star.equippedTo,null);
 assert.equal(star.returnTurn,null);
 assert.ok(!g.reserves(1).includes(star));
 assert.ok(g.assertIntegrity());
});
test("Piercing Spear costs one extra card; partial Dodge does not reduce damage",async()=>{const choose=(i,k,o,m,g)=>k==="spear"?o.find(x=>x.card):k==="dodge"?(o.find(x=>x.dodge)||o.find(x=>x.id==="hit")):base(i,k,o,m,g);const g=await fixture({decide:choose});equip(g,0,"piercing_spear");hands(g,["counter","purchase"],["dodge"]);await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});assert.equal(g.players[1].hp,5);assert.equal(g.players[0].hand.length,0);assert.equal(g.players[1].hand.length,0);assert.equal(g.discard.length,3);});
test("Buckler can defend twice in the same turn",async()=>{const choose=(i,k,o,m,g)=>k==="dodge"?(o.find(x=>x.buckler)||o.find(x=>x.id==="hit")):base(i,k,o,m,g);const g=await fixture({decide:choose});const twin=equip(g,0,"twin_blades");equip(g,1,"buckler");hands(g,["counter","resupply","whisky"],["heal","heal","purchase","purchase"]);await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});await g.act(0,{kind:"twin",item:twin.uid});assert.equal(g.players[1].hp,6);assert.equal(g.players[1].hand.length,0);});
test("Sentinel steals before emergency healing",async()=>{const choose=(i,k,o,m,g)=>k==="sentinel"?o.find(x=>x.id==="steal"):base(i,k,o,m,g);const g=await fixture({h1:"sentinel",decide:choose});hands(g,["counter","heal"],[]);g.players[1].hp=1;await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});assert.equal(g.over,false);assert.equal(g.players[1].hp,1);assert.equal(g.players[0].hand.length,0);});
test("Shield can cover Blood Coin before its two-card draw",async()=>{
 const decisions=[];
 const g=await fixture({h0:"sentinel",decide:(i,k,options,meta,game)=>{
  decisions.push(k);
  if(k!=="shield")return base(i,k,options);
  assert.equal(game.players[0].hand.length,0);
  assert.match(meta.subtitle,/still draws 2 cards/);
  return "yes";
 }});
 const coin=equip(g,0,"blood_coin"),shield=equip(g,0,"shield");
 hands(g,[],["dodge"]);
 g.players[0].hp=1;
 assert.ok(!g.actions(0).some(a=>a.kind==="coin"));
 g.players[0].hp=2;
 await g.act(0,{kind:"coin",item:coin.uid});
 assert.deepEqual(decisions,["shield"]);
 assert.equal(g.players[0].hp,2);
 assert.equal(g.players[0].hand.length,2);
 assert.ok(g.reserves(0).includes(shield));
 assert.ok(!g.actions(0).some(a=>a.kind==="coin"));
});
test("Declining Shield for Blood Coin pays 1 HP and still draws 2 without triggering Sentinel",async()=>{
 const decisions=[];
 const g=await fixture({h0:"sentinel",decide:(i,k,options)=>{decisions.push(k);return base(i,k,options);}});
 const coin=equip(g,0,"blood_coin"),shield=equip(g,0,"shield");
 hands(g,[],["dodge"]);
 g.players[0].hp=2;
 await g.act(0,{kind:"coin",item:coin.uid});
 assert.deepEqual(decisions,["shield"]);
 assert.equal(g.players[0].hp,1);
 assert.equal(g.players[0].hand.length,2);
 assert.equal(shield.equippedTo,0);
});
test("Blood Axe boosts the next Attack with either Shield or the HP payment",async()=>{
 for(const useShield of [true,false]){
  const decisions=[];
  const g=await fixture({h0:"sentinel",decide:(i,k,options,meta)=>{
   decisions.push(k);
   if(k!=="shield")return base(i,k,options);
   assert.match(meta.subtitle,/next Attack still gains \+1 damage/);
   return useShield?"yes":"no";
  }});
  const axe=equip(g,0,"blood_axe"),shield=equip(g,0,"shield");
  hands(g,["counter"],[]);
  g.players[0].hp=2;
  await g.act(0,{kind:"axe",item:axe.uid});
  assert.deepEqual(decisions,["shield"]);
  assert.equal(g.players[0].hp,useShield?2:1);
  assert.equal(shield.equippedTo,useShield?null:0);
  await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});
  assert.equal(g.players[1].hp,4);
  assert.equal(g.players[0].axeBonus,0);
 }
});
test("Padded Armour and Shield can prevent a two-damage Attack before Sentinel triggers",async()=>{
 const choose=(i,k,options)=>k==="shield"?"yes":base(i,k,options);
 const g=await fixture({h0:"berserker",h1:"sentinel",decide:choose});
 equip(g,1,"padded_armour");
 const shield=equip(g,1,"shield");
 hands(g,["counter"],[]);
 await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});
 assert.equal(g.players[1].hp,6);
 assert.equal(g.players[1].hand.length,0);
 assert.ok(g.reserves(1).includes(shield));
});
test("Counter chains preserve Purchase and only successful Counter Charm draws",async()=>{const choose=(i,k,o,m,g)=>k==="counter"?(o.find(x=>x.counter)||o.find(x=>x.id==="pass")):base(i,k,o,m,g);const g=await fixture({decide:choose});equip(g,0,"counter_charm");equip(g,1,"counter_charm");hands(g,["purchase","counter"],["counter"]);await g.act(0,{kind:"tactic",uid:uid(g,0,"purchase")});assert.equal(g.held(0).length,2);assert.equal(g.players[0].hand.length,3);assert.equal(g.players[1].hand.length,0);});
test("cancelled Purchase reveals no equipment",async()=>{const choose=(i,k,o,m,g)=>k==="counter"?(o.find(x=>x.counter)||o.find(x=>x.id==="pass")):base(i,k,o,m,g);const g=await fixture({decide:choose});hands(g,["purchase"],["counter"]);await g.act(0,{kind:"tactic",uid:uid(g,0,"purchase")});assert.equal(g.held(0).length,0);assert.ok(g.items.filter(x=>x.owner===0).every(x=>!x.known));});
test("multiple Purchases work in one turn; Merchant Seal draws two for another item",async()=>{const choose=(i,k,o,m,g)=>k==="equip"?(o.find(x=>x.item.slug==="merchants_seal")||o[0]):base(i,k,o,m,g);const g=await fixture({decide:choose});g.items.find(e=>e.owner===0).slug="merchants_seal";hands(g,["purchase","purchase"],[]);await g.act(0,{kind:"tactic",uid:uid(g,0,"purchase")});assert.equal(g.players[0].hand.length,1);await g.act(0,{kind:"tactic",uid:uid(g,0,"purchase")});assert.equal(g.players[0].hand.length,2);assert.equal(g.held(0).length,2);});
test("Scholar Tome triggers after two tactics resolved while equipped",async()=>{const g=await fixture();const tome=equip(g,0,"scholars_tome");hands(g,["resupply","disrupt"],["purchase"]);await g.act(0,{kind:"tactic",uid:uid(g,0,"resupply")});const n=g.players[0].hand.length;await g.act(0,{kind:"tactic",uid:uid(g,0,"disrupt")});assert.equal(g.players[0].hand.length,n);assert.ok(g.used(tome,"tome"));});
test("Resupply lets the opponent join by discarding one Dodge card",async()=>{
 for(const type of ["dodge","powerful_dodge","purchase"]){
  const payments=[];
  const decide=(i,k,options)=>{
   if(k!=="resupply")return base(i,k,options);
   payments.push(options.filter(o=>o.card).map(o=>o.card.type));
   return options.find(o=>o.card);
  };
  const g=await fixture({decide});
  hands(g,["resupply","heal"],[type,"whisky"]);
  const payment=uid(g,1,type),eligible=type!=="purchase";
  await g.act(0,{kind:"tactic",uid:uid(g,0,"resupply")});
  assert.deepEqual(payments,eligible?[[type]]:[]);
  assert.equal(g.players[0].hand.length,3);
  assert.equal(g.players[1].hand.length,eligible?3:2);
  assert.equal(g.discard.some(c=>c.uid===payment),eligible);
 }
});
test("Disarm returns the equipped item unless the defender discards one Dodge card",async()=>{
 for(const type of ["dodge","powerful_dodge","purchase"]){
  const payments=[];
  const decide=(i,k,options)=>{
   if(k!=="disarm_defend")return base(i,k,options);
   payments.push(options.filter(o=>o.card).map(o=>o.card.type));
   return options.find(o=>o.card);
  };
  const g=await fixture({decide}),buckler=equip(g,1,"buckler");
  hands(g,["disarm","heal"],[type,"whisky"]);
  const payment=uid(g,1,type),eligible=type!=="purchase";
  await g.act(0,{kind:"tactic",uid:uid(g,0,"disarm")});
  assert.deepEqual(payments,eligible?[[type]]:[]);
  assert.equal(buckler.equippedTo,eligible?1:null);
  assert.equal(g.players[0].hand.length,1);
  assert.equal(g.players[1].hand.length,eligible?1:2);
  assert.equal(g.discard.some(c=>c.uid===payment),eligible);
 }
});
test("Reversing Blood Curse spends Heal under Heal Seal and bypasses the caster's Shield",async()=>{
 const choices=[];
 const decide=(i,k,options)=>{
  choices.push(k);
  if(k==="curse")return options.find(o=>o.heal);
  if(k==="shield")return "yes";
  return base(i,k,options);
 };
 const g=await fixture({h0:"sentinel",decide});
 const shield=equip(g,0,"shield");
 hands(g,["blood_curse"],["heal"]);
 g.players[1].seals.heal=1;
 const heal=uid(g,1,"heal");
 await g.act(0,{kind:"tactic",uid:uid(g,0,"blood_curse")});
 assert.deepEqual(choices,["curse"]);
 assert.equal(g.players[0].hp,5);
 assert.equal(g.players[0].hand.length,0);
 assert.equal(g.players[1].hp,6);
 assert.equal(shield.equippedTo,0);
 assert.ok(g.discard.some(c=>c.uid===heal));
});
test("Alchemist rescues through Heal Seal by converting Heal to Whisky",async()=>{const g=await fixture({h0:"alchemist",h1:"berserker"});equip(g,0,"whisky_flask");hands(g,["heal"],["counter"]);g.players[0].hp=2;g.players[0].seals.heal=1;g.turn=1;await g.act(1,{kind:"attack",uid:uid(g,1,"counter")});assert.equal(g.over,false);assert.equal(g.players[0].hp,1);assert.equal(g.players[0].hand.length,1);});
test("all three seals last through the target's next turn",async()=>{const g=await fixture();hands(g,["attack_seal","heal_seal","purchase_seal"],[]);for(const type of ["attack_seal","heal_seal","purchase_seal"])await g.act(0,{kind:"tactic",uid:uid(g,0,type)});await g.endTurn(0);assert.ok(g.seal(1,"attack")&&g.seal(1,"heal")&&g.seal(1,"purchase"));assert.ok(!g.actions(1).some(a=>["attack","powerful","heal"].includes(a.kind)));await g.endTurn(1);assert.equal(Object.keys(g.players[1].seals).length,0);});
test("Borrow returns your equipped item for an extra Attack even under Purchase Seal",async()=>{
 const g=await fixture(),coin=equip(g,0,"blood_coin"),enemyItem=equip(g,1,"counter_charm");
 hands(g,["counter","borrow"],[]);
 await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});
 g.players[0].seals.purchase=1;
 const borrow=uid(g,0,"borrow");
 await g.act(0,{kind:"tactic",uid:borrow});
 assert.ok(g.reserves(0).includes(coin));
 assert.equal(enemyItem.equippedTo,1);
 assert.equal(g.players[0].hand.length,0);
 assert.equal(g.players[0].attacks,1);
 assert.equal(g.players[1].hp,4);
 assert.equal(g.lastPlay.type,"borrow");
 assert.equal(g.lastPlay.mode,"attack");
 assert.equal(g.discard.at(-1).uid,borrow);
});
test("Borrow requires an equipped item and a legal Attack, and Counter stops its effect",async()=>{
 const decide=(i,k,options)=>k==="counter"?(options.find(o=>o.counter)||base(i,k,options)):base(i,k,options);
 const g=await fixture({decide});
 hands(g,["borrow"],["counter"]);
 const action={kind:"tactic",uid:uid(g,0,"borrow")};
 await assert.rejects(()=>g.act(0,action),/unavailable/);
 const coin=equip(g,0,"blood_coin");
 g.players[0].seals.attack=1;
 await assert.rejects(()=>g.act(0,action),/unavailable/);
 delete g.players[0].seals.attack;
 await g.act(0,action);
 assert.equal(coin.equippedTo,0);
 assert.equal(g.players[1].hp,6);
 assert.deepEqual(g.discard.map(c=>c.type),["counter","borrow"]);
});
test("Borrow's extra Attack can be predicted by Seer and blocked by Powerful Dodge",async()=>{
 const decide=(i,k,options)=>{
  if(k==="seer_predict")return "blocked";
  if(k==="dodge")return options.find(o=>o.powerful);
  return base(i,k,options);
 };
 const g=await fixture({h0:"seer",decide}),coin=equip(g,0,"blood_coin");
 hands(g,["borrow","heal"],["powerful_dodge"]);
 await g.act(0,{kind:"tactic",uid:uid(g,0,"borrow")});
 assert.ok(g.reserves(0).includes(coin));
 assert.equal(g.players[0].attacks,0);
 assert.equal(g.players[0].hand.length,2);
 assert.equal(g.players[1].hp,6);
 assert.deepEqual(g.players[1].hand.map(c=>c.type),["heal"]);
});
test("Powerful Dodge can steal the second Dodge needed for Powerful Attack",async()=>{const choose=(i,k,o,m,g)=>k==="dodge"?(o.find(x=>x.powerful)||o.find(x=>x.dodge)||o.find(x=>x.id==="hit")):base(i,k,o,m,g);const g=await fixture({decide:choose});hands(g,["powerful_attack","dodge"],["powerful_dodge"]);await g.act(0,{kind:"powerful",uid:uid(g,0,"powerful_attack")});assert.equal(g.players[1].hp,6);assert.equal(g.players[0].hand.length,0);assert.equal(g.players[1].hand.length,0);});
test("Duelist recovers one physical card from combined attacks and Dodges",async()=>{const choose=(i,k,o,m,g)=>k==="dodge"?(o.find(x=>x.buckler)||o.find(x=>x.id==="hit")):base(i,k,o,m,g);const g=await fixture({h0:"duelist",h1:"duelist",decide:choose});const twin=equip(g,0,"twin_blades");equip(g,1,"buckler");hands(g,["counter","purchase"],["heal","resupply"]);await g.act(0,{kind:"twin",item:twin.uid});assert.equal(g.players[0].hand.length,1);assert.equal(g.players[1].hand.length,1);assert.equal(g.discard.length,2);});
test("Trickster survives with its own Heal before swapping hands",async()=>{const g=await fixture({h0:"trickster"});hands(g,["heal","purchase"],["counter","dodge","resupply"]);g.players[0].hp=1;await g.act(0,{kind:"trickster"});assert.equal(g.players[0].hp,1);assert.deepEqual(g.players[0].hand.map(c=>c.type).sort(),["counter","dodge","resupply"]);assert.deepEqual(g.players[1].hand.map(c=>c.type),["purchase"]);});
test("Trickster at 1 HP still swaps hands when Shield prevents the damage",async()=>{
 const decisions=[];
 const g=await fixture({h0:"trickster",decide:(i,k,options,meta)=>{
  decisions.push(k);
  if(k!=="shield")return base(i,k,options);
  assert.match(meta.subtitle,/Trickster still swaps hands/);
  return "yes";
 }});
 const shield=equip(g,0,"shield");
 g.players[0].hp=1;
 hands(g,["purchase"],["counter","dodge"]);
 await g.act(0,{kind:"trickster"});
 assert.deepEqual(decisions,["shield"]);
 assert.deepEqual(g.players[0].hand.map(c=>c.type),["counter","dodge"]);
 assert.deepEqual(g.players[1].hand.map(c=>c.type),["purchase"]);
 assert.equal(g.players[0].hp,1);
 assert.ok(g.reserves(0).includes(shield));
 assert.ok(!g.actions(0).some(a=>a.kind==="trickster"));
});
test("Trickster resolves defeat before exchanging hands",async()=>{
 const g=await fixture({h0:"trickster"});
 g.players[0].hp=1;
 hands(g,["purchase"],["heal","counter"]);
 await g.act(0,{kind:"trickster"});
 assert.equal(g.winner,1);
 assert.deepEqual(g.players[0].hand.map(c=>c.type),["purchase"]);
 assert.deepEqual(g.players[1].hand.map(c=>c.type),["heal","counter"]);
});
test("Whisky stacks, and Alchemist conversion plus Flask draw only as specified",async()=>{const g=await fixture({h0:"alchemist"});equip(g,0,"whisky_flask");hands(g,["heal","whisky","counter"],[]);await g.act(0,{kind:"convert_whisky",uid:uid(g,0,"heal")});assert.equal(g.players[0].hand.length,4);await g.act(0,{kind:"whisky",uid:uid(g,0,"whisky")});assert.equal(g.players[0].whisky,2);assert.equal(g.players[0].hand.length,3);await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});assert.equal(g.players[1].hp,3);});
test("AI completes every pairing of the seven heroes and conserves all cards",async()=>{
 for(const [row,a] of DATA.heroes.entries())for(const [column,b] of DATA.heroes.entries()){
  const g=new Game(DATA,{rng:seeded(238+row*DATA.heroes.length+column),challengeCleared:true});
  await g.setup(a.slug,PRESETS[a.slug],b.slug,PRESETS[b.slug],[true,true]);
  while(!g.over&&g.turnNo<160){await g.runAI();g.assertIntegrity();}
  assert.ok(g.over,a.name+" vs "+b.name+" finishes");assert.equal(g.limbo.length,0);
 }
});


test("an empty-hand enemy attack leaves its card, actual loss and resulting health in the record after the next draw",async()=>{
 const decisions=[];
 const g=await fixture({h0:"berserker",h1:"berserker",decide:(i,k,o)=>{decisions.push(k);return base(i,k,o);}});
 await g.endTurn(0);hands(g,[],["disrupt"]);decisions.length=0;
 const turn=g.turnNo;
 await g.act(1,{kind:"attack",uid:uid(g,1,"disrupt")});
 assert.ok(!decisions.includes("dodge"));
 await g.endTurn(1);
 const enemy=g.log.filter(e=>e.turn===turn);
 assert.ok(enemy.some(e=>e.side===1&&e.action?.actor===1&&e.action.title==="Disrupt as an Attack"));
 assert.ok(enemy.some(e=>e.text==="You had no Dodge available."));
 assert.ok(enemy.some(e=>e.tone==="loss"&&e.text.includes("2 HP (4/6 HP)")));
 assert.equal(g.lastPlay.title,"Disrupt as an Attack");
 assert.equal(g.players[0].hand.length,2);
});
test("a real Dodge can still be chosen and becomes the last card with a recorded block",async()=>{
 const responses=[];
 const choose=(i,k,options)=>{
  if(k==="dodge"){responses.push(options.map(o=>o.id));return options.find(o=>o.dodge);}
  return base(i,k,options);
 };
 const g=await fixture({h0:"berserker",h1:"berserker",decide:choose});
 await g.endTurn(0);hands(g,["dodge"],["purchase"]);
 await g.act(1,{kind:"attack",uid:uid(g,1,"purchase")});
 assert.equal(responses.length,1);assert.ok(responses[0].includes("hit"));
 assert.equal(g.lastPlay.type,"dodge");assert.equal(g.lastPlay.actor,0);
 assert.equal(g.players[0].hp,6);
 assert.ok(g.log.some(e=>e.text==="You played Dodge."));
 assert.ok(g.log.some(e=>e.text.includes("completely blocked")));
});
test("an unopposed Blood Curse skips its forced response and a handless Shield still offers a real choice",async()=>{
 const choices=[];
 const choose=(i,k,options)=>{
  choices.push(k);if(k==="shield")return options.find(o=>o.id==="yes");return base(i,k,options);
 };
 const g=await fixture({h0:"berserker",h1:"berserker",decide:choose});
 await g.endTurn(0);hands(g,[],["blood_curse"]);equip(g,0,"shield");choices.length=0;
 await g.act(1,{kind:"tactic",uid:uid(g,1,"blood_curse")});
 assert.deepEqual(choices,["shield"]);assert.equal(g.players[0].hp,6);
 assert.ok(g.log.some(e=>e.text==="Shield prevented the HP loss."));
 assert.equal(g.lastPlay.type,"blood_curse");
});
test("Whisky, converted healing and emergency cards identify the actual last play",async()=>{
 const g=await fixture({h0:"alchemist",h1:"berserker"});
 hands(g,["whisky","whisky"],[]);
 await g.act(0,{kind:"whisky",uid:uid(g,0,"whisky")});
 assert.equal(g.lastPlay.mode,"whisky");assert.equal(g.lastPlay.art,"shared_whisky");
 g.players[0].hp=3;
 await g.act(0,{kind:"convert_heal",uid:uid(g,0,"whisky")});
 assert.equal(g.lastPlay.title,"Whisky as Heal");assert.ok(g.log.some(e=>e.tone==="gain"&&e.text.includes("4/6 HP")));
 await g.endTurn(0);hands(g,["heal"],["purchase"]);g.players[0].hp=2;
 await g.act(1,{kind:"attack",uid:uid(g,1,"purchase")});
 assert.equal(g.lastPlay.type,"heal");assert.equal(g.players[0].hp,1);
 assert.ok(g.log.some(e=>e.text.includes("for emergency healing")));
 assert.equal(g.log.filter(e=>e.turn===g.turnNo&&e.action).length,1);
});

test("Seer predicts before the defender chooses and draws two only for a correct prediction",async()=>{
 for(const blocked of [true,false])for(const prediction of ["blocked","through"]){
  const decisions=[],draws=[];
  const g=await fixture({h0:"seer",decide:(i,k,options,meta,game)=>{
   decisions.push(k);
   assert.equal(game.players[0].hand.length,0);
   if(k==="seer_predict"){
    assert.equal(i,0);
    assert.equal(game.lastPlay.mode,"attack");
    assert.deepEqual(options.map(o=>o.id),["blocked","through"]);
    return prediction;
   }
   assert.equal(i,1);
   return options.find(o=>blocked?o.dodge:o.id==="hit");
  }});
  hands(g,["counter"],["dodge"]);
  g.onChange=event=>{
   if(event.kind==="draw")draws.push([event.player,event.count,g.players[1].hp,g.discard.length]);
  };
  assert.ok(!g.actions(0).some(a=>a.kind==="seer"));
  await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});
  const correct=(prediction==="blocked")===blocked;
  const expectedHp=blocked?6:5;
  assert.deepEqual(decisions,["seer_predict","dodge"]);
  assert.deepEqual(draws,correct?[[0,2,expectedHp,blocked?2:1]]:[]);
  assert.deepEqual(g.players.map(p=>p.hp),[6,expectedHp]);
  assert.equal(g.players[0].hand.length,correct?2:0);
 }
});
test("Seer counts a partly dodged Powerful Attack as getting through even when Shield prevents the loss",async()=>{
 const g=await fixture({h0:"seer",decide:(i,k,options,meta)=>{
  if(k==="seer_predict"){assert.equal(meta.needed,2);return "through";}
  if(k==="dodge")return options.find(o=>o.dodge);
  if(k==="shield")return "yes";
  return base(i,k,options);
 }});
 hands(g,["powerful_attack"],["dodge"]);
 const shield=equip(g,1,"shield");
 g.onChange=event=>{if(event.kind==="draw")assert.equal(shield.equippedTo,null);};
 await g.act(0,{kind:"powerful",uid:uid(g,0,"powerful_attack")});
 assert.equal(g.players[1].hp,6);
 assert.equal(g.players[0].hand.length,2);
});
test("Seer predicts again for Twin Blades and draws even after the winning Attack",async()=>{
 let predictions=0;
 const g=await fixture({h0:"seer",decide:(i,k,options)=>{
  if(k==="seer_predict"){predictions++;return "through";}
  return base(i,k,options);
 }});
 hands(g,["counter","purchase","resupply"],[]);
 g.players[1].hp=2;
 const twin=equip(g,0,"twin_blades");
 await g.act(0,{kind:"attack",uid:uid(g,0,"counter")});
 assert.equal(g.players[0].hand.length,4);
 await g.act(0,{kind:"twin",item:twin.uid});
 assert.equal(predictions,2);
 assert.equal(g.players[0].hand.length,4);
 assert.equal(g.winner,0);
});
test("Seer's AI predicts using public hand size, the Dodge requirement and Buckler",async()=>{
 const g=await fixture({h0:"seer"});
 const options=[{id:"blocked"},{id:"through"}];
 for(const hand of [["dodge","powerful_dodge","heal","whisky"],["purchase","counter","attack_seal","whisky"]]){
  hands(g,["heal"],hand);
  assert.equal(g.aiChoose(0,"seer_predict",options,{needed:1}).id,"blocked");
  assert.equal(g.aiChoose(0,"seer_predict",options,{needed:2}).id,"through");
 }
 equip(g,1,"buckler");
 assert.equal(g.aiChoose(0,"seer_predict",options,{needed:2}).id,"blocked");
});
test("Berserker's two-Dodge stance has normal damage; one Dodge is partial, two block",async()=>{
 for(const count of [1,2]){
  const g=await fixture({h0:"berserker",decide:(i,k,o)=>k==="berserker"?"two_dodges":k==="dodge"?o.find(x=>x.dodge):base(i,k,o)});
  hands(g,["heal"],Array(count).fill("dodge"));
  await g.act(0,{kind:"attack",uid:uid(g,0,"heal")});
  assert.equal(g.players[1].hp,count===1?5:6);assert.equal(g.players[1].hand.length,0);
  assert.ok(g.log.some(l=>l.text.includes("1 damage · two Dodges required")));
 }
});
test("Powerful Attack stays at two Dodges in either stance; Spear never charges for an existing requirement",async()=>{
 for(const stance of ["extra_damage","two_dodges"]){
  let defended=0;
  const g=await fixture({h0:"berserker",decide:(i,k,o,m)=>{
   if(k==="berserker")return stance;
   if(k==="spear")assert.fail("Redundant Spear cost");
   if(k==="dodge"){assert.equal(m.needed,2-defended++);return o.find(x=>x.dodge);}
   return base(i,k,o);
  }});
  equip(g,0,"piercing_spear");hands(g,["powerful_attack","counter"],["dodge","dodge","dodge"]);
  await g.act(0,{kind:"powerful",uid:uid(g,0,"powerful_attack")});
  assert.equal(defended,2);assert.equal(g.players[1].hp,6);assert.equal(g.players[1].hand.length,1);
  assert.equal(g.players[0].hand.length,1);
  assert.ok(g.log.some(l=>l.text.includes((stance==="extra_damage"?2:1)+" damage · two Dodges required")));
 }
});
test("Berserker can choose different bonuses for a normal and Twin Blades Attack in one turn",async()=>{
 const stances=["two_dodges","extra_damage"];const g=await fixture({h0:"berserker",decide:(i,k,o)=>k==="berserker"?stances.shift():base(i,k,o)});
 const twin=equip(g,0,"twin_blades");hands(g,["whisky","borrow","resupply","disrupt"],[]);
 await g.act(0,{kind:"whisky",uid:uid(g,0,"whisky")});
 await g.act(0,{kind:"attack",uid:uid(g,0,"borrow")});assert.equal(g.players[1].hp,4);
 await g.act(0,{kind:"twin",item:twin.uid});assert.equal(g.players[1].hp,1);
 assert.ok(g.log.some(l=>l.text.includes("two Dodges required")));assert.equal(stances.length,0);
});
test("Quartermaster combines hand and own worn items; lent, borrowed and secret items stay out of the selection",async()=>{
 let eligible=[];
 const g=await fixture({h0:"quartermaster",decide:(i,k,opts)=>{
  if(k==="exchange"){eligible=opts;return opts.filter(o=>o.card?.type==="heal"||o.item).map(o=>o.id);}
  if(k==="equip")return opts.find(o=>o.item.slug==="blood_coin");
  return base(i,k,opts);
 }});
 const worn=equip(g,0,"blood_coin"),loan=equip(g,1,"shield"),lent=equip(g,0,"twin_blades");
 loan.equippedTo=0;loan.returnTurn=g.turnNo;lent.equippedTo=1;lent.returnTurn=g.turnNo;
 const hidden=g.reserves(0).map(o=>o.uid);
 hands(g,["heal","heal","purchase"],["dodge"]);const deckSize=g.deck.length;
 await g.act(0,{kind:"exchange"});
 assert.deepEqual(eligible.filter(o=>o.item).map(o=>o.id),[worn.uid]);
 assert.equal(g.deck.length,deckSize-3);assert.equal(g.players[0].hand.length,4);
 assert.deepEqual(g.discard.map(c=>c.type),["heal","heal"]);
 assert.equal(worn.equippedTo,null);assert.equal(worn.known,true);assert.equal(loan.equippedTo,0);assert.equal(lent.equippedTo,1);
 assert.ok(hidden.every(id=>!g.items.find(o=>o.uid===id).known));
 await assert.rejects(()=>g.act(0,{kind:"exchange"}),/unavailable/);
 await g.act(0,{kind:"tactic",uid:uid(g,0,"purchase")});
 assert.equal(worn.equippedTo,0);assert.ok(g.assertIntegrity());
});
test("Quartermaster can cancel, trade every hand card, trade only equipment and use the ability on a later turn",async()=>{
 let choose=()=>[];
 const g=await fixture({h0:"quartermaster",decide:(i,k,o)=>k==="exchange"?choose(o):base(i,k,o)});
 hands(g,["dodge","powerful_dodge"],[]);const original=g.players[0].hand.map(c=>c.uid);
 await g.act(0,{kind:"exchange"});assert.equal(g.moves,0);assert.deepEqual(g.players[0].hand.map(c=>c.uid),original);
 choose=opts=>opts.map(o=>o.id);
 await g.act(0,{kind:"exchange"});assert.equal(g.players[0].hand.length,2);assert.deepEqual(g.discard.map(c=>c.uid),original);
 await g.endTurn(0);await g.endTurn(1);hands(g,[],[]);
 assert.ok(!g.actions(0).some(a=>a.kind==="exchange"));
 const coins=equip(g,0,"blood_coin"),buckler=equip(g,0,"buckler");
 await g.act(0,{kind:"exchange"});assert.equal(g.players[0].hand.length,2);
 assert.ok([coins,buckler].every(o=>o.known&&o.equippedTo===null));assert.ok(g.assertIntegrity());
});
test("Quartermaster rejects duplicate or hidden selections without spending or revealing anything",async()=>{
 for(const invalid of ["duplicate","reserve"]){
  const g=await fixture({h0:"quartermaster",decide:(i,k,o,m,game)=>k==="exchange"?(invalid==="duplicate"?[o[0].id,o[0].id]:[game.reserves(0)[0].uid]):base(i,k,o)});
  hands(g,["heal"],[]);const deckSize=g.deck.length;
  await assert.rejects(()=>g.act(0,{kind:"exchange"}),/Invalid exchange selection/);
  assert.equal(g.moves,0);assert.equal(g.deck.length,deckSize);assert.equal(g.players[0].hand.length,1);
  assert.equal(g.discard.length,0);assert.ok(g.reserves(0).every(o=>!o.known));assert.ok(g.assertIntegrity());
 }
});
test("Quartermaster can draw across a reshuffle and conserves all physical cards",async()=>{
 const g=await fixture({h0:"quartermaster",decide:(i,k,o)=>k==="exchange"?o.map(x=>x.id):base(i,k,o)});
 hands(g,["counter","dodge"],[]);const gear=equip(g,0,"buckler");
 g.discard.push(...g.deck.splice(1));
 await g.act(0,{kind:"exchange"});assert.equal(gear.equippedTo,null);assert.equal(g.players[0].hand.length,3);
 assert.ok(g.log.some(l=>l.text.includes("shuffled into the shared deck")));assert.ok(g.assertIntegrity());
});
