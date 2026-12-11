async function tmsAuthenticatedRequest(url,options={}) {
    let response=await fetch(url,{credentials:'same-origin',...options});
    if(response.status===401){tmsShowLoginRecovery();throw Error('การเข้าสู่ระบบหมดอายุ กด “เข้าสู่ระบบอีกครั้ง” บนแถบแจ้งเตือนเพื่อเปิดแท็บใหม่ แล้วกลับมากดอีกครั้ง ข้อมูลที่แก้ไขยังอยู่ในหน้านี้');}
    const result=await response.json();
    if(!response.ok||!result.success)throw Error(result.message||'บันทึกไม่สำเร็จ');
    tmsClearLoginRecovery();
    return result;
}
function tmsClearLoginRecovery(){if(typeof document!=='undefined')document.getElementById('tms-login-recovery')?.remove();}
function tmsShowLoginRecovery(){
    if(typeof document==='undefined'||!document.body||document.getElementById('tms-login-recovery'))return;
    const banner=document.createElement('div');banner.id='tms-login-recovery';banner.setAttribute('role','alert');
    banner.style.cssText='position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;width:min(700px,94vw);padding:14px 18px;border:1px solid #f1c56b;border-radius:12px;background:#fff8e7;color:#754711;box-shadow:0 8px 28px #0f172a30;font:13px/1.7 Prompt,sans-serif';
    const text=document.createElement('span');text.textContent='การเข้าสู่ระบบหมดอายุ · เก็บแท็บงานนี้ไว้ แล้วเข้าสู่ระบบด้วยบัญชีเดิมในแท็บใหม่ ';
    const link=document.createElement('a');link.href='/login.html?reauth=1';link.target='_blank';link.rel='noopener';link.textContent='เข้าสู่ระบบอีกครั้ง';link.style.cssText='display:inline-block;margin-left:8px;padding:6px 12px;border-radius:7px;background:#0f4c81;color:white;font-weight:500;text-decoration:none';
    banner.append(text,link);(document.querySelector('dialog[open]')||document.body).append(banner);
}
