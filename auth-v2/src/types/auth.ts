export type AuthScreen='landing'|'trainee-login'|'coach-login'|'trainee-register'|'trainee-recovery';
export type RecoveryStage='request'|'pending'|'approved'|'reset'|'completed';
export type TrainingGoal='افزایش حجم عضلانی'|'کاهش وزن و چربی‌سوزی'|'عضله‌سازی و تناسب اندام'|'افزایش قدرت'|'آمادگی جسمانی و سلامت عمومی';
export type TrainingExperience='تازه‌کار'|'کمتر از ۶ ماه سابقه'|'۶ ماه تا ۲ سال سابقه'|'بیشتر از ۲ سال سابقه';
export type WeekDay='شنبه'|'یکشنبه'|'دوشنبه'|'سه‌شنبه'|'چهارشنبه'|'پنجشنبه'|'جمعه';
export type PreferredTimeSlot='صبح'|'ظهر'|'عصر'|'شب';
export interface TraineeMembershipRequestRecord {requestId:string;submittedAt:string;status:'pending_coach_review';fullName:string;mobile:string;age:number;heightCm:number;weightKg:number;trainingGoal:TrainingGoal;trainingExperience:TrainingExperience;preferredDays:WeekDay[];preferredTimeSlot:PreferredTimeSlot;customTimeRange?:string;notes?:string;}
export interface PrototypeAuthResult {success:boolean;isPrototype?:boolean;title:string;message:string;accountSummary?:{role:'trainee'|'coach';identifier:string;fullName?:string};membershipRequest?:TraineeMembershipRequestRecord;}
export interface TraineeLoginPayload {mobile:string;password:string}
export interface CoachLoginPayload {email:string;password:string}
export interface TraineeRegisterPayload {fullName:string;mobile:string;age:string;heightCm:string;weightKg:string;trainingGoal:TrainingGoal|'';trainingExperience:TrainingExperience|'';preferredDays:WeekDay[];preferredTimeSlot:PreferredTimeSlot|'';customTimeRange?:string;trainingTime?:string;injuries?:string;homeEquipment?:string;notes?:string;password:string;confirmPassword:string;}
export interface RecoveryRequestPayload {mobile:string}
export interface RecoveryResetPayload {mobile:string;code:string;newPassword:string;confirmPassword:string}
export interface RecoveryCodeResult {code:string;expiresAt:string}
export interface AuthServiceAdapter {
  loginTrainee(payload:TraineeLoginPayload):Promise<void|PrototypeAuthResult>;
  loginCoach(payload:CoachLoginPayload):Promise<void|PrototypeAuthResult>;
  registerTrainee(payload:TraineeRegisterPayload):Promise<PrototypeAuthResult>;
  requestTraineeRecovery(payload:RecoveryRequestPayload):Promise<{success:boolean;stage:'pending';message:string}>;
  getTraineeRecoveryCode():Promise<RecoveryCodeResult|null>;
  completeTraineeRecovery(payload:RecoveryResetPayload):Promise<PrototypeAuthResult>;
}