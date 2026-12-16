
import React, { useState, useEffect, useRef, useCallback } from 'react';
import './App.css';
import { useAuth } from './auth/AuthContext.js';
import useCustomerData from './data/useCustomerData.js';
import PayChaseAssistant from './components/PayChaseAssistant.jsx';
import AppearanceSettings from './components/AppearanceSettings.jsx';
import {
  getSubscriptionStatus,
  hasActiveSubscription,
} from './data/entitlements.js';
import {
  formatCurrency as formatMoney,
  isSupportedCurrency,
} from './data/currency.js';
import {
  applyAppearance,
  DEFAULT_THEME,
  persistAppearance,
} from './data/appearance.js';
import { TERMS_VERSION } from '../shared/legal-policy.js';
import { calculateFinancialMetrics } from '../shared/financials.js';

const NAVIGATION_ICONS = {
  Dashboard: 'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
  Invoices: 'M6 2.75h8l5 5V21H6z M14 3v5h5 M9 12h7 M9 16h7 M9 19h4',
  Clients: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 21v-2a6.5 6.5 0 0 1 13 0v2z M16 4.5a3.5 3.5 0 0 1 0 6.8 M18 15a5 5 0 0 1 3.5 4.8V21',
  Payments: 'M3 6h18v13H3z M3 10h18 M7 15h4 M16 15l1.5 1.5L20 14',
  Expenses: 'M6 3h12v18l-6-3.5L6 21z M9 8h6 M9 12h6',
  Reports: 'M4 20V12 M10 20V5 M16 20V9 M22 20V3 M2 20h21',
  Subscription: 'M12 2.5l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.1l6.2-.9z',
  Settings: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M19.4 13.5a7.7 7.7 0 0 0 0-3l1.6-1.2-1.8-3.1-1.9.7a7.4 7.4 0 0 0-2.6-1.5L14.4 3h-3.6l-.3 2.4A7.4 7.4 0 0 0 7.9 7l-1.9-.7-1.8 3.1 1.6 1.2a7.7 7.7 0 0 0 0 3l-1.6 1.2L6 18l1.9-.7a7.4 7.4 0 0 0 2.6 1.5l.3 2.2h3.6l.3-2.2a7.4 7.4 0 0 0 2.6-1.5l1.9.7 1.8-3.1z'
};

const DASHBOARD_MUSIC_TRACKS = [
  { title: 'Luxury Calm', src: '/legal/paychase-background.mp3' },
  { title: 'Luxury Energy', src: '/legal/paychase-background.mp3%20No.1.mp3' },
  { title: 'Calming', src: '/legal/paychase-background.mp3%20No.2.mp3' },
  { title: 'Ultra Focus', src: '/legal/paychase-background.mp3%20No.3.mp3' }
];
function NavigationIcon({ name }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={NAVIGATION_ICONS[name]} />
    </svg>
  );
}
const SUBSCRIPTION_PLANS = {
  monthly: {
    name: 'Monthly Plan',
    price: 299,
    period: 'per month',
    duration: 30
  },
  yearly: {
    name: 'Yearly Plan',
    price: 2990,
    period: 'per year',
    duration: 365
  }
};
const PLAN_FEATURES = [
  'Dashboard',
  'Invoice management',
  'Client management',
  'Payment tracking',
  'Expense tracking',
  'Reports',
  'Settings'
];
const MONTHLY_ANNUAL_TOTAL = SUBSCRIPTION_PLANS.monthly.price * 12;
const YEARLY_SAVINGS = MONTHLY_ANNUAL_TOTAL - SUBSCRIPTION_PLANS.yearly.price;
const defaultSettings = {
  theme: DEFAULT_THEME,
  currency: 'ZAR',
  paymentTerms: 30,
  invoicePrefix: 'INV',
  nextInvoiceNumber: 1001
};

const defaultBusinessProfile = {
  businessName: '',
  email: '',
  phone: ''
};

function createEmptyInvoiceForm() {
  return {
    client: '',
    description: '',
    amount: '',
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: '',
  };
}

async function requestBillingHistory(user) {
  if (!user?.emailVerified) {
    throw new Error('A verified sign-in is required to load billing history.');
  }

  const idToken = await user.getIdToken();
  const response = await fetch('/api/billing-history', {
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });

  const responseText = await response.text();
  let result;

  try {
    result = JSON.parse(responseText);
  } catch {
    throw new Error(
      `Billing history returned an invalid response (HTTP ${response.status}). Check the API deployment and server logs.`
    );
  }

  if (!response.ok || !result || !Array.isArray(result.records)) {
    throw new Error(
      result?.error || `Could not load billing history (HTTP ${response.status}).`
    );
  }

  return result.records;
}

function App() {
  const { user, logout } = useAuth();
  const customerData = useCustomerData(user, defaultSettings, defaultBusinessProfile);
  const {
    customer,
    businessProfileDraft,
    setBusinessProfileDraft,
    loading: dataLoading,
    loadError,
    retryLoad,
    writeError,
    retryWrite,
    clearWriteError,
    saveCollection,
    saveDocument,
    saveChanges,
    saveSelectedPlan,
    migrationBusy,
    migrationError,
    migrationRetry,
    startImport,
  } = customerData;
  const { settings, invoices, clients, payments, expenses } = customer;
  const currencyIsSupported = isSupportedCurrency(settings.currency);
  const subscription = customer.subscription;
  const selectedPlan = customer.selectedPlan;
  const [page, setPage] = useState('Dashboard');
  const [dashboardSearch, setDashboardSearch] = useState('');

  const [selectedMusicTrack, setSelectedMusicTrack] = useState(0);
  const [dashboardMusicEnabled, setDashboardMusicEnabled] = useState(false);
  const [musicVolume, setMusicVolume] = useState(50);
  const [musicCurrentTime, setMusicCurrentTime] = useState(0);
  const [musicDuration, setMusicDuration] = useState(0);

  const dashboardMusicRef = useRef(null);
  const musicFadeRef = useRef(null);

  // Live music visualizer references.
  const musicAudioContextRef = useRef(null);
  const musicAnalyserRef = useRef(null);
  const musicSourceRef = useRef(null);
  const visualizerBarsRef = useRef([]);
  const visualizerFrameRef = useRef(null);
  const visualizerLevelsRef = useRef(Array(32).fill(0.06));
  const [clockNow, setClockNow] = useState(() => new Date());
  const hasPremiumAccess = hasActiveSubscription(subscription, clockNow);
  const displayedSubscriptionStatus = getSubscriptionStatus(subscription, clockNow);
  const activePage = hasPremiumAccess ? page : 'Subscription';
  const handledCheckoutReference = useRef('');
  const interactionAudioRef = useRef(null);

  function playInteractionSound(kind = 'click', frequencyOverride = null) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      if (!interactionAudioRef.current) {
        interactionAudioRef.current = new AudioContextClass();
      }

      const context = interactionAudioRef.current;
      if (context.state === 'suspended') {
        context.resume().catch(() => {});
      }

      const profiles = {
        click: [{ frequency: 720, duration: 0.045, volume: 0.045, type: 'triangle' }],
        add: [
          { frequency: 520, duration: 0.075, volume: 0.04, type: 'sine', delay: 0 },
          { frequency: 780, duration: 0.09, volume: 0.045, type: 'sine', delay: 0.065 }
        ],
        cancel: [
          { frequency: 780, duration: 0.075, volume: 0.04, type: 'sine', delay: 0 },
          { frequency: 520, duration: 0.09, volume: 0.045, type: 'sine', delay: 0.065 }
        ],
        navigation: [
          { frequency: 480, duration: 0.065, volume: 0.035, type: 'sine', delay: 0 },
          { frequency: 640, duration: 0.075, volume: 0.025, type: 'sine', delay: 0.055 }
        ],
        dropdown: [{ frequency: 820, duration: 0.055, volume: 0.035, type: 'sine' }],
        switch: [{ frequency: 560, duration: 0.05, volume: 0.035, type: 'triangle' }],
        music: [{ frequency: 900, duration: 0.04, volume: 0.03, type: 'sine' }]
      };

      if (kind === 'music' && frequencyOverride !== null) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime;
        const duration = 0.22;
        const targetFrequency = Math.max(320, Math.min(760, frequencyOverride));

        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(targetFrequency * 0.94, start);
        oscillator.frequency.exponentialRampToValueAtTime(targetFrequency, start + duration * 0.65);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.009, start + 0.055);
        gain.gain.setValueAtTime(0.009, start + duration * 0.65);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + duration + 0.02);
        return;
      }

      const notes = profiles[kind] || profiles.click;

      notes.forEach(note => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime + (note.delay || 0);

        oscillator.type = note.type;
        oscillator.frequency.setValueAtTime(frequencyOverride ?? note.frequency, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(note.volume, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);

        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + note.duration + 0.01);
      });
    } catch {
      // Sound effects must never interrupt normal app functionality.
    }
  }

  function handleInteractionClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const control = target.closest('button, [role="button"], summary');
    if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true') return;

    const controlText = `${control.getAttribute('aria-label') || ''} ${control.textContent || ''}`.trim();

    if (/\bcancel\b/i.test(controlText)) {
      playInteractionSound('cancel');
    } else if (
      /\badd\b|\bcreate\b/i.test(controlText) ||
      control.classList.contains('add-button') ||
      control.classList.contains('invoice-create-button') ||
      control.classList.contains('clients-primary-button')
    ) {
      playInteractionSound('add');
    } else if (control.closest('nav')) {
      playInteractionSound('navigation');
    } else if (
      control.classList.contains('premium-player-play') ||
      control.classList.contains('premium-track-button') ||
      control.classList.contains('midnight-music-toggle')
    ) {
      playInteractionSound('music');
    } else if (
      control.hasAttribute('aria-pressed') ||
      control.classList.contains('toggle') ||
      control.classList.contains('switch')
    ) {
      playInteractionSound('switch');
    } else {
      playInteractionSound('click');
    }
  }

  function handleInteractionChange(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.matches('select')) {
      playInteractionSound('dropdown');
    } else if (target.matches('input[type="checkbox"], input[type="radio"]')) {
      playInteractionSound('switch');
    }
  }


  const businessProfile = businessProfileDraft;
  const setBusinessProfile = setBusinessProfileDraft;
  const [migrationDismissed, setMigrationDismissed] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutTermsAccepted, setCheckoutTermsAccepted] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [pendingPaymentReference, setPendingPaymentReference] = useState('');
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [cancellationBusy, setCancellationBusy] = useState(false);
  const [billingPayments, setBillingPayments] = useState([]);
  const [billingHistoryLoading, setBillingHistoryLoading] = useState(true);
  const [billingHistoryError, setBillingHistoryError] = useState('');

  const fadeDashboardMusic = useCallback((target, onComplete) => {
    const audio = dashboardMusicRef.current;
    if (!audio) return;

    if (musicFadeRef.current !== null) {
      window.clearInterval(musicFadeRef.current);
      musicFadeRef.current = null;
    }

    const start = audio.volume;
    let step = 0;

    musicFadeRef.current = window.setInterval(() => {
      step += 1;
      audio.volume = Math.max(0, Math.min(0.15,
        start + (target - start) * (step / 10)
      ));

      if (step >= 10) {
        window.clearInterval(musicFadeRef.current);
        musicFadeRef.current = null;
        if (onComplete) onComplete();
      }
    }, 45);
  }, []);

  const ensureDashboardAnalyser = useCallback(() => {
    const audio = dashboardMusicRef.current;
    if (!audio) return;

    try {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) return;

      if (!musicAudioContextRef.current) {
        musicAudioContextRef.current = new AudioContextClass();
      }

      const context = musicAudioContextRef.current;

      if (!musicAnalyserRef.current) {
        const analyser = context.createAnalyser();

        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.68;
        analyser.minDecibels = -90;
        analyser.maxDecibels = -18;

        const source =
          musicSourceRef.current ||
          context.createMediaElementSource(audio);

        musicSourceRef.current = source;

        source.connect(analyser);
        analyser.connect(context.destination);

        musicAnalyserRef.current = analyser;
      }

      if (context.state === 'suspended') {
        context.resume().catch(() => {});
      }
    } catch {
      // Visualizer setup must never interrupt music playback.
    }
  }, []);

  const toggleDashboardMusic = useCallback(() => {
    const audio = dashboardMusicRef.current;
    if (!audio) return;

    if (dashboardMusicEnabled) {
      setDashboardMusicEnabled(false);

      try {
        window.localStorage.setItem('paychase-dashboard-music', 'off');
      } catch {}

      fadeDashboardMusic(0, () => audio.pause());
      return;
    }

    try {
      window.localStorage.setItem('paychase-dashboard-music', 'on');
    } catch {}

    ensureDashboardAnalyser();
    audio.volume = 0;

    try {
      const playback = audio.play();

      if (playback && typeof playback.then === 'function') {
        playback.then(() => {
          setDashboardMusicEnabled(true);
          fadeDashboardMusic(musicVolume / 100);
        }).catch(() => {
          setDashboardMusicEnabled(false);
        });
      } else {
        setDashboardMusicEnabled(true);
        fadeDashboardMusic(musicVolume / 100);
      }
    } catch {
      setDashboardMusicEnabled(false);
    }
  }, [dashboardMusicEnabled, ensureDashboardAnalyser, fadeDashboardMusic, musicVolume]);

  const selectDashboardMusicTrack = useCallback((trackIndex) => {
    const track = DASHBOARD_MUSIC_TRACKS[trackIndex];
    const audio = dashboardMusicRef.current;
    if (!track || !audio) return;

    setSelectedMusicTrack(trackIndex);
    setMusicCurrentTime(0);
    setMusicDuration(0);

    try {
      window.localStorage.setItem('paychase-dashboard-music', 'on');
    } catch {}

    ensureDashboardAnalyser();
    audio.volume = 0;
    audio.src = track.src;
    audio.load();

    try {
      const playback = audio.play();
      if (playback && typeof playback.then === 'function') {
        playback.then(() => {
          setDashboardMusicEnabled(true);
          fadeDashboardMusic(musicVolume / 100);
        }).catch(() => setDashboardMusicEnabled(false));
      } else {
        setDashboardMusicEnabled(true);
        fadeDashboardMusic(musicVolume / 100);
      }
    } catch {
      setDashboardMusicEnabled(false);
    }
  }, [ensureDashboardAnalyser, fadeDashboardMusic, musicVolume]);


  useEffect(() => {
    const audio = dashboardMusicRef.current;

    return () => {
      if (musicFadeRef.current !== null) {
        window.clearInterval(musicFadeRef.current);
      }

      if (visualizerFrameRef.current !== null) {
        window.cancelAnimationFrame(visualizerFrameRef.current);
      }

      if (audio) audio.pause();
    };
  }, []);

  // Live 32-bar visualizer: actual frequency data with enhanced bass response.
  useEffect(() => {
    const analyser = musicAnalyserRef.current;

    if (!dashboardMusicEnabled || !analyser) {
      if (visualizerFrameRef.current !== null) {
        window.cancelAnimationFrame(visualizerFrameRef.current);
        visualizerFrameRef.current = null;
      }

      visualizerBarsRef.current.forEach((bar, index) => {
        if (!bar) return;
        visualizerLevelsRef.current[index] = 0.06;
        bar.style.transform = 'translate3d(0,0,0) scaleY(0.07)';
        bar.style.opacity = '0.42';
      });

      return undefined;
    }

    const frequencyData = new Uint8Array(analyser.frequencyBinCount);
    const levels = visualizerLevelsRef.current;

    const animateVisualizer = (timestamp) => {
      analyser.getByteFrequencyData(frequencyData);

      // Bass energy is measured separately to give low frequencies extra movement.
      let bassTotal = 0;
      const bassBins = Math.min(9, frequencyData.length);

      for (let bin = 1; bin < bassBins; bin += 1) {
        bassTotal += frequencyData[bin];
      }

      const bassEnergy = bassBins > 1
        ? bassTotal / ((bassBins - 1) * 255)
        : 0;

      for (let index = 0; index < 32; index += 1) {
        const bar = visualizerBarsRef.current[index];
        if (!bar) continue;

        const progress = index / 31;

        // Spread the bars across the frequency spectrum.
        const centreBin = Math.max(
          1,
          Math.floor(1 + Math.pow(progress, 1.75) * (frequencyData.length * 0.72))
        );

        let total = 0;
        let samples = 0;

        for (let offset = -2; offset <= 2; offset += 1) {
          const bin = Math.max(
            0,
            Math.min(frequencyData.length - 1, centreBin + offset)
          );

          total += frequencyData[bin];
          samples += 1;
        }

        let energy = total / (samples * 255);

        // Give the first third of the equalizer a stronger bass response.
        const bassInfluence = Math.max(0, 1 - progress * 2.8);
        energy += bassEnergy * bassInfluence * 0.65;

        const target = Math.min(1, energy * 1.65 + 0.045);
        const previous = levels[index] ?? 0.06;

        // Fast upward response, smooth downward release.
        const smoothing = target > previous ? 0.38 : 0.135;
        const next = previous + (target - previous) * smoothing;

        levels[index] = next;

        // Subtle independent jiggle layered over the real audio response.
        const jiggle = Math.sin(
          timestamp * 0.012 + index * 1.73
        ) * next * 0.055;

        const bassBounce = bassEnergy * bassInfluence * 0.12;
        const height = Math.max(
          0.075,
          Math.min(1, 0.075 + next * 1.12 + bassBounce)
        );

        const sideways = Math.sin(
          timestamp * 0.009 + index * 2.1
        ) * next * 0.7;

        bar.style.transform =
          `translate3d(${sideways}px, ${-Math.abs(jiggle) * 3}px, 0) ` +
          `scaleY(${height}) scaleX(${1 + jiggle})`;

        bar.style.opacity = String(
          Math.min(1, 0.48 + next * 0.72)
        );
      }

      visualizerFrameRef.current =
        window.requestAnimationFrame(animateVisualizer);
    };

    visualizerFrameRef.current =
      window.requestAnimationFrame(animateVisualizer);

    return () => {
      if (visualizerFrameRef.current !== null) {
        window.cancelAnimationFrame(visualizerFrameRef.current);
        visualizerFrameRef.current = null;
      }
    };
  }, [dashboardMusicEnabled]);

  const loadBillingHistory = useCallback(async () => {
    setBillingHistoryLoading(true);
    setBillingHistoryError('');
    try {
      setBillingPayments(await requestBillingHistory(user));
      return true;
    } catch (error) {
      setBillingHistoryError(error.message || 'Could not load billing history. Please retry.');
      return false;
    } finally {
      setBillingHistoryLoading(false);
    }
  }, [user]);

