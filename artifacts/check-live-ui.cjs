const checks=[
 ['/booking-manage.html','filter-adapter.js?v=20261123c'],
 ['/booking-list.html','filter-adapter.js?v=20261123c'],
 ['/js/modules/booking/multi-filters.js','เลือกทั้งหมด'],
 ['/js/modules/booking/workspace-export.js','บันทึกแล้วดาวน์โหลด Excel'],
 ['/js/session-login.js','การเข้าสู่ระบบหมดอายุ'],
 ['/admin.html','admin-shell.js?v=20261123c'],
 ['/admin-container-sizes.html','admin-shell.js?v=20261123c']
];
(async()=>{
 for(let attempt=1;attempt<=6;attempt++){
  const results=await Promise.all(checks.map(async([path,marker])=>{
   const response=await fetch('https://tern-tms-web-ecru.vercel.app'+path+'?verify='+Date.now());
   const body=await response.text();return {path,status:response.status,latest:response.status===200&&body.includes(marker)};
  }));
  console.log(JSON.stringify({attempt,results}));
  if(results.every(item=>item.latest))return;
  if(attempt<6)await new Promise(resolve=>setTimeout(resolve,10000));
 }
 process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
