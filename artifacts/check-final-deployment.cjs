const checks=[
 ['/booking-manage.html','workspace-containers.js?v=20261123d'],
 ['/js/modules/booking/workspace-containers.js','workspaceSecondExpanded'],
 ['/js/modules/booking/workspace-grid.js','additional_notes'],
 ['/js/modules/booking/workspace-fleet-quick.js','บันทึกในข้อมูลหลัก'],
 ['/js/booking-phase1.js',"renderContainerRows([{ qty: '', size: '' }])"]
];
(async()=>{
 for(let attempt=1;attempt<=6;attempt++){
  const results=await Promise.all(checks.map(async([path,marker])=>{
   const response=await fetch('https://tern-tms-web-ecru.vercel.app'+path+'?verify='+Date.now());
   return {path,status:response.status,latest:(await response.text()).includes(marker)};
  }));
  console.log(JSON.stringify({attempt,results}));
  if(results.every(item=>item.status===200&&item.latest))break;
  if(attempt===6)throw Error('Deployment has not updated');
  await new Promise(resolve=>setTimeout(resolve,10000));
 }
 for(const path of ['/api/dispatch/handoffs?year=2026&month=11','/api/dispatch/fleet']){
  const response=await fetch('https://tern-tms-web-ecru.vercel.app'+path),body=await response.json();
  console.log(JSON.stringify({path,status:response.status,success:body.success,available:body.available}));
  if(!response.ok||!body.success)throw Error('API verification failed');
 }
 const response=await fetch('https://tern-tms-web-ecru.vercel.app/api/dispatch/fleet/quick',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
 console.log(JSON.stringify({path:'/api/dispatch/fleet/quick',unauthenticatedStatus:response.status}));
 if(response.status!==401)throw Error('Quick-add permission check failed');
})().catch(error=>{console.error(error.message);process.exitCode=1;});
