const checks=[['/index.html',null],['/booking-monitor.html','operation-status.js?v=20261130'],['/js/modules/booking/workspace-stations.js','workspaceResolvePreviousCrew'],['/js/modules/booking/workspace-persistence.js','workspaceFinishEditing'],['/admin.html',"globalTruckTypes=result.truckTypes||{}"]];
(async()=>{
 for(let attempt=1;attempt<=6;attempt++){
  const results=await Promise.all(checks.map(async([path,marker])=>{
   const response=await fetch('https://tern-tms-web-ecru.vercel.app'+path+'?verify='+Date.now());const html=await response.text();
   const latest=marker?html.includes(marker):html.indexOf('id="menu-booking"')<html.indexOf('id="menu-monitor"');
   return {path,status:response.status,latest};
  }));
  console.log(JSON.stringify({attempt,results}));if(results.every(item=>item.status===200&&item.latest))return;
  if(attempt<6)await new Promise(resolve=>setTimeout(resolve,10000));
 }
 process.exitCode=1;
})().catch(error=>{console.error(error.message);process.exitCode=1;});
