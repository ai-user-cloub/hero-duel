const test=require("node:test"),assert=require("node:assert/strict");
const {Game,seeded}=require("../src/engine.js"),DATA=require("../src/cards.json"),PRESETS=require("../src/presets.json");
const ORDER=DATA.challenge_opponents;
const decide=(i,k,opts)=>opts.find(o=>o.id===({counter:"pass",dodge:"hit",shield:"no",lens:"no",resupply:"no",spear:"skip",curse:"damage"}[k]))||opts.find(o=>o.healMode)||opts[0];
async function run(hero="berserker"){const g=new Game(DATA,{rng:seeded(2301),decide});await g.setupChallenge(hero,PRESETS[hero],ORDER,PRESETS,[true,true]);return g;}
test("challenge has all six distinct heroes and begins without a victory",async()=>{const g=await run();assert.deepEqual(g.challenge.order,["berserker","sentinel","duelist","trickster","alchemist","seer"]);assert.equal(g.challenge.wins,0);assert.equal(g.challenge.completed,false);assert.equal(g.players[1].hero,ORDER[0]);});
test("challenge rejects repeated or missing opponents",async()=>{const g=new Game(DATA);await assert.rejects(()=>g.setupChallenge("berserker",PRESETS.berserker,[...ORDER.slice(0,5),ORDER[0]],PRESETS));await assert.rejects(()=>g.setupChallenge("berserker",PRESETS.berserker,ORDER.slice(0,5),PRESETS));});
test("heal reward preserves HP, hand and player equipment, and refreshes opponent",async()=>{const g=await run();const own=g.items.find(e=>e.owner===0);own.equippedTo=0;own.known=true;const kept=g.players[0].hand.map(c=>c.uid),oldEnemy=g.players[1].hand.map(c=>c.uid);g.players[0].hp=3;g.players[0].seals.attack=100;g.players[0].whisky=3;g.players[0].axeBonus=2;g.defeat(1);assert.equal(g.challenge.completed,false);assert.equal(g.challenge.rewardPending,true);await g.advanceChallenge("heal");assert.equal(g.players[0].hp,4);assert.ok(kept.every(id=>g.players[0].hand.some(c=>c.uid===id)));assert.equal(g.players[0].hand.length,kept.length+2);assert.equal(g.items.find(e=>e.uid===own.uid).equippedTo,0);assert.equal(g.players[1].hero,ORDER[1]);assert.equal(g.players[1].hp,6);assert.equal(g.players[1].hand.length,4);assert.equal(Object.keys(g.players[0].seals).length,0);assert.equal(g.players[0].whisky,0);assert.equal(g.players[0].axeBonus,0);assert.equal(g.items.filter(e=>e.owner===1&&e.known).length,0);assert.ok(oldEnemy.every(id=>g.discard.some(c=>c.uid===id)));assert.ok(g.assertIntegrity());});
test("draw reward grants exactly two bonus cards, plus the normal turn draw",async()=>{const g=await run();const n=g.players[0].hand.length;g.players[0].hp=2;g.defeat(1);await g.advanceChallenge("draw");assert.equal(g.players[0].hp,2);assert.equal(g.players[0].hand.length,n+4);assert.ok(g.players[0].hand.length>5,"no forced discard between duels");assert.equal(g.challenge.history[0].reward,"draw");await assert.rejects(()=>g.advanceChallenge("draw"));});
test("recovery heals at most to maximum HP",async()=>{const g=await run();g.players[0].hp=6;g.defeat(1);await g.advanceChallenge("heal");assert.equal(g.players[0].hp,6);});
test("A thrown Ninja Star stays spent across Challenge encounters",async()=>{
 const g=new Game(DATA,{rng:seeded(2301),decide});
 await g.setupChallenge("trickster",["ninja_star","shield","twin_blades","blood_coin"],ORDER,PRESETS,[true,true]);
 const star=g.reserves(0).find(e=>e.slug==="ninja_star");
 star.equippedTo=0;star.known=true;
 await g.act(0,{kind:"star",item:star.uid});
 g.defeat(1);
 await g.advanceChallenge("heal");
 assert.equal(g.players[1].hero,ORDER[1]);
 assert.ok(g.items.includes(star));
 assert.equal(star.discarded,true);
 assert.ok(!g.reserves(0).includes(star));
 assert.ok(!g.actions(0).some(a=>a.kind==="star"));
 assert.ok(g.assertIntegrity());
});
test("borrowed items return before old enemy equipment is removed",async()=>{const g=await run();const playerItem=g.items.find(e=>e.owner===0),enemyItem=g.items.find(e=>e.owner===1);playerItem.equippedTo=1;playerItem.returnTurn=g.turnNo;enemyItem.equippedTo=0;enemyItem.returnTurn=g.turnNo;g.defeat(1);await g.advanceChallenge("heal");assert.equal(playerItem.equippedTo,0);assert.equal(playerItem.returnTurn,null);assert.ok(!g.items.includes(enemyItem));assert.equal(g.items.length,8);assert.equal(g.held(0).length,1);});
test("a defeat ends the run and cannot offer recovery",async()=>{const g=await run();g.defeat(0);assert.equal(g.challenge.failed,true);assert.equal(g.challenge.rewardPending,false);assert.equal(g.challenge.completed,false);assert.equal(g.challengeCleared,false);await assert.rejects(()=>g.advanceChallenge("heal"));});
test("only the sixth win awards Challenge Victory; exactly five recoveries",async()=>{const g=await run();for(let i=0;i<6;i++){assert.equal(g.players[1].hero,ORDER[i]);g.defeat(1);g.defeat(1);assert.equal(g.challenge.wins,i+1,"duplicate defeat cannot count twice");assert.equal(g.challenge.completed,i===5);assert.equal(g.challengeCleared,i===5);if(i<5){assert.equal(g.challenge.rewardPending,true);await g.advanceChallenge(i%2?"draw":"heal");g.assertIntegrity();}else{assert.equal(g.challenge.rewardPending,false);await assert.rejects(()=>g.advanceChallenge("draw"));}}assert.equal(g.challenge.history.length,6);assert.equal(g.challenge.history.filter(h=>h.reward!==null).length,5);});
test("recovery is not allowed during a duel or with an invalid choice",async()=>{const g=await run();await assert.rejects(()=>g.advanceChallenge("draw"));g.defeat(1);await assert.rejects(()=>g.advanceChallenge("both"));assert.equal(g.challenge.rewardPending,true);assert.equal(g.challenge.index,0);});
test("full AI challenge runs preserve all sixty cards through real combat and transitions",async()=>{let completed=0;for(let seed=0;seed<18;seed++){const hero=ORDER[seed%6],g=new Game(DATA,{rng:seeded(7700+seed)});await g.setupChallenge(hero,PRESETS[hero],ORDER,PRESETS,[true,true]);let guard=0;while(!g.challenge.failed&&!g.challenge.completed&&guard++<1000){if(g.over)await g.advanceChallenge(g.players[0].hp<5?"heal":"draw");else await g.runAI();g.assertIntegrity();}assert.ok(g.challenge.failed||g.challenge.completed);assert.equal(g.limbo.length,0);if(g.challenge.completed)completed++;}assert.ok(completed>0,"at least one seeded AI run defeats all six");});


test("Quartermaster unlocks only on a complete challenge and never adds a seventh encounter",async()=>{
 const fresh=new Game(DATA),q="quartermaster",b="berserker";
 for(const [a,z] of [[q,b],[b,q]])await assert.rejects(()=>fresh.setup(a,PRESETS[a],z,PRESETS[z]),/unlock Quartermaster/);
 await assert.rejects(()=>new Game(DATA).setupChallenge(q,PRESETS[q],ORDER,PRESETS),/unlock Quartermaster/);
 await assert.rejects(()=>new Game(DATA).setupChallenge(b,PRESETS[b],[...ORDER,q],PRESETS),/six different/);
 const solo=new Game(DATA,{rng:seeded(42)});await solo.setup(b,PRESETS[b],b,PRESETS[b],[true,true]);
 solo.defeat(1);assert.equal(solo.challengeCleared,false);
 const run=await new Game(DATA,{challengeCleared:true,rng:seeded(42)}).setupChallenge(q,PRESETS[q],ORDER,PRESETS,[true,true]);
 assert.equal(run.players[0].hero,q);assert.equal(run.challenge.order.length,6);assert.ok(!run.challenge.order.includes(q));
});
