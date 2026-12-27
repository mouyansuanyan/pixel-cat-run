(() => {
 const P=window.PixelCat,S=P.state,c=S.cat,ui=P.ui,root=ui.host.shadowRoot,tail=root.querySelector('button');
 const store=globalThis.chrome?.storage?.local;
 const read=async()=>store?store.get({scores:[],player:'黑猫'}):JSON.parse(localStorage.getItem('catPractice')||'{"scores":[],"player":"黑猫"}');
 const save=async obj=>store?store.set(obj):localStorage.setItem('catPractice',JSON.stringify({...await read(),...obj}));
 function node(tag,css,text,parent=root){const el=document.createElement(tag);el.style.cssText=css;el.textContent=text||'';parent.append(el);return el}
 const base='position:fixed;background:#1b1b29;color:#fff;font:14px/1.7 system-ui;border:2px solid #fff;border-radius:13px;box-shadow:0 5px 20px #13132833;';
 const hud=node('div',base+'top:12px;left:50%;transform:translateX(-50%);padding:6px 17px;color:#ffe28b;font-variant-numeric:tabular-nums;white-space:nowrap');
 const panel=node('section',base+'right:14px;bottom:50px;width:min(278px,75vw);padding:16px;pointer-events:auto;max-height:70vh;overflow:auto');
 const hit=node('div','position:fixed;cursor:help;pointer-events:auto;width:36px;height:54px');
 hit.title='点击查看操作'; hit.onclick=e=>{e.stopPropagation();ui.showHint()};
 panel.hidden=hud.hidden=hit.hidden=true;
 const action=(text,fn)=>{const b=node('button','background:#ffe483;color:#191926;border:none;padding:6px 10px;border-radius:7px;cursor:pointer;font:bold 13px system-ui;',text,panel);b.onclick=fn;return b};
 let round=null,timeout,boardSeq=0;
 const secs=ms=>(ms/1000).toFixed(2)+' 秒';
 async function board(){
   const seq=++boardSeq;
   panel.hidden=false;panel.replaceChildren();
   action('关闭',()=>panel.hidden=true).style.float='right';
   node('b','font-size:17px;color:#ffe483','五鱼速吃 · 我的记录',panel);
   node('div','font-size:12px;margin:7px 0;padding:6px 8px;border-radius:7px;line-height:1.6;'+(P.license.isPro()?'color:#b9f5df;background:#1f5c4d55;border:1px solid #69d2b155':'color:#ffe6a3;background:#6b4b1e55;border:1px solid #ffd86b66'),!store?'试玩模式 · 记录只保存在当前页面':P.license.isPro()?'PRO 已解锁 · F 开局 / T 换肤 · 成绩只保存在本机':'🔒 PRO 专属未解锁 · 小鱼干挑战需要本机全权限口令，免费版只能基础跑酷',panel);
   const list=node('div','margin-top:10px','',panel);
   try{
    const {player,scores}=await read();if(seq!==boardSeq||panel.hidden||!list.isConnected)return;
     node('div','font-size:12px;color:#ffb9a8;font-weight:bold','本机个人榜 · 不联网',list);
    if(!scores.length)node('p','color:#c2c1db','还没有成绩，第一名虚位以待。',list);
    scores.slice(0,10).forEach(({name,ms},i)=>{const row=node('div','padding:4px;border-bottom:1px solid #ffffff22;display:flex;justify-content:space-between',`${i+1}. ${name}`,list);node('b','color:#84edd0',secs(ms),row)});
    const input=node('input','margin:12px 6px 0 0;width:55%;padding:6px;border-radius:6px;border:0','',panel);input.value=player;input.maxLength=10;input.placeholder='下局昵称';
    action('换玩家',async()=>{try{await save({player:input.value.trim()||'黑猫'});panel.hidden=true;ui.toast('下局昵称已保存')}catch{ui.toast('昵称保存失败')}});
     node('div','font-size:12px;color:#bdbbd4;margin-top:8px','无需登录 · 不收集、不上传成绩 · 同名只记最快一次 · 1.8 秒内连吃有连击提示',panel);
   }catch{list.textContent='无法读取本机记录'}
 }
 tail.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();if(panel.hidden)board();else panel.hidden=true});
 window.addEventListener('pointerdown',e=>{if(!e.composedPath().includes(ui.host))panel.hidden=true},true);
 P.on('cat:render',e=>{hit.hidden=false;hit.style.transform=`translate(${Math.round(e.dx-scrollX+12)}px,${Math.round(e.dy-scrollY+12)}px)`});
 hit.style.left=hit.style.top='0';
 function stop(){round=null;clearTimeout(timeout);hud.hidden=true}
 P.on('mode:reset',()=>{stop();hit.hidden=panel.hidden=true});
 P.on('license:change',()=>{if(!P.license.isPro())stop();if(!panel.hidden)board()});
 // 从脚下出发，只连双向可跳的短边；长平台沿线设多个采样点。
 function spawn(){
   P.scan();const x=c.x+30,y=c.y+70,points=[];
   for(const p of S.platforms){
     if(p.y<scrollY+75||p.y>scrollY+innerHeight-5)continue;
     const a=Math.max(scrollX+32,p.x1),b=Math.min(scrollX+innerWidth-32,p.x2);
     if(b<a)continue;
     const n=Math.ceil((b-a)/78);
     for(let i=0;i<=n;i++)points.push({x:a+(b-a)*i/(n||1),y:p.y,p});
     if(points.length>1600)break;
   }
   const queue=[{x,y}],choices=[];
   for(const a of queue)for(const b of points){
     if(b.seen||Math.abs(a.y-b.y)>135||Math.abs(a.x-b.x)>155)continue;
     b.seen=true;queue.push(b);if(Math.hypot(b.x-x,b.y-y)>66)choices.push(b);
   }
   const fish=[];
   while(choices.length&&fish.length<5){const f=choices.splice(Math.floor(Math.random()*choices.length),1)[0];if(fish.every(q=>Math.hypot(q.x-f.x,q.y-f.y)>64))fish.push(f)}
   return fish;
 }
 let loading=false;
 async function start(){
   if(loading)return;
   if(round){stop();ui.toast('本局已取消');return}
   if(!c.onGround){ui.toast('落地后再按 F 开始');return}
   loading=true;
   try{
     const {player}=await read();if(!S.playing||S.hidden||!P.license.isPro())return;
     const fish=spawn();if(fish.length<5){ui.toast('可达位置不足，换到文字多的区域再试');return}
      stop();panel.hidden=true;hud.hidden=false;round={fish,player,start:performance.now(),combo:0,lastCatch:0};
   }catch{ui.toast('无法读取玩家信息')}finally{loading=false}
 }
 ui.onKey(e=>{
   if(e.code==='Escape'&&!panel.hidden){panel.hidden=true;return true}
   if(e.code==='KeyR')stop();
   if(!['KeyF','KeyT'].includes(e.code))return false;
   if(e.repeat)return true;
   if(!P.license.isPro()){
     ui.toast(e.code==='KeyF'?'🔒 小鱼干挑战是 Pro 专属内容，点工具栏猫咪图标查看解锁':'🔒 橘猫、白猫、奶牛猫是 Pro 专属皮肤，免费版使用经典黑猫');
     board();return true
   }
   if(e.code==='KeyF'){start();return true}return false;
 });
 async function finish(name,ms){
   round=null;hud.textContent=`吃光啦！ ${secs(ms)} · F 再来`;timeout=setTimeout(()=>hud.hidden=true,4000);
    if(P.audio)P.audio.play('win');
   try{const {scores}=await read();if(scores.some(r=>r.name===name&&r.ms<=ms))return;
    const rows=scores.filter(r=>r.name!==name);rows.push({name,ms});await save({scores:rows.sort((a,b)=>a.ms-b.ms).slice(0,100)});
    if(!panel.hidden)board();
   }catch{ui.toast('本局成绩保存失败')}
 }
 P.on('scanned',ps=>{if(round&&round.fish.some(f=>!ps.some(p=>Math.abs(p.y-f.y)<2&&p.x1<=f.x&&p.x2>=f.x))){stop();ui.toast('平台发生变化，按 F 重新开局')}});
 P.on('tick',()=>{
   if(!round)return;
   const now=performance.now(),ms=Math.round(now-round.start);
   round.fish=round.fish.filter(f=>{
     if(Math.abs(f.x-c.x-30)>25||Math.abs(f.y-18-c.y-41)>34)return true;
     // 纯反馈连击：1.8 秒内接到下一根即累计，不改变用时，保证榜单计时规则一致。
     round.combo=now-round.lastCatch<=1800?(round.combo||1)+1:1;round.lastCatch=now;
     P.fx.sparkle(f.x,f.y-18,8);
     if(round.fish.length>1&&P.audio)P.audio.play(round.combo>=2?'combo':'eat');
     return false;
   });
   const streak=round.combo>=2?`  ·  连吃 ×${round.combo}`:'';
   hud.textContent=`小鱼干 ${5-round.fish.length}/5${streak}  ·  ${secs(ms)}  ·  F 取消`;
   if(!round.fish.length)finish(round.player,ms);
 });
 const art=['....####...','#..#yyyy#..','###ywwyyy#.','#oyyyyyyky#','###oooooo#.','#..#ooo#...','....###....'];
 P.on('draw:front',ctx=>{if(!round)return;for(const f of round.fish){
   const x=Math.round(f.x-scrollX)-11,y=Math.round(f.y-scrollY-25+3*Math.sin(performance.now()/220+f.x));
   art.forEach((row,j)=>[...row].forEach((v,i)=>{if(v==='.')return;ctx.fillStyle=({'#':'#49253b',w:'#fffbdc',y:'#ffcd50',o:'#ff804c',k:'#191929'})[v];ctx.fillRect(x+i*2,y+j*2,2,2)}));
 }});
})();
