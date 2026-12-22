// Cada pareja es [semitonos desde Do, duración en pulsos].
const canciones = [
  { titulo: 'Noche de paz (Silent Night)', bpm: 96, notas: [
    [7,1.5],[9,.5],[7,1],[4,3],[7,1.5],[9,.5],[7,1],[4,3],
    [14,2],[14,1],[11,3],[12,2],[12,1],[7,3],
    [9,2],[9,1],[12,1.5],[11,.5],[9,1],[7,1.5],[9,.5],[7,1],[4,3],
    [9,2],[9,1],[12,1.5],[11,.5],[9,1],[7,1.5],[9,.5],[7,1],[4,3],
    [14,2],[14,1],[17,1.5],[14,.5],[11,1],[12,3],[16,3],
    [12,1],[7,1],[4,1],[7,1.5],[5,.5],[2,1],[0,3],
  ] },
  { titulo: 'Jingle Bells · estribillo', bpm: 116, notas: [
    [4,1],[4,1],[4,2],[4,1],[4,1],[4,2],[4,1],[7,1],[0,1.5],[2,.5],[4,4],
    [5,1],[5,1],[5,1.5],[5,.5],[5,1],[4,1],[4,1],[4,.5],[4,.5],[4,1],[2,1],[2,1],[4,1],[2,2],[7,2],
    [4,1],[4,1],[4,2],[4,1],[4,1],[4,2],[4,1],[7,1],[0,1.5],[2,.5],[4,4],
    [5,1],[5,1],[5,1.5],[5,.5],[5,1],[4,1],[4,1],[4,.5],[4,.5],[7,1],[7,1],[5,1],[2,1],[0,4],
  ] },
  { titulo: 'Deck the Halls · tema', bpm: 114, notas: [
    [12,1.5],[10,.5],[9,1],[7,1],[5,1],[7,1],[9,1],[5,1],
    [7,.5],[9,.5],[10,.5],[7,.5],[9,1.5],[7,.5],[5,1],[4,1],[5,2],
    [12,1.5],[10,.5],[9,1],[7,1],[5,1],[7,1],[9,1],[5,1],
    [7,.5],[9,.5],[10,.5],[7,.5],[9,1.5],[7,.5],[5,1],[4,1],[5,2],
    [7,1.5],[9,.5],[10,1],[7,1],[9,1.5],[10,.5],[12,1],[7,1],
    [9,.5],[11,.5],[12,1],[14,.5],[16,.5],[17,1],[16,1],[14,1],[12,2],
    [12,1.5],[10,.5],[9,1],[7,1],[5,1],[7,1],[9,1],[5,1],
    [14,.5],[14,.5],[14,.5],[14,.5],[12,1.5],[10,.5],[9,1],[7,1],[5,2],
  ] },
  { titulo: 'Pixel Sprint · original retro', bpm: 126, notas: [
    [0,.5],[4,.5],[7,.5],[12,.5],[11,1],[7,1],[2,.5],[5,.5],[9,.5],[14,.5],[12,1],[9,1],
    [4,.5],[7,.5],[11,.5],[16,.5],[14,1],[11,1],[5,.5],[9,.5],[12,.5],[17,.5],[16,1],[12,1],
    [12,.5],[14,.5],[16,1],[19,1],[16,1],[14,.5],[16,.5],[17,1],[14,1],[12,1],
    [11,.5],[12,.5],[14,1],[16,1],[11,1],[12,.5],[7,.5],[4,1],[0,2],
  ] },
];

