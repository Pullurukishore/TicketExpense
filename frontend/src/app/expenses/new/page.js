'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconArrowLeft,
  IconCalendar,
  IconPlus,
  IconTrash,
  IconUpload,
  IconX,
  IconMapPin,
  IconCar,
  IconBike,
  IconAuto,
  IconRapido,
  IconMetro,
  IconBus,
  IconTrain,
  IconPlane,
  IconPaperclip,
  IconFileText,
  IconEye,
  IconUtensils,
  IconBuilding,
  IconPackage,
  IconCheckCircle,
  IconArrowsExchange,
  IconCopy,
  IconCamera,
  IconRefreshCw,
} from '@/components/icons';
import InlineMileageMap from '@/components/InlineMileageMap';
import ProofViewerModal from '@/components/ProofViewerModal';
import { extractAllProofs } from '@/lib/proofUtils';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api').replace('/api', '');

const DEFAULT_BIKE_RATE = 5.0;

const CATEGORIES = [
  { id: 'DA', label: 'Daily Allowance / Meals', shortLabel: 'Meals & DA', icon: IconUtensils, color: '#f97316' },
  { id: 'TRAVELLING', label: 'Travelling / Mileage', shortLabel: 'Travelling', icon: IconCar, color: '#3b82f6' },
  { id: 'ROOMS', label: 'Rooms / Accommodation', shortLabel: 'Rooms & Stay', icon: IconBuilding, color: '#8b5cf6' },
  { id: 'OTHERS', label: 'Others / Supplies', shortLabel: 'Others / Misc', icon: IconPackage, color: '#64748b' },
];

const SITE_PURPOSES = [
  'Breakdown Maintenance',
  'Preventive Maintenance (AMC)',
  'Installation & Commissioning',
  'Relocation / Re-installation',
  'Software / PLC Upgrade',
  'Customer Training',
  'Warranty Service',
  'Site Survey & Inspection',
  'Spare Parts Replacement',
  'Other',
];

const TRAVEL_MODES = [
  {
    id: 'BIKE',
    label: 'Bike (Two-Wheeler)',
    shortLabel: 'Bike (Mileage)',
    icon: IconBike,
    color: '#f97316',
    requiresMap: true,
    rate: 5.0,
    hint: 'Self-driven mileage allowance with automated route & per-km calculation',
  },
  {
    id: 'CAR',
    label: 'Car / Cab (Uber / Ola)',
    shortLabel: 'Car / Cab',
    icon: IconCar,
    color: '#3b82f6',
    requiresMap: false,
    hint: 'Commercial cab or taxi fare with receipt proof',
  },
  {
    id: 'AUTO',
    label: 'Auto-Rickshaw',
    shortLabel: 'Auto',
    icon: IconAuto,
    color: '#eab308',
    requiresMap: false,
    hint: 'Metered or fixed auto-rickshaw ride fare',
  },
  {
    id: 'RAPIDO',
    label: 'Rapido (Bike Taxi)',
    shortLabel: 'Rapido',
    icon: IconRapido,
    color: '#f59e0b',
    requiresMap: false,
    hint: 'App-booked bike taxi ride with digital receipt',
  },
  {
    id: 'METRO',
    label: 'Metro Rail',
    shortLabel: 'Metro',
    icon: IconMetro,
    color: '#06b6d4',
    requiresMap: false,
    hint: 'City metro smartcard or token ticket fare',
  },
  {
    id: 'BUS',
    label: 'Bus (Transit / Intercity)',
    shortLabel: 'Bus',
    icon: IconBus,
    color: '#10b981',
    requiresMap: false,
    hint: 'Public transit or interstate bus ticket',
  },
  {
    id: 'TRAIN',
    label: 'Train (Railway / IRCTC)',
    shortLabel: 'Train',
    icon: IconTrain,
    color: '#8b5cf6',
    requiresMap: false,
    hint: 'Railway reservation ticket or local train pass',
  },
  {
    id: 'FLIGHT',
    label: 'Flight / Air Travel',
    shortLabel: 'Flight',
    icon: IconPlane,
    color: '#ec4899',
    requiresMap: false,
    hint: 'Domestic or international flight ticket with boarding pass',
  },
];

const formatFileSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
};

