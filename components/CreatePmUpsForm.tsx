
import React, { useState, useEffect } from 'react';
import { LoadingSpinner, SuccessIcon, ErrorIcon } from './icons';

interface CreatePmUpsFormProps {
  scriptUrl: string;
  onCancel: () => void;
  onSuccess?: () => void;
}

// --- CONFIGURATION ---
// ID เหล่านี้ต้องตรงกับ "หัวตาราง" ในแถวที่ 1 ของ Google Sheet Record_UPS
const FORM_FIELDS = [
  // Page 1
  { id: 'Work Order', label: 'Work Order', type: 'number' },
  { id: 'Date/Time', label: 'Date/Time', type: 'datetime-local' },
  { id: 'Location', label: 'Location', type: 'select' }, 
  { id: 'Recorded By', label: 'Recorded By', type: 'text' },
  { id: 'Charger Cubical Tagname', label: 'Charger Cubical Tagname', type: 'select' },
  { id: 'Voltage(V)', label: 'Voltage(V)', type: 'number' },
  { id: 'Current(A)', label: 'Current(A)', type: 'number' },
  { id: 'AC Input Status', label: 'AC Input Status', type: 'select' },
  { id: 'Charger Mode Select Auto Status', label: 'Charger Mode Select Auto Status', type: 'select' },
  
  // Page 2
  { id: 'Power Distribution Box Tagname', label: 'Power Distribution Box Tagname', type: 'select' },
  { id: 'Breaker name SW off', label: 'Breaker name SW off', type: 'multi-select' },
  { id: 'Main Breaker Status', label: 'Main Breaker Status', type: 'select' },
  { id: 'UPS Output Breaker Status', label: 'UPS Output Breaker Status', type: 'select' },
  { id: 'Bypass Breaker Status', label: 'Bypass Breaker Status', type: 'select' },
  { id: 'UPS Service Q4 Breaker Status', label: 'UPS Service Q4 Breaker Status', type: 'select' },

  // Page 3
  { id: 'UPS Tagname', label: 'UPS Tagname', type: 'text' },
  { id: 'UPS Band', label: 'UPS Band', type: 'text' },
  { id: 'UPS Model', label: 'UPS Model', type: 'text' },
  { id: 'Serial Number', label: 'Serial Number', type: 'text' },
  { id: 'Supply Equipment', label: 'Supply Equipment', type: 'select' },
  { id: 'Input Voltage(L1)', label: 'Input Voltage(L1)', type: 'number' },
  { id: 'Input Voltage(L2)', label: 'Input Voltage(L2)', type: 'number' },
  { id: 'Input Voltage(L3)', label: 'Input Voltage(L3)', type: 'number' },

  // Page 4
  { id: 'Frequent(Hz)', label: 'Frequent(Hz)', type: 'number' },
  { id: 'Output Voltage', label: 'Output Voltage', type: 'number' },
  { id: 'Bypass Voltage', label: 'Bypass Voltage', type: 'number' },
  { id: 'Battery Voltage(+)', label: 'Battery Voltage(+)', type: 'number' },
  { id: 'Battery Charger(+)', label: 'Battery Charger(+)', type: 'number' },
  { id: 'Autonomy Time', label: 'Autonomy Time', type: 'duration' },
  { id: 'Output Load(%)', label: 'Output Load(%)', type: 'number' },
  { id: 'Output Current(A)', label: 'Output Current(A)', type: 'number' },
  { id: 'Load PF', label: 'Load PF', type: 'number' },
  { id: 'Load CF', label: 'Load CF', type: 'number' },
  { id: 'Temp Backup (Celsius)', label: 'Temp Backup (Celsius)', type: 'number' },
  { id: 'Test Battery Health', label: 'Test Battery Health', type: 'select' },
];

interface UpsData {
    location: string;
    tagname: string;
    powerBox: string;
    upsTagname?: string;
    upsBand?: string;
    upsModel?: string;
    serialNumber?: string;
}

const formatDateToCustomString = (isoString: string): string => {
  if (!isoString) return '';
  try {
    if (isoString.includes('T')) {
         const [datePart, timePart] = isoString.split('T');
         const parts = datePart.split('-');
         if (parts.length === 3) {
             const day = parts[2];
             const month = parts[1]; // Keep as MM/DD/YYYY or DD/MM/YYYY based on your sheet pref
             const year = parts[0];
             return `${day}/${month}/${year} ${timePart}`;
         }
    }
    return isoString;
  } catch (error) {
    return isoString; 
  }
};

