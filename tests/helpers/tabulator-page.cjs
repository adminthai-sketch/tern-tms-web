const {createWindow}=require('./tabulator-dom.cjs'),fs=require('node:fs');
async function loadPage(page){
    const env=await createWindow(),{window}=env,created=[];
    window.location.href='http://tms.local/'+page+'.html?iv=TEST-IV&booking=BK-TEST&month=2026-12';
    window.localStorage.setItem('tms_user',JSON.stringify({id:1,username:'test',fullName:'ทดสอบ',role:'ADMIN',permissions:{billing:true,booking:true,dispatch:true,admin:true,monitor:true}}));
    window.tailwind={};window.confirm=()=>true;
    const writes=[];
    const record={id:1,order_id:'ORD-TEST',booking_no:'BK-TEST',iv_no:'TEST-IV',customer_name:'TEST',run_date:'2026-12-02',mode:'EXPORT',job_type:'CONTAINER',container_size:'40HC',container_count:1,leg1_plate:'A',container_1_no:'TEST123',trans_fee:1000,trip_fee:500,confirmed_stops:[],additional_revenue:[]};
    window.fetch=async(url,options={})=>{
        if(options.method&&!['GET','HEAD'].includes(options.method))writes.push({url,options});
        return {ok:true,status:200,json:async()=>({success:true,data:/\/(?:billing\/(?:iv-detail|shipments|iv-summary)|shipments|bookings\/search)(?:\?|$)/.test(String(url))?[record]:String(url)==='/api/users'?[[1,'test','ทดสอบ','','ADMIN','ACTIVE']]:[],settings:{},roleList:[],truckList:[],driverList:[],truckTypes:{},available:true,trucks:[],drivers:[],assignments:[]})};
    };
    const html=fs.readFileSync('public/'+page+'.html','utf8'),scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    window.document.write(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));window.document.close();
    await new Promise(resolve=>setTimeout(resolve,30));
    const Original=window.TmsGrid;window.TmsGrid=new Proxy(Original,{construct(target,args){const grid=Reflect.construct(target,args);created.push(grid);return grid;}});
    const code=[];
    for(const [,attrs,content]of scripts){
        const src=attrs.match(/src="([^"]+)"/)?.[1];
        if(src){
            if(/^https?:/.test(src)||src.includes('/vendor/')||src.includes('/js/grid/'))continue;
            const path='public/'+src.replace(/^\//,'').split('?')[0];if(fs.existsSync(path))code.push(fs.readFileSync(path,'utf8'));
        }else if(content.trim())code.push(content);
    }
    try{window.eval(code.join('\n;\n'));}catch(error){env.errors.push(error.stack);}
    window.document.dispatchEvent(new window.Event('DOMContentLoaded',{bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,130));
    for(const grid of created)if(!grid.destroyed)await grid.ready;
    const close=async()=>{for(const grid of created)if(!grid.destroyed)grid.destroy();await env.close();};
    return {...env,created,writes,close};
}
module.exports={loadPage};
