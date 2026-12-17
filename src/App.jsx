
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
  Music: 'M9 18V5l12-2v13 M9 9l12-2 M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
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
  const IS_VERCEL_DEMO =
  import.meta.env.VERCEL_ENV === 'preview' &&
  import.meta.env.VITE_DEMO_MODE === 'true';

const DEV_SUBSCRIPTION_BYPASS =
  import.meta.env.DEV || IS_VERCEL_DEMO;

const hasPremiumAccess =
  DEV_SUBSCRIPTION_BYPASS ||
  hasActiveSubscription(subscription, clockNow);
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
  'Music',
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
      <div className="pc-loading-screen">
        <section className="pc-loading-card" role="status" aria-live="polite">
          <div className="pc-loading-brand">
            <span className="pc-loading-brand-mark" aria-hidden="true">P</span>
            <span>PAYCHASE</span>
          </div>

          <div className="pc-loading-visual" aria-hidden="true">
            <div className="pc-loading-orbit pc-loading-orbit-outer"></div>
            <div className="pc-loading-orbit pc-loading-orbit-inner"></div>
            <div className="pc-loading-core">
              <span className="pc-loading-core-mark">P</span>
            </div>
          </div>

          <p className="pc-loading-eyebrow">SECURE WORKSPACE</p>
          <h1 className="pc-loading-heading">Preparing your workspace</h1>
          <p className="pc-loading-description">Loading your customer data...</p>

          <div className="pc-loading-progress" aria-hidden="true">
            <span></span>
          </div>

          <p className="pc-loading-footnote">Please wait while PayChase gets everything ready.</p>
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

      const dailyQuotes = [
        { text: "Small steps, taken with purpose, create remarkable things.", author: "DAILY INSPIRATION" },
        { text: "Build with patience. Grow with purpose.", author: "DAILY INSPIRATION" },
        { text: "Your future is shaped by what you create today.", author: "DAILY INSPIRATION" },
        { text: "Great ambitions begin with consistent action.", author: "DAILY INSPIRATION" },
        { text: "Progress is the quiet art of never giving up.", author: "DAILY INSPIRATION" },
        { text: "Turn your vision into something real.", author: "DAILY INSPIRATION" },
        { text: "Excellence is built one thoughtful decision at a time.", author: "DAILY INSPIRATION" }
      ];

      const dayOfYear = Math.floor(
        (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) -
         Date.UTC(now.getFullYear(), 0, 0)) / 86400000
      );

      const dailyQuote = dailyQuotes[dayOfYear % dailyQuotes.length];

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
    <div className="midnight-header-date pc-elegant-date">
      <span className="pc-date-eyebrow">TODAY'S EDITION</span>
      <strong className="pc-date-main">
        {now.toLocaleDateString(undefined, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        })}
      </strong>
      <div className="pc-date-ornament" aria-hidden="true">
        <span></span>
        <i></i>
        <span></span>
      </div>
      <p className="pc-daily-inspiration">
        â€œ{dailyQuote.text}â€
      </p>
      <span className="pc-quote-author">
        {dailyQuote.author}
      </span>
    </div>

  </div>
