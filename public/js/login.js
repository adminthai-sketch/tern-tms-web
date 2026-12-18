(function(){
    const reauth=new URLSearchParams(location.search).get('reauth')==='1';
    document.addEventListener('DOMContentLoaded',()=>{
        window.TmsWelcomeState?.clear();
        // A remembered display name is not proof that the server session is valid.
        let user;try{user=JSON.parse(localStorage.getItem('tms_user')||'null');}catch{}
        if(user?.username)document.getElementById('username').value=user.username;
        if(reauth){
            const notice=document.getElementById('login-notice');notice.classList.remove('hidden');
            notice.textContent='เข้าสู่ระบบด้วยบัญชีเดิม แล้วกลับไปแท็บงานเดิมเพื่อกดบันทึกหรือรับช่วงอีกครั้ง ข้อมูลที่กรอกในแท็บเดิมยังอยู่';
        }
    });
    window.handleLogin=async function(event){
        event.preventDefault();
        const button=document.getElementById('btn-login'),error=document.getElementById('error-alert'),message=document.getElementById('error-msg');
        const username=document.getElementById('username').value.trim(),password=document.getElementById('password').value;
        const original=button.innerHTML;button.textContent='กำลังตรวจสอบ…';button.disabled=true;error.classList.add('hidden');
        try{
            const response=await fetch('/api/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
            const result=await response.json();if(!response.ok||!result.success)throw Error(result.message||'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง');
            if(!result.user?.id)throw Error('ข้อมูลบัญชีไม่ครบ กรุณาลองใหม่');
            localStorage.setItem('tms_user',JSON.stringify(result.user));document.getElementById('password').value='';
            if(reauth){
                document.getElementById('login-form').classList.add('hidden');document.getElementById('login-notice').classList.add('hidden');
                const success=document.getElementById('login-success');success.textContent='เข้าสู่ระบบแล้ว · กลับไปแท็บงานเดิมแล้วกดปุ่มที่ต้องการอีกครั้งได้เลย ไม่ต้องรีเฟรชแท็บงาน';success.classList.remove('hidden');
            }else {
                window.TmsWelcomeState?.mark(result.user);
                location.href='/index.html';
            }
        }catch(failure){message.textContent=failure.message||'ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้';error.classList.remove('hidden');}
        finally{button.innerHTML=original;button.disabled=false;}
    };
})();
