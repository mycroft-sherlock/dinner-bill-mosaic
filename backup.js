// Local authenticated backup envelope. No password or plaintext is persisted here.
import {validateArchive} from './core.js';
const SCHEMA='dinner-archive-encrypted/1';
const ITERATIONS=600000,MAX_CIPHER=3_100_000;
const AAD=new TextEncoder().encode(SCHEMA+'|PBKDF2-SHA256|600000|AES-256-GCM');
function encode(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function decode(s,max){
 if(typeof s!=='string'||s.length>Math.ceil(max/3)*4||s.length%4!==0||!(/^[A-Za-z0-9+/]*={0,2}$/).test(s))throw Error('加密备份编码无效');
 const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 if(bytes.length>max||encode(bytes)!==s)throw Error('加密备份编码无效');return bytes;
}
function passwordBytes(password){
 if(typeof password!=='string'||password.length<12||password.length>256||!password.isWellFormed())throw Error('密码须为 12–256 字符（不自动删空格）');
 return new TextEncoder().encode(password);
}
async function derive(password,salt){
 if(!globalThis.crypto?.subtle)throw Error('当前环境不支持安全加密，请使用现代 Chrome / Edge 扩展页面');
 const bytes=passwordBytes(password);
 try{const base=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey']);
 return await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}finally{bytes.fill(0);}
}
export const isEncryptedArchive=value=>value?.schema===SCHEMA;
export async function encryptArchive(archive,password){
 const raw=new TextEncoder().encode(JSON.stringify(validateArchive(archive)));
 if(raw.length>MAX_CIPHER-16)throw Error('备份过大');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await derive(password,salt);
 try{const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:AAD,tagLength:128},key,raw));return {schema:SCHEMA,kdf:'PBKDF2-SHA256',iterations:ITERATIONS,cipher:'AES-256-GCM',salt:encode(salt),iv:encode(iv),data:encode(cipher)};}finally{raw.fill(0);}
}
export async function decryptArchive(envelope,password){
 if(!isEncryptedArchive(envelope)||envelope.kdf!=='PBKDF2-SHA256'||envelope.iterations!==ITERATIONS||envelope.cipher!=='AES-256-GCM')throw Error('不支持的加密档案版本或参数');
 const salt=decode(envelope.salt,16),iv=decode(envelope.iv,12),data=decode(envelope.data,MAX_CIPHER);
 if(salt.length!==16||iv.length!==12||data.length<16)throw Error('加密备份格式无效');
 const key=await derive(password,salt);
 let raw;
 try{raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:AAD,tagLength:128},key,data));}catch{throw Error('密码不正确或备份内容已损坏');}
 try{return validateArchive(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)));}finally{raw.fill(0);}
}
