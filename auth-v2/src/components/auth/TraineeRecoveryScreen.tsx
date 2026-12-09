import React,{useEffect,useState} from 'react';
import {AlertCircle,CheckCircle2,Clock3,KeyRound,Loader2,RefreshCw} from 'lucide-react';
import {productionAuthAdapter} from '../../services/productionAuthAdapter';
import {ActionButton} from '../ui/ActionButton';

interface Props { onBackToLogin: () => void; }
type Stage='request'|'pending'|'approved'|'completed';

const inputClass='w-full rounded-xl border border-white/10 bg-[#09090d] px-4 py-3 text-right text-sm text-white outline-none transition focus:border-[#D4AF37] placeholder:text-white/35';
const primaryClass='w-full rounded-xl bg-[#D4AF37] px-4 py-3 text-sm font-bold text-[#17130a] transition hover:bg-[#e7c65f] disabled:cursor-not-allowed disabled:opacity-50';

export const TraineeRecoveryScreen: React.FC<Props> = ({onBackToLogin}) => {
  const [stage,setStage]=useState<Stage>('request');
  const [mobile,setMobile]=useState('');
  const [code,setCode]=useState('');
  const [newPassword,setNewPassword]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const [expiresAt,setExpiresAt]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);

  useEffect(()=>{
    try{
      const raw=window.sessionStorage.getItem('fsg.authv2.recovery.v1');
      if(!raw)return;
      const saved=JSON.parse(raw);
      if(saved?.phone&&saved?.requestId&&saved?.claimToken&&Date.now()-Number(saved.createdAt)<24*60*60*1000){
        setMobile(String(saved.phone).replace(/^\\+98/,'0'));
        setStage('pending');
        setMessage('درخواست قبلی در همین نشست پیدا شد. پس از تأیید مربی، وضعیت را بررسی کنید.');
      }
    }catch{}
  },[]);

  const request=async()=>{
    setBusy(true);setError('');setMessage('');
    try{
      const result=await productionAuthAdapter.requestTraineeRecovery({mobile});
      setStage('pending');setMessage(result.message);
    }catch(e){setError(e instanceof Error?e.message:'ارسال درخواست انجام نشد.');}
    finally{setBusy(false);}
  };
  const checkApproval=async()=>{
    setBusy(true);setError('');setMessage('');
    try{
      const result=await productionAuthAdapter.getTraineeRecoveryCode();
      if(!result){setMessage('هنوز تأیید مربی ثبت نشده است. کمی بعد دوباره بررسی کنید.');return;}
      setCode(result.code);setExpiresAt(result.expiresAt);setStage('approved');
      setMessage('درخواست تأیید شد. کد بازیابی فقط در همین نشست و برای صاحب درخواست نمایش داده می‌شود.');
    }catch(e){setError(e instanceof Error?e.message:'بررسی وضعیت انجام نشد.');}
    finally{setBusy(false);}
  };
  const reset=async()=>{
    setBusy(true);setError('');setMessage('');
    try{
      const result=await productionAuthAdapter.completeTraineeRecovery({mobile,code,newPassword,confirmPassword});
      setStage('completed');setMessage(result.message);
      setCode('');setNewPassword('');setConfirmPassword('');
    }catch(e){setError(e instanceof Error?e.message:'تغییر رمز انجام نشد.');}
    finally{setBusy(false);}
  };
  const expiryLabel=expiresAt?new Date(expiresAt).toLocaleString('fa-IR'):'';

  return <div className="max-w-md mx-auto w-full fsg-screen-enter">
    <div className="rounded-2xl bg-[#121216] border border-white/10 p-5 sm:p-6 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
      <header className="text-right mb-5">
        <span className="text-xs font-medium text-[#D4AF37]">بازیابی دسترسی شاگردان</span>
        <h1 className="text-xl sm:text-2xl font-bold text-[#F4F4F5]">فراموشی رمز عبور</h1>
        <p className="mt-2 text-xs leading-6 text-white/55">درخواست شما پس از بررسی مربی تأیید می‌شود. پیامک خودکار ارسال نمی‌شود.</p>
      </header>

      <div className="mb-4 grid grid-cols-3 gap-2 text-center text-[11px]">
        <div className={`rounded-lg border p-2 ${stage==='request'?'border-[#D4AF37] text-[#F5D77D]':'border-white/10 text-white/45'}`}>۱. درخواست</div>
        <div className={`rounded-lg border p-2 ${stage==='pending'?'border-[#D4AF37] text-[#F5D77D]':'border-white/10 text-white/45'}`}>۲. تأیید مربی</div>
        <div className={`rounded-lg border p-2 ${stage==='approved'||stage==='completed'?'border-[#D4AF37] text-[#F5D77D]':'border-white/10 text-white/45'}`}>۳. رمز جدید</div>
      </div>

      {stage==='request'&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void request();}}>
        <label className="block text-right text-xs text-white/75" htmlFor="recovery-mobile">شماره موبایل ثبت‌شده</label>
        <input id="recovery-mobile" className={inputClass} type="tel" inputMode="tel" autoComplete="tel" placeholder="09121234567" value={mobile} onChange={e=>setMobile(e.target.value)} />
        <button className={primaryClass} type="submit" disabled={busy||!mobile.trim()}>{busy?'در حال ارسال…':'ارسال درخواست بازیابی'}</button>
      </form>}

      {stage==='pending'&&<div className="space-y-3 text-right">
        <div className="flex gap-2 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs leading-6 text-amber-100/85">
          <Clock3 className="mt-1 h-4 w-4 shrink-0"/><span>درخواست شما ثبت شده است. پس از بررسی مربی، دکمه زیر را بزنید تا وضعیت تأیید بررسی شود.</span>
        </div>
        <button className={primaryClass} type="button" disabled={busy} onClick={()=>void checkApproval()}>{busy?'در حال بررسی…':'بررسی تأیید مربی'}</button>
      </div>}

      {stage==='approved'&&<div className="space-y-3 text-right">
        <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/5 p-3 text-xs leading-6 text-emerald-100">
          <div className="mb-1 flex items-center gap-2 font-bold"><CheckCircle2 className="h-4 w-4"/> درخواست تأیید شد</div>
          کد بازیابی چهاررقمی:
          <div className="my-2 rounded-lg bg-black/30 py-3 text-center text-2xl font-bold tracking-[0.45em]">{code}</div>
          {expiryLabel&&<div className="text-[11px] text-white/60">مهلت اعتبار: {expiryLabel}</div>}
        </div>
        <label className="block text-xs text-white/75" htmlFor="recovery-code">کد چهاررقمی</label>
        <input id="recovery-code" className={inputClass} inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9۰-۹٠-٩]/g,'').slice(0,4))}/>
        <label className="block text-xs text-white/75" htmlFor="recovery-new-password">رمز جدید (حداقل ۸ کاراکتر)</label>
        <input id="recovery-new-password" className={inputClass} type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/>
        <label className="block text-xs text-white/75" htmlFor="recovery-confirm-password">تکرار رمز جدید</label>
        <input id="recovery-confirm-password" className={inputClass} type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/>
        <button className={primaryClass} type="button" disabled={busy||code.length!==4||newPassword.length<8||!confirmPassword} onClick={()=>void reset()}>{busy?'در حال ثبت رمز…':'ثبت رمز جدید'}</button>
      </div>}

      {stage==='completed'&&<div className="rounded-xl border border-emerald-400/25 bg-emerald-400/5 p-4 text-right text-sm leading-7 text-emerald-100">
        <CheckCircle2 className="mb-2 h-5 w-5"/>رمز عبور با موفقیت تغییر کرد. اکنون با شماره موبایل و رمز جدید وارد شوید.
      </div>}

      {message&&<div role="status" className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3 text-right text-xs leading-6 text-emerald-100">{message}</div>}
      {error&&<div role="alert" className="mt-4 flex gap-2 rounded-xl border border-red-400/30 bg-red-400/5 p-3 text-right text-xs leading-6 text-red-200"><AlertCircle className="mt-1 h-4 w-4 shrink-0"/>{error}</div>}

      <div className="mt-5 border-t border-white/[0.08] pt-3">
        {stage==='pending'&&<button type="button" className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-xs text-white/65 hover:bg-white/5" disabled={busy} onClick={()=>void checkApproval()}><RefreshCw className="h-3.5 w-3.5"/> بررسی دوباره</button>}
        <ActionButton variant="ghost" onClick={onBackToLogin}>{stage==='completed'?'بازگشت به ورود شاگردان':'بازگشت به ورود شاگردان'}</ActionButton>
      </div>
    </div>
  </div>;
};
