const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function fixture(saved='{}',blocked=false) {
 const html=fs.readFileSync(process.env.CASINO_SOURCE||'index.html','utf8');
 const script=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
 const source=script.slice(0,script.lastIndexOf('    loadState();'));
 const nodes=new Map(); const node=()=>({style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},dataset:{},children:[],addEventListener(){},setAttribute(){},appendChild(x){this.children.push(x)},getBoundingClientRect(){return {left:0,top:0,width:10,height:10}},remove(){}});
 const $=key=>{if(!nodes.has(key))nodes.set(key,node());return nodes.get(key)};
 const timers=[];
 const context={document:{querySelector:$,querySelectorAll:()=>[],createElement:node},window:{},localStorage:{getItem(){return saved},setItem(){if(blocked)throw Error('quota')}},console,Math:Object.create(Math),Date,setTimeout:(f,ms)=>{timers.push({f,ms});return timers.length},clearTimeout(){},setInterval(){return 1},clearInterval(){},requestAnimationFrame(){},Audio:function(){this.play=()=>Promise.resolve()}};
 vm.createContext(context);
 vm.runInContext(source+'\nglobalThis.h={state,MACHINES,loadState,saveState,setMachine,changeBet,spin,evaluateThree,evaluateNeon,spinWheel,openWheel,claimDaily,checkBingo,symbolInfo: typeof symbolInfo === "function" ? symbolInfo : null};',context);
 vm.runInContext('runWinEffects=()=>{};celebrate=()=>{};playLobbyAnimation=()=>{};stopLobbyAnimation=()=>{};burstCoins=()=>{};burstSparks=()=>{};renderBonusWheel=()=>{};playMascotAnimation=()=>{};',context);
 return {h:context.h,context,nodes,$,timers};
}
test('machine and bet cannot change during an in-flight spin',async()=>{
 const {h,context}=fixture();let finish;
 context.pending=new Promise(r=>finish=r);
 vm.runInContext('spinAnimation=()=>pending;finalGrid=()=>[[5],[5],[5]];applyGrid=()=>{};markWinningSymbols=()=>{};',context);
 const running=h.spin();assert.equal(h.state.credits,1990);
 h.changeBet(1);h.setMachine('luxury');
 assert.equal(h.state.machine,'classic');assert.equal(h.state.bet,10);
 finish();await running;assert.equal(h.state.credits,2990);
});
test('rapid duplicate spins debit only once',async()=>{
 const {h,context}=fixture();let finish;context.pending=new Promise(r=>finish=r);
 vm.runInContext('spinAnimation=()=>pending;finalGrid=()=>[[1],[2],[3]];applyGrid=()=>{};clearWins=()=>{};',context);
 const a=h.spin();await h.spin();assert.equal(h.state.credits,1990);finish();await a;assert.equal(h.state.spinning,false);
});
test('blocked storage does not prevent gameplay',()=>{const {h}=fixture('{}',true);assert.doesNotThrow(()=>h.saveState());});
test('invalid saved values keep safe prototype defaults',()=>{
 for(const raw of ['null','{"credits":-500,"mascot":"missing","lastDaily":-9}','{invalid']) {
 const {h}=fixture(raw);h.loadState();assert.equal(h.state.credits,2000);assert.equal(h.state.mascot,'dealer');assert.ok(!h.state.lastDaily);
 }
});
test('daily bonus can be claimed once per 24 hours',()=>{const {h}=fixture();h.claimDaily();h.claimDaily();assert.equal(h.state.credits,2500);});
test('wheel cannot award multiple times for repeated activation',()=>{
 const {h,timers}=fixture();h.openWheel();h.spinWheel();h.spinWheel();assert.equal(timers.filter(x=>x.ms===4100).length,1);
});
test('symbol cells match the supplied art for Seven, Diamond and Lightning',()=>{
 const {h}=fixture();assert.ok(h.symbolInfo);
 assert.equal(h.symbolInfo(5,h.MACHINES.classic.sheet).frame,6);
 assert.equal(h.symbolInfo(6,h.MACHINES.luxury.sheet).frame,7);
 assert.equal(h.symbolInfo(0,h.MACHINES.neon.sheet).name,'Lightning');
 assert.equal(h.symbolInfo(0,h.MACHINES.neon.sheet).frame,8);
});
test('bingo recognizes rows, columns and both diagonals',()=>{
 const {h}=fixture();
 for(const cells of [Array.from({length:5},(_,i)=>[0,i]),Array.from({length:5},(_,i)=>[i,2]),Array.from({length:5},(_,i)=>[i,i]),Array.from({length:5},(_,i)=>[i,4-i])]) {
 h.state.bingoMarks=Array.from({length:5},()=>Array(5).fill(false));for(const [r,c] of cells)h.state.bingoMarks[r][c]=true;assert.equal(h.checkBingo(),true);
 }
});
test('all 1,458 three-reel outcomes match the fixed simulated pay schedules',()=>{
 const {h}=fixture();h.state.bet=10;
 const tables={classic:[12,8,8,20,50,100,8,8,75],luxury:[8,8,8,8,70,100,240,150,180]};
 for(const [key,pays] of Object.entries(tables))for(let a=0;a<9;a++)for(let b=0;b<9;b++)for(let c=0;c<9;c++) {
   const expected=a===b&&b===c ? pays[a]*10 : [a,b,c].filter(x=>x===0).length>=2 ? 30 : 0;
   assert.equal(h.evaluateThree([[a],[b],[c]],h.MACHINES[key]).win,expected,`${key}: ${a},${b},${c}`);
 }
});
test('seven all-wild Neon paylines sum correctly',()=>{const {h}=fixture();h.state.bet=20;assert.equal(h.evaluateNeon(Array.from({length:5},()=>[8,8,8])).win,7*80*3*20);});
test('insufficient simulated credits never debit or start a spin',async()=>{const {h}=fixture();h.state.credits=4;await h.spin();assert.equal(h.state.credits,4);assert.equal(h.state.spinning,false);});
test('wheel locks bet and pays its captured amount exactly once',()=>{
 const {h,context,timers}=fixture();context.Math.random=()=>0;h.openWheel();h.spinWheel();h.changeBet(1);h.setMachine('luxury');
 assert.equal(h.state.bet,10);assert.equal(h.state.machine,'classic');
 timers.find(x=>x.ms===4100).f();assert.equal(h.state.credits,2020);
 h.spinWheel();assert.equal(timers.filter(x=>x.ms===4100).length,1);
 timers.find(x=>x.ms===1800).f();assert.equal(h.state.wheelOpen,false);assert.equal(h.state.wheelSpinning,false);
});
test('each sheet maps every canonical symbol to one unique existing cell',()=>{const {h}=fixture();for(const m of Object.values(h.MACHINES)){const cells=Array.from({length:9},(_,i)=>h.symbolInfo(i,m.sheet).frame);assert.deepEqual([...cells].sort(),[0,1,2,3,4,5,6,7,8]);}});
