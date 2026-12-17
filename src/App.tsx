import { useMemo, useState } from "react";
import { Activity, ArrowDownLeft, ArrowUpRight, Bell, BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, Check, ChevronLeft, CircleDollarSign, CreditCard, Download, House, Plus, Search, ShieldCheck, Smartphone, Target, Wallet, X } from "lucide-react";
import { ACCOUNTS, CATEGORIES, digits, money, parseBankSms, summarize, type Tx } from "./lib/finance";
import { exportBackup, loadTransactions, saveTransactions } from "./services/storage";
import { isNative, readPendingSms, requestSmsAccess } from "./services/sms";

type Tab = "home" | "transactions" | "reports" | "budget" | "more";
const today = () => new Date().toISOString().slice(0,10);
const faDate = (s:string) => new Intl.DateTimeFormat("fa-IR",{month:"short",day:"numeric"}).format(new Date(s));
const categoryName = (id:string) => CATEGORIES.find(c=>c.id===id)?.label || "دسته‌بندی نشده";

export default function App() {
  const [txs,setTxs] = useState<Tx[]>(loadTransactions);
  const [tab,setTab] = useState<Tab>("home");
  const [showForm,setShowForm] = useState(false);
  const [notice,setNotice] = useState("");
  const [search,setSearch] = useState("");
  const [smsBusy,setSmsBusy] = useState(false);
  const [form,setForm] = useState({type:"expense" as Tx["type"],amount:"",category:"food",note:"",account:"شخصی",date:today(),essential:"unknown" as Tx["essential"]});
  const totals = useMemo(()=>summarize(txs),[txs]);
  const monthTxs = useMemo(()=>txs.filter(t=>t.date.slice(0,7)===today().slice(0,7)),[txs]);
  const monthTotals = useMemo(()=>summarize(monthTxs),[monthTxs]);
  const addTx = (item:Tx) => { const next=[item,...txs]; setTxs(next); saveTransactions(next); };
  const saveForm = () => {
    const amount=Number(digits(form.amount).replace(/[^\d]/g,""));
    if (!amount || amount<1) { setNotice("مبلغ معتبر وارد کن."); return; }
    addTx({id:crypto.randomUUID(),...form,amount,date:new Date(form.date+"T12:00:00").toISOString(),source:"manual"});
    setShowForm(false); setForm({...form,amount:"",note:""}); setNotice("تراکنش ثبت شد.");
  };
  const importSms = async () => {
    setSmsBusy(true); setNotice("");
    try {
      const permission=await requestSmsAccess();
      if (!permission.granted) { setNotice(isNative ? "مجوز پیامک داده نشد. از تنظیمات برنامه اجازه پیامک را فعال کن." : "دریافت پیامک فقط داخل نسخه اندروید فعال می‌شود."); return; }
      const messages=await readPendingSms(); const imported:Tx[]=[];
      for (const msg of messages) {
        const parsed=parseBankSms(msg.body); if (!parsed) continue;
        if ([...txs,...imported].some(t=>t.source==="sms" && t.rawSms===msg.body)) continue;
        imported.push({id:crypto.randomUUID(),...parsed,category:"other",note:"نیازمند دسته‌بندی",account:"شخصی",essential:"unknown",source:"sms",pending:true,date:new Date(msg.date||Date.now()).toISOString()});
      }
      if(imported.length){const next=[...imported,...txs];setTxs(next);saveTransactions(next);}
      setNotice(imported.length ? imported.length+" پیام بانکی برای بررسی وارد شد." : "پیام بانکی جدیدی برای ثبت پیدا نشد.");
    } catch { setNotice("خواندن پیامک‌ها انجام نشد. مجوز و تنظیمات گوشی را بررسی کن."); }
    finally { setSmsBusy(false); }
  };
  const removeTx=(id:string)=>{const next=txs.filter(t=>t.id!==id);setTxs(next);saveTransactions(next);};
  const confirmTx=(id:string)=>{const next=txs.map(t=>t.id===id?{...t,pending:false}:t);setTxs(next);saveTransactions(next);};
  const filtered=txs.filter(t=>(t.note+" "+categoryName(t.category)+" "+t.account).includes(search));
  const pending=txs.filter(t=>t.pending).length;
  const nav=[{id:"home" as Tab,label:"خانه",icon:Wallet},{id:"transactions" as Tab,label:"تراکنش‌ها",icon:Activity},{id:"reports" as Tab,label:"گزارش",icon:ChartNoAxesCombined},{id:"budget" as Tab,label:"بودجه",icon:Target},{id:"more" as Tab,label:"بیشتر",icon:House}];

  return <div className="min-h-screen pb-28">
    <header className="bg-[#101b2d] text-white px-5 pt-5 pb-7 rounded-b-[30px]">
      <div className="max-w-xl mx-auto flex items-center justify-between">
        <div><div className="text-sm text-slate-300">مدیر مالی شخصی تو</div><h1 className="text-2xl font-black mt-1">پول‌یار</h1></div>
        <div className="h-11 w-11 rounded-2xl bg-white/10 flex items-center justify-center"><CircleDollarSign size={25}/></div>
      </div>
      <div className="max-w-xl mx-auto mt-6 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white/10 p-4"><div className="text-xs text-slate-300 flex items-center gap-1"><ArrowDownLeft size={15}/> هزینه این ماه</div><div className="font-black text-lg mt-2 tabular">{money(monthTotals.expenses)}</div></div>
        <div className="rounded-2xl bg-emerald-500/20 p-4"><div className="text-xs text-emerald-100 flex items-center gap-1"><ArrowUpRight size={15}/> درآمد این ماه</div><div className="font-black text-lg mt-2 tabular">{money(monthTotals.income)}</div></div>
      </div>
      <div className="max-w-xl mx-auto flex justify-between items-center mt-4 text-sm"><span className="text-slate-300">مانده خالص ثبت‌شده</span><strong className="text-emerald-300 tabular">{money(monthTotals.balance)}</strong></div>
    </header>

    <main className="max-w-xl mx-auto px-4 -mt-1 pt-5 space-y-5">
      {notice && <div className="rounded-xl bg-teal-50 border border-teal-100 text-teal-900 p-3 text-sm flex justify-between gap-2"><span>{notice}</span><button onClick={()=>setNotice("")}><X size={17}/></button></div>}
      {tab==="home" && <>
        <div className="grid grid-cols-2 gap-3">
          <button onClick={()=>setShowForm(true)} className="rounded-2xl bg-teal-700 text-white p-4 flex items-center justify-center gap-2 font-bold shadow-sm"><Plus size={20}/> ثبت تراکنش</button>
          <button onClick={importSms} disabled={smsBusy} className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center justify-center gap-2 font-bold text-slate-800"><Smartphone size={19}/>{smsBusy?"در حال بررسی":"بررسی پیامک بانک"}</button>
        </div>
        {pending>0 && <button onClick={()=>setTab("transactions")} className="w-full rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900 text-sm text-right"> {pending} تراکنش پیامکی منتظر دسته‌بندی است؛ برای تکمیل لمس کن.</button>}
        <section className="card p-4">
          <div className="flex items-center justify-between mb-4"><h2 className="font-black">آخرین تراکنش‌ها</h2><button onClick={()=>setTab("transactions")} className="text-teal-700 text-sm font-bold flex items-center">همه <ChevronLeft size={16}/></button></div>
          {txs.length===0 ? <div className="py-8 text-center text-slate-500"><Wallet className="mx-auto mb-2 text-slate-300" size={35}/><p className="font-bold">هنوز تراکنشی ثبت نشده</p><p className="text-xs mt-1">اولین هزینه یا درآمدت را ثبت کن.</p></div> : txs.slice(0,5).map(t=><TransactionRow key={t.id} tx={t} onDelete={removeTx} onConfirm={confirmTx}/>)}
        </section>
        <section className="card p-4"><h2 className="font-black mb-3">نمای کلی این ماه</h2><div className="space-y-3">{CATEGORIES.slice(0,5).map(c=>{const amount=monthTxs.filter(t=>t.type==="expense"&&t.category===c.id).reduce((s,t)=>s+t.amount,0);const pct=monthTotals.expenses?Math.min(100,amount/monthTotals.expenses*100):0;return <div key={c.id}><div className="flex justify-between text-sm mb-1"><span>{c.label}</span><b className="tabular">{money(amount)}</b></div><div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-teal-600 rounded-full" style={{width:pct+"%"}}/></div></div>})}</div></section>
      </>}

      {tab==="transactions" && <section className="card p-4"><div className="flex justify-between items-center mb-3"><h2 className="font-black text-lg">تراکنش‌ها</h2><button onClick={()=>setShowForm(true)} className="bg-teal-700 text-white rounded-xl p-2"><Plus size={20}/></button></div><div className="relative mb-3"><Search className="absolute right-3 top-3 text-slate-400" size={18}/><input className="field pr-10" placeholder="جست‌وجو در تراکنش‌ها" value={search} onChange={e=>setSearch(e.target.value)}/></div>{filtered.length?filtered.map(t=><TransactionRow key={t.id} tx={t} onDelete={removeTx} onConfirm={confirmTx}/>):<p className="text-center text-slate-500 py-8">تراکنشی پیدا نشد.</p>}</section>}

      {tab==="reports" && <section className="space-y-3"><div className="card p-4"><h2 className="font-black text-lg mb-4">گزارش ماه جاری</h2><Metric label="درآمد ثبت‌شده" value={money(monthTotals.income)} color="text-emerald-700"/><Metric label="هزینه ثبت‌شده" value={money(monthTotals.expenses)} color="text-rose-700"/><Metric label="مانده خالص" value={money(monthTotals.balance)} color="text-teal-700"/><Metric label="هزینه‌های غیرضروریِ علامت‌خورده" value={money(monthTotals.optional)} color="text-amber-700"/></div><div className="card p-4"><h3 className="font-black mb-2">تحلیل اولیه</h3><p className="text-sm leading-7 text-slate-600">{txs.length<3?"برای تحلیل قابل اتکا، چند تراکنش واقعی ثبت کن.":monthTotals.optional>0?"بخشی از هزینه‌ها به‌عنوان غیرضروری علامت خورده‌اند. بررسی کن کدام مورد را می‌توانی در ماه بعد کاهش بدهی.":"هنوز هزینه غیرضروری مشخصی علامت نخورده است. هنگام ثبت هزینه، میزان ضرورت را مشخص کن."}</p></div></section>}

      {tab==="budget" && <section className="card p-4"><h2 className="font-black text-lg mb-2">بودجه‌بندی</h2><p className="text-sm text-slate-500 leading-6">در نسخه بعدی سقف بودجه هر دسته، هشدار نزدیک‌شدن به سقف و مقایسه ماهانه اضافه می‌شود. فعلاً مخارج هر دسته را در نمای کلی خانه ببین.</p></section>}

      {tab==="more" && <section className="space-y-3"><div className="card p-4"><h2 className="font-black text-lg mb-3">ابزارها و تنظیمات</h2><button onClick={()=>exportBackup(txs,[])} className="w-full flex items-center justify-between py-3 border-b border-slate-100"><span className="flex items-center gap-2"><Download size={18}/> پشتیبان‌گیری از اطلاعات</span><ChevronLeft size={17}/></button><button onClick={()=>setNotice("اطلاعات این نسخه روی همین گوشی ذخیره می‌شود.")} className="w-full flex items-center justify-between py-3 border-b border-slate-100"><span className="flex items-center gap-2"><ShieldCheck size={18}/> حریم خصوصی</span><ChevronLeft size={17}/></button><button onClick={()=>setNotice("نسخه اولیه پول‌یار؛ دریافت پیامک پس از اعطای مجوز اندروید فعال می‌شود.")} className="w-full flex items-center justify-between py-3"><span className="flex items-center gap-2"><Bell size={18}/> وضعیت پیامک بانکی</span><ChevronLeft size={17}/></button></div><div className="text-center text-xs text-slate-400">پول‌یار · نسخه آزمایشی ۰.۱</div></section>}
    </main>

    <nav className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 safe-bottom z-20"><div className="max-w-xl mx-auto grid grid-cols-5 px-2 pt-2">{nav.map(n=><button key={n.id} onClick={()=>setTab(n.id)} className={"flex flex-col items-center gap-1 py-2 text-[11px] font-bold "+(tab===n.id?"text-teal-700":"text-slate-400")}><n.icon size={21}/>{n.label}</button>)}</div></nav>

    {showForm && <div className="fixed inset-0 z-40 bg-slate-950/45 flex items-end sm:items-center justify-center p-0 sm:p-4"><div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-5"><div className="flex justify-between items-center mb-4"><h2 className="text-xl font-black">ثبت تراکنش</h2><button onClick={()=>setShowForm(false)}><X/></button></div><div className="grid grid-cols-3 gap-2 mb-4">{(["expense","income","transfer"] as const).map(type=><button key={type} onClick={()=>setForm({...form,type})} className={"rounded-xl py-3 text-sm font-bold "+(form.type===type?"bg-teal-700 text-white":"bg-slate-100 text-slate-700")}>{type==="expense"?"هزینه":type==="income"?"درآمد":"انتقال"}</button>)}</div><label className="text-sm font-bold">مبلغ به تومان</label><input className="field mt-1 mb-3" inputMode="numeric" placeholder="مثلاً ۲۵۰۰۰۰" value={form.amount} onChange={e=>setForm({...form,amount:digits(e.target.value)})}/><label className="text-sm font-bold">دسته‌بندی</label><select className="field mt-1 mb-3" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select><label className="text-sm font-bold">حساب</label><select className="field mt-1 mb-3" value={form.account} onChange={e=>setForm({...form,account:e.target.value})}>{ACCOUNTS.map(a=><option key={a}>{a}</option>)}</select><label className="text-sm font-bold">توضیحات</label><input className="field mt-1 mb-3" placeholder="مثلاً خرید شام" value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/><label className="text-sm font-bold">ضرورت هزینه</label><select className="field mt-1 mb-4" value={form.essential} onChange={e=>setForm({...form,essential:e.target.value as Tx["essential"]})}><option value="unknown">مشخص نشده</option><option value="essential">ضروری</option><option value="reducible">قابل کاهش</option><option value="optional">غیرضروری</option></select><button onClick={saveForm} className="w-full rounded-xl bg-teal-700 text-white py-4 font-black">ذخیره تراکنش</button></div></div>}
  </div>;
}

function Metric({label,value,color}:{label:string;value:string;color:string}) { return <div className="flex justify-between gap-3 py-3 border-b last:border-0 border-slate-100"><span className="text-sm text-slate-500">{label}</span><strong className={"text-sm "+color}>{value}</strong></div>; }
function TransactionRow({tx,onDelete,onConfirm}:{tx:Tx;onDelete:(id:string)=>void;onConfirm:(id:string)=>void}) {
  const isExpense=tx.type==="expense"; const isIncome=tx.type==="income";
  return <div className="flex items-center gap-3 py-3 border-b last:border-0 border-slate-100"><div className={"h-10 w-10 rounded-xl flex items-center justify-center "+(isExpense?"bg-rose-50 text-rose-600":isIncome?"bg-emerald-50 text-emerald-700":"bg-blue-50 text-blue-700")}>{isExpense?<ArrowDownLeft size={19}/>:<ArrowUpRight size={19}/>}</div><div className="min-w-0 flex-1"><div className="font-bold text-sm truncate">{tx.note||categoryName(tx.category)}</div><div className="text-xs text-slate-400 mt-1">{categoryName(tx.category)} · {tx.account} · {faDate(tx.date)}{tx.source==="sms"?" · پیامک":""}</div></div><div className="text-left"><div className={"font-black text-sm tabular "+(isExpense?"text-rose-700":isIncome?"text-emerald-700":"text-blue-700")}>{isExpense?"−":isIncome?"+":"↔"}{money(tx.amount)}</div>{tx.pending && <button onClick={()=>onConfirm(tx.id)} className="text-[10px] text-emerald-700 font-bold mt-1 ml-2">تأیید تراکنش</button>}<button onClick={()=>onDelete(tx.id)} className="text-[10px] text-slate-400 mt-1">حذف</button></div></div>;
}