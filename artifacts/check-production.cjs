(async()=>{
 for(const path of ['/js/modules/booking/workspace-grid.js','/admin-container-sizes.html','/api/dispatch/fleet','/api/dispatch/handoffs?year=2026&month=11']){
  const response=await fetch('https://tern-tms-web-ecru.vercel.app'+path);
  const body=await response.text();
  let result;try{result=JSON.parse(body);}catch{}
  console.log(JSON.stringify({path,status:response.status,newGrid:body.includes('rowHeights: 52'),admin:body.includes('size-form'),success:result?.success,available:result?.available,message:result?.message}));
 }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
