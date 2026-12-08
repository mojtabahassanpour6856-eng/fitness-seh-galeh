import React, {useState} from 'react';
import {AlertCircle, CheckCircle2, Clock, Info, KeyRound, Lock, ShieldAlert, Smartphone} from 'lucide-react';
import type {RecoveryStage} from '../../types/auth';
import {mirrorRecoveryService} from '../../services/mirrorRecoveryService';
import {normalizeDigits, normalizeIranianMobile, validateConfirmPassword, validateIranianMobile, validatePassword, validateRecoveryCode} from '../../utils/validation';
import {ActionButton} from '../ui/ActionButton';
import {FormField} from '../ui/FormField';

interface Props { onBackToLogin: () => void; }

export const TraineeRecoveryScreen: React.FC<Props> = ({onBackToLogin}) => {
  const [stage,setStage]=useState<RecoveryStage>('request');
  const [mobile,setMobile]=useState('');
  const [code,setCode]=useState('');
  const [password,setPassword]=useState('');
  const [confirm,setConfirm]=useState('');
  const [mobileError,setMobileError]=useState<string|null>(null);
  const [codeError,setCodeError]=useState<string|null>(null);
  const [passwordErrors,setPasswordErrors]=useState<{newPassword?:string|null;confirmPassword?:string|null}>({});
  const [error,setError]=useState<string|null>(null);
  const [message,setMessage]=useState('');
  const [loading,setLoading]=useState(false);
  const [completed,setCompleted]=useState(false);
  const normalized=mobile?normalizeIranianMobile(mobile):'';

  const request=async(e:React.FormEvent)=>{
    e.preventDefault();setError(null);
    const validation=validateIranianMobile(mobile);if(validation){setMobileError(validation);return;}
    setMobileError(null);setLoading(true);
    try{const result=await mirrorRecoveryService.request(mobile);setMessage(result.message);setCode('');setCodeError(null);setStage('pending');}
    catch(e){setError(e instanceof Error?e.message:'ثبت درخواست بازیابی انجام نشد.');}
    finally{setLoading(false);}
  };
  const fetchCode=async()=>{
    // Do not treat a trainee click as proof of coach approval.
    // This transition must wait for a server-verified approval response.
    setError('تأیید مربی هنوز به سرویس امن متصل نشده است. تا زمان تکمیل این اتصال، امکان دریافت و استفاده از کد بازیابی وجود ندارد.');
  };
  const verify=(e:React.FormEvent)=>{e.preventDefault();setError(null);const v=validateRecoveryCode(code);if(v){setCodeError(v);return;}setCodeError(null);setStage('reset');};
  const reset=async(e:React.FormEvent)=>{
    e.preventDefault();setError(null);
    const p=validatePassword(password,8),c=validateConfirmPassword(password,confirm);
    if(p||password.length>128||c){setPasswordErrors({newPassword:p||(password.length>128?'رمز عبور نباید بیشتر از ۱۲۸ کاراکتر باشد.':null),confirmPassword:c});return;}
    setPasswordErrors({});setLoading(true);
    try{await mirrorRecoveryService.resetPassword(mobile,code,password);setCompleted(true);setMessage('رمز عبور با موفقیت تغییر کرد. اکنون می‌توانید با رمز جدید وارد شوید.');setStage('completed');}
    catch(e){setError(e instanceof Error?e.message:'تغییر رمز انجام نشد.');}
    finally{setLoading(false);}
  };

  return <div className="max-w-md mx-auto w-full fsg-screen-enter"><div className="rounded-2xl bg-[#121216] border border-white/10 p-5 sm:p-6 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
    <header className="text-right mb-4"><span className="text-xs font-medium text-[#D4AF37]">بازیابی دسترسی شاگردان</span><h1 className="text-xl sm:text-2xl font-bold text-[#F4F4F5]">فراموشی رمز عبور</h1><p className="text-xs text-[#A1A1AA] leading-relaxed">بدون پیامک؛ پس از تأیید مربی، کد را از مربی دریافت کرده و در این صفحه وارد کنید.</p></header>
    <div className="grid grid-cols-3 gap-1.5 mb-4 p-1 rounded-xl bg-[#0D0D10] border border-white/[0.06] text-center text-[11px]"><span className={stage==='request'?'text-[#D4AF37]':'text-[#71717A]'}>۱. درخواست کد</span><span className={stage==='pending'?'text-[#D4AF37]':'text-[#71717A]'}>۲. تأیید مربی</span><span className={['approved','reset','completed'].includes(stage)?'text-[#D4AF37]':'text-[#71717A]'}>۳. کد و رمز جدید</span></div>
    {error&&<div role="alert" className="mb-4 flex gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/35 p-3 text-xs text-[#FCA5A5]"><AlertCircle className="w-4 h-4 shrink-0"/><span>{error}</span></div>}
    {stage==='request'&&<form onSubmit={request} className="flex flex-col gap-3"><FormField label="شماره موبایل ثبت‌شده" name="recovery-mobile" type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="09123456789" maxLength={14} value={mobile} onChange={v=>{setMobile(v);if(mobileError)setMobileError(validateIranianMobile(v));setError(null);}} error={mobileError} disabled={loading} icon={<Smartphone className="w-4 h-4"/>}/><ActionButton type="submit" variant="primary" loading={loading}>ارسال درخواست بازیابی</ActionButton></form>}
    {stage==='pending'&&<div className="flex flex-col gap-3"><div className="rounded-xl bg-[#0D0D10] border border-[#D4AF37]/30 p-3.5 flex gap-3"><Clock className="w-5 h-5 text-[#D4AF37] shrink-0"/><div className="text-right"><h2 className="text-sm font-bold text-[#F4F4F5]">در انتظار تأیید مربی</h2><p className="text-xs text-[#A1A1AA] leading-relaxed">{message} پس از تأیید مربی، کد ۱۵ دقیقه اعتبار دارد و باید آن را از مربی دریافت کنید.</p></div></div><div className="flex gap-2 text-xs text-[#A1A1AA]"><Info className="w-4 h-4 text-[#D4AF37] shrink-0"/><span>مربی کد بازیابی را از بخش مدیریت درخواست‌ها دریافت می‌کند و آن را در اختیار صاحب حساب قرار می‌دهد.</span></div><ActionButton variant="primary" onClick={fetchCode} loading={loading}>کد را از مربی دریافت کرده‌ام</ActionButton><ActionButton variant="secondary" onClick={()=>setStage('request')} disabled={loading}>ویرایش شماره موبایل</ActionButton></div>}
    {stage==='approved'&&<div className="flex flex-col gap-3"><div className="rounded-xl bg-[#0D0D10] border border-[#D4AF37]/30 p-3.5 text-right"><h2 className="text-sm font-bold text-[#F4F4F5]">کد تأیید مربی</h2><p className="text-xs text-[#A1A1AA] leading-relaxed">کد چهاررقمی را از مربی دریافت کنید. کد پس از تأیید فقط ۱۵ دقیقه اعتبار دارد.</p></div><form onSubmit={verify} className="flex flex-col gap-3"><FormField label="کد ۴ رقمی بازیابی" name="recovery-code" type="text" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={code} onChange={v=>{const d=normalizeDigits(v).replace(/[^0-9]/g,'').slice(0,4);setCode(d);if(codeError)setCodeError(validateRecoveryCode(d));}} error={codeError} icon={<KeyRound className="w-4 h-4"/>}/><ActionButton type="submit" variant="primary">تأیید کد و ادامه</ActionButton></form></div>}
    {stage==='reset'&&<div className="flex flex-col gap-3"><div className="text-xs text-[#F3DC8D] flex gap-2"><CheckCircle2 className="w-4 h-4 shrink-0"/>کد بازیابی برای <b dir="ltr">{normalized}</b> وارد شده است.</div><form onSubmit={reset} className="flex flex-col gap-3"><FormField label="رمز عبور جدید (حداقل ۸ کاراکتر)" name="recovery-password" type="password" dir="ltr" autoComplete="new-password" value={password} onChange={v=>{setPassword(v);if(passwordErrors.newPassword)setPasswordErrors(x=>({...x,newPassword:validatePassword(v,8)}));}} error={passwordErrors.newPassword} disabled={loading} icon={<Lock className="w-4 h-4"/>}/><FormField label="تکرار رمز عبور جدید" name="recovery-confirm" type="password" dir="ltr" autoComplete="new-password" value={confirm} onChange={v=>{setConfirm(v);if(passwordErrors.confirmPassword)setPasswordErrors(x=>({...x,confirmPassword:validateConfirmPassword(password,v)}));}} error={passwordErrors.confirmPassword} disabled={loading} icon={<ShieldAlert className="w-4 h-4"/>}/><ActionButton type="submit" variant="primary" loading={loading}>ثبت رمز عبور جدید</ActionButton><ActionButton variant="secondary" onClick={()=>setStage('approved')} disabled={loading}>بازگشت به کد بازیابی</ActionButton></form></div>}
    {stage==='completed'&&completed&&<div className="text-center flex flex-col gap-3 py-3"><CheckCircle2 className="w-10 h-10 mx-auto text-emerald-300"/><h2 className="font-bold text-white">تغییر رمز با موفقیت انجام شد</h2><p className="text-xs text-[#A1A1AA]">{message}</p><ActionButton variant="primary" onClick={onBackToLogin}>بازگشت به ورود شاگردان</ActionButton></div>}
    {stage!=='completed'&&<div className="mt-4 pt-3 border-t border-white/[0.08]"><ActionButton variant="ghost" onClick={onBackToLogin} disabled={loading}>بازگشت به ورود شاگردان</ActionButton></div>}
  </div></div>;
};
