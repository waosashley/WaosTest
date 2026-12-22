// Se inyecta en el único bloque script que ejecuta el visor.
module.exports = `
function arrastre(canvas, inicio, mover, soltar, cancelar){
  let activo=null;
  const noPasivo={passive:false};
  function empezar(tipo,id,p,e){
    if(activo||!inicio(p))return false;
    activo={tipo,id};
    e.preventDefault();
    return true;
  }
  function seguir(tipo,id,p,e,fin){
    if(!activo||activo.tipo!==tipo||activo.id!==id)return;
    e.preventDefault();
    if(fin)activo=null;
    (fin?soltar:mover)(p);
  }
  function abortar(tipo,id){
    if(!activo||(tipo&&(activo.tipo!==tipo||activo.id!==id)))return;
    activo=null;
    cancelar();
  }

  // En visores con Touch Events, usa el dedo real y no su PointerEvent duplicado.
  const tactil='ontouchstart' in window;
  canvas.addEventListener('touchstart',e=>{
    for(const p of Array.from(e.changedTouches)){if(empezar('touch',p.identifier,p,e))break}
  },noPasivo);
  window.addEventListener('touchmove',e=>{
    for(const p of Array.from(e.changedTouches))seguir('touch',p.identifier,p,e,false);
  },noPasivo);
  window.addEventListener('touchend',e=>{
    for(const p of Array.from(e.changedTouches))seguir('touch',p.identifier,p,e,true);
  },noPasivo);
  window.addEventListener('touchcancel',e=>{
    for(const p of Array.from(e.changedTouches))abortar('touch',p.identifier);
  });
  if(window.PointerEvent){
    canvas.addEventListener('pointerdown',e=>{
      if(e.button!==0||(tactil&&e.pointerType==='touch'))return;
      if(empezar('pointer',e.pointerId,e,e)&&e.isTrusted&&canvas.setPointerCapture){
        canvas.setPointerCapture(e.pointerId);
      }
    });
    window.addEventListener('pointermove',e=>seguir('pointer',e.pointerId,e,e,false));
    window.addEventListener('pointerup',e=>seguir('pointer',e.pointerId,e,e,true));
    window.addEventListener('pointercancel',e=>abortar('pointer',e.pointerId));
    canvas.addEventListener('lostpointercapture',e=>abortar('pointer',e.pointerId));
  }else{
    canvas.addEventListener('mousedown',e=>{if(e.button===0)empezar('mouse',0,e,e)});
    window.addEventListener('mousemove',e=>seguir('mouse',0,e,e,false));
    window.addEventListener('mouseup',e=>{if(e.button===0)seguir('mouse',0,e,e,true)});
    document.addEventListener('mouseleave',()=>abortar('mouse',0));
  }
  window.addEventListener('blur',()=>abortar());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)abortar()});
  return ()=>abortar();
}`;
