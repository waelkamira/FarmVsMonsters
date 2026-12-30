"use client";
import {useEffect,useState} from "react";
import PlantSelectionEditor from "./PlantSelectionEditor.jsx";
import "../studio.css";
import "../single-image/single-image.css";
export default function PlantSelectionStudioGate(){
 const [checking,setChecking]=useState(true),[authenticated,setAuthenticated]=useState(false),[token,setToken]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{let active=true;fetch("/api/studio/session",{cache:"no-store",credentials:"same-origin"}).then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok&&response.status!==401)throw Error(data.error||"تعذر التحقق من جلسة Studio.");if(active&&response.ok&&data.authenticated===true)setAuthenticated(true);}).catch(e=>{if(active)setMessage(e.message);}).finally(()=>{if(active)setChecking(false);});return()=>{active=false;};},[]);
 async function connect(event){event.preventDefault();setBusy(true);setMessage("");try{const response=await fetch("/api/studio/session",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({token})});const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||"فشل تسجيل الدخول.");setAuthenticated(data.authenticated===true);setToken("");if(data.authenticated!==true)throw Error("لم يتم تأكيد جلسة Studio.");}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 if(checking)return <main className="ps-login" dir="rtl">جارٍ التحقق من جلسة Studio…</main>;
 if(!authenticated)return <main className="ps-login" dir="rtl"><h1>محرر «اختر نباتاتك!»</h1><form onSubmit={connect}><label>رمز الدخول<input type="password" value={token} onChange={e=>setToken(e.target.value)} autoComplete="current-password" required/></label><button disabled={busy||!token.trim()}>{busy?"جارٍ الدخول…":"دخول إلى المحرر"}</button>{message&&<p role="alert">{message}</p>}</form></main>;
 return <PlantSelectionEditor/>;
}
