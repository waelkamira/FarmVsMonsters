const DATABASE="farm-vs-monsters-studio";
const STORE="drafts";
const KEY="plant-selection";
function openDatabase(){
 if(typeof indexedDB==="undefined")return Promise.reject(new Error("المتصفح لا يدعم التخزين المحلي الدائم."));
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(DATABASE,1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE,{keyPath:"id"});};
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error("تعذر فتح التخزين المحلي."));
 });
}
export async function loadPlantSelectionDraft(){
 const db=await openDatabase();
 try{const tx=db.transaction(STORE,"readonly");return await new Promise((resolve,reject)=>{const request=tx.objectStore(STORE).get(KEY);request.onsuccess=()=>resolve(request.result?.payload||null);request.onerror=()=>reject(request.error||new Error("تعذر قراءة مسودة اختيار النباتات."));});}
 finally{db.close();}
}
export async function savePlantSelectionDraft(payload){
 const db=await openDatabase();
 try{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put({id:KEY,payload:{...payload,savedAt:new Date().toISOString()}});await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("تعذر حفظ مسودة اختيار النباتات."));tx.onabort=()=>reject(tx.error||new Error("أُلغي حفظ المسودة."));});}
 finally{db.close();}
}
export async function clearPlantSelectionDraft(){
 const db=await openDatabase();
 try{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).delete(KEY);await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("تعذر تحديث المسودة المحلية."));tx.onabort=()=>reject(tx.error||new Error("أُلغي تحديث المسودة."));});}
 finally{db.close();}
}
