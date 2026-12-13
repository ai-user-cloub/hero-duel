import fs from "node:fs";import path from "node:path";
const root=path.resolve(import.meta.dirname,"..");
const read=n=>fs.readFileSync(path.join(root,n),"utf8");
const data=JSON.parse(read("src/cards.json")),assets=JSON.parse(read("src/assets.json")),presets=JSON.parse(read("src/presets.json"));
const sounds={};for(const name of ["card_draw","attack","dodge","equip","counter","disarm","victory"]){const f=path.join(root,"src/audio",name+".wav");if(fs.existsSync(f))sounds[name]="data:audio/wav;base64,"+fs.readFileSync(f).toString("base64");}
const payload="const DATA="+JSON.stringify(data)+";const ASSETS="+JSON.stringify(assets)+";const PRESETS="+JSON.stringify(presets)+";const SOUNDS="+JSON.stringify(sounds)+";";
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0c191f"><meta name="description" content="A playable 1v1 card duel. Choose a hero, prepare four secret equipment cards, and face an AI opponent."><title>Hero Duel - Playable Demo</title><style id="game-style">'+read("src/style.css")+'</style></head><body><div id="app"></div><dialog id="dialog"></dialog><div id="toast" class="toast" role="status"></div><script id="game-data">'+payload+'</script><script id="game-engine">'+read("src/engine.js")+'</script><script id="game-ui">'+read("src/ui.js")+'</script></body></html>';
fs.mkdirSync(path.join(root,"dist"),{recursive:true});fs.writeFileSync(path.join(root,"dist/index.html"),html);
console.log(JSON.stringify({file:"dist/index.html",bytes:Buffer.byteLength(html),artwork:Object.keys(assets).length,sharedCopies:data.shared_deck.reduce((a,c)=>a+c.copies,0)}));