const CreatePmUpsForm: React.FC<CreatePmUpsFormProps> = ({ scriptUrl, onCancel, onSuccess }) => {
  const [formData, setFormData] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    const now = new Date();
    const currentDateTime = new Date(now.getTime() - (now.getTimezoneOffset() * 60000)).toISOString().slice(0, 16);

    FORM_FIELDS.forEach(field => {
      initial[field.id] = field.id === 'Date/Time' ? currentDateTime : '';
    });
    return initial;
  });

  const [currentStep, setCurrentStep] = useState(1);
  const [isBreakerDropdownOpen, setIsBreakerDropdownOpen] = useState(false);
  const [upsDataList, setUpsDataList] = useState<UpsData[]>([]);
  const [locationOptions, setLocationOptions] = useState<string[]>([]);
  const [tagnameOptions, setTagnameOptions] = useState<string[]>([]);
  const [powerBoxOptions, setPowerBoxOptions] = useState<string[]>([]);
  const [existingWorkOrders, setExistingWorkOrders] = useState<Set<string>>(new Set());
  const [workOrderError, setWorkOrderError] = useState<string>('');
  
  const stepCounts = [9, 6, 8, 12];
  const totalSteps = stepCounts.length;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const fetchUpsData = async () => {
        try {
            const res = await fetch(`${scriptUrl}?action=getUpsData`, { credentials: 'omit' });
            const json = await res.json();
            if (isMounted && json.success && Array.isArray(json.data)) {
                setUpsDataList(json.data);
                const uniqueLocs = Array.from(new Set(json.data.map((d: any) => d.location))).filter(Boolean) as string[];
                setLocationOptions(uniqueLocs);
            }
        } catch (error) { console.error("Failed to fetch UPS reference data", error); }
    };

    const fetchWO = async () => {
        try {
            const res = await fetch(`${scriptUrl}?action=getData&type=pm_ups&area=Pulp 2`, { credentials: 'omit' });
            const json = await res.json();
            if (isMounted && json.success && json.data?.length > 0) {
                const existing = new Set<string>();
                for (let i = 1; i < json.data.length; i++) {
                    if (json.data[i][0]) existing.add(String(json.data[i][0]).trim());
                }
                setExistingWorkOrders(existing);
            }
        } catch (err) { console.error("Failed to fetch WO data", err); }
    };
    fetchUpsData();
    fetchWO();
    return () => { isMounted = false; };
  }, [scriptUrl]);

  useEffect(() => {
    const loc = formData['Location'];
    if (loc) {
        const filtered = upsDataList.filter(item => item.location === loc);
        setTagnameOptions([...new Set(filtered.map(item => item.tagname).filter(Boolean))]);
        setPowerBoxOptions([...new Set(filtered.map(item => item.powerBox).filter(Boolean))].sort());
    } else {
        setTagnameOptions([]);
        setPowerBoxOptions([]);
    }
  }, [formData['Location'], upsDataList]);

  useEffect(() => {
    const box = formData['Power Distribution Box Tagname'];
    const loc = formData['Location'];
    if (box && loc) {
        const match = upsDataList.find(d => d.powerBox === box && d.location === loc);
        if (match) {
             setFormData(prev => ({
                ...prev,
                ['UPS Tagname']: match.upsTagname || '', 
                ['UPS Band']: match.upsBand || '',
                ['UPS Model']: match.upsModel || '', 
                ['Serial Number']: match.serialNumber || ''
            }));
        }
    }
  }, [formData['Power Distribution Box Tagname'], formData['Location'], upsDataList]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'Work Order') {
        const trimmed = value.trim();
        if (existingWorkOrders.has(trimmed)) setWorkOrderError(`Work Order "${trimmed}" already exists.`);
        else setWorkOrderError('');
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleBreakerSelection = (option: string) => {
    const fieldId = 'Breaker name SW off';
    let current = formData[fieldId] ? formData[fieldId].split(',').map(s => s.trim()).filter(Boolean) : [];
    if (option === 'None') current = current.includes('None') ? [] : ['None'];
    else {
        current = current.filter(c => c !== 'None');
        if (current.includes(option)) current = current.filter(c => c !== option);
        else current.push(option);
    }
    current.sort((a, b) => (a === 'None' ? -1 : (b === 'None' ? 1 : parseInt(a) - parseInt(b))));
    setFormData(prev => ({ ...prev, [fieldId]: current.join(',') }));
  };

  const handleNext = () => { if (currentStep === 1 && workOrderError) return; if (currentStep < totalSteps) { setCurrentStep(prev => prev + 1); window.scrollTo(0, 0); } };
  const handleBack = () => { if (currentStep > 1) setCurrentStep(prev => prev - 1); else onCancel(); };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (currentStep < totalSteps) { handleNext(); return; }
    if (!isConfirming) { setIsConfirming(true); return; }
    if (isSubmitting) return;

    setIsSubmitting(true);
    setSubmitStatus('idle');
    try {
      const formBody = new FormData();
      formBody.append('action', 'createPmUpsEntry');
      
      Object.entries(formData).forEach(([key, value]) => {
         if (key === 'Date/Time') {
             formBody.append(key, formatDateToCustomString(value as string));
         } else {
             formBody.append(key, String(value || ''));
         }
      });

      const res = await fetch(scriptUrl, { method: 'POST', credentials: 'omit', body: formBody });
      const result = await res.json();
      if (result.success) {
        setSubmitStatus('success');
        setTimeout(onCancel, 2000);
      } else { throw new Error(result.error || 'Server error'); }
    } catch (err: any) {
        setSubmitStatus('error');
        setErrorMessage(err.message || 'Failed to submit');
    } finally { setIsSubmitting(false); }
  };

  const renderFields = () => {
    let startIndex = 0;
    for (let i = 0; i < currentStep - 1; i++) startIndex += stepCounts[i];
    const currentFields = FORM_FIELDS.slice(startIndex, startIndex + stepCounts[currentStep - 1]);

    const isNotVictron = formData['UPS Band']?.trim().toUpperCase() !== 'VICTRON';
    const isChargerNone = formData['Charger Cubical Tagname']?.trim().toUpperCase() === 'NONE';

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fadeIn">
            {currentFields.map((field) => {
                // Conditional Hiding
                if (formData['Supply Equipment'] === '1 IN 1 OUT' && (field.id === 'Input Voltage(L2)' || field.id === 'Input Voltage(L3)')) return null;
                if (isNotVictron && ['Load PF', 'Load CF', 'Output Current(A)'].includes(field.id)) return null;
                if (isChargerNone && ['Voltage(V)', 'Current(A)', 'AC Input Status', 'Charger Mode Select Auto Status'].includes(field.id)) return null;

                const hasError = field.id === 'Work Order' && !!workOrderError;
                const commonClasses = `w-full px-4 py-2 border rounded-md focus:outline-none focus:ring-2 text-sm bg-charcoal/50 text-cream placeholder-cream/40 ${hasError ? 'border-red-500 ring-red-500' : 'border-charcoal focus:ring-pale-yellow'}`;

                if (field.type === 'duration') {
                    const parts = (formData[field.id] || '00:00:00').split(':');
                    const updateDur = (idx: number, val: string) => {
                        const newParts = [...parts];
                        let num = Math.max(0, parseInt(val || '0'));
                        if (idx > 0) num = Math.min(59, num);
                        newParts[idx] = num.toString().padStart(2, '0');
                        setFormData(prev => ({ ...prev, [field.id]: newParts.join(':') }));
                    };
                    return (
                        <div key={field.id} className="col-span-1">
                            <label className="block text-xs font-bold text-cream/70 mb-1 uppercase">{field.label}</label>
                            <div className="flex items-center space-x-1">
                                <input type="number" placeholder="HH" className="w-full p-2 bg-charcoal/30 border border-charcoal rounded text-center text-cream text-xs" value={parts[0]} onChange={e => updateDur(0, e.target.value)} />
                                <span className="text-cream">:</span>
                                <input type="number" placeholder="MM" className="w-full p-2 bg-charcoal/30 border border-charcoal rounded text-center text-cream text-xs" value={parts[1]} onChange={e => updateDur(1, e.target.value)} />
                                <span className="text-cream">:</span>
                                <input type="number" placeholder="SS" className="w-full p-2 bg-charcoal/30 border border-charcoal rounded text-center text-cream text-xs" value={parts[2]} onChange={e => updateDur(2, e.target.value)} />
                            </div>
                        </div>
                    );
                }

                return (
                <div key={field.id} className={field.id === 'Breaker name SW off' ? 'sm:col-span-2' : ''}>
                    <label className="block text-xs font-bold text-cream/70 mb-1 uppercase tracking-wider">{field.label}</label>
                    {field.id === 'Location' ? (
                        <select name={field.id} value={formData[field.id]} onChange={handleChange} className={commonClasses} required>
                            <option value="">Select Location</option>
                            {locationOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                    ) : field.id === 'Charger Cubical Tagname' ? (
                        <select name={field.id} value={formData[field.id]} onChange={handleChange} disabled={!formData['Location']} className={commonClasses}>
                            <option value="">Select Tagname</option>
                            {tagnameOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                    ) : field.id === 'Power Distribution Box Tagname' ? (
                         <select name={field.id} value={formData[field.id]} onChange={handleChange} disabled={!formData['Location']} className={commonClasses}>
                            <option value="">Select Power Box</option>
                            {powerBoxOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                    ) : field.type === 'multi-select' ? (
                        <div className="relative">
                            <div onClick={() => setIsBreakerDropdownOpen(!isBreakerDropdownOpen)} className={`${commonClasses} cursor-pointer flex justify-between items-center`}>
                                <span className="truncate">{formData[field.id] || 'Select Breakers'}</span>
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M19 9l-7 7-7-7" /></svg>
                            </div>
                            {isBreakerDropdownOpen && (
                                <div className="absolute z-50 mt-1 w-full bg-charcoal border border-teal/50 rounded shadow-2xl p-3 max-h-60 overflow-y-auto">
                                    <div className="grid grid-cols-4 gap-2 mb-2">
                                        {['None', ...Array.from({length: 20}, (_, i) => String(i + 1))].map(opt => {
                                            const sel = formData[field.id]?.split(',').includes(opt);
                                            return (
                                                <button key={opt} type="button" onClick={() => handleBreakerSelection(opt)} className={`px-1 py-2 text-[10px] font-bold rounded border ${sel ? 'bg-pale-yellow text-charcoal' : 'bg-charcoal/80 text-cream border-white/10'}`}>{opt}</button>
                                            );
                                        })}
                                    </div>
                                    <button type="button" onClick={() => setIsBreakerDropdownOpen(false)} className="w-full py-1 text-xs text-pale-yellow bg-teal/20 rounded">Done</button>
                                </div>
                            )}
                        </div>
                    ) : ['Status', 'Health', 'Equipment'].some(k => field.label.includes(k)) ? (
                        <div className="flex gap-1">
                            {(field.id === 'Supply Equipment' ? ['3 IN 1 OUT', '1 IN 1 OUT'] : 
                              (field.id === 'Test Battery Health' ? ['YES', 'NO'] : ['ON', 'OFF', 'NONE'])
                            ).map(opt => (
                                <button key={opt} type="button" onClick={() => setFormData(prev => ({ ...prev, [field.id]: opt }))} className={`flex-1 py-2 rounded text-[10px] font-black border transition-all ${formData[field.id] === opt ? 'bg-pale-yellow text-charcoal' : 'bg-charcoal/40 text-cream/50 border-charcoal'}`}>{opt}</button>
                            ))}
                        </div>
                    ) : (
                        <>
                            <input 
                                type={field.type} 
                                name={field.id} 
                                value={formData[field.id]} 
                                onChange={handleChange} 
                                className={commonClasses} 
                                readOnly={['UPS Tagname', 'UPS Band', 'UPS Model', 'Serial Number'].includes(field.id)} 
                            />
                            {hasError && <p className="text-red-400 text-[10px] mt-1">{workOrderError}</p>}
                        </>
                    )}
                </div>
            )})}
        </div>
    );
  };

  return (
    <div className="bg-teal p-6 rounded-lg shadow-xl border border-charcoal/20">
      <div className="mb-6 flex justify-between items-center border-b border-charcoal/30 pb-4">
          <h3 className="text-xl font-bold text-pale-yellow uppercase tracking-wider">PM UPS FORM</h3>
          <span className="text-xs text-cream/50 font-black">PAGE {currentStep} / {totalSteps}</span>
      </div>
      
      <form onSubmit={handleSubmit} className="space-y-6">
        {renderFields()}
        
        {currentStep === totalSteps && isConfirming && (
            <div className="bg-charcoal/30 p-4 rounded-lg border border-pale-yellow/50 animate-fadeIn">
                <p className="text-pale-yellow text-xs font-bold mb-2">Review Data Before Save:</p>
                <ul className="text-[10px] text-cream/80 grid grid-cols-2 gap-x-4 gap-y-1">
                    {Object.entries(formData).slice(0, 8).map(([k, v]) => (
                        <li key={k} className="truncate"><span className="opacity-50">{k}:</span> {v}</li>
                    ))}
                </ul>
            </div>
        )}

        <div className="pt-6 mt-4 border-t border-charcoal/30 flex gap-3">
          <button type="button" onClick={isConfirming ? () => setIsConfirming(false) : handleBack} className="flex-1 py-3 border border-charcoal rounded text-cream font-bold transition-all">
              {isConfirming ? 'EDIT' : (currentStep === 1 ? 'CANCEL' : 'BACK')}
          </button>
          <button type="submit" disabled={isSubmitting || !!workOrderError} className="flex-1 py-3 rounded font-black bg-pale-yellow text-charcoal hover:opacity-90 flex items-center justify-center">
              {isSubmitting ? <LoadingSpinner size="h-5 w-5" /> : (currentStep < totalSteps ? 'NEXT' : (isConfirming ? 'SAVE TO SHEET' : 'REVIEW & SAVE'))}
          </button>
        </div>
      </form>

      {submitStatus === 'success' && <div className="mt-4 p-4 bg-pale-yellow/10 border border-pale-yellow text-pale-yellow rounded text-center font-bold text-sm">บันทึกข้อมูลเรียบร้อยแล้ว</div>}
      {submitStatus === 'error' && <div className="mt-4 p-4 bg-red-500/10 border border-red-500 text-red-300 rounded text-center text-xs font-bold">{errorMessage}</div>}
    </div>
  );
};

export default CreatePmUpsForm;
