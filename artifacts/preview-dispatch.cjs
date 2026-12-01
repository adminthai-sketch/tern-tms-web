const express=require('express'),fs=require('fs'),path=require('path');
const app=express();
const rows=[1,2,3].map((n)=>({id:n,order_id:'ORD-DEMO-'+n,booking_no:n===3?'DEMO-B':'DEMO-A',customer_id:n===3?2:1,customer_name:n===3?'DEMO Customer B':'DEMO Customer A',run_date:n===3?'2026-11-24':'2026-11-23',mode:'EXPORT',job_owner:'DEMO',container_size:'40HC',container_count:1,container_1_no:'DEMO'+n,container_2_no:n===1?'SECOND':'',origin:'Yard',factory:'Factory',destination:'Port',trip_fee:1000,trans_fee:2000,leg1_plate:'DEMO-01',leg1_driver:'Demo Driver',overall_status:'รอจัดรถ'}));
app.use('/api',(req,res)=>{
 if(req.method!=='GET')return res.status(405).json({success:false,message:'Read-only visual fixture'});
 if(req.path.includes('fleet'))return res.json({success:true,truckList:['DEMO-01'],driverList:['Demo Driver'],data:[[null,'DEMO-01','10W','Demo Driver']]});
 if(req.path.includes('shipments')||req.path.includes('bookings/search'))return res.json({success:true,data:rows});
 if(req.path.includes('container-sizes'))return res.json({success:true,schema_ready:true,data:[{size_name:'40HC',description:'ตู้สูง 40 ฟุต',is_active:true}]});
 res.json({success:true,data:[],settings:{}});
});
app.get(/\.html$/, (req,res,next)=>{
 const file=path.join(process.cwd(),'public',req.path);if(!fs.existsSync(file))return next();
 let html=fs.readFileSync(file,'utf8');
 html=html.replace('<head>','<head><script>localStorage.setItem("tms_user",JSON.stringify({id:0,username:"Visual fixture",role:"ADMIN",permissions:{admin:true}}));</script>');
 res.type('html').send(html);
});
app.use(express.static('public'));app.listen(3217,'127.0.0.1',()=>console.log('Read-only UI fixture listening on 3217'));
