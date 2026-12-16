import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './PayChaseAssistant.css';

const LOCAL_AI_DEMO = import.meta.env.DEV;

// Keep production AI disabled until privacy and international-transfer
// arrangements have been reviewed and approved.
const AI_PRIVACY_APPROVED = false;

function createRequestId() {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('Secure request IDs are unavailable in this browser.');
  }

  return globalThis.crypto.randomUUID();
}

async function assistantRequest(user, url, body) {
  if (!user || typeof user.getIdToken !== 'function') {
    throw new Error('Your secure sign-in session is unavailable.');
  }

  const token = await user.getIdToken();

  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body === undefined ? {} : {
        'Content-Type': 'application/json',
      }),
    },
    ...(body === undefined ? {} : {
      body: JSON.stringify(body),
    }),
  });

  const responseText = await response.text();
  let result;

  try {
    result = JSON.parse(responseText);
  } catch {
    throw new Error(
      response.ok
        ? 'The assistant returned an invalid response.'
        : 'The assistant service could not be reached. Please try again.'
    );
  }

  if (!response.ok) {
    throw new Error(
      typeof result.error === 'string'
        ? result.error
        : 'The assistant request could not be completed.'
    );
  }

  return result;
}

function loadAssistantStatus(user) {
  return assistantRequest(user, '/api/assistant-chat');
}

function createDemoReply(message) {
  const question = message.toLowerCase().trim();

  if (/^(hi|hello|hey|good morning|good afternoon)\b/.test(question)) {
    return 'Hello! Welcome to PayChase. What can I help you with today?';
  }

  if (question.includes('invoice')) {
    return 'I can help explain invoice creation, outstanding balances, payment terms and invoice management.';
  }

  if (question.includes('payment')) {
    return 'I can help explain payment records, payment statuses and payment activity.';
  }

  if (question.includes('expense')) {
    return 'I can help explain expense management, organising costs and expense reports.';
  }

  if (question.includes('client')) {
    return 'I can explain how client records and invoices work together in PayChase.';
  }

  if (question.includes('report')) {
    return 'I can help explain PayChase reports and the business activity they display.';
  }

  if (question.includes('subscription')) {
    return 'I can explain PayChase subscription settings, plans and billing information.';
  }

  return 'I am here to help you explore PayChase. Ask me about invoices, payments, expenses, clients, reports or settings.';
}

