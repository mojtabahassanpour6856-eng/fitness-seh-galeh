import {useCallback,useEffect,useState} from 'react';
import {AuthLandingScreen} from './components/auth/AuthLandingScreen';
import {CoachLoginScreen} from './components/auth/CoachLoginScreen';
import {TraineeLoginScreen} from './components/auth/TraineeLoginScreen';
import {TraineeRegisterScreen} from './components/auth/TraineeRegisterScreen';
import {TraineeRecoveryScreen} from './components/auth/TraineeRecoveryScreen';
import {AuthShell} from './components/ui/AuthShell';
import {productionAuthAdapter} from './services/productionAuthAdapter';
import type {AuthScreen} from './types/auth';

const VALID_SCREENS:AuthScreen[]=['landing','trainee-login','coach-login','trainee-register','trainee-recovery'];
function getScreenFromHash():AuthScreen {
  if(typeof window==='undefined') return 'landing';
  const hash=window.location.hash.replace('#','') as AuthScreen;
  return VALID_SCREENS.includes(hash)?hash:'landing';
}
export default function App() {
  const [screen,setScreen]=useState<AuthScreen>(()=>getScreenFromHash());
  const navigateTo=useCallback((nextScreen:AuthScreen)=>{
    setScreen(nextScreen);
    if(typeof window!=='undefined'){
      const targetHash=nextScreen==='landing'?'':`#${nextScreen}`;
      if(window.location.hash!==targetHash) window.history.pushState(null,'',targetHash||window.location.pathname);
      window.scrollTo({top:0,behavior:'smooth'});
    }
  },[]);
  useEffect(()=>{
    const handle=()=>setScreen(getScreenFromHash());
    window.addEventListener('popstate',handle);window.addEventListener('hashchange',handle);
    return()=>{window.removeEventListener('popstate',handle);window.removeEventListener('hashchange',handle);};
  },[]);
  const back=()=>{
    switch(screen){
      case 'trainee-login':case 'coach-login':return {showBack:true,onBack:()=>navigateTo('landing'),backLabel:'صفحه اصلی'};
      case 'trainee-recovery':return {showBack:true,onBack:()=>navigateTo('trainee-login'),backLabel:'بازگشت به ورود شاگرد'};
      case 'trainee-register':return {showBack:true,onBack:()=>navigateTo('trainee-login'),backLabel:'بازگشت به ورود شاگرد'};
      default:return {showBack:false};
    }
  };
  const cfg=back();
  return <AuthShell showBack={cfg.showBack} onBack={cfg.onBack} backLabel={cfg.backLabel} maxWidthClass={screen==='landing'?'max-w-6xl':'max-w-xl'}>
    {screen==='landing'&&<AuthLandingScreen onSelectTrainee={()=>navigateTo('trainee-login')} onSelectCoach={()=>navigateTo('coach-login')} onSelectRegister={()=>navigateTo('trainee-register')}/>}
    {screen==='trainee-login'&&<TraineeLoginScreen authService={productionAuthAdapter} onNavigateRegister={()=>navigateTo('trainee-register')} onNavigateRecovery={()=>navigateTo('trainee-recovery')} onBackToLanding={()=>navigateTo('landing')}/>}
    {screen==='coach-login'&&<CoachLoginScreen authService={productionAuthAdapter} onBackToLanding={()=>navigateTo('landing')}/>}
    {screen==='trainee-recovery'&&<TraineeRecoveryScreen onBackToLogin={()=>navigateTo('trainee-login')}/>}
    {screen==='trainee-register'&&<TraineeRegisterScreen authService={productionAuthAdapter} onBackToLogin={()=>navigateTo('trainee-login')} onBackToLanding={()=>navigateTo('landing')}/>}
  </AuthShell>;
}