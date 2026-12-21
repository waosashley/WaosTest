module.exports = `
let AC=null;
function beep(f,d,type,vol){try{if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();const o=AC.createOscillator(),g=AC.createGain();o.type=type||'square';o.frequency.value=f;g.gain.value=vol||0.05;g.gain.exponentialRampToValueAtTime(0.0001,AC.currentTime+d);o.connect(g);g.connect(AC.destination);o.start();o.stop(AC.currentTime+d)}catch(e){}}
const SFX={
  jump:()=>beep(520,0.12,'square',0.05),
  shot:()=>beep(900,0.06,'triangle',0.03),
  parry:()=>{beep(880,0.1,'sine',0.08);setTimeout(()=>beep(1320,0.12,'sine',0.08),60)},
  hurt:()=>beep(150,0.25,'sawtooth',0.08),
  hit:()=>beep(300,0.08,'square',0.04),
  coin:()=>beep(1200,0.05,'square',0.03),
  pickup:()=>{beep(784,0.08,'triangle',0.07);setTimeout(()=>beep(1046,0.12,'triangle',0.07),70)},
  pink:()=>{beep(1046,0.15,'triangle',0.08);setTimeout(()=>beep(1568,0.15,'triangle',0.08),80)},
  win:()=>[523,659,784,1046].forEach((f,i)=>setTimeout(()=>beep(f,0.2,'square',0.06),i*120))
};
`;