async function saveSubscriptionPlan(plan) {
  if (!checkoutTermsAccepted) {
    setCheckoutError('Review and accept the Terms and Conditions before checkout.');
    return;
  }
  if (checkoutBusy || hasActiveSubscription(subscription)) return;
  setCheckoutBusy(true);
  setCheckoutError('');
  setCheckoutNotice('');
  try {
    if (!user) {
      alert('Please sign in first.');
      return;
    }

    if (!user.emailVerified) {
      alert('Please verify your email address first.');
      return;
    }

    const saved = await saveSelectedPlan(plan);

    if (!saved) {
      alert('Could not save your selected plan.');
      return;
    }

    const idToken = await user.getIdToken();

    const response = await fetch('/api/initialize-payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        plan,
        termsVersion: TERMS_VERSION,
        termsAccepted: checkoutTermsAccepted,
      }),
    });

    const result = await response.json();

    if (!response.ok || !result.authorizationUrl) {
      throw new Error(result.error || 'Could not start payment.');
    }

    window.location.assign(result.authorizationUrl);
  } catch (error) {
    setCheckoutError(error.message || 'Something went wrong starting checkout.');
  } finally {
    setCheckoutBusy(false);
  }
}

  const verifyPayment = useCallback(async (reference) => {
    if (!reference || verificationBusy) return;
    setVerificationBusy(true);
    setCheckoutError('');
    setCheckoutNotice('Verifying...');
    try {
      const idToken = await user.getIdToken(true);
      const response = await fetch('/api/verify-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ reference }),
      });
      const result = await response.json();
      if (!response.ok || !result.verified) {
        throw new Error(result.error || 'Could not verify the payment.');
      }
      setPendingPaymentReference('');
      setCheckoutNotice('Payment verified. Your subscription is active.');
      retryLoad();
      loadBillingHistory();
    } catch (error) {
      setCheckoutNotice('');
      setPendingPaymentReference(reference);
      setCheckoutError(error.message || 'Could not verify the payment. Please retry.');
    } finally {
      setVerificationBusy(false);
    }
  }, [user, verificationBusy, retryLoad, loadBillingHistory]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (dataLoading || customer.uid !== user?.uid) return;
    const theme = applyAppearance(settings.theme, document.documentElement);
    persistAppearance(theme);
  }, [customer.uid, dataLoading, settings.theme, user?.uid]);

  useEffect(() => {
    if (dataLoading) return undefined;
    let active = true;
    requestBillingHistory(user)
      .then(records => {
        if (active) setBillingPayments(records);
      })
      .catch(error => {
        if (active) {
          setBillingHistoryError(error.message || 'Could not load billing history. Please retry.');
        }
      })
      .finally(() => {
        if (active) setBillingHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataLoading, user]);

  useEffect(() => {
    if (!user || !user.emailVerified || !window.location) return;
    const search = new URLSearchParams(window.location.search);
    const reference = search.get('reference') || search.get('trxref');
    if (!reference || handledCheckoutReference.current === reference) return;

    handledCheckoutReference.current = reference;
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.hash}`
    );
    verifyPayment(reference);
  }, [user, retryLoad, verifyPayment]);

  function changePage(nextPage) {
    if (!hasPremiumAccess && nextPage !== 'Subscription') {
      setPage('Subscription');
      return;
    }

    setPage(nextPage);
  }

const menu = [
  'Dashboard',
  'Invoices',
  'Clients',
  'Payments',
  'Expenses',
  'Reports',
  'Subscription',
  'Settings'
];
  const visibleMenu = hasPremiumAccess ? menu : ['Subscription'];

  async function updateSettings(changes) {
    const updated = { ...settings, ...changes };
    return saveDocument('settings', updated);
  }

  async function cancelSubscription() {
    if (cancellationBusy) return;
    setCancellationBusy(true);
    setCheckoutError('');
    setCheckoutNotice('');
    try {
      const idToken = await user.getIdToken(true);
      const response = await fetch('/api/cancel-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({}),
      });
      const result = await response.json();
      if (!response.ok || !result.cancelled) {
        throw new Error(result.error || 'Could not cancel the subscription.');
      }
      setCheckoutNotice('Recurring billing has been cancelled. Access remains until the current period expires.');
      retryLoad();
    } catch (error) {
      setCheckoutError(error.message || 'Could not cancel the subscription. Please retry.');
    } finally {
      setCancellationBusy(false);
    }
  }

  function formatCurrency(amount) {
    return formatMoney(amount, settings.currency);
  }

  async function saveBusinessProfile(e) {
    e.preventDefault();
    if (await saveDocument('businessProfile', businessProfile)) {
      alert('Business profile saved!');
    }
  }

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [form, setForm] = useState(createEmptyInvoiceForm);

  function saveInvoices(updated) {
    return saveCollection('invoices', updated);
  }

  function getDueDate(days) {
    const date = new Date();
    date.setDate(date.getDate() + Number(days || 0));
    return date.toISOString().slice(0, 10);
  }

  function openNewInvoice() {
    setEditingId(null);
    setForm({
      ...createEmptyInvoiceForm(),
      dueDate: getDueDate(settings.paymentTerms)
    });
    setShowForm(true);
  }

  function openNewInvoiceFromDashboard() {
    changePage('Invoices');
    openNewInvoice();
  }

  async function saveInvoice(e) {
    e.preventDefault();

    const existingInvoice = invoices.find(
      item => item.id === editingId
    );

    const invoiceData = {
      ...form,
      amount: Number(form.amount),
      id: editingId || Date.now(),
      status: editingId
        ? existingInvoice?.status || 'Pending'
        : 'Pending',
      number: editingId
        ? existingInvoice?.number
        : settings.invoicePrefix +
          '-' +
          String(
            Number(settings.nextInvoiceNumber) || 1001
          ).padStart(4, '0')
    };

    const updated = editingId
      ? invoices.map(item =>
          item.id === editingId ? invoiceData : item
        )
      : [invoiceData, ...invoices];

    const changes = {
      collections: {
        invoices: { before: invoices, after: updated },
      },
    };
    if (!editingId) {
      changes.documents = {
        settings: {
          ...settings,
          nextInvoiceNumber:
            (Number(settings.nextInvoiceNumber) || 1001) + 1,
        },
      };
    }
    if (!(await saveChanges(changes))) return;

    setShowForm(false);
    setEditingId(null);
    setForm(createEmptyInvoiceForm());
  }

  function editInvoice(invoice) {
    setEditingId(invoice.id);

    setForm({
      client: invoice.client,
      description: invoice.description,
      amount: String(invoice.amount),
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate
    });

    setShowForm(true);
  }

  async function deleteInvoice(id) {
    if (window.confirm('Delete this invoice?')) {
      await saveInvoices(
        invoices.filter(item => item.id !== id)
      );
    }
  }

  async function markPaid(id) {
    await saveInvoices(
      invoices.map(item =>
        item.id === id
          ? { ...item, status: 'Paid' }
          : item
      )
    );
  }

  function getStatus(invoice) {
    if (invoice.status === 'Paid') return 'Paid';

    if (
      invoice.dueDate <
      new Date().toISOString().slice(0, 10)
    ) {
      return 'Overdue';
    }

    return 'Pending';
  }

  const [showClientForm, setShowClientForm] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [clientSearch, setClientSearch] = useState('');

  const emptyClientForm = {
    name: '',
    company: '',
    email: '',
    phone: ''
  };

  const [clientForm, setClientForm] = useState(
    emptyClientForm
  );

  function saveClients(updated) {
    return saveCollection('clients', updated);
  }

  async function handleClientSubmit(e) {
    e.preventDefault();

    const clientData = {
      ...clientForm,
      id: editingClient || Date.now()
    };

    const updated = editingClient
      ? clients.map(client =>
          client.id === editingClient
            ? clientData
            : client
        )
      : [clientData, ...clients];

    if (!(await saveClients(updated))) return;
    setShowClientForm(false);
    setEditingClient(null);
    setClientForm(emptyClientForm);
  }

  function editClient(client) {
    setEditingClient(client.id);

    setClientForm({
      name: client.name,
      company: client.company,
      email: client.email,
      phone: client.phone
    });

    setShowClientForm(true);
  }

  async function deleteClient(id) {
    if (window.confirm('Delete this client?')) {
      await saveClients(
        clients.filter(client => client.id !== id)
      );
    }
  }

  const [showPaymentForm, setShowPaymentForm] = useState(false);

  const [paymentForm, setPaymentForm] = useState(() => ({
    invoiceId: '',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    method: 'Bank Transfer'
  }));

  async function handlePaymentSubmit(e) {
    e.preventDefault();

    const selectedInvoice = invoices.find(
      invoice =>
        String(invoice.id) ===
        String(paymentForm.invoiceId)
    );

    if (!selectedInvoice) {
      alert('Please select an invoice.');
      return;
    }

    const linkedPayments = payments.filter(
      payment => String(payment.invoiceId) === String(selectedInvoice.id)
    );
    const invoiceMetrics = calculateFinancialMetrics({
      invoices: [selectedInvoice],
      payments: linkedPayments,
      currency: settings.currency,
      now: clockNow,
    });
    const remaining = invoiceMetrics.invoices?.outstandingBalance;
    if (!Number.isFinite(remaining)) {
      alert('The remaining invoice balance is unavailable. Check the invoice and payment records.');
      return;
    }

    const amount = Number(paymentForm.amount);

    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > remaining
    ) {
      alert(
        'Enter a valid payment amount that does not exceed the remaining balance.'
      );
      return;
    }

    const newPayment = {
      id: Date.now(),
      invoiceId: selectedInvoice.id,
      client: selectedInvoice.client,
      amount,
      date: paymentForm.date,
      method: paymentForm.method
    };

    const changes = {
      collections: {
        payments: { before: payments, after: [newPayment, ...payments] },
      },
    };
    if (amount >= remaining) {
      changes.collections.invoices = {
        before: invoices,
        after: invoices.map(invoice =>
          invoice.id === selectedInvoice.id
            ? { ...invoice, status: 'Paid' }
            : invoice
        ),
      };
    }
    if (!(await saveChanges(changes))) return;

    setPaymentForm({
      invoiceId: '',
      amount: '',
      date: new Date().toISOString().slice(0, 10),
      method: 'Bank Transfer'
    });

    setShowPaymentForm(false);
  }

  const [showExpenseForm, setShowExpenseForm] = useState(false);

  const [expenseForm, setExpenseForm] = useState(() => ({
    description: '',
    amount: '',
    category: 'Other',
    date: new Date().toISOString().slice(0, 10)
  }));

  function saveExpenses(updated) {
    return saveCollection('expenses', updated);
  }

  function handleExpenseChange(e) {
    const { name, value } = e.target;

    setExpenseForm(prev => ({
      ...prev,
      [name]: value
    }));
  }

  async function addExpense(e) {
    e.preventDefault();

    const newExpense = {
      id: Date.now(),
      description: expenseForm.description,
      amount: Number(expenseForm.amount),
      category: expenseForm.category,
      date: expenseForm.date
    };

    if (!(await saveExpenses([newExpense, ...expenses]))) return;

    setExpenseForm({
      description: '',
      amount: '',
      category: 'Other',
      date: new Date().toISOString().slice(0, 10)
    });

    setShowExpenseForm(false);
  }

  function exportBackup() {
    if (billingHistoryLoading || billingHistoryError) {
      alert(
        billingHistoryLoading
          ? 'Wait for billing history to finish loading before downloading your backup.'
          : 'Retry loading billing history before downloading a complete backup.'
      );
      return;
    }

    const backup = {
      exportedAt: new Date().toISOString(),
      version: 1,
      businessProfile,
      settings,
      selectedPlan,
      subscription,
      invoices,
      clients,
      payments,
      expenses,
      billingPayments,
    };

    const blob = new Blob(
      [JSON.stringify(backup, null, 2)],
      { type: 'application/json' }
    );

    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = downloadUrl;
    link.download =
      'paychase-backup-' +
      new Date().toISOString().slice(0, 10) +
      '.json';

    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  }

  const financialMetrics = calculateFinancialMetrics({
    invoices,
    payments,
    expenses,
    currency: settings.currency,
    now: clockNow,
  });
  const revenue = financialMetrics.lifetime?.recordedNetReceipts ?? null;
  const outstanding = financialMetrics.invoices?.outstandingBalance ?? null;
  const totalExpenses = financialMetrics.lifetime?.recordedExpenses ?? null;
  const totalPayments = revenue;
  const paidInvoiceValue = financialMetrics.lifetime?.paidInvoiceValue ?? null;
  const formatMetricCurrency = (amount) => (
    Number.isFinite(amount) ? formatCurrency(amount) : 'Unavailable'
  );

  if (dataLoading) {
    return (
      <div className="auth-screen">
        <section className="auth-card data-state">
          <p className="auth-brand">PayChase</p>
          <p className="auth-status">Loading your customer data...</p>
        </section>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="auth-screen">
        <section className="auth-card data-state">
          <p className="auth-brand">PayChase</p>
          <h2>Could not load your data</h2>
          <p className="auth-error" role="alert">{loadError}</p>
          <button className="add-button auth-action" type="button" onClick={retryLoad}>
            Retry
          </button>
          <button
            className="logout-button"
            type="button"
            onClick={() => logout().catch(() => alert('Could not log out. Try again.'))}
          >
            Log out
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="app" onClickCapture={handleInteractionClick} onChangeCapture={handleInteractionChange}>
      <audio
        ref={dashboardMusicRef}
        src={DASHBOARD_MUSIC_TRACKS[selectedMusicTrack].src}
        loop
        preload="none"
        onTimeUpdate={event => setMusicCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={event => setMusicDuration(event.currentTarget.duration || 0)}
      />
      <aside className="sidebar">
        <div className="brand paychase-premium-brand">
          <svg
            className="paychase-brand-mark"
            viewBox="0 0 52 52"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label="PayChase monogram"
          >
            <defs>
              <linearGradient id="paychaseGold" x1="5" y1="5" x2="47" y2="47" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#F7E7BD" />
                <stop offset="0.48" stopColor="#D6B56D" />
                <stop offset="1" stopColor="#A77B35" />
              </linearGradient>
            </defs>
            <path
              d="M9 43V9H25C33.2 9 38 13.3 38 20.2C38 27.2 33.2 31.5 25 31.5H9"
              stroke="url(#paychaseGold)"
              strokeWidth="3.2"
              strokeLinecap="square"
              strokeLinejoin="round"
            />
            <path
              d="M43 17.5C40.3 12.1 35.8 9 29.8 9C21.3 9 15.4 15.3 15.4 26S21.3 43 29.8 43C35.8 43 40.3 39.9 43 34.5"
              stroke="url(#paychaseGold)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M8 48H44"
              stroke="url(#paychaseGold)"
              strokeWidth="1.2"
              opacity="0.65"
            />
          </svg>

          <div className="paychase-brand-copy">
            <h1>PayChase</h1>
            <p className="tagline">FINANCIAL WORKSPACE</p>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {visibleMenu.map(item => (

<button
  key={item}
  className={activePage === item ? 'active' : ''}
  aria-current={activePage === item ? 'page' : undefined}
  onClick={() => changePage(item)}
>
  <span className="nav-icon">
    <NavigationIcon name={item} />
  </span>

  <span className="nav-label">{item}</span>

  <span className="nav-indicator" aria-hidden="true" />
</button>

          ))}
        </nav>

        {activePage !== 'Dashboard' && (
          <div className="sidebar-music-control">
            <button
              type="button"
              className={`midnight-music-toggle${dashboardMusicEnabled ? ' is-playing' : ''}`}
              onClick={toggleDashboardMusic}
              aria-pressed={dashboardMusicEnabled}
              aria-label={dashboardMusicEnabled ? 'Turn background music off' : 'Turn background music on'}
            >
              <svg className="premium-player-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M9 18V5l12-2v13" />
  <circle cx="6" cy="18" r="3" />
  <circle cx="18" cy="16" r="3" />
</svg>
              {dashboardMusicEnabled ? 'Music On' : 'Music Off'}
            </button>
          </div>
        )}
        <div className="sidebar-account">
          <div className="sidebar-account-details">
          <p>{user?.email}</p>
          {!user?.emailVerified && (
            <p className="verify-note">
              Check your inbox to verify this email.
            </p>
          )}
          </div>
          <div className="sidebar-logout-area">
          <button
            type="button"
            className="logout-button"
            onClick={() => {
              logout().catch(() => {
                alert('Could not log out. Try again.');
              });
            }}
          >
            Log out
          </button>
          </div>
        </div>
      </aside>

      <main className="main">
        
        <div className="dashboard-brand-watermark" aria-hidden="true">
      <svg className="dashboard-watermark-logo" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="2" y="2" width="44" height="44" rx="13" fill="none" stroke="#D6B56D" strokeWidth="1.5" />
        <path d="M13 35V13H25.5C32 13 35 16.2 35 21.2C35 26.3 31.6 29.2 25.5 29.2H20" stroke="#F2F2F0" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M20 22.5H31.5L27.5 18.5" stroke="#E8D19A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M8 38H24" stroke="#C5C7CB" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <span>PayChase</span>
    </div>
{!currencyIsSupported && (
          <div className="data-alert error" role="alert">
            Your saved currency is unsupported. Amounts are temporarily shown in ZAR;
            choose a supported currency in Settings to correct it.
          </div>
        )}
        {financialMetrics.warnings?.length > 0 && (
          <div className="data-alert" role="status">
            Financial totals use recorded customer data and may be incomplete: {' '}
            {financialMetrics.warnings.join(' ')}
          </div>
        )}
        {checkoutError && (
          <div className="data-alert error" role="alert">
            {checkoutError}
            {pendingPaymentReference && (
              <button
                type="button"
                className="cancel-button"
                disabled={verificationBusy}
                onClick={() => verifyPayment(pendingPaymentReference)}
              >
                {verificationBusy ? 'Verifying...' : 'Retry payment verification'}
              </button>
            )}
          </div>
        )}
        {checkoutNotice && (
          <div className="data-alert" role="status">{checkoutNotice}</div>
        )}
        {writeError && (
          <div className="data-alert error" role="alert">
            {writeError}
            {retryWrite && (
              <button type="button" className="cancel-button" onClick={retryWrite}>
                Retry save
              </button>
            )}
            <button type="button" className="cancel-button" onClick={clearWriteError}>
              Dismiss
            </button>
          </div>
        )}

        {hasPremiumAccess && !customer.migrationCompleted && !migrationDismissed && (
          <section className={`data-alert${migrationError ? ' error' : ''}`}>
            <strong>Import existing browser data?</strong>
            <p>
              Import your existing invoices, clients, payments, expenses, settings, business profile
              and selected plan into this signed-in account. Existing cloud records are kept, and
              browser data is not changed. Subscription activation and payment status are never
              imported. The import can be retried safely if interrupted.
            </p>
            {migrationError && <p role="alert">{migrationError}</p>}
            <button
              type="button"
              className="add-button"
              onClick={migrationRetry || startImport}
              disabled={migrationBusy}
            >
              {migrationBusy ? 'Importing...' : migrationError ? 'Retry import' : 'Import browser data'}
            </button>
            {!migrationBusy && (
              <button
                type="button"
                className="cancel-button"
                onClick={() => setMigrationDismissed(true)}
              >
                Not now
              </button>
            )}
          </section>
        )}

        {activePage === 'Dashboard' && (
  <div className="page dashboard-page midnight-dashboard">
    {(() => {
      const now = new Date();

      const months = Array.from({ length: 6 }, (_, index) => {
        const date = new Date(
          now.getFullYear(),
          now.getMonth() - 5 + index,
          1
        );

        return {
          key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
          label: date.toLocaleDateString(undefined, { month: 'short' }),
          payments: 0,
          expenses: 0
        };
      });

      const monthMap = new Map(months.map((month, index) => [month.key, index]));

      payments.forEach(payment => {
        const date = new Date(payment.date);
        const amount = Number(payment.amount);

        if (Number.isNaN(date.getTime()) || !Number.isFinite(amount)) return;

        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const index = monthMap.get(key);

        if (index !== undefined) months[index].payments += amount;
      });

      expenses.forEach(expense => {
        const date = new Date(expense.date);
        const amount = Number(expense.amount);

        if (Number.isNaN(date.getTime()) || !Number.isFinite(amount)) return;

        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const index = monthMap.get(key);

        if (index !== undefined) months[index].expenses += amount;
      });

      const chartMaximum = Math.max(
        1,
        ...months.map(month => Math.max(month.payments, month.expenses))
      );

      const activity = [
        ...payments.map(item => ({
          id: item.id,
          type: 'Payment',
          title: item.client || 'Payment received',
          date: item.date,
          amount: Number(item.amount),
          page: 'Payments'
        })),
        ...expenses.map(item => ({
          id: item.id,
          type: 'Expense',
          title: item.description || item.category || 'Recorded expense',
          date: item.date,
          amount: Number(item.amount),
          page: 'Expenses'
        })),
        ...invoices.map(item => ({
          id: item.id,
          type: 'Invoice',
          title: item.number || 'Invoice',
          date: item.issueDate,
          amount: Number(item.amount),
          page: 'Invoices'
        }))
      ]
        .filter(item => item.date && !Number.isNaN(new Date(item.date).getTime()))
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, 7);

      const clientTotals = clients.map(client => {
        const total = payments
          .filter(payment => payment.client === client.name)
          .reduce((sum, payment) => {
            const amount = Number(payment.amount);
            return sum + (Number.isFinite(amount) ? amount : 0);
          }, 0);

        return { ...client, paymentTotal: total };
      }).sort((a, b) => b.paymentTotal - a.paymentTotal);

      const searchTerm = dashboardSearch.trim().toLowerCase();

      const searchResults = searchTerm ? [
        ...invoices
          .filter(item =>
            `${item.number || ''} ${item.client || ''} ${item.description || ''}`
              .toLowerCase().includes(searchTerm)
          )
          .slice(0, 4)
          .map(item => ({
            id: item.id,
            title: item.number || 'Invoice',
            detail: item.client || 'Invoice record',
            page: 'Invoices'
          })),
        ...clients
          .filter(item =>
            `${item.name || ''} ${item.company || ''} ${item.email || ''}`
              .toLowerCase().includes(searchTerm)
          )
          .slice(0, 4)
          .map(item => ({
            id: item.id,
            title: item.name || 'Client',
            detail: item.company || item.email || 'Client record',
            page: 'Clients'
          })),
        ...payments
          .filter(item =>
            `${item.client || ''} ${item.method || ''} ${item.date || ''}`
              .toLowerCase().includes(searchTerm)
          )
          .slice(0, 4)
          .map(item => ({
            id: item.id,
            title: item.client || 'Payment',
            detail: item.date || 'Payment record',
            page: 'Payments'
          }))
      ].slice(0, 8) : [];

      return (
        <>
          <header className="midnight-dashboard-header">
  <div>
    <span className="midnight-eyebrow">PAYCHASE / BUSINESS OVERVIEW</span>
    <h2>Dashboard</h2>
    <p>Your business at a glance.</p>
  </div>
  <div className="midnight-header-tools">
    <div className="midnight-header-date">
      <span>LOCAL DATE</span>
      <strong>{now.toLocaleDateString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      })}</strong>
    </div>
    <div className={`paychase-premium-music-player${dashboardMusicEnabled ? ' is-playing' : ''}`}>
      <div className="premium-player-art" aria-hidden="true">
        <span className="premium-player-disc">
          <svg className="premium-player-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
        </span>
        <span className="premium-player-orbit"></span>
      </div>

      <div className="premium-player-track">
        <span className="premium-player-kicker">PAYCHASE SOUND EXPERIENCE</span>
        <strong>{DASHBOARD_MUSIC_TRACKS[selectedMusicTrack].title}</strong>
        <span className="premium-player-subtitle">
          {dashboardMusicEnabled ? 'NOW PLAYING ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· INSTRUMENTAL' : 'READY TO PLAY ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· INSTRUMENTAL'}
        </span>

        <div
          className="premium-player-visualizer"
          aria-hidden="true"
        >
          {Array.from({ length: 32 }, (_, index) => (
            <span
              key={index}
              ref={element => {
                visualizerBarsRef.current[index] = element;
              }}
            />
          ))}
        </div>

        <div className="premium-player-selector" aria-label="Choose music track">
          {DASHBOARD_MUSIC_TRACKS.map((track, index) => (
            <button
              key={track.src}
              type="button"
              className={`premium-track-button${selectedMusicTrack === index ? ' is-active' : ''}`}
              onClick={() => selectDashboardMusicTrack(index)}
              aria-pressed={selectedMusicTrack === index}
              aria-label={`Play ${track.title}`}
            >
              {String(index + 1).padStart(2, '0')}
            </button>
          ))}
        </div>

        <div className="premium-player-progress">
          <div className={`premium-player-spark-field${dashboardMusicEnabled ? ' is-active' : ''}`} aria-hidden="true">
            {Array.from({ length: 48 }, (_, index) => (
              <span
                key={index}
                style={{
                  '--spark-left': `${(index * 37) % 100}%`,
                  '--spark-size': `${1 + (index % 5)}px`,
                  '--spark-duration': `${2.1 + (index % 8) * 0.24}s`,
                  '--spark-delay': `${-(index % 19) * 0.21}s`,
                  '--spark-drift': `${((index * 17) % 61) - 30}px`
                }}
              />
            ))}
          </div>
          <span>{Math.floor(musicCurrentTime / 60)}:{String(Math.floor(musicCurrentTime % 60)).padStart(2, '0')}</span>
          <input
            type="range"
            min="0"
            max={musicDuration || 1}
            step="1"
            value={Math.min(musicCurrentTime, musicDuration || 0)}
            onChange={event => {
              const audio = dashboardMusicRef.current;
              if (audio) {
                audio.currentTime = Number(event.target.value);
                setMusicCurrentTime(audio.currentTime);
              }
            }}
            aria-label="Music playback position"
          />
          <span>{Math.floor(musicDuration / 60)}:{String(Math.floor(musicDuration % 60)).padStart(2, '0')}</span>
        </div>
      </div>

      <button
        type="button"
        className="premium-player-play"
        onClick={toggleDashboardMusic}
        aria-pressed={dashboardMusicEnabled}
        aria-label={dashboardMusicEnabled ? 'Pause background music' : 'Play background music'}
      >
        {dashboardMusicEnabled ? (
          <svg className="premium-player-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="6" y="4" width="4" height="16" rx="1.2" fill="currentColor" />
            <rect x="14" y="4" width="4" height="16" rx="1.2" fill="currentColor" />
          </svg>
        ) : (
          <svg className="premium-player-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M7 4.8C7 4.05 7.83 3.59 8.47 3.99L19.1 10.7C19.7 11.08 19.7 11.92 19.1 12.3L8.47 19.01C7.83 19.41 7 18.95 7 18.2V4.8Z" fill="currentColor" />
          </svg>
        )}
      </button>

      <div className="premium-player-volume">
        <span aria-hidden="true">&#9835;</span>
        <input type="range" min="0" max="100"
          step="1"
          value={musicVolume}
          onChange={event => {
            const nextVolume = Number(event.target.value);
            setMusicVolume(nextVolume);
            playInteractionSound('music', 420 + (nextVolume / 100) * 520);
            const audio = dashboardMusicRef.current;
            if (audio) audio.volume = nextVolume / 100;
          }}
          aria-label="Music volume"
        />
        <span>{musicVolume}%</span>
      </div>
    </div>
  </div>
</header>

          <section className="midnight-search-panel">
            <span className="midnight-search-icon" aria-hidden="true">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round">
    <circle cx="10.8" cy="10.8" r="6.8" />
    <path d="m16 16 5 5" />
  </svg>
</span>
            <input
              type="search"
              value={dashboardSearch}
              onChange={event => setDashboardSearch(event.target.value)}
              placeholder="Search invoices, clients and payments..."
              aria-label="Search invoices, clients and payments"
            />
            {dashboardSearch && (
              <button
                type="button"
                className="midnight-clear-search"
                onClick={() => setDashboardSearch('')}
              >
                Clear
              </button>
            )}
          </section>

          {searchTerm && (
            <section className="midnight-search-results">
              <h3>Search results</h3>
              {searchResults.length === 0 ? (
                <p>No matching records found.</p>
              ) : (
                searchResults.map(result => (
                  <button
                    type="button"
                    key={`${result.page}-${result.id}`}
                    className="midnight-search-result"
                    onClick={() => {
                      setDashboardSearch('');
                      changePage(result.page);
                    }}
                  >
                    <span>
                      <strong>{result.title}</strong>
                      <small>{result.detail}</small>
                    </span>
                    <span>Open</span>
                  </button>
                ))
              )}
            </section>
          )}

          <section className="midnight-quick-actions">
            <button type="button" className="midnight-primary-action" onClick={openNewInvoiceFromDashboard}>
              <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 11v6M9 14h6"/></svg></span> Create invoice
            </button>
            <button type="button" onClick={() => changePage('Clients')}>
              <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></span> View clients
            </button>
            <button type="button" onClick={() => changePage('Payments')}>
              <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M7 15h3"/></svg></span> Payments
            </button>
            <button type="button" onClick={() => changePage('Reports')}>
              <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/></svg></span> Reports
            </button>
          </section>

          <section className="midnight-metrics-grid">
            <article className="midnight-metric-card">
              <div className="midnight-metric-top">
                <span>Money received</span>
                <span className="midnight-metric-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 16l6-6 4 4 6-8"/><path d="M14 6h6v6"/></svg></span>
              </div>
              <strong>{formatMetricCurrency(revenue)}</strong>
              <small>Recorded net receipts</small>
            </article>

            <article className="midnight-metric-card">
              <div className="midnight-metric-top">
                <span>Outstanding balance</span>
                <span className="midnight-metric-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M16 15h.01"/></svg></span>
              </div>
              <strong>{formatMetricCurrency(outstanding)}</strong>
              <small>Unpaid invoice balance</small>
            </article>

            <article className="midnight-metric-card">
              <div className="midnight-metric-top">
                <span>Total clients</span>
                <span className="midnight-metric-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>
              </div>
              <strong>{clients.length.toLocaleString()}</strong>
              <small>Saved client records</small>
            </article>

            <article className="midnight-metric-card">
              <div className="midnight-metric-top">
                <span>Recorded expenses</span>
                <span className="midnight-metric-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/></svg></span>
              </div>
              <strong>{formatMetricCurrency(totalExpenses)}</strong>
              <small>Recorded expense total</small>
            </article>
          </section>

          <section className="midnight-dashboard-grid">
            <article className="midnight-panel midnight-chart-panel">
              <div className="midnight-panel-heading">
                <div>
                  <span className="midnight-eyebrow">FINANCIAL ACTIVITY</span>
                  <h3>Payments and expenses</h3>
                </div>
                <span className="midnight-chart-legend">
                  <i className="gold-dot" /> Payments
                  <i className="silver-dot" /> Expenses
                </span>
              </div>

              <div className="midnight-chart">
                <svg viewBox="0 0 600 205" role="img" aria-label="Six-month payments and expenses chart">
                  {[0, 1, 2, 3].map(line => (
                    <line
                      key={line}
                      x1="18"
                      x2="590"
                      y1={20 + line * 48}
                      y2={20 + line * 48}
                      stroke="rgba(255,255,255,0.09)"
                      strokeDasharray="4 6"
                    />
                  ))}

                  {months.map((month, index) => {
                    const x = 30 + index * 95;
                    const paymentHeight = (month.payments / chartMaximum) * 145;
                    const expenseHeight = (month.expenses / chartMaximum) * 145;

                    return (
                      <g key={month.key}>
                        <rect
                          x={x}
                          y={170 - paymentHeight}
                          width="24"
                          height={paymentHeight}
                          rx="5"
                          fill="#D6B56D"
                        />
                        <rect
                          x={x + 29}
                          y={170 - expenseHeight}
                          width="24"
                          height={expenseHeight}
                          rx="5"
                          fill="#A9ADB4"
                        />
                        <text
                          x={x + 27}
                          y="195"
                          textAnchor="middle"
                          fill="#A7A9AE"
                          fontSize="12"
                        >
                          {month.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <p className="midnight-chart-note">
                Based on saved payment and expense dates over the last six calendar months.
              </p>
            </article>

            <article className="midnight-panel midnight-activity-panel">
              <div className="midnight-panel-heading">
  <div className="midnight-heading-title">
    <span className="midnight-section-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9"/>
        <path d="M12 7v5l3 2"/>
        <path d="M4.5 5.5 3 4M19.5 5.5 21 4"/>
      </svg>
    </span>
    <div>
      <span className="midnight-eyebrow">LATEST RECORDS</span>
      <h3>Recent activity</h3>
    </div>
  </div>
                <button type="button" onClick={() => changePage('Payments')}>View payments</button>
              </div>

              {activity.length === 0 ? (
                <div className="midnight-empty-state">
                  <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
                  <strong>No activity yet</strong>
                  <p>Saved invoices, payments and expenses will appear here.</p>
                </div>
              ) : (
                <div className="midnight-activity-list">
                  {activity.map((item, index) => (
                    <button
                      type="button"
                      key={`${item.type}-${item.id ?? index}`}
                      className="midnight-activity-item"
                      onClick={() => changePage(item.page)}
                    >
                      <span className="midnight-activity-symbol">
  {item.type === 'Payment' ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
    </svg>
  ) : item.type === 'Expense' ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v18M7 16l5 5 5-5"/>
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3h10l4 4v14H3V3z"/>
      <path d="M7 3v6h10V3M7 15h10M7 18h7"/>
    </svg>
  )}
</span>
                      <span className="midnight-activity-copy">
                        <strong>{item.title}</strong>
                        <small>{item.type} ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {new Date(item.date).toLocaleDateString()}</small>
                      </span>
                      <span className="midnight-activity-amount">
                        {Number.isFinite(item.amount) ? formatCurrency(item.amount) : 'ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </article>
          </section>

          <section className="midnight-panel midnight-clients-panel">
            <div className="midnight-panel-heading">
  <div className="midnight-heading-title">
    <span className="midnight-section-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="8" r="3.5"/>
        <path d="M2.5 20v-1.5A4.5 4.5 0 0 1 7 14h4a4.5 4.5 0 0 1 4.5 4.5V20"/>
        <path d="M16 4.8a3.5 3.5 0 0 1 0 6.8M17 14h1a4 4 0 0 1 4 4v2"/>
      </svg>
    </span>
    <div>
      <span className="midnight-eyebrow">CUSTOMER OVERVIEW</span>
      <h3>Client highlights</h3>
    </div>
  </div>
              <button type="button" onClick={() => changePage('Clients')}>View all clients</button>
            </div>

            {clientTotals.length === 0 ? (
              <div className="midnight-empty-state">
                <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87"/></svg></span>
                <strong>No clients added yet</strong>
                <p>Your saved clients will appear here.</p>
              </div>
            ) : (
              <div className="midnight-client-grid">
                {clientTotals.slice(0, 4).map(client => (
                  <button
                    type="button"
                    className="midnight-client-card"
                    key={client.id}
                    onClick={() => changePage('Clients')}
                  >
                    <span className="midnight-client-avatar">
                      {(client.name || '?').trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="midnight-client-copy">
                      <strong>{client.name || 'Unnamed client'}</strong>
                      <small>{client.company || client.email || 'Client record'}</small>
                    </span>
                    <span className="midnight-client-total">
                      {formatCurrency(client.paymentTotal)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="midnight-dashboard-footer">
            <span>PAYCHASE 2.0</span>
            <span>Midnight Charcoal | Silver | Champagne Gold</span>
          </section>
        </>
      );
    })()}
  </div>
)}
        {activePage === 'Invoices' && (
          <div className="page invoices-page">
  <div className="invoice-hero">
    <div className="invoice-hero-copy">
      <span className="invoice-eyebrow">PAYCHASE FINANCE</span>
      <h2>Invoices</h2>
      <p>Manage your billing, track payments and keep every transaction organised.</p>
    </div>

    <button className="add-button invoice-create-button" onClick={openNewInvoice}>
      <span aria-hidden="true">+</span> Create Invoice
    </button>
  </div>

  <section className="invoice-overview" aria-label="Invoice overview">
    <article className="invoice-stat-card">
      <span className="invoice-stat-label">TOTAL INVOICES</span>
      <strong>{invoices.length}</strong>
      <span className="invoice-stat-note">All recorded invoices</span>
    </article>

    <article className="invoice-stat-card">
      <span className="invoice-stat-label">PAID</span>
      <strong>{invoices.filter(invoice => getStatus(invoice).toLowerCase() === 'paid').length}</strong>
      <span className="invoice-stat-note">Successfully paid</span>
    </article>

    <article className="invoice-stat-card">
      <span className="invoice-stat-label">OUTSTANDING</span>
      <strong>{invoices.filter(invoice => !['paid', 'overdue'].includes(getStatus(invoice).toLowerCase())).length}</strong>
      <span className="invoice-stat-note">Awaiting payment</span>
    </article>

    <article className="invoice-stat-card invoice-stat-overdue">
      <span className="invoice-stat-label">OVERDUE</span>
      <strong>{invoices.filter(invoice => getStatus(invoice).toLowerCase() === 'overdue').length}</strong>
      <span className="invoice-stat-note">Past their due date</span>
    </article>
  </section>

  {showForm && (
    <form className="invoice-form" onSubmit={saveInvoice}>
      <div className="invoice-form-heading">
        <span className="invoice-eyebrow">INVOICE DETAILS</span>
        <h3>{editingId ? 'Edit Invoice' : 'Create New Invoice'}</h3>
        <p>Enter the details below to prepare your invoice.</p>
      </div>

      <div className="invoice-form-grid">
        <div className="invoice-field">
          <label htmlFor="invoice-client">Client name</label>
          <input
            id="invoice-client"
            type="text"
            placeholder="Client name"
            value={form.client}
            onChange={e => setForm({ ...form, client: e.target.value })}
            required
          />
        </div>

        <div className="invoice-field">
          <label htmlFor="invoice-description">Description</label>
          <input
            id="invoice-description"
            type="text"
            placeholder="Description"
            value={form.description}
            onChange={e => setForm({ ...form, description: e.target.value })}
            required
          />
        </div>

        <div className="invoice-field">
          <label htmlFor="invoice-amount">Amount</label>
          <input
            id="invoice-amount"
            type="number"
            placeholder="Amount"
            min="0.01"
            step="0.01"
            value={form.amount}
            onChange={e => setForm({ ...form, amount: e.target.value })}
            required
          />
        </div>

        <div className="invoice-field">
          <label htmlFor="invoice-issue-date">Issue Date</label>
          <input
            id="invoice-issue-date"
            type="date"
            value={form.issueDate}
            onChange={e => setForm({ ...form, issueDate: e.target.value })}
            required
          />
        </div>

        <div className="invoice-field">
          <label htmlFor="invoice-due-date">Due Date</label>
          <input
            id="invoice-due-date"
            type="date"
            value={form.dueDate}
            onChange={e => setForm({ ...form, dueDate: e.target.value })}
            required
          />
        </div>
      </div>

      <div className="form-actions">
        <button className="add-button" type="submit">
          {editingId ? 'Save Changes' : 'Save Invoice'}
        </button>
        <button className="cancel-button" type="button" onClick={() => setShowForm(false)}>
          Cancel
        </button>
      </div>
    </form>
  )}

  <section className="invoice-records-section">
    <div className="invoice-records-heading">
      <div>
        <span className="invoice-eyebrow">YOUR BUSINESS BILLING</span>
        <h3>All Invoices</h3>
      </div>
      <span className="invoice-record-count">{invoices.length} records</span>
    </div>

    <div className="invoice-list">
      {invoices.length === 0 ? (
        <div className="invoice-empty-state">
          <div className="invoice-empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2V5.75a2 2 0 0 1 2-2Z" />
              <path d="M14 3.75v4h4M9 12h6M9 15.5h6" />
            </svg>
          </div>
          <h3>Your invoices start here</h3>
          <p>You haven't created any invoices yet. Create your first one to start organising your business billing.</p>
          <button type="button" className="invoice-empty-button" onClick={openNewInvoice}>
            + Create your first invoice
          </button>
        </div>
      ) : (
        invoices.map(invoice => (
          <article className="invoice-item" key={invoice.id}>
            <div className="invoice-main-details">
              <span className="invoice-card-label">INVOICE NUMBER</span>
              <h3>{invoice.number}</h3>
              <p className="invoice-client-name">{invoice.client}</p>
              <p>{invoice.description}</p>
              <div className="invoice-date-details">
                <span>Issued: {invoice.issueDate}</span>
                <span>Due: {invoice.dueDate}</span>
              </div>
            </div>

            <div className="invoice-payment-details">
              <span className="invoice-card-label">INVOICE TOTAL</span>
              <strong className="invoice-amount">{formatCurrency(invoice.amount)}</strong>
              <span className={'status ' + getStatus(invoice).toLowerCase()}>
                {getStatus(invoice)}
              </span>

              <div className="invoice-actions">
                <button type="button" onClick={() => editInvoice(invoice)}>Edit</button>
                <button type="button" onClick={() => markPaid(invoice.id)}>Mark Paid</button>
                <button type="button" onClick={() => deleteInvoice(invoice.id)}>Delete</button>
              </div>
            </div>
          </article>
        ))
      )}
    </div>
  </section>
</div>

        )}
        {activePage === 'Clients' && (
  <div className="clients-page">
    <section className="clients-hero">
      <div className="clients-hero-copy">
        <span className="clients-eyebrow">PAYCHASE / RELATIONSHIP MANAGEMENT</span>
        <h1>Client <span>Directory</span></h1>
        <p>Your business relationships, organised in one place.</p>
      </div>
      <button
        className="clients-primary-button"
        onClick={() => {
          setEditingClient(null);
          setClientForm(emptyClientForm);
          setShowClientForm(!showClientForm);
        }}
      >
        <span className="clients-button-plus">+</span>
        Add New Client
      </button>
    </section>

    <section className="clients-stats">
      <div className="clients-stat-card">
        <span className="clients-stat-label">TOTAL CLIENTS</span>
        <strong>{clients.length}</strong>
        <span className="clients-stat-foot">In your directory</span>
      </div>
      <div className="clients-stat-card">
        <span className="clients-stat-label">BUSINESSES</span>
        <strong>{clients.filter(client => client.company?.trim()).length}</strong>
        <span className="clients-stat-foot">Company contacts</span>
      </div>
      <div className="clients-stat-card">
        <span className="clients-stat-label">EMAIL CONTACTS</span>
        <strong>{clients.filter(client => client.email?.trim()).length}</strong>
        <span className="clients-stat-foot">Available email details</span>
      </div>
      <div className="clients-stat-card">
        <span className="clients-stat-label">PHONE CONTACTS</span>
        <strong>{clients.filter(client => client.phone?.trim()).length}</strong>
        <span className="clients-stat-foot">Available phone details</span>
      </div>
    </section>

    {showClientForm && (
      <section className="clients-form-panel">
        <div className="clients-section-heading">
          <div>
            <span className="clients-eyebrow">CLIENT DETAILS</span>
            <h2>{editingClient ? 'Edit Client' : 'Create a Client'}</h2>
          </div>
        </div>

        <form className="clients-form" onSubmit={handleClientSubmit}>
          <label>
            Full Name
            <input
              type="text"
              value={clientForm.name}
              onChange={e => setClientForm({ ...clientForm, name: e.target.value })}
              placeholder="Enter client name"
              required
            />
          </label>
          <label>
            Company
            <input
              type="text"
              value={clientForm.company}
              onChange={e => setClientForm({ ...clientForm, company: e.target.value })}
              placeholder="Company name"
            />
          </label>
          <label>
            Email Address
            <input
              type="email"
              value={clientForm.email}
              onChange={e => setClientForm({ ...clientForm, email: e.target.value })}
              placeholder="client@example.com"
            />
          </label>
          <label>
            Phone Number
            <input
              type="tel"
              value={clientForm.phone}
              onChange={e => setClientForm({ ...clientForm, phone: e.target.value })}
              placeholder="Enter phone number"
            />
          </label>
          <div className="clients-form-actions">
            <button type="button" className="clients-secondary-button" onClick={() => setShowClientForm(false)}>
              Cancel
            </button>
            <button type="submit" className="clients-primary-button">
              {editingClient ? 'Save Changes' : 'Save Client'}
            </button>
          </div>
        </form>
      </section>
    )}

    <section className="clients-directory">
      <div className="clients-directory-heading">
        <div>
          <span className="clients-eyebrow">YOUR CONTACTS</span>
          <h2>All Clients</h2>
          <p>Manage and find your business contacts.</p>
        </div>
        <span className="clients-count">{clients.length} CLIENTS</span>
      </div>

      <div className="clients-search-wrap">
        <span className="clients-search-symbol"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></span>
        <input
          className="clients-search"
          type="search"
          value={clientSearch}
          onChange={e => setClientSearch(e.target.value)}
          placeholder="Search by name, company, email or phone..."
        />
      </div>

      {clients.filter(client => {
        const search = clientSearch.toLowerCase();
        return (
          (client.name || '').toLowerCase().includes(search) ||
          (client.company || '').toLowerCase().includes(search) ||
          (client.email || '').toLowerCase().includes(search) ||
          (client.phone || '').toLowerCase().includes(search)
        );
      }).length === 0 ? (
        <div className="clients-empty-state">
          <button
            type="button"
            className="clients-empty-icon"
            aria-label="Create your first client"
            onClick={() => {
              setEditingClient(null);
              setClientForm(emptyClientForm);
              setShowClientForm(true);
            }}
          >+</button>
          <h3>{clients.length === 0 ? 'Your directory starts here' : 'No matching clients'}</h3>
          <p>
            {clients.length === 0
              ? 'Add your first client to start building your directory.'
              : 'Try another search term.'}
          </p>
          {clients.length === 0 && (
            <button
              className="clients-primary-button"
              onClick={() => {
                setEditingClient(null);
                setClientForm(emptyClientForm);
                setShowClientForm(true);
              }}
            >
              Create Your First Client
            </button>
          )}
        </div>
      ) : (
        <div className="clients-grid">
          {clients.filter(client => {
            const search = clientSearch.toLowerCase();
            return (
              (client.name || '').toLowerCase().includes(search) ||
              (client.company || '').toLowerCase().includes(search) ||
              (client.email || '').toLowerCase().includes(search) ||
              (client.phone || '').toLowerCase().includes(search)
            );
          }).map(client => (
            <article className="clients-directory-card" key={client.id}>
              <div className="clients-card-top">
                <div className="clients-avatar">
                  {(client.name || '?').charAt(0).toUpperCase()}
                </div>
                <span className="clients-card-label">CLIENT</span>
              </div>
              <h3>{client.name}</h3>
              <p className="clients-company">{client.company || 'Independent client'}</p>
              <div className="clients-contact-details">
                <div><span>EMAIL</span><p>{client.email || 'Not provided'}</p></div>
                <div><span>PHONE</span><p>{client.phone || 'Not provided'}</p></div>
              </div>
              <div className="clients-card-actions">
                <button className="clients-edit-button" onClick={() => editClient(client)}>
                  Edit Client
                </button>
                <button className="clients-delete-button" onClick={() => deleteClient(client.id)}>
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  </div>
)}

        {activePage === 'Payments' && (
          <div className="page payments-page">
            <div className="client-heading payments-heading">
              <div className="payments-title-group">
                <span className="payments-eyebrow">FINANCIAL ACTIVITY</span>
                <h2>Payments</h2>
                <p>Track incoming payments and manage your transaction history.</p>
              </div>

              <button
                className="add-button"
                onClick={() => setShowPaymentForm(true)}
              >
                + Record Payment
              </button>
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <h3>Net Received</h3>
                <h2>{formatMetricCurrency(totalPayments)}</h2>
              </div>

              <div className="stat-card">
                <h3>Total Transactions</h3>
                <h2>{payments.length}</h2>
              </div>
            </div>

            {showPaymentForm && (
              <form
                className="client-form payment-form content-card"
                onSubmit={handlePaymentSubmit}
              >
                <div className="payment-form-heading">
                  <span className="payment-section-icon">+</span>
                  <div>
                    <h3>Record a payment</h3>
                    <p>Enter the details below to add a payment to an invoice.</p>
                  </div>
                </div>

                <label htmlFor="payment-invoice">Invoice</label>
                <select
                  id="payment-invoice"
                  value={paymentForm.invoiceId}
                  onChange={e =>
                    setPaymentForm({
                      ...paymentForm,
                      invoiceId: e.target.value
                    })
                  }
                  required
                >
                  <option value="">Select Invoice</option>

                  {invoices.map(invoice => (
                    <option
                      key={invoice.id}
                      value={invoice.id}
                    >
                      {invoice.client} - {invoice.description} (
                      {formatCurrency(invoice.amount)})
                    </option>
                  ))}
                </select>

                <label htmlFor="payment-amount">Payment amount</label>
                <input
                  id="payment-amount"
                  type="number"
                  placeholder="Payment Amount"
                  min="0.01"
                  step="0.01"
                  value={paymentForm.amount}
                  onChange={e =>
                    setPaymentForm({
                      ...paymentForm,
                      amount: e.target.value
                    })
                  }
                  required
                />

                <label htmlFor="payment-date">Payment date</label>
                <input
                  id="payment-date"
                  type="date"
                  value={paymentForm.date}
                  onChange={e =>
                    setPaymentForm({
                      ...paymentForm,
                      date: e.target.value
                    })
                  }
                  required
                />

                <label htmlFor="payment-method">Payment method</label>
                <select
                  id="payment-method"
                  value={paymentForm.method}
                  onChange={e =>
                    setPaymentForm({
                      ...paymentForm,
                      method: e.target.value
                    })
                  }
                >
                  <option>Bank Transfer</option>
                  <option>Cash</option>
                  <option>Card</option>
                  <option>PayPal</option>
                </select>

                <button
                  className="add-button"
                  type="submit"
                >
                  Save Payment
                </button>

                <button
                  className="cancel-button"
                  type="button"
                  onClick={() => setShowPaymentForm(false)}
                >
                  Cancel
                </button>
              </form>
            )}

            <div className="client-list payment-history content-card">
              <div className="payment-history-heading">
                <div>
                  <span className="payments-eyebrow">YOUR RECORDS</span>
                  <h3>Payment History</h3>
                  <p>A record of payments received.</p>
                </div>
                <span className="payment-count">{payments.length} transactions</span>
              </div>

              {payments.length === 0 ? (
                <p>No payments recorded yet.</p>
              ) : (
                payments.map(payment => (
                  <div
                    className="client-item payment-item"
                    key={payment.id}
                  >
                    <div>
                      <strong>{payment.client}</strong>
                      <p>
                        {payment.date} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {payment.method}
                      </p>
                    </div>

                    <strong>
                      {formatCurrency(payment.amount)}
                    </strong>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activePage === 'Expenses' && (
          <div className="page expenses-v2">
            <header className="ex2-header">
              <div>
                <span className="ex2-kicker">PAYCHASE / FINANCIAL CONTROL</span>
                <h1>Expense <em>Centre.</em></h1>
                <p>Every transaction accounted for. Every detail in control.</p>
              </div>
              <button
                className="ex2-add-button"
                type="button"
                onClick={() => setShowExpenseForm(value => !value)}
              >
                <span>+</span> {showExpenseForm ? 'Close Form' : 'Add Expense'}
              </button>
            </header>

            <section className="ex2-overview">
              <article className="ex2-total-card">
                <div className="ex2-card-top">
                  <span>TOTAL RECORDED SPENDING</span>
                  <button className="ex2-symbol ex2-icon-button" type="button" aria-label="Add expense" onClick={() => setShowExpenseForm(true)}>+</button>
                </div>
                <h2>{formatMetricCurrency(totalExpenses)}</h2>
                <p>Your total recorded business expenses</p>
                <div className="ex2-card-line"></div>
                <span className="ex2-card-foot">EXPENSE OVERVIEW</span>
              </article>

              <article className="ex2-count-card">
                <span className="ex2-small-label">TRANSACTION ACTIVITY</span>
                <div className="ex2-count-number">{expenses.length}</div>
                <h3>Recorded transactions</h3>
                <p>All expenses saved in your account</p>
                <div className="ex2-count-bottom">
                  <span className="ex2-count-dot"></span>
                  ACCOUNT RECORDS
                </div>
              </article>

              <article className="ex2-note-card">
                <span className="ex2-small-label">FINANCIAL DISCIPLINE</span>
                <div className="ex2-note-mark">"</div>
                <h3>Know where your money goes.</h3>
                <p>Keep your business spending organised with a clear record of every expense.</p>
              </article>
            </section>

            {showExpenseForm && (
              <section className="ex2-form-panel">
                <div className="ex2-section-heading">
                  <div>
                    <span className="ex2-kicker">NEW RECORD</span>
                    <h2>Add an expense</h2>
                    <p>Enter the transaction details below.</p>
                  </div>
                  <span className="ex2-form-number">01 / ENTRY</span>
                </div>

                <form className="ex2-form" onSubmit={addExpense}>
                  <div className="ex2-field ex2-field-wide">
                    <label htmlFor="expense-description">DESCRIPTION</label>
                    <input
                      id="expense-description"
                      type="text"
                      name="description"
                      placeholder="What was this expense for?"
                      value={expenseForm.description}
                      onChange={handleExpenseChange}
                      required
                    />
                  </div>

                  <div className="ex2-field">
                    <label htmlFor="expense-amount">AMOUNT</label>
                    <input
                      id="expense-amount"
                      type="number"
                      name="amount"
                      placeholder="0.00"
                      min="0.01"
                      step="0.01"
                      value={expenseForm.amount}
                      onChange={handleExpenseChange}
                      required
                    />
                  </div>

                  <div className="ex2-field">
                    <label htmlFor="expense-category">CATEGORY</label>
                    <select
                      id="expense-category"
                      name="category"
                      value={expenseForm.category}
                      onChange={handleExpenseChange}
                    >
                      <option>Software</option>
                      <option>Equipment</option>
                      <option>Marketing</option>
                      <option>Travel</option>
                      <option>Office</option>
                      <option>Other</option>
                    </select>
                  </div>

                  <div className="ex2-field">
                    <label htmlFor="expense-date">TRANSACTION DATE</label>
                    <input
                      id="expense-date"
                      type="date"
                      name="date"
                      value={expenseForm.date}
                      onChange={handleExpenseChange}
                      required
                    />
                  </div>

                  <div className="ex2-form-actions">
                    <button className="ex2-save-button" type="submit">
                      Save Transaction <span>ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢</span>
                    </button>
                    <button
                      className="ex2-cancel-button"
                      type="button"
                      onClick={() => setShowExpenseForm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </section>
            )}

            <section className="ex2-history-panel">
              <div className="ex2-section-heading ex2-history-heading">
                <div>
                  <span className="ex2-kicker">YOUR FINANCIAL RECORD</span>
                  <h2>Expense history</h2>
                  <p>A clear record of your business spending.</p>
                </div>
                <div className="ex2-record-count">
                  <strong>{expenses.length}</strong>
                  <span>RECORDS</span>
                </div>
              </div>

              {expenses.length === 0 ? (
                <div className="ex2-empty-state">
                  <button className="ex2-empty-icon ex2-icon-button" type="button" aria-label="Create an expense" onClick={() => setShowExpenseForm(true)}>+</button>
                  <h3>No transactions yet</h3>
                  <p>Your expense records will appear here when you add your first transaction.</p>
                  <button
                    type="button"
                    onClick={() => setShowExpenseForm(true)}
                  >
                    + Create your first expense
                  </button>
                </div>
              ) : (
                <div className="ex2-table-wrap">
                  <div className="ex2-table-header">
                    <span>TRANSACTION</span>
                    <span>CATEGORY</span>
                    <span>DATE</span>
                    <span>AMOUNT</span>
                  </div>
                  <div className="ex2-transaction-list">
                    {expenses.map(expense => (
                      <article className="ex2-transaction" key={expense.id}>
                        <div className="ex2-transaction-name">
                          <button className="ex2-transaction-icon ex2-icon-button" type="button" aria-label="Add another expense" onClick={() => setShowExpenseForm(true)}>+</button>
                          <strong>{expense.description}</strong>
                        </div>
                        <div>
                          <span className="ex2-category">{expense.category}</span>
                        </div>
                        <span className="ex2-date">{expense.date}</span>
                        <strong className="ex2-amount">
                          {formatCurrency(expense.amount)}
                        </strong>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <footer className="ex2-footer">
              <span>PAYCHASE FINANCIAL MANAGEMENT</span>
              <span>YOUR RECORDS ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· YOUR CONTROL</span>
            </footer>
          </div>
        )}
        {activePage === 'Reports' && (() => {
  const paid = Number(financialMetrics.invoices?.paidCount || 0);
  const total = Number(invoices?.length || 0);
  const unpaid = Math.max(0, total - paid);
  const percent = total ? Math.round(paid / total * 100) : 0;
  const expensePercent = revenue > 0 ? Math.min(100, Math.round(totalExpenses / revenue * 100)) : 0;
  const cashDifference = Number(revenue || 0) - Number(totalExpenses || 0);

  return (
    <div className="page reports-page reports-v2">
      <header className="r2-header">
        <div>
          <div className="r2-overline">PAYCHASE <span>/</span> INTELLIGENCE</div>
          <h1>Financial <em>Overview.</em></h1>
          <p>Your business performance. One clear picture.</p>
        </div>
        <div className="r2-status"><i /> LIVE ACCOUNT OVERVIEW</div>
      </header>

      <div className="r2-title-row">
        <div><small>01 ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â YOUR NUMBERS</small><h2>Performance at a glance</h2></div>
        <span>FINANCIAL SUMMARY</span>
      </div>

      <section className="r2-metrics">
        <article className="r2-metric r2-main-metric">
          <span>TOTAL REVENUE</span>
          <strong>{formatMetricCurrency(revenue)}</strong>
          <small>Recorded revenue</small>
          <b className="r2-watermark r2-icon-revenue"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 18V9m5 9V5m5 13v-6m5 6V3M2 21h20"/></svg></b>
        </article>
        <article className="r2-metric">
          <span>OUTSTANDING</span>
          <strong>{formatMetricCurrency(outstanding)}</strong>
          <small>Awaiting payment</small>
          <b className="r2-watermark r2-icon-outstanding"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></b>
        </article>
        <article className="r2-metric">
          <span>PAID INVOICES</span>
          <strong>{paid}</strong>
          <small>Marked as paid</small>
          <b className="r2-watermark r2-icon-paid"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></svg></b>
        </article>
        <article className="r2-metric">
          <span>TOTAL INVOICES</span>
          <strong>{total}</strong>
          <small>Created invoices</small>
          <b className="r2-watermark r2-icon-invoices"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/></svg></b>
        </article>
        <article className="r2-metric">
          <span>TOTAL EXPENSES</span>
          <strong>{formatMetricCurrency(totalExpenses)}</strong>
          <small>Recorded spending</small>
          <b className="r2-watermark r2-icon-expenses"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 7h16v13H4zM8 7V4h8v3"/><path d="M8 13h8"/></svg></b>
        </article>
        <article className="r2-metric">
          <span>PAID INVOICE VALUE</span>
          <strong>{formatMetricCurrency(paidInvoiceValue)}</strong>
          <small>Value of paid invoices</small>
          <b className="r2-watermark r2-icon-value"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M12 3 21 12 12 21 3 12z"/><path d="M8 12h8"/></svg></b>
        </article>
      </section>

      <div className="r2-title-row">
        <div><small>02 ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â VISUAL ANALYTICS</small><h2>Understand your business</h2></div>
        <span>DATA VISUALISATION</span>
      </div>

      <section className="r2-charts">
        <article className="r2-chart-card">
          <div className="r2-card-heading">
            <div><small>INVOICE ANALYSIS</small><h3>Payment distribution</h3></div>
            <span>01</span>
          </div>
          <div className="r2-chart-content">
            <div className="r2-ring" style={{ '--r2-progress': `${percent}%` }}>
              <div><strong>{percent}%</strong><small>PAID</small></div>
            </div>
            <div className="r2-legend">
              <p><i className="r2-gold-dot" />Paid invoices <b>{paid}</b></p>
              <p><i className="r2-grey-dot" />Other invoices <b>{unpaid}</b></p>
              <hr />
              <p className="r2-total-row">Total invoices <b>{total}</b></p>
            </div>
          </div>
          <p className="r2-caption">Distribution of invoices currently recorded in your account.</p>
        </article>

        <article className="r2-chart-card">
          <div className="r2-card-heading">
            <div><small>FINANCIAL ANALYSIS</small><h3>Revenue vs expenses</h3></div>
            <span>02</span>
          </div>
          <div className="r2-bar-group">
            <div className="r2-bar-label"><span>Revenue</span><b>{formatMetricCurrency(revenue)}</b></div>
            <div className="r2-bar"><i style={{width: revenue > 0 ? '100%' : '0%'}} /></div>
          </div>
          <div className="r2-bar-group">
            <div className="r2-bar-label"><span>Expenses</span><b>{formatMetricCurrency(totalExpenses)}</b></div>
            <div className="r2-bar r2-expense-bar"><i style={{width: `${expensePercent}%`}} /></div>
          </div>
          <div className="r2-net">
            <span>REVENUE LESS RECORDED EXPENSES</span>
            <strong>{formatMetricCurrency(cashDifference)}</strong>
          </div>
          <p className="r2-caption">A simple comparison of recorded revenue and expenses.</p>
        </article>
      </section>

      <div className="r2-title-row">
        <div><small>03 ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â QUICK ACCESS</small><h2>Explore your workspace</h2></div>
        <span>GO TO A SECTION</span>
      </div>

      <section className="r2-navigation">
  <button type="button" onClick={() => changePage('Invoices')}>
    <span className="r2-nav-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h5"/>
      </svg>
    </span>
    <span className="r2-nav-copy"><strong>Invoices</strong><small>Manage and review invoices</small></span>
    <span className="r2-nav-arrow">ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â€</span>
  </button>
  <button type="button" onClick={() => changePage('Payments')}>
    <span className="r2-nav-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M7 15h4M16 15h2"/>
      </svg>
    </span>
    <span className="r2-nav-copy"><strong>Payments</strong><small>View your payment records</small></span>
    <span className="r2-nav-arrow">ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â€</span>
  </button>
  <button type="button" onClick={() => changePage('Expenses')}>
    <span className="r2-nav-icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/>
      </svg>
    </span>
    <span className="r2-nav-copy"><strong>Expenses</strong><small>Review business spending</small></span>
    <span className="r2-nav-arrow">ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â€</span>
  </button>
</section>

      <footer className="r2-footer">
        <span>PAYCHASE FINANCIAL INTELLIGENCE</span>
        <span>PRECISION IN EVERY DETAIL</span>
      </footer>
    </div>
  );
})()}
        {activePage === 'Subscription' && (
  <div className="page subscription-page">
    <div className="subscription-intro">
      <p className="subscription-eyebrow">PAYCHASE PLANS</p>
      <h2>Simple pricing. Everything included.</h2>
      <p>Choose monthly flexibility or save with an annual plan. Both plans include the same PayChase features.</p>
    </div>

      <section className="content-card subscription-policy-acceptance" aria-labelledby="checkout-terms-title">
        <h3 id="checkout-terms-title">Before checkout</h3>
        <p>
          Review the plan price and recurring billing interval before continuing.
          Plan selection alone does not activate a subscription.
        </p>
        <div className="subscription-terms-row">
          <input
            id="checkout-terms-accepted"
            type="checkbox"
            checked={checkoutTermsAccepted}
            onChange={event => {
              setCheckoutTermsAccepted(event.target.checked);
              setCheckoutError('');
            }}
            aria-describedby="checkout-terms-help"
          />
          <label htmlFor="checkout-terms-accepted">
            I have read and agree to the PayChase Terms and Conditions, including
            the selected plan's recurring billing interval.
          </label>
        </div>
        <p id="checkout-terms-help" className="subscription-policy-note">
          <a href="/legal/terms.html">Read Terms and Conditions</a>.
          The <a href="/legal/privacy.html">Privacy Policy</a> is provided separately;
          this checkbox does not request consent to unrelated data processing.
        </p>
      </section>

    <div className="subscription-plan-grid">
      {Object.entries(SUBSCRIPTION_PLANS).map(([key, plan]) => {
        const isSelected = selectedPlan === key;
        const isYearly = key === 'yearly';

        return (
          <section
            className={[
              'subscription-plan-card',
              isYearly ? 'subscription-plan-card-featured' : '',
              isSelected ? 'subscription-plan-card-selected' : ''
            ].filter(Boolean).join(' ')}
            key={key}
            aria-labelledby={`${key}-plan-title`}
          >
            <div className="subscription-plan-heading">
              <div>
                <p className="subscription-plan-kicker">
                  {isYearly ? 'BEST VALUE' : 'FLEXIBLE BILLING'}
                </p>
                <h3 id={`${key}-plan-title`}>{plan.name}</h3>
              </div>
              {isSelected && <span className="subscription-selected-badge">Selected</span>}
            </div>

            <p className="subscription-plan-description">
              {isYearly
                ? 'One yearly price for a full year of PayChase.'
                : 'A straightforward price, paid month by month.'}
            </p>

            <div className="subscription-price">
              <span className="subscription-currency">R</span>
              <strong>{plan.price.toLocaleString('en-ZA')}</strong>
              <span className="subscription-period">{isYearly ? 'per year' : 'per month'}</span>
            </div>

            {isYearly ? (
              <p className="subscription-savings">
                Save <strong>R{YEARLY_SAVINGS.toLocaleString('en-ZA')}</strong> compared with
                paying monthly for 12 months (R{MONTHLY_ANNUAL_TOTAL.toLocaleString('en-ZA')}).
              </p>
            ) : (
              <p className="subscription-billing-note">Billed monthly.</p>
            )}

            <p className="subscription-includes">All 7 PayChase features included</p>
            <button
              className={`add-button subscription-select-button${isSelected ? ' is-selected' : ''}`}
              type="button"
              onClick={() => saveSubscriptionPlan(key)}
              aria-pressed={isSelected}
              disabled={checkoutBusy || hasPremiumAccess}
            >
              {hasPremiumAccess
                ? (subscription.plan === key ? 'Active plan' : 'Unavailable while active')
                : checkoutBusy
                  ? 'Starting checkoutÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦'
                  : isSelected
                    ? 'Selected ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â continue to checkout'
                    : `Choose ${key} plan`}
            </button>
          </section>
        );
      })}
    </div>

    <section className="content-card subscription-comparison" aria-labelledby="plan-comparison-title">
      <div className="subscription-comparison-heading">
        <div>
          <h3 id="plan-comparison-title">Compare plans</h3>
          <p>Every feature is included in both plans.</p>
        </div>
        <span className="subscription-feature-count">7 features</span>
      </div>

      <div className="subscription-table-scroll">
        <table className="subscription-comparison-table">
          <caption className="visually-hidden">
            PayChase features included with the monthly and yearly plans
          </caption>
          <thead>
            <tr>
              <th scope="col">PayChase feature</th>
              <th scope="col">Monthly</th>
              <th scope="col">Yearly</th>
            </tr>
          </thead>
          <tbody>
            {PLAN_FEATURES.map((feature) => (
              <tr key={feature}>
                <th scope="row">{feature}</th>
                <td><span className="subscription-included">Included</span></td>
                <td><span className="subscription-included">Included</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>

    <div className="content-card subscription-current-status">
      <div>
        <h3>Your Subscription</h3>
        <p>Status: <strong>{displayedSubscriptionStatus}</strong></p>
        <p>Selected plan: <strong>{SUBSCRIPTION_PLANS[selectedPlan].name}</strong></p>
        {subscription.plan && SUBSCRIPTION_PLANS[subscription.plan] && (
          <p>Active plan: <strong>{SUBSCRIPTION_PLANS[subscription.plan].name}</strong></p>
        )}
        {subscription.expiresAt && (
          <p>
            Access until:{' '}
            <strong>
              {(subscription.expiresAt.toDate
                ? subscription.expiresAt.toDate()
                : new Date(subscription.expiresAt)
              ).toLocaleDateString('en-ZA')}
            </strong>
          </p>
        )}
        {subscription.cancelAtPeriodEnd && hasPremiumAccess && (
          <p>Recurring billing is cancelled; access remains until the current period expires.</p>
        )}
      </div>
      <div>
        <p className="subscription-payment-note">
          Payment status: {subscription.paymentStatus || 'not connected'}. Selecting a plan never activates a subscription.
        </p>
        {hasPremiumAccess && !subscription.cancelAtPeriodEnd && (
          <button
            type="button"
            className="cancel-button"
            onClick={cancelSubscription}
            disabled={cancellationBusy}
          >
            {cancellationBusy ? 'CancellingÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦' : 'Cancel recurring billing'}
          </button>
        )}
      </div>
      <section className="subscription-history" aria-labelledby="subscription-history-title">
        <h4 id="subscription-history-title">Payment history</h4>
        {billingHistoryLoading && <p role="status">Loading billing historyÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦</p>}
        {billingHistoryError && (
          <div className="data-alert error" role="alert">
            {billingHistoryError}
            <button
              type="button"
              className="cancel-button"
              onClick={loadBillingHistory}
              disabled={billingHistoryLoading}
            >
              {billingHistoryLoading ? 'LoadingÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦' : 'Retry'}
            </button>
          </div>
        )}
        {!billingHistoryLoading && !billingHistoryError && (
          billingPayments.length === 0 ? (
            <p>No payment records yet.</p>
          ) : (
            <ul>
              {billingPayments.slice(0, 10).map((payment) => {
                const date = payment.createdAt ? new Date(payment.createdAt) : null;
                const amount = Number.isSafeInteger(payment.amount) &&
                  isSupportedCurrency(payment.currency)
                  ? formatMoney(payment.amount / 100, payment.currency)
                  : 'Unavailable';
                return (
                  <li key={payment.id}>
                    <span>
                      {SUBSCRIPTION_PLANS[payment.plan]?.name || 'PayChase plan'}
                      {' ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· '}
                      {date && !Number.isNaN(date.getTime())
                        ? date.toLocaleDateString('en-ZA')
                        : 'Date unavailable'}
                      {' ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· '}
                      {payment.status}
                    </span>
                    <strong>{amount}</strong>
                  </li>
                );
              })}
            </ul>
          )
        )}
      </section>
    </div>
  </div>
)}
        {activePage === 'Settings' && (
          <div className="page settings-page">
            <h2>Settings</h2>
            <p>
              Manage your PayChase business preferences.
            </p>

            <div className="stat-card settings-card">
              <h3>Business Profile</h3>

              <form onSubmit={saveBusinessProfile}>
                <label htmlFor="business-name">Business name</label>
                <input
                  id="business-name"
                  type="text"
                  placeholder="Business name"
                  value={businessProfile.businessName}
                  onChange={e =>
                    setBusinessProfile({
                      ...businessProfile,
                      businessName: e.target.value
                    })
                  }
                />

                <label htmlFor="business-email">Business email</label>
                <input
                  id="business-email"
                  type="email"
                  placeholder="Business email"
                  value={businessProfile.email}
                  onChange={e =>
                    setBusinessProfile({
                      ...businessProfile,
                      email: e.target.value
                    })
                  }
                />

                <label htmlFor="business-phone">Business phone</label>
                <input
                  id="business-phone"
                  type="tel"
                  placeholder="Business phone"
                  value={businessProfile.phone}
                  onChange={e =>
                    setBusinessProfile({
                      ...businessProfile,
                      phone: e.target.value
                    })
                  }
                />

                <button
                  type="submit"
                  className="add-button"
                >
                  Save Business Profile
                </button>
              </form>
            </div>

            <AppearanceSettings
              activeTheme={settings.theme}
              onApply={(theme) => updateSettings({ theme })}
            />

            <div className="stat-card settings-card">
              <h3>Currency</h3>

              <select
                aria-label="Currency"
                className="settings-control"
                value={settings.currency}
                onChange={e =>
                  updateSettings({
                    currency: e.target.value
                  })
                }
              >
                <option value="ZAR">
                  South African Rand (ZAR)
                </option>
                <option value="USD">
                  US Dollar (USD)
                </option>
                <option value="GBP">
                  British Pound (GBP)
                </option>
                <option value="EUR">
                  Euro (EUR)
                </option>
              </select>
            </div>

            <div className="stat-card settings-card">
              <h3>Invoice Preferences</h3>

              <label htmlFor="settings-payment-terms">Payment Terms</label>

              <select
                id="settings-payment-terms"
                className="settings-control"
                value={settings.paymentTerms}
                onChange={e =>
                  updateSettings({
                    paymentTerms: Number(e.target.value)
                  })
                }
              >
                <option value="7">7 days</option>
                <option value="14">14 days</option>
                <option value="30">30 days</option>
                <option value="60">60 days</option>
              </select>

              <label htmlFor="settings-invoice-prefix">Invoice Prefix</label>

              <input
                id="settings-invoice-prefix"
                className="settings-control"
                value={settings.invoicePrefix}
                onChange={e =>
                  updateSettings({
                    invoicePrefix: e.target.value.toUpperCase()
                  })
                }
                maxLength="10"
              />

              <label htmlFor="settings-next-invoice-number">Next Invoice Number</label>

              <input
                id="settings-next-invoice-number"
                className="settings-control"
                type="number"
                min="1"
                value={settings.nextInvoiceNumber}
                onChange={e =>
                  updateSettings({
                    nextInvoiceNumber: Math.max(
                      1,
                      Number(e.target.value) || 1
                    )
                  })
                }
              />
            </div>

            <div className="stat-card settings-card">
              <h3>Data Management</h3>

              <p>
                Download a backup of your profile, settings,
                subscription details, billing history, invoices, clients, payments,
                and expenses.
              </p>
              <p className="subscription-policy-note">
                The JSON file is saved to your device. Protect it like sensitive
                business information; this backup is not a full account-deletion
                or privacy-request process.
              </p>

              <button
                type="button"
                className="add-button"
                onClick={exportBackup}
              >
                Export Backup
              </button>
            </div>
          </div>
        )}

      </main>
      {user && <PayChaseAssistant user={user} />}
    </div>
  );
}

export default App;




