</header>

          <section className="pc-command-centre">
            <div className="pc-command-atmosphere" aria-hidden="true">
              <span className="pc-command-light pc-command-light-one"></span>
              <span className="pc-command-light pc-command-light-two"></span>
              <span className="pc-command-grid"></span>
            </div>

            <div className="pc-command-main">
              <div className="pc-command-heading">
                <span className="pc-command-eyebrow">
                  PAYCHASE / INTELLIGENCE SYSTEM
                </span>
                <span className="pc-command-live">
                  <i></i> CONNECTED TO YOUR DATA
                </span>
              </div>

              <div className="pc-command-hero">
                <div className="pc-command-orb-wrap" aria-hidden="true">
                  <div className="pc-command-orb-ring pc-orb-ring-one"></div>
                  <div className="pc-command-orb-ring pc-orb-ring-two"></div>
                  <div className="pc-command-orb-ring pc-orb-ring-three"></div>
                  <div className="pc-command-orb">
                    <div className="pc-command-orb-inner">
                      <svg viewBox="0 0 64 64" fill="none">
                        <path d="M32 7 52 18.5V45.5L32 57 12 45.5V18.5L32 7Z"
                          stroke="currentColor" strokeWidth="1.4"/>
                        <path d="M22 39V25L42 25V39"
                          stroke="currentColor" strokeWidth="2.2"
                          strokeLinecap="round"/>
                        <path d="M22 32H42M32 25V39"
                          stroke="currentColor" strokeWidth="1.5"
                          strokeLinecap="round"/>
                      </svg>
                      <span>PAYCHASE</span>
                    </div>
                  </div>
                  <span className="pc-orb-satellite pc-orb-satellite-one"></span>
                  <span className="pc-orb-satellite pc-orb-satellite-two"></span>
                </div>

                <div className="pc-command-intro">
                  <span className="pc-command-overline">YOUR BUSINESS. ONE VIEW.</span>
                  <h3>Command<br/><em>Centre.</em></h3>
                  <p>
                    Your financial world, brought together.
                    Monitor your business performance and move
                    through your work from one central place.
                  </p>
                  <div className="pc-command-date">
                    <span className="pc-command-date-dot"></span>
                    {now.toLocaleDateString(undefined, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric'
                    })}
                  </div>
                </div>
              </div>

              <div className="pc-command-divider"></div>

              <div className="pc-command-stats">
                <article className="pc-command-stat">
                  <span className="pc-command-stat-label">MONEY RECEIVED</span>
                  <strong>{formatMetricCurrency(revenue)}</strong>
                  <small>Recorded net receipts</small>
                  <span className="pc-command-stat-icon">â†—</span>
                </article>

                <article className="pc-command-stat">
                  <span className="pc-command-stat-label">OUTSTANDING</span>
                  <strong>{formatMetricCurrency(outstanding)}</strong>
                  <small>Unpaid invoice balance</small>
                  <span className="pc-command-stat-icon">â—ˆ</span>
                </article>

                <article className="pc-command-stat">
                  <span className="pc-command-stat-label">EXPENSES</span>
                  <strong>{formatMetricCurrency(totalExpenses)}</strong>
                  <small>Recorded expenses</small>
                  <span className="pc-command-stat-icon">âŒ</span>
                </article>

                <article className="pc-command-stat">
                  <span className="pc-command-stat-label">CLIENTS</span>
                  <strong>{clients.length.toLocaleString()}</strong>
                  <small>Saved client records</small>
                  <span className="pc-command-stat-icon">â—Ž</span>
                </article>
              </div>
            </div>

            <aside className="pc-command-side">
              <div className="pc-command-side-heading">
                <div>
                  <span className="pc-command-eyebrow">BUSINESS FEED</span>
                  <h4>Recent activity</h4>
                </div>
                <span className="pc-command-feed-icon">âœ¦</span>
              </div>

              <div className="pc-command-feed">
                {activity.length === 0 ? (
                  <div className="pc-command-feed-empty">
                    <span>âœ§</span>
                    <strong>Your activity starts here.</strong>
                    <p>New payments, expenses and invoices will appear here.</p>
                  </div>
                ) : (
                  activity.slice(0, 3).map((item, index) => (
                    <button
                      type="button"
                      key={`${item.type}-${item.id || index}`}
                      className="pc-command-feed-item"
                      onClick={() => changePage(item.page)}
                    >
                      <span className="pc-command-feed-symbol">
                        {item.type === 'Payment' ? 'â†—' :
                          item.type === 'Expense' ? 'âˆ’' : 'â–¤'}
                      </span>
                      <span className="pc-command-feed-copy">
                        <strong>{item.title}</strong>
                        <small>
                          {item.type} Â· {new Date(item.date).toLocaleDateString()}
                        </small>
                      </span>
                      <span className="pc-command-feed-amount">
                        {Number.isFinite(item.amount)
                          ? formatCurrency(item.amount)
                          : 'â€”'}
                      </span>
                    </button>
                  ))
                )}
              </div>

              <div className="pc-command-side-divider"></div>

              <span className="pc-command-eyebrow">QUICK ACCESS</span>

              <div className="pc-command-shortcuts">
                <button type="button" onClick={openNewInvoiceFromDashboard}>
                  <span>ï¼‹</span> Create invoice <b>â†—</b>
                </button>
                <button type="button" onClick={() => changePage('Payments')}>
                  <span>â—ˆ</span> Payments <b>â†—</b>
                </button>
                <button type="button" onClick={() => changePage('Reports')}>
                  <span>â–¥</span> Financial reports <b>â†—</b>
                </button>
                <button type="button" onClick={() => changePage('Clients')}>
                  <span>â—Ž</span> Manage clients <b>â†—</b>
                </button>
              </div>
            </aside>
          </section>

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
                        <small>{item.type} ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {new Date(item.date).toLocaleDateString()}</small>
                      </span>
                      <span className="midnight-activity-amount">
                        {Number.isFinite(item.amount) ? formatCurrency(item.amount) : 'ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â'}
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
                        {payment.date} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {payment.method}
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
                      Save Transaction <span>ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢</span>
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
              <span>YOUR RECORDS ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· YOUR CONTROL</span>
            </footer>
          </div>
        )}
        {activePage === 'Reports' && (() => {
          const paid = Number(financialMetrics.invoices?.paidCount ?? 0);
          const total = Number(invoices?.length ?? 0);
          const safePaid = Math.max(0, Math.min(total, paid));
          const unpaid = Math.max(0, total - safePaid);
          const paidPercent = total > 0 ? Math.round((safePaid / total) * 100) : 0;

          const hasRevenue = revenue !== null && revenue !== undefined && Number.isFinite(Number(revenue));
          const hasExpenses = totalExpenses !== null && totalExpenses !== undefined && Number.isFinite(Number(totalExpenses));
          const hasNetPosition = hasRevenue && hasExpenses;

          const revenueValue = hasRevenue ? Number(revenue) : null;
          const expenseValue = hasExpenses ? Number(totalExpenses) : null;
          const netPosition = hasNetPosition ? revenueValue - expenseValue : null;

          const comparisonMax = Math.max(
            hasRevenue ? Math.max(0, revenueValue) : 0,
            hasExpenses ? Math.max(0, expenseValue) : 0,
            1
          );

          const revenueWidth = hasRevenue ? Math.max(0, (Math.max(0, revenueValue) / comparisonMax) * 100) : 0;
          const expenseWidth = hasExpenses ? Math.max(0, (Math.max(0, expenseValue) / comparisonMax) * 100) : 0;

          const expenseShare = hasRevenue && hasExpenses && revenueValue > 0
            ? Math.min(100, Math.max(0, Math.round((expenseValue / revenueValue) * 100)))
            : 0;

          const paymentCount = Array.isArray(payments) ? payments.length : 0;
          const expenseCount = Array.isArray(expenses) ? expenses.length : 0;
          const clientCount = Array.isArray(clients) ? clients.length : 0;

          const money = (value) => (
            value === null || value === undefined || !Number.isFinite(Number(value))
              ? 'Unavailable'
              : formatMetricCurrency(Number(value))
          );

          return (
            <div className="page reports-page reports-v3">
              <header className="r3-hero r3-hero-premium">
                <div className="r3-hero-copy">
                  <div className="r3-hero-topline">
                    <div className="r3-eyebrow">
                      <span className="r3-eyebrow-line" />
                      PAYCHASE <span className="r3-hero-slash">/</span> FINANCIAL INTELLIGENCE
                    </div>
                    <div className="r3-live">
                      <span className="r3-live-dot" />
                      ACCOUNT OVERVIEW
                    </div>
                  </div>

                  <div className="r3-hero-kicker">THE FINANCIAL COMMAND CENTRE</div>

                  <h1>
                    Business clarity.
                    <br />
                    <em>Beautifully presented.</em>
                  </h1>

                  <p>Every number. Every insight. One clear view of your business.</p>

                  <div className="r3-hero-bottomline">
                    <span>
                      <i className="r3-hero-mini-dot" />
                      A CLEARER VIEW OF YOUR BUSINESS
                    </span>
                    <span className="r3-hero-est">PAYCHASE / PRECISION IN EVERY DETAIL</span>
                  </div>
                </div>

                <div className="r3-hero-side" aria-hidden="true">
                  <div className="r3-side-glow" />

                  <div className="r3-orbit r3-orbit-outer">
                    <span className="r3-orbit-node r3-node-one" />
                    <span className="r3-orbit-node r3-node-two" />
                  </div>

                  <div className="r3-orbit r3-orbit-middle">
                    <span className="r3-orbit-node r3-node-three" />
                  </div>

                  <div className="r3-orbit r3-orbit-inner">
                    <span className="r3-orbit-particle" />
                  </div>

                  <div className="r3-emblem-core">
                    <div className="r3-emblem-inner-ring" />
                    <div className="r3-star-wrap">
                      <svg className="r3-emblem-star" viewBox="0 0 160 160">
                        <path d="M80 13 L96 64 L147 80 L96 96 L80 147 L64 96 L13 80 L64 64 Z" />
                        <path className="r3-star-highlight" d="M80 13 L96 64 L80 80 L64 64 Z" />
                      </svg>
                      <span className="r3-star-sparkle r3-sparkle-one" />
                      <span className="r3-star-sparkle r3-sparkle-two" />
                      <span className="r3-star-sparkle r3-sparkle-three" />
                    </div>
                  </div>

                  <div className="r3-side-label r3-side-label-top">
                    FINANCIAL PRECISION
                  </div>
                  <div className="r3-side-label r3-side-label-bottom">
                    CLARITY Â· CONTROL Â· CONFIDENCE
                  </div>
                  <div className="r3-hero-corner">PC / 01</div>
                </div>
              </header>

              <section className="r3-section">
                <div className="r3-section-heading">
                  <div>
                    <span className="r3-section-index">01 / THE BIG PICTURE</span>
                    <h2>Executive overview</h2>
                    <p>Your key numbers, gathered in one place.</p>
                  </div>
                  <span className="r3-section-meta">LIVE ACCOUNT DATA</span>
                </div>

                <div className="r3-kpi-grid">
                  <article className="r3-kpi r3-kpi-featured">
                    <div className="r3-kpi-top">
                      <span>RECORDED REVENUE</span>
                      <span className="r3-kpi-icon">â†—</span>
                    </div>
                    <strong>{money(revenue)}</strong>
                    <small>Net receipts recorded in your account</small>
                    <div className="r3-kpi-accent" />
                  </article>

                  <article className="r3-kpi">
                    <div className="r3-kpi-top">
                      <span>OUTSTANDING</span>
                      <span className="r3-kpi-icon">â—·</span>
                    </div>
                    <strong>{money(outstanding)}</strong>
                    <small>Invoice balance awaiting payment</small>
                  </article>

                  <article className="r3-kpi">
                    <div className="r3-kpi-top">
                      <span>RECORDED EXPENSES</span>
                      <span className="r3-kpi-icon">â†˜</span>
                    </div>
                    <strong>{money(totalExpenses)}</strong>
                    <small>Expenses recorded in your account</small>
                  </article>

                  <article className="r3-kpi">
                    <div className="r3-kpi-top">
                      <span>PAID INVOICES</span>
                      <span className="r3-kpi-icon">âœ“</span>
                    </div>
                    <strong>{safePaid}</strong>
                    <small>Invoices currently marked as paid</small>
                  </article>

                  <article className="r3-kpi">
                    <div className="r3-kpi-top">
                      <span>TOTAL INVOICES</span>
                      <span className="r3-kpi-icon">â–¤</span>
                    </div>
                    <strong>{total}</strong>
                    <small>Invoices in your account</small>
                  </article>

                  <article className="r3-kpi">
                    <div className="r3-kpi-top">
                      <span>PAID INVOICE VALUE</span>
                      <span className="r3-kpi-icon">â—†</span>
                    </div>
                    <strong>{money(paidInvoiceValue)}</strong>
                    <small>Value of invoices recorded as paid</small>
                  </article>
                </div>
              </section>

              <section className="r3-section">
                <div className="r3-section-heading">
                  <div>
                    <span className="r3-section-index">02 / VISUAL ANALYTICS</span>
                    <h2>Understand the numbers</h2>
                    <p>Visual summaries based on the records currently available.</p>
                  </div>
                  <span className="r3-section-meta">DATA VISUALISATION</span>
                </div>

                <div className="r3-analytics-grid">
                  <article className="r3-panel r3-invoice-panel">
                    <div className="r3-panel-heading">
                      <div>
                        <span className="r3-panel-label">INVOICE PERFORMANCE</span>
                        <h3>Payment distribution</h3>
                      </div>
                      <span className="r3-panel-number">01</span>
                    </div>

                    {total > 0 ? (
                      <div className="r3-donut-layout">
                        <div
                          className="r3-donut"
                          style={{ '--r3-paid': `${paidPercent}%` }}
                          role="img"
                          aria-label={`${paidPercent}% of invoices are marked as paid`}
                        >
                          <div className="r3-donut-inner">
                            <strong>{paidPercent}%</strong>
                            <span>PAID</span>
                          </div>
                        </div>
                        <div className="r3-legend">
                          <div className="r3-legend-item">
                            <span className="r3-legend-dot r3-dot-gold" />
                            <span>Paid invoices</span>
                            <strong>{safePaid}</strong>
                          </div>
                          <div className="r3-legend-item">
                            <span className="r3-legend-dot r3-dot-muted" />
                            <span>Other invoices</span>
                            <strong>{unpaid}</strong>
                          </div>
                          <div className="r3-legend-divider" />
                          <div className="r3-legend-total">
                            <span>Total invoices</span>
                            <strong>{total}</strong>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="r3-empty-chart">
                        <span>â—Œ</span>
                        <strong>No invoice data yet</strong>
                        <p>Create an invoice to see your payment distribution.</p>
                      </div>
                    )}

                    <div className="r3-panel-foot">
                      Based on invoices currently recorded in your account.
                    </div>
                  </article>

                  <article className="r3-panel r3-financial-panel">
                    <div className="r3-panel-heading">
                      <div>
                        <span className="r3-panel-label">FINANCIAL COMPARISON</span>
                        <h3>Revenue vs expenses</h3>
                      </div>
                      <span className="r3-panel-number">02</span>
                    </div>

                    <div className="r3-comparison">
                      <div className="r3-comparison-row">
                        <div className="r3-comparison-label">
                          <span>Revenue</span>
                          <strong>{money(revenue)}</strong>
                        </div>
                        <div className="r3-track">
                          <span className="r3-track-fill r3-track-revenue" style={{ width: `${revenueWidth}%` }} />
                        </div>
                      </div>

                      <div className="r3-comparison-row">
                        <div className="r3-comparison-label">
                          <span>Expenses</span>
                          <strong>{money(totalExpenses)}</strong>
                        </div>
                        <div className="r3-track">
                          <span className="r3-track-fill r3-track-expenses" style={{ width: `${expenseWidth}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="r3-net-card">
                      <div>
                        <span>REVENUE LESS RECORDED EXPENSES</span>
                        <small>
                          {hasNetPosition
                            ? 'Calculated from the available lifetime totals'
                            : 'Both revenue and expense totals are required'}
                        </small>
                      </div>
                      <strong className={
                        !hasNetPosition ? 'r3-net-unavailable' :
                        netPosition < 0 ? 'r3-net-negative' : 'r3-net-positive'
                      }>
                        {money(netPosition)}
                      </strong>
                    </div>

                    <div className="r3-panel-foot">
                      This comparison uses lifetime totals, not a monthly trend.
                    </div>
                  </article>
                </div>
              </section>

              <section className="r3-section">
                <div className="r3-section-heading">
                  <div>
                    <span className="r3-section-index">03 / YOUR WORKSPACE</span>
                    <h2>Everything within reach</h2>
                    <p>Jump straight into the areas that keep your business moving.</p>
                  </div>
                  <span className="r3-section-meta">QUICK ACCESS</span>
                </div>

                <div className="r3-quick-grid">
                  <button type="button" className="r3-quick-card" onClick={() => changePage('Invoices')}>
                    <span className="r3-quick-icon">â–¤</span>
                    <span className="r3-quick-copy">
                      <strong>Invoices</strong>
                      <small>{total} recorded invoices</small>
                    </span>
                    <span className="r3-quick-arrow">â†—</span>
                  </button>

                  <button type="button" className="r3-quick-card" onClick={() => changePage('Clients')}>
                    <span className="r3-quick-icon">â™™</span>
                    <span className="r3-quick-copy">
                      <strong>Clients</strong>
                      <small>{clientCount} clients in your account</small>
                    </span>
                    <span className="r3-quick-arrow">â†—</span>
                  </button>

                  <button type="button" className="r3-quick-card" onClick={() => changePage('Payments')}>
                    <span className="r3-quick-icon">â‡„</span>
                    <span className="r3-quick-copy">
                      <strong>Payments</strong>
                      <small>{paymentCount} recorded payment entries</small>
                    </span>
                    <span className="r3-quick-arrow">â†—</span>
                  </button>

                  <button type="button" className="r3-quick-card" onClick={() => changePage('Expenses')}>
                    <span className="r3-quick-icon">â†˜</span>
                    <span className="r3-quick-copy">
                      <strong>Expenses</strong>
                      <small>{expenseCount} recorded expense entries</small>
                    </span>
                    <span className="r3-quick-arrow">â†—</span>
                  </button>
                </div>
              </section>

              <section className="r3-section r3-integrity">
                <div className="r3-integrity-icon">i</div>
                <div>
                  <strong>Reports built from your account records</strong>
                  <p>
                    Figures reflect the information currently stored in PayChase.
                    Historical graphs and category breakdowns will only appear when
                    the underlying records contain reliable dates and category data.
                  </p>
                </div>
              </section>

              <footer className="r3-footer">
                <span>PAYCHASE / FINANCIAL INTELLIGENCE</span>
                <span>CLARITY IN EVERY NUMBER</span>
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
                  ? 'Starting checkoutÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦'
                  : isSelected
                    ? 'Selected ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â continue to checkout'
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
            {cancellationBusy ? 'CancellingÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦' : 'Cancel recurring billing'}
          </button>
        )}
      </div>
      <section className="subscription-history" aria-labelledby="subscription-history-title">
        <h4 id="subscription-history-title">Payment history</h4>
        {billingHistoryLoading && <p role="status">Loading billing historyÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦</p>}
        {billingHistoryError && (
          <div className="data-alert error" role="alert">
            {billingHistoryError}
            <button
              type="button"
              className="cancel-button"
              onClick={loadBillingHistory}
              disabled={billingHistoryLoading}
            >
              {billingHistoryLoading ? 'LoadingÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦' : 'Retry'}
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
                      {' ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· '}
                      {date && !Number.isNaN(date.getTime())
                        ? date.toLocaleDateString('en-ZA')
                        : 'Date unavailable'}
                      {' ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¾ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· '}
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

        {activePage === 'Music' && (
          <section className="page music-page">
            <header className="music-page-header">
              <div>
                <span className="music-eyebrow">PAYCHASE / SOUND EXPERIENCE</span>
                <h2>Music Studio</h2>
                <p>Your soundtrack. Your focus. Your space.</p>
              </div>
              <div className="music-live-indicator">
                <span className={dashboardMusicEnabled ? 'music-live-dot active' : 'music-live-dot'} />
                {dashboardMusicEnabled ? 'NOW PLAYING' : 'PLAYER READY'}
              </div>
            </header>

            <div className={`music-studio-shell${dashboardMusicEnabled ? ' is-playing' : ''}`}>
              <div className="music-orbit music-orbit-one" aria-hidden="true" />
              <div className="music-orbit music-orbit-two" aria-hidden="true" />
              <div className="music-gold-glow" aria-hidden="true" />

              <div className="music-studio-glass">
                <div className="music-studio-topline">
                  <span>PAYCHASE AUDIO</span>
                  <span>01 â€” 04</span>
                </div>

                <div className="music-record-art" aria-hidden="true">
                  <div className="music-record-ring music-record-ring-one" />
                  <div className="music-record-ring music-record-ring-two" />
                  <div className="music-record-disc">
                    <div className="music-record-center">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 18V5l12-2v13" />
                        <circle cx="6" cy="18" r="3" />
                        <circle cx="18" cy="16" r="3" />
                      </svg>
                    </div>
                  </div>
                </div>

                <div className="music-now-playing">
                  <span className="music-eyebrow">CURRENT SELECTION</span>
                  <h3>{DASHBOARD_MUSIC_TRACKS[selectedMusicTrack].title}</h3>
                  <p>PayChase instrumental collection</p>
                </div>

                <div className="music-live-visualizer" aria-label="Audio visualizer">
                  {Array.from({ length: 32 }, (_, index) => (
                    <span
                      key={index}
                      ref={element => {
                        visualizerBarsRef.current[index] = element;
                      }}
                    />
                  ))}
                </div>

                <div className="music-timeline">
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
                    aria-label="Seek through current track"
                  />
                  <span>{Math.floor(musicDuration / 60)}:{String(Math.floor(musicDuration % 60)).padStart(2, '0')}</span>
                </div>

                <div className="music-main-controls">
                  <button
                    type="button"
                    className="music-secondary-control"
                    onClick={() => selectDashboardMusicTrack((selectedMusicTrack - 1 + DASHBOARD_MUSIC_TRACKS.length) % DASHBOARD_MUSIC_TRACKS.length)}
                    aria-label="Previous track"
                    title="Previous track"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 5v14 M19 6l-10 6 10 6z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="music-play-control"
                    onClick={toggleDashboardMusic}
                    aria-label={dashboardMusicEnabled ? 'Pause music' : 'Play music'}
                    aria-pressed={dashboardMusicEnabled}
                  >
                    {dashboardMusicEnabled ? (
                      <svg viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="currentColor">
                        <path d="M7 4.8c0-.75.83-1.21 1.47-.81l10.63 6.71c.6.38.6 1.22 0 1.6L8.47 19.01C7.83 19.41 7 18.95 7 18.2V4.8z" />
                      </svg>
                    )}
                  </button>

                  <button
                    type="button"
                    className="music-secondary-control"
                    onClick={() => selectDashboardMusicTrack((selectedMusicTrack + 1) % DASHBOARD_MUSIC_TRACKS.length)}
                    aria-label="Next track"
                    title="Next track"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 5v14 M5 6l10 6-10 6z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="music-secondary-control music-shuffle-control"
                    onClick={() => {
                      let next = selectedMusicTrack;
                      if (DASHBOARD_MUSIC_TRACKS.length > 1) {
                        while (next === selectedMusicTrack) {
                          next = Math.floor(Math.random() * DASHBOARD_MUSIC_TRACKS.length);
                        }
                      }
                      selectDashboardMusicTrack(next);
                    }}
                    aria-label="Shuffle tracks"
                    title="Shuffle"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 3h5v5 M4 20 21 3 M21 16v5h-5 M15 15l6 6 M4 4l5 5" />
                    </svg>
                  </button>
                </div>

                <div className="music-volume-row">
                  <span>VOLUME</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={musicVolume}
                    onChange={event => {
                      const nextVolume = Number(event.target.value);
                      setMusicVolume(nextVolume);
                      const audio = dashboardMusicRef.current;
                      if (audio) audio.volume = nextVolume / 100;
                    }}
                    aria-label="Music volume"
                  />
                  <strong>{musicVolume}%</strong>
                </div>
              </div>
            </div>

            <div className="music-library-heading">
              <div>
                <span className="music-eyebrow">YOUR COLLECTION</span>
                <h3>Choose your atmosphere</h3>
              </div>
              <span>{DASHBOARD_MUSIC_TRACKS.length} TRACKS</span>
            </div>

            <div className="music-track-library">
              {DASHBOARD_MUSIC_TRACKS.map((track, index) => (
                <button
                  type="button"
                  key={track.src}
                  className={`music-library-track${selectedMusicTrack === index ? ' selected' : ''}`}
                  onClick={() => selectDashboardMusicTrack(index)}
                  aria-pressed={selectedMusicTrack === index}
                >
                  <span className="music-track-number">
                    {selectedMusicTrack === index && dashboardMusicEnabled ? (
                      <span className="music-mini-bars"><i /><i /><i /></span>
                    ) : String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="music-track-details">
                    <strong>{track.title}</strong>
                    <small>PAYCHASE ORIGINAL SOUND</small>
                  </span>
                  <span className="music-track-action">
                    {selectedMusicTrack === index && dashboardMusicEnabled ? 'PLAYING' : 'PLAY'}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
      {user && <PayChaseAssistant user={user} />}
    </div>
  );
}

export default App;






























