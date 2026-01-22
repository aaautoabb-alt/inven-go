import React, { useState, useEffect } from 'react';
import { LoadingSpinner, SuccessIcon, ErrorIcon } from './icons';

interface CreatePmOwFormProps {
  scriptUrl: string;
  onCancel: () => void;
  onSuccess?: () => void;
}

interface OwReference {
  area: string;
  plant: string;
  system: string;
  ow: string;
}

const normalize = (s: string) => s.toLowerCase().trim();

const CreatePmOwForm: React.FC<CreatePmOwFormProps> = ({ scriptUrl, onCancel, onSuccess }) => {
  const [headers, setHeaders] = useState<string[]>([]);
  const [loadingHeaders, setLoadingHeaders] = useState(true);
  const [headerError, setHeaderError] = useState<string | null>(null);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [existingWorkOrders, setExistingWorkOrders] = useState<Set<string>>(new Set());
  const [workOrderError, setWorkOrderError] = useState<string>('');
  
  // Reference data states for dropdowns
  const [refData, setRefData] = useState<OwReference[]>([]);
  const [areaOptions, setAreaOptions] = useState<string[]>([]);
  const [plantOptions, setPlantOptions] = useState<string[]>([]);
  const [owOptions, setOwOptions] = useState<string[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false); 
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [processingImage, setProcessingImage] = useState<string | null>(null);

  const [currentStep, setCurrentStep] = useState(1);
  const totalSteps = 3;

  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      try {
        setLoadingHeaders(true);
        
        const url = new URL(scriptUrl);
        url.searchParams.set('action', 'getData');
        url.searchParams.set('type', 'pm_operator');
        url.searchParams.set('_t', Date.now().toString());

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

            sheetHeaders.forEach((header: string) => {
               const lowerHeader = header.toLowerCase();
               if (lowerHeader.includes('date') || lowerHeader.includes('time')) initialData[header] = currentLocalDate;
               else initialData[header] = '';
            });
            setFormData(initialData);
          } else throw new Error('ไม่พบข้อมูลหัวตารางในชีต PM OW');
        }

        const refUrl = new URL(scriptUrl);
        refUrl.searchParams.set('action', 'getOwRefData');
        const refRes = await fetch(refUrl.toString(), { credentials: 'omit' });
        const refJson = await refRes.json();
        
        if (isMounted && refJson.success) {
          const data: OwReference[] = refJson.data || [];
          setRefData(data);
          const uniqueAreas = Array.from(new Set(data.map(i => i.area))).filter(Boolean).sort();
          setAreaOptions(uniqueAreas);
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

  useEffect(() => {
    const areaKey = headers.find(h => normalize(h) === 'area');
    const currentAreaValue = areaKey ? formData[areaKey] : '';
    if (currentAreaValue) {
      const filteredPlants = Array.from(new Set(refData.filter(i => i.area === currentAreaValue).map(i => i.plant))).filter(Boolean).sort();
      setPlantOptions(filteredPlants);
    } else {
      setPlantOptions([]);
    }
  }, [formData, headers, refData]);

  useEffect(() => {
    const plantKey = headers.find(h => normalize(h) === 'plant');
    const areaKey = headers.find(h => normalize(h) === 'area');
    const currentPlant = plantKey ? formData[plantKey] : '';
    const currentArea = areaKey ? formData[areaKey] : '';
    if (currentPlant && currentArea) {
      const filteredOws = Array.from(new Set(refData.filter(i => i.plant === currentPlant && i.area === currentArea).map(i => i.ow))).filter(Boolean).sort();
      setOwOptions(filteredOws);
    } else {
      setOwOptions([]);
    }
  }, [formData, headers, refData]);

  const resizeImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          if (width > 1000) { height = (height * 1000) / width; width = 1000; }
          canvas.width = width; canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) { ctx.drawImage(img, 0, 0, width, height); resolve(canvas.toDataURL('image/jpeg', 0.8)); }
          else reject(new Error("Canvas error"));
        };
        img.onerror = () => reject(new Error("Image load error"));
        if (event.target?.result) img.src = event.target.result as string;
      };
      reader.onerror = e => reject(e);
      reader.readAsDataURL(file);
    });
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>, header: string) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        setProcessingImage(header);
        const base64 = await resizeImage(file);
        setFormData(prev => ({ ...prev, [header]: base64 }));
      } catch (err) { alert("Failed to process image"); } finally { setProcessingImage(null); }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    const normName = normalize(name);

    if (name === headers[0] || normName.includes('w/o no')) {
        const trimmed = normalize(value);
        if (trimmed !== '' && existingWorkOrders.has(trimmed)) setWorkOrderError(`Work Order "${value}" ซ้ำกับในระบบ`);
        else setWorkOrderError('');
    }

    if (normName === 'area') {
      const plantKey = headers.find(h => normalize(h) === 'plant');
      const owKey = headers.find(h => normalize(h) === 'ow');
      const systemKey = headers.find(h => normalize(h) === 'system');
      setFormData(prev => ({ 
        ...prev, 
        [name]: value, 
        ...(plantKey ? {[plantKey]: ''} : {}), 
        ...(owKey ? {[owKey]: ''} : {}),
        ...(systemKey ? {[systemKey]: ''} : {})
      }));
      return;
    }

    if (normName === 'plant') {
      const owKey = headers.find(h => normalize(h) === 'ow');
      const systemKey = headers.find(h => normalize(h) === 'system');
      setFormData(prev => ({ 
        ...prev, 
        [name]: value, 
        ...(owKey ? {[owKey]: ''} : {}),
        ...(systemKey ? {[systemKey]: ''} : {})
      }));
      return;
    }

    if (normName === 'ow') {
      const areaKey = headers.find(h => normalize(h) === 'area');
      const plantKey = headers.find(h => normalize(h) === 'plant');
      const systemKey = headers.find(h => normalize(h) === 'system');
      const currentArea = areaKey ? formData[areaKey] : '';
      const currentPlant = plantKey ? formData[plantKey] : '';
      const refMatch = refData.find(i => i.area === currentArea && i.plant === currentPlant && i.ow === value);
      setFormData(prev => ({
        ...prev,
        [name]: value,
        ...(systemKey ? {[systemKey]: refMatch ? refMatch.system : ''} : {})
      }));
      return;
    }

    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleNext = () => { if (!workOrderError && currentStep < totalSteps) { setCurrentStep(prev => prev + 1); window.scrollTo(0, 0); } };
  const handleBack = () => { if (currentStep > 1) setCurrentStep(prev => prev - 1); else onCancel(); };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (workOrderError) return;

    const statusKey = headers.find(h => normalize(h) === 'status');
    const isStopped = statusKey ? formData[statusKey] === 'Stopped' : false;

    if (!isStopped && currentStep < totalSteps) { 
      handleNext(); 
      return; 
    }

    if (!isConfirming) { 
      setIsConfirming(true); 
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); 
      return; 
    }
    
    if (isSubmitting) return;

    setIsSubmitting(true);
    setSubmitStatus('idle');
    try {
      const formBody = new FormData();
      formBody.append('action', 'createPmOwEntry');
      headers.forEach(h => {
          let val = formData[h];
          if (h.toLowerCase().includes('date') || h.toLowerCase().includes('time')) {
              const date = new Date(val);
              if (!isNaN(date.getTime())) val = `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}/${date.getFullYear()}`;
          }
          formBody.append(h, val);
      });

      const res = await fetch(scriptUrl, { method: 'POST', credentials: 'omit', body: formBody });
      const result = await res.json();
      if (result.success) {
        setSubmitStatus('success');
        if (formData[headers[0]]) setExistingWorkOrders(prev => new Set(prev).add(normalize(formData[headers[0]])));
        setTimeout(onCancel, 2000);
      } else throw new Error(result.error || 'บันทึกข้อมูลล้มเหลว');
    } catch (err: any) {
        setSubmitStatus('error');
        setErrorMessage(err.message || 'เกิดข้อผิดพลาด');
    } finally { setIsSubmitting(false); }
  };

  const inputClasses = "w-full px-4 py-2 bg-charcoal/50 border border-charcoal rounded-md focus:outline-none focus:ring-2 focus:ring-pale-yellow text-cream text-sm transition-all";

  const renderField = (header: string) => {
      const lower = header.toLowerCase();
      const norm = normalize(header);
      const value = formData[header] || '';
      const isWO = header === headers[0] || norm.includes('w/o no');

      // ตรวจสอบว่าเป็นฟิลด์รูปภาพ หรือฟิลด์ Note ที่ผู้ใช้ต้องการให้เปลี่ยนเป็นรูปภาพ
      const isImageField = lower.includes('pic') || 
                           lower.includes('photo') || 
                           lower.includes('image') || 
                           norm === 'note (error messages)' || 
                           norm === 'note (error)';

      if (isImageField) {
          const hasImage = value.startsWith('data:image');
          return (
            <div className="space-y-2">
              <input type="file" id={`img-${header}`} accept="image/*" capture="environment" className="hidden" onChange={(e) => handleImageChange(e, header)} />
              {!hasImage ? (
                <label htmlFor={`img-${header}`} className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-charcoal rounded-lg cursor-pointer hover:bg-charcoal/40 transition-colors ${processingImage === header ? 'opacity-50' : ''}`}>
                  {processingImage === header ? <LoadingSpinner /> : (
                    <>
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-pale-yellow mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                      <span className="text-xs text-cream/60 font-bold uppercase tracking-widest">TAP TO TAKE PHOTO</span>
                    </>
                  )}
                </label>
              ) : (
                <div className="relative h-48 bg-charcoal/30 rounded-lg overflow-hidden border border-charcoal">
                  <img src={value} className="w-full h-full object-contain" alt="preview" />
                  <label htmlFor={`img-${header}`} className="absolute bottom-2 right-2 bg-teal/80 text-white px-3 py-1 text-[10px] rounded cursor-pointer font-bold">RETAKE</label>
                </div>
              )}
            </div>
          );
      }

      if (lower.includes('date') || lower.includes('time')) return <input type="date" name={header} value={value} onChange={handleChange} className={inputClasses} required />;
      
      if (norm === 'status') {
          const opts = ['Running', 'Stopped'];
          return (
            <div className="flex gap-2">
              {opts.map(opt => (
                <button key={opt} type="button" onClick={() => setFormData(prev => ({...prev, [header]: opt}))} className={`flex-1 py-3 rounded text-xs font-black uppercase tracking-widest border transition-all ${value === opt ? 'bg-pale-yellow text-charcoal border-pale-yellow shadow-md transform scale-105' : 'bg-charcoal/40 text-cream/50 border-charcoal hover:bg-charcoal/60'}`}>{opt}</button>
              ))}
            </div>
          );
      }

      const customButtonsMap: Record<string, string[]> = {
          'cpu casing and auxiliaries': ['Properly installed', 'Improperly installed'],
          'mouse and keyboard': ['OK', 'NOT OK'],
          'surround': ['OK', 'NOT OK'],
          'cpu': ['Normal', 'Abnormal'],
          'memory': ['Normal', 'Abnormal'],
          'rnrp console messages': ['Normal', 'Abnormal'],
          'ppa list of 800xa node wise services': ['Normal', 'Abnormal'],
          'c: drive usage': ['<75%', '>75%'],
          'event viewer(critital)': ['Normal', 'Abnormal'],
          'event viewer(error)': ['Normal', 'Abnormal']
      };

      if (customButtonsMap[norm]) {
          const opts = customButtonsMap[norm];
          return (
            <div className="flex gap-2">
              {opts.map(opt => (
                <button 
                  key={opt} 
                  type="button" 
                  onClick={() => setFormData(prev => ({...prev, [header]: opt}))} 
                  className={`flex-1 py-2 rounded text-[10px] font-black uppercase tracking-tight border transition-all ${value === opt ? 'bg-pale-yellow text-charcoal border-pale-yellow shadow-sm' : 'bg-charcoal/40 text-cream/70 border-charcoal hover:bg-charcoal/60'}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          );
      }

      if (norm === 'area') {
        return (
          <select name={header} value={value} onChange={handleChange} className={inputClasses} required>
            <option value="">Select Area...</option>
            {areaOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
          </select>
        );
      }
      if (norm === 'plant') {
        return (
          <select name={header} value={value} onChange={handleChange} className={inputClasses} disabled={!plantOptions.length} required>
            <option value="">{plantOptions.length > 0 ? 'Select Plant...' : 'Select Area first'}</option>
            {plantOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
          </select>
        );
      }
      if (norm === 'ow') {
        return (
          <select name={header} value={value} onChange={handleChange} className={inputClasses} disabled={!owOptions.length} required>
            <option value="">{owOptions.length > 0 ? 'Select OW...' : 'Select Plant first'}</option>
            {owOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
          </select>
        );
      }

      if (norm === 'system') {
          return (
            <input 
              type="text" 
              name={header} 
              value={value} 
              readOnly 
              className={`${inputClasses} bg-charcoal/20 opacity-80 cursor-not-allowed`} 
              placeholder="Auto-filled from OW" 
            />
          );
      }

      const okKeywords = ['condition', 'clean', 'check', 'grounding', 'wiring', 'card', 'fan'];
      if (okKeywords.some(k => lower.includes(k))) {
          return (
              <div className="flex gap-2">
                  {['OK', 'NOT OK'].map(opt => (
                      <button key={opt} type="button" onClick={() => setFormData(prev => ({ ...prev, [header]: opt }))} className={`flex-1 py-2 rounded text-[10px] font-black uppercase tracking-widest border transition-all ${formData[header] === opt ? 'bg-pale-yellow text-charcoal border-pale-yellow shadow-sm' : 'bg-charcoal/40 text-cream/70 border-charcoal'}`}>{opt}</button>
                  ))}
              </div>
          );
      }

      return (
        <div className="relative">
          <input 
            type={isWO ? "number" : "text"} 
            name={header} 
            value={value} 
            onChange={handleChange} 
            className={`${inputClasses} ${isWO && workOrderError ? 'border-red-500 ring-2 ring-red-500 bg-red-900/10' : ''}`} 
            placeholder={`Enter ${header}...`} 
            required={isWO}
          />
          {isWO && workOrderError && <span className="absolute -bottom-4 left-0 text-[9px] text-red-400 font-black uppercase tracking-tighter">{workOrderError}</span>}
        </div>
      );
  };

  if (loadingHeaders) return <div className="bg-teal p-12 flex flex-col items-center justify-center min-h-[300px]"><LoadingSpinner /><p className="mt-4 text-xs font-bold text-cream/60 uppercase tracking-widest">Preparing Form Data...</p></div>;
  if (headerError) return <div className="bg-teal p-8 text-center text-red-300 border border-red-500 rounded-lg"><ErrorIcon className="mx-auto mb-2" />{headerError}</div>;

  const statusKey = headers.find(h => normalize(h) === 'status');
  const isStopped = statusKey ? formData[statusKey] === 'Stopped' : false;

  const stoppedHiddenFields = [
    'CPU casing and auxiliaries',
    'Mouse and Keyboard',
    'Surround',
    'CPU',
    'Memory',
    'RNRP console messages',
    'PPA list of 800xA node wise services',
    'C: drive usage',
    'Event viewer(Critital)',
    'Event viewer(Error)'
  ].map(normalize);

  const visibleHeaders = headers.filter(h => {
    const normH = normalize(h);
    
    // 1. ซ่อนฟิลด์ตรวจสอบเมื่อสถานะเป็น Stopped
    if (isStopped && stoppedHiddenFields.includes(normH)) return false;
    
    // 2. ซ่อน Note (error messages) เมื่อ RNRP console messages เป็น Normal
    const rnrpKey = headers.find(k => normalize(k) === 'rnrp console messages');
    if (rnrpKey && formData[rnrpKey] === 'Normal' && normH === 'note (error messages)') return false;
    
    // 3. ซ่อน Note (error) เมื่อ PPA list of 800xA node wise services เป็น Normal
    const ppaKey = headers.find(k => normalize(k) === 'ppa list of 800xa node wise services');
    if (ppaKey && formData[ppaKey] === 'Normal' && normH === 'note (error)') return false;

    return true;
  });

  // ถ้าเป็น Stopped แสดงทั้งหมดหน้าเดียว ไม่ต้องแบ่ง Pagination
  let currentHeaders: string[] = [];
  if (isStopped) {
    currentHeaders = visibleHeaders;
  } else {
    const itemsPerPage = Math.ceil(visibleHeaders.length / totalSteps);
    currentHeaders = visibleHeaders.slice((currentStep - 1) * itemsPerPage, currentStep * itemsPerPage);
  }

  // กำหนดชื่อปุ่ม
  const getButtonText = () => {
    if (isSubmitting) return <LoadingSpinner size="h-5 w-5" />;
    if (isStopped) {
      return isConfirming ? 'SAVE RECORD' : 'CONFIRM';
    } else {
      if (currentStep < totalSteps) return 'CONTINUE';
      return isConfirming ? 'SAVE RECORD' : 'CONFIRM';
    }
  };

  return (
    <div className="bg-teal p-6 rounded-lg shadow-2xl border border-charcoal/20">
      <div className="mb-6 flex justify-between items-center border-b border-charcoal/30 pb-4">
          <h3 className="text-xl font-black text-pale-yellow uppercase tracking-tighter">NEW PM OW ENTRY</h3>
          {!isStopped && <span className="text-xs text-cream/50 font-black">PAGE {currentStep} / {totalSteps}</span>}
          {isStopped && <span className="text-xs text-cream/50 font-black italic">SINGLE PAGE MODE (STOPPED)</span>}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-7 animate-fadeIn">
            {currentHeaders.map(h => (
                <div key={h} className={normalize(h).includes('pic') || normalize(h).includes('remark') || normalize(h).includes('note') ? 'sm:col-span-2' : ''}>
                    <label className="block text-[10px] font-black text-cream/70 mb-1.5 uppercase tracking-widest">{h}</label>
                    {renderField(h)}
                </div>
            ))}
        </div>
        
        {((!isStopped && currentStep === totalSteps) || (isStopped)) && isConfirming && (
            <div className="bg-charcoal/40 p-5 rounded-lg border border-pale-yellow/30 animate-fadeIn text-[10px] text-cream/70">
                <p className="text-pale-yellow font-black mb-3 uppercase tracking-widest">SUMMARY OF RECORD</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-l-2 border-pale-yellow/20 pl-4">
                    {headers.slice(0, 6).map(h => <p key={h} className="truncate"><strong>{h}:</strong> {formData[h] || '-'}</p>)}
                </div>
            </div>
        )}

        <div className="pt-4 border-t border-charcoal/30 flex gap-3">
            <button type="button" onClick={isConfirming ? () => setIsConfirming(false) : handleBack} className="flex-1 py-3 border border-charcoal rounded text-cream text-xs font-black uppercase tracking-widest hover:bg-charcoal/20 transition-all">
                {isConfirming ? 'EDIT INFO' : (isStopped || currentStep === 1 ? 'CANCEL' : 'GO BACK')}
            </button>
            <button type="submit" disabled={isSubmitting || !!workOrderError} className={`flex-1 py-3 rounded text-xs font-black uppercase tracking-widest transition-all ${isSubmitting || !!workOrderError ? 'bg-charcoal/40 text-cream/30 cursor-not-allowed' : 'bg-pale-yellow text-charcoal hover:scale-[1.02] shadow-xl active:scale-95'}`}>
                {getButtonText()}
            </button>
        </div>
      </form>

      {submitStatus === 'success' && <div className="mt-4 p-4 bg-pale-yellow/20 border border-pale-yellow text-pale-yellow text-xs font-black text-center rounded uppercase tracking-widest animate-pulse">RECORD SAVED SUCCESSFULLY</div>}
      {submitStatus === 'error' && <div className="mt-4 p-4 bg-red-500/20 border border-red-500 text-red-300 text-xs font-bold text-center rounded">{errorMessage}</div>}
    </div>
  );
};

export default CreatePmOwForm;