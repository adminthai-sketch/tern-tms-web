const fs=require('fs');
for(const file of ['public/booking-manage.html','public/booking.html','public/booking-monitor.html']){
 let html=fs.readFileSync(file,'utf8');
 html=html.replace(/(src|href)="([^"?#]+\.(?:js|css))(?:\?[^" ]*)?"/g,(match,attr,url)=>/^https?:/.test(url)?match:`${attr}="${url}?v=20261123d"`);
 fs.writeFileSync(file,html);
}
