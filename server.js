
const express=require("express"),http=require("http"),{Server}=require("socket.io"),crypto=require("crypto");
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.static(__dirname));
const rooms=new Map(),makeCode=()=>crypto.randomBytes(3).toString("hex").slice(0,4).toUpperCase();
function view(r,id){return {code:r.code,host:r.host,phase:r.phase,round:r.round,message:r.message,
players:[...r.players.values()].map(p=>({id:p.id,name:p.name,alive:p.alive,role:p.id===id?p.role:null,team:p.id===id?p.team:null})),
voted:Object.keys(r.votes).includes(id),voteCount:Object.keys(r.votes).length};}
function broadcast(r){for(const p of r.players.values())io.to(p.id).emit("state",view(r,p.id));}
function finish(r){let a=[...r.players.values()].filter(p=>p.alive),m=a.filter(p=>p.team==="mafia").length,c=a.length-m;
if(!m||m>=c){r.phase="ended";r.message=!m?"هاوڵاتیان سەرکەوتن!":"مافیا سەرکەوتن!";return true;}return false;}
io.on("connection",s=>{
s.on("create",({name},cb)=>{if(!name?.trim())return cb({error:"تکایە ناو بنووسە."});let code;do code=makeCode();while(rooms.has(code));
let p={id:s.id,name:name.trim().slice(0,18),alive:true};let r={code,host:s.id,players:new Map([[s.id,p]]),phase:"lobby",round:0,votes:{},night:{},message:"هاوڕێکانت بانگهێشت بکە بە کۆدی ژوور."};rooms.set(code,r);s.join(code);cb({ok:true,code});broadcast(r);});
s.on("join",({name,code},cb)=>{let r=rooms.get((code||"").toUpperCase());if(!r)return cb({error:"کۆدی ژوور نەدۆزرایەوە."});if(r.phase!=="lobby")return cb({error:"یاری دەستی پێکردووە."});if(r.players.size>=12)return cb({error:"ژوور پڕە."});if(!name?.trim())return cb({error:"ناو بنووسە."});if([...r.players.values()].some(p=>p.name.toLowerCase()===name.trim().toLowerCase()))return cb({error:"ئەم ناوە پێشتر بەکارهاتووە."});r.players.set(s.id,{id:s.id,name:name.trim().slice(0,18),alive:true});s.join(r.code);cb({ok:true});broadcast(r);});
s.on("start",()=>{let r=[...rooms.values()].find(x=>x.players.has(s.id));if(!r||r.host!==s.id||r.phase!=="lobby"||r.players.size<6)return;
let ps=[...r.players.values()],roles=ps.length<=7?["مافیا","مافیا","پۆلیس","دکتۆر","هاوڵاتی","هاوڵاتی"]:["مافیا","مافیا","مافیا","پۆلیس","دکتۆر","پشکنەر","هاوڵاتی","هاوڵاتی","هاوڵاتی","هاوڵاتی","هاوڵاتی","هاوڵاتی"];
roles=roles.slice(0,ps.length);for(let i=roles.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[roles[i],roles[j]]=[roles[j],roles[i]];}
ps.forEach((p,i)=>{p.role=roles[i];p.team=roles[i]==="مافیا"?"mafia":"town";});r.phase="night";r.round=1;r.message="شەو هاتووە. کردارەکان بە نهێنی ئەنجام بدەن.";broadcast(r);});
s.on("nightAction",({target})=>{let r=[...rooms.values()].find(x=>x.players.has(s.id));if(!r||r.phase!=="night")return;let p=r.players.get(s.id),t=r.players.get(target);if(!p?.alive||!t?.alive||p.id===t.id||r.night[p.id])return;if(!["مافیا","پۆلیس","دکتۆر"].includes(p.role))return;
r.night[p.id]={role:p.role,target};let needed=[...r.players.values()].filter(x=>x.alive&&["مافیا","پۆلیس","دکتۆر"].includes(x.role));if(needed.every(x=>r.night[x.id])){
let kill=Object.values(r.night).find(x=>x.role==="مافیا")?.target,save=Object.values(r.night).find(x=>x.role==="دکتۆر")?.target,check=Object.values(r.night).find(x=>x.role==="پۆلیس")?.target;
if(kill&&kill!==save)r.players.get(kill).alive=false;
if(check){let cop=[...r.players.values()].find(x=>x.role==="پۆلیس");if(cop)io.to(cop.id).emit("private",r.players.get(check).team==="mafia"?"پشکنین: ئەو یاریزانە مافیاست.":"پشکنین: ئەو یاریزانە مافیا نییە.");}
r.night={};r.votes={};if(!finish(r)){r.phase="day";r.message=kill===save?"دکتۆر کەسەکەی پاراست. گفتوگۆ دەست پێ بکەن.":"بەیانی هات. گفتوگۆ و دواتر دەنگدان."; }broadcast(r);
}else broadcast(r);});
s.on("vote",({target})=>{let r=[...rooms.values()].find(x=>x.players.has(s.id));if(!r||r.phase!=="day")return;let p=r.players.get(s.id),t=r.players.get(target);if(!p?.alive||!t?.alive||p.id===t.id||r.votes[p.id])return;r.votes[p.id]=target;
let alive=[...r.players.values()].filter(x=>x.alive);if(alive.every(x=>r.votes[x.id])){let tally={};Object.values(r.votes).forEach(id=>tally[id]=(tally[id]||0)+1);let sorted=Object.entries(tally).sort((a,b)=>b[1]-a[1]);if(sorted[0]&&(!sorted[1]||sorted[0][1]>sorted[1][1]))r.players.get(sorted[0][0]).alive=false;r.votes={};if(!finish(r)){r.phase="night";r.round++;r.night={};r.message="شەوی نوێ دەستی پێکرد.";}}broadcast(r);});
s.on("disconnect",()=>{for(let r of rooms.values())if(r.players.has(s.id)){r.players.delete(s.id);if(r.host===s.id)r.host=r.players.keys().next().value||null;if(!r.players.size)rooms.delete(r.code);else broadcast(r);}});
});
server.listen(process.env.PORT||3000);
