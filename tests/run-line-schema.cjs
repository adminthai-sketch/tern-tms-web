const path=require('node:path');
// Explicit isolated PGlite package path; never reads DATABASE_URL or connects to Neon.
const modulePath=process.argv[2];
if(!modulePath){console.error('Usage: node tests/run-line-schema.cjs <path-to-isolated-pglite-package>');process.exit(1);}
const {PGlite}=require(path.resolve(modulePath)),verify=require('./helpers/line-messaging-postgres.cjs');
(async()=>{const db=new PGlite();try{console.log(JSON.stringify(await verify(db),null,2));}finally{await db.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
