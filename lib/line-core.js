const crypto=require('node:crypto');
function error(message,status=400){return Object.assign(Error(message),{status});}
function masterKey(){
    const text=process.env.LINE_CREDENTIALS_KEY||'';
    if(!/^[A-Za-z0-9+/]{43}=$/.test(text))throw error('กรุณาตั้ง LINE_CREDENTIALS_KEY บนเซิร์ฟเวอร์ก่อนบันทึกการเชื่อมต่อ',503);
    const key=Buffer.from(text,'base64');if(key.length!==32)throw error('LINE_CREDENTIALS_KEY ไม่ถูกต้อง',503);return key;
}
function encrypt(value,aad){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',masterKey(),iv);cipher.setAAD(Buffer.from(aad));
    const bytes=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return ['v1',iv.toString('base64'),cipher.getAuthTag().toString('base64'),bytes.toString('base64')].join('.');}
function decrypt(value,aad){try{const [version,iv,tag,bytes]=value.split('.');if(version!=='v1')throw Error();const cipher=crypto.createDecipheriv('aes-256-gcm',masterKey(),Buffer.from(iv,'base64'));cipher.setAAD(Buffer.from(aad));cipher.setAuthTag(Buffer.from(tag,'base64'));return Buffer.concat([cipher.update(Buffer.from(bytes,'base64')),cipher.final()]).toString('utf8');}catch{throw error('อ่านค่าการเชื่อมต่อไม่ได้ กรุณาตรวจ LINE_CREDENTIALS_KEY',503);}}
const hashToken=value=>crypto.createHash('sha256').update(value).digest('hex');
const id=value=>{const s=String(value??'');if(!/^[1-9]\d{0,14}$/.test(s))throw error('รหัสรายการไม่ถูกต้อง');return s;};
const uuid=value=>{if(typeof value!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value))throw error('รหัสลิงก์ไม่ถูกต้อง');return value;};
function publicBase(){const url=new URL(process.env.PUBLIC_APP_URL||'https://tern-tms-web-ecru.vercel.app');if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw error('PUBLIC_APP_URL ต้องเป็นโดเมน HTTPS ของเว็บ TMS',503);return url.origin;}
const shareUrl=token=>publicBase()+'/customer-monitor.html#'+token;
const fail=(res,e)=>res.status(e.status||503).json({success:false,message:e.status?e.message:['42P01','42703'].includes(e.code)?'กรุณารัน SQL 015 และ 016 ก่อนใช้เมนู LINE':'ทำรายการไม่สำเร็จ กรุณาลองใหม่'});
async function transaction(pool,fn){const client=await pool.connect();try{await client.query('BEGIN');const value=await fn(client);await client.query('COMMIT');return value;}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}}
async function lineRequest(path,token,options={}){
    const response=await fetch('https://api.line.me'+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers},signal:AbortSignal.timeout(8000)});
    return response;
}
module.exports={error,encrypt,decrypt,hashToken,id,uuid,publicBase,shareUrl,fail,transaction,lineRequest,masterKey};
