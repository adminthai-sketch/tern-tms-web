const path=require('node:path');
const {PGlite}=require(path.resolve(process.argv[2]));
const db=new PGlite();
require('./helpers/monitor-billing-postgres.cjs')(db).then(result=>console.log(result)).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>db.close());
