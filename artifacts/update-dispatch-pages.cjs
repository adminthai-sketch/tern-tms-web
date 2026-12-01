const fs=require('fs');
for(const page of ['booking-list','booking-manage']){
 const path='public/'+page+'.html';let html=fs.readFileSync(path,'utf8');
 html=html.replace('</head>','<link rel="stylesheet" href="/css/multi-filters.css?v=20261123c">\n</head>');
 const first=page==='booking-list'?'    <script src="js/modules/booking/list.js':'<script src="js/modules/booking/manage.js';
 if(!html.includes(first))throw Error('Missing script marker '+page);
 html=html.replace(first,'<script src="/js/modules/booking/multi-filters.js?v=20261123c"></script>\n'+first);
 html=html.replace('</body>','<script src="/js/modules/booking/filter-adapter.js?v=20261123c"></script>\n</body>');
 html=html.replace(/v=20261123b/g,'v=20261123c');
 fs.writeFileSync(path,html);
}
for(const page of ['admin','admin-container-sizes']){
 const path='public/'+page+'.html';let html=fs.readFileSync(path,'utf8');
 html=html.replace('</head>','<link rel="stylesheet" href="/css/admin-shell.css?v=20261123c">\n</head>');
 html=html.replace('</body>','<script src="/js/admin-shell.js?v=20261123c"></script>\n</body>');
 if(page==='admin-container-sizes')html=html.replace('<title>','<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"><title>');
 fs.writeFileSync(path,html);
}
const path='public/js/session-login.js';let js=fs.readFileSync(path,'utf8');
js=js.slice(js.indexOf('async function tmsAuthenticatedRequest'));
fs.writeFileSync(path,js);
