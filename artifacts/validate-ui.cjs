const fs=require('fs'),vm=require('vm');
const files=['public/js/modules/booking/multi-filters.js','public/js/modules/booking/filter-adapter.js','public/js/modules/booking/workspace-export.js','public/js/admin-shell.js','public/js/session-login.js'];
for(const file of files){const source=fs.readFileSync(file,'utf8');new vm.Script(source,{filename:file});if(source.split('\n').length>800)throw Error('Module too long: '+file);}
for(const file of ['public/admin.html','public/admin-container-sizes.html','public/booking-list.html','public/booking-manage.html']){
 const html=fs.readFileSync(file,'utf8');
 for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))if(match[1].trim())new vm.Script(match[1],{filename:file});
 for(const match of html.matchAll(/(?:src|href)="([^"?#]+\.(?:js|css))(?:\?[^" ]*)?"/g)){
  if(/^https?:/.test(match[1]))continue;
  const resource='public/'+match[1].replace(/^\//,'');if(!fs.existsSync(resource))throw Error('Missing asset '+resource);
 }
}
console.log('UI scripts parsed; local assets exist; new modules are below 800 lines.');
