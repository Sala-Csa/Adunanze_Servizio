// Dati condivisi: accesso con Firebase Authentication, salvataggio in Cloud Firestore.
{
const $=i=>document.getElementById(i),COLL=['settimane','anni','impostazioni'];
const mostra=(t,err)=>{$('accMsg').textContent=t;$('accMsg').className=err?'err':''};
let pronto;const db$=new Promise(r=>pronto=r);
// Sul telefono apre il menu Condividi (Salva in File, WhatsApp, Stampa); sul computer scarica.
const downloads={async save({filename,data}){
  const blob=data instanceof Blob?data:new Blob([data]),tipo=filename.endsWith('.pdf')?'application/pdf':'application/json';
  const f=new File([blob],filename,{type:tipo});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]})){
    try{await navigator.share({files:[f]});return{status:'saved'}}catch(e){if(e.name==='AbortError')throw{code:'declined'}}
  }
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  return{status:'saved'};
}};
window.claude={use:async n=>n==='db'?db$:n==='downloads'?downloads:null};
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

const cfg=window.firebaseConfig;
if(!cfg||!cfg.apiKey||Object.values(cfg).includes('INCOLLA_QUI')){
  $('avviso').hidden=true;$('accesso').hidden=false;$('accScelta').hidden=$('accForm').hidden=$('creaForm').hidden=true;
  mostra('Manca la configurazione: incolla i valori di Firebase nel file firebase-config.js.',1);
}else{
  firebase.initializeApp(cfg);
  const auth=firebase.auth(),fs=firebase.firestore();auth.languageCode='it';
  const memoria=fs.enablePersistence({synchronizeTabs:true}).catch(()=>{}); // funziona anche senza rete
  const attendi=(p,ms)=>Promise.race([p,new Promise(r=>setTimeout(r,ms))]);
  const negato=()=>{$('avviso').hidden=true;$('accesso').hidden=false;$('accScelta').hidden=$('accForm').hidden=$('creaForm').hidden=true;$('esciNo').hidden=false;mostra('Il codice è giusto, ma Firebase blocca i dati: controlla le regole di Firestore.',1)};
  const db={
    // Senza rete la scrittura resta in coda sul telefono e parte appena torna la connessione.
    doc:p=>({set:v=>attendi(fs.doc(p).set(v),4000)}),
    collection:c=>({onSnapshot(cb,err){
      let t,ultimo;
      const dai=(s,cache)=>cb({metadata:{fromCache:cache},docs:s.docs.map(d=>({id:d.id,data:()=>d.data()}))});
      return fs.collection(c).onSnapshot({includeMetadataChanges:true},s=>{
        ultimo=s;clearTimeout(t);
        if(!s.metadata.fromCache)return dai(s,false);
        dai(s,true);
        // rete assente: si lavora con la copia già scaricata, mai con una vuota
        if(s.docs.length)t=setTimeout(()=>dai(ultimo,false),2500);
      },e=>{if(e.code==='permission-denied')negato();err?.(e)});
    }})
  };
  const UTENTE='adunanze@example.com'; // account comune: la password è il codice di 6 cifre
  const NO='Codice non corretto. Se non l’hai ancora creato, tocca Indietro e poi “Prima volta”.',ERR={'auth/configuration-not-found':'Su Firebase apri Authentication, tocca Inizia e attiva “Email/Password”.','auth/admin-restricted-operation':'Su Firebase la registrazione è disattivata: riattivala per creare il codice.','auth/invalid-credential':NO,'auth/wrong-password':NO,'auth/user-not-found':NO,'auth/invalid-login-credentials':NO,'auth/too-many-requests':'Troppi tentativi: riprova tra qualche minuto.','auth/network-request-failed':'Connessione assente: riprova.','auth/operation-not-allowed':'Su Firebase attiva prima “Email/Password” in Authentication.'};
  const errore=e=>mostra(ERR[e.code]||'Accesso non riuscito ('+(e.code||'errore')+').',1);
  // Il codice si crea dall'app una volta sola. Nessun invio automatico: si parte solo dal pulsante.
  const vista=v=>{for(const x of['accScelta','accForm','creaForm'])$(x).hidden=x!==v;for(const x of['codice','nuovo1','nuovo2'])$(x).value='';mostra('')};
  $('vaiEntra').onclick=()=>{vista('accForm');$('codice').focus()};
  $('vaiCrea').onclick=()=>{vista('creaForm');$('nuovo1').focus()};
  document.querySelectorAll('.indietro').forEach(b=>b.onclick=()=>vista('accScelta'));
  document.querySelectorAll('.cod').forEach(x=>x.oninput=()=>{const n=x.value.replace(/\D/g,'');if(n!==x.value)x.value=n});
  const facile=c=>/^(\d)\1+$/.test(c)||'01234567890'.includes(c)||'09876543210'.includes(c);
  const prova=async(form,fn)=>{const b=form.querySelector('.on');b.disabled=true;mostra('Controllo…');try{await fn();mostra('')}catch(x){errore(x);if(x.code==='auth/email-already-in-use'){vista('accForm');mostra('Il codice è già stato creato: scrivilo qui per entrare.',1)}}b.disabled=false};
  $('accForm').onsubmit=e=>{e.preventDefault();const c=$('codice').value;
    if(!/^\d{6}$/.test(c))return mostra('Il codice ha 6 cifre.',1);
    prova(e.target,()=>auth.signInWithEmailAndPassword(UTENTE,c))};
  $('creaForm').onsubmit=e=>{e.preventDefault();const c=$('nuovo1').value;
    if(!/^\d{6}$/.test(c))return mostra('Servono 6 cifre.',1);
    if(facile(c))return mostra('Troppo facile da indovinare: scegline un altro.',1);
    if(c!==$('nuovo2').value)return mostra('I due codici sono diversi.',1);
    prova(e.target,()=>auth.createUserWithEmailAndPassword(UTENTE,c))};
  const esci=async()=>{if(!confirm('Vuoi uscire? I dati vengono tolti da questo dispositivo e restano su Firebase.'))return;
    if(await attendi(fs.waitForPendingWrites().then(()=>1),4000)!==1&&!confirm('Alcune modifiche non sono ancora state inviate. Se esci ora le perdi. Esci lo stesso?'))return;
    await auth.signOut();try{await fs.terminate();await fs.clearPersistence()}catch{}location.reload()};
  $('esci').onclick=$('esciNo').onclick=esci;
  let dentro=false;
  auth.onAuthStateChanged(async u=>{
    if(u&&!dentro){dentro=true;$('accesso').hidden=true;$('avviso').hidden=false;await memoria;pronto(db)}
    else if(!u&&!dentro){$('avviso').hidden=true;$('accesso').hidden=false}
    else if(!u&&dentro)location.reload();
  });

  /* copia dei dati */
  const file=$('fileDati'),dice=t=>document.querySelectorAll('.msgDati').forEach(e=>e.textContent=t);
  document.querySelectorAll('.importa').forEach(b=>b.onclick=()=>file.click());
  const leggi=async()=>{const S={};for(const c of COLL)(await fs.collection(c).get()).forEach(d=>S[c+'/'+d.id]=d.data());return S};
  $('esporta').onclick=async()=>{try{await downloads.save({filename:'adunanze-copia-dati.json',data:JSON.stringify(await leggi(),null,1)})}catch(e){if(e.code!=='declined')dice('Copia non salvata, riprova.')}};
  file.onchange=async()=>{
    try{
      let n;try{n=JSON.parse(await file.files[0].text())}catch{}
      const ok=n&&typeof n==='object'&&!Array.isArray(n)&&Object.keys(n).length&&Object.entries(n).every(([k,v])=>/^(anni\/\d{4}|settimane\/\d{4}-\d\d-\d\d|impostazioni\/(elenchi|tab-[a-z0-9]+))$/.test(k)&&v&&typeof v==='object'&&!Array.isArray(v));
      if(!ok)return dice('Questo file non è una copia dei dati valida.');
      if(!navigator.onLine)return dice('Per caricare una copia serve la connessione.');
      const ora=await leggi();
      if(Object.keys(n).some(k=>ora[k]&&/^settimane|\/tab-/.test(k))&&!confirm('Alcune date o tabelle esistono già. La copia le sostituisce per tutti e due. Continuo?'))return;
      dice('Carico la copia…');
      const voci=Object.entries(n);
      for(let i=0;i<voci.length;i+=400){const b=fs.batch();voci.slice(i,i+400).forEach(([k,v])=>b.set(fs.doc(k),v));await b.commit()}
      dice('Copia caricata.');
    }catch(e){dice('Copia non caricata, riprova.')}finally{file.value=''}
  };
}
}