export default function NewExpensePage() {
  const router = useRouter();
  const { user } = useAuth();
  const fileInputRef = useRef(null);

  const isApproverRole = user?.role === 'ADMIN' || user?.role === 'LEAD' || user?.role === 'ZONE_MANAGER' || user?.role === 'ZONE_USER';

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/expenses/claims');
    }
  };

  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // 1. Site Visit Details (Sequence: Date -> Customer -> Place -> Ticket No (Opt) -> Machine No (Opt) -> Purpose of Site -> PO / SO No)
  const [claimDate, setClaimDate] = useState(new Date().toISOString().split('T')[0]);
  const [customer, setCustomer] = useState('');
  const [place, setPlace] = useState('');
  const [ticketNo, setTicketNo] = useState('');
  const [machineNo, setMachineNo] = useState('');
  const [purpose, setPurpose] = useState('');
  const [customPurpose, setCustomPurpose] = useState('');
  const [poSoNo, setPoSoNo] = useState('');
  const poSoInputRef = useRef(null);
  const [editId, setEditId] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [ticketId, setTicketId] = useState(null);
  const [activityLogId, setActivityLogId] = useState(null);
  const [activityScheduleId, setActivityScheduleId] = useState(null);
  const [availableTickets, setAvailableTickets] = useState([]);
  const [availableActivities, setAvailableActivities] = useState([]);
  const [existingClaimsCount, setExistingClaimsCount] = useState(0);

  // 2. Down-by-down Stacked Expense Items Array
  const [items, setItems] = useState([
    {
      id: 1,
      category: '',
      travelMode: '',
      fromLocation: '',
      toLocation: '',
      fromCoords: null,
      toCoords: null,
      distanceKm: '',
      isRoundTrip: false,
      ratePerKm: DEFAULT_BIKE_RATE,
      amount: '',
      currency: 'INR',
      merchant: '',
      expenseDate: new Date().toISOString().split('T')[0],
      description: '',
    },
  ]);

  // 3. Final Receipts & Proof Attachments (Single unified uploader at the bottom)
  const [claimReceipts, setClaimReceipts] = useState([]);
  const [isUploadingReceipts, setIsUploadingReceipts] = useState(false);

  // Mobile Camera Capture Ref
  const cameraInputRef = useRef(null);

  // Best-in-class unified Proof Viewer Modal state
  const [proofViewer, setProofViewer] = useState({ open: false, index: 0 });

  // Camera Capture Modal State
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [cameraFacingMode, setCameraFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const stopCamera = () => {
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((track) => track.stop());
      } catch (err) {
        console.warn('Error stopping camera tracks:', err);
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const startCamera = async (facing = cameraFacingMode) => {
    stopCamera();
    setCameraError('');
    setIsStartingCamera(true);
    setCapturedPhoto(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not supported directly in this browser or requires a secure context (HTTPS/localhost).');
      setIsStartingCamera(false);
      return;
    }

    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch (modeErr) {
        // Fallback to any available video camera
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err) {
      console.warn('Camera access failed:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setCameraError('Camera permission was denied. Please allow camera permissions in your browser address bar.');
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setCameraError('No camera was detected on this device.');
      } else if (
        err.name === 'NotReadableError' ||
        err.name === 'TrackStartError' ||
        (err.message && err.message.toLowerCase().includes('video source'))
      ) {
        setCameraError(
          'Camera is currently in use by another app (e.g. Teams, Zoom, another tab) or blocked by a laptop physical slider / Windows Privacy setting.'
        );
      } else {
        setCameraError('Could not start camera: ' + (err.message || 'Please check device permissions.'));
      }
    } finally {
      setIsStartingCamera(false);
    }
  };

  const openCameraModal = () => {
    setIsCameraOpen(true);
    setCapturedPhoto(null);
    startCamera(cameraFacingMode);
  };

  const closeCameraModal = () => {
    stopCamera();
    setIsCameraOpen(false);
    setCapturedPhoto(null);
    setCameraError('');
  };

  const flipCamera = () => {
    const nextMode = cameraFacingMode === 'environment' ? 'user' : 'environment';
    setCameraFacingMode(nextMode);
    startCamera(nextMode);
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setCapturedPhoto(dataUrl);
    stopCamera();
  };

  const retakePhoto = () => {
    setCapturedPhoto(null);
    startCamera(cameraFacingMode);
  };

  const usePhoto = async () => {
    if (!capturedPhoto) return;
    try {
      const res = await fetch(capturedPhoto);
      const blob = await res.blob();
      const file = new File([blob], `receipt-photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
      closeCameraModal();
      await handleReceiptUpload(null, [file]);
    } catch (err) {
      console.error('Failed to attach photo:', err);
      setError('Failed to process captured photo.');
    }
  };

  // Ensure camera stream is stopped if navigating away or unmounting
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  // Dropdown open states by item index
  const [openCategoryIndex, setOpenCategoryIndex] = useState(null);
  const [openTravelModeIndex, setOpenTravelModeIndex] = useState(null);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (!event.target.closest(`.${styles.customSelectWrapper}`)) {
        setOpenCategoryIndex(null);
        setOpenTravelModeIndex(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load draft expense when in edit mode (?edit=ID or ?id=ID)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const targetId = params.get('edit') || params.get('id');
      if (targetId) {
        setEditId(targetId);
        setIsEditMode(true);
        loadExpenseForEdit(targetId);
      } else {
        // Auto-fill from ticket or any activity schedule integration query params
        const ticketIdParam = params.get('ticketId');
        if (ticketIdParam) {
          const parsedTid = parseInt(ticketIdParam, 10);
          if (!isNaN(parsedTid)) {
            setTicketId(parsedTid);
            api.get(`/expenses?ticketId=${parsedTid}&limit=5`).then((r) => {
              const list = r.data?.expenses || (Array.isArray(r.data) ? r.data : []);
              setExistingClaimsCount(list.length);
            }).catch(() => null);
          }
        }
        const activityIdParam = params.get('activityLogId') || params.get('activityId');
        if (activityIdParam) {
          const parsedAid = parseInt(activityIdParam, 10);
          if (!isNaN(parsedAid)) setActivityLogId(parsedAid);
        }
        const scheduleIdParam = params.get('activityScheduleId');
        if (scheduleIdParam) {
          const parsedSid = parseInt(scheduleIdParam, 10);
          if (!isNaN(parsedSid)) setActivityScheduleId(parsedSid);
        }
        const ticketNoParam = params.get('ticketNo');
        if (ticketNoParam) setTicketNo(ticketNoParam);
        const customerParam = params.get('customer');
        if (customerParam) setCustomer(customerParam);
        const machineNoParam = params.get('machineNo');
        if (machineNoParam) setMachineNo(machineNoParam);
        const locationParam = params.get('location') || params.get('place');
        if (locationParam) setPlace(locationParam);

        // Auto-fill Activity Purpose
        const purposeParam = params.get('purpose');
        if (purposeParam) {
          if (SITE_PURPOSES.includes(purposeParam)) {
            setPurpose(purposeParam);
          } else {
            setPurpose('Other');
            setCustomPurpose(purposeParam);
          }
        }

        // Auto-fill Travel Route (From -> To -> KM) if provided by activity tracker
        const fromParam = params.get('from') || params.get('fromLocation');
        const toParam = params.get('to') || params.get('toLocation');
        const kmParam = params.get('km') || params.get('distanceKm');
        const modeParam = (params.get('mode') || params.get('travelMode') || 'BIKE').toUpperCase();

        if (fromParam || toParam || kmParam) {
          const parsedKm = parseFloat(kmParam) || 0;
          const defaultRate = DEFAULT_BIKE_RATE;
          const calculatedAmt = parsedKm > 0 ? (parsedKm * defaultRate).toFixed(2) : '';

          setItems([
            {
              id: 1,
              category: 'TRAVELLING',
              travelMode: modeParam || 'BIKE',
              fromLocation: fromParam || '',
              toLocation: toParam || locationParam || '',
              fromCoords: null,
              toCoords: null,
              distanceKm: kmParam || '',
              isRoundTrip: params.get('roundTrip') === 'true',
              ratePerKm: defaultRate,
              amount: calculatedAmt,
              currency: 'INR',
              merchant: '',
              expenseDate: new Date().toISOString().split('T')[0],
              description: params.get('activityTitle') ? `Travel for activity: ${params.get('activityTitle')}` : '',
            }
          ]);
        }
      }
    }

    // Load user's tickets and recent activities for quick Work-to-Expense linking
    Promise.allSettled([
      api.get('/tickets?limit=30'),
      api.get('/activities?limit=15&includeTicket=true'),
    ]).then(([tRes, aRes]) => {
      if (tRes.status === 'fulfilled') {
        const d = tRes.value?.data;
        const list = d?.tickets || d?.data || (Array.isArray(d) ? d : []);
        setAvailableTickets(list);
      }
      if (aRes.status === 'fulfilled') {
        const d = aRes.value?.data;
        const list = d?.activities || (Array.isArray(d) ? d : []);
        setAvailableActivities(list);
      }
    });
  }, []);

  const handleLinkTicketSelect = async (selectedTid) => {
    if (!selectedTid) {
      setTicketId(null);
      setExistingClaimsCount(0);
      return;
    }
    const tid = parseInt(selectedTid, 10);
    setTicketId(tid);
    const t = availableTickets.find((item) => item.id === tid);
    if (t) {
      setTicketNo(String(t.ticketNumber || t.id));
      if (!customer && t.customer?.companyName) setCustomer(t.customer.companyName);
      if (!place && (t.customer?.address || t.asset?.location)) setPlace(t.customer?.address || t.asset?.location || '');
      if (!machineNo && (t.asset?.serialNo || t.asset?.serialNumber)) setMachineNo(t.asset.serialNo || t.asset.serialNumber || '');
      if (!poSoNo && t.poNumber) setPoSoNo(t.poNumber);
      if (!purpose) setPurpose('Breakdown Maintenance');
      const countFromTicket = t._count?.expenseClaims || 0;
      setExistingClaimsCount(countFromTicket);
      try {
        const res = await api.get(`/expenses?ticketId=${tid}&limit=5`);
        const list = res.data?.expenses || (Array.isArray(res.data) ? res.data : []);
        setExistingClaimsCount(list.length);
      } catch {
        // keep cached count
      }
    }
  };

  const handleLinkActivitySelect = (selectedAid) => {
    if (!selectedAid) {
      setActivityLogId(null);
      return;
    }
    const aid = parseInt(selectedAid, 10);
    setActivityLogId(aid);
    const a = availableActivities.find((item) => item.id === aid);
    if (a) {
      if (a.activityScheduleId) setActivityScheduleId(a.activityScheduleId);
      if (a.ticket?.id) {
        setTicketId(a.ticket.id);
        setTicketNo(String(a.ticket.ticketNumber || a.ticket.id));
      }
      if (!place && a.location) setPlace(a.location);
      if (!purpose) {
        if (a.activityType === 'INSTALLATION') setPurpose('Installation & Commissioning');
        else if (a.activityType === 'MAINTENANCE' || a.activityType === 'MAINTENANCE_PLANNED') setPurpose('Preventive Maintenance (AMC)');
        else if (a.activityType === 'SPARE_REPLACEMENT') setPurpose('Spare Parts Replacement');
        else if (a.activityType === 'TICKET_WORK') setPurpose('Breakdown Maintenance');
        else setPurpose('Other');
      }
    }
  };

  const loadExpenseForEdit = async (id) => {
    try {
      setEditLoading(true);
      const res = await api.get(`/expenses/${id}`);
      const exp = res.data;
      if (exp) {
        if (exp.claimDate) {
          setClaimDate(new Date(exp.claimDate).toISOString().split('T')[0]);
        }
        setCustomer(exp.customer || '');
        setPlace(exp.location || '');
        setTicketNo(exp.ticketNo || '');
        setMachineNo(exp.machineNo || '');
        if (exp.purpose) {
          if (SITE_PURPOSES.includes(exp.purpose)) {
            setPurpose(exp.purpose);
          } else {
            setPurpose('Other');
            setCustomPurpose(exp.purpose);
          }
        }
        setPoSoNo(exp.poSoNo || '');
        if (exp.receipts) {
          const list = exp.receipts
            .split(',')
            .filter(Boolean)
            .map((url) => ({
              url: url.trim(),
              name: url.trim().split('/').pop() || 'Receipt Proof',
            }));
          setClaimReceipts(list);
        }
        if (exp.items && Array.isArray(exp.items) && exp.items.length > 0) {
          setItems(
            exp.items.map((it, idx) => {
              const desc = it.description || '';
              const merchantMatch = desc.match(/Merchant:\s*([^|]+)/i);
              const merchant = merchantMatch ? merchantMatch[1].trim() : '';

              let travelMode = '';
              let fromLocation = '';
              let toLocation = '';
              let distanceKm = '';
              let isRoundTrip = desc.includes('Round Trip') || desc.includes('Round-trip');

              if (it.category === 'TRAVELLING') {
                const modeMatch = desc.match(/\[Travel:\s*([^\]]+)\]/i);
                const modeStr = modeMatch ? modeMatch[1].trim().toLowerCase() : '';
                if (modeStr.includes('bike')) travelMode = 'BIKE';
                else if (modeStr.includes('car') || modeStr.includes('cab')) travelMode = 'CAR';
                else if (modeStr.includes('auto')) travelMode = 'AUTO';
                else if (modeStr.includes('rapido')) travelMode = 'RAPIDO';
                else if (modeStr.includes('metro')) travelMode = 'METRO';
                else if (modeStr.includes('bus')) travelMode = 'BUS';
                else if (modeStr.includes('train')) travelMode = 'TRAIN';
                else if (modeStr.includes('plane') || modeStr.includes('flight')) travelMode = 'PLANE';

                const routeMatch = desc.match(/Route:\s*([^→|]+)→([^(\[|]+)/i);
                if (routeMatch) {
                  fromLocation = routeMatch[1].trim();
                  toLocation = routeMatch[2].trim();
                }
                const distMatch = desc.match(/\(([\d.]+)\s*km/i);
                if (distMatch) {
                  distanceKm = distMatch[1];
                }
              }

              const cleanNotes = desc
                .split('|')
                .map((s) => s.trim())
                .filter(
                  (s) =>
                    !s.startsWith('Merchant:') &&
                    !s.startsWith('[Travel:') &&
                    !s.startsWith('Route:')
                )
                .join(' | ');

              return {
                id: idx + 1,
                category: it.category || '',
                travelMode: travelMode || (it.category === 'TRAVELLING' ? 'CAR' : ''),
                fromLocation,
                toLocation,
                fromCoords: null,
                toCoords: null,
                distanceKm,
                isRoundTrip,
                ratePerKm: DEFAULT_BIKE_RATE,
                amount: it.amount || '',
                currency: 'INR',
                merchant,
                expenseDate: it.expenseDate
                  ? new Date(it.expenseDate).toISOString().split('T')[0]
                  : claimDate,
                description: cleanNotes,
              };
            })
          );
        }
      }
    } catch (err) {
      console.error('Failed to load expense for editing:', err);
      setError('Unable to load expense claim details. Please try again.');
    } finally {
      setEditLoading(false);
    }
  };

  // Update specific item field
  const updateItem = (index, field, value) => {
    const errorKey = `item_${index}_${field}`;
    if (fieldErrors[errorKey] || fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[errorKey];
        delete next[field];
        return next;
      });
    }
    if (error) setError('');

    setItems((prev) => {
      const updated = [...prev];
      const item = { ...updated[index], [field]: value };
      if (field === 'category' && value !== 'TRAVELLING') {
        item.travelMode = '';
      }
      updated[index] = item;
      return updated;
    });
  };

  // Switch travel type for specific item
  const handleTravelModeChange = (index, modeId) => {
    const modeObj = TRAVEL_MODES.find((m) => m.id === modeId);
    setItems((prev) => {
      const updated = [...prev];
      const item = { ...updated[index] };
      item.travelMode = modeId;
      if (modeObj?.requiresMap) {
        item.ratePerKm = modeObj.rate || DEFAULT_BIKE_RATE;
      } else {
        item.fromLocation = '';
        item.toLocation = '';
        item.fromCoords = null;
        item.toCoords = null;
        item.distanceKm = '';
        item.isRoundTrip = false;
      }
      updated[index] = item;
      return updated;
    });
  };

  // Add another expense item (stacks down by down)
  const handleAddNewItem = () => {
    const newItem = {
      id: Date.now(),
      category: '',
      travelMode: '',
      fromLocation: '',
      toLocation: '',
      fromCoords: null,
      toCoords: null,
      distanceKm: '',
      isRoundTrip: false,
      ratePerKm: DEFAULT_BIKE_RATE,
      amount: '',
      currency: 'INR',
      merchant: '',
      expenseDate: claimDate || new Date().toISOString().split('T')[0],
      description: '',
    };
    setItems((prev) => [...prev, newItem]);
  };

  // Duplicate an expense item and insert directly below it
  const handleDuplicateItem = (index) => {
    const src = items[index];
    const duplicated = {
      ...src,
      id: Date.now(),
    };
    setItems((prev) => {
      const updated = [...prev];
      updated.splice(index + 1, 0, duplicated);
      return updated;
    });
  };

  // Remove an item
  const handleRemoveItem = (index) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Client-side image compressor for high-resolution mobile camera photos
  const compressImageIfNeeded = async (file) => {
    if (!file || !file.type || !file.type.startsWith('image/')) return file;
    // Skip small images (< 1.2MB)
    if (file.size < 1.2 * 1024 * 1024) return file;

    return new Promise((resolve) => {
      const img = new Image();
      const reader = new FileReader();
      reader.onload = (e) => {
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            let { width, height } = img;
            const maxDim = 1920;

            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            canvas.toBlob(
              (blob) => {
                if (blob && blob.size < file.size) {
                  const baseName = (file.name || 'photo').replace(/\.[^/.]+$/, '');
                  const compressedFile = new File([blob], `${baseName}.jpg`, {
                    type: 'image/jpeg',
                    lastModified: Date.now(),
                  });
                  resolve(compressedFile);
                } else {
                  resolve(file);
                }
              },
              'image/jpeg',
              0.85
            );
          } catch (err) {
            console.warn('Canvas compression failed, using original file:', err);
            resolve(file);
          }
        };
        img.onerror = () => resolve(file);
        img.src = e.target.result;
      };
      reader.onerror = () => resolve(file);
      reader.readAsDataURL(file);
    });
  };

  // Handle Unified Final Receipts Upload (dropzone & mobile camera)
  const handleReceiptUpload = async (e, droppedFiles = null) => {
    const rawList = droppedFiles || Array.from(e.target?.files || []);
    if (!rawList.length) return;

    setIsUploadingReceipts(true);
    setError('');

    try {
      // Compress large mobile camera captures in parallel
      const fileList = await Promise.all(rawList.map((f) => compressImageIfNeeded(f)));

      const formData = new FormData();
      fileList.forEach((file) => {
        formData.append('receipts', file, file.name || 'receipt-photo.jpg');
      });

      const res = await api.post('/expenses/upload/receipts', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (res.data?.files) {
        const incoming = res.data.files.map((f) => ({
          url: f.url,
          name: f.originalName || f.filename,
          size: f.size,
          type: f.type,
        }));
        setClaimReceipts((prev) => [...prev, ...incoming]);
      }
    } catch (err) {
      console.warn('Batch upload failed, falling back to sequential single upload:', err);
      try {
        const uploaded = [];
        const fileList = await Promise.all(rawList.map((f) => compressImageIfNeeded(f)));
        for (const file of fileList) {
          const singleForm = new FormData();
          singleForm.append('receipt', file, file.name || 'receipt-photo.jpg');
          const singleRes = await api.post('/expenses/upload/receipt', singleForm, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          if (singleRes.data?.url) {
            uploaded.push({
              url: singleRes.data.url,
              name: singleRes.data.originalName || file.name,
              size: singleRes.data.size || file.size,
              type: singleRes.data.type || file.type,
            });
          }
        }
        if (uploaded.length > 0) {
          setClaimReceipts((prev) => [...prev, ...uploaded]);
        }
      } catch (fallbackErr) {
        setError(fallbackErr.response?.data?.error || 'Failed to upload receipt files. Allowed formats: PNG, JPG, WebP, PDF (up to 15MB).');
      }
    } finally {
      setIsUploadingReceipts(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  // Remove single receipt from the final receipts gallery
  const handleRemoveReceiptFile = (index) => {
    setClaimReceipts((prev) => prev.filter((_, i) => i !== index));
  };

  // Drag & drop handlers
  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      handleReceiptUpload(null, Array.from(e.dataTransfer.files));
    }
  };

  // Validate form in strict requested order:
  // 1. Date -> 2. Customer -> 3. Place -> 4. Machine No -> 5. Purpose of Site -> 6. Category & items
  const validateForm = () => {
    const errorsMap = {};

    // 1. Validate Date (Mandatory)
    if (!claimDate) {
      setError('Date is required. Please select the site visit date.');
      errorsMap.claimDate = true;
      setFieldErrors(errorsMap);
      return false;
    }

    // 2. Validate Customer (Mandatory)
    if (!customer || !customer.trim()) {
      setError('Customer name is required (e.g. TVS Motors, Foxconn, Tata Steel).');
      errorsMap.customer = true;
      setFieldErrors(errorsMap);
      return false;
    }

    // 3. Validate Place (Mandatory)
    if (!place || !place.trim()) {
      setError('Place is required. Please specify the site location or city (e.g. Sriperumbudur Site, Chennai).');
      errorsMap.place = true;
      setFieldErrors(errorsMap);
      return false;
    }

    // Note: Ticket No is optional (not mandatory)
    // Note: Machine No is optional (not mandatory)

    // 4. Validate Purpose of Site (Mandatory dropdown)
    if (!purpose) {
      setError('Purpose of site is required. Please select an option from the dropdown.');
      errorsMap.purpose = true;
      setFieldErrors(errorsMap);
      return false;
    }
    if (purpose === 'Other' && !customPurpose.trim()) {
      setError('Please specify the purpose of the site visit.');
      errorsMap.purpose = true;
      setFieldErrors(errorsMap);
      return false;
    }

    // 5. Validate PO / SO No (Mandatory except for 'Other' or Ticket/Activity-linked expenses)
    if (
      purpose !== 'Other' &&
      (!poSoNo || !poSoNo.trim()) &&
      !ticketId &&
      !ticketNo.trim() &&
      !activityLogId &&
      !activityScheduleId
    ) {
      setError('PO / SO No is required unless linked to a Ticket / Activity or Purpose is Other.');
      errorsMap.poSoNo = true;
      setFieldErrors(errorsMap);
      return false;
    }

    // 6. Validate Items (Category, Travel Mode/Route, Amount, Merchant)
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.category) {
        setError(`Please select a Category for Expense Item #${i + 1}.`);
        errorsMap[`item_${i}_category`] = true;
        setFieldErrors(errorsMap);
        return false;
      }
      // Validate Travel Mode & Route when Category is Travelling
      if (it.category === 'TRAVELLING') {
        if (!it.travelMode) {
          setError(`Please select a Travel Mode for Expense Item #${i + 1}.`);
          errorsMap[`item_${i}_travelMode`] = true;
          setFieldErrors(errorsMap);
          return false;
        }
        if (!it.fromLocation || !it.fromLocation.trim()) {
          setError(`Please enter the 'From' (Origin) address for Expense Item #${i + 1}.`);
          errorsMap[`item_${i}_fromLocation`] = true;
          setFieldErrors(errorsMap);
          return false;
        }
        if (!it.toLocation || !it.toLocation.trim()) {
          setError(`Please enter the 'To' (Destination) address for Expense Item #${i + 1}.`);
          errorsMap[`item_${i}_toLocation`] = true;
          setFieldErrors(errorsMap);
          return false;
        }
        if (it.travelMode === 'BIKE') {
          if (!it.distanceKm || parseFloat(it.distanceKm) <= 0) {
            setError(`Please calculate or select valid route points on the map for Expense Item #${i + 1}.`);
            errorsMap[`item_${i}_fromLocation`] = true;
            errorsMap[`item_${i}_toLocation`] = true;
            setFieldErrors(errorsMap);
            return false;
          }
        }
      }
      const amt = parseFloat(it.amount);
      if (it.amount === '' || isNaN(amt) || amt <= 0) {
        setError(`Amount is required and must be greater than 0 for Expense Item #${i + 1}.`);
        errorsMap[`item_${i}_amount`] = true;
        setFieldErrors(errorsMap);
        return false;
      }
      if (!it.merchant || !it.merchant.trim()) {
        setError(`Merchant is required for Expense Item #${i + 1}.`);
        errorsMap[`item_${i}_merchant`] = true;
        setFieldErrors(errorsMap);
        return false;
      }
    }

    setFieldErrors({});
    return true;
  };

  // Build description payload
  const buildDescription = (it) => {
    const parts = [];
    if (it.merchant) parts.push(`Merchant: ${it.merchant}`);
    if (it.category === 'TRAVELLING') {
      const modeId = it.travelMode;
      const modeObj = TRAVEL_MODES.find((m) => m.id === modeId);
      if (modeId === 'BIKE') {
        parts.push(`[Travel: Bike (Mileage)]`);
        if (it.fromLocation && it.toLocation) {
          const viaText = it.routeSummary ? ` [${it.routeSummary}]` : '';
          const roundText = it.isRoundTrip ? ' (Round Trip)' : '';
          parts.push(`Route: ${it.fromLocation} → ${it.toLocation}${viaText}${roundText} (${it.distanceKm || 0} km @ ₹${it.ratePerKm || DEFAULT_BIKE_RATE}/km)`);
        }
      } else if (modeObj) {
        parts.push(`[Travel: ${modeObj.shortLabel}]`);
        if (it.fromLocation && it.toLocation) {
          parts.push(`Route: ${it.fromLocation} → ${it.toLocation}`);
        }
      }
    }
    if (it.description) parts.push(it.description);
    return parts.join(' | ') || 'Service Expense Item';
  };

  // Submit Expense Claim
  const handleSubmit = async (saveAsDraft = false) => {
    if (!validateForm()) return;

    setError('');
    setFieldErrors({});
    setLoading(true);

    try {
      const combinedReceiptsUrl = claimReceipts.map((r) => r.url).join(',');

      const effectivePurpose = purpose === 'Other' ? (customPurpose.trim() || 'Other') : purpose;

      const payload = {
        claimDate,
        customer: customer.trim(),
        place: place.trim(),
        location: place.trim(),
        ticketId: ticketId || undefined,
        activityLogId: activityLogId || undefined,
        activityScheduleId: activityScheduleId || undefined,
        ticketNo: ticketNo.trim() || null,
        machineNo: machineNo.trim() || null,
        purpose: effectivePurpose.trim(),
        poSoNo: poSoNo.trim() || null,
        receipts: combinedReceiptsUrl || null,
        submitImmediately: !saveAsDraft,
        items: items.map((i) => ({
          category: i.category,
          amount: parseFloat(i.amount),
          merchant: (i.merchant || '').trim(),
          travelMode: i.category === 'TRAVELLING' ? i.travelMode || null : null,
          fromLocation: i.category === 'TRAVELLING' ? (i.fromLocation || '').trim() || null : null,
          toLocation: i.category === 'TRAVELLING' ? (i.toLocation || '').trim() || null : null,
          distanceKm: i.category === 'TRAVELLING' && i.distanceKm ? parseFloat(i.distanceKm) : null,
          isRoundTrip: Boolean(i.isRoundTrip),
          expenseDate: i.expenseDate || claimDate,
          description: buildDescription(i),
          // Attach combined final receipts to items so existing table/PDF views see proof
          receiptUrl: combinedReceiptsUrl || null,
        })),
      };

      let res;
      if (isEditMode && editId) {
        res = await api.put(`/expenses/${editId}`, payload);
        if (!saveAsDraft) {
          await api.post(`/expenses/${editId}/submit`);
        }
      } else {
        res = await api.post('/expenses', payload);
        if (!saveAsDraft && res.data?.status !== 'PENDING') {
          await api.post(`/expenses/${res.data.id}/submit`);
        }
      }

      router.push('/expenses/claims');
    } catch (err) {
      const backendError = err.response?.data?.error;
      const backendErrors = err.response?.data?.errors;
      if (backendErrors && Array.isArray(backendErrors) && backendErrors.length > 0) {
        const newFieldErrors = {};
        backendErrors.forEach((e) => {
          if (e.field === 'claimDate') newFieldErrors.claimDate = true;
          if (e.field === 'customer') newFieldErrors.customer = true;
          if (e.field === 'place' || e.field === 'location') newFieldErrors.place = true;
          if (e.field === 'machineNo') newFieldErrors.machineNo = true;
          if (e.field === 'purpose') newFieldErrors.purpose = true;
          if (e.field === 'poSoNo') newFieldErrors.poSoNo = true;
          if (e.field?.includes('amount')) newFieldErrors.amount = true;
          if (e.field?.includes('merchant')) newFieldErrors.merchant = true;
          if (e.field?.includes('expenseDate')) newFieldErrors.expenseDate = true;
          if (e.field?.includes('category')) newFieldErrors.category = true;
          if (e.field?.includes('travelMode')) newFieldErrors.travelMode = true;
        });
        setFieldErrors(newFieldErrors);
      }
      setError(backendError || 'Failed to save expense claim. Please review your entries.');
    } finally {
      setLoading(false);
    }
  };

  // Total claim amount across all stacked items
  const totalClaimAmount = items.reduce((sum, it) => sum + (parseFloat(it.amount) || 0), 0);

  return (
    <div className={styles.pageWrapper}>
      {/* Top Header / Navigation */}
      <div className={styles.topNav}>
        <button
          type="button"
          className={styles.backBtn}
          onClick={handleBack}
        >
          <IconArrowLeft size={16} />
          <span>Back to {isApproverRole ? 'Dashboard' : 'Expenses'}</span>
        </button>

        <div className={styles.topNavRight}>
          <span className={styles.claimStatusBadge}>
            {items.length > 1 ? `${items.length} Expenses in Claim` : 'Single Expense Claim'}
          </span>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          style={{
            maxWidth: 1000,
            margin: '0 auto 20px',
            padding: '12px 16px',
            background: '#fee2e2',
            border: '1px solid #fca5a5',
            borderRadius: 6,
            color: '#b91c1c',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 14,
          }}
        >
          <span>⚠️ {error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit' }}
          >
            <IconX size={16} />
          </button>
        </div>
      )}

      {/* Rydoo Form Container */}
      <div className={styles.layoutGrid}>
        <div className={styles.formCard}>
          {/* Header with live claim summary pill */}
          <div className={styles.formHeader}>
            <div>
              <h1 className={styles.formTitle}>
                {isEditMode ? 'Edit Draft Expense Claim' : 'New Expense Claim'}
              </h1>
              <p className={styles.formSubtitle}>
                {isEditMode
                  ? 'Update site visit details and modify your expense line items'
                  : 'Enter site visit details, add expense items down by down, and attach all final bills below'}
              </p>
            </div>
            <div className={styles.headerSummaryPill}>
              <span className={styles.reimbursableBadge}>Reimbursable</span>
              <div className={styles.headerTotalBox}>
                <span className={styles.headerTotalLabel}>Total Claim:</span>
                <span className={styles.headerAmountVal}>
                  ₹{totalClaimAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </span>
              </div>
              <span className={styles.itemCountBadge}>
                {items.length} {items.length === 1 ? 'item' : 'items'}
              </span>
            </div>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); handleSubmit(false); }}>
            {/* ================================================================= */}
            {/* SECTION 1: SITE VISIT INFORMATION */}
            {/* Sequence: 1. Date -> 2. Customer -> 3. Place -> 4. Machine No -> 5. Purpose of Site */}
            {/* ================================================================= */}
            <div className={styles.formSection}>
              <div className={styles.formSectionHeader}>
                <div className={styles.formSectionHeaderLeft}>
                  <span className={styles.sectionNumberBadge}>1</span>
                  <div>
                    <h2 className={styles.sectionTitle}>Site Visit Information</h2>
                    <p className={styles.sectionSubtitle}>
                      Enter the site visit context first before recording expenses
                    </p>
                  </div>
                </div>
              </div>

              {/* 1. Date */}
              <div className={styles.formRow}>
                <div className={styles.labelCol}>
                  <label className={styles.fieldLabel}>
                    Date <span className={styles.requiredStar}>*</span>
                  </label>
                  <span className={styles.fieldSublabel}>Date of site visit</span>
                </div>
                <div className={styles.inputCol}>
                  <div className={styles.dateInputWrapper}>
                    <span className={styles.calendarIcon}>
                      <IconCalendar size={16} />
                    </span>
                    <input
                      type="date"
                      className={`${styles.dateInput} ${fieldErrors.claimDate ? styles.inputError : ''}`}
                      value={claimDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setClaimDate(val);
                        // Also update each item expenseDate
                        setItems((prev) => prev.map((item) => ({ ...item, expenseDate: val })));
                        if (fieldErrors.claimDate) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next.claimDate;
                            return next;
                          });
                        }
                      }}
                      required
                    />
                  </div>
                  {fieldErrors.claimDate && (
                    <span className={styles.fieldErrorText}>Site visit date is required</span>
                  )}
                </div>
              </div>

              {/* 2. Customer */}
              <div className={styles.formRow}>
                <div className={styles.labelCol}>
                  <label className={styles.fieldLabel}>
                    Customer <span className={styles.requiredStar}>*</span>
                  </label>
                  <span className={styles.fieldSublabel}>Client / Company name</span>
                </div>
                <div className={styles.inputCol}>
                  <input
                    type="text"
                    placeholder="e.g. TVS Motors, Foxconn, Tata Steel, Ashok Leyland"
                    className={`${styles.textInput} ${fieldErrors.customer ? styles.inputError : ''}`}
                    value={customer}
                    onChange={(e) => {
                      setCustomer(e.target.value);
                      if (fieldErrors.customer) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.customer;
                          return next;
                        });
                      }
                    }}
                    required
                  />
                  {fieldErrors.customer && (
                    <span className={styles.fieldErrorText}>Customer name is required</span>
                  )}
                </div>
              </div>

              {/* 3. Place */}
              <div className={styles.formRow}>
                <div className={styles.labelCol}>
                  <label className={styles.fieldLabel}>
                    Place <span className={styles.requiredStar}>*</span>
                  </label>
                  <span className={styles.fieldSublabel}>Site location or city</span>
                </div>
                <div className={styles.inputCol}>
                  <input
                    type="text"
                    placeholder="e.g. Sriperumbudur Site, Chennai, Hosur Plant"
                    className={`${styles.textInput} ${fieldErrors.place ? styles.inputError : ''}`}
                    value={place}
                    onChange={(e) => {
                      setPlace(e.target.value);
                      if (fieldErrors.place) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.place;
                          return next;
                        });
                      }
                    }}
                    required
                  />
                  {fieldErrors.place && (
                    <span className={styles.fieldErrorText}>Place / site location is required</span>
                  )}
                </div>
              </div>

              {/* Quick Link to Assigned Ticket / Recent Activity */}
              {(availableTickets.length > 0 || availableActivities.length > 0) && (
                <div className={styles.formRow}>
                  <div className={styles.labelCol}>
                    <label className={styles.fieldLabel}>
                      Link Work Item
                    </label>
                    <span className={styles.fieldSublabel}>Auto-fill from Ticket or Activity (Optional)</span>
                  </div>
                  <div className={styles.inputCol}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                      <select
                        className={styles.textInput}
                        value={ticketId || ''}
                        onChange={(e) => handleLinkTicketSelect(e.target.value)}
                      >
                        <option value="">-- Select Assigned Ticket (Optional) --</option>
                        {availableTickets.map((t) => (
                          <option key={t.id} value={t.id}>
                            #{t.ticketNumber || t.id} - {t.customer?.companyName || t.title}
                          </option>
                        ))}
                      </select>

                      <select
                        className={styles.textInput}
                        value={activityLogId || ''}
                        onChange={(e) => handleLinkActivitySelect(e.target.value)}
                      >
                        <option value="">-- Select Recent Activity (Optional) --</option>
                        {availableActivities.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.title} ({a.activityType})
                          </option>
                        ))}
                      </select>
                    </div>
                    {existingClaimsCount > 0 && (
                      <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: '#FEF3C7', border: '1px solid #F59E0B', color: '#92400E', fontSize: 12, fontWeight: 500 }}>
                        Note: {existingClaimsCount} expense claim{existingClaimsCount > 1 ? 's are' : ' is'} already linked to this ticket. Please verify so you do not submit duplicates.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 4. Ticket No (Optional) */}
              <div className={styles.formRow}>
                <div className={styles.labelCol}>
                  <label className={styles.fieldLabel}>
                    Ticket No
                  </label>
                  <span className={styles.fieldSublabel}>Service / Helpdesk ticket ID (Optional)</span>
                </div>
                <div className={styles.inputCol}>
                  <input
                    type="text"
                    placeholder="e.g. TKT-2026-0842, SR-99412 (Optional)"
                    className={styles.textInput}
                    value={ticketNo}
                    onChange={(e) => setTicketNo(e.target.value)}
                  />
                </div>
              </div>

              {/* 5. Machine No (Optional) */}
              <div className={styles.formRow}>
                <div className={styles.labelCol}>
                  <label className={styles.fieldLabel}>
                    Machine No
                  </label>
                  <span className={styles.fieldSublabel}>Kardex machine serial / model (Optional)</span>
                </div>
                <div className={styles.inputCol}>
                  <input
                    type="text"
                    placeholder="e.g. MX-4029, Shuttle XP 500, Megamat RS 350 (Optional)"
                    className={styles.textInput}
                    value={machineNo}
                    onChange={(e) => {
                      setMachineNo(e.target.value);
                      if (fieldErrors.machineNo) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.machineNo;
                          return next;
                        });
                      }
                    }}
                  />
                </div>
              </div>

              {/* 6. Purpose of Site (Dropdown, Mandatory) */}
              <div className={styles.formRow}>
                <div className={styles.labelCol}>
                  <label className={styles.fieldLabel}>
                    Purpose of Site <span className={styles.requiredStar}>*</span>
                  </label>
                  <span className={styles.fieldSublabel}>Visit reason or service type</span>
                </div>
                <div className={styles.inputCol}>
                  <div className={styles.selectWrapper}>
                    <select
                      className={`${styles.selectInput} ${fieldErrors.purpose ? styles.inputError : ''}`}
                      value={purpose}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPurpose(val);
                        if (fieldErrors.purpose) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next.purpose;
                            return next;
                          });
                        }
                        if ((!val || val === 'Other') && fieldErrors.poSoNo) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next.poSoNo;
                            return next;
                          });
                        }
                        if (val && val !== 'Other') {
                          setTimeout(() => poSoInputRef.current?.focus(), 50);
                        }
                      }}
                      required
                    >
                      <option value="" disabled>-- Select Purpose of Site --</option>
                      {SITE_PURPOSES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  {purpose === 'Other' && (
                    <div style={{ marginTop: 10 }}>
                      <input
                        type="text"
                        placeholder="Please specify custom purpose..."
                        className={`${styles.textInput} ${fieldErrors.purpose ? styles.inputError : ''}`}
                        value={customPurpose}
                        onChange={(e) => {
                          setCustomPurpose(e.target.value);
                          if (fieldErrors.purpose) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.purpose;
                              return next;
                            });
                          }
                        }}
                        autoFocus
                      />
                    </div>
                  )}

                  {fieldErrors.purpose && (
                    <span className={styles.fieldErrorText}>Purpose of site is required</span>
                  )}
                </div>
              </div>

              {/* 7. PO / SO No (Mandatory except for 'Other' - ONLY shown when Purpose of Site is selected) */}
              {Boolean(purpose) && (
                <div className={`${styles.formRow} ${styles.fadeInField}`}>
                  <div className={styles.labelCol}>
                    <label className={styles.fieldLabel}>
                      PO / SO No {purpose !== 'Other' ? <span className={styles.requiredStar}>*</span> : <span className={styles.optionalTag}>(Optional)</span>}
                    </label>
                    <span className={styles.fieldSublabel}>
                      {purpose === 'Other'
                        ? 'Purchase Order or Sales Order reference (if applicable)'
                        : 'Purchase Order or Sales Order reference for this site visit'}
                    </span>
                  </div>
                  <div className={styles.inputCol}>
                    <div className={styles.inputWithIconWrapper}>
                      <span className={styles.inputPrefixIcon}>🏷️</span>
                      <input
                        ref={poSoInputRef}
                        type="text"
                        placeholder={
                          purpose === 'Other'
                            ? 'e.g. PO-45001234 or SO-789012 (Optional)'
                            : 'e.g. PO-45001234 or SO-789012'
                        }
                        className={`${styles.textInput} ${styles.textInputWithPrefix} ${fieldErrors.poSoNo ? styles.inputError : ''}`}
                        value={poSoNo}
                        onChange={(e) => {
                          setPoSoNo(e.target.value);
                          if (fieldErrors.poSoNo) {
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.poSoNo;
                              return next;
                            });
                          }
                        }}
                        required={purpose !== 'Other'}
                      />
                    </div>
                    {fieldErrors.poSoNo && (
                      <span className={styles.fieldErrorText}>PO / SO No is required for this site visit</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className={styles.formSectionDivider} />

            {/* ================================================================= */}
            {/* SECTION 2: EXPENSE LINE ITEMS (DOWN BY DOWN) */}
            {/* Stacked cards for each expense item */}
            {/* ================================================================= */}
            <div className={styles.formSection}>
              <div className={styles.formSectionHeader}>
                <div className={styles.formSectionHeaderLeft}>
                  <span className={styles.sectionNumberBadge}>2</span>
                  <div>
                    <h2 className={styles.sectionTitle}>Expense Line Items</h2>
                    <p className={styles.sectionSubtitle}>
                      Add all expense items incurred during this visit (stacked down by down)
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.addItemHeaderBtn}
                  onClick={handleAddNewItem}
                  title="Add another expense item"
                >
                  <IconPlus size={14} />
                  <span>Add Another Expense</span>
                </button>
              </div>

              {/* Stacked Expense Cards List */}
              {items.map((item, idx) => {
                const catObj = CATEGORIES.find((c) => c.id === item.category);
                const travelModeObj = TRAVEL_MODES.find((m) => m.id === item.travelMode);
                const isCatOpen = openCategoryIndex === idx;
                const isTravelOpen = openTravelModeIndex === idx;
                const amtVal = parseFloat(item.amount) || 0;

                const CatIcon = catObj ? catObj.icon : null;

                return (
                  <div key={item.id} className={styles.stackedItemCard}>
                    {/* Item Card Header */}
                    <div className={styles.stackedItemHeader}>
                      <div className={styles.stackedItemHeaderLeft}>
                        <span className={styles.stackedItemIndexBadge}>{idx + 1}</span>
                        <span className={styles.stackedItemTitle}>
                          Expense Item #{idx + 1}
                        </span>

                        {catObj && (
                          <span
                            className={styles.stackedItemCatPill}
                            style={{
                              background: `${catObj.color}15`,
                              color: catObj.color,
                              borderColor: `${catObj.color}35`,
                            }}
                          >
                            {CatIcon && <CatIcon size={13} />}
                            <span>{catObj.shortLabel}</span>
                          </span>
                        )}

                        {item.merchant && (
                          <span style={{ fontSize: 13, color: '#64748b' }}>
                            • {item.merchant}
                          </span>
                        )}
                      </div>

                      <div className={styles.stackedItemHeaderRight}>
                        <span className={styles.stackedItemAmountPill}>
                          ₹{amtVal > 0 ? amtVal.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '0'}
                        </span>

                        <button
                          type="button"
                          className={styles.stackedItemDuplicateBtn}
                          onClick={() => handleDuplicateItem(idx)}
                          title="Duplicate this expense"
                        >
                          <IconCopy size={13} />
                          <span>Duplicate</span>
                        </button>

                        {items.length > 1 && (
                          <button
                            type="button"
                            className={styles.stackedItemDeleteBtn}
                            onClick={() => handleRemoveItem(idx)}
                            title={`Remove Expense #${idx + 1}`}
                          >
                            <IconTrash size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 6. Category */}
                    <div className={styles.formRow}>
                      <div className={styles.labelCol}>
                        <label className={styles.fieldLabel}>
                          Category <span className={styles.requiredStar}>*</span>
                        </label>
                        <span className={styles.fieldSublabel}>Expense type</span>
                      </div>
                      <div className={styles.inputCol}>
                        <div className={styles.customSelectWrapper}>
                          <button
                            type="button"
                            className={`${styles.customSelectTrigger} ${
                              fieldErrors[`item_${idx}_category`] ? styles.inputError : ''
                            } ${isCatOpen ? styles.customSelectTriggerOpen : ''}`}
                            onClick={() => {
                              setOpenCategoryIndex(isCatOpen ? null : idx);
                              setOpenTravelModeIndex(null);
                            }}
                          >
                            {catObj ? (
                              <div className={styles.selectedCatDisplay}>
                                <span
                                  className={styles.catDropdownIconWrap}
                                  style={{
                                    background: `${catObj.color}18`,
                                    color: catObj.color,
                                  }}
                                >
                                  <CatIcon size={18} />
                                </span>
                                <span className={styles.selectedCatLabel}>{catObj.label}</span>
                              </div>
                            ) : (
                              <span className={styles.customSelectPlaceholder}>-- Select a category --</span>
                            )}
                            <span
                              className={styles.customSelectChevron}
                              style={{ transform: isCatOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="6 9 12 15 18 9" />
                              </svg>
                            </span>
                          </button>

                          {isCatOpen && (
                            <div className={styles.customSelectMenu}>
                              {CATEGORIES.map((cat) => {
                                const isSelected = item.category === cat.id;
                                const CIcon = cat.icon;
                                return (
                                  <div
                                    key={cat.id}
                                    className={`${styles.customSelectOption} ${isSelected ? styles.customSelectOptionActive : ''}`}
                                    onClick={() => {
                                      updateItem(idx, 'category', cat.id);
                                      setOpenCategoryIndex(null);
                                    }}
                                  >
                                    <div className={styles.optionLeft}>
                                      <span
                                        className={styles.catOptionIcon}
                                        style={{
                                          background: isSelected ? `${cat.color}25` : `${cat.color}15`,
                                          color: cat.color,
                                        }}
                                      >
                                        <CIcon size={18} />
                                      </span>
                                      <div className={styles.optionTextWrap}>
                                        <span className={styles.optionLabel}>{cat.label}</span>
                                        <span className={styles.optionSub}>{cat.shortLabel}</span>
                                      </div>
                                    </div>
                                    {isSelected && (
                                      <span className={styles.optionCheck} style={{ color: cat.color }}>
                                        <IconCheckCircle size={16} />
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {fieldErrors[`item_${idx}_category`] && (
                          <span className={styles.fieldErrorText}>Please select an expense category</span>
                        )}

                        {/* If Category is Travelling: Travel Mode Selection + Map */}
                        {item.category === 'TRAVELLING' && (
                          <div className={styles.travelSection}>
                            <div className={styles.travelSectionHeader}>
                              <label className={styles.travelSectionLabel}>
                                Select Travel Mode <span className={styles.requiredStar}>*</span>
                              </label>
                              <span className={styles.travelSectionHelp}>
                                Only <strong>Bike</strong> requires interactive route map & per-km mileage calculation.
                              </span>
                            </div>

                            <div className={styles.customSelectWrapper}>
                              <button
                                type="button"
                                className={`${styles.customSelectTrigger} ${
                                  fieldErrors[`item_${idx}_travelMode`] ? styles.inputError : ''
                                } ${isTravelOpen ? styles.customSelectTriggerOpen : ''}`}
                                onClick={() => {
                                  setOpenTravelModeIndex(isTravelOpen ? null : idx);
                                  setOpenCategoryIndex(null);
                                }}
                              >
                                {travelModeObj ? (
                                  <div className={styles.selectedCatDisplay}>
                                    <span
                                      className={styles.catDropdownIconWrap}
                                      style={{
                                        background: `${travelModeObj.color}18`,
                                        color: travelModeObj.color,
                                      }}
                                    >
                                      {(() => {
                                        const ModeIcon = travelModeObj.icon;
                                        return <ModeIcon size={18} />;
                                      })()}
                                    </span>
                                    <span className={styles.selectedCatLabel}>{travelModeObj.label}</span>
                                    <span
                                      className={`${styles.travelModeBadge} ${travelModeObj.requiresMap ? styles.badgeMap : styles.badgeDirect}`}
                                      style={{ marginLeft: 8 }}
                                    >
                                      {travelModeObj.requiresMap ? 'Map & Rate' : 'Direct Fare'}
                                    </span>
                                  </div>
                                ) : (
                                  <span className={styles.customSelectPlaceholder}>-- Select a travel mode --</span>
                                )}
                                <span
                                  className={styles.customSelectChevron}
                                  style={{ transform: isTravelOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="6 9 12 15 18 9" />
                                  </svg>
                                </span>
                              </button>

                              {isTravelOpen && (
                                <div className={styles.customSelectMenu}>
                                  {TRAVEL_MODES.map((mode) => {
                                    const isSelected = item.travelMode === mode.id;
                                    const ModeIcon = mode.icon;
                                    return (
                                      <div
                                        key={mode.id}
                                        className={`${styles.customSelectOption} ${isSelected ? styles.customSelectOptionActive : ''}`}
                                        onClick={() => {
                                          handleTravelModeChange(idx, mode.id);
                                          setOpenTravelModeIndex(null);
                                        }}
                                      >
                                        <div className={styles.optionLeft}>
                                          <span
                                            className={styles.catOptionIcon}
                                            style={{
                                              background: isSelected ? `${mode.color}25` : `${mode.color}15`,
                                              color: mode.color,
                                            }}
                                          >
                                            <ModeIcon size={18} />
                                          </span>
                                          <div className={styles.optionTextWrap}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                              <span className={styles.optionLabel}>{mode.label}</span>
                                              <span
                                                className={`${styles.travelModeBadge} ${mode.requiresMap ? styles.badgeMap : styles.badgeDirect}`}
                                              >
                                                {mode.requiresMap ? 'Map & Rate' : 'Direct Fare'}
                                              </span>
                                            </div>
                                            <span className={styles.optionSub}>{mode.hint}</span>
                                          </div>
                                        </div>
                                        {isSelected && (
                                          <span className={styles.optionCheck} style={{ color: mode.color }}>
                                            <IconCheckCircle size={16} />
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {fieldErrors[`item_${idx}_travelMode`] && (
                              <span className={styles.fieldErrorText}>Please select a travel mode</span>
                            )}

                            {/* Travel Notice Banner */}
                            {travelModeObj && (() => {
                              const ActiveIcon = travelModeObj.icon;
                              const isBike = travelModeObj.id === 'BIKE';
                              return (
                                <div className={isBike ? styles.travelNoticeCardBike : styles.travelNoticeCard} style={{ marginTop: 12 }}>
                                  <div
                                    className={styles.travelNoticeIconWrap}
                                    style={{
                                      background: `${travelModeObj.color}18`,
                                      color: travelModeObj.color,
                                    }}
                                  >
                                    <ActiveIcon size={20} />
                                  </div>
                                  <div className={styles.travelNoticeBody}>
                                    <div className={styles.travelNoticeTitle}>
                                      <span>{travelModeObj.label}</span>
                                      {isBike && (
                                        <span className={styles.rateHighlight}>
                                          ₹{travelModeObj.rate.toFixed(2)} / km standard rate
                                        </span>
                                      )}
                                    </div>
                                    <p className={styles.travelNoticeText}>
                                      {isBike
                                        ? 'Automated distance & allowance calculation. Select route on the map below.'
                                        : `${travelModeObj.label} uses direct fare reimbursement. Enter ticket / ride fare in Amount and attach receipt below.`}
                                    </p>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Non-Bike From & To Address Fields */}
                            {item.travelMode && item.travelMode !== 'BIKE' && (
                              <div className={styles.directRouteCard}>
                                <div className={styles.directRouteHeader}>
                                  <div className={styles.directRouteTitle}>
                                    <IconMapPin size={16} />
                                    <span>Journey Route (From & To)</span>
                                  </div>
                                  <span className={styles.directRouteSubtitle}>
                                    Specify origin and destination address for {travelModeObj?.label || 'travel'}
                                  </span>
                                </div>

                                <div className={styles.directRouteGrid}>
                                  <div className={styles.directRouteField}>
                                    <div className={styles.directRouteLabelRow}>
                                      <span className={styles.pinBadgeA}>A</span>
                                      <label className={styles.inputLabel}>
                                        From (Origin) <span className={styles.requiredStar}>*</span>
                                      </label>
                                    </div>
                                    <input
                                      type="text"
                                      className={`${styles.textInput} ${fieldErrors[`item_${idx}_fromLocation`] ? styles.inputError : ''}`}
                                      value={item.fromLocation || ''}
                                      placeholder="e.g. Bangalore Airport, Chennai Central..."
                                      onChange={(e) => updateItem(idx, 'fromLocation', e.target.value)}
                                      required
                                    />
                                    {fieldErrors[`item_${idx}_fromLocation`] && (
                                      <span className={styles.fieldErrorText}>Origin address is required</span>
                                    )}
                                  </div>

                                  <div className={styles.directRouteSwapWrapper}>
                                    <button
                                      type="button"
                                      className={styles.directRouteSwapBtn}
                                      title="Swap From and To addresses"
                                      onClick={() => {
                                        const oldFrom = item.fromLocation || '';
                                        const oldTo = item.toLocation || '';
                                        setItems((prev) => {
                                          const next = [...prev];
                                          next[idx] = { ...next[idx], fromLocation: oldTo, toLocation: oldFrom };
                                          return next;
                                        });
                                      }}
                                    >
                                      <IconArrowsExchange size={16} />
                                    </button>
                                  </div>

                                  <div className={styles.directRouteField}>
                                    <div className={styles.directRouteLabelRow}>
                                      <span className={styles.pinBadgeB}>B</span>
                                      <label className={styles.inputLabel}>
                                        To (Destination) <span className={styles.requiredStar}>*</span>
                                      </label>
                                    </div>
                                    <input
                                      type="text"
                                      className={`${styles.textInput} ${fieldErrors[`item_${idx}_toLocation`] ? styles.inputError : ''}`}
                                      value={item.toLocation || ''}
                                      placeholder="e.g. Hotel Taj, Client Site..."
                                      onChange={(e) => updateItem(idx, 'toLocation', e.target.value)}
                                      required
                                    />
                                    {fieldErrors[`item_${idx}_toLocation`] && (
                                      <span className={styles.fieldErrorText}>Destination address is required</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Bike Interactive Map */}
                            {item.travelMode === 'BIKE' && (
                              <div className={styles.bikeMapWrapper}>
                                <InlineMileageMap
                                  key={`mileage-item-${item.id}`}
                                  fromLocation={item.fromLocation}
                                  toLocation={item.toLocation}
                                  fromCoords={item.fromCoords}
                                  toCoords={item.toCoords}
                                  distanceKm={item.distanceKm}
                                  isRoundTrip={item.isRoundTrip}
                                  ratePerKm={item.ratePerKm || DEFAULT_BIKE_RATE}
                                  amount={item.amount}
                                  onChange={(data) => {
                                    setItems((prev) => {
                                      const updated = [...prev];
                                      updated[idx] = {
                                        ...updated[idx],
                                        ...(data.fromLocation !== undefined && { fromLocation: data.fromLocation }),
                                        ...(data.fromCoords !== undefined && { fromCoords: data.fromCoords }),
                                        ...(data.toLocation !== undefined && { toLocation: data.toLocation }),
                                        ...(data.toCoords !== undefined && { toCoords: data.toCoords }),
                                        ...(data.distanceKm !== undefined && { distanceKm: data.distanceKm }),
                                        ...(data.isRoundTrip !== undefined && { isRoundTrip: data.isRoundTrip }),
                                        ...(data.amount !== undefined && { amount: data.amount }),
                                        ...(data.routeSummary !== undefined && { routeSummary: data.routeSummary }),
                                      };
                                      return updated;
                                    });
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 7. Amount */}
                    <div className={styles.formRow}>
                      <div className={styles.labelCol}>
                        <label className={styles.fieldLabel}>
                          Amount <span className={styles.requiredStar}>*</span>
                        </label>
                        <span className={styles.fieldSublabel}>Expense amount</span>
                      </div>
                      <div className={styles.inputCol}>
                        <div className={styles.amountGroup}>
                          <div className={`${styles.currencyFixedBadge} ${fieldErrors[`item_${idx}_amount`] ? styles.currencyBadgeError : ''}`}>
                            <span className={styles.currencySymbol}>₹</span>
                            <span>INR</span>
                          </div>
                          <input
                            type="number"
                            step="any"
                            className={`${styles.amountInput} ${fieldErrors[`item_${idx}_amount`] ? styles.inputError : ''}`}
                            value={item.amount}
                            onChange={(e) => updateItem(idx, 'amount', e.target.value)}
                            placeholder="0.00"
                            required
                          />
                        </div>
                        {fieldErrors[`item_${idx}_amount`] && (
                          <span className={styles.fieldErrorText}>Amount is required and must be greater than 0</span>
                        )}
                      </div>
                    </div>

                    {/* 8. Merchant */}
                    <div className={styles.formRow}>
                      <div className={styles.labelCol}>
                        <label className={styles.fieldLabel}>
                          Merchant <span className={styles.requiredStar}>*</span>
                        </label>
                        <span className={styles.fieldSublabel}>Vendor or provider</span>
                      </div>
                      <div className={styles.inputCol}>
                        <input
                          type="text"
                          placeholder="e.g. Uber, Restaurant, Hotel Taj, Shell Fuel, IRCTC"
                          className={`${styles.textInput} ${fieldErrors[`item_${idx}_merchant`] ? styles.inputError : ''}`}
                          value={item.merchant}
                          onChange={(e) => updateItem(idx, 'merchant', e.target.value)}
                          required
                        />
                        {fieldErrors[`item_${idx}_merchant`] && (
                          <span className={styles.fieldErrorText}>Merchant name is required</span>
                        )}
                      </div>
                    </div>

                    {/* 9. Description */}
                    <div className={styles.formRow} style={{ marginBottom: 0 }}>
                      <div className={styles.labelCol}>
                        <label className={styles.fieldLabel}>Description</label>
                        <span className={styles.fieldSublabel}>Expense details</span>
                      </div>
                      <div className={styles.inputCol}>
                        <input
                          type="text"
                          placeholder="e.g. Lunch with client team, Fuel slip, Hotel invoice"
                          className={styles.textInput}
                          value={item.description || ''}
                          onChange={(e) => updateItem(idx, 'description', e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* + Add Another Expense Item (Button down by down) */}
              <button
                type="button"
                className={styles.addAnotherDashedBtn}
                onClick={handleAddNewItem}
              >
                <IconPlus size={16} />
                <span>Add Another Expense Item</span>
              </button>
            </div>

            <div className={styles.formSectionDivider} />

            {/* ================================================================= */}
            {/* SECTION 3: FINAL RECEIPTS & BILL ATTACHMENTS */}
            {/* Unified dropzone at the bottom for all receipts of this claim */}
            {/* ================================================================= */}
            <div className={styles.formSection}>
              <div className={styles.formSectionHeader}>
                <div className={styles.formSectionHeaderLeft}>
                  <span className={styles.sectionNumberBadge}>3</span>
                  <div>
                    <h2 className={styles.sectionTitle}>Receipts & Bill Attachments</h2>
                    <p className={styles.sectionSubtitle}>
                      Attach all bills, fuel slips, food vouchers, hotel invoices, or tickets for this claim
                    </p>
                  </div>
                </div>

                <div className={styles.itemCountBadge}>
                  {claimReceipts.length} {claimReceipts.length === 1 ? 'file' : 'files'} attached
                </div>
              </div>

              {/* Hidden file input for browsing documents / gallery */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,application/pdf"
                className={styles.fileInputHidden}
                onChange={handleReceiptUpload}
              />

              {/* Hidden camera input with capture="environment" for direct mobile camera launch */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className={styles.fileInputHidden}
                onChange={handleReceiptUpload}
              />

              <div className={styles.finalReceiptsBox}>
                {/* Mobile & Desktop Quick Capture Action Cards */}
                <div className={styles.captureOptionsGrid}>
                  {/* Option 1: Take Photo with Mobile Camera / Webcam */}
                  <button
                    type="button"
                    className={`${styles.captureTile} ${styles.captureTilePrimary}`}
                    onClick={openCameraModal}
                    title="Open camera to take photo of bill"
                  >
                    <div className={styles.captureTileIconWrap}>
                      <IconCamera size={22} />
                    </div>
                    <div className={styles.captureTileText}>
                      <div className={styles.captureTileTitle}>
                        <span>Take Photo</span>
                        <span className={styles.mobileCameraPill}>Camera</span>
                      </div>
                      <span className={styles.captureTileSub}>
                        Snap receipt or bill instantly with your camera
                      </span>
                    </div>
                  </button>

                  {/* Option 2: Browse Files / Gallery / Upload */}
                  <button
                    type="button"
                    className={styles.captureTile}
                    onClick={() => fileInputRef.current?.click()}
                    title="Upload existing photos, PDFs, or files"
                  >
                    <div className={styles.captureTileIconWrap}>
                      <IconUpload size={20} />
                    </div>
                    <div className={styles.captureTileText}>
                      <div className={styles.captureTileTitle}>
                        <span>Upload Files</span>
                        <span className={styles.galleryPill}>Gallery / PDF</span>
                      </div>
                      <span className={styles.captureTileSub}>
                        Choose from gallery, PDFs, or saved invoices
                      </span>
                    </div>
                  </button>
                </div>

                {/* Uploaded Receipts Thumbnails Grid */}
                {claimReceipts.length > 0 && (
                  <div className={styles.receiptsGrid} style={{ marginBottom: 18 }}>
                    {claimReceipts.map((rc, rIdx) => {
                      const isPdf = rc.type === 'application/pdf' || rc.url?.toLowerCase().endsWith('.pdf');
                      const fullUrl = rc.url?.startsWith('http') ? rc.url : `${API_BASE}${rc.url}`;

                      return (
                        <div key={rIdx} className={styles.receiptCardItem}>
                          <div
                            className={styles.receiptThumbWrapper}
                            onClick={() => setProofViewer({ open: true, index: rIdx })}
                            title="Click to preview file in fullscreen with zoom & rotate"
                          >
                            {isPdf ? (
                              <div className={styles.pdfThumbnail}>
                                <span className={styles.pdfBadge}>PDF</span>
                                <IconFileText size={24} />
                              </div>
                            ) : (
                              <img
                                src={fullUrl}
                                alt={rc.name || `Receipt ${rIdx + 1}`}
                                className={styles.imageThumbnail}
                              />
                            )}
                            <div className={styles.thumbHoverOverlay}>
                              <IconEye size={16} />
                            </div>
                          </div>

                          <div className={styles.receiptCardInfo}>
                            <div className={styles.receiptCardName} title={rc.name}>
                              {rc.name || `Receipt #${rIdx + 1}`}
                            </div>
                            <div className={styles.receiptCardMeta}>
                              <span className={styles.receiptTypeTag}>{isPdf ? 'PDF' : 'IMAGE'}</span>
                              {rc.size ? <span>{formatFileSize(rc.size)}</span> : null}
                            </div>
                          </div>

                          <div className={styles.receiptCardActions}>
                            <button
                              type="button"
                              className={styles.receiptActionBtn}
                              onClick={() => setProofViewer({ open: true, index: rIdx })}
                              title="View fullscreen preview"
                            >
                              <IconEye size={15} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.receiptActionBtn} ${styles.receiptActionBtnDanger}`}
                              onClick={() => handleRemoveReceiptFile(rIdx)}
                              title="Remove this receipt"
                            >
                              <IconTrash size={15} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Unified Drag & Drop Dropzone */}
                <div
                  className={`${styles.inlineDropzone} ${isDragging ? styles.dropzoneActive : ''} ${
                    claimReceipts.length > 0 ? styles.inlineDropzoneCompact : ''
                  }`}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <div className={styles.inlineDropzoneIcon}>
                    {isUploadingReceipts ? (
                      <div className={styles.uploadSpinner} />
                    ) : (
                      <IconUpload size={claimReceipts.length > 0 ? 22 : 28} />
                    )}
                  </div>
                  <div className={styles.inlineDropzoneContent}>
                    <div className={styles.inlineDropzoneText}>
                      {isUploadingReceipts
                        ? 'Processing & uploading receipt files...'
                        : claimReceipts.length > 0
                        ? 'Attach more receipts or drag & drop files here'
                        : 'Drop all bills & receipts here, or take photo with mobile camera'}
                    </div>
                    <div className={styles.inlineDropzoneSubtext}>
                      Supports mobile camera snaps, PNG, JPG, WebP, and PDF (up to 15MB each)
                    </div>
                  </div>
                  <div className={styles.dropzoneBtnsGroup}>
                    <button
                      type="button"
                      className={styles.inlineCameraBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        openCameraModal();
                      }}
                      title="Take photo with camera"
                    >
                      <IconCamera size={15} /> Take Photo
                    </button>
                    <button
                      type="button"
                      className={styles.inlineBrowseBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                    >
                      <IconPlus size={14} /> Add files
                    </button>
                  </div>
                </div>
              </div>
          </div>

          {/* Rydoo Action Buttons */}
          <div className={styles.formActions}>
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={loading}
            >
              {loading
                ? 'Submitting...'
                : items.length > 1
                ? `Submit Claim (${items.length} Expenses • ₹${totalClaimAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })})`
                : `Submit Expense (₹${totalClaimAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })})`}
            </button>

            <button
              type="button"
              className={styles.saveBtn}
              onClick={() => handleSubmit(true)}
              disabled={loading}
            >
              {items.length > 1 ? 'Save All as Draft' : 'Save as Draft'}
            </button>

            <button
              type="button"
              className={styles.cancelBtn}
              onClick={handleBack}
              disabled={loading}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>

    {/* Sticky Mobile Floating Action Bar */}
    <div className={styles.stickyMobileBar}>
      <div className={styles.stickyMobileTotal}>
        <span className={styles.stickyTotalLabel}>Total Claim</span>
        <span className={styles.stickyTotalVal}>
          ₹{totalClaimAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
        </span>
      </div>

      <div className={styles.stickyMobileBtns}>
        <button
          type="button"
          className={styles.stickyDraftBtn}
          onClick={() => handleSubmit(true)}
          disabled={loading}
        >
          Save Draft
        </button>
        <button
          type="button"
          className={styles.stickySubmitBtn}
          onClick={() => handleSubmit(false)}
          disabled={loading}
        >
          {loading ? 'Submitting...' : 'Submit Claim'}
        </button>
      </div>
    </div>

    {/* Best-in-Class Proof Lightbox & Document Viewer */}
    <ProofViewerModal
      isOpen={proofViewer.open}
      onClose={() => setProofViewer({ open: false, index: 0 })}
      proofs={claimReceipts}
      initialIndex={proofViewer.index}
      title="Receipt Document Preview"
    />

    {/* Live Camera Snapshot Modal for Desktop & Mobile */}
    {isCameraOpen && (
      <div className={styles.cameraModalOverlay} onClick={closeCameraModal}>
        <div className={styles.cameraModalContent} onClick={(e) => e.stopPropagation()}>
          <div className={styles.cameraModalHeader}>
            <div className={styles.cameraModalTitle}>
              <IconCamera size={18} />
              <span>Take Receipt Photo</span>
            </div>
            <button
              type="button"
              className={styles.cameraModalCloseBtn}
              onClick={closeCameraModal}
              title="Close Camera"
            >
              <IconX size={18} />
            </button>
          </div>

          <div className={styles.cameraViewfinderWrap}>
            {capturedPhoto ? (
              <img
                src={capturedPhoto}
                alt="Captured Receipt"
                className={styles.cameraCapturedPreview}
              />
            ) : cameraError ? (
              <div className={styles.cameraErrorContainer}>
                <div className={styles.cameraErrorIcon}>📷⚠️</div>
                <div className={styles.cameraErrorMsg}>{cameraError}</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ fontSize: 13, padding: '7px 14px' }}
                    onClick={() => startCamera(cameraFacingMode)}
                  >
                    🔄 Retry Camera
                  </button>
                  <button
                    type="button"
                    className={styles.cameraFallbackBtn}
                    onClick={() => {
                      closeCameraModal();
                      fileInputRef.current?.click();
                    }}
                  >
                    📁 Upload Receipt File Instead
                  </button>
                </div>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={styles.cameraVideo}
                />
                {isStartingCamera && (
                  <div className={styles.cameraLoadingOverlay}>
                    <div className={styles.uploadSpinner} />
                    <span>Connecting camera...</span>
                  </div>
                )}
              </>
            )}
          </div>

          <div className={styles.cameraModalFooter}>
            {capturedPhoto ? (
              <div className={styles.cameraReviewActions}>
                <button
                  type="button"
                  className={styles.cameraRetakeBtn}
                  onClick={retakePhoto}
                >
                  <IconRefreshCw size={15} /> Retake
                </button>
                <button
                  type="button"
                  className={styles.cameraUseBtn}
                  onClick={usePhoto}
                >
                  <IconCheckCircle size={16} /> Use Photo
                </button>
              </div>
            ) : !cameraError ? (
              <div className={styles.cameraControlsRow}>
                <button
                  type="button"
                  className={styles.cameraFlipBtn}
                  onClick={flipCamera}
                  title="Switch Front / Back Camera"
                >
                  <IconRefreshCw size={18} />
                </button>

                <button
                  type="button"
                  className={styles.cameraShutterBtn}
                  onClick={capturePhoto}
                  disabled={isStartingCamera}
                  title="Capture Photo"
                >
                  <div className={styles.cameraShutterInner} />
                </button>

                <div style={{ width: 44 }} />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    )}

  </div>
);
}