const codigoRitmo = `
const canciones=${JSON.stringify(canciones)};
const selectorCancion=document.getElementById('cancion'), velocidad=document.getElementById('velocidad');
const modoRitmo=document.getElementById('modo-ritmo'), iniciarRitmo=document.getElementById('iniciar-ritmo');
const pista=document.getElementById('pista'), marcador=document.getElementById('marcador'), juicio=document.getElementById('juicio');
const VIAJE=1800;
let ritmo=false, partida=null, carriles=[];
canciones.forEach(({titulo},i)=>selectorCancion.add(new Option(titulo,i)));

function actualizarMarcador(p){
  marcador.textContent=p.puntos+' pts · Racha '+p.racha+' · '+p.aciertos+'/'+p.notas.length;
}
function cerrarPartida(texto){
  if(!partida)return;
  const p=partida;
  partida=null;
  cancelAnimationFrame(p.frame);
  pista.replaceChildren();
  iniciarRitmo.textContent='▶ Tocar de nuevo';
  selectorCancion.disabled=velocidad.disabled=false;
  juicio.textContent=texto || 'Fin · '+Math.round(p.aciertos*100/p.notas.length)+' % de aciertos · Mejor racha: '+p.mejor;
}
function ajustarCarriles(){
  const ids=new Set(canciones[Number(selectorCancion.value)].notas.map(([i])=>i));
  carriles=[...ids].sort((a,b)=>a-b);
  iniciarRitmo.textContent='▶ Empezar';
  marcador.textContent='';
  juicio.textContent='Toca la tecla cuando la nota llegue a la línea.';
  ajustarVista();
}
function ponerModo(){
  detener();
  cerrarPartida();
  ritmo=!ritmo;
  document.documentElement.classList.toggle('ritmo',ritmo);
  document.getElementById('ritmo-panel').hidden=!ritmo;
  pista.hidden=!ritmo;
  modoRitmo.setAttribute('aria-pressed',String(ritmo));
  modoRitmo.textContent=ritmo?'🎹 Piano libre':'🎵 Modo Ritmo';
  if(ritmo)ajustarCarriles();
  else ajustarVista();
}
function pintarRitmo(ahora){
  const p=partida;
  if(!p)return;
  const transcurrido=ahora-p.inicio;
  for(const nota of p.notas){
    if(nota.resuelta)continue;
    const falta=nota.cuando-transcurrido;
    if(falta < -p.ventana){
      nota.resuelta=true;
      nota.ficha.remove();
      p.racha=0;
      juicio.textContent='Se escapó '+nombre(nota.i);
      actualizarMarcador(p);
    }else if(falta<=VIAJE){
      if(!nota.ficha.isConnected)pista.appendChild(nota.ficha);
      nota.ficha.style.top=(92-falta/VIAJE*100)+'%';
    }else break;
  }
  if(transcurrido>=p.final && p.notas.every(n=>n.resuelta))cerrarPartida();
  else p.frame=requestAnimationFrame(pintarRitmo);
}
function empezarPartida(){
  if(partida){cerrarPartida('Partida detenida.');return;}
  detener();
  const cancion=canciones[Number(selectorCancion.value)], lento=velocidad.value==='lento';
  const paso=60000/cancion.bpm/(lento ? .75 : 1);
  let cuando=VIAJE;
  const lista=cancion.notas.map(([i,duracion])=>{
    const ficha=document.createElement('span');
    ficha.className='nota-caida';
    ficha.textContent=notas[i];
    ficha.style.left=((carriles.indexOf(i)+.5)*100/carriles.length)+'%';
    ficha.style.width=(76/carriles.length)+'%';
    const nota={i,cuando,ficha,resuelta:false};
    cuando+=duracion*paso;
    return nota;
  });
  partida={inicio:performance.now(),final:cuando,notas:lista,ventana:lento?230:160,puntos:0,racha:0,mejor:0,aciertos:0};
  actualizarMarcador(partida);
  selectorCancion.disabled=velocidad.disabled=true;
  iniciarRitmo.textContent='■ Detener';
  juicio.textContent='¡Prepárate!';
  partida.frame=requestAnimationFrame(pintarRitmo);
}
function puntuar(i){
  const p=partida;
  if(!p)return;
  const ahora=performance.now()-p.inicio;
  let elegida=null, diferencia=Infinity;
  for(const nota of p.notas){
    if(nota.cuando>ahora+p.ventana)break;
    const distancia=Math.abs(nota.cuando-ahora);
    if(!nota.resuelta&&nota.i===i&&distancia<=p.ventana&&distancia<diferencia){
      elegida=nota;diferencia=distancia;
    }
  }
  if(!elegida){
    p.racha=0;
    juicio.textContent='Fuera de tiempo';
  }else{
    elegida.resuelta=true;
    elegida.ficha.remove();
    p.aciertos++;
    p.racha++;
    p.mejor=Math.max(p.mejor,p.racha);
    const perfecta=diferencia<=p.ventana/2;
    p.puntos+=perfecta?100:60;
    juicio.textContent=perfecta?'¡Perfecto!':'Bien';
  }
  actualizarMarcador(p);
}
modoRitmo.onclick=ponerModo;
selectorCancion.onchange=ajustarCarriles;
iniciarRitmo.onclick=empezarPartida;
`;

module.exports = { canciones, codigoRitmo };
