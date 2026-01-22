import React, { useState, useEffect, useMemo } from 'react';
import { LoadingSpinner, SuccessIcon, ErrorIcon } from './icons';

interface CreatePmServerFormProps {
  scriptUrl: string;
  onCancel: () => void;
  onSuccess?: () => void;
}

interface ServerReference {
  area: string;
  system: string;
  server: string;
  vm: string;
}

const normalize = (s: string) => s?.toLowerCase().trim() || '';

const CreatePmServerForm: React.FC<CreatePmServerFormProps> = ({ scriptUrl, onCancel, onSuccess }) => {
  const [headers, setHeaders] = useState<string[]>([]);
  const [loadingHeaders, setLoadingHeaders] = useState(true);
  const [headerError, setHeaderError] = useState<string | null>(null);
  
  // ใช้ Index (string) เป็น Key เพื่อให้ฟิลด์ที่มีชื่อซ้ำกันแยกจากกันได้
  const [formData, setFormData] = useState<Record<string, string>>({});
  
  const [existingWorkOrders, setExistingWorkOrders] = useState<Set<string>>(new Set());
  const [workOrderError, setWorkOrderError] = useState<string>('');

  const [refData, setRefData] = useState<ServerReference[]>([]);
  const [areaOptions, setAreaOptions] = useState<string[]>([]);
  const [serverOptions, setServerOptions] = useState<string[]>([]);
  const [vmOptions, setVmOptions] = useState<string[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false); 
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [processingImage, setProcessingImage] = useState<string | null>(null);

  const [currentStep, setCurrentStep] = useState(1);

  const NORMAL_ABNORMAL_FIELDS = [
    'network in vm', 'rnrp console messages', 'ppa list of 800xa node wise services',
    'masterbus nodes from rta board', 'time sync', '800xa/dcs time',
    'time sync and 800xa/dcs time', 'load balancing/affinity', 'domain active directory',
    'domain active directory status', 'redundancy', 'redundancy status', 'check 800xa system event log'
  ].map(normalize);

  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      try {
        setLoadingHeaders(true);
        const url = new URL(scriptUrl);
        url.searchParams.set('action', 'getData');
        url.searchParams.set('type', 'pm_server');
        const res = await fetch(url.toString(), { credentials: 'omit' });
        const json = await res.json();

        if (isMounted) {
          if (json.success && Array.isArray(json.data) && json.data.length > 0) {
            const sheetHeaders = json.data[0].map((h: any) => String(h).trim()).filter((h: string) => h !== '');
            setHeaders(sheetHeaders);

            const existing = new Set<string>();
            for (let i = 1; i < json.data.length; i++) {
                if (json.data[i][0]) existing.add(normalize(String(json.data[i][0])));
            }
            setExistingWorkOrders(existing);

            const initialData: Record<string, string> = {};
            const now = new Date();
            const currentLocalDate = new Date(now.getTime() - (now.getTimezoneOffset() * 60000)).toISOString().slice(0, 10);

            sheetHeaders.forEach((header: string, idx: number) => {
               const lowerHeader = header.toLowerCase();
               const isNormalAbnormal = NORMAL_ABNORMAL_FIELDS.includes(normalize(header));
               if ((lowerHeader.includes('date') || lowerHeader.includes('time')) && !isNormalAbnormal) {
                   initialData[idx.toString()] = currentLocalDate;
               } else {
                   initialData[idx.toString()] = '';
               }
            });
            setFormData(initialData);
          } else throw new Error('ไม่พบข้อมูลหัวตาราง');
        }

        const refUrl = new URL(scriptUrl);
        refUrl.searchParams.set('action', 'getServerRefData');
        const refRes = await fetch(refUrl.toString(), { credentials: 'omit' });
        const refJson = await refRes.json();
        if (isMounted && refJson.success) {
          const data: ServerReference[] = refJson.data || [];
          setRefData(data);
          setAreaOptions(Array.from(new Set(data.map(i => i.area))).filter(Boolean).sort());
        }
      } catch (err: any) {
        if (isMounted) setHeaderError(err.message || "โหลดข้อมูลล้มเหลว");
      } finally {
        if (isMounted) setLoadingHeaders(false);
      }
    };
    fetchData();
    return () => { isMounted = false; };
  }, [scriptUrl]);

  // Logic to get index by header name (Find first occurrence for metadata only)
  const getIdx = (name: string) => headers.findIndex(h => normalize(h) === normalize(name)).toString();

  useEffect(() => {
    const areaIdx = getIdx('area');
    const currentArea = formData[areaIdx];
    if (currentArea) {
      setServerOptions(Array.from(new Set(refData.filter(i => i.area === currentArea).map(i => i.server))).filter(Boolean).sort());
      setVmOptions(Array.from(new Set(refData.filter(i => i.area === currentArea).map(i => i.vm))).filter(Boolean).sort());
    } else {
      setServerOptions([]); setVmOptions([]);
    }
  }, [formData[getIdx('area')], refData, headers]);

  const { totalSteps, pageConfig } = useMemo(() => {
    const NON_VM_GUEST_VMS = ['ACS301A', 'ACS301B', 'AS601A', 'AS601B', 'AS601C', 'CS601A', 'CS601B', 'CS602A', 'CS602B', 'IM601A', 'SC601A'];
    const GUEST_FIELDS = ['hardware status in vm monitor', 'vm cpu load < 50%', 'vm memory < 80%', 'vm storage < 80%', 'network in vm', 'how many guest', 'all guest running', 'note guest not running'].map(normalize);

    const vmIdx = headers.findIndex(h => normalize(h) === 'vm');
    const isPhysicalOnly = NON_VM_GUEST_VMS.includes(formData[vmIdx.toString()] || '');

    const visible = (h: string, idx: number) => {
        const norm = normalize(h);
        if (isPhysicalOnly && GUEST_FIELDS.includes(norm)) return false;
        if (norm === 'note guest not running' && normalize(formData[getIdx('all guest running')]) === 'yes') return false;
        if (norm === 'if not, the messages shown' && normalize(formData[getIdx('rnrp console messages')]) === 'normal') return false;
        return true;
    };

    const vmVal = formData[vmIdx.toString()] || '';
    const relServers = refData.filter(r => r.vm === vmVal).map(r => r.server);
    
    let bpIdx = headers.findIndex(h => normalize(h) === 'note guest not running');
    if (bpIdx === -1) bpIdx = headers.findIndex(h => normalize(h) === 'all guest running');

    const config = [
        { 
          items: headers.map((h, i) => ({h, i})).filter(o => o.i <= bpIdx && visible(o.h, o.i) && !normalize(o.h).includes('pic') && !normalize(o.h).includes('remark')), 
          sub: "" 
        }
    ];

    if (relServers.length >= 1) config.push({ items: headers.map((h, i) => ({h, i})).filter(o => o.i >= 13 && o.i < 25 && visible(o.h, o.i)), sub: relServers[0] });
    if (relServers.length >= 2) config.push({ items: headers.map((h, i) => ({h, i})).filter(o => o.i >= 25 && o.i < 37 && visible(o.h, o.i)), sub: relServers[1] });
    if (relServers.length >= 3) config.push({ items: headers.map((h, i) => ({h, i})).filter(o => o.i >= 37 && o.i < 49 && visible(o.h, o.i)), sub: relServers[2] });

    const used = new Set([
        ...headers.map((_, i) => i <= bpIdx ? i : -1).filter(i => i !== -1),
        ...headers.map((_, i) => i >= 13 && i < 49 ? i : -1).filter(i => i !== -1)
    ]);
    const final = headers.map((h, i) => ({h, i})).filter(o => !used.has(o.i) && visible(o.h, o.i));
    config.push({ items: final, sub: "Physical Server" });

    return { totalSteps: config.length, pageConfig: config };
  }, [headers, formData, refData]);

  // Auto-fill Server logic using INDEX
  useEffect(() => {
    const page = pageConfig[currentStep - 1];
    if (page && page.sub) {
      const srvItem = page.items.find(o => normalize(o.h) === 'server');
      if (srvItem) {
        setFormData(prev => {
          if (prev[srvItem.i.toString()] === page.sub) return prev;
          return { ...prev, [srvItem.i.toString()]: page.sub };
        });
      }
    }
  }, [currentStep, pageConfig]);

  const resizeImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let w = img.width, h = img.height;
          if (w > 1000) { h = (h * 1000) / w; w = 1000; }
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) { ctx.drawImage(img, 0, 0, w, h); resolve(canvas.toDataURL('image/jpeg', 0.8)); }
          else reject(new Error("Canvas error"));
        };
        if (e.target?.result) img.src = e.target.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>, idx: string) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        setProcessingImage(idx);
        const base64 = await resizeImage(file);
        setFormData(prev => ({ ...prev, [idx]: base64 }));
      } catch (err) { alert("Failed to process image"); } finally { setProcessingImage(null); }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    const idx = e.target.getAttribute('data-idx') || "";
    if (idx === "0") {
        if (value !== '' && existingWorkOrders.has(normalize(value))) setWorkOrderError(`W/O "${value}" ซ้ำ`);
        else setWorkOrderError('');
    }
    if (normalize(headers[parseInt(idx)]) === 'area') {
      const sysIdx = getIdx('system');
      const first = refData.find(i => i.area === value);
      setFormData(prev => ({ ...prev, [idx]: value, [sysIdx]: first ? first.system : '' }));
      return;
    }
    setFormData(prev => ({ ...prev, [idx]: value }));
  };

  const formatDateForSheet = (iso: string): string => {
    if (!iso) return '';
    try {
        const d = new Date(iso); if (isNaN(d.getTime())) return iso;
        return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
    } catch (e) { return iso; }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (workOrderError) return;
    if (currentStep < totalSteps) { setCurrentStep(prev => prev + 1); window.scrollTo(0, 0); return; }
    if (!isConfirming) { setIsConfirming(true); return; }
    if (isSubmitting) return;

    setIsSubmitting(true);
    setSubmitStatus('idle');
    try {
      const body = new FormData();
      body.append('action', 'createPmServerEntry');
      headers.forEach((h, i) => {
          let val = formData[i.toString()];
          if ((h.toLowerCase().includes('date') || h.toLowerCase().includes('time')) && val && !NORMAL_ABNORMAL_FIELDS.includes(normalize(h))) {
              val = formatDateForSheet(val);
          }
          body.append('col_' + i, val || ''); // ส่งแบบระบุตำแหน่งคอลัมน์
          body.append(h, val || ''); // ส่งแบบปกติเพื่อความปลอดภัย
      });

      const res = await fetch(scriptUrl, { method: 'POST', credentials: 'omit', body: body });
      const result = await res.json();
      if (result.success) {
        setSubmitStatus('success');
        setTimeout(onCancel, 2000);
      } else throw new Error(result.error);
    } catch (err: any) {
        setSubmitStatus('error'); setErrorMessage(err.message || 'Error');
    } finally { setIsSubmitting(false); }
  };

  const renderField = (h: string, idx: number) => {
      const norm = normalize(h);
      const val = formData[idx.toString()] || '';
      const cls = "w-full px-4 py-2 bg-charcoal/50 border border-charcoal rounded-md text-cream text-sm focus:ring-2 focus:ring-pale-yellow outline-none";

      if (norm.includes('pic') || norm.includes('photo') || norm.includes('image')) {
          const hasImg = val.startsWith('data:image');
          return (
            <div className="space-y-2">
              <input type="file" id={`img-${idx}`} accept="image/*" capture="environment" className="hidden" onChange={(e) => handleImageChange(e, idx.toString())} />
              {!hasImg ? (
                <label htmlFor={`img-${idx}`} className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-charcoal rounded-lg cursor-pointer hover:bg-charcoal/40 ${processingImage === idx.toString() ? 'opacity-50' : ''}`}>
                  {processingImage === idx.toString() ? <LoadingSpinner /> : <span className="text-[10px] font-black uppercase text-cream/40">Take Photo</span>}
                </label>
              ) : (
                <div className="relative h-48 bg-charcoal/30 rounded border border-charcoal"><img src={val} className="w-full h-full object-contain" /><label htmlFor={`img-${idx}`} className="absolute bottom-2 right-2 bg-teal text-white px-2 py-1 text-[10px] rounded cursor-pointer font-bold">RETAKE</label></div>
              )}
            </div>
          );
      }

      if (norm === 'area') return <select data-idx={idx} value={val} onChange={handleChange} className={cls} required><option value="">Select Area...</option>{areaOptions.map(o => <option key={o} value={o}>{o}</option>)}</select>;
      if (norm === 'server' && idx > 12) return <input data-idx={idx} value={val} readOnly className={`${cls} bg-charcoal/20 opacity-70`} />;
      if (norm === 'vm') return <select data-idx={idx} value={val} onChange={handleChange} className={cls} disabled={!vmOptions.length} required><option value="">Select VM...</option>{vmOptions.map(o => <option key={o} value={o}>{o}</option>)}</select>;
      if (norm === 'system') return <input data-idx={idx} value={val} readOnly className={`${cls} bg-charcoal/20 opacity-70`} />;

      const btnMap: Record<string, string[]> = {
          'yesno': ['Yes', 'No'],
          'normal': ['Normal', 'Abnormal'],
          'ok': ['OK', 'NOT OK'],
          'casing': ['Properly installed', 'Improperly installed'],
          'backup': ['Backup', 'Not']
      };
      
      let opts: string[] | null = null;
      if (['vm cpu load < 50%', 'vm memory < 80%', 'vm storage < 80%', 'all guest running', 'c: drive usage < 75%'].includes(norm)) opts = btnMap.yesno;
      else if (NORMAL_ABNORMAL_FIELDS.includes(norm)) opts = btnMap.normal;
      else if (norm === 'server casing and auxiliaries') opts = btnMap.casing;
      else if (['surround', 'network switch device', 'rj45 lan cable', 'condition', 'clean', 'wiring', 'status', 'check', 'fan', 'operating', 'grounding'].some(k => norm.includes(k))) opts = btnMap.ok;
      else if (norm === 'backup 800xa structure components') opts = btnMap.backup;

      if (opts) return <div className="flex gap-1">{opts.map(o => <button key={o} type="button" onClick={() => setFormData(p => ({...p, [idx]: o}))} className={`flex-1 py-2 rounded text-[10px] font-black uppercase border transition-all ${val === o ? 'bg-pale-yellow text-charcoal border-pale-yellow' : 'bg-charcoal/40 text-cream/50 border-charcoal'}`}>{o}</button>)}</div>;
      if (norm.includes('date') || norm.includes('time')) return <input data-idx={idx} type="date" value={val} onChange={handleChange} className={cls} required />;

      return <input data-idx={idx} type={idx === 0 || norm === 'how many guest' ? "number" : "text"} value={val} onChange={handleChange} className={`${cls} ${idx === 0 && workOrderError ? 'border-red-500 ring-1 ring-red-500' : ''}`} required={idx === 0} />;
  };

  if (loadingHeaders) return <div className="bg-teal p-12 text-center text-cream/50 font-black uppercase tracking-widest"><LoadingSpinner className="mx-auto mb-4" />Loading...</div>;

  const { items: currentItems, sub: pageSub } = pageConfig[currentStep - 1] || { items: [], sub: "" };

  return (
    <div className="bg-teal p-6 rounded-lg shadow-2xl border border-charcoal/20">
      <div className="mb-6 flex justify-between items-center border-b border-charcoal/30 pb-4">
          <div className="flex flex-col">
              <h3 className="text-xl font-black text-pale-yellow uppercase tracking-tighter">NEW PM 800xA SERVER</h3>
              {pageSub && <span className="text-[10px] font-bold text-cream/40 uppercase tracking-widest mt-1">CHECKING: <span className="text-pale-yellow">{pageSub}</span></span>}
          </div>
          <span className="text-xs text-cream/50 font-black">PAGE {currentStep} / {totalSteps}</span>
      </div>
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-7 animate-fadeIn">
            {currentItems.map(o => (
                <div key={o.i} className={normalize(o.h).includes('pic') || normalize(o.h).includes('remark') || normalize(o.h).includes('note') ? 'sm:col-span-2' : ''}>
                    <label className="block text-[10px] font-black text-cream/70 mb-1 uppercase tracking-widest">{o.h}</label>
                    {renderField(o.h, o.i)}
                </div>
            ))}
        </div>
        <div className="pt-4 border-t border-charcoal/30 flex gap-3">
            <button type="button" onClick={isConfirming ? () => setIsConfirming(false) : () => (currentStep > 1 ? setCurrentStep(currentStep-1) : onCancel())} className="flex-1 py-3 border border-charcoal rounded text-cream text-xs font-black uppercase tracking-widest hover:bg-charcoal/20">
                {isConfirming ? 'EDIT' : (currentStep === 1 ? 'CANCEL' : 'BACK')}
            </button>
            <button type="submit" disabled={isSubmitting || !!workOrderError} className="flex-1 py-3 rounded text-xs font-black uppercase tracking-widest bg-pale-yellow text-charcoal shadow-xl">
                {isSubmitting ? <LoadingSpinner size="h-5 w-5" /> : (currentStep < totalSteps ? 'CONTINUE' : (isConfirming ? 'SAVE' : 'CONFIRM'))}
            </button>
        </div>
      </form>
    </div>
  );
};

export default CreatePmServerForm;
