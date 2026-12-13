const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const ROOT=path.resolve(__dirname,".."),read=p=>fs.readFileSync(path.join(ROOT,p),"utf8");
function scripts(html){return [...html.matchAll(/<script id="([^"]+)">([\s\S]*?)<\/script>/g)].map(m=>({id:m[1],source:m[2]}));}
test("built demo has three valid embedded scripts and no external dependencies",()=>{
 const html=read("dist/index.html"),blocks=scripts(html);
 assert.deepEqual(blocks.map(b=>b.id),["game-data","game-engine","game-ui"]);
 blocks.forEach(b=>new vm.Script(b.source,{filename:b.id}));
 assert.ok(!/<script[^>]+src=|<link[^>]+stylesheet/i.test(html));
 assert.ok(!/\bimport\s+[^("]/.test(blocks[2].source));
 const context=vm.createContext({});vm.runInContext(blocks[0].source+";globalThis.artCount=Object.keys(ASSETS).length;globalThis.cardCount=DATA.shared_deck.reduce((n,c)=>n+c.copies,0);",context);
 const data=JSON.parse(read("src/cards.json"));
 const expectedArt=[...data.heroes,...data.equipment,...data.shared_deck].map(card=>card.id);
 expectedArt.push("board","citadel","griffin","armory","arena");
 assert.equal(context.artCount,expectedArt.length);assert.equal(context.cardCount,60);
 for(const id of expectedArt)assert.match(vm.runInContext("ASSETS["+JSON.stringify(id)+"]",context),/^data:image\/webp;base64,UklGR/);
});
test("each preview shows the selected card's art and rules and yields to reactions and enemy turns",()=>{
 const ui=read("src/ui.js"),data=JSON.parse(read("src/cards.json"));
 const ctx=vm.createContext({game:{turn:0,players:[{hand:[]}],defs:{}},selected:null,busy:false,pending:null,historyOpen:false,
  esc:String,illustration:id=>"<art-"+id+">"});
 vm.runInContext(ui.slice(ui.indexOf("function selectedCard()"),ui.indexOf("function openingArt()")),ctx);
 for(const card of data.shared_deck){
  const physical={uid:"card-"+card.slug,type:card.slug};
  ctx.game.players[0].hand.push(physical);
  ctx.game.defs[card.slug]=card;
  ctx.selected=physical.uid;
  const preview=ctx.previewCard(ctx.selectedCard());
  assert.ok(preview.includes("<art-"+card.id+">")&&preview.includes(card.rules)&&preview.includes(card.name));
 }
 for(const key of ["busy","pending","historyOpen"]){
  ctx[key]=true;assert.equal(ctx.selectedCard(),null);ctx[key]=false;
 }
 ctx.game.turn=1;assert.equal(ctx.selectedCard(),null);
 ctx.game.turn=0;ctx.game.over=true;assert.equal(ctx.selectedCard(),null);
 ctx.game.over=false;ctx.selected="discarded";assert.equal(ctx.selectedCard(),null);
});
test("gear prompts pair each choice with a matching inspect control without revealing reserve items",()=>{
 const ui=read("src/ui.js"),gear=JSON.parse(read("src/cards.json")).equipment;
 const ctx=vm.createContext({gearBy:Object.fromEntries(gear.map(g=>[g.slug,g])),esc:String,illustration:id=>"<art-"+id+">"});
 vm.runInContext(ui.slice(ui.indexOf("function gearPrompt("),ui.indexOf("function responseMarkup(")),ctx);
 const options=gear.slice(0,4).map(item=>({item}));
 const markup=ctx.gearOptions(options);
 assert.equal((markup.match(/data-option=/g)||[]).length,4);
 assert.equal((markup.match(/data-inspect=/g)||[]).length,4);
 options.forEach(({item},idx)=>{
  assert.ok(markup.includes('data-option="'+idx+'" aria-label="'+item.name));
  assert.ok(markup.includes('data-inspect="'+idx+'" aria-label="Inspect '+item.name));
 });
 assert.ok(!markup.includes(gear[4].id));
 assert.equal(ctx.gearPrompt("target_equipment",{type:"borrow"}),"Borrow one item");
 assert.equal(ctx.gearPrompt("target_equipment",{type:"disarm"}),"Disarm one item");
 assert.equal(ctx.gearPrompt("exchange",{}),"");
});
test("HTML download reconstructs a standalone fresh-start copy",async()=>{
 const html=read("dist/index.html"),blocks=scripts(html),style=html.match(/<style id="game-style">([\s\S]*?)<\/style>/)[1],parts={"game-style":style};
 for(const b of blocks)parts[b.id]=b.source;
 const ui=read("src/ui.js"),start=ui.indexOf("function downloadHTML(){"),stop=ui.indexOf("\nrenderSetup();",start);assert.ok(start>0&&stop>start);
 let captured,clicked=false,downloadName="";
 const document={getElementById:id=>({textContent:parts[id]}),createElement:()=>({set href(v){},set download(v){downloadName=v;},click(){clicked=true;}})};
 const ctx=vm.createContext({document,Blob,URL:{createObjectURL:b=>{captured=b;return"blob:test";},revokeObjectURL(){}},setTimeout:f=>f(),toast(){}});
 vm.runInContext(ui.slice(start,stop)+";downloadHTML();",ctx);
 assert.ok(clicked);assert.equal(downloadName,"hero_duel_demo.html");
 const copy=await captured.text();assert.equal(scripts(copy).length,3);scripts(copy).forEach(b=>new vm.Script(b.source));
 assert.ok(copy.includes('<div id="app"></div>'));assert.ok(!copy.includes("chatgpt.site"));assert.ok(copy.length>1500000);
});

