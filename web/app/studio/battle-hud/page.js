"use client";

import {useEffect,useState} from "react";
import BattleHudEditor from "./BattleHudEditor.jsx";
import "../studio.css";
import "../../fx-studio/fx-studio.css";
import "../single-image/single-image.css";

export const metadata={title:"محرر شاشة المعركة | FarmVsMonsters Studio",description:"تصميم وتخصيص عناصر واجهة شاشة المعركة لكل مرحلة."};

export default function BattleHudEditorPage(){
 const [checking,setChecking]=useState(true);
 const [authenticated,setAuthenticated]=useState(false);
 const [token,setToken]=useState("");
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");

 useEffect(()=>{
  let active=true;
  fetch("/api/studio/session",{cache:"no-store",credentials:"same-origin"})
   .then(async response=>{
    const data=await response.json().catch(()=>({}));
    if(!response.ok&&response.status!==401)throw new Error(data.error||"تعذر التحقق من جلسة Studio.");
    if(active&&response.ok&&data.authenticated===true)setAuthenticated(true);
   })
   .catch(error=>{if(active)setMessage(error.message||"تعذر التحقق من جلسة Studio.");})
   .finally(()=>{if(active)setChecking(false);});
  return ()=>{active=false;};
 },[]);

 async function connect(event){
  event.preventDefault();
  setBusy(true);setMessage("");
  try{
   const response=await fetch("/api/studio/session",{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    credentials:"same-origin",
    body:JSON.stringify({token})
   });
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||"فشل تسجيل الدخول إلى Studio.");
   setAuthenticated(data.authenticated===true);
   setToken("");
   if(data.authenticated!==true)throw new Error("لم يتم تأكيد جلسة Studio.");
  }catch(error){setMessage(error.message||"تعذر تسجيل الدخول إلى Studio.");}
  finally{setBusy(false);}
 }

 if(checking)return <main className="fx-standalone" dir="rtl"><p role="status">جارٍ التحقق من جلسة Studio…</p></main>;
 if(!authenticated)return <main className="fx-standalone" dir="rtl">
  <header className="fx-standalone-head"><div><small>FARM VS MONSTERS · STUDIO / BATTLE HUD</small><h1>محرر شاشة المعركة</h1><p>يلزم تسجيل الدخول لفتح مسودة Studio الخاصة بالتصميم والمرحلة والأصول.</p></div></header>
  <form className="fx-login" onSubmit={connect}>
   <h2>تسجيل الدخول إلى Studio</h2>
   <p>استخدم رمز المسؤول نفسه المستخدم في بقية أدوات Studio.</p>
   <label>رمز الدخول<input type="password" value={token} onChange={event=>setToken(event.target.value)} autoComplete="current-password" required/></label>
   <button type="submit" disabled={busy||!token.trim()}>{busy?"جارٍ تسجيل الدخول…":"دخول إلى محرر شاشة المعركة"}</button>
   {message&&<p role="alert">{message}</p>}
  </form>
 </main>;
 return <BattleHudEditor/>;
}
