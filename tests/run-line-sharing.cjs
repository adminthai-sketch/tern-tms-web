const {PGlite}=require(require('node:path').resolve(process.argv[2])),db=new PGlite();
require('./helpers/line-sharing-postgres.cjs')(db).then(console.log).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.close());
