// Almacén de récords en IndexedDB. Si el visor la bloquea, usa memoria (sin persistencia).
module.exports = `const REG=(function(){
  const mem={};let dbp=null;
  function abrir(){
    if(dbp)return dbp;
    dbp=new Promise(res=>{
      try{
        const r=indexedDB.open('rich_arcade',1);
        r.onupgradeneeded=()=>r.result.createObjectStore('kv');
        r.onsuccess=()=>res(r.result);
        r.onerror=()=>res(null);
        r.onblocked=()=>res(null);
      }catch(e){res(null)}
    });
    return dbp;
  }
  return {
    get(k,cb){
      abrir().then(db=>{
        if(!db)return cb(mem[k]);
        try{const q=db.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>cb(q.result);q.onerror=()=>cb(mem[k])}catch(e){cb(mem[k])}
      });
    },
    set(k,v){
      mem[k]=v;
      abrir().then(db=>{
        if(!db)return;
        try{db.transaction('kv','readwrite').objectStore('kv').put(v,k)}catch(e){}
      });
    }
  };
})();`;
