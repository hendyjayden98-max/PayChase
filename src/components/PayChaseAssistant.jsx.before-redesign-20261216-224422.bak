import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './PayChaseAssistant.css';

const LOCAL_AI_DEMO = import.meta.env.DEV;

function createRequestId() {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('Secure request IDs are unavailable in this browser.');
  }

  return globalThis.crypto.randomUUID();
}

function createDemoReply(message) {
  const question = message.toLowerCase().trim();

  if (/^(hi|hello|hey|good morning|good afternoon)\b/.test(question)) {
    return "Hello! Welcome to PayChase. What can I help you with today?";
  }

  if (question.includes("invoice")) {
    return "Let's look at your invoices. I can help explain creating invoices, tracking outstanding amounts, payment terms, and invoice management. What would you like to know?";
  }

  if (question.includes("payment")) {
    return "Let's talk about payments. I can help explain payment records, payment statuses, and payment activity. What are you trying to find?";
  }

  if (question.includes("expense")) {
    return "I can help you understand expense management, organising costs, and expense reports. What would you like to work on?";
  }

  if (question.includes("client")) {
    return "Let's look at client management. I can explain how client records and invoices work together. What do you need help with?";
  }

  if (question.includes("report")) {
    return "I can help explain PayChase reports and the business activity they show. Which information are you looking for?";
  }

  if (question.includes("subscription")) {
    return "I can help explain your PayChase subscription settings, plans, and billing information. What would you like to know?";
  }

  if (/\b(thank you|thanks)\b/.test(question)) {
    return "You're welcome! What else can I help you with?";
  }

  return "I'm here to help with PayChase. Ask me about invoices, payments, expenses, clients, reports, or subscriptions. What's on your mind?";
}
export default function PayChaseAssistant({ user }) {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState(() => LOCAL_AI_DEMO ? {
    serviceAvailable: true,
    consented: true,
    disclosureVersion: 'local-demo',
    maxMessageCharacters: 2000,
  } : null);
  const [statusLoading, setStatusLoading] = useState(!LOCAL_AI_DEMO);
  const [statusError, setStatusError] = useState('');
  const [actionError, setActionError] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [conversation, setConversation] = useState([]);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [retryRequest, setRetryRequest] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const recognitionRef = useRef(null);
  const launcherRef = useRef(null);
  const closeButtonRef = useRef(null);
  const conversationRef = useRef(null);
  const consentedRef = useRef(LOCAL_AI_DEMO);


  function stopVoiceInput() {
    try {
      recognitionRef.current?.stop();
    } catch {}
    recognitionRef.current = null;
    setIsListening(false);
  }

  function startVoiceInput() {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceNotice('Voice input is not supported by this browser.');
      return;
    }

    stopVoiceInput();

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-ZA';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setMessage((current) =>
          current ? current + ' ' + transcript : transcript
        );
      }
    };

    recognition.onerror = () => {
      setVoiceNotice('Voice input could not start. Check microphone permissions.');
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
        setIsListening(false);
      }
    };

    recognitionRef.current = recognition;
    setVoiceNotice('');

    try {
      recognition.start();
      setIsListening(true);
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceNotice('Could not start voice input. Please try again.');
    }
  }

  function handleNewChat() {
    if (sending || consentBusy) return;

    recognitionRef.current?.stop();
    setIsListening(false);


    setConversation([]);
    setMessage('');
    setRequestError('');
    setRetryRequest(null);
    setActionError('');
    setVoiceNotice('');
  }

  const enabled = Boolean(status?.serviceAvailable && status?.consented);

  useEffect(() => {
    let active = true;
    if (LOCAL_AI_DEMO) return undefined;

    loadAssistantStatus(user)
      .then((result) => {
        if (!active) return;
        setStatus(result);
        consentedRef.current = result.consented;
        setConsentChecked(false);
      })
      .catch((error) => {
        if (active) setStatusError(error.message || 'Could not load PayChase AI status.');
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
  }, []);

  function closeAssistant() {
    recognitionRef.current?.stop();
    setIsListening(false);
    setIsOpen(false);
    launcherRef.current?.focus();
  }

  async function enableAssistant() {
    if (!consentChecked || consentBusy || !status?.serviceAvailable) return;
    setConsentBusy(true);
    setActionError('');
    try {
      const result = await assistantRequest(user, '/api/assistant-consent', {
        action: 'accept',
        disclosureVersion: status.disclosureVersion,
      });
      if (typeof result.consented !== 'boolean') {
        throw new Error('PayChase AI returned an invalid consent response.');
      }
      setStatus((current) => ({ ...current, consented: result.consented }));
      consentedRef.current = result.consented;
      setConsentChecked(false);
    } catch (error) {
      setActionError(error.message || 'Could not save your consent.');
    } finally {
      setConsentBusy(false);
    }
  }

  async function withdrawConsent() {
    if (consentBusy) return;
    setConsentBusy(true);
    setActionError('');
    try {
      const result = await assistantRequest(user, '/api/assistant-consent', { action: 'withdraw' });
      if (result.consented !== false) {
        throw new Error('PayChase AI did not confirm consent withdrawal.');
      }
      setStatus((current) => ({ ...current, consented: false }));
      consentedRef.current = false;
      setConversation([]);
      setRetryRequest(null);
      setRequestError('');
    } catch (error) {
      setActionError(error.message || 'Could not withdraw your consent.');
    } finally {
      setConsentBusy(false);
    }
  }

  async function sendMessage(text, requestId, isRetry = false) {
    const trimmed = text.trim();
    if (
      !trimmed ||
      sending ||
      !status?.serviceAvailable ||
      !status?.consented
    ) return;

    if (!isRetry) {
      setConversation((items) => [...items, { role: 'user', text: trimmed }]);
      setMessage('');
    }
    setSending(true);
    setRequestError('');
    setRetryRequest(null);
    if (LOCAL_AI_DEMO) {
      const reply = createDemoReply(trimmed);
      setConversation((items) => [
        ...items,
        { role: 'assistant', text: reply },
      ]);
      setSending(false);
      return;
    }

    try {
      const result = await assistantRequest(user, '/api/assistant-chat', {
        message: trimmed,
        requestId,
      });
      if (typeof result.reply !== 'string' || !result.reply.trim()) {
        throw new Error('PayChase AI returned an invalid response. Please retry.');
      }
      if (consentedRef.current) {
        setConversation((items) => [...items, { role: 'assistant', text: result.reply }]);
      }
    } catch (error) {
      setRequestError(error.message || 'Could not send your message.');
      setRetryRequest({ message: trimmed, requestId });
    } finally {
      setSending(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    try {
      await sendMessage(message, createRequestId());
    } catch (error) {
      setRequestError(error.message || 'Could not create a secure request.');
    }
  }

  const statusLabel = LOCAL_AI_DEMO ? 'Demo' : statusLoading
    ? 'Checking availability'
    : statusError
      ? 'Status unavailable'
      : enabled
        ? 'Ready'
        : status?.serviceAvailable
          ? 'Consent required'
          : 'Not available';

  return createPortal(
    <div className="pc-ai-assistant">
      <section
        id="paychase-ai-panel"
        className={`pc-ai-panel${isOpen ? ' is-open' : ''}`}
        role="region"
        aria-labelledby="paychase-ai-title"
        aria-hidden={!isOpen}
        inert={!isOpen}
      >
        <header className="pc-ai-header">
          <div className="pc-ai-brand-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M12 2.8 14.25 9.75 21.2 12l-6.95 2.25L12 21.2l-2.25-6.95L2.8 12l6.95-2.25L12 2.8Z" />
<path d="m18.5 2 .75 2.25L21.5 5l-2.25.75L18.5 8l-.75-2.25L15.5 5l2.25-.75L18.5 2Z" />
<path d="m5 15 .55 1.45L7 17l-1.45.55L5 19l-.55-1.45L3 17l1.45-.55L5 15Z" /></svg>
          </div>
          <div className="pc-ai-heading">
            <h2 id="paychase-ai-title">PayChase AI</h2>
            <span className={`pc-ai-status${enabled ? ' is-ready' : ''}`} role="status">
              <span aria-hidden="true" />
              {statusLabel}
            </span>
          </div>
          {conversation.length > 0 && (
            <button
              className="pc-ai-withdraw"
              type="button"
              onClick={handleNewChat}
              disabled={sending || consentBusy}
            >
              New chat
            </button>
          )}          {status?.consented && !LOCAL_AI_DEMO && (
            <button
              className="pc-ai-withdraw"
              type="button"
              onClick={withdrawConsent}
              disabled={consentBusy}
            >
              {consentBusy ? 'Please wait' : 'Turn off'}
            </button>
          )}
          <button
            ref={closeButtonRef}
            className="pc-ai-close"
            type="button"
            onClick={closeAssistant}
            aria-label="Close PayChase AI assistant"
            tabIndex={isOpen ? 0 : -1}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m5 5 10 10M15 5 5 15" />
            </svg>
          </button>
        </header>

        <div className="pc-ai-visualizer" aria-hidden="true">
          <div className="pc-ai-orb">
            <span className="pc-ai-orb-core" />
            <span className="pc-ai-orb-ring pc-ai-orb-ring-one" />
            <span className="pc-ai-orb-ring pc-ai-orb-ring-two" />
            <span className="pc-ai-orb-glow" />
          </div>
          <div className="pc-ai-visualizer-copy">
            <strong>Intelligence, in focus.</strong>
            <span>{enabled ? 'Ready when you are' : 'PayChase AI preview'}</span>
          </div>
        </div>

        <div
          className="pc-ai-conversation"
          ref={conversationRef}
          role="log"
          aria-label="PayChase AI conversation"
          aria-live="polite"
          aria-relevant="additions text"
        >
          {statusLoading && (
            <div className="pc-ai-system-note" role="status">
              <span className="pc-ai-note-icon" aria-hidden="true">...</span>
              <div>
                <strong>Checking secure access</strong>
                <p>Verifying assistant availability and your consent status.</p>
              </div>
            </div>
          )}

          {!statusLoading && statusError && (
            <div className="pc-ai-system-note pc-ai-error" role="alert">
              <div>
                <strong>Could not connect</strong>
                <p>{statusError}</p>
                <button className="pc-ai-text-button" type="button" onClick={retryStatus}>
                  Retry
                </button>
              </div>
            </div>
          )}

          {!statusLoading && !statusError && status && !status.serviceAvailable && (
            <div className="pc-ai-system-note" role="status">
              <span className="pc-ai-note-icon" aria-hidden="true">i</span>
              <div>
                <strong>Assistant unavailable</strong>
                <p>
                  PayChase AI has not been enabled and approved by the service owner.
                  No message will be sent.
                </p>
              </div>
            </div>
          )}

          {!statusLoading && !statusError && status?.serviceAvailable && !status.consented && (
            <div className="pc-ai-consent-card">
              <strong>Before you enable PayChase AI</strong>
              <p>
                Your question and relevant server-computed financial summaries may be sent
                to OpenAI, including recorded receipts, expenses, invoice balances and up
                to ten invoice display numbers needing attention. Client counts, selected
                settings or current subscription status may also be included when relevant.
                Client names/contact details, payment references, Firestore document IDs,
                subscription billing history and private provider records are not sent.
                Receipts are customer-entered records, not bank-verified funds. PayChase AI
                is read-only. Do not include passwords, API keys, card numbers or other
                sensitive details. Provider processing, retention and transfer arrangements
                must be reviewed before using this feature.
              </p>
              <a href="/legal/privacy.html" target="_blank" rel="noreferrer">
                Review the Privacy Policy draft
              </a>
              <label className="pc-ai-consent-choice">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(event) => setConsentChecked(event.target.checked)}
                  disabled={consentBusy}
                />
                <span>
                  I have reviewed this disclosure and consent to sending my question
                  and the described relevant data to OpenAI when I use PayChase AI, until
                  I withdraw consent.
                </span>
              </label>
              <button
                className="pc-ai-enable"
                type="button"
                onClick={enableAssistant}
                disabled={!consentChecked || consentBusy}
              >
                {consentBusy ? 'Saving consent...' : 'Enable PayChase AI'}
              </button>
            </div>
          )}

          {actionError && (
            <div className="pc-ai-request-error" role="alert">
              <p>{actionError}</p>
            </div>
          )}

          {conversation.map((entry, index) => (
            <div
              className={`pc-ai-message is-${entry.role}`}
              key={`${entry.role}-${index}`}
            >
              <span className="pc-ai-message-label">
                {entry.role === 'user' ? 'You' : 'PayChase AI'}
              </span>
              <p>{entry.text}</p>
            </div>
          ))}

          {sending && (
            <div className="pc-ai-message is-assistant" role="status">
              <span className="pc-ai-message-label">PayChase AI</span>
              <p>Preparing a response...</p>
            </div>
          )}
          {requestError && (
            <div className="pc-ai-request-error" role="alert">
              <p>{requestError}</p>
              {retryRequest && (
                <button
                  className="pc-ai-text-button"
                  type="button"
                  onClick={() => sendMessage(
                    retryRequest.message,
                    retryRequest.requestId,
                    true
                  )}
                  disabled={sending}
                >
                  Retry message
                </button>
              )}
            </div>
          )}

          {enabled && conversation.length === 0 && (
            <div className="pc-ai-suggestions">
              <p>What would you like to explore?</p>
              <div className="pc-ai-suggestions-layout">
                <div className="pc-ai-suggestions-grid">
                  <button type="button" onClick={() => sendMessage('Give me an overview of my invoices.', createRequestId())}>Invoices</button>
                  <button type="button" onClick={() => sendMessage('Summarise my payments.', createRequestId())}>Payments</button>
                  <button type="button" onClick={() => sendMessage('Help me review my expenses.', createRequestId())}>Expenses</button>
                  <button type="button" onClick={() => sendMessage('Give me an overview of my clients.', createRequestId())}>Clients</button>
                  <button type="button" onClick={() => sendMessage('Explain my subscription settings.', createRequestId())}>Subscription</button>
                  <button type="button" onClick={() => sendMessage('Help me understand my PayChase settings.', createRequestId())}>Settings</button>
                </div>

                <div className="pc-ai-suggestion-scroll-controls">
                  <button
                    type="button"
                    aria-label="Scroll suggestions up"
                    title="Scroll up"
                    onClick={() => conversationRef.current?.scrollBy({ top: -180, behavior: 'smooth' })}
                  >
                    <span aria-hidden="true">âŒƒ</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Scroll suggestions down"
                    title="Scroll down"
                    onClick={() => conversationRef.current?.scrollBy({ top: 180, behavior: 'smooth' })}
                  >
                    <span aria-hidden="true">âŒ„</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <form className="pc-ai-composer" onSubmit={handleSubmit}>
          <label htmlFor="paychase-ai-input">Message</label>
          <div className="pc-ai-input-row">
            <textarea
              id="paychase-ai-input"
              rows="1"
              value={message}
              maxLength={status?.maxMessageCharacters || 2000}
              placeholder={enabled ? 'Ask about your PayChase data' : 'Messaging unavailable'}
              disabled={!enabled || sending}
              aria-describedby="paychase-ai-input-help"
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button
              className={`pc-ai-mic-button${isListening ? ' is-listening' : ''}`}
              type="button"
              onClick={isListening ? stopVoiceInput : startVoiceInput}
              disabled={!enabled || sending}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
              aria-pressed={isListening}
              title={isListening ? 'Stop listening' : 'Speak your message'}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="9" y="3" width="6" height="12" rx="3" />
                <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8" />
              </svg>
            </button>
<button
              type="submit"
              disabled={!enabled || sending || !message.trim()}
              aria-label="Send message"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m4 11 16-7-7 16-2.4-6.6L4 11Z" />
                <path d="m10.6 13.4 4.2-4.2" />
              </svg>
            </button>
          </div>
          {voiceNotice && <p className="pc-ai-voice-notice" role="status">{voiceNotice}</p>}
          <p className="pc-ai-voice-privacy">
            Voice transcription uses your browser's speech-recognition service.
            Depending on your browser, audio may be processed by its provider.
            Microphone audio is not sent to PayChase or OpenAI by this feature.
          </p>

          <p id="paychase-ai-input-help">
            PayChase does not save transcripts to your account. Provider processing is
            subject to its terms. Replies are informational and cannot change your account.
          </p>
          {conversation.length > 0 && (
            <button
              className="pc-ai-withdraw"
              type="button"
              onClick={handleNewChat}
              disabled={sending || consentBusy}
            >
              New chat
            </button>
          )}          {status?.consented && !LOCAL_AI_DEMO && (
            <button
              className="pc-ai-withdraw-link"
              type="button"
              onClick={withdrawConsent}
              disabled={consentBusy}
            >
              Withdraw AI consent and clear this conversation
            </button>
          )}
        </form>
      </section>

      <button
        ref={launcherRef}
        className={`pc-ai-launcher${isOpen ? ' is-open' : ''}`}
        type="button"
        aria-label={isOpen
          ? 'Close PayChase AI assistant'
          : 'Open PayChase AI assistant'}
        aria-expanded={isOpen}
        aria-controls="paychase-ai-panel"
        onClick={() => {
          if (isOpen) closeAssistant();
          else setIsOpen(true);
        }}
      >
        <span className="pc-ai-launcher-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M12 2.8 14.25 9.75 21.2 12l-6.95 2.25L12 21.2l-2.25-6.95L2.8 12l6.95-2.25L12 2.8Z" />
<path d="m18.5 2 .75 2.25L21.5 5l-2.25.75L18.5 8l-.75-2.25L15.5 5l2.25-.75L18.5 2Z" />
<path d="m5 15 .55 1.45L7 17l-1.45.55L5 19l-.55-1.45L3 17l1.45-.55L5 15Z" /></svg>
        </span>
        <span className="pc-ai-launcher-label">PayChase AI</span>
        <span className="pc-ai-launcher-state">{enabled ? 'Ready' : 'Preview'}</span>
      </button>
    </div>,
    document.body
  );
}










