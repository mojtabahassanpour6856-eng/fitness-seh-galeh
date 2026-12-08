import {normalizeDigits, normalizeIranianMobile} from '../utils/validation';
type Client={functions?:{invoke<T=Record<string,unknown>>(name:string,options:{body:Record<string,unknown>}):Promise<{data:T|null;error:unknown|null}>}};
const FUNCTION_NAME='trainee-password-recovery';
function phone(value:string){const p=normalizeIranianMobile(normalizeDigits(value));if(!/^09\d{9}$/.test(p))throw new Error('شماره موبایل معتبر نیست؛ مانند 09121234567 وارد کنید.');return '+98'+p.slice(1);}
function client(){const c=(window as Window&{AUTH_SUPABASE?:Client}).AUTH_SUPABASE?.functions;if(!c?.invoke)throw new Error('ارتباط با سامانه بازیابی آماده نیست؛ صفحه را تازه‌سازی کنید.');return c;}
async function invoke<T>(body:Record<string,unknown>):Promise<T>{const {data,error}=await client().invoke<T>(FUNCTION_NAME,{body});if(error)throw error;if(!data)throw new Error('پاسخی از سرویس بازیابی دریافت نشد.');if(typeof data==='object'&&data!==null&&'error'in data&&data.error)throw new Error(String(data.error));return data;}
export const mirrorRecoveryService={
 async request(mobile:string){const p=phone(mobile),r=await invoke<{success?:boolean;message?:string}>({action:'request',phone:p});return{message:r.message||'درخواست بازیابی برای بررسی مربی ارسال شد.'};},
 async resetPassword(mobile:string,codeInput:string,newPassword:string){const p=phone(mobile),code=normalizeDigits(codeInput).trim();if(!/^\d{4}$/.test(code))throw new Error('کد بازیابی باید دقیقاً ۴ رقم باشد.');if(newPassword.length<8||newPassword.length>128)throw new Error('رمز جدید باید بین ۸ تا ۱۲۸ کاراکتر باشد.');await invoke({action:'reset',phone:p,code,new_password:newPassword});}
};