function BrandMark({ small = false }) {
  return (
    <span className={`pc-ai-mark${small ? ' is-small' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none">
        <path d="M16 3.5 19.4 12.6 28.5 16l-9.1 3.4L16 28.5l-3.4-9.1L3.5 16l9.1-3.4L16 3.5Z" />
        <path d="m25 3 .9 3.1L29 7l-3.1.9L25 11l-.9-3.1L21 7l3.1-.9L25 3Z" />
      </svg>
    </span>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12h14M13 5l7 7-7 7" />
    </svg>
  );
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

  const productionApproved = LOCAL_AI_DEMO || AI_PRIVACY_APPROVED;
  const enabled = Boolean(
    productionApproved &&
    status?.serviceAvailable &&
    status?.consented
  );

  const statusLabel = LOCAL_AI_DEMO
    ? 'Local preview'
    : !AI_PRIVACY_APPROVED
      ? 'Privacy review pending'
      : statusLoading
        ? 'Checking availability'
        : statusError
          ? 'Status unavailable'
          : enabled
            ? 'Ready'
            : status?.serviceAvailable
              ? 'Consent required'
              : 'Unavailable';

  async function retryStatus() {
    if (LOCAL_AI_DEMO) return;

    setStatusLoading(true);
    setStatusError('');

    try {
      const result = await loadAssistantStatus(user);
      setStatus(result);
      consentedRef.current = result.consented;
    } catch (error) {
      setStatusError(error.message || 'Could not load PayChase AI status.');
    } finally {
      setStatusLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    if (LOCAL_AI_DEMO) return undefined;

    loadAssistantStatus(user)
      .then((result) => {
        if (!active) return;
        setStatus(result);
        consentedRef.current = result.consented;
      })
      .catch((error) => {
        if (active) {
          setStatusError(error.message || 'Could not load PayChase AI status.');
        }
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const frame = requestAnimationFrame(() => {
      conversationRef.current?.scrollTo({
        top: conversationRef.current.scrollHeight,
        behavior: 'smooth',
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [conversation, sending, isOpen]);

  useEffect(() => {
    if (isOpen) closeButtonRef.current?.focus();
  }, [isOpen]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
  }, []);

  function stopVoiceInput() {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Recognition may already have stopped.
    }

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
          current ? `${current} ${transcript}` : transcript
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

    stopVoiceInput();
    setConversation([]);
    setMessage('');
    setRequestError('');
    setRetryRequest(null);
    setActionError('');
    setVoiceNotice('');
  }

  function closeAssistant() {
    stopVoiceInput();
    setIsOpen(false);
    launcherRef.current?.focus();
  }

  async function enableAssistant() {
    if (
      !AI_PRIVACY_APPROVED ||
      !consentChecked ||
      consentBusy ||
      !status?.serviceAvailable
    ) return;

    setConsentBusy(true);
    setActionError('');

    try {
      const result = await assistantRequest(
        user,
        '/api/assistant-consent',
        {
          action: 'accept',
          disclosureVersion: status.disclosureVersion,
        }
      );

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
      const result = await assistantRequest(
        user,
        '/api/assistant-consent',
        { action: 'withdraw' }
      );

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

    if (!trimmed || sending || !enabled) return;

    if (!isRetry) {
      setConversation((items) => [
        ...items,
        { role: 'user', text: trimmed },
      ]);
      setMessage('');
    }

    setSending(true);
    setRequestError('');
    setRetryRequest(null);

    if (LOCAL_AI_DEMO) {
      await new Promise((resolve) => setTimeout(resolve, 350));

      setConversation((items) => [
        ...items,
        { role: 'assistant', text: createDemoReply(trimmed) },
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
        setConversation((items) => [
          ...items,
          { role: 'assistant', text: result.reply },
        ]);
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

  function usePrompt(prompt) {
    if (!enabled || sending) return;
    sendMessage(prompt, createRequestId());
  }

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
        <aside className="pc-ai-sidebar">
          <div className="pc-ai-sidebar-brand">
            <BrandMark />
            <div>
              <strong>PAYCHASE</strong>
              <span>INTELLIGENCE</span>
            </div>
          </div>

          <button
            className="pc-ai-new-chat"
            type="button"
            onClick={handleNewChat}
            disabled={sending || consentBusy}
          >
            <span>＋</span>
            New conversation
          </button>

          <div className="pc-ai-sidebar-section">
            <span className="pc-ai-sidebar-label">WORKSPACE</span>

            <div className="pc-ai-sidebar-item is-active">
              <span className="pc-ai-sidebar-symbol">✳</span>
              <span>PayChase Assistant</span>
              <span className="pc-ai-active-dot" />
            </div>
          </div>

          <div className="pc-ai-sidebar-bottom">
            <div className="pc-ai-sidebar-security">
              <span className="pc-ai-security-icon">◇</span>
              <div>
                <strong>Privacy first</strong>
                <span>Read-only assistance</span>
              </div>
            </div>

            <div className="pc-ai-sidebar-version">
              <span>PAYCHASE AI</span>
              <span>PREVIEW EXPERIENCE</span>
            </div>
          </div>
        </aside>

        <main className="pc-ai-main">
          <header className="pc-ai-topbar">
            <div className="pc-ai-topbar-title">
              <span className="pc-ai-mobile-mark"><BrandMark small /></span>
              <div>
                <h2 id="paychase-ai-title">PayChase AI</h2>
                <span className={`pc-ai-status${enabled ? ' is-ready' : ''}`} role="status">
                  <span />
                  {statusLabel}
                </span>
              </div>
            </div>

            <div className="pc-ai-topbar-actions">
              {status?.consented && !LOCAL_AI_DEMO && (
                <button
                  className="pc-ai-turn-off"
                  type="button"
                  onClick={withdrawConsent}
                  disabled={consentBusy}
                >
                  {consentBusy ? 'Please wait…' : 'Turn off AI'}
                </button>
              )}

              <button
                ref={closeButtonRef}
                className="pc-ai-close"
                type="button"
                onClick={closeAssistant}
                aria-label="Close PayChase AI"
                tabIndex={isOpen ? 0 : -1}
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
          </header>

          <div
            className="pc-ai-content"
            ref={conversationRef}
            role="log"
            aria-label="PayChase AI conversation"
            aria-live="polite"
            aria-relevant="additions text"
          >
            {conversation.length === 0 ? (
              <div className="pc-ai-welcome">
                <div className="pc-ai-hero-mark">
                  <div className="pc-ai-hero-orbit orbit-one" />
                  <div className="pc-ai-hero-orbit orbit-two" />
                  <div className="pc-ai-hero-core">
                    <BrandMark />
                  </div>
                </div>

                <span className="pc-ai-eyebrow">YOUR BUSINESS, IN FOCUS</span>

                <h1>
                  A clearer view of
                  <span> your business.</span>
                </h1>

                <p className="pc-ai-welcome-copy">
                  Explore your PayChase workspace, understand your business
                  activity and get help with the tools you use every day.
                </p>

                {!LOCAL_AI_DEMO && !AI_PRIVACY_APPROVED && (
                  <div className="pc-ai-availability-note" role="status">
                    <span className="pc-ai-note-symbol">◇</span>
                    <div>
                      <strong>AI access is temporarily paused</strong>
                      <p>
                        PayChase AI will become available after its privacy,
                        provider-processing and international-transfer
                        arrangements have been reviewed and approved.
                        No AI messages are being sent.
                      </p>
                    </div>
                  </div>
                )}

                {statusLoading && (
                  <div className="pc-ai-system-note" role="status">
                    Checking your secure assistant access…
                  </div>
                )}

                {statusError && (
                  <div className="pc-ai-system-note is-error" role="alert">
                    <span>{statusError}</span>
                    <button type="button" onClick={retryStatus}>Try again</button>
                  </div>
                )}

                {!statusLoading && !statusError && status &&
                  !status.serviceAvailable && (
                    <div className="pc-ai-system-note">
                      PayChase AI has not been enabled by the service owner.
                      No message will be sent.
                    </div>
                  )}

                {enabled && (
                  <div className="pc-ai-prompt-area">
                    <div className="pc-ai-prompt-heading">
                      <span>GET STARTED</span>
                      <span>CHOOSE A TOPIC</span>
                    </div>

                    <div className="pc-ai-prompt-grid">
                      <button type="button" onClick={() => usePrompt('Give me an overview of my invoices.')}>
                        <span className="pc-ai-prompt-icon">▤</span>
                        <span>
                          <strong>Invoice overview</strong>
                          <small>Understand outstanding invoices</small>
                        </span>
                        <ArrowIcon />
                      </button>

                      <button type="button" onClick={() => usePrompt('Summarise my payment activity.')}>
                        <span className="pc-ai-prompt-icon">↗</span>
                        <span>
                          <strong>Payment activity</strong>
                          <small>Explore recorded payments</small>
                        </span>
                        <ArrowIcon />
                      </button>

                      <button type="button" onClick={() => usePrompt('Help me review my expenses.')}>
                        <span className="pc-ai-prompt-icon">⌁</span>
                        <span>
                          <strong>Expense insights</strong>
                          <small>Understand recorded expenses</small>
                        </span>
                        <ArrowIcon />
                      </button>

                      <button type="button" onClick={() => usePrompt('Give me an overview of my clients.')}>
                        <span className="pc-ai-prompt-icon">◇</span>
                        <span>
                          <strong>Client overview</strong>
                          <small>Explore client management</small>
                        </span>
                        <ArrowIcon />
                      </button>
                    </div>
                  </div>
                )}

                {!LOCAL_AI_DEMO && AI_PRIVACY_APPROVED &&
                  status?.serviceAvailable && !status.consented && (
                    <div className="pc-ai-consent-card">
                      <span className="pc-ai-eyebrow">PRIVACY & PERMISSION</span>
                      <h3>Before you enable PayChase AI</h3>
                      <p>
                        Your question and relevant server-computed financial
                        summaries may be sent to OpenAI, including recorded
                        receipts, expenses, invoice balances and up to ten
                        invoice display numbers needing attention. Client
                        counts, selected settings or current subscription
                        status may also be included when relevant. Client
                        names/contact details, payment references, Firestore
                        document IDs, subscription billing history and private
                        provider records are not sent. Receipts are
                        customer-entered records, not bank-verified funds.
                        PayChase AI is read-only. Do not include passwords,
                        API keys or card numbers.
                      </p>

                      <a href="/legal/privacy.html" target="_blank" rel="noreferrer">
                        Review the Privacy Policy
                      </a>

                      <label className="pc-ai-consent-choice">
                        <input
                          type="checkbox"
                          checked={consentChecked}
                          onChange={(event) => setConsentChecked(event.target.checked)}
                          disabled={consentBusy}
                        />
                        <span>
                          I have reviewed this disclosure and consent to the
                          described processing until I withdraw consent.
                        </span>
                      </label>

                      <button
                        type="button"
                        className="pc-ai-enable"
                        onClick={enableAssistant}
                        disabled={!consentChecked || consentBusy}
                      >
                        {consentBusy ? 'Saving consent…' : 'Enable PayChase AI'}
                      </button>
                    </div>
                  )}
              </div>
            ) : (
              <div className="pc-ai-chat-thread">
                <div className="pc-ai-thread-heading">
                  <span className="pc-ai-eyebrow">CONVERSATION</span>
                  <span>{conversation.length} messages</span>
                </div>

                {conversation.map((entry, index) => (
                  <article
                    className={`pc-ai-message is-${entry.role}`}
                    key={`${entry.role}-${index}`}
                  >
                    {entry.role === 'assistant' ? (
                      <BrandMark small />
                    ) : (
                      <span className="pc-ai-user-avatar">YOU</span>
                    )}

                    <div className="pc-ai-message-body">
                      <span>{entry.role === 'user' ? 'You' : 'PayChase AI'}</span>
                      <p>{entry.text}</p>
                    </div>
                  </article>
                ))}

                {sending && (
                  <article className="pc-ai-message is-assistant" role="status">
                    <BrandMark small />
                    <div className="pc-ai-message-body">
                      <span>PAYCHASE AI</span>
                      <p className="pc-ai-typing">
                        <i /><i /><i />
                        <span>Preparing your response…</span>
                      </p>
                    </div>
                  </article>
                )}
              </div>
            )}

            {actionError && (
              <div className="pc-ai-error-banner" role="alert">{actionError}</div>
            )}

            {requestError && (
              <div className="pc-ai-error-banner" role="alert">
                <span>{requestError}</span>
                {retryRequest && (
                  <button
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
          </div>

          <footer className="pc-ai-footer">
            <form className="pc-ai-composer" onSubmit={handleSubmit}>
              <label className="pc-ai-composer-label" htmlFor="paychase-ai-input">
                MESSAGE PAYCHASE AI
              </label>

              <div className="pc-ai-input-shell">
                <textarea
                  id="paychase-ai-input"
                  rows="1"
                  value={message}
                  maxLength={status?.maxMessageCharacters || 2000}
                  placeholder={enabled
                    ? 'Ask a question about your PayChase workspace…'
                    : 'Messaging is currently unavailable'}
                  disabled={!enabled || sending}
                  onChange={(event) => setMessage(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />

                <div className="pc-ai-composer-actions">
                  <button
                    className={`pc-ai-mic-button${isListening ? ' is-listening' : ''}`}
                    type="button"
                    onClick={isListening ? stopVoiceInput : startVoiceInput}
                    disabled={!enabled || sending}
                    aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                    aria-pressed={isListening}
                    title="Voice transcription"
                  >
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <rect x="9" y="3" width="6" height="12" rx="3" />
                      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8" />
                    </svg>
                  </button>

                  <button
                    className="pc-ai-send-button"
                    type="submit"
                    disabled={!enabled || sending || !message.trim()}
                    aria-label="Send message"
                  >
                    <ArrowIcon />
                  </button>
                </div>
              </div>

              {voiceNotice && (
                <p className="pc-ai-voice-notice" role="status">{voiceNotice}</p>
              )}

              <div className="pc-ai-footer-meta">
                <span>SHIFT + ENTER FOR A NEW LINE</span>
                <span>READ-ONLY ASSISTANCE</span>
              </div>
            </form>

            {status?.consented && !LOCAL_AI_DEMO && (
              <button
                className="pc-ai-withdraw-link"
                type="button"
                onClick={withdrawConsent}
                disabled={consentBusy}
              >
                Withdraw AI consent and clear conversation
              </button>
            )}
          </footer>
        </main>
      </section>

      <button
        ref={launcherRef}
        className={`pc-ai-launcher${isOpen ? ' is-open' : ''}`}
        type="button"
        aria-label={isOpen ? 'Close PayChase AI' : 'Open PayChase AI'}
        aria-expanded={isOpen}
        aria-controls="paychase-ai-panel"
        onClick={() => {
          if (isOpen) closeAssistant();
          else setIsOpen(true);
        }}
      >
        <BrandMark />
        <span>PayChase AI</span>
        <span className="pc-ai-launcher-indicator" />
      </button>
    </div>,
    document.body
  );
}